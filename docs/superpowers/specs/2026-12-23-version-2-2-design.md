# Version 2.2: safe and yours

Planned, not built. Building starts after 2.1 has been tried out.

## Why

Prompts should be safe without thinking about it, the app should feel like your own, and the things that annoy in daily use should go.

## Order of building

1. **Fixes**
   - Icons no longer move when clicked (done).
   - Click sounds only on things you can click: buttons, dock, rows, cards, menu items, switches, sliders, tags. Silent on empty space, plain text, scrollbars, disabled buttons and when placing the cursor. Key sounds stay as they are.
   - Voice typing: measure whether live words delay the final text, and fix it. A choice between a faster and a more accurate speech model.
   - Whatever comes up while trying 2.1.
2. **Settings over the whole window**, one category at a time, with the categories on the left: You, Appearance, Dock, Home & Calendar, General, Sorting & Links, Sounds, Voice Typing, Library, Updates & Help.
   - Search looks through all of them and goes to the right one.
   - Opens on the category used last. Back and Esc return to where you were.
   - Changes apply at once. Appearance and Dock have a small live preview.
3. **Safe**
   - Daily backups to a folder you choose: one compressed file with prompts, links, calendar, settings, versions, pictures and own sounds. Not the speech model, which can be downloaded again. Keeps the last 7 days and one per month. Restoring takes one click and backs up what's there first.
   - Each prompt can go back to any date since 2.2 was installed. Only what changed is saved.
   - Copies are recorded with their date, for "most used this month" in 2.5.
4. **Yours**
   - Profile picture next to the greeting.
   - Own picture as the background, softened so that text stays readable.
   - Drag dock buttons to reorder, add or remove them. Settings can always be reached.
   - Pin prompts to the top, and drag them into your own order.
   - Compact view.
   - End-of-year recap.

## Limits

- Pictures are made small before they're saved. The library stays small and the app stays fast.
- Libraries from every earlier version open without losing anything.
- No new page that only gets longer: a new setting goes into a category.

## Later

- **2.3:** [Ambren for Android](2026-12-23-ambren-for-android-design.md).
- **2.4, writing:** choice blanks, font and size, length goal, strong prompt checklist, named versions, best chatbot, copy as plain, formatted or Markdown, dragging paragraphs, pages in one prompt, a color per role, tables, quick symbols, filler words, repeated words, highlighter colors, tag suggestions.
- **2.5, finding and links:** search that forgives typos, filters, recent searches, never used, website pictures, most used this month, sharing a category, shelf view, "what did I use this for?", "tried it" marks.
- **2.6, extras:** app icons, background sounds, quick notes, "did it work?", linked prompts, similar prompts, projects, "to test" and "finished".
