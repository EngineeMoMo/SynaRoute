use std::io;
use tokio::process::{Child, Command};

#[cfg(windows)]
mod platform {
    use super::*;
    use windows::Win32::{Foundation::{CloseHandle, ERROR_ACCESS_DENIED, HANDLE, STILL_ACTIVE}, System::{
        Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Thread32First, Thread32Next, THREADENTRY32, TH32CS_SNAPTHREAD},
        JobObjects::{AssignProcessToJobObject, CreateJobObjectW, SetInformationJobObject, JobObjectExtendedLimitInformation, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE},
        Threading::{GetExitCodeProcess, OpenProcess, OpenThread, ResumeThread, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA, PROCESS_TERMINATE, THREAD_SUSPEND_RESUME},
    }};

    pub struct Tree(isize);
    impl Drop for Tree {
        fn drop(&mut self) { unsafe { let _ = CloseHandle(HANDLE(self.0 as *mut _)); } }
    }
    fn error(error: windows::core::Error) -> io::Error { io::Error::other(error.to_string()) }
    impl Tree {
        fn new() -> io::Result<Self> {
            unsafe {
                let handle = CreateJobObjectW(None, None).map_err(error)?;
                let tree = Self(handle.0 as isize);
                let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
                limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                SetInformationJobObject(handle, JobObjectExtendedLimitInformation, &limits as *const _ as *const _, std::mem::size_of_val(&limits) as u32).map_err(error)?;
                Ok(tree)
            }
        }
        fn attach_and_resume(&self, pid: u32) -> io::Result<()> {
            unsafe {
                let process = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, false, pid).map_err(error)?;
                let assigned = AssignProcessToJobObject(HANDLE(self.0 as *mut _), process);
                let _ = CloseHandle(process);
                assigned.map_err(error)?;
                let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0).map_err(error)?;
                let owned_snapshot = Self(snapshot.0 as isize);
                let mut entry = THREADENTRY32 { dwSize: std::mem::size_of::<THREADENTRY32>() as u32, ..Default::default() };
                Thread32First(snapshot, &mut entry).map_err(error)?;
                loop {
                    if entry.th32OwnerProcessID == pid {
                        let thread = OpenThread(THREAD_SUSPEND_RESUME, false, entry.th32ThreadID).map_err(error)?;
                        let previous = ResumeThread(thread);
                        let failure = io::Error::last_os_error();
                        let _ = CloseHandle(thread);
                        drop(owned_snapshot);
                        return if previous == u32::MAX { Err(failure) } else { Ok(()) };
                    }
                    Thread32Next(snapshot, &mut entry).map_err(error)?;
                }
            }
        }
    }
    pub async fn spawn(command: &mut Command) -> io::Result<(Child, Tree)> {
        let tree = Tree::new()?;
        command.creation_flags(0x0800_0000 | 0x0000_0004).kill_on_drop(true);
        let mut child = command.spawn()?;
        let result = child.id().ok_or_else(|| io::Error::other("child process ID unavailable")).and_then(|pid| tree.attach_and_resume(pid));
        if let Err(error) = result {
            let _ = child.start_kill();
            drop(tree);
            let _ = child.wait().await;
            return Err(error);
        }
        Ok((child, tree))
    }
    /// 这个进程还在不在。没有权限看的也算在。
    pub fn is_running(pid: u32) -> bool {
        unsafe {
            match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                Ok(process) => {
                    // 已经结束、但还有别的程序拿着它的句柄时，也打得开。
                    let mut code = 0;
                    let asked = GetExitCodeProcess(process, &mut code);
                    let _ = CloseHandle(process);
                    asked.is_err() || code == STILL_ACTIVE.0 as u32
                }
                Err(error) => error.code() == ERROR_ACCESS_DENIED.to_hresult(),
            }
        }
    }
}

#[cfg(unix)]
mod platform {
    use super::*;
    use std::os::unix::process::CommandExt;

    pub struct Tree(i32);
    impl Drop for Tree {
        fn drop(&mut self) { unsafe { libc::kill(-self.0, libc::SIGKILL); } }
    }
    pub async fn spawn(command: &mut Command) -> io::Result<(Child, Tree)> {
        command.as_std_mut().process_group(0);
        command.kill_on_drop(true);
        let child = command.spawn()?;
        let pid = child.id().ok_or_else(|| io::Error::other("child process ID unavailable"))?;
        Ok((child, Tree(pid as i32)))
    }
    /// 这个进程还在不在。没有权限管的也算在。
    pub fn is_running(pid: u32) -> bool {
        // 0 和负数指的是一整组进程，不是某一个。
        i32::try_from(pid).is_ok_and(|pid| {
            pid > 0 && (unsafe { libc::kill(pid, 0) } == 0 || io::Error::last_os_error().raw_os_error() == Some(libc::EPERM))
        })
    }
}

pub use platform::{is_running, spawn};

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_process_is_running_until_it_ends() {
        assert!(is_running(std::process::id()));
        // 系统自己的进程一直都在，只是平常没有权限看它。
        assert!(is_running(if cfg!(windows) { 4 } else { 1 }));
        assert!(!is_running(0) || cfg!(windows));
        let mut command = if cfg!(windows) { Command::new("cmd") } else { Command::new("sh") };
        command.args(if cfg!(windows) { ["/C", "exit"] } else { ["-c", "exit"] });
        let (mut child, _tree) = spawn(&mut command).await.unwrap();
        let pid = child.id().unwrap();
        child.wait().await.unwrap();
        // Windows 上还拿着它的句柄，编号不会马上给别的程序用。
        assert!(!is_running(pid));
    }
}
