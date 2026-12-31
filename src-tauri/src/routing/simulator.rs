use super::{config::{invalid, valid_text, AffinityMode, CategoryPolicy}, dispatch::{Meter, Strategy}, insights::now_ms, Store};
use crate::{error::AppResult, health::{balance_gate, quota_window}, model::{CategoryType, ProviderKey, TokenUsage}, proxy::model_pool};
use serde::Serialize;
use std::sync::atomic::Ordering;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trace {
    #[serde(skip)]
    id: u64,
    at: i64,
    model: String,
    strategy: Strategy,
    continuation: bool,
    candidates: Vec<String>,
    served: Option<String>,
    failures: u32,
}

impl Meter {
    pub fn trace(&self, store: &Store, category: CategoryType, model: &str, keys: &[ProviderKey], continuation: bool) {
        let runtime = &store.routing_runtime;
        let id = runtime.next();
        self.progress.trace_id.store(id, Ordering::Relaxed);
        runtime.traces.lock().insert(category, Trace {
            id, at: now_ms(), model: model.chars().take(128).collect(), strategy: self.options.strategy, continuation,
            candidates: keys.iter().take(32).map(|key| key.id.clone()).collect(), served: None, failures: 0,
        });
    }

    pub fn failed(&self, store: &Store, key: &ProviderKey) {
        self.progress.failures.fetch_add(1, Ordering::Relaxed);
        self.update_trace(store, key, false);
    }

    pub fn selected(&self, store: &Store, key: &ProviderKey) {
        self.update_trace(store, key, true);
    }

    fn update_trace(&self, store: &Store, key: &ProviderKey, selected: bool) {
        if let Some(trace) = store.routing_runtime.traces.lock().get_mut(&key.category_id)
            .filter(|trace| trace.id == self.progress.trace_id.load(Ordering::Relaxed)) {
            if selected { trace.served = Some(key.id.clone()); }
            trace.failures = self.progress.failures.load(Ordering::Relaxed);
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Candidate {
    id: String,
    real: String,
    rank: Option<usize>,
    flags: Vec<&'static str>,
    remaining: Option<u64>,
    forecast: Option<i64>,
    estimate: Option<u64>,
}

#[derive(Serialize)]
pub struct Simulation {
    saved: Vec<Candidate>,
    draft: Vec<Candidate>,
    latest: Option<Trace>,
}

fn simulate(store: &Store, category: CategoryType, model: &str, tokens: u64, sticky: Option<&str>, draft: CategoryPolicy) -> AppResult<Simulation> {
    if !valid_text(model, 256) || super::config::is_auto_id(model) || tokens > 100_000_000 { return Err(invalid("请选择具体模型，输入量不超过 1 亿 Token")); }
    let saved = super::settings(store)?.categories.remove(&category).unwrap_or_default();
    let keys = store.list_keys(category);
    draft.validate()?;
    draft.advanced.validate_targets(&keys, category)?;
    let now = now_ms();
    let over = crate::usage_cost::over_budget_ids(store, category);
    let (base, fallback) = model_pool::rank_candidates_budgeted(&keys, category, model, &over);
    let windows = store.routing_runtime.insights.windows_for(&keys);
    let excluded: std::collections::HashSet<_> = base.iter().filter(|key| model_pool::would_silently_substitute(store, category, model, key)).map(|key| key.id.as_str()).collect();
    let compare = |policy: CategoryPolicy| {
        let mut ordered = base.clone();
        let meter = Meter { options: policy.advanced, ..Default::default() };
        meter.order(store, model, &mut ordered, true);
        let mut kept = None;
        if policy.affinity != AffinityMode::Off {
            if let Some(index) = ordered.iter().position(|key| Some(key.id.as_str()) == sticky) {
                let key = &ordered[index];
                if crate::health::is_candidate_for_model(&key.health, Some(&key.resolve_model(model))) && !quota_window::active(&key.id)
                    && model_pool::same_routing_class(&ordered[0], key, model, &over) {
                    kept = sticky;
                    ordered[..=index].rotate_right(1);
                }
            }
        }
        let ranks: std::collections::HashMap<_, _> = ordered.iter().filter(|key| !excluded.contains(key.id.as_str())).enumerate().map(|(index, key)| (key.id.as_str(), index + 1)).collect();
        let mut rows = Vec::new();
        for key in &keys {
            let real = key.resolve_model(model);
            let mut flags = Vec::new();
            let rank = ranks.get(key.id.as_str()).copied();
            if !key.enabled { flags.push("disabled"); }
            if !crate::health::is_candidate_for_model(&key.health, Some(&real)) { flags.push("paused"); }
            if quota_window::active(&key.id) { flags.push("limited"); }
            if fallback && rank.is_some() { flags.push("fallback"); }
            if excluded.contains(key.id.as_str()) { flags.push("model"); }
            if over.contains(&key.id) { flags.push("budget"); }
            if balance_gate::is_exhausted(key) { flags.push("balance"); }
            if kept == Some(key.id.as_str()) { flags.push("kept"); }
            if key.health.fail_count > 0 { flags.push("failures"); }
            for rule in meter.options.extensions.iter().filter(|rule| rule.enabled && rule.key_id == key.id && model.starts_with(&rule.model_prefix)) {
                match rule.effect {
                    super::dispatch::Effect::Prefer => { flags.push("prefer"); break; }
                    super::dispatch::Effect::Defer => { flags.push("defer"); break; }
                    super::dispatch::Effect::Observe => flags.push("observe"),
                }
            }
            let mut forecast = None;
            let remaining = meter.options.profiles.get(&key.id).and_then(|profile| {
                let (reset, _) = profile.window(now)?;
                let window = windows.get(&key.id).filter(|window| window.reset == reset);
                forecast = window.and_then(|window| window.forecast(profile.capacity, now)).filter(|at| *at < reset);
                let left = profile.capacity.saturating_sub(window.map_or(0, |window| window.used));
                if left < tokens || left == 0 { flags.push("quota"); }
                Some(left)
            });
            let estimate = crate::pricing::estimate_cost(&TokenUsage { input: tokens, ..Default::default() }, Some(&real), key.cost_multiplier.as_deref()).0;
            rows.push(Candidate { id: key.id.clone(), real, rank, flags, remaining, forecast, estimate });
        }
        rows.sort_by_key(|item| item.rank.unwrap_or(usize::MAX));
        rows
    };
    Ok(Simulation { saved: compare(saved), draft: compare(draft), latest: store.routing_runtime.traces.lock().get(&category).cloned() })
}

#[tauri::command]
pub async fn simulate_route(state: tauri::State<'_, crate::AppState>, category: CategoryType, model: String, tokens: u64, sticky: Option<String>, draft: CategoryPolicy) -> AppResult<Simulation> {
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || simulate(&store, category, &model, tokens, sticky.as_deref(), draft)).await.map_err(|_| invalid("路由模拟中断"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preview_matches_rotation_without_advancing_it() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new_at(dir.path().join("config.json"), dir.path().join("secrets.enc")).unwrap();
        let category = CategoryType::Codex;
        for id in ["one", "two"] {
            store.upsert_key(ProviderKey { id: id.into(), category_id: category, enabled: true, ..Default::default() }).unwrap();
        }
        let mut draft = CategoryPolicy::default();
        draft.advanced.strategy = Strategy::Rotate;
        let stats = &store.routing_runtime.insights;
        stats.rotation(category, None);
        let result = simulate(&store, category, "test", 100, None, draft).unwrap();
        assert_eq!(result.draft[0].id, result.saved[1].id);
        assert_eq!(stats.rotation(category, None), 1);
        assert!(store.routing_runtime.sessions.lock().is_empty());
    }
}
