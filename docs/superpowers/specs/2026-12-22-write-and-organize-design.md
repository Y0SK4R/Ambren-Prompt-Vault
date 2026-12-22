# 1.8 "Write and organize"

**Why.** Prompts get long and the library grows. This version makes long prompts easier to read and
write, and keeps a big library tidy.

**What.** Marker, folding sections, checklists, a prompt in its own window, a home screen, an archive,
the user's own sorting rules, and stars for links.

## Decisions

- **The text stays plain text.** `==marked==`, `- [ ] item` and `# Heading` are ordinary characters, so
  exports and older versions keep working. Copying leaves the `==` out; checklists and headings stay.
- **The editor stays a text field.** `editor.js` draws colors behind it and the boxes and arrows above it.
  A folded section is one "⋯" with an invisible number behind it, and the item keeps the whole text.
  Every change goes through the browser's own editing, so `Ctrl+Z` works. Deleting into a folded section
  opens it instead, so nothing disappears that you can't see.
- **One page owns the library.** Own windows show one prompt, send each change to the main page and never
  save anything. Changes are counted, so an older answer can't overwrite newer typing.
- **Archive** hides an item everywhere except in its own list and at the end of search results.
- **Rules** go from top to bottom, before the automatic sorting. They only move what has no category yet
  (or links whose type wasn't chosen by hand), and each move can be undone.
- **Home** opens first. A switch in Settings brings back the list.

**Not included.** Formatted text (bold, tables), several prompts in one window, rules with more than one condition.
