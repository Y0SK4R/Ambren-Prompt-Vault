# Ambren for Android (version 2.3)

**Why:** use the same prompts and links on a phone (Samsung S24 Ultra) as on the computer, without an account or a server.

**Status:** waiting for approval. Decided by the user: a connection by QR code, and a code that works once, with a new one for every connection, and at most 3 mobile devices. The writing features that were planned as 2.3 come after this, in 2.4.

## Goals
- The library on the phone and on the computer stay the same.
- The phone has its own full copy, so everything works anywhere.
- One project: the phone and Windows app share their code and version number.
- It runs on Android 14 and newer.

**Not in the first version:** voice typing, the Play Store, iPhone, more than one computer, syncing away from home.

**It has failed if** something the user saved is lost, or if it feels like a website in a frame.

## Approaches
1. **The same app built for Android with Tauri** (chosen). Reuses the library, sorting, look and most screens. Needs phone layouts and a split between Windows and shared native code.
2. A new native Android app. Best fit with Android, but everything is written and maintained twice.
3. A web page that the computer serves to the phone's browser. Quick, but useless away from home.

For the connection: home Wi-Fi (chosen) or an encrypted file in Google Drive (needs a sign-in; can be added later on top of the same merging).

## Connecting with a QR code
- Windows: Settings gets a category **Phone** with a QR code (the app can already draw them). Phone: "Connect to My Computer" opens the camera and scans it (official Tauri barcode plugin).
- **A code works once.** It's random, and is thrown away the moment a phone uses it, after 2 minutes, or when Settings closes. Showing the page again makes a new one. A photo of an old code is worthless.
- The code only starts the connection. With it, both sides agree on a new secret key that was never in the code and is never sent. Everything after that is encrypted with it, by a well-known library.
- Once connected, the phone stays connected without scanning. Disconnecting, on either side, throws the key away; connecting again needs a new code and makes a new key. The libraries stay.
- **At most 3 mobile devices.** Each has its own code and its own key. Settings lists them by name, with when they were last up to date and a Disconnect button each. With 3 connected there's no code until one is disconnected; the computer checks this too, not only the page.
- Before the first exchange both sides make a backup.

## Keeping up to date
- The computer listens only while at least one device is connected or a code is on screen. Being in the tray is enough.
- The phone starts: when it opens, a moment after each change, and every 30 seconds while on screen. When the computer's address changed, it asks the network where it is.
- Windows asks once whether Ambren may use the network. Settings explains this, and says what to check when the connection fails (same Wi-Fi, no guest network, VPN, the Windows question).

## Merging
The computer is in the middle: devices exchange with it, never with each other, so a change on one reaches the others through it. For each device, both sides keep the library as it was after their last exchange, so it knows what changed on each side since then.
- Per item and per field: a change on one side wins over no change. Starring on the phone and editing on the computer both survive.
- The same text changed on both sides: the newest stays, the other goes into Earlier Versions. Clock differences are measured and taken off.
- Deleting goes across, unless the item was edited on the other side after that; then it stays.
- Counters, calendar days and uses: what each side added is added up, never counted twice.
- Categories, rules, tags, order, pins, name, profile picture, weekly goal: the same on both. Theme, dock, sounds and other looks: per device.
- An exchange that stops halfway changes nothing. Repeating one changes nothing.

## The phone app
- One column: the list, then the prompt slides over it. The back gesture closes what's on top.
- The dock at the bottom, with five buttons (chosen separately from the computer) and the big Copy button inside a prompt.
- Home, search, categories, favorites, links, archive, trash, filling in blanks, Earlier Versions, and Settings as a list of categories.
- A long press opens the menu that a right click opens on Windows. Room for the keyboard, camera cut-out and gesture bar.
- **Share to Ambren** from any app: a link is saved and sorted as a link, other text becomes a prompt.
- Light and dark mode, and smooth animations. Effects that cost battery are off to start with.

## The picked features
**Phone and computer together**
- **Send to my computer:** the prompt or link goes on the computer's clipboard, with a small message there. It works when both can reach each other; otherwise it waits.
- **Send to my phone:** also for links. Android stops apps in the background, and without a server nothing can wake the phone, so it appears when Ambren is opened there, on top, ready to copy.
- **Continue where you left off:** home offers the last thing written on another device, at the same spot.

**Quick**
- **Home screen widget:** favorite prompts, one tap to copy. A prompt with blanks opens Ambren to fill them in.
- **Swipe a prompt:** right copies, left shows favorite and delete. Deleting can be undone.
- **Light vibration** on copy, pin and drop, with a switch.
- **Pull down to search** in the list and on home.

**Text from pictures**
- **Photo to prompt** and **text from a shared screenshot:** read on the phone, shown for a check before saving. The picture isn't kept. An engine that sends nothing out is a must: Google's ready-made one reports usage to Google, so an open source one is tried first.

**Samsung DeX:** a window as wide as the computer's gets the computer's layout, with mouse, keyboard shortcuts and right click. A phone on its side and a tablet get list and prompt next to each other through the same rule.

**Private and safe**
- **Fingerprint lock** (off at first): asked at opening and after a chosen time away, with the phone's own PIN as the other way in. While it's on, the widget and the list of recent apps show no texts.
- **Lost phone button** in the computer's Settings: the device is cut off at once and stops counting as one of the 3. If Ambren on it reaches the computer again, it erases its library, versions and backups. Settings says plainly that this needs the home Wi-Fi, and that the phone's own Find My Device is the first thing to use.
- **Backup on the phone:** the same daily file and the same rules as on Windows, to a chosen folder if wanted. Either device can open the other's. Restoring counts as a change made now, so it reaches the other devices too, after a question that says so. Android's own cloud backup is off for Ambren.

## Installing and updating
- An `.apk` on the same GitHub release. The phone looks for new versions there and offers them; Android asks before installing.
- Every version must be signed with the same key, or the phone refuses the update. The key is made once. The user keeps it as a GitHub secret, with a copy in a safe place, and it's never in the project.
- Google's rules for apps from outside the Play Store go worldwide in 2027. A free hobby account may be needed then.

## Order of work
1. Split the native code, so that the Windows app is unchanged and the shared part builds for Android.
2. Merging, as shared code without a screen, with tests first.
3. Connecting, tested between copies on one computer.
4. The phone screens, swiping, vibration, pull to search, and Share to Ambren.
5. **First test `.apk` for the user:** connecting and everyday use on the real phone.
6. Sending both ways, continuing, widget, fingerprint lock, lost phone, backups.
7. Text from pictures, and DeX.
8. Updating, and building the `.apk` in the GitHub run beside the Windows build.
9. **Second test `.apk` with everything**, before anything goes on main.

## Must be tested
- Both sides changed offline, in every combination of edit, star, move, delete and restore.
- A lost connection at every step; the same exchange twice.
- A clock that is hours off; a phone that was away for months; an empty phone; two libraries that were both in use before connecting.
- Three devices with changes at once, and a fourth that is refused. Disconnecting one leaves the others alone.
- A code that was used, is too old, or is scanned by two phones at once; a stranger on the same Wi-Fi.
- Erasing a lost phone, and only that one. Restoring a backup on one device while another has new changes.
- The widget and lock: nothing readable while locked.
- Different versions on both sides: they say so, and exchange nothing they don't both understand.

What can't be tested here: a real S24 Ultra, its camera and a home router. DeX, the fingerprint and the vibration can't either. The user tries those in steps 5 and 9.
