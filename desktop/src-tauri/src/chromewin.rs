// Windows: finding the Switchboard window Chrome already has open, and bringing
// it to the front, so opening Switchboard again never adds a second window.
// (On Linux wmctrl does this; see show_in_browser in main.rs.) Plain calls to
// user32, which every Windows has, rather than a package for seven functions.

// A Chrome app window is titled as its page: "Switchboard", or "(3) Switchboard"
// when three things need you. An ordinary tab ends in "- Google Chrome".
pub fn is_board_title(title: &str) -> bool {
    let t = title.trim();
    t == "Switchboard" || t.ends_with(") Switchboard")
}

#[cfg(windows)]
mod win {
    type Hwnd = isize;
    #[link(name = "user32")]
    extern "system" {
        fn EnumWindows(each: unsafe extern "system" fn(Hwnd, isize) -> i32, param: isize) -> i32;
        fn GetClassNameW(w: Hwnd, buf: *mut u16, max: i32) -> i32;
        fn GetWindowTextW(w: Hwnd, buf: *mut u16, max: i32) -> i32;
        fn IsWindowVisible(w: Hwnd) -> i32;
        fn IsIconic(w: Hwnd) -> i32;
        fn ShowWindow(w: Hwnd, how: i32) -> i32;
        fn SetForegroundWindow(w: Hwnd) -> i32;
        fn keybd_event(key: u8, scan: u8, flags: u32, extra: usize);
    }

    fn text(read: unsafe extern "system" fn(Hwnd, *mut u16, i32) -> i32, w: Hwnd) -> String {
        let mut buf = [0u16; 256];
        let n = unsafe { read(w, buf.as_mut_ptr(), buf.len() as i32) };
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
    }

    unsafe extern "system" fn each(w: Hwnd, found: isize) -> i32 {
        // The class keeps the app's own hidden window, also titled Switchboard, out of it.
        if IsWindowVisible(w) != 0 && text(GetClassNameW, w).starts_with("Chrome_WidgetWin") && super::is_board_title(&text(GetWindowTextW, w)) {
            *(found as *mut Hwnd) = w;
            return 0; // found: stop looking
        }
        1
    }

    // True when there was a window to show.
    pub fn bring_forward() -> bool {
        const SW_RESTORE: i32 = 9;
        const VK_MENU: u8 = 0x12;
        const KEYUP: u32 = 2;
        let mut found: Hwnd = 0;
        unsafe {
            EnumWindows(each, &mut found as *mut Hwnd as isize);
            if found == 0 { return false; }
            if IsIconic(found) != 0 { ShowWindow(found, SW_RESTORE); }
            // Windows may refuse to let a background app raise a window; a tap of Alt lifts that.
            if SetForegroundWindow(found) == 0 {
                keybd_event(VK_MENU, 0, 0, 0);
                keybd_event(VK_MENU, 0, KEYUP, 0);
                SetForegroundWindow(found);
            }
        }
        true
    }
}
#[cfg(windows)]
pub use win::bring_forward;

#[cfg(test)]
mod tests {
    use super::is_board_title;

    #[test]
    fn only_the_board_itself() {
        assert!(is_board_title("Switchboard"));
        assert!(is_board_title("(12) Switchboard"));
        assert!(!is_board_title("Switchboard - Google Chrome"));
        assert!(!is_board_title("(2) Switchboard - Google Chrome"));
        assert!(!is_board_title("main.rs - Switchboard - Visual Studio Code"));
        assert!(!is_board_title("About Switchboard"));
    }
}
