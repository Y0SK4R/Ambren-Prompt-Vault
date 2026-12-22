# Links and opening animation: design

**Why:** The owner opens Prompt Vault every day but forgets browser bookmarks. Useful sites, tools and
repositories should live next to the prompts, sort themselves, and be one click away. The app should also
open beautifully.

## Links
- Add with `Ctrl+L`, the add button in Links, or by pasting a URL while no text field is focused.
  Saved immediately; details arrive afterwards. A URL that is already saved is selected, not duplicated.
- Types: UI & Components, Animation, Design & Inspiration, Icons & Fonts, Repositories, AI Tools,
  Developer Tools, Learning, Other. Only types in use appear under **Links** in the sidebar.
- Sorting uses built-in rules, not AI. A type chosen by hand is never overwritten, and later links from
  the same site follow it (except sites that host many unrelated things, such as GitHub).
- A link shows its icon, title, address, description, tags and a personal note, with **Open** and **Copy Link**.
- Search, Favorites, Recently Used, Recently Deleted, export and import cover links. Searching from
  All Prompts finds links too.

## Going online
- The app visits a page once, when it is saved (or on Refresh Details), to read its title, description and icon.
- Only http/https, never local or private addresses, no cookies, no scripts run, with time and size limits.
- **Settings → Read page details** turns this off. The app then makes no connections at all.

## Opening
- About 2 seconds: the icon draws itself on a soft glow, unlocks, and the panes spring into place.
- Any click or key skips it. Plays on app start only: not on the global shortcut, nor when started
  hidden in the tray. Respects reduced motion. Can be turned off in Settings.

## Approaches considered
- **Visit each page once (chosen by the owner)** gives real titles and much better sorting; costs one request per link.
- Fully offline: strongest promise, but unknown sites end up in Other with made-up titles.
- An AI service: best sorting, but needs an account, a key and sending data to a third party.

## Not included
Browser extension, bookmark import, page screenshots, checking for dead links.
