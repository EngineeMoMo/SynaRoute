use super::config::{AffinityMode, RouteGroup, SceneRoute};
use crate::model::{CategoryType, TokenUsage};
use parking_lot::{Mutex, ReentrantMutex};
use serde::Serialize;
use std::{collections::{BTreeMap, HashMap}, sync::{Arc, atomic::{AtomicBool, AtomicU64, Ordering}}, time::{Duration, Instant}};

pub const SESSION_TTL: Duration = Duration::from_secs(24 * 3600);
pub const CACHE_AFFINITY_MIN_TOKENS: u64 = 1_024;
pub const CACHE_AFFINITY_COLD_TTL: Duration = Duration::from_secs(5 * 60);
const MAX_SESSIONS: usize = 1024;
#[derive(Clone, Debug)]
pub struct Binding {
    pub key_id: String,
    pub real_model: String,
    pub ticket: u64,
    pub cache_tokens: u64,
    pub cache_until: Option<Instant>,
}
#[derive(Clone, Debug)]
pub struct TurnState {
    pub turn: String,
    pub position: usize,
    pub generation: u64,
    pub model: Option<String>,
    pub previous_model: Option<String>,
    pub binding: Option<Binding>,
    pub fingerprint: String,
    pub touched: Instant,
}
#[derive(Clone, Debug)]
pub struct Lease {
    pub durable: Option<String>,
    pub cache_profiles: BTreeMap<String, super::dispatch::Profile>,
    pub session: String,
    pub turn: String,
    pub generation: u64,
    pub category: CategoryType,
    pub ticket: u64,
    pub failed: Arc<AtomicBool>,
    pub upstream: Option<Arc<super::upstream_identity::Snapshot>>,
}
#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Activity {
    pub category_id: Option<CategoryType>,
    pub observed_at: i64,
    pub identity: String,
    pub selection: String,
    pub selected_model: Option<String>,
    pub kept_key: Option<String>,
    pub privacy: String,
    pub findings: BTreeMap<String, usize>,
    pub blocked: u64,
    pub checked: u64,
}
#[derive(Clone)]
pub struct CachedDecision { pub rule: Option<String>, pub expires: Instant }

#[derive(Default)]
pub struct Runtime {
    pub(crate) gemini_signatures: Arc<crate::proxy::gemini::SignatureCache>,
    pub history_failed: AtomicBool,
    pub traces: Mutex<BTreeMap<CategoryType, super::simulator::Trace>>,
    pub library: super::library::Library,
    pub insights: super::insights::Insights,
    pub edit: ReentrantMutex<()>,
    pub sessions: Mutex<HashMap<(CategoryType, String), TurnState>>,
    pub(super) responses: Mutex<HashMap<(CategoryType, String, String), super::continuations::ObservedResponse>>,
    pub activities: Mutex<BTreeMap<CategoryType, Activity>>,
    pub decisions: Mutex<HashMap<String, CachedDecision>>,
    pub cooldowns: Mutex<HashMap<String, Instant>>,
    pub judges: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    pub previews: Mutex<HashMap<String, PendingScene>>,
    sequence: AtomicU64,
    upstream_revisions: Mutex<BTreeMap<CategoryType, u64>>,
}

pub struct PendingScene {
    pub scene_id: String,
    pub fingerprint: String,
    pub routes: Vec<SceneRoute>,
    pub files: Vec<crate::tools::scene_config::PreparedCategory>,
    pub expires: Instant,
}

impl Runtime {
    pub fn open(config: &std::path::Path) -> Self {
        Self { insights: super::insights::Insights::open(config), library: super::library::Library::open(config), ..Default::default() }
    }
    pub fn upstream_revision(&self, category: CategoryType) -> u64 {
        self.upstream_revisions.lock().get(&category).copied().unwrap_or_default()
    }
    pub fn invalidate_upstream(&self, category: CategoryType) {
        self.upstream_revisions.lock().insert(category, self.next());
        self.reset(category);
    }
    pub fn current_upstream(&self, lease: &Lease) -> bool {
        lease.upstream.as_ref().is_none_or(|snapshot| snapshot.revision == self.upstream_revision(lease.category))
    }
    pub fn next(&self) -> u64 { self.sequence.fetch_add(1, Ordering::Relaxed) + 1 }
    pub fn reset(&self, category: CategoryType) {
        self.clear(category, true);
    }
    pub fn clear_live(&self, category: CategoryType) {
        self.clear(category, false);
    }
    fn clear(&self, category: CategoryType, persistent: bool) {
        let mut sessions = self.sessions.lock();
        sessions.retain(|(cat, _), _| *cat != category);
        if persistent { self.insights.reset(category); }
        drop(sessions);
        self.gemini_signatures.clear(category);
        self.responses.lock().retain(|(cat, _, _), _| *cat != category);
        self.activities.lock().remove(&category);
    }
    pub fn begin(&self, category: CategoryType, session: &str, turn: &str, position: usize, fingerprint: &str, mode: AffinityMode) -> Option<Lease> {
        let mut sessions = self.sessions.lock();
        sessions.retain(|_, state| state.touched.elapsed() < SESSION_TTL);
        let key = (category, session.to_owned());
        if !sessions.contains_key(&key) && sessions.len() >= MAX_SESSIONS { return None; }
        let state = sessions.entry(key).or_insert_with(|| TurnState {
            turn: turn.into(), position, generation: self.next(), model: None, previous_model: None, binding: None, fingerprint: fingerprint.into(), touched: Instant::now(),
        });
        if state.fingerprint != fingerprint {
            *state = TurnState { turn: turn.into(), position, generation: self.next(), model: None, previous_model: None, binding: None, fingerprint: fingerprint.into(), touched: Instant::now() };
        }
        if position < state.position || position == state.position && state.turn != turn { return None; }
        if state.turn != turn {
            state.turn = turn.into();
            state.position = position;
            state.generation = self.next();
            state.model = None;
            if !matches!(mode, AffinityMode::Session | AffinityMode::Cache) { state.binding = None; }
        }
        state.touched = Instant::now();
        Some(Lease { session: session.into(), turn: turn.into(), generation: state.generation, category, ticket: self.next(), failed: Arc::new(AtomicBool::new(false)), upstream: None, durable: None, cache_profiles: BTreeMap::new() })
    }
    pub fn restore_cache(&self, lease: &Lease) {
        let Some(fingerprint) = &lease.durable else { return; };
        let mut sessions = self.sessions.lock();
        let Some(state) = sessions.get_mut(&(lease.category, lease.session.clone())) else { return; };
        if state.binding.is_some() || state.generation != lease.generation { return; }
        let Some(warm) = self.insights.restore(&lease.session, lease.category, fingerprint) else { return; };
        let left = warm.expires.saturating_sub(super::insights::now_ms());
        if !(1..=86_400_000).contains(&left) { return; }
        state.binding = Some(Binding { key_id: warm.key, real_model: warm.model, ticket: 0,
            cache_tokens: warm.tokens, cache_until: Some(Instant::now() + Duration::from_millis(left as u64)) });
    }
    pub fn state(&self, lease: &Lease) -> Option<TurnState> {
        self.sessions.lock().get(&(lease.category, lease.session.clone()))
            .filter(|s| s.generation == lease.generation && s.turn == lease.turn).cloned()
    }
    pub fn choose(&self, lease: &Lease, model: &str) -> Option<String> {
        let mut sessions = self.sessions.lock();
        let state = sessions.get_mut(&(lease.category, lease.session.clone()))?;
        if state.generation != lease.generation || state.turn != lease.turn { return None; }
        Some(state.model.get_or_insert_with(|| model.into()).clone())
    }
    pub fn served(&self, lease: &Lease, key_id: &str, real_model: &str) {
        if lease.failed.load(Ordering::Acquire) { return; }
        if let Some(state) = self.sessions.lock().get_mut(&(lease.category, lease.session.clone())) {
            if state.generation == lease.generation && state.turn == lease.turn
                && state.binding.as_ref().is_none_or(|b| b.ticket <= lease.ticket) {
                if lease.failed.load(Ordering::Acquire) { return; }
                state.previous_model = state.model.clone();
                if lease.durable.is_some() { self.insights.remember(&lease.session, None); }
                state.binding = Some(Binding { key_id: key_id.into(), real_model: real_model.into(), ticket: lease.ticket, cache_tokens: 0, cache_until: None });
            }
        }
    }
    pub fn record_cache_usage(&self, lease: &Lease, usage: &TokenUsage) {
        let cache_tokens = usage.cache_read.saturating_add(usage.cache_creation);
        let mut sessions = self.sessions.lock();
        let Some(state) = sessions.get_mut(&(lease.category, lease.session.clone())) else { return; };
        let Some(binding) = state.binding.as_mut() else { return; };
        if state.generation != lease.generation || state.turn != lease.turn || binding.ticket != lease.ticket || lease.failed.load(Ordering::Acquire) {
            return;
        }
        let profile = lease.cache_profiles.get(&binding.key_id);
        let cache_tokens = if cache_tokens == 0 && profile.is_some_and(|item| item.infer_write) { usage.input } else { cache_tokens };
        let ttl = profile.filter(|item| item.cache_minutes > 0).map_or(CACHE_AFFINITY_COLD_TTL,
            |item| Duration::from_secs(u64::from(item.cache_minutes) * 60));
        binding.cache_tokens = cache_tokens;
        binding.cache_until = (cache_tokens >= CACHE_AFFINITY_MIN_TOKENS).then(|| Instant::now() + ttl);
        if let Some(fingerprint) = &lease.durable {
            self.insights.remember(&lease.session, binding.cache_until.filter(|_| binding.real_model.len() <= 512).map(|_| super::insights::Warm {
                category: lease.category, key: binding.key_id.clone(), model: binding.real_model.clone(), fingerprint: fingerprint.clone(),
                tokens: cache_tokens, expires: super::insights::now_ms() + ttl.as_millis() as i64,
            }));
        }
    }
    pub fn cache_binding_is_warm(&self, lease: &Lease) -> bool {
        self.sessions.lock().get(&(lease.category, lease.session.clone()))
            .filter(|state| state.generation == lease.generation && state.turn == lease.turn)
            .and_then(|state| state.binding.as_ref())
            .is_some_and(|binding| binding.cache_tokens >= CACHE_AFFINITY_MIN_TOKENS && binding.cache_until.is_some_and(|until| until > Instant::now()))
    }
    pub fn failed(&self, lease: &Lease) {
        lease.failed.store(true, Ordering::Release);
        self.responses.lock().retain(|(category, session, _), response| *category != lease.category || session != &lease.session || response.binding.ticket != lease.ticket);
        if let Some(state) = self.sessions.lock().get_mut(&(lease.category, lease.session.clone())) {
            if state.generation == lease.generation && state.binding.as_ref().is_some_and(|b| b.ticket == lease.ticket) {
                state.binding = None;
                if lease.durable.is_some() { self.insights.remember(&lease.session, None); }
            }
        }
    }
    pub fn forget_key(&self, lease: &Lease, key_id: &str) {
        if let Some(state) = self.sessions.lock().get_mut(&(lease.category, lease.session.clone())) {
            if state.generation == lease.generation && state.turn == lease.turn
                && state.binding.as_ref().is_some_and(|b| b.key_id == key_id && b.ticket <= lease.ticket) {
                state.binding = None;
                if lease.durable.is_some() { self.insights.remember(&lease.session, None); }
            }
        }
    }
    pub fn update(&self, category: CategoryType, update: impl FnOnce(&mut Activity)) {
        let mut activities = self.activities.lock();
        let activity = activities.entry(category).or_default();
        activity.category_id = Some(category);
        activity.observed_at = jiff::Timestamp::now().as_millisecond();
        update(activity);
    }
    pub fn judge_gate(&self, key: &str) -> Option<Arc<tokio::sync::Mutex<()>>> {
        let mut judges = self.judges.lock();
        judges.retain(|_, lock| Arc::strong_count(lock) > 1);
        if judges.len() >= 256 && !judges.contains_key(key) { return None; }
        Some(judges.entry(key.into()).or_default().clone())
    }
    pub fn cached(&self, key: &str) -> Option<Option<String>> {
        let mut decisions = self.decisions.lock();
        decisions.retain(|_, c| c.expires > Instant::now());
        decisions.get(key).map(|c| c.rule.clone())
    }
    pub fn cache(&self, key: String, rule: Option<String>) {
        let mut decisions = self.decisions.lock();
        decisions.retain(|_, c| c.expires > Instant::now());
        if decisions.len() >= 512 { decisions.clear(); }
        decisions.insert(key, CachedDecision { rule, expires: Instant::now() + Duration::from_secs(600) });
    }
}

pub fn group_fingerprint(group: &RouteGroup) -> String {
    super::hash_bytes(&serde_json::to_vec(group).unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn routing_matrix_same_turn_late_failure_and_failed_candidate() {
        let rt = Runtime::default();
        let old = rt.begin(CategoryType::Codex, "s", "t", 1, "cfg", AffinityMode::Session).unwrap();
        rt.choose(&old, "model"); rt.served(&old, "first", "model");
        let new = rt.begin(CategoryType::Codex, "s", "t", 1, "cfg", AffinityMode::Session).unwrap();
        rt.forget_key(&new, "first");
        assert!(rt.state(&new).unwrap().binding.is_none());
        rt.served(&new, "second", "model");
        rt.failed(&old); rt.served(&old, "first", "model"); rt.forget_key(&old, "second");
        assert_eq!(rt.state(&new).unwrap().binding.unwrap().key_id, "second");
        rt.failed(&new); rt.served(&new, "second", "model");
        assert!(rt.state(&new).unwrap().binding.is_none());
    }

    #[test]
    fn routing_matrix_category_capacity_and_expiration() {
        let rt = Runtime::default();
        let a = rt.begin(CategoryType::Codex, "s", "t", 1, "cfg", AffinityMode::Session).unwrap();
        rt.served(&a, "a", "m");
        let b = rt.begin(CategoryType::ClaudeCli, "s", "t", 1, "cfg", AffinityMode::Session).unwrap();
        assert!(rt.state(&b).unwrap().binding.is_none());
        for n in 2..MAX_SESSIONS { assert!(rt.begin(CategoryType::Codex, &n.to_string(), "t", 1, "cfg", AffinityMode::Turn).is_some()); }
        assert!(rt.begin(CategoryType::Codex, "overflow", "t", 1, "cfg", AffinityMode::Turn).is_none());
        rt.sessions.lock().get_mut(&(CategoryType::Codex, "s".into())).unwrap().touched = Instant::now() - SESSION_TTL - Duration::from_secs(1);
        assert!(rt.begin(CategoryType::Codex, "overflow", "t", 1, "cfg", AffinityMode::Turn).is_some());
        assert!(rt.state(&a).is_none());
    }

    #[test]
    fn late_outcomes_cannot_replace_newer_turns_or_keys() {
        let rt = Runtime::default();
        let a = rt.begin(CategoryType::Codex, "s", "turn1", 1, "cfg", AffinityMode::Session).unwrap();
        rt.choose(&a, "a"); rt.served(&a, "key-a", "model-a");
        let b = rt.begin(CategoryType::Codex, "s", "turn2", 2, "cfg", AffinityMode::Session).unwrap();
        assert_eq!(rt.state(&b).unwrap().binding.unwrap().key_id, "key-a");
        rt.choose(&b, "b"); rt.served(&b, "key-b", "model-b"); rt.failed(&a); rt.served(&a, "key-a", "model-a");
        assert_eq!(rt.state(&b).unwrap().binding.unwrap().key_id, "key-b");
        assert!(rt.begin(CategoryType::Codex, "s", "turn1", 1, "cfg", AffinityMode::Session).is_none());
        rt.reset(CategoryType::Codex); rt.served(&b, "key-b", "model-b");
        assert!(rt.state(&b).is_none());
    }
    #[test]
    fn turn_mode_and_configuration_changes_release_bindings() {
        let rt = Runtime::default();
        let a = rt.begin(CategoryType::ClaudeCli, "s", "1", 1, "cfg", AffinityMode::Turn).unwrap();
        rt.served(&a, "a", "m");
        let b = rt.begin(CategoryType::ClaudeCli, "s", "2", 2, "cfg", AffinityMode::Turn).unwrap();
        assert!(rt.state(&b).unwrap().binding.is_none());
        rt.served(&b, "b", "m");
        let changed = rt.begin(CategoryType::ClaudeCli, "s", "2", 2, "new", AffinityMode::Session).unwrap();
        assert!(rt.state(&changed).unwrap().binding.is_none());
        rt.failed(&changed); rt.served(&changed, "x", "m");
        assert!(rt.state(&changed).unwrap().binding.is_none());
    }

    #[test]
    fn cache_affinity_requires_the_threshold_before_becoming_warm() {
        let rt = Runtime::default();
        let first = rt.begin(CategoryType::Codex, "cache", "1", 1, "cfg", AffinityMode::Cache).unwrap();
        rt.choose(&first, "model");
        rt.served(&first, "key-a", "model");
        assert!(!rt.cache_binding_is_warm(&first));
        rt.record_cache_usage(&first, &TokenUsage { input: 100, output: 1, cache_read: CACHE_AFFINITY_MIN_TOKENS - 1, cache_creation: 0 });
        assert!(!rt.cache_binding_is_warm(&first));
        rt.record_cache_usage(&first, &TokenUsage { input: 100, output: 1, cache_read: CACHE_AFFINITY_MIN_TOKENS, cache_creation: 0 });
        assert!(rt.cache_binding_is_warm(&first));
    }

    #[test]
    fn failed_cache_candidate_cannot_rewrite_affinity_and_expiry_releases_it() {
        let rt = Runtime::default();
        let first = rt.begin(CategoryType::Codex, "cache", "1", 1, "cfg", AffinityMode::Cache).unwrap();
        rt.choose(&first, "model");
        rt.served(&first, "key-a", "model");
        rt.record_cache_usage(&first, &TokenUsage { input: 100, output: 1, cache_read: CACHE_AFFINITY_MIN_TOKENS, cache_creation: 0 });
        assert!(rt.cache_binding_is_warm(&first));
        rt.failed(&first);
        assert!(rt.state(&first).unwrap().binding.is_none());

        let second = rt.begin(CategoryType::Codex, "cache", "2", 2, "cfg", AffinityMode::Cache).unwrap();
        assert!(rt.state(&second).unwrap().binding.is_none());
        rt.choose(&second, "model");
        rt.served(&second, "key-b", "model");
        rt.record_cache_usage(&second, &TokenUsage { input: 100, output: 1, cache_read: CACHE_AFFINITY_MIN_TOKENS, cache_creation: 0 });
        rt.sessions.lock().get_mut(&(CategoryType::Codex, "cache".into())).unwrap()
            .binding.as_mut().unwrap().cache_until = Some(Instant::now() - Duration::from_secs(1));
        assert!(!rt.cache_binding_is_warm(&second));
    }
}
