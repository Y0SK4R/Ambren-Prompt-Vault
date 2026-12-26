//! The native part of Ambren.
//! The page (src/renderer) can only use the commands in common.rs and in desktop.rs or mobile.rs;
//! src/renderer/api.js lists them.

// Each side uses only its part of what they share.
#![cfg_attr(target_os = "android", allow(dead_code))]

mod backup;
mod common;
mod fetch;
mod link;
#[cfg(any(target_os = "android", test))]
mod read;
mod store;
mod update;

#[cfg(desktop)]
mod desktop;
#[cfg(desktop)]
mod keys;
#[cfg(desktop)]
mod taskbar;
#[cfg(desktop)]
mod texts;
#[cfg(desktop)]
mod travel;
#[cfg(desktop)]
mod voice;
#[cfg(desktop)]
mod window;
#[cfg(desktop)]
pub use desktop::run;

#[cfg(mobile)]
mod mobile;
