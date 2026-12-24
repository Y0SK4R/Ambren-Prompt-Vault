//! The menu of the app's button in the taskbar: the latest prompts, and a few things to do.
//! Its items start the app with arguments, which end up at the app that's running (see `asked` in lib.rs).

use std::sync::Mutex;

/// Windows puts windows and shortcuts with the same id together. The installer gives the shortcuts this one.
#[cfg(windows)]
const APP: windows_core::PCWSTR = windows_core::w!("com.promptvault.app");

/// Call before there are any windows.
pub fn set_app_id() {
    #[cfg(windows)]
    let _ = unsafe { windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID(APP) };
}

/// The last list, so the menu can be made again when the language changes.
static LATEST: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());

/// `latest` has a name and the arguments for each prompt. Call on the main thread.
pub fn fill(latest: Vec<(String, String)>) {
    *LATEST.lock().unwrap() = latest.clone();
    #[cfg(windows)]
    if let Err(e) = menu::fill(&latest) {
        eprintln!("Couldn't fill the taskbar menu: {e}");
    }
    #[cfg(not(windows))]
    let _ = latest;
}

/// Makes the menu again with the same prompts, in the language now chosen. Call on the main thread.
pub fn refresh() {
    let latest = LATEST.lock().unwrap().clone();
    fill(latest);
}

#[cfg(windows)]
#[allow(non_snake_case)] // the names Windows uses
mod menu {
    use std::ffi::c_void;
    use windows::Win32::{
        System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER},
        UI::Shell::{
            Common::{IObjectArray, IObjectCollection},
            DestinationList, EnumerableObjectCollection, ICustomDestinationList, IShellLinkW, ShellLink,
        },
    };
    use windows_core::{Interface, Result, GUID, HRESULT, HSTRING};

    #[repr(C)]
    struct PropertyKey {
        set: GUID,
        id: u32,
    }

    /// PKEY_Title
    const TITLE: PropertyKey = PropertyKey { set: GUID::from_u128(0xf29f85e0_4ff9_1068_ab91_08002b27b3d9), id: 2 };

    /// A PROPVARIANT that holds text.
    #[repr(C)]
    struct Text {
        kind: u16,
        reserved: [u16; 3],
        text: *const u16,
        rest: usize,
    }
    const VT_LPWSTR: u16 = 31;

    /// Only what's used here. Turning on this part of the `windows` crate would build all of it again.
    #[windows_core::interface("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99")]
    unsafe trait IPropertyStore: windows_core::IUnknown {
        fn GetCount(&self, count: *mut u32) -> HRESULT;
        fn GetAt(&self, index: u32, key: *mut c_void) -> HRESULT;
        fn GetValue(&self, key: *const c_void, value: *mut c_void) -> HRESULT;
        fn SetValue(&self, key: *const PropertyKey, value: *const Text) -> HRESULT;
        fn Commit(&self) -> HRESULT;
    }

    fn link(name: &str, args: &str) -> Result<IShellLinkW> {
        let exe = HSTRING::from(std::env::current_exe().unwrap_or_default().as_path());
        let name = HSTRING::from(name);
        unsafe {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
            link.SetPath(&exe)?;
            link.SetArguments(&HSTRING::from(args))?;
            link.SetIconLocation(&exe, 0)?;
            let store: IPropertyStore = link.cast()?;
            store.SetValue(&TITLE, &Text { kind: VT_LPWSTR, reserved: [0; 3], text: name.as_ptr(), rest: 0 }).ok()?;
            store.Commit().ok()?;
            Ok(link)
        }
    }

    fn list<'a>(items: impl Iterator<Item = (&'a str, &'a str)>) -> Result<IObjectArray> {
        unsafe {
            let all: IObjectCollection = CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;
            for (name, args) in items {
                all.AddObject(&link(name, args)?)?;
            }
            all.cast()
        }
    }

    pub fn fill(latest: &[(String, String)]) -> Result<()> {
        unsafe {
            let menu: ICustomDestinationList = CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER)?;
            menu.SetAppID(super::APP)?;
            let mut room = 0;
            let _removed: IObjectArray = menu.BeginList(&mut room)?;
            if !latest.is_empty() {
                // Refused when the user turned recent items off in Windows. Then there's just the rest.
                let title = HSTRING::from(crate::desktop::say("Copy Again", "Copiar otra vez"));
                let _ = menu.AppendCategory(&title, &list(latest.iter().map(|(n, a)| (n.as_str(), a.as_str())))?);
            }
            let new = crate::desktop::say("New Prompt", "Nuevo prompt");
            let find = crate::desktop::say("Find a Prompt", "Buscar un prompt");
            menu.AddUserTasks(&list([(new, "--new"), (find, "--find")].into_iter())?)?;
            menu.CommitList()
        }
    }
}
