# 1.3 Lighter: design and plan

**Why:** 1.2.0 takes 377 MB, of which 2 MB is the app; the rest is the browser Electron ships. The owner wants
it small, and the features planned next (quick bar, text shortcuts) need the native part, so it moves first.

**Goal:** the same app on Tauri 2, using the WebView2 browser that is part of Windows.

## Must hold
- The library stays at `%APPDATA%\Prompt Vault\library.json`, in the same format, with the same backup rules.
- Installing over 1.2.0 removes the old program and never touches the library.
- Every 1.2.0 feature works: tray, global shortcut, single window, open at login, hidden start, window position,
  acrylic sidebar, themes, export and import, link reading and opening, the opening animation.
- Page reading keeps its limits: http/https, public addresses only, checked on every redirect, no cookies, time and size caps.
- Nothing typed is lost on quit: the page saves before the process ends.

## Approaches considered
- **Tauri (chosen by the owner):** about 10-20 MB. The native part is rewritten in Rust.
- Trimming Electron: about 300 MB at best.

## Structure
- `src/` is the web part, served as it is, with no build step. `src/renderer/api.js` is the only file that talks to the native part.
- `src/shared/page.js` parses pages (moved from the old main process, with its tests).
- `src-tauri/src/`: `store.rs` (library file), `fetch.rs` (the only networking), `window.rs` (position, reveal),
  `lib.rs` (commands, tray, shortcut, lifecycle). `installer.nsh` removes the Electron version.
- `test/e2e/` drives the real app on Windows in CI, including an upgrade from the released 1.2.0.

## Not included
New features, automatic updates.
