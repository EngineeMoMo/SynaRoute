use super::{files::*, manager::Manager, model::TARGETS};
use crate::error::AppResult;
use std::fs::File;
use std::io::{Cursor, Read, Write};
use std::path::{Component, Path};
use zip::write::SimpleFileOptions;

pub struct SkillArchive {
    pub filename: String,
    bytes: Vec<u8>,
}

fn sensitive_export_path(relative: &str) -> bool {
    let components = relative.split('/').collect::<Vec<_>>();
    if components.iter().any(|component| {
        [".git", ".svn", ".ssh", ".gnupg"].contains(&component.to_ascii_lowercase().as_str())
    }) {
        return true;
    }
    let filename = components.last().copied().unwrap_or_default();
    let lower = filename.to_ascii_lowercase();
    lower == ".env"
        || lower.starts_with(".env.")
        || lower.starts_with("credentials")
        || lower.starts_with("secret")
        || matches!(
            lower.as_str(),
            "id_rsa"
                | "id_dsa"
                | "id_ecdsa"
                | "id_ed25519"
                | "credentials"
                | "credentials.json"
                | "private_key"
                | "privatekey"
                | "service-account.json"
                | "service_account.json"
                | "secret"
                | "secrets"
                | "token"
                | "tokens"
        )
        || (components
            .iter()
            .any(|component| component.eq_ignore_ascii_case(".aws"))
            && lower == "config")
        || matches!(
            lower.rsplit_once('.').map(|(_, extension)| extension),
            Some("pem" | "key" | "p12" | "pfx")
        )
}

pub fn build(manager: &Manager, id: &str) -> AppResult<SkillArchive> {
    let manifest = manager.load()?;
    let skill = manifest
        .skills
        .iter()
        .find(|skill| skill.id == id)
        .ok_or_else(|| invalid("找不到 Skill"))?;
    safe_name(&skill.directory)?;
    let root = manager.root(&manifest.settings);
    let source = root.join(&skill.directory);
    let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let mut total = 0;
    for path in files_in(&source)? {
        check_ancestors(&path)?;
        let relative = path
            .strip_prefix(&source)
            .map_err(|_| invalid("Skill 文件越界"))?
            .to_str()
            .ok_or_else(|| invalid("Skill 文件名必须为 UTF-8"))?
            .replace('\\', "/");
        relative_path(&relative)?;
        if sensitive_export_path(&relative) {
            return Err(invalid(format!(
                "导出包含敏感文件：{relative}，请移除后重试"
            )));
        }
        let file = File::open(&path)?;
        #[cfg(unix)]
        let permissions = {
            use std::os::unix::fs::PermissionsExt;
            file.metadata()?.permissions().mode() & 0o777
        };
        #[cfg(not(unix))]
        let permissions = 0o644;
        let options = SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated)
            .unix_permissions(permissions);
        writer
            .start_file(format!("{}/{relative}", skill.directory), options)
            .map_err(|error| invalid(error.to_string()))?;
        let size = std::io::copy(&mut file.take(MAX_FILE + 1), &mut writer)?;
        total += size;
        if size > MAX_FILE || total > MAX_TOTAL {
            return Err(invalid("Skill 文件在导出时超过大小限制"));
        }
    }
    let bytes = writer
        .finish()
        .map_err(|error| invalid(error.to_string()))?
        .into_inner();
    if bytes.len() > MAX_DOWNLOAD {
        return Err(invalid("Skill ZIP 超过 64 MiB 限制"));
    }
    Ok(SkillArchive {
        filename: format!("{}.zip", skill.directory),
        bytes,
    })
}

impl SkillArchive {
    pub fn save(&self, manager: &Manager, path: &Path) -> AppResult<String> {
        if !path.is_absolute()
            || path.components().any(|part| part == Component::ParentDir)
            || !path
                .extension()
                .is_some_and(|extension| extension.eq_ignore_ascii_case("zip"))
        {
            return Err(invalid("请选择扩展名为 .zip 的绝对保存路径"));
        }
        check_ancestors(path)?;
        let parent = path
            .parent()
            .ok_or_else(|| invalid("无效的保存目录"))?
            .canonicalize()?;
        let manifest = manager.load()?;
        let mut protected_roots = vec![manager.data.clone(), manager.root(&manifest.settings)];
        protected_roots.extend(TARGETS.map(|target| manager.target_root(target)));
        for root in protected_roots {
            if root.exists() && parent.starts_with(root.canonicalize()?) {
                return Err(invalid("ZIP 不能保存到应用数据或 Skill 同步目录中"));
            }
        }
        let mut temporary = tempfile::NamedTempFile::new_in(&parent)?;
        temporary.write_all(&self.bytes)?;
        temporary.as_file().sync_all()?;
        temporary
            .persist(path)
            .map_err(|error| invalid(format!("保存 ZIP 失败：{}", error.error)))?;
        Ok(path.to_string_lossy().into_owned())
    }
}

#[tauri::command]
pub async fn export_skill_zip(app: tauri::AppHandle, id: String) -> AppResult<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    let archive = super::local(move |manager| build(&manager, &id)).await?;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("导出 Skill ZIP")
        .set_file_name(&archive.filename)
        .add_filter("Skill ZIP", &["zip"])
        .save_file(move |path| {
            let _ = sender.send(path);
        });
    let Some(path) = receiver.await.map_err(|error| invalid(error.to_string()))? else {
        return Ok(None);
    };
    let path = path
        .into_path()
        .map_err(|error| invalid(error.to_string()))?;
    super::local(move |manager| archive.save(&manager, &path).map(Some)).await
}
