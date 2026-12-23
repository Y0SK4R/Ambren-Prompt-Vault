# Version 2.4: better writing and a good start

**Status:** waiting for approval. Nothing is built yet, except the Licenses page. The user picked features 1 to 16 earlier (see "Later" in the [2.2 plan](2026-12-23-version-2-2-design.md)), and 17 to 25 from a list after 2.3. The first steps, the picture and the combining are the user's own ideas. How it all works is a proposal.

## Why

Writing a good prompt should be easier, and one prompt should be able to do more. The writing page has to stay as calm as it is now. And whoever starts, on a computer or only on a phone, should feel at home in two minutes.

## A good start, on the computer and the phone

**License and terms.** The first steps get a page of their own, **Good to know**, right after the welcome. In plain words, with everything on one screen:
- Ambren is free and open source, under the GNU GPL, version 3. You may use, share and change it. A button, **Read the License**, opens the Licenses page.
- It comes without a warranty, so keep the daily backup on.
- What you save stays on your own devices. It says when Ambren goes online, and that you can turn that off.
- What you paste into a chatbot falls under that chatbot's own terms.

The button says Continue. Nobody has to tick or accept anything: section 9 of the GPL says that people don't need to accept it to get or run a copy, and a forced "I accept" would suggest a condition that isn't there. The page adds no rules to the license. People who already have Ambren see the same as the last card of What's new in 2.4. It can be read again in Settings, Updates & Help.

**First steps on the phone.** They begin with one question:
- **Connect to My Computer:** scan the code, choose what to combine (below), then three short pages about swiping, holding and sharing to Ambren.
- **Only on This Phone:** Good to know, your name and picture, what you'll use it for (with the ready-made categories), light or dark, fingerprint lock and backup, a prompt to try, done. About two minutes, and every page can be skipped.

Someone who starts alone can connect later in Settings. The first steps can be opened again there. A phone that already has Ambren isn't sent through them.

**Combining a phone and a computer.** When a phone connects and both already have prompts or links, the phone shows how many each side has, with two switches that are both on:
- **Bring the computer's to this phone**
- **Bring this phone's to the computer**

With both on, the two become one library, and what's the same on both is there once. With one off, those items stay only where they are, with a small mark "Only on this phone" or "Only on this computer", and can be shared later one by one, by category or all at once. New things are shared from then on. Nothing is deleted either way, and both sides make a backup first, as they do now.

**Categories that stay off the phone** use the same mark: a switch per category, on the computer. Turning it on takes them off the connected phones, after a question that says so.

## Your picture

After choosing a picture, for the first time or a new one, a page shows it with a round frame. Drag it to move it, and zoom with the wheel, a slider or two fingers. Only Save changes the picture. **Adjust** opens it again later without looking up the file: a small copy of the whole picture is kept on that device for this. It works the same on the phone.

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

**Picked after 2.3**

17. **Ready-made roles** to insert, like "Act as an editor", and
18. **answer formats**, like "Answer in 5 bullets" or "as a table". Both in Insert, and your own can be added.
19. **Vague words**, like "good" or "something", are pointed out in the Check panel, with a question that helps to be more exact.
20. **Do and don't block:** two lists with a green and a red mark, copied as ordinary text.
21. **A big box for long blanks:** `{{code: long}}`.
22. **Several choices in one blank:** `{{topics = a, b, c: several}}`, joined with commas and "and".
23. **A slider blank:** `{{detail: 1-10}}`.
24. **The latest backup is opened as a test** once a week, without changing anything. A message only when something is wrong.
25. **How long deleted things are kept:** 7, 30 or 90 days, or until you delete them.

All of this happens on the device, with ordinary rules. No AI and no internet. Filler and vague words are for English at first.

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
2. Cropping the picture, the first steps on both, the terms, combining, and the version check between devices.
3. Checking a prompt (12 to 16, 19), blanks and copying (1, 2, 21 to 23), roles and formats (17, 18).
4. **First test files for the user**, Windows and Android.
5. Font, dragging, roles, tables, symbols, highlighters, do and don't (6 to 11, 20).
6. Pages, named versions, best chatbot (3 to 5), and safety (24, 25).
7. **Second test files.** The Licenses page is checked in the real apps too.
8. After an OK: one run on main, which scans, tests and publishes.

## Must be tested

- Existing blanks with "=", ":" or "|" in them mean the same as before, unless they're really a list.
- Undo after dragging, after tables, and after taking out filler words, also with folded sections.
- Pages together with blanks, folded sections, highlights, versions, widget, sending to a phone and exporting.
- A 2.4 computer with a 2.3 phone and the other way around: nothing is exchanged, and nothing is lost after the update.
- Updating from 2.3, and from older versions: the card about open source is shown once, and again under What's new in Settings.

- Combining in all four positions of the two switches, with the same prompts on both, with empty sides, with a connection that breaks halfway, and with three phones. Items that stay on one side never leave it: not in an exchange, "continue where you left off" or the widget of another device.
- Taking a category off the phones, putting it back, and moving a prompt in and out of it.
- Very wide, very small, turned and broken pictures.

## Later

- **2.5, devices and every day** (picked after 2.3): voice typing on the phone, the phone as microphone, a second computer over the same Wi-Fi, a password on backups, a widget with the prompt of the day, prompts for certain days, "around this time", "usually next", a focus for the week, this week next to last week, a shelf with milestones, nicknames for links, a morning set, video links at the exact minute, a dock like liquid.
- **2.6:** finding and links, planned earlier as 2.5.
- **2.7:** extras, planned earlier as 2.6.
