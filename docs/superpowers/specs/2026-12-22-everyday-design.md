# Prompt Vault 1.5: everyday

**Why.** Twelve small things the app's owner picked from a list of fifty, plus a sound for the opening animation.

## Decisions
- **Blanks:** `{{name: kind | hint}}`. Only `number`, `date`, `yes/no` and `text` count as a kind, so `{{tone: formal or fun}}` from older prompts keeps its meaning. A blank used twice is asked once.
- **Private comments:** `%% text %%`, with spaces on the inside. `//` and `<!-- -->` were rejected because prompts contain web addresses and code. `%%i` and `100%%` are left alone.
- **Undo:** a list of up to 50 steps in memory, until the app closes. Later edits to a text are kept when a move is undone.
- **Dock position:** upright with labels on the left or right, in a strip of its own. Search, blanks and messages are wide, so they open at the bottom of that side.
- **Suggested titles:** simple rules on the first line; nothing leaves the computer. Never filled in without a click.
- **Lists of links:** pasted anywhere when every line holds an address, or in Add Link. Pages are read three at a time.
- **Quick look:** Space toggles it, holding Space looks only while held.
- **Themes by time:** checked every 20 seconds and when the window comes back. Only the palette changes; light and dark follow Appearance.
- **Click sounds:** off by default, made on the spot like the opening sound.
- **Milestones:** shown once, never while typing. An existing library starts from what it already has.

## Limits
The library file only gains settings (`dock`, `schedule`, `clickSounds`, `milestones`). Files from 1.4 open unchanged, and 1.4 ignores the new settings.
