use crate::error::{AppError, AppResult};
use std::ffi::OsString;
use std::path::{Path, PathBuf};

pub(crate) fn resolve(variable: &str, raw: Option<OsString>, default: impl FnOnce() -> AppResult<PathBuf>) -> AppResult<PathBuf> {
    let Some(value) = raw else { return default() };
    if value.to_string_lossy().trim().is_empty() {
        return Err(AppError::ToolConfig(format!("{variable} 已设置但为空，请修正环境变量后重试")));
    }
    let path = PathBuf::from(value);
    if !path.is_absolute() {
        return Err(AppError::ToolConfig(format!("{variable} 必须是绝对路径，为避免写错客户端目录，已拒绝接入")));
    }
    Ok(path)
}

pub(crate) fn claude(home: &Path) -> AppResult<PathBuf> {
    resolve("CLAUDE_CONFIG_DIR", std::env::var_os("CLAUDE_CONFIG_DIR"), || Ok(home.join(".claude")))
}
