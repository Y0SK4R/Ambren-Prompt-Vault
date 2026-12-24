# Version 2.5: calmer and faster

**Status:** approved and built, except saving only what changed (2). That was measured first: saving holds the page for about 1 ms with 500 prompts, and 36 ms with 3,000 on a slow computer, so it stays out. The user picked everything here from two lists after 2.4. How it works is a proposal.

## Why

2.4 added a lot. 2.5 makes the app quicker and calmer again, without taking anything away, and adds three things to the phone. New versions should also be out much sooner.

## Releasing in 10 to 15 minutes

Measured for 2.4: the run on GitHub took 6.2 minutes. The rest of the 40 went to building both apps before that, which GitHub does again anyway, and to running checks in pieces, more than once.

| | Before | From now on |
| --- | --- | --- |
| Checks before the release | in pieces, several rounds | all 50 at once, once: 4.3 minutes, measured |
| Building both apps first | always, about 5 minutes | only when the inside of the app changed, not the screens |
| GitHub | 6 to 9 minutes | the same |
| **Together** | **about 40 minutes** | **about 10 to 15 minutes** |

- While building, only the checks of what changed are run. The full set runs once, at the end.
- The screen checks move into the project. Now they'd be lost with the session.
- GitHub's own steps stay as they are. They already run next to each other, and nothing is left out: a version still only comes out when every check passes.
- A version with new libraries takes GitHub longer, up to 13 minutes, because it has to build those once.
- This is about finishing and releasing. Making the features themselves comes before it.

## Faster and smaller

1. **The prompt list opens faster.** It's the slowest click: 0.2 to 0.25 seconds on a slowed down processor, also with only 100 prompts. The goal is under 0.12. The time goes to drawing, not to finding prompts.
2. **Saving only what changed.** Changes go into a small file next to the library, which is folded in when the app is quiet, closes or starts. The library file keeps its form, so backups and older versions can still read it. This one is built last and tested hardest. If it doesn't measure clearly better with a large library, it stays out.
3. **A smaller Android download.** From 25 MB to about 18, by compressing its largest part. The other side of it: Android unpacks that part, so the app takes about 16 MB more on the phone.

## Calmer to look at

4. **A shorter menu on a prompt.** Copy As, Insert, Move to Category, Pin and Delete stay. The rest goes under More. Shortcuts keep working.
5. **Insert as a panel with tabs:** Blanks, Ready-Made, Text and Symbols. It opens on the tab you used last. On the phone it comes up from the bottom, on the computer it's a small panel at the button.
6. **A calmer writing page.** The date, words and characters go behind one small button. A length goal that is passed still shows.
7. **The same spacing, corners and text sizes everywhere.** One small set of sizes for all screens. Icons keep clear room inside their bubbles.
8. **A softer dark mode.** Less contrast in large areas, clearer lines. Text stays easy to read, and the black theme stays black.

## Easier to use

9. **One tap copies**, on the phone. A switch in Settings, General, off at first. When it's on, a tap copies and holding opens the menu, with Open on top. Swiping stays the same. On the computer a click keeps opening the prompt, because it's shown next to the list.
10. **Undo everywhere.** Deleting, moving and archiving already show Undo for five seconds. What doesn't have it yet gets it, such as removing a named version, a page or a category.
11. **Small tips at the right moment**, each only once and never more than one a day. For example: pages, when a prompt gets long. One switch turns them off.

## New on the phone

12. **A floating bubble** over other apps, with your favorites. One tap copies. Drag it down to put it away. Off at first, because Android asks for permission to show over other apps, and shows a quiet notification while it's on. It shows nothing while the lock is on.
13. **Give a prompt to a friend.** The menu shows a code with the prompt in it. In Ambren, scanning saves it. Any phone camera can read the text too. It fits about 2,000 characters. For longer ones the app says so.
14. **How strong the vibration is:** Off, Light, Normal or Strong, in Settings, Sounds.

## Fixed

- On the phone, cropping your picture and Read the License opened behind the first steps. Both now open on top. (Built.)

## Order of work

1. The checks into the project, so that everything after it goes faster.
2. The look: 7 and 8 first, then 4, 5 and 6, which use them.
3. 1, 9, 10, 11 and 14.
4. The phone: 13, then 12.
5. 3, and 2 last.
6. All checks once, both apps once, release notes, and after an OK one run on main.

## Must be tested

- Everything that was in the menus can still be found, with its shortcut.
- Saving: pulling the plug at any moment loses nothing, a broken small file never harms the library, going back to 2.4 works after closing 2.5, and backups contain the latest changes.
- One tap copies: blanks still ask, links still open, and choosing several still works.
- Contrast in dark mode, in every theme.
- The bubble: turning the phone, the lock, no favorites, permission taken away, and after a restart.
- A code with accents, emoji, blanks and pages, and one that is too long.

What can't be tested here: the bubble, the vibration and the camera on a real phone.

**2.6:** the whole app in Spanish, chosen by flag at the first start. See the release notes.

## Later

- **Devices and every day:** what was planned as 2.5 in the [2.4 plan](2026-12-23-version-2-4-design.md).
- **2.7:** finding and links. **2.8:** extras.
