# Work of others in Ambren

Ambren's own code is under the [GNU GPL, version 3 only](LICENSE). The parts below were made by other people. They keep their own licenses and copyright notices, and Ambren's license doesn't change them.

## In this repository

| What | Where | Made by | License |
|---|---|---|---|
| Inter, the font | `src/renderer/fonts/` | The Inter Project Authors | [SIL Open Font License 1.1](src/renderer/fonts/LICENSE.txt) |
| jsQR 1.4.0, reads QR codes (only a line of credit was added on top) | `src/renderer/jsqr.js` | Cosmo Wolfe | [Apache License 2.0](LICENSES/Apache-2.0.txt) |
| [PP-OCRv5_mobile_det](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx), finds lines of text (renamed, not changed) | `src-tauri/read/lines.onnx` | PaddlePaddle Authors (PaddleOCR) | [Apache License 2.0](LICENSES/Apache-2.0.txt) |
| [latin_PP-OCRv5_mobile_rec](https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx), reads them (renamed, not changed), and its list of letters | `src-tauri/read/letters.onnx`, `letters.txt` | PaddlePaddle Authors (PaddleOCR) | [Apache License 2.0](LICENSES/Apache-2.0.txt) |
| Gradle wrapper | `src-tauri/gen/android/gradlew`, `gradlew.bat`, `gradle/wrapper/` | The Gradle authors | [Apache License 2.0](LICENSES/Apache-2.0.txt) |
| Project files made by Tauri's tools for Android | parts of `src-tauri/gen/android/` | Tauri Programme within The Commons Conservancy | Apache License 2.0 or MIT |

## Built into the apps

The apps show all of these with their full license texts: Settings, Updates & Help, Licenses (on a phone: Settings, Updates). `npm run licenses` collects them in `src/renderer/licenses.js`.

The libraries aren't in the repository, but are fetched when the apps are built:

- **Rust libraries**, such as [Tauri](https://github.com/tauri-apps/tauri) (Apache-2.0 or MIT), [whisper-rs](https://codeberg.org/tazz4843/whisper-rs) (Unlicense) with [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (MIT), [rten](https://github.com/robertknight/rten) (MIT or Apache-2.0) and [snow](https://github.com/mcginty/snow) (Apache-2.0 or MIT). `src-tauri/Cargo.lock` has the exact list.

- **Android libraries** from AndroidX, Material Components and Jackson (Apache-2.0).
- **Microsoft's WebView2 loader**, in the Windows app (Microsoft's own BSD-style license).
- **NSIS**, which makes the Windows installer (mostly the zlib/libpng license).

The speech models for voice typing aren't part of Ambren. The app downloads them only when you ask for it, from [whisper.cpp's models](https://huggingface.co/ggerganov/whisper.cpp) (MIT).
