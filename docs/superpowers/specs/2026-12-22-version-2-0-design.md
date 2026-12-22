# Prompt Vault 2.0

What was agreed before building it, and the choices made on the way.

## Why

The app had grown a lot, but someone opening it for the first time got no help, and the 1.9 calendar was too big. 2.0 welcomes new people, makes the calendar compact, and brings what was promised for it: QR codes, a quick bar, a dock on the desktop, a USB copy, and updates that install themselves.

## What it does

- **Calendar:** small squares like GitHub's, a year view, a ring for the weekly goal, days off, notes, a card for each month, "a year ago today", and one quiet reminder after some days away.
- **First steps:** welcome, name, uses (each becomes a category with examples), text files, look, sounds and voice typing, controls and goal, four things to try, done. Every step can be skipped. People who already use the app see what's new instead. Settings can show both again.
- **Text files:** `shared/gather.js` splits files into prompts and links, names them, tidies the text and picks a category. Nothing is added before it's checked.
- **Getting around:** back and forward, a list of shortcuts (`?`), search in Settings.
- **Quick bar** (`bar.html`) on the shortcut, and **desktop dock** (`desk.html`, off at first). Both are pages without a library: the main page sends them what they show.
- **Own windows** can be see-through, go to a side of the screen, and come back where they were.
- **Updates:** `update.rs` asks GitHub for the latest release, downloads the installer, compares its size and SHA-256 with what GitHub says, and runs it. That happens after ten minutes in the tray with nothing else open, or when asked. A version that was tried once isn't tried by itself again.

## Decided

- Updates need internet. The updater of Tauri needs a signing key to be kept somewhere, so this uses the installer of the release itself. It trusts GitHub: whoever can publish a release can publish an update.
- A portable copy only says that there's a new version.
- The USB copy keeps its data next to it, in "Prompt Vault Data". An installed copy that is running and the one on the stick count as the same app, so starting one shows the other.
- The reminder only works while the app is in the tray.

## The build

The run for 1.9 took 13 minutes: everything was compiled twice, one step after another, and each new version threw away what was kept from the last. Now the build, the tests, the try-out and the upgrade run next to each other, what other people's code compiles to is kept between versions, and link-time optimization is "thin" (71 instead of about 100 seconds, for half a megabyte more). The first run after this still has to fill what is kept.
