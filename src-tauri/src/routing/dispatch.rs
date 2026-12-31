use super::{config::{invalid, valid_text}, insights::Window, Store};
use crate::{error::AppResult, model::{CategoryType, ProviderKey, TokenUsage}};
use serde::{Deserialize, Serialize};
use std::{collections::{BTreeMap, HashMap}, sync::{Arc, atomic::AtomicU32}};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Strategy { #[default] Order, Rotate, Usage, Smart, Pace, Dynamic }

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct Profile {
    pub capacity: u64,
    pub hours: u32,
    pub reset_at: i64,
    pub cache_minutes: u32,
    pub infer_write: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub alerts: Vec<u8>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub adaptive: bool,
    pub gemini: bool,
}

impl Profile {
    pub fn window(&self, now: i64) -> Option<(i64, i64)> {
        if self.hours == 0 || self.capacity == 0 { return None; }
        let period = i64::from(self.hours) * 3_600_000;
        let left = period - (now - self.reset_at).rem_euclid(period);
        Some((now + left, period))
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Effect { Prefer, Defer, Observe }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Extension {
    pub id: String,
    pub model_prefix: String,
    pub key_id: String,
    pub effect: Effect,
    pub enabled: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct Options {
    pub strategy: Strategy,
    pub profiles: BTreeMap<String, Profile>,
    pub persist_cache: bool,
    pub sessions: bool,
    pub restore_contacts: bool,
    pub extensions: Vec<Extension>,
}

impl Options {
    pub fn is_default(&self) -> bool { *self == Self::default() }
    pub fn validate_targets(&self, keys: &[ProviderKey], category: CategoryType) -> AppResult<()> {
        let find = |id: &str| keys.iter().find(|key| key.category_id == category && key.id == id)
            .ok_or_else(|| invalid("调度目标 Key 不属于当前客户端或已删除，请刷新后重试"));
        for (id, profile) in &self.profiles {
            let key = find(id)?;
            if profile.gemini && key.protocol.intermediate() != crate::model::Protocol::OpenaiChat {
                return Err(invalid("Gemini 原生转发需要在 Key 设置中选择 OpenAI Chat 协议"));
            }
        }
        for extension in &self.extensions { find(&extension.key_id)?; }
        Ok(())
    }

    pub fn validate(&self) -> AppResult<()> {
        if self.profiles.len() > 256 || self.profiles.iter().any(|(id, profile)| {
            !valid_text(id, 128) || profile.cache_minutes > 1440 || profile.capacity > 1_000_000_000_000
                || profile.alerts.len() > 5 || profile.alerts.iter().any(|level| !(1..=100).contains(level))
                || !(0..=32_503_680_000_000).contains(&profile.reset_at)
                || profile.hours > 8760 || profile.capacity > 0 && profile.hours == 0
        }) { return Err(invalid("额度周期、重置时间或缓存时长无效")); }
        let mut ids = std::collections::HashSet::new();
        if self.extensions.len() > 32 || self.extensions.iter().any(|rule| {
            !valid_text(&rule.id, 64) || !ids.insert(&rule.id) || !valid_text(&rule.key_id, 128)
                || !rule.model_prefix.is_empty() && !valid_text(&rule.model_prefix, 128)
        }) { return Err(invalid("路由扩展必须使用唯一名称、有效模型前缀和 Key，最多 32 项")); }
        Ok(())
    }
}

#[derive(Default)]
pub struct Progress {
    pub trace_id: std::sync::atomic::AtomicU64,
    pub failures: AtomicU32,
}

#[derive(Clone, Default)]
pub struct Meter {
    pub progress: Arc<Progress>,
    pub project: Option<String>,
    pub outcome: Outcome,
    pub options: Options,
    pub session: Option<String>,
    pub turn: Option<String>,
}

#[derive(Default, Clone, Copy)]
pub enum Outcome { #[default] Complete, Cancelled, Interrupted, FailedAttempt }

impl Meter {
    pub fn rank(&self, store: &Store, model: &str, keys: &mut [ProviderKey]) {
        self.order(store, model, keys, false);
    }

    pub(super) fn order(&self, store: &Store, model: &str, keys: &mut [ProviderKey], preview: bool) {
        let Some(category) = keys.first().map(|key| key.category_id) else { return; };
        let changes_order = self.options.extensions.iter().any(|rule| rule.enabled && rule.effect != Effect::Observe && model.starts_with(&rule.model_prefix));
        if keys.len() < 2 || self.options.strategy == Strategy::Order && !changes_order { return; }
        let over = crate::usage_cost::over_budget_ids(store, category);
        let stats = &store.routing_runtime.insights;
        let usage: HashMap<_, _> = if self.options.strategy == Strategy::Usage {
            store.token_usage_by_key().into_iter().filter(|row| row.category_id == category)
                .map(|row| (row.key_id, tokens(&row.usage))).collect()
        } else { HashMap::new() };
        let now = super::insights::now_ms();
        let windows = matches!(self.options.strategy, Strategy::Smart | Strategy::Pace | Strategy::Dynamic).then(|| stats.windows_for(keys));
        let rotation = if self.options.strategy != Strategy::Rotate { 0 } else if preview { stats.peek_rotation(category) } else { stats.rotation(category, self.turn.as_deref()) };
        for group in keys.chunk_by_mut(|first, other| crate::proxy::model_pool::same_routing_class(first, other, model, &over)) {
            if group.len() < 2 { continue; }
            group.rotate_left(rotation % group.len());
            if self.options.strategy != Strategy::Rotate || changes_order {
                self.sort_class(group, windows.as_ref(), model, now, &usage);
            }
        }
    }

    fn sort_class(&self, group: &mut [ProviderKey], windows: Option<&BTreeMap<String, Window>>, model: &str, now: i64, usage: &HashMap<String, u64>) {
        let strategy = self.options.strategy;
        let scores: Option<HashMap<_, _>> = windows.and_then(|windows| group.iter().map(|key| {
            let profile = self.options.profiles.get(&key.id)?;
            let (reset, period) = profile.window(now)?;
            let used = windows.get(&key.id).filter(|window| window.reset == reset).map_or(0, |window| window.used);
            let remaining = profile.capacity.saturating_sub(used) as f64 / profile.capacity as f64;
            let score = match strategy {
                Strategy::Smart => (reset - now) as f64,
                Strategy::Pace | Strategy::Dynamic => (reset - now) as f64 / period as f64 - remaining,
                _ => 0.0,
            };
            let risk = profile.adaptive && windows.get(&key.id).filter(|window| window.reset == reset)
                .and_then(|window| window.forecast(profile.capacity, now)).is_some_and(|at| at < reset);
            Some((key.id.clone(), (used >= profile.capacity, risk, (score * 100_000.0) as i64)))
        }).collect());
        group.sort_by_cached_key(|key| {
            let (exhausted, risk, rank) = match strategy {
                Strategy::Usage => (false, false, usage.get(&key.id).copied().unwrap_or_default().min(i64::MAX as u64) as i64),
                Strategy::Smart | Strategy::Pace | Strategy::Dynamic => scores.as_ref().and_then(|values| values.get(&key.id)).copied().unwrap_or_default(),
                _ => (false, false, 0),
            };
            let health = if strategy == Strategy::Dynamic && scores.is_some() { key.health.fail_count } else { 0 };
            let effect = self.options.extensions.iter().find(|rule| rule.enabled && rule.key_id == key.id
                && model.starts_with(&rule.model_prefix) && rule.effect != Effect::Observe)
                .map_or(0, |rule| if rule.effect == Effect::Prefer { -1 } else { 1 });
            (exhausted, risk, health, effect, rank)
        });
    }

    fn needs_measurement(&self, key: &str, model: &str) -> bool {
        self.session.is_some() || self.options.profiles.get(key).is_some_and(|profile| profile.capacity > 0)
            || self.options.extensions.iter().any(|rule| rule.enabled && rule.key_id == key && model.starts_with(&rule.model_prefix))
    }

    pub fn settle(&self, store: &Store, category: CategoryType, key: &str, model: &str, usage: Option<TokenUsage>) {
        if !self.needs_measurement(key, model) { return; }
        let config = store.config.read();
        let Some(provider) = config.keys.iter().find(|provider| provider.id == key && provider.category_id == category) else { return; };
        store.routing_runtime.insights.record(self, category, key, model, provider.cost_multiplier.as_deref(), usage);
    }

    pub fn failed_usage(&self, store: &Store, key: &ProviderKey, model: &str, raw: &str) {
        if !self.needs_measurement(&key.id, model) { return; }
        let response = (raw.len() <= 131_072).then(|| serde_json::from_str(raw).ok()).flatten();
        let amount = response.as_ref().and_then(crate::upstream::extract_usage);
        let attempt = Self { outcome: Outcome::FailedAttempt, ..self.clone() };
        attempt.settle(store, key.category_id, &key.id, model, amount);
    }
}

pub fn tokens(usage: &TokenUsage) -> u64 {
    usage.input.saturating_add(usage.output).saturating_add(usage.cache_read).saturating_add(usage.cache_creation)
}
