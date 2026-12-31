use crate::{model::{CategoryType, ProviderKey}, store::{routing::{hash_bytes, runtime::SESSION_TTL, upstream_identity}, Store}};
use hashlink::LinkedHashMap;
use parking_lot::Mutex;
use serde_json::Value;
use std::{sync::Arc, time::Instant};
use zeroize::Zeroizing;

const MAX_CALLS: usize = 256;
const MAX_SIGNATURE_BYTES: usize = 64 * 1024;

struct Entry {
    category: CategoryType,
    expires: Instant,
    fingerprint: String,
    signature: Zeroizing<String>,
}

#[derive(Default)]
pub(crate) struct SignatureCache(Mutex<LinkedHashMap<String, Entry>>);

impl SignatureCache {
    pub(crate) fn clear(&self, category: CategoryType) {
        self.0.lock().retain(|_, entry| entry.category != category);
    }
}

pub(in crate::proxy) struct Signatures {
    cache: Arc<SignatureCache>,
    category: CategoryType,
    scope: String,
}

impl Signatures {
    pub(in crate::proxy) fn bind(store: &Store, session: Option<&str>, key: &ProviderKey, model: &str, secret: &str) -> Option<Self> {
        let material = (session?, upstream_identity::identity(key, Some(secret)), model);
        let scope = hash_bytes(&serde_json::to_vec(&material).ok()?);
        Some(Self { cache: store.routing_runtime.gemini_signatures.clone(), category: key.category_id, scope })
    }

    fn fingerprint(&self, name: &str, args: &Value) -> String {
        hash_bytes(&serde_json::to_vec(&(&self.scope, name, args)).expect("tool arguments are JSON"))
    }

    pub(super) fn remember(&self, id: &str, name: &str, args: &Value, signature: &str) {
        if signature.is_empty() || signature.len() > MAX_SIGNATURE_BYTES { return; }
        let fingerprint = self.fingerprint(name, args);
        let mut entries = self.cache.0.lock();
        let now = Instant::now();
        while entries.len() >= MAX_CALLS || entries.front().is_some_and(|(_, entry)| entry.expires <= now) {
            entries.pop_front();
        }
        entries.insert(id.into(), Entry {
            category: self.category, expires: now + SESSION_TTL, fingerprint, signature: Zeroizing::new(signature.into()),
        });
    }

    pub(super) fn lookup(&self, id: &str, name: &str, args: &Value) -> Option<String> {
        let fingerprint = self.fingerprint(name, args);
        let mut entries = self.cache.0.lock();
        let entry = entries.get(id)?;
        if entry.expires <= Instant::now() {
            entries.remove(id);
            return None;
        }
        (entry.fingerprint == fingerprint && entry.category == self.category).then(|| entry.signature.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn signatures_are_bounded_and_require_the_original_session_upstream_and_call() {
        let root = tempfile::tempdir().unwrap();
        let store = Store::new_at(root.path().join("config.json"), root.path().join("secrets.enc")).unwrap();
        let key = ProviderKey { id: "key".into(), ..Default::default() };
        let bind = |session: &str, model: &str, secret: &str| Signatures::bind(&store, Some(session), &key, model, secret).unwrap();
        let original = bind("one", "model", "fixture");
        let args = json!({"city":"A"});
        original.remember("first", "weather", &args, "signature");
        for other in [bind("two", "model", "fixture"), bind("one", "other", "fixture"), bind("one", "model", "rotated")] {
            assert!(other.lookup("first", "weather", &args).is_none());
        }
        assert!(original.lookup("first", "weather", &json!({"city":"B"})).is_none());
        assert!(original.lookup("first", "other", &args).is_none());
        assert_eq!(original.lookup("first", "weather", &args).as_deref(), Some("signature"));
        for index in 0..MAX_CALLS { original.remember(&index.to_string(), "weather", &args, "signature"); }
        assert_eq!(original.cache.0.lock().len(), MAX_CALLS);
        assert!(original.lookup("first", "weather", &args).is_none());
        original.cache.0.lock().get_mut("0").unwrap().expires = Instant::now();
        assert!(original.lookup("0", "weather", &args).is_none());
        store.routing_runtime.reset(key.category_id);
        assert!(original.cache.0.lock().is_empty());
    }
}
