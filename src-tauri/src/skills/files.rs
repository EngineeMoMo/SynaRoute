use super::model::SyncMethod;
use crate::error::{AppError, AppResult};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use tempfile::TempDir;

pub const MARKER: &str = "SKILL.md";
pub const MAX_FILES: usize = 10_000;
pub const MAX_UNMANAGED_ENTRIES: usize = 10_000;
pub const MAX_FILE: u64 = 64 * 1024 * 1024;
pub const MAX_TOTAL: u64 = 256 * 1024 * 1024;
pub const MAX_DOWNLOAD: usize = 64 * 1024 * 1024;

pub fn invalid(message: impl Into<String>) -> AppError {
    AppError::Invalid(message.into())
}
pub fn exists(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok()
}

pub fn skill_tempdir() -> std::io::Result<TempDir> {
    tempfile::tempdir_in(std::env::temp_dir().canonicalize()?)
}

pub fn is_direct_target(actual: &Path, expected: &Path) -> AppResult<bool> {
    if !actual.is_absolute()
        || actual.components().any(|part| part == Component::ParentDir)
        || check_ancestors(actual).is_err()
    {
        return Ok(false);
    }
    Ok(actual.canonicalize()? == expected.canonicalize()?)
}

pub fn is_link(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .map(|metadata| {
            #[cfg(windows)]
            {
                use std::os::windows::fs::MetadataExt;
                metadata.file_attributes() & 0x400 != 0
            }
            #[cfg(not(windows))]
            {
                metadata.file_type().is_symlink()
            }
        })
        .unwrap_or(false)
}

pub fn safe_name(name: &str) -> AppResult<()> {
    let stem = name.split('.').next().unwrap_or_default().to_uppercase();
    if name.is_empty()
        || name.len() > 180
        || name.starts_with('.')
        || name.trim() != name
        || name.ends_with('.')
        || name
            .chars()
            .any(|value| value.is_control() || "/\\:<>\"|?*".contains(value))
        || ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"].contains(&stem.as_str())
        || ((stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.len() == 4
            && stem.as_bytes()[3].is_ascii_digit())
    {
        return Err(invalid(format!("无效的 Skill 目录名：{name}")));
    }
    Ok(())
}

pub fn relative_path(value: &str) -> AppResult<PathBuf> {
    if value.is_empty() {
        return Ok(PathBuf::new());
    }
    if value.contains('\\') || value.starts_with('/') {
        return Err(invalid("不安全的相对路径"));
    }
    let path = PathBuf::from(value);
    for part in value.split('/') {
        if part.is_empty()
            || part == "."
            || part == ".."
            || part.ends_with('.')
            || part.trim() != part
            || part
                .chars()
                .any(|value| value.is_control() || ":<>\"|?*".contains(value))
        {
            return Err(invalid(format!("不安全的路径：{value}")));
        }
        let visible = part.trim_start_matches('.');
        safe_name(visible)?;
    }
    if path
        .components()
        .any(|part| !matches!(part, Component::Normal(_)))
    {
        return Err(invalid("路径必须位于 Skill 内"));
    }
    Ok(path)
}

pub fn check_ancestors(path: &Path) -> AppResult<()> {
    for ancestor in path.ancestors() {
        if is_link(ancestor) {
            return Err(invalid(format!(
                "目录包含符号链接或重解析点：{}",
                ancestor.display()
            )));
        }
    }
    Ok(())
}

pub fn ensure_root(path: &Path) -> AppResult<()> {
    check_ancestors(path)?;
    fs::create_dir_all(path)?;
    Ok(())
}

pub fn distinct(left: &Path, right: &Path) -> AppResult<()> {
    let left = left.canonicalize()?;
    let right = right.canonicalize()?;
    if left.starts_with(&right) || right.starts_with(&left) {
        return Err(invalid("Skill 主副本、迁移目录与目标工具目录不能重叠"));
    }
    Ok(())
}

pub fn validate_skill(path: &Path) -> AppResult<()> {
    check_ancestors(path)?;
    let marker = path.join(MARKER);
    if !path.is_dir() || !marker.is_file() || is_link(&marker) {
        return Err(invalid(format!(
            "Skill 必须是包含 SKILL.md 的普通目录：{}",
            path.display()
        )));
    }
    if fs::metadata(marker)?.len() > 1024 * 1024 {
        return Err(invalid("SKILL.md 超过 1 MiB 限制"));
    }
    Ok(())
}

pub fn metadata(path: &Path) -> AppResult<(String, Option<String>)> {
    validate_skill(path)?;
    let text = fs::read_to_string(path.join(MARKER))?;
    Ok(parse_metadata(
        &text,
        &path.file_name().unwrap_or_default().to_string_lossy(),
    ))
}

pub fn parse_metadata(text: &str, fallback: &str) -> (String, Option<String>) {
    let mut name = None;
    let mut description = None;
    let mut frontmatter = false;
    let mut multiline = false;
    for (index, line) in text.trim_start_matches('\u{feff}').lines().enumerate() {
        let trimmed = line.trim();
        if index == 0 && trimmed == "---" {
            frontmatter = true;
            continue;
        }
        if frontmatter && trimmed == "---" {
            frontmatter = false;
            multiline = false;
            continue;
        }
        if frontmatter {
            if multiline && line.starts_with(char::is_whitespace) {
                let value = description.get_or_insert_with(String::new);
                if !value.is_empty() {
                    value.push(' ');
                }
                value.push_str(trimmed);
                continue;
            }
            multiline = false;
            if let Some((key, value)) = trimmed.split_once(':') {
                let value = value.trim().trim_matches(['\'', '"']).to_string();
                match key {
                    "name" if !value.is_empty() => name = Some(value),
                    "description" => {
                        multiline = ["|", ">", "|-", ">-", "|+", ">+"].contains(&value.as_str());
                        description = Some(if multiline { String::new() } else { value });
                    }
                    _ => {}
                }
            }
        } else if name.is_none() && trimmed.starts_with("# ") {
            name = Some(trimmed[2..].trim().to_string());
        } else if description.is_none() && !trimmed.is_empty() && !trimmed.starts_with('#') {
            description = Some(trimmed.to_string());
        }
    }
    (
        name.unwrap_or_else(|| fallback.to_string()),
        description.filter(|value| !value.is_empty()),
    )
}

fn walk(
    root: &Path,
    current: &Path,
    files: &mut Vec<PathBuf>,
    total: &mut u64,
    entries: &mut usize,
    depth: usize,
) -> AppResult<()> {
    if depth > 32 {
        return Err(invalid("Skill 目录层级超过 32"));
    }
    for entry in fs::read_dir(current)? {
        let entry = entry?;
        *entries += 1;
        if *entries > MAX_FILES {
            return Err(invalid("Skill 文件数量超过限制"));
        }
        let path = entry.path();
        relative_path(
            &path
                .strip_prefix(root)
                .map_err(|_| invalid("目录越界"))?
                .to_string_lossy()
                .replace('\\', "/"),
        )?;
        if is_link(&path) {
            return Err(invalid("Skill 内不允许符号链接或重解析点"));
        }
        let metadata = entry.metadata()?;
        if metadata.is_dir() {
            walk(root, &path, files, total, entries, depth + 1)?;
        } else if metadata.is_file() {
            *total = total
                .checked_add(metadata.len())
                .ok_or_else(|| invalid("文件过大"))?;
            if metadata.len() > MAX_FILE || *total > MAX_TOTAL {
                return Err(invalid("Skill 大小超过限制"));
            }
            files.push(path);
        } else {
            return Err(invalid("Skill 内含不支持的文件类型"));
        }
    }
    Ok(())
}

pub fn files_in(path: &Path) -> AppResult<Vec<PathBuf>> {
    validate_skill(path)?;
    let mut files = Vec::new();
    walk(path, path, &mut files, &mut 0, &mut 0, 0)?;
    files.sort_by_key(|file| {
        file.strip_prefix(path)
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/")
    });
    Ok(files)
}

pub fn hash(path: &Path) -> AppResult<String> {
    let mut digest = Sha256::new();
    let mut buffer = [0u8; 65536];
    for file in files_in(path)? {
        digest.update(
            file.strip_prefix(path)
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/")
                .as_bytes(),
        );
        digest.update([0]);
        let mut source = File::open(file)?.take(MAX_FILE + 1);
        let mut size = 0;
        loop {
            let count = source.read(&mut buffer)?;
            if count == 0 {
                break;
            }
            size += count as u64;
            if size > MAX_FILE {
                return Err(invalid("Skill 文件在读取时超过限制"));
            }
            digest.update(&buffer[..count]);
        }
        digest.update([0]);
    }
    Ok(format!("{:x}", digest.finalize()))
}

pub fn secure_hash(path: &Path) -> AppResult<String> {
    let files = files_in(path)?;
    let mut digest = Sha256::new();
    let mut buffer = [0u8; 65536];
    let mut total = 0u64;
    digest.update(b"SynaRoute/skills/tree-hash/v1\0");
    digest.update((files.len() as u64).to_be_bytes());
    for file in files {
        let relative = file
            .strip_prefix(path)
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/");
        let relative = relative.as_bytes();
        digest.update((relative.len() as u64).to_be_bytes());
        digest.update(relative);

        let mut source = File::open(file)?;
        let expected_size = source.metadata()?.len();
        total = total
            .checked_add(expected_size)
            .ok_or_else(|| invalid("Skill 大小超出限制"))?;
        if expected_size > MAX_FILE || total > MAX_TOTAL {
            return Err(invalid("Skill 大小超过限制"));
        }
        digest.update(expected_size.to_be_bytes());
        let mut size = 0u64;
        loop {
            let count = source.read(&mut buffer)?;
            if count == 0 {
                break;
            }
            size = size
                .checked_add(count as u64)
                .ok_or_else(|| invalid("Skill 文件过大"))?;
            if size > expected_size || size > MAX_FILE {
                return Err(invalid("Skill 文件在读取时发生变化"));
            }
            digest.update(&buffer[..count]);
        }
        if size != expected_size {
            return Err(invalid("Skill 文件在读取时发生变化"));
        }
    }
    Ok(format!("{:x}", digest.finalize()))
}

pub fn copy_skill(source: &Path, destination: &Path) -> AppResult<()> {
    let files = files_in(source)?;
    fs::create_dir(destination)?;
    for file in files {
        let target = destination.join(file.strip_prefix(source).unwrap());
        fs::create_dir_all(target.parent().unwrap())?;
        fs::copy(file, target)?;
    }
    Ok(())
}

pub fn link_dir(source: &Path, destination: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        std::os::windows::fs::symlink_dir(source, destination)
    }
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(source, destination)
    }
}

fn remove_entry(path: &Path) -> AppResult<()> {
    if !exists(path) {
        return Ok(());
    }
    if is_link(path) {
        #[cfg(windows)]
        fs::remove_dir(path)?;
        #[cfg(unix)]
        fs::remove_file(path)?;
    } else {
        fs::remove_dir_all(path)?;
    }
    Ok(())
}

#[derive(PartialEq, Eq)]
enum Fingerprint {
    Directory(String),
    Link(PathBuf),
    Missing,
}

fn fingerprint(path: &Path) -> AppResult<Fingerprint> {
    if !exists(path) {
        Ok(Fingerprint::Missing)
    } else if is_link(path) {
        Ok(Fingerprint::Link(fs::read_link(path)?))
    } else {
        Ok(Fingerprint::Directory(hash(path)?))
    }
}

struct Change {
    destination: PathBuf,
    staging: TempDir,
    after: Fingerprint,
}

#[derive(Default)]
pub struct Transaction {
    changes: Vec<Change>,
    finished: bool,
}

impl Transaction {
    pub fn replace(
        &mut self,
        destination: &Path,
        source: Option<&Path>,
        method: SyncMethod,
    ) -> AppResult<SyncMethod> {
        let parent = destination
            .parent()
            .ok_or_else(|| invalid("目录没有父路径"))?;
        ensure_root(parent)?;
        let staging = tempfile::Builder::new()
            .prefix(".synaroute-skill-")
            .tempdir_in(parent)?;
        let next = staging.path().join("next");
        let mut used = SyncMethod::Copy;
        if let Some(source) = source {
            if method != SyncMethod::Copy {
                match link_dir(&source.canonicalize()?, &next) {
                    Ok(()) => used = SyncMethod::Symlink,
                    Err(error) if method == SyncMethod::Symlink => {
                        return Err(invalid(format!(
                            "无法建立软链接，请启用 Windows 开发者模式或选择自动/复制：{error}"
                        )))
                    }
                    Err(_) => copy_skill(source, &next)?,
                }
            } else {
                copy_skill(source, &next)?;
            }
        }
        let after = fingerprint(&next)?;
        if exists(destination) {
            fs::rename(destination, staging.path().join("original"))?;
        }
        self.changes.push(Change {
            destination: destination.to_path_buf(),
            staging,
            after,
        });
        if source.is_some() {
            fs::rename(next, destination)?;
        }
        Ok(used)
    }

    pub fn commit(mut self) {
        self.finished = true;
    }

    pub fn rollback(&mut self) -> Vec<String> {
        let mut failures = Vec::new();
        while let Some(change) = self.changes.pop() {
            let result = (|| -> AppResult<()> {
                let current = fingerprint(&change.destination)?;
                if current != Fingerprint::Missing && current != change.after {
                    return Err(invalid("回滚期间目录被外部修改"));
                }
                remove_entry(&change.destination)?;
                let original = change.staging.path().join("original");
                if exists(&original) {
                    fs::rename(original, &change.destination)?;
                }
                Ok(())
            })();
            if let Err(error) = result {
                let recovery = change.staging.keep();
                failures.push(format!("{error}；恢复副本：{}", recovery.display()));
            }
        }
        self.finished = true;
        failures
    }

    pub fn fail(mut self, error: AppError) -> AppError {
        let failures = self.rollback();
        if failures.is_empty() {
            error
        } else {
            AppError::Other(format!("{error}；{}", failures.join("；")))
        }
    }
}

impl Drop for Transaction {
    fn drop(&mut self) {
        if !self.finished {
            for failure in self.rollback() {
                tracing::error!("Skills rollback: {failure}");
            }
        }
    }
}

pub fn extract_zip(reader: impl Read + std::io::Seek, destination: &Path) -> AppResult<()> {
    let mut archive =
        zip::ZipArchive::new(reader).map_err(|error| invalid(format!("无效的 ZIP：{error}")))?;
    if archive.len() > MAX_FILES {
        return Err(invalid("ZIP 文件数量超过限制"));
    }
    let mut paths = BTreeSet::new();
    let mut total = 0u64;
    for index in 0..archive.len() {
        let entry = archive
            .by_index(index)
            .map_err(|error| invalid(error.to_string()))?;
        let relative = relative_path(
            entry
                .name()
                .map_err(|error| invalid(error.to_string()))?
                .trim_end_matches('/'),
        )?;
        if relative.as_os_str().is_empty() || relative.components().count() > 32 {
            return Err(invalid("ZIP 路径无效或层级过深"));
        }
        if !paths.insert(relative.to_string_lossy().to_lowercase()) {
            return Err(invalid("ZIP 内含重复或大小写冲突路径"));
        }
        let kind = entry.unix_mode().unwrap_or(0) & 0o170000;
        if kind != 0 && kind != 0o040000 && kind != 0o100000 {
            return Err(invalid("ZIP 内不允许符号链接或特殊文件"));
        }
        total = total
            .checked_add(entry.size())
            .ok_or_else(|| invalid("ZIP 大小溢出"))?;
        if entry.size() > MAX_FILE || total > MAX_TOTAL {
            return Err(invalid("ZIP 解压大小超过限制"));
        }
    }
    fs::create_dir_all(destination)?;
    let mut actual_total = 0u64;
    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|error| invalid(error.to_string()))?;
        let target = destination.join(relative_path(
            entry
                .name()
                .map_err(|error| invalid(error.to_string()))?
                .trim_end_matches('/'),
        )?);
        if entry.is_dir() {
            fs::create_dir_all(target)?;
            continue;
        }
        fs::create_dir_all(target.parent().unwrap())?;
        let mut output = File::options().create_new(true).write(true).open(target)?;
        let written = std::io::copy(&mut (&mut entry).take(MAX_FILE + 1), &mut output)?;
        actual_total += written;
        if written > MAX_FILE || actual_total > MAX_TOTAL || written != entry.size() {
            return Err(invalid("ZIP 实际解压大小异常"));
        }
        output.flush()?;
        #[cfg(unix)]
        if let Some(mode) = entry.unix_mode() {
            use std::os::unix::fs::PermissionsExt;
            output.set_permissions(fs::Permissions::from_mode(mode & 0o777))?;
        }
    }
    Ok(())
}

pub fn find_skills(root: &Path) -> AppResult<Vec<PathBuf>> {
    fn scan(
        path: &Path,
        depth: usize,
        visited: &mut usize,
        found: &mut Vec<PathBuf>,
    ) -> AppResult<()> {
        *visited += 1;
        if depth > 32 || *visited > MAX_FILES {
            return Err(invalid("Skill 搜索超出目录限制"));
        }
        if is_link(path) {
            return Err(invalid("Skill 搜索不支持符号链接"));
        }
        if path.join(MARKER).is_file() {
            validate_skill(path)?;
            found.push(path.to_path_buf());
        }
        for entry in fs::read_dir(path)? {
            let entry = entry?;
            if entry.file_type()?.is_dir()
                && ![".git", ".svn", ".hg"].contains(&entry.file_name().to_string_lossy().as_ref())
            {
                scan(&entry.path(), depth + 1, visited, found)?;
            }
        }
        Ok(())
    }
    let mut found = Vec::new();
    scan(root, 0, &mut 0, &mut found)?;
    found.sort();
    Ok(found)
}
