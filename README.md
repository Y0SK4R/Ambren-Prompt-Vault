<p align="center">
  <img src="assets/icon.png" width="112" height="112" alt="Ambren icon">
</p>

<h1 align="center">Ambren</h1>

<p align="center"><b>Your best prompts, always ready.</b><br>Save a prompt once. Find it in a second, fill in the blanks, and it's in your chatbot.</p>

<p align="center">
  <a href="https://github.com/Y0SK4R/prompt-vault/releases/download/v2.7.0/Ambren-Setup-2.7.0.exe"><img src="docs/download-windows.svg" width="280" alt="Download for Windows"></a>
  <a href="https://github.com/Y0SK4R/prompt-vault/releases/download/v2.7.0/Ambren-2.7.0.apk"><img src="docs/download-android.svg" width="280" alt="Download for Android"></a>
</p>

<p align="center">Free and open source · No account · English and Spanish</p>

<p align="center">
  <a href="#what-you-can-do">What you can do</a> ·
  <a href="#on-your-phone">On your phone</a> ·
  <a href="#install">Install</a> ·
  <a href="#your-data">Your data</a> ·
  <a href="#how-its-made">How it's made</a> ·
  <a href="#license">License</a>
</p>

[![The start of the trailer: a prompt gets lost, a dial unlocks, and Ambren saves it](docs/trailer-preview.webp)](https://cdn.jsdelivr.net/gh/Y0SK4R/prompt-vault@7cac5c711a442d71ed290990c5467a2363fea67d/docs/trailer.mp4)

<p align="center"><a href="https://cdn.jsdelivr.net/gh/Y0SK4R/prompt-vault@7cac5c711a442d71ed290990c5467a2363fea67d/docs/trailer.mp4">Watch the trailer with sound</a> (47 seconds)</p>

## What you can do

![The home screen of Ambren](docs/screenshot-light.png)

### Find it from anywhere

Press `Ctrl+Shift+Space` in any program, type a few letters and press Enter. The prompt appears right where you were typing.

### Save it in one press

Found a good prompt? Copy it with `Ctrl+C` and press `C` once more. It's saved, with a title and a category.

### Write it once, use it for everything

Put `{{topic}}` in a prompt and Ambren asks for it when you copy. A blank can also be a list of choices, a slider or a large box.

### Or just say it

Speak, and your words appear while you talk. It happens on your own computer.

### Make it stronger

Ambren shows what a strong prompt has, and points out filler and vague words.

![A prompt in dark mode](docs/screenshot-dark.png)

<details>
<summary><b>Everything else it does</b></summary>

- **Keeps order** with categories, tags and favorites.
- **Saves links** to websites, tools and repositories, and sorts them by itself.
- **Helps with long prompts:** pages, highlights, checklists, tables, and sections that fold away.
- **Shows your days.** A calendar marks every day you copied, wrote or saved something, with a goal for the week.
- **Reads your text files.** Drop `.txt` or `.md` files on it and it finds the prompts in them and sorts them.
- **Gives a prompt to a friend.** They scan a code on your screen, without any account.
- **Keeps everything safe.** It makes one small backup a day, and every prompt can go back to how it was before.
- **Looks the way you like:** light and dark mode, five color themes or your own, and colors that move slowly.
- **Updates itself** on Windows.

And there's more to find, like a dock that leaves as a star, keyboard sounds and a little snow in December.

</details>

## On your phone

![Ambren on Android: filling in a blank, the home screen, and the list of prompts in dark mode](docs/phones.png)

The same prompts and links on your phone and your computer, over your own Wi-Fi. Scan a QR code once to connect them, and send things from one to the other. It works on its own too.

It also reads text from a photo, and has a widget, a bubble with your favorites over other apps, and a fingerprint lock.

## Install

| | Download | Then |
| --- | --- | --- |
| **Windows** | [Ambren Setup](https://github.com/Y0SK4R/prompt-vault/releases/download/v2.7.0/Ambren-Setup-2.7.0.exe) | Open the file. |
| **Windows, without installing** | [Ambren Portable](https://github.com/Y0SK4R/prompt-vault/releases/download/v2.7.0/Ambren-2.7.0-Portable.exe) | It just runs. |
| **Android** | [Ambren .apk](https://github.com/Y0SK4R/prompt-vault/releases/download/v2.7.0/Ambren-2.7.0.apk) | Open it on your phone, and allow your browser to install apps when Android asks. |

You need 64-bit Windows 10 or 11, or Android 14 or newer. All files and what's new are on the [release page](https://github.com/Y0SK4R/prompt-vault/releases/latest).

**Does Windows say it "protected your PC"?** That's because the app isn't signed. Click **More info**, then **Run anyway**.

## Your data

Everything stays on your own devices. On your computer it's in `%APPDATA%\Prompt Vault\library.json`. (The app used to be called Prompt Vault.) There's no account and no tracking. The app only goes online to read the title and icon of a link you save and to look for new versions here on GitHub (you can turn both off in Settings), and to download the speech model if you want voice typing.

## How it's made

I created Ambren to save, organize and copy my own AI prompts, with a design based on Apple's style.

<details>
<summary><b>The parts, and how to build it</b></summary>

It's made with [Tauri](https://tauri.app): Rust and a little Kotlin for the inside, plain HTML, CSS and JavaScript for the rest. Voice typing uses [whisper.cpp](https://github.com/ggml-org/whisper.cpp), the phone reads QR codes with [jsQR](https://github.com/cozmo/jsQR), and text in pictures with the models of [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) and [rten](https://github.com/robertknight/rten).

To build it, I use [Node.js](https://nodejs.org), [Rust](https://rustup.rs), the [Microsoft C++ Build Tools](https://tauri.app/start/prerequisites/), [CMake](https://cmake.org) and [LLVM](https://llvm.org).

```powershell
npm install
npm start      # run it
npm test       # test it
npm run dist   # build the installer
```

The Android app also needs the [Android tools](https://tauri.app/start/prerequisites/#android). `npm run dist:android` builds it.

</details>

## License

Copyright (c) 2026 Y0SK4R (Ambren)

Ambren is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, version 3 only. It comes without any warranty. The full text is in [LICENSE](LICENSE) (`GPL-3.0-only`).

- **Earlier versions:** everything that was published under the MIT License, up to and including version 2.3.0, stays available [under that license](LICENSES/MIT-up-to-2.3.0.txt) too.
- **Work of others** keeps its own license. [THIRD-PARTY.md](THIRD-PARTY.md) lists it.
- **The name and logo:** [TRADEMARKS.md](TRADEMARKS.md) explains how to use them without suggesting that something is official when it isn't.

This is a personal project and isn't affiliated with Apple.
