//! Pasting into the program you were using, and noticing Ctrl+C twice.
//!
//! The keyboard is never watched. After something is copied, and only then, this looks for half a
//! second whether C is pressed again.

#[cfg(windows)]
pub use win::*;

/// The window that had the keyboard before the quick bar came up. 0 is none to paste into.
#[cfg(not(windows))]
pub fn front() -> isize {
    0
}

#[cfg(not(windows))]
pub fn paste_into(_: isize) -> bool {
    false
}

#[cfg(windows)]
mod win {
    use std::{
        mem::{size_of, zeroed},
        ptr::{null, null_mut},
        thread::{self, sleep},
        time::{Duration, Instant},
    };
    use windows_sys::Win32::{
        Foundation::HWND,
        System::DataExchange::{AddClipboardFormatListener, IsClipboardFormatAvailable, RegisterClipboardFormatW},
        UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
    };

    const C: u16 = b'C' as u16;
    const V: u16 = b'V' as u16;
    const STEP: Duration = Duration::from_millis(8);

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain([0]).collect()
    }

    fn down(key: u16) -> bool {
        unsafe { GetAsyncKeyState(key.into()) < 0 }
    }

    /// Looks every few milliseconds whether something is so.
    fn within(ms: u64, mut so: impl FnMut() -> bool) -> bool {
        let end = Instant::now() + Duration::from_millis(ms);
        while !so() {
            if Instant::now() > end {
                return false;
            }
            sleep(STEP);
        }
        true
    }

    fn is_ours(window: HWND) -> bool {
        let mut process = 0;
        unsafe { GetWindowThreadProcessId(window, &mut process) };
        process == std::process::id()
    }

    /// The window that has the keyboard now. 0 for Ambren itself, the desktop and the taskbar.
    pub fn front() -> isize {
        let window = unsafe { GetForegroundWindow() };
        if window.is_null() || is_ours(window) {
            return 0;
        }
        let mut name = [0u16; 64];
        let n = unsafe { GetClassNameW(window, name.as_mut_ptr(), name.len() as i32) }.max(0) as usize;
        match String::from_utf16_lossy(&name[..n]).as_str() {
            "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd" => 0,
            _ => window as isize,
        }
    }

    /// Goes back to that window and presses Ctrl+V. False when that isn't possible.
    pub fn paste_into(window: isize) -> bool {
        let window = window as HWND;
        if window.is_null() || unsafe { IsWindow(window) } == 0 {
            return false;
        }
        // An Enter that's still held down would go on in the other program, and send a message there.
        let held = [VK_RETURN, VK_CONTROL, VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN, VK_LBUTTON];
        if !within(1500, || !held.iter().any(|k| down(*k))) {
            return false;
        }
        unsafe { SetForegroundWindow(window) };
        if !within(600, || unsafe { GetForegroundWindow() } == window) {
            return false;
        }
        sleep(Duration::from_millis(50)); // the program puts the cursor back where it was
        let key = |vk: u16, flags: u32| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: unsafe { MapVirtualKeyW(vk.into(), MAPVK_VK_TO_VSC) } as u16, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
        };
        let keys = [key(VK_CONTROL, 0), key(V, 0), key(V, KEYEVENTF_KEYUP), key(VK_CONTROL, KEYEVENTF_KEYUP)];
        unsafe { SendInput(keys.len() as u32, keys.as_ptr(), size_of::<INPUT>() as i32) == keys.len() as u32 }
    }

    /// Something was just copied. Is Ctrl+C pressed once more, right away?
    fn copied_again() -> bool {
        let mut let_go = false;
        within(500, || {
            let c = down(C);
            let_go |= !c;
            c && let_go && down(VK_CONTROL) && !down(VK_SHIFT) && !down(VK_MENU)
        })
    }

    /// Calls `then` after Ctrl+C twice in another program, while `on` says so.
    pub fn on_double_copy(on: impl Fn() -> bool + Send + 'static, then: impl Fn() + Send + 'static) {
        thread::spawn(move || unsafe {
            // A window that can't be seen, because Windows tells windows about the clipboard.
            let class = wide("STATIC");
            let window = CreateWindowExW(0, class.as_ptr(), null(), 0, 0, 0, 0, 0, HWND_MESSAGE, null_mut(), null_mut(), null());
            if window.is_null() || AddClipboardFormatListener(window) == 0 {
                eprintln!("Couldn't listen for Ctrl+C twice");
                return;
            }
            let mut message: MSG = zeroed();
            while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {
                if message.message == WM_CLIPBOARDUPDATE {
                    if on() && !is_ours(GetForegroundWindow()) {
                        if copied_again() {
                            settled();
                            then();
                        }
                        // Holding Ctrl+C copies many times. Those are over by now.
                        while PeekMessageW(&mut message, window, WM_CLIPBOARDUPDATE, WM_CLIPBOARDUPDATE, PM_REMOVE) != 0 {}
                    }
                } else {
                    DispatchMessageW(&message);
                }
            }
        });
    }

    /// Waits for the keys to be let go, and for the program to have copied.
    fn settled() {
        within(1500, || !down(C));
        sleep(Duration::from_millis(120));
    }

    /// Password managers ask for what they copy not to be kept.
    pub fn is_private() -> bool {
        ["ExcludeClipboardContentFromMonitorProcessing", "Clipboard Viewer Ignore"]
            .iter()
            .any(|name| unsafe { IsClipboardFormatAvailable(RegisterClipboardFormatW(wide(name).as_ptr())) } != 0)
    }
}
