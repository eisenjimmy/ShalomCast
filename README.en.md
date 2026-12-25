<p align="center">
  <img src="build/icon.png" width="76" alt="ShalomCast">
</p>

<h1 align="center">ShalomCast</h1>

<p align="center">
  Offline Sunday announcement reader and live Korean-to-English worship interpreter for church sound booths.
</p>

<p align="center">
  <a href="https://github.com/eisenjimmy/ShalomCast/releases/tag/v1.3.0"><img src="https://img.shields.io/badge/Release-v1.3.0-18181b.svg" alt="Release v1.3.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-18181b.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Platform-macOS%20(Apple%20Silicon)%20%7C%20Windows%20x64-18181b.svg" alt="Platforms">
  <img src="https://img.shields.io/badge/TTS-Supertonic%203%20ONNX-18181b.svg" alt="Supertonic 3 ONNX">
</p>

<p align="center">
  <a href="README.md">한국어</a> · <strong>English</strong>
</p>

<p align="center">
  <a href="#whats-new-in-v130">What's New</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#download-and-install">Install</a> ·
  <a href="#system-requirements">Requirements</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="docs/first-time-setup.md">Setup Guide</a>
</p>

---

## What's New in v1.3.0

- **OBS announcement web output**: Stream announcement voice, chimes, and transparent captions to an OBS Browser Source on another PC via **`http://<IP>:49161/announcements`** (append `?caption=0` for audio only).
- **One-click `OBS Link` & local mute mode**: Copy the announcement Browser Source URL straight from the stage toolbar, and choose **`OBS Web Output Only (Mute Local)`** in the Speaker menu when broadcasting to a separate OBS machine.
- **Clean APFS macOS packaging**: Fixed Apple Silicon `.dmg` code signing by building and ad-hoc signing on APFS with zero AppleDouble files.

*(Previous v1.2.0: unified editable prompter, double-click instant playback, Korean IME protection, Whisper Turbo bilingual STT, scripture citation checks, 3-tab settings.)*

## Screenshots

<p align="center">
  <img src="assets/screenshots/announcements.png" alt="ShalomCast Announcements Workspace" width="100%">
</p>

| Live Translation Monitor | Mobile Congregation Page |
| :---: | :---: |
| <img src="assets/screenshots/live-translation.png" alt="ShalomCast Live Translation Monitor" width="100%"> | <img src="assets/screenshots/mobile-listen.png" alt="ShalomCast Mobile Listening Page" width="220"> |

## Features

### Announcements
- **Bundled offline AI voices (Supertonic 3 ONNX, 44.1 kHz)**: 10 CPU-ready preset voices (5 female, 5 male) with no internet or subscription needed.
- **KO/EN auto-detection & pronunciation dictionary**: Cleans bulletin symbols (`※`, `①`–`⑩`, `☎`) and maps acronyms like `QT=큐티` or `EM=이엠` without altering displayed text.
- **Unified prompter & broadcast lock**: Word-level highlighting, 3-sentence prefetching, auto-locked speed (`0.65x`–`1.45x`)/pauses/quality during playback, and Tone & FX presets with 3-band EQ and leveler.
- **Chimes, PA routing & OBS web output**: Built-in or custom WAV/MP3 chimes (bypassing voice EQ), direct `Speaker` selection, **`OBS Web Output Only (Mute Local)`**, and remote OBS Browser Source streaming (`/announcements`, append `?caption=0` for audio only).

### Live Worship Interpretation (Korean → English)
- **Local STT**: Moonshine Korean (default, ~66 MB) or Whisper Turbo (mixed KO/EN, ~574 MB) paired with Silero VAD.
- **Offline or cloud translation**: Run **TranslateGemma** (4B / 12B) locally or use any OpenAI-compatible API (keys stored encrypted via OS Keychain / DPAPI).
- **QR listening & screen captions**: Print-ready QR PNG, Cloudflare Tunnel custom domain support, transparent `/subtitles` overlay for OBS/ProPresenter, optional separate booth speaker output, iOS silent-switch-safe synced audio, and HLS background playback.

## Download and Install

Download installers from **[GitHub Releases (v1.3.0)](https://github.com/eisenjimmy/ShalomCast/releases/tag/v1.3.0)**. **Supertonic 3 ONNX** is bundled so announcements work offline immediately after install.

| Platform | Installer |
|---|---|
| **Windows 64-bit** | `ShalomCast-1.3.0-win-x64.exe` |
| **macOS (Apple Silicon, M1–M4)** | `ShalomCast-1.3.0-mac-arm64.dmg` |

*(Prebuilt Intel Mac `.dmg` binaries are currently unavailable because `onnxruntime-node@1.31.1` dropped `darwin/x64` prebuilts.)*

- **macOS (first launch)**:
  1. Open the `.dmg` and drag `ShalomCast` into **Applications**. *(Do not launch directly from inside the `.dmg`.)*
  2. If macOS shows **`"ShalomCast" Not Opened`**, click **Done** (not *Move to Trash*).
  3. Allow it **once** using either method below (it will open normally afterward):
     - **System Settings**: Open **System Settings → Privacy & Security**, scroll down, click **Open Anyway**, and confirm with your password.
     - **Terminal (fastest)**:
       ```sh
       xattr -dr com.apple.quarantine /Applications/ShalomCast.app && open /Applications/ShalomCast.app
       ```
- **Windows**: Run the `.exe`. If SmartScreen appears, click **More info → Run anyway**.
- **Live Translation (optional)**: Configure the speech pack and translation engine once under **Settings → Live Translation**. See the **[Booth Setup Guide](docs/first-time-setup.md)** for full instructions.

## System Requirements

| Use Case | OS | CPU | RAM | Storage |
|---|---|---|---|---|
| **Announcements only** | macOS 12+ (Silicon/Intel)<br>Windows 10/11 (64-bit) | 4-core+ | 4 GB+ *(8 GB rec.)* | 1.5 GB free |
| **Live (Cloud API)** | macOS 12+ (Silicon/Intel)<br>Windows 10/11 (64-bit) | 4-core+ | 8 GB+ *(16 GB w/ video apps)* | 2 GB SSD |
| **Live (Offline 4B)** | macOS 13+ / Windows 10/11 (64-bit) | Apple M1+ or equiv. | **16 GB+** | 5 GB SSD |
| **Live (Offline 12B)** | macOS 13+ / Windows 10/11 (64-bit) | M1 Pro/Max+ *(12 GB+ VRAM)* | **32 GB+** | 10 GB SSD |

> Whisper Turbo requires ~574 MB extra disk space and working memory. Apple Silicon builds use Metal acceleration; test latency on CPU-only PCs before service.

## Shortcuts

| Action | Control |
|---|---|
| Play / Pause / Resume | `Cmd/Ctrl + Enter` or `Space` (outside inputs) |
| Play immediately from word | **Double-click** any word |
| Play selection | Drag text → **Play selection** |
| Set start / end marker | `Alt/Option + Click` / `Alt/Option + Shift + Click` |
| Stop | `Esc` |
| Save | Auto-save or `Cmd/Ctrl + S` |
| Switch UI language | `한 / EN` in titlebar |

<details>
<summary><strong>Development, Testing & Packaging</strong></summary>

```sh
git clone https://github.com/eisenjimmy/ShalomCast.git
cd ShalomCast
npm install
npm run download-model   # Downloads Supertonic 3 (~383 MB)
npm start
```

On macOS, install CMake and Xcode command-line tools and run `npm run build:whisper` to bundle Whisper. On Windows x64, the runtime downloads automatically during in-app setup.

```sh
npm run check            # Syntax checks
npm test                 # Live pipeline + renderer regression tests
npm run test:tts         # Supertonic 3 KO/EN synthesis check

CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:dir   # macOS directory build
npm run build:mac                                     # macOS arm64 .dmg/.zip
npm run build:mac:x64                                 # macOS Intel x64 .dmg/.zip
npm run build:win                                     # Windows x64 .exe/.zip
```

</details>

<details>
<summary><strong>Repository Layout</strong></summary>

```text
src/main.js                         Electron main process, window state, IPC
src/preload.cjs                     Context-isolated preload bridge
src/secrets.js                      Encrypted secret store (Keychain / DPAPI)
src/service.js                      Local HTTP API (127.0.0.1:49160)
src/supertonic.js                   Supertonic 3 ONNX engine
src/tts-worker.js                   Serialized TTS Worker thread
src/live/pipeline.js                Live interpretation pipeline
src/live/local-whisper-manager.js   Whisper Turbo (127.0.0.1:49163)
src/live/stt-worker.js              Silero VAD + Moonshine Korean ONNX worker
src/live/translator.js              TranslateGemma / OpenAI-compatible translator
src/live/local-llama-manager.js     Managed llama-server lifecycle
src/live/asset-manager.js           Model & cloudflared downloader (SHA-256)
src/live/hls-broadcaster.js         HLS / MP3 broadcaster
src/live/listener-server.js         Listener page & subtitle overlay server (49161)
src/live/tunnel-manager.js          Cloudflare Tunnel manager
src/live/public/                    listen.html, subtitles.html
src/renderer/                       Unified prompter, live view UI, i18n
tests/                              live.test.mjs, renderer.cjs
docs/                               Setup guide, Cloudflare standby worker
scripts/                            Model downloader, Whisper build, icons, tests
```

</details>

## Security, Contributing & License

- No accounts or telemetry. API keys and Cloudflare tokens are encrypted via OS Keychain (macOS) / DPAPI (Windows) — see [SECURITY.md](SECURITY.md).
- Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
- Code: [MIT License](LICENSE) · Voice model: [Supertone / Supertonic 3](https://huggingface.co/Supertone/supertonic-3) · Inspired by: [Murmur AI](https://github.com/eisenjimmy/LiveAITranslate)
