# Prompt Vault 1.4: smart dock and themes

**Why.** Make the app feel more functional, responsive and premium. Approved from a clickable mockup; themes were asked for with the approval.

## Approaches
1. Dock replaces the sidebar. 2. Slim sidebar plus a dock for actions. 3. **One dock that changes shape for the task (chosen):** it does both jobs in one place and leaves more room for prompts.

## What it does
- Two panes. The sidebar is gone: Prompts, Links, Favorites and Recent are in the dock; categories and link types are chips above the list; tags, Recently Deleted, category editing and Settings are in the list's ⋯ menu.
- The dock has five shapes: places, search, fill in blanks (one at a time, live in the text), drop targets while a row is dragged, and messages with Undo. It hides while you type and returns when the mouse moves.
- Moving, favoriting, deleting and restoring can be undone (also Ctrl+Z while the message shows).
- Search looks through everything (inside Recently Deleted: only there).
- Motion is spring based, starts from what's on screen and can be interrupted. Reduced motion, reduced transparency and high contrast are respected.
- Settings → Theme: Classic, Ocean, Forest, Sunset, Lavender, or Custom (accent, background color, strength). Appearance (system/light/dark) stays separate. Text colors are computed so every choice stays readable.

## Limits
- The library format only gains `settings.palette` and `settings.custom`; nothing else changes, and every existing feature and shortcut stays.
- The window's translucent effect is removed: only the sidebar used it.
- Moves to 1.5: quick bar, send to a chatbot, remembered blanks across restarts, text shortcuts.

## Files
`src/shared/theme.js` (colors, tested in Node), `src/renderer/motion.js` (springs), `src/renderer/dock.js` (shapes, sliding, dragging, messages), `app.js` (what the shapes do).
