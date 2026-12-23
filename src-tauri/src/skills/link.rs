//! 目录链接：创建、读取，以及「这条链接指向哪里」的比较。
//!
//! Windows 用目录联接（junction），不用符号链接：普通用户没开开发者模式时建符号链接报
//! 1314（缺权限），过去只能退回复制，于是改了主副本还要逐个目标重新同步。std 把 junction
//! 也当符号链接（`is_symlink` 为真、`read_link` 读得出目标、`remove_dir` 只删链接本身），
//! 所以清单里仍记成 `symlink`，旧版程序也认得。

use super::files::is_direct_target;
use std::io;
use std::path::{Component, Path, PathBuf};

/// 建立目录链接。`source` 必须是已经 `canonicalize` 过的真实目录。
pub fn link_dir(source: &Path, destination: &Path) -> io::Result<()> {
    #[cfg(windows)]
    {
        // junction 只能指向本机磁盘上的绝对路径；主副本在网络位置时才需要符号链接。
        create_junction(source, destination).or_else(|error| {
            std::os::windows::fs::symlink_dir(source, destination).map_err(|_| error)
        })
    }
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(source, destination)
    }
}

/// 直接写重解析点，而不是调用 `cmd /C mklink /J`：路径里有来自仓库的目录名，
/// 交给 cmd 就要防 `&`、`%` 这类元字符。
#[cfg(windows)]
fn create_junction(source: &Path, destination: &Path) -> io::Result<()> {
    use std::os::windows::fs::OpenOptionsExt;
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Storage::FileSystem::{
        FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT,
    };
    use windows::Win32::System::Ioctl::FSCTL_SET_REPARSE_POINT;
    use windows::Win32::System::IO::DeviceIoControl;

    const GENERIC_WRITE: u32 = 0x4000_0000;
    const IO_REPARSE_TAG_MOUNT_POINT: u32 = 0xA000_0003;
    /// `MAXIMUM_REPARSE_DATA_BUFFER_SIZE`
    const MAX_BUFFER: usize = 16 * 1024;

    let target = without_prefix(source);
    let bytes = target.as_os_str().as_encoded_bytes();
    if bytes.len() < 3 || !bytes[0].is_ascii_alphabetic() || &bytes[1..3] != b":\\" {
        return Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "目录联接只支持本机磁盘路径",
        ));
    }
    let buffer = mount_point_buffer(&target, IO_REPARSE_TAG_MOUNT_POINT);
    if buffer.len() > MAX_BUFFER {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "目录路径过长"));
    }
    std::fs::create_dir(destination)?;
    let result = (|| {
        let directory = std::fs::OpenOptions::new()
            .access_mode(GENERIC_WRITE)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS.0 | FILE_FLAG_OPEN_REPARSE_POINT.0)
            .open(destination)?;
        let mut returned = 0u32;
        // SAFETY: 句柄在调用期间由 `directory` 持有；输入缓冲区与长度取自同一个 Vec，没有输出缓冲区。
        unsafe {
            DeviceIoControl(
                HANDLE(directory.as_raw_handle()),
                FSCTL_SET_REPARSE_POINT,
                Some(buffer.as_ptr().cast()),
                buffer.len() as u32,
                None,
                0,
                Some(&mut returned),
                None,
            )
        }
        .map_err(|_| io::Error::last_os_error())
    })();
    if result.is_err() {
        let _ = std::fs::remove_dir(destination);
    }
    result
}

/// `REPARSE_DATA_BUFFER` 的 MountPoint 形态：替换名带 `\??\` 前缀，显示名不带，各自以 NUL 结尾。
#[cfg(windows)]
fn mount_point_buffer(target: &Path, tag: u32) -> Vec<u8> {
    use std::os::windows::ffi::OsStrExt;
    let print: Vec<u16> = target.as_os_str().encode_wide().collect();
    let mut substitute: Vec<u16> = "\\??\\".encode_utf16().collect();
    substitute.extend_from_slice(&print);
    let (substitute_len, print_len) = (substitute.len() * 2, print.len() * 2);
    let path_len = substitute_len + 2 + print_len + 2;

    let mut buffer = Vec::with_capacity(16 + path_len);
    buffer.extend_from_slice(&tag.to_le_bytes());
    buffer.extend_from_slice(&((8 + path_len) as u16).to_le_bytes());
    buffer.extend_from_slice(&0u16.to_le_bytes());
    for value in [0, substitute_len, substitute_len + 2, print_len] {
        buffer.extend_from_slice(&(value as u16).to_le_bytes());
    }
    for unit in substitute.into_iter().chain([0]).chain(print).chain([0]) {
        buffer.extend_from_slice(&unit.to_le_bytes());
    }
    buffer
}

/// 去掉 `\\?\` / `\??\` 前缀和末尾分隔符。其他平台原样返回。
fn without_prefix(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        let text = path.to_string_lossy();
        for prefix in [r"\\?\UNC\", r"\??\UNC\"] {
            if let Some(rest) = text.strip_prefix(prefix) {
                return PathBuf::from(format!(r"\\{rest}"));
            }
        }
        for prefix in [r"\\?\", r"\??\"] {
            if let Some(rest) = text.strip_prefix(prefix) {
                return PathBuf::from(rest);
            }
        }
    }
    path.to_path_buf()
}

/// 供比较用的形态。Windows 不分大小写；macOS 虽常见不分大小写的卷，但按区分处理，
/// 判错的方向是「不认作自己的」，不会误删。
fn comparable(path: &Path) -> PathBuf {
    let path = without_prefix(path);
    #[cfg(windows)]
    let path = PathBuf::from(path.to_string_lossy().replace('/', "\\").to_lowercase());
    // 逐段重组会去掉末尾分隔符与中间的 `.`
    path.components().collect()
}

/// 链接指向的绝对路径。含 `..` 时按字面算不准（中间可能还有链接），交给系统解析，解析不了就算读不出。
pub fn target_of(link: &Path) -> io::Result<PathBuf> {
    let raw = std::fs::read_link(link)?;
    let absolute = if raw.is_absolute() {
        raw
    } else {
        link.parent().unwrap_or(link).join(raw)
    };
    if absolute
        .components()
        .any(|part| part == Component::ParentDir)
    {
        return absolute.canonicalize();
    }
    Ok(absolute)
}

/// `path` 的几种等价写法：原样，以及把已存在的父目录解析成真实路径后的写法。
/// 主副本被删掉后仍要认得出指向它的失效链接，所以不能只靠 `canonicalize(path)`。
fn spellings(path: &Path) -> Vec<PathBuf> {
    let mut forms = vec![comparable(path)];
    if let (Some(parent), Some(name)) = (path.parent(), path.file_name()) {
        if let Ok(parent) = parent.canonicalize() {
            forms.push(comparable(&parent.join(name)));
        }
    }
    forms
}

/// 链接目标是否就是 `expected`。
pub fn points_to(target: &Path, expected: &Path) -> bool {
    spellings(expected).contains(&comparable(target))
        || is_direct_target(target, expected).unwrap_or(false)
}

/// 链接目标是否位于 `root` 内部。
pub fn points_inside(target: &Path, root: &Path) -> bool {
    let target = comparable(target);
    spellings(root)
        .iter()
        .any(|root| target != *root && target.starts_with(root))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::skills::files::{exists, is_link, skill_tempdir};
    use std::fs;

    /// Windows 上普通用户也必须能建链接 —— 这是改用 junction 的全部理由，失败就不是「环境不支持」。
    #[test]
    fn links_are_created_without_elevation_and_removing_them_keeps_the_source() {
        let temp = skill_tempdir().unwrap();
        let source = temp.path().join("源 目录 & 100%");
        fs::create_dir(&source).unwrap();
        fs::write(source.join("SKILL.md"), "v1").unwrap();
        let link = temp.path().join("链接 目录");
        link_dir(&source.canonicalize().unwrap(), &link).unwrap();

        assert!(is_link(&link));
        assert!(fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink());
        assert!(points_to(&target_of(&link).unwrap(), &source));
        fs::write(source.join("SKILL.md"), "v2").unwrap();
        assert_eq!(fs::read_to_string(link.join("SKILL.md")).unwrap(), "v2");

        #[cfg(windows)]
        fs::remove_dir(&link).unwrap();
        #[cfg(unix)]
        fs::remove_file(&link).unwrap();
        assert!(source.join("SKILL.md").exists());
    }

    #[test]
    fn broken_links_are_still_attributed_to_their_former_target() {
        let temp = skill_tempdir().unwrap();
        let library = temp.path().join("library");
        let source = library.join("demo");
        fs::create_dir_all(&source).unwrap();
        let link = temp.path().join("link");
        link_dir(&source.canonicalize().unwrap(), &link).unwrap();
        fs::remove_dir_all(&source).unwrap();
        assert!(exists(&link) && !link.exists());
        let target = target_of(&link).unwrap();
        assert!(points_to(&target, &source));
        assert!(points_inside(&target, &library));
    }

    #[test]
    fn neighbours_and_the_root_itself_are_not_inside_the_library() {
        let temp = skill_tempdir().unwrap();
        let library = temp.path().join("skills");
        fs::create_dir(&library).unwrap();
        assert!(points_inside(&library.join("demo"), &library));
        assert!(!points_inside(&library, &library));
        assert!(!points_inside(
            &temp.path().join("skills-other/demo"),
            &library
        ));
        assert!(!points_to(&library.join("demo"), &library.join("demo2")));
    }

    #[cfg(windows)]
    #[test]
    fn windows_spellings_of_one_path_compare_equal() {
        let expected = Path::new(r"C:\Data\Skills\demo");
        for text in [
            r"\\?\C:\Data\Skills\demo",
            r"c:\data\skills\DEMO\",
            r"\??\C:\Data\Skills\demo",
            "C:/Data/Skills/demo",
        ] {
            assert!(points_to(Path::new(text), expected), "{text}");
        }
        assert!(points_inside(
            Path::new(r"\\?\UNC\server\share\skills\demo"),
            Path::new(r"\\server\share\skills")
        ));
    }
}
