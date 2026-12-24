//! 让系统画的标题栏和窗口连成一片。
//!
//! 标题栏不在网页里，CSS 管不到。系统给的灰色和窗口底色差一点，看上去像窗口顶上多贴了一条；
//! 左边的图标和名字又和侧栏顶上的那一份重复。这里把它染成窗口的颜色，染上以后才去掉重复的图标和名字。
//! 任务栏和 Alt+Tab 里的名字和图标不受影响；拖动、双击最大化、贴靠布局、右键菜单都还是系统的。
//!
//! 颜色由前端从 CSS 变量里取，不在这里另抄一份。Windows 10 改不了标题栏颜色：染不上就保持原样。

use crate::error::{AppError, AppResult};

/// `color` 是窗口底色的红、绿、蓝；传空就交还给系统（开着高对比度时要这样）。
#[tauri::command]
pub async fn tint_title_bar(window: tauri::WebviewWindow, color: Option<[u8; 3]>) -> AppResult<()> {
    #[cfg(windows)]
    {
        let failed = |e: tauri::Error| AppError::Other(e.to_string());
        let hwnd = window.hwnd().map_err(failed)?.0 as isize;
        // 与 `setTheme` 走同一条队列，排在它后面：先换深浅色，再染色。
        window.run_on_main_thread(move || frame::apply(hwnd, color)).map_err(failed)?;
    }
    #[cfg(not(windows))]
    let _ = (window, color, AppError::Other);
    Ok(())
}

#[cfg(windows)]
mod frame {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_CAPTION_COLOR, DWMWA_COLOR_DEFAULT};
    use windows::Win32::UI::Controls::{SetWindowThemeAttribute, WTA_NONCLIENT, WTA_OPTIONS, WTNCA_NODRAWCAPTION, WTNCA_NODRAWICON, WTNCA_NOSYSMENU};
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER};

    /// 名字、图标，以及点图标弹出的那个菜单。Windows 11 上只写「不画图标」不起作用，图标照样在，
    /// 三个一起写才会消失。右键标题栏和 Alt+空格 打开的菜单不归它管。
    const DUPLICATE: u32 = WTNCA_NODRAWCAPTION | WTNCA_NODRAWICON | WTNCA_NOSYSMENU;

    /// Windows 的颜色是 0x00BBGGRR，红在最低的一个字节。
    pub(super) fn colorref([red, green, blue]: [u8; 3]) -> u32 {
        u32::from_le_bytes([red, green, blue, 0])
    }

    /// 必须在主线程调用。每一步都只影响外观，失败了不报错。
    pub(super) fn apply(hwnd: isize, color: Option<[u8; 3]>) {
        let hwnd = HWND(hwnd as *mut core::ffi::c_void);
        let caption = color.map_or(DWMWA_COLOR_DEFAULT, colorref);
        unsafe {
            let tinted = DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR, (&raw const caption).cast(), size_of::<u32>() as u32).is_ok();
            let options = WTA_OPTIONS { dwFlags: if tinted && color.is_some() { DUPLICATE } else { 0 }, dwMask: DUPLICATE };
            let _ = SetWindowThemeAttribute(hwnd, WTA_NONCLIENT, (&raw const options).cast(), size_of::<WTA_OPTIONS>() as u32);
            // 让系统按新的设置重画一次边框。
            let _ = SetWindowPos(hwnd, HWND::default(), 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
        }
    }
}

#[cfg(all(test, windows))]
mod tests {
    /// 字节顺序写反不会报错，只会让浅紫灰变成浅黄灰。
    #[test]
    fn colours_are_passed_with_red_in_the_lowest_byte() {
        assert_eq!(super::frame::colorref([0xEF, 0xF0, 0xF4]), 0x00F4_F0EF);
        assert_eq!(super::frame::colorref([0x13, 0x13, 0x15]), 0x0015_1313);
    }
}
