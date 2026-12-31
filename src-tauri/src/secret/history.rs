use super::{os_decrypt, os_encrypt, AppResult, SecretStore, Zeroizing};

impl SecretStore {
    pub(crate) fn seal_history(&self, bytes: &[u8]) -> AppResult<Vec<u8>> {
        self.refuse_if_unreadable()?;
        if self.is_master_mode() {
            Ok(serde_json::to_vec(&crate::crypto::seal_with_key(self.require_vault_key()?, bytes)?)?)
        } else { os_encrypt(bytes) }
    }

    pub(crate) fn open_history(&self, bytes: &[u8]) -> AppResult<Zeroizing<Vec<u8>>> {
        let plain = if self.is_master_mode() {
            crate::crypto::open_with_key(self.require_vault_key()?, &serde_json::from_slice(bytes)?)?
        } else { os_decrypt(bytes)? };
        Ok(Zeroizing::new(plain))
    }
}
