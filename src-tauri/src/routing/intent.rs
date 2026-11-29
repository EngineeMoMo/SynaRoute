use super::{config::{PrivacyConfig, RouteGroup, RouteStrategy}, identity::Identity, runtime::{group_fingerprint, Lease}, Store};
use crate::{error::AppResult, model::{CategoryType, ProviderKey}, upstream::routing_judge::JudgeError};
use std::{sync::Arc, time::{Duration, Instant}};

fn model_options(group: &RouteGroup, preferred: &str) -> Vec<String> {
    let mut models = Vec::with_capacity(group.fallback_models.len() + 1);
    for model in std::iter::once(preferred)
        .chain(group.fallback_models.iter().map(String::as_str))
        .chain(std::iter::once(group.default_model.as_str()))
    {
        if !model.trim().is_empty() && !models.iter().any(|candidate| candidate == model) {
            models.push(model.to_owned());
        }
    }
    models
}

fn model_score(store: &Store, category: CategoryType, model: &str) -> usize {
    let over_budget = crate::usage_cost::over_budget_ids(store, category);
    let (candidates, _) = store.candidates_for(category, model);
    candidates.iter().filter(|key| {
        crate::proxy::model_pool::may_serve(key, model)
            && crate::health::is_candidate_for_model(&key.health, Some(model))
            && !crate::health::quota_window::active(&key.id)
            && !crate::health::balance_gate::is_exhausted(key)
            && !over_budget.contains(&key.id)
    }).count()
}

fn choose_model(store: &Store, category: CategoryType, group: &RouteGroup, preferred: &str, reason: &'static str) -> (String, &'static str) {
    let options = model_options(group, preferred);
    let chosen = match group.strategy {
        RouteStrategy::Ordered => options.iter().find(|model| model_score(store, category, model) > 0).cloned(),
        RouteStrategy::Smart => options.into_iter().enumerate()
            .map(|(index, model)| (index, model_score(store, category, &model), model))
            .filter(|(_, score, _)| *score > 0)
            .max_by_key(|(index, score, _)| (*score, std::cmp::Reverse(*index)))
            .map(|(_, _, model)| model),
    };
    match chosen {
        Some(model) if model != preferred => {
            let reason = if model_score(store, category, preferred) == 0 {
                "quota_fallback"
            } else {
                match group.strategy {
                    RouteStrategy::Ordered => "ordered_fallback",
                    RouteStrategy::Smart => "smart_fallback",
                }
            };
            (model, reason)
        }
        Some(model) => (model, reason),
        None => (preferred.to_owned(), reason),
    }
}

#[allow(clippy::too_many_arguments)]
pub async fn select(store: &Arc<Store>, category: CategoryType, group: &RouteGroup, identity: Option<&Identity>, lease: Option<&Lease>, keys: &[ProviderKey], private_history: bool, privacy: &PrivacyConfig, deadline: Option<Instant>) -> AppResult<(String, &'static str)> {
    let default = || choose_model(store, category, group, &group.default_model, "default");
    let Some(identity) = identity else {
        if private_history { return Err(super::config::invalid("自动入口无法确认服务端续传所属模型；请使用真实模型继续对话")); }
        return Ok(choose_model(store, category, group, &group.default_model, "identity_missing"));
    };
    let Some(lease) = lease else {
        if private_history { return Err(super::config::invalid("无法确认签名历史的原模型，未发送请求")); }
        return Ok(choose_model(store, category, group, &group.default_model, "session_unavailable"));
    };
    let state = store.routing_runtime.state(lease);
    if let Some(model) = state.as_ref().and_then(|s| s.model.clone()) { return Ok((model, "turn_reused")); }
    if private_history {
        if let Some(model) = state.as_ref().and_then(|s| s.previous_model.clone()) {
            return Ok((model, "opaque_history"));
        }
        return Err(super::config::invalid("此自动入口尚未观察到原模型，不能安全切换带签名或服务端引用的历史；请选择真实模型"));
    }
    if !identity.new_turn { return Ok(choose_model(store, category, group, &group.default_model, "turn_not_seen")); }
    let Some(prompt) = identity.prompt.as_deref() else { return Ok(choose_model(store, category, group, &group.default_model, "no_text")); };
    if group.rules.is_empty() { return Ok(default()); }
    let Some(judge) = &group.judge else { return Ok(choose_model(store, category, group, &group.default_model, "judge_unavailable")); };
    let Some(key) = keys.iter().find(|k| k.id == judge.key_id && k.enabled && k.models.iter().any(|m| m.real_name == judge.model)) else {
        return Ok(choose_model(store, category, group, &group.default_model, "judge_unavailable"));
    };
    if !crate::health::is_candidate_for_model(&key.health, Some(&judge.model)) || crate::health::quota_window::active(&key.id)
        || crate::health::balance_gate::is_exhausted(key) || crate::usage_cost::over_budget_ids(store, category).contains(&key.id) {
        return Ok(choose_model(store, category, group, &group.default_model, "judge_unavailable"));
    }
    let judge_key = super::hash_bytes(&serde_json::to_vec(&(category, &key.id, &key.base_url, &judge.model)).unwrap_or_default());
    {
        let mut cooldowns = store.routing_runtime.cooldowns.lock();
        cooldowns.retain(|_, until| *until > Instant::now());
        if cooldowns.contains_key(&judge_key) { return Ok(choose_model(store, category, group, &group.default_model, "judge_cooldown")); }
    }
    let cache_key = super::hash_bytes(&serde_json::to_vec(&(&judge_key, group_fingerprint(group), &identity.session, &identity.turn, super::hash_bytes(prompt.as_bytes()))).unwrap_or_default());
    let limit = Duration::from_secs(4).min(deadline.map(|d| d.saturating_duration_since(Instant::now())).unwrap_or(Duration::from_secs(4)));
    if limit.is_zero() { return Ok(choose_model(store, category, group, &group.default_model, "judge_timeout")); }
    let Some(gate) = store.routing_runtime.judge_gate(&cache_key) else { return Ok(choose_model(store, category, group, &group.default_model, "judge_busy")); };
    let started = Instant::now();
    let Ok(_guard) = tokio::time::timeout(limit, gate.lock()).await else { return Ok(choose_model(store, category, group, &group.default_model, "judge_timeout")); };
    if store.routing_runtime.state(lease).is_none() { return Err(super::config::invalid("回合已过期，未发送判断请求")); }
    {
        let mut cooldowns = store.routing_runtime.cooldowns.lock();
        cooldowns.retain(|_, until| *until > Instant::now());
        if cooldowns.contains_key(&judge_key) { return Ok(choose_model(store, category, group, &group.default_model, "judge_cooldown")); }
    }
    let (rule, reason) = if let Some(cached) = store.routing_runtime.cached(&cache_key) { (cached, "cached") } else {
        let left = limit.saturating_sub(started.elapsed());
        if left.is_zero() { return Ok(choose_model(store, category, group, &group.default_model, "judge_timeout")); }
        match crate::upstream::routing_judge::classify(store, category, key, &judge.model, prompt, &group.rules, privacy, left).await {
            Ok(rule) => { store.routing_runtime.cache(cache_key, rule.clone()); (rule, "classified") }
            Err(JudgeError::Private) => return Err(super::config::invalid("敏感内容防护已拦截判断输入，未发送判断或业务请求")),
            Err(JudgeError::Unavailable(reason)) => {
                let mut cooldowns = store.routing_runtime.cooldowns.lock();
                if cooldowns.len() < 128 { cooldowns.insert(judge_key, Instant::now() + Duration::from_secs(30)); }
                return Ok(choose_model(store, category, group, &group.default_model, reason));
            }
        }
    };
    let target = rule.as_ref().and_then(|id| group.rules.iter().find(|r| &r.id == id)).map(|r| &r.model);
    if let Some(model) = target {
        let (selected, fallback_reason) = choose_model(store, category, group, model, reason);
        if selected == *model && keys.iter().any(|k| k.enabled && crate::proxy::model_pool::serves_natively(k, model)) {
            return Ok((selected, reason));
        }
        return Ok((selected, if fallback_reason == reason { "target_unavailable" } else { fallback_reason }));
    }
    Ok(choose_model(store, category, group, &group.default_model, "no_match"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::ModelInfo;
    use std::sync::Arc;

    fn key(id: &str, priority: i32, model: &str) -> ProviderKey {
        ProviderKey {
            id: id.into(),
            category_id: CategoryType::Codex,
            name: id.into(),
            enabled: true,
            priority,
            models: vec![ModelInfo { real_name: model.into(), source: "manual".into(), fetched_at: None, context_window: None, max_output_tokens: None }],
            ..Default::default()
        }
    }

    fn group(strategy: RouteStrategy) -> RouteGroup {
        RouteGroup {
            id: "group".into(),
            name: "Group".into(),
            enabled: true,
            default_model: "a".into(),
            strategy,
            fallback_models: vec!["b".into(), "c".into()],
            ..Default::default()
        }
    }

    #[test]
    fn ordered_keeps_priority_while_smart_prefers_the_model_with_more_candidates() {
        let dir = std::env::temp_dir().join(format!("sr-intent-strategy-{}", uuid::Uuid::new_v4()));
        let store = Arc::new(Store::credential_fixture(dir.join("config.json"), dir.join("secrets.enc")).unwrap());
        for key in [
            key("intent_strategy_a", 0, "a"),
            key("intent_strategy_b1", 1, "b"),
            key("intent_strategy_b2", 2, "b"),
            key("intent_strategy_c", 3, "c"),
        ] {
            store.upsert_key(key).unwrap();
        }
        let ordered = group(RouteStrategy::Ordered);
        assert_eq!(choose_model(&store, CategoryType::Codex, &ordered, "a", "default"), ("a".into(), "default"));
        let smart = group(RouteStrategy::Smart);
        assert_eq!(choose_model(&store, CategoryType::Codex, &smart, "a", "default"), ("b".into(), "smart_fallback"));
        drop(store); std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn quota_exhaustion_for_the_preferred_model_uses_the_fallback_reason() {
        let dir = std::env::temp_dir().join(format!("sr-intent-quota-{}", uuid::Uuid::new_v4()));
        let store = Arc::new(Store::credential_fixture(dir.join("config.json"), dir.join("secrets.enc")).unwrap());
        let preferred = key("intent_quota_preferred", 0, "a");
        store.upsert_key(preferred.clone()).unwrap();
        store.upsert_key(key("intent_quota_fallback", 1, "b")).unwrap();
        crate::health::quota_window::arm(&store, CategoryType::Codex, &preferred.id, 60);
        let selected = choose_model(&store, CategoryType::Codex, &group(RouteStrategy::Ordered), "a", "default");
        assert_eq!(selected, ("b".into(), "quota_fallback"));
        drop(store); std::fs::remove_dir_all(dir).ok();
    }
}
