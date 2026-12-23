# Version 2.4: better writing

**Status:** waiting for approval. Nothing is built yet, except the Licenses page. The 16 features were picked by the user earlier (see "Later" in the [2.2 plan](2026-12-23-version-2-2-design.md)). How they work is a proposal.

## Why

Writing a good prompt should be easier, and one prompt should be able to do more. The writing page has to stay as calm as it is now.

## Telling people that Ambren is open source

- **What's new in 2.4** gets a card, "Ambren is open source": free to use, share and change under the GNU GPL, version 3, and without a warranty. A button, **Read the License**, opens the Licenses page. It's the last card, after the features.
- **First steps** get one line on the first page, with the same link: "Ambren is free, open source software. License". On a phone it's on the page that asks to connect.
- **Nobody has to accept anything.** Section 9 of the GPL says that people don't need to accept it to get or run a copy. An "I accept" button would suggest a condition that isn't there. So this informs, and the ordinary Next and Done buttons go on.
- Skipping What's new counts as seen, as always. The Licenses page stays in Settings.

## The features

**Blanks and copying**
1. **A list of choices in a blank:** `{{tone = formal, friendly, funny}}` shows the choices as buttons, and something else can still be typed. Insert, then Choices, makes one without knowing the signs. Existing blanks keep working as they do.
2. **Copy as** plain text, formatted text (headings and lists stay when pasting into Word or an email) or Markdown. In the Copy button's right-click menu, or by holding it on a phone. The usual Copy doesn't change.

**One prompt, more in it**

3. **Pages in one prompt:** tabs above the text, such as "Short", "Long" and "Follow-up". Copy takes the page you see; Copy All Pages is in the menu. In the text a page is an ordinary line, `=== Name ===`, so exports and older backups keep everything.
4. **Named versions:** "Save This Version" gives the prompt as it is now a name. They're in Earlier Versions, on top, and aren't cleaned up with the old ones.
5. **Best chatbot:** choose which one a prompt works best with. Shown as a small label, and in the list when wanted. Names only, no logos of others.

**While writing**

6. **Font and size** for writing: four fonts that are already on the device or in the app, and a slider. For all prompts at once.
7. **Dragging paragraphs** by a handle in the margin. Alt with the arrow keys does the same. On a phone, hold the handle.
8. **A color per role:** instructions, context and examples each get a soft color in the margin. A part starts at a heading or a line such as `Context:` or `# Example`, and Insert can add one.
9. **Tables:** choose a size and get a Markdown table. Tab goes to the next cell, and the columns line up by themselves.
10. **Quick symbols:** a small choice of arrows, bullets, dashes and check marks under Insert, with the ones used last in front.
11. **Highlighter colors:** four of them. In the text they stay signs around the words, and they're left out when copying, like now.

**Checking a prompt:** one panel, **Check**, that is closed until you ask for it.

12. **Length goal:** set a number of words or tokens for a prompt. The count under the title turns orange when it's over.
13. **Checklist for a strong prompt:** role, task, context, format, example. It marks what it finds and offers a line for what is missing. It never blocks anything.
14. **Filler words** ("very", "just", "basically") and
15. **repeated words** are underlined while the panel is open, with a button to take them out.
16. **Tag suggestions** under the tags, from words in the prompt and tags already in use. One tap adds one.

All of this happens on the device, with ordinary rules. No AI and no internet. Filler words are for English at first.

## Ways to build the checks

- **In one panel (chosen):** calm, and everything about quality is in one place. One more click to see it.
- **Always visible under the text:** nothing to open, but busy all day long, also for a short prompt.
- **A separate page:** the most room, but away from the text you're improving.

## Between computer and phone

Everything works on both, except Alt with the arrow keys. A 2.3 device doesn't know the new parts and would lose them when it sends a prompt back. So a 2.4 device exchanges nothing with an older one, and says "Update Ambren on your phone" (or computer) with the way to do it. Nothing is lost while they wait.

## Limits

- The writing page gets at most one new button, Check. The rest is in Insert, the right-click menu and Settings. Icons keep clear room inside their bubbles, and only clickable things make a click.
- Settings get a category Writing, for the font, the size, the role colors and filler words.
- Libraries and backups from every earlier version open without losing anything.
- Long prompts of 50,000 characters stay as quick to type in as now.

## Order of work

1. Whatever comes up while trying 2.3 on the phone.
2. The open source card and line, and the version check between devices.
3. Checking a prompt (12 to 16), choices and copying (1, 2).
4. **First test files for the user**, Windows and Android.
5. Font, dragging, roles, tables, symbols, highlighters (6 to 11).
6. Pages, named versions, best chatbot (3 to 5).
7. **Second test files.** The Licenses page is checked in the real apps too.
8. After an OK: one run on main, which scans, tests and publishes.

## Must be tested

- Existing blanks with "=", ":" or "|" in them mean the same as before, unless they're really a list.
- Undo after dragging, after tables, and after taking out filler words, also with folded sections.
- Pages together with blanks, folded sections, highlights, versions, widget, sending to a phone and exporting.
- A 2.4 computer with a 2.3 phone and the other way around: nothing is exchanged, and nothing is lost after the update.
- Updating from 2.3, and from older versions: the card about open source is shown once, and again under What's new in Settings.

## Later

2.5 (finding and links) and 2.6 (extras) stay as they were planned.
