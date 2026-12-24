<p align="center">
  <img src="assets/icon.png" width="112" height="112" alt="Ambren icon">
</p>

<h1 align="center">Ambren</h1>

I created this app to save, organize and copy my AI prompts. It's an app for Windows 11 and Android with a design based on Apple's style: a glass dock, soft animations, and light and dark mode. The app is in English and Spanish.

[![The start of the trailer: a prompt gets lost, a dial unlocks, and Ambren saves it](docs/trailer-preview.webp)](https://cdn.jsdelivr.net/gh/Y0SK4R/prompt-vault@7cac5c711a442d71ed290990c5467a2363fea67d/docs/trailer.mp4)

<p align="center"><a href="https://cdn.jsdelivr.net/gh/Y0SK4R/prompt-vault@7cac5c711a442d71ed290990c5467a2363fea67d/docs/trailer.mp4">Watch the trailer with sound</a> (47 seconds)</p>

![The home screen of Ambren](docs/screenshot-light.png)

## What it does

- **Saves prompts** and sorts them with categories, tags and favorites. One click copies them.
- **Fills in blanks.** Write `{{topic}}` in a prompt and the app asks for it when you copy. A blank can also be a list of choices, a slider or a large box.
- **Saves links** to websites, tools and repositories, and sorts them by itself.
- **Types what you say**, on your own computer, and shows the words while you speak.
- **Checks a prompt.** It shows what a strong prompt has, and points out filler and vague words.
- **Helps with long prompts:** pages, highlights, checklists, tables, and sections that fold away.
- **Shows your days.** A calendar on the home screen marks every day you copied, wrote or saved something, with a goal for the week.
- **Works from anywhere.** `Ctrl+Shift+Space` opens a small bar on top of what you're doing: type a few letters, press Enter, and the prompt is copied.
- **Reads your text files.** Drop `.txt` or `.md` files on it and it finds the prompts in them and sorts them.
- **Gives a prompt to a friend.** They scan a code on your screen, without any account.
- **Keeps everything safe.** It makes one small backup a day, and every prompt can go back to how it was before.
- **Comes along on your phone.** The Android app has the same prompts and links, over your own Wi-Fi. You connect it once with a QR code, choose what goes where, and send things from one to the other. It works on its own too. It reads text from a photo, has a widget, a bubble with your favorites over other apps, and a fingerprint lock.
- **Updates itself.**

There's more in the app itself, like themes, colors that move slowly, a dock that leaves as a star, keyboard sounds and a little snow in December.

![A prompt in dark mode](docs/screenshot-dark.png)

## Download

Get it from the [latest release](https://github.com/Y0SK4R/prompt-vault/releases/latest). The **Setup** file installs it, the **Portable** one just runs. It works on 64-bit Windows 10 and 11.

The **.apk** is for phones with Android 14 or newer. Open it on the phone, and allow your browser to install apps when Android asks.

Windows may say it "protected your PC", because the app isn't signed. Click **More info**, then **Run anyway**.

## Your data

Everything stays on your own devices. On your computer it's in `%APPDATA%\Prompt Vault\library.json`. (The app used to be called Prompt Vault.) There's no account and no tracking. The app only goes online to read the title and icon of a link you save and to look for new versions here on GitHub (you can turn both off in Settings), and to download the speech model if you want voice typing.

## How it's made

It's made with [Tauri](https://tauri.app): Rust and a little Kotlin for the inside, plain HTML, CSS and JavaScript for the rest. Voice typing uses [whisper.cpp](https://github.com/ggml-org/whisper.cpp), the phone reads QR codes with [jsQR](https://github.com/cozmo/jsQR), and text in pictures with the models of [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) and [rten](https://github.com/robertknight/rten).

To build it, I use [Node.js](https://nodejs.org), [Rust](https://rustup.rs), the [Microsoft C++ Build Tools](https://tauri.app/start/prerequisites/), [CMake](https://cmake.org) and [LLVM](https://llvm.org).

```powershell
npm install
npm start      # run it
npm test       # test it
npm run dist   # build the installer
```

The Android app also needs the [Android tools](https://tauri.app/start/prerequisites/#android). `npm run dist:android` builds it.

## License

Copyright (c) 2026 Y0SK4R (Ambren)

Ambren is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, version 3 only. It comes without any warranty. The full text is in [LICENSE](LICENSE) (`GPL-3.0-only`).

- **Earlier versions:** everything that was published under the MIT License, up to and including version 2.3.0, stays available [under that license](LICENSES/MIT-up-to-2.3.0.txt) too.
- **Work of others** keeps its own license. [THIRD-PARTY.md](THIRD-PARTY.md) lists it.
- **The name and logo:** [TRADEMARKS.md](TRADEMARKS.md) explains how to use them without suggesting that something is official when it isn't.

This is a personal project and isn't affiliated with Apple.
