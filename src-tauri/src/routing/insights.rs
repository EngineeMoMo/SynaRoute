use super::dispatch::{tokens, Meter, Outcome};
use hashlink::LinkedHashMap;
use crate::model::{CategoryType, TokenUsage};
use crate::skills::files::check_ancestors;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::{collections::{BTreeMap, HashMap}, path::{Path, PathBuf}, sync::atomic::{AtomicBool, Ordering}};

const MAX_ROWS: usize = 2048;
const MAX_BYTES: u64 = 8 * 1024 * 1024;
pub(super) fn now_ms() -> i64 { jiff::Timestamp::now().as_millisecond() }

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Window {
    pub used: u64, pub reset: i64, pub since: i64, pub baseline: u64,
    pub samples: u32, pub last: i64, pub notified: u8,
}

impl Window {
    pub fn forecast(&self, capacity: u64, now: i64) -> Option<i64> {
        let elapsed = self.last.saturating_sub(self.since);
        let consumed = self.used.saturating_sub(self.baseline);
        if self.samples < 4 || elapsed < 300_000 || consumed == 0 || now < self.last || now - self.last > 3_600_000 || self.reset <= now { return None; }
        let left = capacity.saturating_sub(self.used) as f64 * elapsed as f64 / consumed as f64;
        Some(now.saturating_add(left as i64))
    }

    fn observe(&mut self, now: i64, count: u64, profile: &super::dispatch::Profile) -> Option<u8> {
        self.used = self.used.saturating_add(count);
        if self.samples == 0 || now < self.last || now - self.last > 3_600_000 {
            self.since = now;
            self.baseline = self.used;
            self.samples = 0;
        }
        self.last = now;
        self.samples = self.samples.saturating_add(1);
        let level = profile.alerts.iter().copied().filter(|level| *level > self.notified && self.used.saturating_mul(100) >= u64::from(*level) * profile.capacity).max()?;
        self.notified = level;
        Some(level)
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Warm {
    pub category: CategoryType,
    pub key: String,
    pub model: String,
    pub fingerprint: String,
    pub expires: i64,
    pub tokens: u64,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Bill {
    pub project: Option<String>,
    pub day: String,
    pub cancelled: u64,
    pub interrupted: u64,
    pub attempts_failed: u64,
    pub retry_nano: u64,
    pub retry_unknown: u64,
    pub category: CategoryType,
    pub session: String,
    pub key_id: String,
    pub model: String,
    pub requests: u64,
    pub failovers: u64,
    pub usage: TokenUsage,
    pub cost_nano: u64,
    pub savings_nano: i64,
    pub missing: u64,
    pub unpriced: u64,
    pub updated_at: i64,
}

type RowKey = (CategoryType, String, String, String, Option<String>, String);
type Rows = LinkedHashMap<RowKey, Bill>;

mod rows {
    use super::*;
    pub fn serialize<S: serde::Serializer>(data: &Rows, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_seq(data.values().rev())
    }
    pub fn deserialize<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Rows, D::Error> {
        let entries = Vec::<Bill>::deserialize(deserializer)?;
        let mut rows = Rows::new();
        for row in entries.into_iter().rev() {
            let key = (row.category, row.session.clone(), row.key_id.clone(), row.model.clone(), row.project.clone(), row.day.clone());
            if rows.insert(key, row).is_some() { return Err(serde::de::Error::custom("duplicate billing row")); }
        }
        Ok(rows)
    }
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    #[serde(with = "rows")]
    rows: Rows,
    pub windows: BTreeMap<String, Window>,
    pub observations: BTreeMap<String, u64>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub projects: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub write_failed: bool,
}

#[derive(Clone, Serialize, Deserialize)]
struct Snapshot {
    version: u8,
    report: Report,
    warm: BTreeMap<String, Warm>,
}

impl Default for Snapshot {
    fn default() -> Self { Self { version: 1, report: Report::default(), warm: BTreeMap::new() } }
}

impl Snapshot {
    fn prune(&mut self, now: i64) -> bool {
        let before = self.warm.len() + self.report.windows.len();
        self.warm.retain(|_, row| row.expires > now && row.expires <= now + 86_400_000);
        self.report.windows.retain(|_, row| row.reset > now);
        before != self.warm.len() + self.report.windows.len()
    }
}

#[derive(Default)]
struct Rotation {
    counter: usize,
    seen: HashMap<String, usize>,
}

#[derive(Default)]
pub struct Insights {
    path: Option<PathBuf>,
    state: Mutex<Snapshot>,
    rotation: Mutex<HashMap<CategoryType, Rotation>>,
    dirty: AtomicBool,
    write_failed: AtomicBool,
    writer: Mutex<()>,
}

impl Insights {
    pub fn open(config: &Path) -> Self {
        let path = config.with_file_name("routing-insights.json");
        if check_ancestors(&path).is_err() { return Self::default(); }
        let mut state = match std::fs::symlink_metadata(&path) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Snapshot::default(),
            Ok(meta) if meta.is_file() && meta.len() <= MAX_BYTES => {
                let Some(snapshot) = std::fs::read(&path).ok().and_then(|data| serde_json::from_slice::<Snapshot>(&data).ok())
                    .filter(|data| data.version == 1 && data.report.rows.len() <= MAX_ROWS && data.warm.len() <= 1024
                        && data.report.windows.len() <= 1024 && data.report.observations.len() <= 512)
                else { return Self::default(); };
                snapshot
            }
            _ => return Self::default(),
        };
        let dirty = AtomicBool::new(state.prune(now_ms()));
        Self { path: Some(path), state: Mutex::new(state), dirty, ..Default::default() }
    }

    fn write(&self, snapshot: &Snapshot) -> bool {
        let saved = self.path.as_ref().filter(|path| check_ancestors(path).is_ok())
            .is_some_and(|path| serde_json::to_vec(snapshot).ok()
                .filter(|bytes| bytes.len() <= MAX_BYTES as usize)
                .is_some_and(|bytes| crate::secret::atomic_write(path, &bytes).is_ok()));
        self.write_failed.store(!saved, Ordering::Release);
        saved
    }

    pub fn flush(&self) -> bool {
        let _guard = self.writer.lock();
        if self.path.is_none() { return false; }
        let snapshot = {
            let mut data = self.state.lock();
            let expired = data.prune(now_ms());
            if !self.dirty.swap(false, Ordering::AcqRel) && !expired { return true; }
            data.clone()
        };
        let saved = self.write(&snapshot);
        if !saved { self.dirty.store(true, Ordering::Release); }
        saved
    }

    fn report(&self, clear: bool, summary: bool) -> Result<Report, String> {
        if self.path.is_none() { return Err("本地会话账本无法读取，已保护原文件".into()); }
        let _guard = clear.then(|| self.writer.lock());
        let mut data = self.state.lock();
        if data.prune(now_ms()) { self.dirty.store(true, Ordering::Release); }
        if clear {
            let mut next = Snapshot { warm: data.warm.clone(), ..Default::default() };
            next.report.windows.clone_from(&data.report.windows);
            if !self.write(&next) {
                self.dirty.store(true, Ordering::Release);
                return Err("清除记录未能写入磁盘，原记录已保留".into());
            }
            *data = next;
            self.dirty.store(false, Ordering::Release);
        }
        Ok(Report {
            rows: if summary { Rows::new() } else { data.report.rows.clone() },
            observations: data.report.observations.clone(),
            projects: BTreeMap::new(),
            windows: data.report.windows.clone(),
            write_failed: self.write_failed.load(Ordering::Acquire),
        })
    }

    pub fn rotation(&self, category: CategoryType, turn: Option<&str>) -> usize {
        let mut rotations = self.rotation.lock();
        let Rotation { counter, seen } = rotations.entry(category).or_default();
        if let Some(index) = turn.and_then(|id| seen.get(id)) { return *index; }
        let index = *counter;
        *counter = counter.wrapping_add(1);
        if let Some(id) = turn {
            if seen.len() >= 1024 { seen.clear(); }
            seen.insert(id.to_owned(), index);
        }
        index
    }

    pub fn peek_rotation(&self, category: CategoryType) -> usize {
        self.rotation.lock().get(&category).map_or(0, |state| state.counter)
    }

    pub fn windows_for(&self, keys: &[crate::model::ProviderKey]) -> BTreeMap<String, Window> {
        let state = self.state.lock();
        keys.iter().filter_map(|key| state.report.windows.get(&key.id).map(|window| (key.id.clone(), window.clone()))).collect()
    }

    pub fn restore(&self, session: &str, category: CategoryType, fingerprint: &str) -> Option<Warm> {
        self.state.lock().warm.get(session).filter(|row| row.category == category
            && row.fingerprint == fingerprint && row.expires > now_ms()).cloned()
    }

    pub fn remember(&self, session: &str, warm: Option<Warm>) {
        let mut state = self.state.lock();
        let removed = state.warm.remove(session).is_some();
        if let Some(warm) = warm {
            if state.warm.len() >= 1024 {
                let oldest = state.warm.iter().min_by_key(|(_, value)| value.expires).map(|(id, _)| id.clone());
                if let Some(id) = oldest { state.warm.remove(&id); }
            }
            state.warm.insert(session.into(), warm);
        } else if !removed { return; }
        self.dirty.store(true, Ordering::Release);
    }

    pub fn reset(&self, category: CategoryType) {
        self.rotation.lock().remove(&category);
        let mut state = self.state.lock();
        let before = state.warm.len();
        state.warm.retain(|_, warm| warm.category != category);
        if state.warm.len() != before { self.dirty.store(true, Ordering::Release); }
    }

    pub fn purge(&self, key: &str) -> bool {
        let mut state = self.state.lock();
        let count = state.report.rows.len() + state.report.windows.len() + state.warm.len();
        state.report.rows.retain(|_, row| row.key_id != key);
        state.report.windows.remove(key);
        state.warm.retain(|_, row| row.key != key);
        if state.report.rows.len() + state.report.windows.len() + state.warm.len() != count {
            self.dirty.store(true, Ordering::Release);
        }
        drop(state);
        self.flush()
    }

    pub fn record(&self, meter: &Meter, category: CategoryType, key: &str, model: &str, multiplier: Option<&str>, usage: Option<TokenUsage>) {
        let now = now_ms();
        let mut state = self.state.lock();
        let report = &mut state.report;
        self.dirty.store(true, Ordering::Release);
        if let Some((reset, _)) = meter.options.profiles.get(key).and_then(|profile| profile.window(now)) {
            if report.windows.len() >= 1024 { report.windows.retain(|_, window| window.reset > now); }
            if report.windows.len() < 1024 || report.windows.contains_key(key) {
                let window = report.windows.entry(key.into()).or_default();
                if window.reset != reset { *window = Window { reset, ..Default::default() }; }
                if let Some(level) = usage.and_then(|amount| window.observe(now, tokens(&amount), &meter.options.profiles[key])) {
                    #[cfg(not(test))]
                    tauri::async_runtime::spawn_blocking(move || crate::notification::notify("SynaRoute · 额度提醒 / Quota alert", &format!("{} · 本机用量已达 {level}% / Local usage reached {level}%", category.as_str())));
                    #[cfg(test)]
                    let _ = level;
                }
            }
        }
        for rule in &meter.options.extensions {
            if rule.enabled && rule.key_id == key && model.starts_with(&rule.model_prefix) {
                let name = format!("{}:{}", category.as_str(), rule.id);
                if report.observations.len() < 512 || report.observations.contains_key(&name) {
                    let count = report.observations.entry(name).or_default();
                    *count = count.saturating_add(1);
                }
            }
        }
        let Some(session) = &meter.session else { return; };
        if model.len() > 512 || key.len() > 128 { return; }
        let day = crate::usage_store::local_date_string(now);
        let index = (category, session.clone(), key.to_owned(), model.to_owned(), meter.project.clone(), day.clone());
        let mut row = report.rows.remove(&index).unwrap_or_else(|| Bill {
            category, session: session.clone(), key_id: key.into(), model: model.into(), day, project: meter.project.clone(), ..Default::default()
        });
        row.updated_at = now;
        match meter.outcome {
            Outcome::Complete => {},
            Outcome::Cancelled => row.cancelled = row.cancelled.saturating_add(1),
            Outcome::Interrupted => row.interrupted = row.interrupted.saturating_add(1),
            Outcome::FailedAttempt => {
                row.attempts_failed = row.attempts_failed.saturating_add(1);
                if let Some(cost) = usage.and_then(|amount| crate::pricing::estimate_cost(&amount, Some(model), multiplier).0) {
                    row.retry_nano = row.retry_nano.saturating_add(cost);
                } else { row.retry_unknown = row.retry_unknown.saturating_add(1); }
            }
        }
        if !matches!(meter.outcome, Outcome::FailedAttempt) {
            row.requests = row.requests.saturating_add(1);
            row.failovers = row.failovers.saturating_add(u64::from(meter.progress.failures.load(Ordering::Relaxed)));
        }
        if let Some(amount) = usage {
            row.usage.input = row.usage.input.saturating_add(amount.input);
            row.usage.output = row.usage.output.saturating_add(amount.output);
            row.usage.cache_read = row.usage.cache_read.saturating_add(amount.cache_read);
            row.usage.cache_creation = row.usage.cache_creation.saturating_add(amount.cache_creation);
            if let Some(cost) = crate::pricing::estimate_cost(&amount, Some(model), multiplier).0 {
                row.cost_nano = row.cost_nano.saturating_add(cost);
                let cold = TokenUsage { input: amount.input.saturating_add(amount.cache_read).saturating_add(amount.cache_creation), output: amount.output, ..Default::default() };
                let full = crate::pricing::estimate_cost(&cold, Some(model), multiplier).0.unwrap_or(cost);
                let delta = i128::from(full) - i128::from(cost);
                row.savings_nano = row.savings_nano.saturating_add(delta.clamp(i128::from(i64::MIN), i128::from(i64::MAX)) as i64);
            } else { row.unpriced = row.unpriced.saturating_add(1); }
        } else { row.missing = row.missing.saturating_add(1); }
        report.rows.insert(index, row);
        if report.rows.len() > MAX_ROWS { report.rows.pop_front(); }
    }
}

#[tauri::command]
pub async fn save_cost_report(app: tauri::AppHandle, csv: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    if csv.len() > 8 * 1024 * 1024 || !csv.starts_with("\u{feff}\"day\",\"client\",") || csv.contains('\0') { return Err("无效的 CSV 报告".into()); }
    let (sender, receiver) = tokio::sync::oneshot::channel();
    app.dialog().file().set_file_name("SynaRoute-costs.csv").add_filter("CSV", &["csv"]).save_file(move |file| { let _ = sender.send(file); });
    let Some(file) = receiver.await.ok().flatten() else { return Ok(None); };
    let path = file.into_path().map_err(|error| error.to_string())?;
    if path.extension().is_none_or(|extension| !extension.eq_ignore_ascii_case("csv")) { return Err("请选择 .csv 文件".into()); }
    check_ancestors(&path).map_err(|error| error.to_string())?;
    crate::secret::atomic_write(&path, csv.as_bytes()).map_err(|error| error.to_string())?;
    Ok(Some(path.display().to_string()))
}

#[tauri::command]
pub async fn routing_insights(state: tauri::State<'_, crate::AppState>, clear: bool, summary: Option<bool>) -> Result<Report, String> {
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut report = store.routing_runtime.insights.report(clear, summary.unwrap_or(false))?;
        if !summary.unwrap_or(false) {
            if let Ok(catalog) = store.routing_runtime.library.catalog() {
                for project in catalog.workspaces.iter().map(|item| &item.path).chain(catalog.active_project.iter()) {
                    report.projects.insert(super::hash_bytes(project.as_bytes())[..16].into(), project.clone());
                }
            }
        }
        Ok(report)
    })
        .await.map_err(|_| "读取会话账本失败".to_owned())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn forecast_waits_for_samples_and_alerts_only_on_crossing() {
        let profile = super::super::dispatch::Profile { capacity: 100, alerts: vec![70, 85, 95], ..Default::default() };
        let mut window = Window { reset: 9_000_000, ..Default::default() };
        for time in [0, 100_000, 200_000] {
            assert!(window.observe(time, 20, &profile).is_none());
            assert_eq!(window.forecast(100, time), None);
        }
        assert_eq!(window.observe(300_000, 20, &profile), Some(70));
        assert_eq!(window.forecast(100, 300_000), Some(400_000));
        assert_eq!(window.observe(300_001, 1, &profile), None);
        assert_eq!(window.observe(300_002, 18, &profile), Some(95));
        assert_eq!(window.forecast(100, 4_000_000), None);
    }

    #[test]
    fn concurrent_session_rollover_is_bounded_and_mergeable() {
        let root = crate::tests::tempdir();
        let path = root.path().join("config.json");
        let ledger = Insights::open(&path);
        let start = std::time::Instant::now();
        std::thread::scope(|scope| {
            for worker in 0..4 {
                let ledger = &ledger;
                scope.spawn(move || {
                    for index in 0..1024 {
                        let meter = Meter { session: Some(format!("{worker}-{index}")), ..Default::default() };
                        ledger.record(&meter, CategoryType::Codex, "key", "test", None, None);
                    }
                });
            }
        });
        assert!(ledger.flush());
        eprintln!("4096 settlements and flush: {:?}", start.elapsed());
        assert_eq!(Insights::open(&path).report(false, false).unwrap().rows.len(), MAX_ROWS);
    }

    #[cfg(unix)]
    #[test]
    fn ledger_accepts_the_real_directory_but_rejects_a_symlink_below_it() {
        let root = crate::tests::tempdir();
        let actual = root.path().join("actual");
        let alias = root.path().join("alias");
        std::fs::create_dir(&actual).unwrap();
        std::os::unix::fs::symlink(&actual, &alias).unwrap();
        assert!(Insights::open(&actual.join("config.json")).report(false, false).is_ok());
        assert!(Insights::open(&alias.join("config.json")).report(true, false).is_err());
        assert!(!actual.join("routing-insights.json").exists());
    }

    #[test]
    fn protects_corrupt_or_unsupported_snapshots_even_on_clear() {
        let root = crate::tests::tempdir();
        let path = root.path().join("routing-insights.json");
        for raw in ["{", r#"{"version":2,"report":{"rows":[],"windows":{},"observations":{}},"warm":{}}"#] {
            std::fs::write(&path, raw).unwrap();
            let insights = Insights::open(&root.path().join("config.json"));
            assert!(insights.report(true, false).is_err());
            assert!(!insights.purge("unreadable"));
            assert!(!insights.flush());
            assert_eq!(std::fs::read_to_string(&path).unwrap(), raw);
        }
    }

    #[test]
    fn purge_retries_outstanding_writes_even_when_already_removed_in_memory() {
        let root = crate::tests::tempdir();
        let config = root.path().join("config.json");
        let path = root.path().join("routing-insights.json");
        let insights = Insights::open(&config);
        let meter = Meter { session: Some("digest".into()), ..Default::default() };
        for key in ["remove", "keep"] { insights.record(&meter, CategoryType::Codex, key, "test", None, None); }
        std::fs::create_dir(&path).unwrap();
        assert!(!insights.purge("remove"));
        assert!(!insights.purge("remove"));
        std::fs::remove_dir(&path).unwrap();
        assert!(insights.purge("remove"));
        let report = Insights::open(&config).report(false, false).unwrap();
        assert_eq!(report.rows.len(), 1);
        assert_eq!(report.rows.values().next().unwrap().key_id, "keep");
    }

    #[test]
    fn failed_clear_preserves_records_and_retry_keeps_only_live_quota() {
        let root = crate::tests::tempdir();
        let config = root.path().join("config.json");
        let path = root.path().join("routing-insights.json");
        let insights = Insights::open(&config);
        let meter = Meter { session: Some("digest".into()), ..Default::default() };
        insights.record(&meter, CategoryType::Codex, "active", "test", None, None);
        {
            let mut state = insights.state.lock();
            state.report.windows.insert("old".into(), Window { used: 1, reset: now_ms() - 1, ..Default::default() });
            state.report.windows.insert("active".into(), Window { used: 5, reset: now_ms() + 300_000, ..Default::default() });
            state.report.observations.insert("watch".into(), 2);
        }
        std::fs::create_dir(&path).unwrap();
        assert!(insights.report(true, false).is_err());
        let before = insights.report(false, false).unwrap();
        assert!(before.write_failed);
        assert_eq!(before.rows.len(), 1);
        assert_eq!(before.observations["watch"], 2);
        assert_eq!(before.windows.len(), 1);
        assert!(insights.report(false, true).unwrap().rows.is_empty());
        std::fs::remove_dir(&path).unwrap();
        assert!(insights.flush());
        let retry = Insights::open(&config);
        assert_eq!(retry.report(false, false).unwrap().rows.len(), 1);
        assert!(retry.report(true, false).is_ok());
        let after = Insights::open(&config).report(false, false).unwrap();
        assert!(!after.write_failed && after.rows.is_empty() && after.observations.is_empty());
        assert_eq!(after.windows["active"].used, 5);
    }
}
