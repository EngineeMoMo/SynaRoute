use super::{files::*, local, model::*, remote};
use crate::error::AppResult;
use std::collections::BTreeMap;
use std::path::PathBuf;

#[tauri::command]
pub async fn get_skill_catalog() -> AppResult<SkillCatalog> {
    local(|manager| manager.catalog()).await
}

#[tauri::command]
pub async fn import_skill(source_path: String, targets: SkillTargets) -> AppResult<SkillCatalog> {
    local(move |manager| {
        let path = PathBuf::from(source_path);
        check_ancestors(&path)?;
        let directory = path
            .file_name()
            .ok_or_else(|| invalid("Skill 目录名不能为空"))?
            .to_string_lossy()
            .to_string();
        manager.install(&path, &directory, targets, None, None)?;
        manager.catalog()
    })
    .await
}

#[tauri::command]
pub async fn set_skill_target(
    id: String,
    target: String,
    enabled: bool,
) -> AppResult<SkillCatalog> {
    local(move |manager| {
        manager.set_target(&id, &target, enabled)?;
        manager.catalog()
    })
    .await
}

#[tauri::command]
pub async fn uninstall_skill(id: String) -> AppResult<UninstallResult> {
    local(move |manager| manager.uninstall(&id)).await
}

#[tauri::command]
pub async fn get_skill_repos() -> AppResult<Vec<SkillRepo>> {
    local(|manager| Ok(manager.load()?.repos)).await
}

#[tauri::command]
pub async fn save_skill_repo(
    repo: SkillRepo,
    previous_key: Option<String>,
) -> AppResult<Vec<SkillRepo>> {
    local(move |manager| manager.save_repo(repo, previous_key)).await
}

#[tauri::command]
pub async fn remove_skill_repo(key: String) -> AppResult<Vec<SkillRepo>> {
    local(move |manager| manager.remove_repo(&key)).await
}

#[tauri::command]
pub async fn discover_available_skills(
    refresh: bool,
    repo_key: Option<String>,
) -> AppResult<DiscoveryResult> {
    let repos = local(move |manager| {
        Ok(manager
            .load()?
            .repos
            .into_iter()
            .filter(|repo| repo_key.as_ref().is_none_or(|key| key == &repo.key()))
            .collect())
    })
    .await?;
    Ok(remote::discover_repos(repos, refresh).await)
}

#[tauri::command]
pub async fn search_skills_sh(
    query: String,
    limit: usize,
    offset: usize,
) -> AppResult<DiscoveryResult> {
    remote::search(query, limit, offset).await
}

#[tauri::command]
pub async fn install_remote_skill(
    skill: DiscoverableSkill,
    targets: SkillTargets,
) -> AppResult<SkillCatalog> {
    relative_path(&skill.source.path)?;
    let repository = remote::fetch_repo(skill.source.repo.clone()).await?;
    local(move |manager| {
        let resolved = remote::resolve_skill(&repository, &skill)?;
        let path = repository.root.join(relative_path(&resolved.source.path)?);
        manager.install(
            &path,
            &resolved.directory,
            targets,
            Some(resolved.source),
            Some(resolved.readme_url),
        )?;
        manager.catalog()
    })
    .await
}

#[tauri::command]
pub async fn install_skill_zip(path: String, targets: SkillTargets) -> AppResult<BatchResult> {
    local(move |manager| {
        let path = PathBuf::from(path);
        check_ancestors(&path)?;
        if std::fs::metadata(&path)?.len() > MAX_DOWNLOAD as u64 {
            return Err(invalid("ZIP 超过 64 MiB 限制"));
        }
        let staging = tempfile::tempdir()?;
        extract_zip(std::fs::File::open(&path)?, staging.path())?;
        let candidates = find_skills(staging.path())?;
        if candidates.is_empty() {
            return Err(invalid("ZIP 中没有找到 SKILL.md"));
        }
        let mut result = BatchResult::default();
        for candidate in candidates {
            let directory = if candidate == staging.path() {
                path.file_stem()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string()
            } else {
                candidate
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string()
            };
            let manifest = manager.load()?;
            if manifest
                .skills
                .iter()
                .any(|skill| skill.directory.eq_ignore_ascii_case(&directory))
                || exists(&manager.root(&manifest.settings).join(&directory))
            {
                result.skipped.push(directory);
                continue;
            }
            match manager.install(&candidate, &directory, targets.clone(), None, None) {
                Ok(skill) => result.completed.push(skill.id),
                Err(error) => result.failures.push(OperationFailure {
                    key: directory,
                    error: error.to_string(),
                }),
            }
        }
        Ok(result)
    })
    .await
}

#[tauri::command]
pub async fn pick_skill_zip(app: tauri::AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("Skills ZIP", &["zip"])
        .pick_file(move |path| {
            let _ = sender.send(path.map(|path| path.to_string()));
        });
    receiver.await.ok().flatten()
}

async fn remote_changes(
    ids: Option<Vec<String>>,
    apply: bool,
) -> AppResult<(UpdateCheckResult, BatchResult)> {
    let (skills, mut batch) = local(move |manager| {
        let all = manager.load()?.skills;
        let mut result = BatchResult::default();
        if let Some(ids) = &ids {
            for id in ids {
                if !all.iter().any(|skill| &skill.id == id) {
                    result.failures.push(OperationFailure {
                        key: id.clone(),
                        error: "找不到 Skill".into(),
                    });
                }
            }
        }
        let mut remote = Vec::new();
        for skill in all
            .into_iter()
            .filter(|skill| ids.as_ref().is_none_or(|ids| ids.contains(&skill.id)))
        {
            if skill.source.is_some() {
                remote.push(skill);
            } else if ids.is_some() {
                result.skipped.push(skill.id);
            }
        }
        Ok((remote, result))
    })
    .await?;
    let mut grouped: BTreeMap<String, (SkillRepo, Vec<ManagedSkill>)> = BTreeMap::new();
    for skill in skills {
        let repo = skill.source.as_ref().unwrap().repo.clone();
        grouped
            .entry(repo.key())
            .or_insert_with(|| (repo, Vec::new()))
            .1
            .push(skill);
    }
    let mut check = UpdateCheckResult::default();
    for (key, (repo, skills)) in grouped {
        let repository = match remote::fetch_repo(repo).await {
            Ok(repository) => repository,
            Err(error) => {
                check.failures.push(OperationFailure {
                    key,
                    error: error.to_string(),
                });
                for skill in skills {
                    batch.failures.push(OperationFailure {
                        key: skill.id,
                        error: error.to_string(),
                    });
                }
                continue;
            }
        };
        let result = local(move |manager| {
            let mut updates = Vec::new();
            let mut result = BatchResult::default();
            for expected in skills {
                let outcome = (|| -> AppResult<UpdateInfo> {
                    let path = repository
                        .root
                        .join(relative_path(&expected.source.as_ref().unwrap().path)?);
                    let remote_hash = hash(&path)?;
                    let manifest = manager.load()?;
                    let current = manifest
                        .skills
                        .iter()
                        .find(|skill| skill.id == expected.id)
                        .ok_or_else(|| invalid("Skill 已被卸载"))?;
                    let current_hash =
                        hash(&manager.root(&manifest.settings).join(&current.directory))?;
                    let update = UpdateInfo {
                        id: expected.id.clone(),
                        current_hash: current.content_hash.clone(),
                        remote_hash: remote_hash.clone(),
                        available: remote_hash != current.content_hash,
                        local_modified: current_hash != current.content_hash,
                    };
                    if apply {
                        if update.available {
                            manager.update(&expected, &path)?;
                            result.completed.push(expected.id.clone());
                        } else {
                            result.skipped.push(expected.id.clone());
                        }
                    }
                    Ok(update)
                })();
                match outcome {
                    Ok(update) => updates.push(update),
                    Err(error) => result.failures.push(OperationFailure {
                        key: expected.id,
                        error: error.to_string(),
                    }),
                }
            }
            Ok((updates, result))
        })
        .await?;
        check.updates.extend(result.0);
        check.failures.extend(result.1.failures.clone());
        batch.completed.extend(result.1.completed);
        batch.skipped.extend(result.1.skipped);
        batch.failures.extend(result.1.failures);
    }
    Ok((check, batch))
}

#[tauri::command]
pub async fn check_skill_updates() -> AppResult<UpdateCheckResult> {
    Ok(remote_changes(None, false).await?.0)
}

#[tauri::command]
pub async fn update_skills(ids: Option<Vec<String>>) -> AppResult<BatchResult> {
    Ok(remote_changes(ids, true).await?.1)
}

#[tauri::command]
pub async fn batch_skills(
    ids: Vec<String>,
    action: String,
    target: Option<String>,
) -> AppResult<BatchResult> {
    local(move |manager| {
        if ids.len() > MAX_FILES {
            return Err(invalid("批量操作数量超过限制"));
        }
        if !["enable", "disable", "uninstall"].contains(&action.as_str()) {
            return Err(invalid("不支持的批量操作"));
        }
        let mut result = BatchResult::default();
        let ids: std::collections::BTreeSet<_> = ids.into_iter().collect();
        for id in ids {
            let outcome = if action == "uninstall" {
                manager.uninstall(&id).map(|_| ())
            } else {
                manager.set_target(
                    &id,
                    target.as_deref().ok_or_else(|| invalid("请选择目标工具"))?,
                    action == "enable",
                )
            };
            match outcome {
                Ok(()) => result.completed.push(id),
                Err(error) => result.failures.push(OperationFailure {
                    key: id,
                    error: error.to_string(),
                }),
            }
        }
        Ok(result)
    })
    .await
}

#[tauri::command]
pub async fn save_skill_storage_settings(settings: StorageSettings) -> AppResult<SkillCatalog> {
    local(move |manager| {
        manager.settings(settings)?;
        manager.catalog()
    })
    .await
}

#[tauri::command]
pub async fn resync_skills_to_apps() -> AppResult<SkillCatalog> {
    local(|manager| {
        manager.settings(manager.load()?.settings)?;
        manager.catalog()
    })
    .await
}

#[tauri::command]
pub async fn get_skill_backups() -> AppResult<BackupList> {
    local(|manager| manager.backups()).await
}

#[tauri::command]
pub async fn restore_skill_backup(
    backup_id: String,
    targets: SkillTargets,
) -> AppResult<SkillCatalog> {
    local(move |manager| {
        manager.restore(&backup_id, targets)?;
        manager.catalog()
    })
    .await
}

#[tauri::command]
pub async fn delete_skill_backup(backup_id: String) -> AppResult<()> {
    local(move |manager| manager.delete_backup(&backup_id)).await
}
