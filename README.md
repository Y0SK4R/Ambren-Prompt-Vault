<p align="center">
  <img src="assets/icon.png" width="128" height="128" alt="Prompt Vault icon">
</p>

<h1 align="center">Prompt Vault</h1>

<p align="center">
  A clean, Apple-style desktop app for Windows that keeps all your AI chatbot prompts in one place.<br>
  Save them, sort them into categories and tags, and copy any prompt in one click.
</p>

<p align="center">
  <a href="https://github.com/Y0SK4R/prompt-vault/releases/latest"><b>Download for Windows</b></a>
</p>

![Prompt Vault in light mode](docs/screenshot-light.png)

## Features

- **One home for every prompt.** Skill prompts, custom instructions, system prompts, templates: anything you paste into ChatGPT, Claude, Gemini or any other chatbot.
- **A smart dock.** One piece of glass that changes shape for what you're doing: getting around, searching, filling in blanks, filing and undoing. It tucks itself away while you type. Prefer it on the left or right? Right-click it.
- **Categories and tags.** Color-coded categories above the list, plus as many `#tags` as you like. Drag a prompt down to the dock to file, favorite or delete it, and take back as many steps as you like with `Ctrl+Z`.
- **Five themes, or your own.** Classic, Ocean, Forest, Sunset and Lavender, or pick the colors yourself. Text stays readable whatever you choose. They can change by themselves, too, like Ocean by day and Lavender at night.
- **Fill-in-the-blank prompts.** Write `{{topic}}` or `{{tone}}` anywhere in a prompt. When you copy it, the dock asks for each blank, and your words appear in the prompt as you type. Blanks can be numbers, dates or yes/no questions, and can have a hint.
- **Private comments.** Write `%% like this %%` in a prompt to leave a note for yourself. It's never copied.
- **Quick look.** Press `Space` to see the selected prompt large, like on a Mac. **Surprise Me** in the ⋯ menu opens a random one.
- **Titles that write themselves.** A prompt without a title gets a suggestion based on its text, made on your computer.
- **Copy in one click.** Click **Copy** or press `Ctrl+Enter`. Prompts you use show up in **Recently Used**, with a use counter.
- **Export as Markdown.** Click the document button at the top right (or press `Ctrl+E`) to save a prompt as a `.md` file, ready to attach to a chat or add to a project or skill. The title becomes a `# heading`, blanks are filled in first, and files that start with front matter (like a `SKILL.md`) are saved exactly as written.
- **Opens from anywhere.** Press `Ctrl+Shift+Space` in any app to bring Prompt Vault up with the search box ready. Type, press `Enter`, and the prompt is on your clipboard.
- **Fast search.** Every word has to match. Title matches rank first. Type `#tag` to search tags only.
- **Links that sort themselves.** Keep useful websites, tools and repositories next to your prompts. Copy an address and press `Ctrl+V` in Prompt Vault (or press `Ctrl+L`), and it's filed as UI & Components, Animation, Repositories, AI Tools and so on. Paste a whole list to save every link in it at once. Open it in your browser or copy it in one click.
- **Favorites, Recently Used and Recently Deleted.** Deleted prompts stay in Recently Deleted for 30 days, so nothing is lost by accident.
- **Looks at home on a Mac or a PC.** Traffic-light window buttons, a frosted-glass dock, motion you can interrupt at any moment, and automatic light and dark mode. It follows Windows' settings for less motion, less transparency and more contrast.
- **A proper entrance.** A short opening animation unlocks the vault and drops everything into place, with a sound for every movement. Any click or key skips it, and you can turn off the sound or the whole animation in Settings. Soft click sounds are there as well, if you turn them on.
- **Small.** It uses the browser that's already part of Windows instead of bringing its own.
- **Your data stays on your computer.** No account and no tracking. The app only goes online to [read the details of a link you save](#links), and you can turn that off. Everything saves automatically, with a backup copy. Export and import your library as a `.json` file at any time.

![Prompt Vault in dark mode](docs/screenshot-dark.png)

## Download and install

1. Go to the [latest release](https://github.com/Y0SK4R/prompt-vault/releases/latest).
2. Download **`Prompt-Vault-Setup-x.y.z.exe`** (the installer) or **`Prompt-Vault-x.y.z-Portable.exe`** (runs without installing).
3. Run it.

> **"Windows protected your PC"?** The app isn't code-signed yet (signing certificates are expensive), so Windows SmartScreen shows a warning the first time. Click **More info** and then **Run anyway**. The source code is all here if you'd like to check it first.

Requires Windows 10 or 11 (64-bit) with Microsoft Edge WebView2, which is part of Windows 11 and most Windows 10 PCs. The installer adds it if it's missing; the portable version doesn't.

## Keyboard shortcuts

| Shortcut | What it does |
| --- | --- |
| `Ctrl+Shift+Space` | Open Prompt Vault from anywhere (you can change it in Settings) |
| `Ctrl+N` | New prompt |
| `Ctrl+L` | Add a link (or just paste a web address when you're not typing in a text field) |
| `Ctrl+O` | Open the selected link in your browser |
| `Ctrl+F` or `Ctrl+K` | Search |
| `Ctrl+1` to `Ctrl+4` | Prompts, Links, Favorites, Recently Used |
| `Ctrl+Z` | Undo the last move, delete, favorite or pasted list, then the one before it, and so on (⋯ → **Undo History** shows them all) |
| `Space` | Quick look at the selected item. Hold it to look only while you hold |
| `↑` `↓` | Move through the list (works while searching too) |
| `Enter` | Copy the selected prompt (from the search box or the list) |
| `Ctrl+Enter` or `Ctrl+Shift+C` | Copy the selected prompt from anywhere |
| `Ctrl+E` | Export the selected prompt as a Markdown (`.md`) file |
| `Ctrl+D` | Duplicate |
| `Delete` | Move to Recently Deleted |
| `Ctrl+,` | Settings |
| `Esc` | Clear or close search, cancel filling in or dragging, close a sheet or menu |

Right-click prompts and categories for more options. Tags, Recently Deleted and Settings are in the **⋯** menu above the list.

## Fill-in-the-blank prompts

Wrap any word or phrase in double curly braces:

```text
You are a senior {{language}} engineer. Review the code below for bugs and security problems.

{{code}}
```

When you copy this prompt, the dock asks for `language` and then `code`, and copies the finished text. Press `Enter` for the next blank, `Shift+Enter` for a new line and `Ctrl+Enter` to copy right away. Blanks you leave empty stay as they are. To copy the raw text with the braces, right-click the prompt and choose **Copy Without Filling Blanks**.

A blank can say what belongs in it. You don't have to remember this: **⋯ → Insert** above the prompt adds any of these for you.

| Write | You get |
| --- | --- |
| `{{count: number}}` | A number with − and + buttons |
| `{{deadline: date}}` | A date picker with Today and Tomorrow |
| `{{include examples: yes/no}}` | Two buttons (or press `Y` or `N`) |
| `{{code \| paste your code here}}` | A hint above the box |
| `{{pages: number \| at most 10}}` | Both |

Use the same blank twice and you're asked once; the second one can just be `{{count}}`.

### Private comments

Anything between `%%` signs, with a space on the inside, is only for you. It's left out when you copy or export:

```text
%% works best with long documents %%
Summarize the text below in {{count: number}} points.
```

## Links

When you save a link, Prompt Vault visits that page once to read its title, description and icon. **Refresh Details** in the link's menu visits it again. That is the only time the app connects to the internet: it sends no cookies, runs nothing on the page, never visits addresses on your own computer or network, and sends nothing about your library. The website sees an ordinary visit from your IP address.

To stay fully offline, turn off **Settings → Read page details**. Links are then sorted by their address alone.

Sorting uses built-in rules, not AI, so it sometimes guesses wrong. Pick another type at the top of the link and it stays that way; new links from the same site will follow your choice.

## Where your prompts and links are saved

Your library is a single file at `%APPDATA%\Prompt Vault\library.json`, with a backup of the previous version next to it. **Settings → Data folder → Show** opens that folder. Use **Settings → Export** to back up your prompts or move them to another computer.

## Building from source

You need [Node.js](https://nodejs.org) 20 or newer, [Rust](https://rustup.rs), and the Microsoft C++ Build Tools (see [Tauri's guide](https://tauri.app/start/prerequisites/)).

```powershell
git clone https://github.com/Y0SK4R/prompt-vault.git
cd prompt-vault
npm install
npm start          # run the app
npm test           # test the shared logic
npm run test:native  # test the native part
npm run dist       # build the installer into src-tauri/target/release/bundle/nsis/
```

GitHub also builds and tests every push on Windows (`.github/workflows/windows-build.yml`), including a run of the real app and an upgrade from 1.2.0.

### How it's built

- [Tauri](https://tauri.app) with a small native part in Rust (`src-tauri/`): files, tray, global shortcut and reading link details
- Plain HTML, CSS and JavaScript for everything you see (`src/`), with no UI framework, build step or remote content. The page can only use the commands listed in `src/renderer/api.js`
- All networking is in `src-tauri/src/fetch.rs`
- [Inter](https://rsms.me/inter/) typeface (SIL Open Font License), bundled so it works offline

## License

[MIT](LICENSE)

Prompt Vault is an independent project and is not affiliated with Apple Inc. "Apple-style" describes its design inspiration only.
