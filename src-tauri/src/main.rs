// Windows release 下隐藏控制台窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--serve")) {
        std::process::exit(synaroute_lib::headless::run());
    }
    synaroute_lib::run()
}
