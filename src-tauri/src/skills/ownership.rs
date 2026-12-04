use super::{files::*, manager::Manager, model::*};
use crate::error::AppResult;
use std::fs;
use std::path::Path;

impl Manager {
    pub fn check_owned(
        &self,
        skill: &ManagedSkill,
        target: Target,
        managed: &Path,
    ) -> AppResult<()> {
        let root = self.target_root(target);
        check_ancestors(&root)?;
        let path = root.join(&skill.directory);
        if !exists(&path) {
            return Ok(());
        }
        let deployment = skill
            .deployments
            .get(target.key())
            .ok_or_else(|| invalid(format!("{}: 目标目录不属于 SynaRoute", target.key())))?;
        if deployment.method == SyncMethod::Symlink {
            if !fs::symlink_metadata(&path)?.file_type().is_symlink()
                || !is_direct_target(&fs::read_link(&path)?, managed)?
            {
                return Err(invalid(format!("{}: 软链接目标已被修改", target.key())));
            }
        } else {
            let expected_hash = match &deployment.secure_hash {
                Some(expected) => expected.clone(),
                None if hash(managed)? == deployment.hash => secure_hash(managed)?,
                None => return Err(invalid("主副本已变化，无法安全验证旧版目标副本")),
            };
            if is_link(&path)
                || hash(&path)? != deployment.hash
                || secure_hash(&path)? != expected_hash
            {
                return Err(invalid(format!(
                    "{}: 目标目录已被修改，已保留本地内容",
                    target.key()
                )));
            }
        }
        Ok(())
    }
}
