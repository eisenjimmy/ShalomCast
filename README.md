<p align="center">
  <img src="assets/readme/hero.svg" alt="ShalomCast — offline church announcement teleprompter and AI voice reader">
</p>

<h1 align="center">ShalomCast</h1>

<p align="center">
  <strong>Offline AI voice reader &amp; live word-highlighting teleprompter for church announcements.</strong><br>
  Paste your Sunday bulletin, choose a warm Korean or English voice, ring the sanctuary chime, and broadcast straight to your PA — zero cloud, zero subscriptions, zero Python.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3ecf8e.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Electron-33-2f3241.svg" alt="Electron 33">
  <img src="https://img.shields.io/badge/TTS-Supertonic%203%20ONNX-0f766e.svg" alt="Supertonic 3 ONNX">
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-2563eb.svg" alt="macOS and Windows">
  <img src="https://img.shields.io/badge/Offline-100%25%20Local-16a34a.svg" alt="100% Offline">
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-46dfa0.svg" alt="PRs Welcome"></a>
</p>

<p align="center">
  <strong>English</strong> · <a href="README.ko.md">한국어 (Korean)</a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#how-it-works">How It Works</a> ·
  <a href="#system-requirements">System Requirements</a> ·
  <a href="#downloads">Downloads</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#packaging-macos--windows">Packaging</a> ·
  <a href="docs/first-time-setup.md">Booth Setup Guide</a>
</p>

---

## Why This Exists

Many churches want clear, consistent announcements after worship without recording video, paying monthly cloud TTS fees, or worrying about sanctuary Wi-Fi dropping mid-service. **ShalomCast** packages a fast on-device multilingual AI voice model (**Supertonic 3 ONNX**, 44.1 kHz) right inside a clean macOS & Windows desktop app so sound-booth volunteers can simply paste, rehearse, and press **Play**.

## Features

<p align="center">
  <img src="assets/readme/features.svg" alt="Feature overview: Bundled Offline AI, Live Word Highlight, Chimes and PA Routing, Weekly Library and Pronunciation Dictionary">
</p>

- **100% offline AI voice (Supertonic 3 ONNX)** — 44.1 kHz studio-quality audio across **10 distinct built-in voices** (`F1`–`F5`, `M1`–`M5`, ordered by measured vocal range). Runs in-process via `onnxruntime-node` Worker thread at ~**5× faster than real-time** on CPU (`RTF ~0.20`).
- **Korean, English, and mixed-language smart detection** — Auto-detects Korean vs. English per sentence (with manual override), and cleans common bulletin symbols (`※`, `①`–`⑩`, `☎`, `~`, bullets).
- **Bilingual UI (`한 / EN`)** — One-click toggle in the titlebar switches every menu, button, tooltip, modal, and toast between Korean (default) and English.
- **Large script editor + live word-highlighting teleprompter** — Switch between **Split**, **Edit**, and **Prompter** views with adjustable font size. Active sentences and spoken words highlight in real time, synced to `AudioContext.currentTime` and each clip's active speech RMS envelope.
- **Start and stop anywhere** — Click any word to set the start marker, **double-click** to play immediately from that word, or **`Shift + Click`** to set a stop marker.
- **Broadcast-safe transport & single-row toolbars** — True mid-sentence **Pause / Resume**, **Stop**, Prev/Next sentence, **Speed slider** (`0.65x`–`1.45x`), configurable paragraph pause (`0.5s` default), and 3-segment lookahead pre-buffering. Speed, pause gaps, and quality automatically lock during playback so voices never warp mid-service. Menus stay on a single row with smooth left/right slide-scroll arrows (`‹` / `›`) on narrower windows.
- **Advanced Tone & FX (`고급 톤`)** — Collapsible studio DSP drawer with 4 presets (*Natural*, *Warm Host*, *Broadcast*, *Soft Chapel*), 3-band Web Audio EQ, Broadcast Leveler compressor, Voice Level, Sentence Gap, Quality steps, and a subtle post-compressor studio room decay tail (plus smooth PCM fade shaping) so phrase endings never cut off abruptly.
- **Sanctuary chimes & PA output routing** — Built-in Web Audio church bells (*Sanctuary Bell*, *Westminster*, *Soft Closing Bell*) plus custom WAV/MP3 chime upload, volume control, and direct output device selection via `setSinkId` (chimes bypass voice EQ/compression).
- **Weekly scripts library & pronunciation dictionary** — Auto-saving scripts with search, duplicate, delete, and `.txt`/`.md` import/export. Map acronyms like `QT=큐티`, `EM=이엠`, `VBS=브이비에스` without altering displayed text.
- **Optional fallback engines** — Falls back automatically to OS native speech (`say` / Windows SAPI) if the bundled model is missing, and exposes an OpenAI-compatible HTTP `/v1/audio/speech` API option.

## How It Works

<p align="center">
  <img src="assets/readme/how-it-works.svg" alt="Local in-process pipeline diagram">
</p>

## System Requirements

ShalomCast uses a lightweight CPU-only ONNX model (**Supertonic 3**), so no discrete GPU or internet connection is needed.

| Component | Minimum | Recommended (Church Sound Booth) |
|---|---|---|
| **OS** | macOS 12+ (Apple Silicon)<br>Windows 10 (64-bit) | macOS 13+ (Apple Silicon M1+)<br>Windows 10 / 11 (64-bit) |
| **CPU** | 4-core 64-bit CPU<br>(Intel i5 8th gen / Ryzen 5 3000) | Apple M1+ or<br>Intel i5 11th gen / Ryzen 5 5000+ |
| **GPU** | **Not required** (CPU inference) | **Not required** (no discrete GPU or CUDA) |
| **RAM** | 4 GB *(~0.8–1.3 GB app usage)* | **8 GB+** *(16 GB if running ProPresenter / PowerPoint / OBS alongside)* |
| **Storage** | 1.5 GB free *(includes ~387 MB bundled AI model)* | 2 GB+ SSD free |
| **Network** | **Not required** (100% offline) | **Not required** (no API keys or subscriptions) |
| **Audio** | Built-in speaker / 3.5 mm | USB audio interface or digital mixer (PA) |

> **Booth tips:**
> - On older PCs, set **Tone & FX → Quality** to **5 steps (Fast)**; on Apple Silicon or modern PCs, **8 (Balanced)** or **12 (Studio)** plays smoothly thanks to 3-segment lookahead pre-buffering.
> - No Python, drivers, or cloud login required — just open the app.
> - Current prebuilt macOS release binaries target Apple Silicon (`arm64`); Intel Mac users can run from source (`npm start`) or build `x64`.

## Downloads

Prebuilt offline installers (macOS `.dmg` / `.zip` and Windows `.exe` / `.zip`, with the **Supertonic 3 ONNX** voice model bundled inside) are published on the **[GitHub Releases](https://github.com/eisenjimmy/ShalomCast/releases)** page.

> Release binaries are intentionally excluded from the Git repository (`release/` and `models/` are gitignored).

## Quick Start

See the full church booth walkthrough in **[docs/first-time-setup.md](docs/first-time-setup.md)**.

```sh
git clone https://github.com/eisenjimmy/ShalomCast.git
cd ShalomCast
npm install
npm run download-model   # Downloads Supertone/supertonic-3 (~383 MB) into models/supertonic-3
npm start
```

### Verification Commands

```sh
npm run check            # Syntax-check all main, worker, service, renderer, and script files
npm run test:tts         # Synthesize Korean, mixed KO/EN, and English test clips via Supertonic 3
```

## Sound Booth Controls & Shortcuts

| Action | Control / Shortcut |
|---|---|
| Play / Pause / Resume | `Play` button, `Cmd/Ctrl + Enter`, or `Space` (outside text inputs) |
| Stop playback | `Stop` button or `Esc` |
| Save active script | Auto-saves continuously, or `Cmd/Ctrl + S` |
| Set start position | **Click** any word in Prompter (or **double-click** to play immediately) |
| Play immediately from word | **Double-click** any word in Prompter |
| Play custom range & auto-stop | **`Shift + Click`** the ending word in Prompter |
| Adjust speed / pause / quality | Stop playback first, then adjust `Speed` (`0.65x`–`1.45x`), `Pause Gap`, or `Tone & FX` (locked during broadcast) |
| Toggle Korean / English UI | **`한 / EN`** button in the top titlebar |
| Route to sanctuary mixer | **`Speaker` / `스피커`** dropdown (with **↻** refresh) |

## Packaging (macOS & Windows)

Both targets bundle `models/supertonic-3/` via `extraResources` and ship `onnxruntime-node` unpacked (`"asar": false`) for reliable native `.node`/`.dylib`/`.dll` loading across macOS, Windows, and exFAT external drives:

```sh
CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:dir   # Unpacked macOS app sanity build
npm run build:mac                                     # macOS .dmg and .zip (add CSC_IDENTITY_AUTO_DISCOVERY=false if unsigned)
npm run build:win                                     # Windows x64 NSIS installer and .zip
npm run build:win:arm64                               # Windows ARM64 NSIS installer and .zip
```

> **macOS note:** `build/entitlements.mac.plist` enables JIT, unsigned executable memory, and disables library validation so `onnxruntime-node` native binaries load cleanly in signed builds. For local unsigned builds where `@electron/osx-sign`'s `isbinaryfile` throws `RangeError` scanning large `.onnx` files, pass `CSC_IDENTITY_AUTO_DISCOVERY=false`.

## Privacy & Local Architecture

- No accounts, no telemetry, no analytics, and no cloud API calls required.
- The internal HTTP server binds strictly to `127.0.0.1:49160`.
- Weekly scripts and settings live locally inside your OS user-data directory.
- See [SECURITY.md](SECURITY.md) for details.

## Korean Quick Start

<p align="center">
  <img src="assets/readme/korean.svg" alt="한국어 빠른 시작 배너">
</p>

> 전체 한국어 문서는 **[README.ko.md](README.ko.md)**에서 확인하실 수 있습니다.

1. 앱을 실행하고 상단 배지가 초록색 **`Supertonic 3 · 준비됨 (오프라인)`**으로 바뀔 때까지 잠시 기다립니다. (오른쪽 위 **`한 / EN`** 버튼으로 메뉴 언어를 언제든 전환할 수 있습니다.)
2. 왼쪽 **`+ 새 원고`** 또는 **`불러오기`**로 주보 광고를 붙여넣고 자유롭게 수정합니다. (항목 사이 **빈 줄** = 문단 쉼, 기본 `0.5s`)
3. 상단 **`스피커`**에서 예배당 믹서/오디오 인터페이스를 선택하고 목소리 옆 **`미리듣기`**로 확인합니다. 필요하면 **`고급 톤`**에서 음색 프리셋·3밴드 EQ·음량 일정 유지를 조정하세요.
4. 프롬프터에서 원하는 단어를 **클릭**(시작 위치), **더블클릭**(즉시 재생), **`Shift+클릭`**(종료 위치)하고 **`재생`**으로 송출하세요. (속도·문단 쉼·문장 쉼·품질은 방송 중 안전하게 잠기며 정지 후 조정할 수 있습니다.)
5. `QT=큐티`, `EM=이엠` 같은 교회 약어 발음은 **`설정` → `발음 사전`**에서 관리할 수 있습니다.

자세한 가이드는 **[docs/first-time-setup.md](docs/first-time-setup.md)**를 참고하세요.

## Repository Layout

```text
src/main.js                Electron shell, frameless window state, IPC file dialogs
src/preload.cjs            Context-isolated renderer bridge (window.shalomCast)
src/service.js             Local HTTP API (127.0.0.1:49160), scripts CRUD, settings, TTS routing
src/supertonic.js          Supertonic 3 ONNX engine, KO/EN normalizer, model downloader
src/tts-worker.js          Serialized Node Worker thread for non-blocking synthesis
src/renderer/i18n.js        Full Korean / English UI string table (한 / EN toggle)
src/renderer/index.html    Workspace UI, teleprompter, Tone & FX drawer, modals
src/renderer/styles.css    Calm dark theme & single-row horizontal slide-scroll rails
src/renderer/segments.js   Paragraph/sentence splitter, token offsets & timing weights
src/renderer/chime.js      Web Audio church bell synthesizer & custom chime playback
src/renderer/app.js        AudioContext DSP/room-tail player, lookahead queue, highlighter
assets/readme/             Custom SVG graphics for README
docs/first-time-setup.md   English & Korean sound-booth setup guide
scripts/                   Model downloader, icon generator, and TTS verification test
```

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and run `npm run check` before opening a pull request.

## License & Attribution

- Application code: **[MIT License](LICENSE)** — Copyright (c) 2026 Jimmy Park.
- Voice model weights: **[Supertone / Supertonic 3](https://huggingface.co/Supertone/supertonic-3)** (`models/supertonic-3/LICENSE`).
- Architecture & dark studio design inspired by **[Murmur AI](https://github.com/eisenjimmy/LiveAITranslate)**.
