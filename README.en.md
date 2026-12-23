<p align="center">
  <img src="build/icon.png" width="84" alt="ShalomCast">
</p>

<h1 align="center">ShalomCast</h1>

<p align="center">
  A macOS and Windows desktop app for church sound booths: offline announcement reading and live Korean-to-English worship interpretation in one place.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-18181b.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-18181b.svg" alt="macOS and Windows">
  <img src="https://img.shields.io/badge/TTS-Supertonic%203%20ONNX-18181b.svg" alt="Supertonic 3 ONNX">
  <img src="https://img.shields.io/badge/Electron-33-18181b.svg" alt="Electron 33">
</p>

<p align="center">
  <a href="README.md">한국어 (Korean)</a> · <strong>English</strong>
</p>

<p align="center">
  <a href="#screenshots">Screenshots</a> ·
  <a href="#features">Features</a> ·
  <a href="#system-requirements">System Requirements</a> ·
  <a href="#download-and-install">Install</a> ·
  <a href="#development">Development</a> ·
  <a href="#controls-and-shortcuts">Shortcuts</a> ·
  <a href="docs/first-time-setup.md">Booth Setup Guide</a>
</p>

---

## Overview

ShalomCast is built for churches that want clean Sunday announcements without recording video, and live English interpretation for Korean worship services without complex streaming rigs. Announcements run completely offline with bundled **Supertonic 3 ONNX** voices. Live interpretation can run either locally with **TranslateGemma** or through an OpenAI-compatible cloud API.

## Screenshots

### Announcements (Editor & Live Prompter)

<p align="center">
  <img src="assets/screenshots/announcements.png" alt="ShalomCast Announcements Workspace" width="100%">
</p>

### Live Translation Monitor & Mobile Congregation Page

| Desktop Monitor | Mobile Listening Page (Korean Default) |
| :---: | :---: |
| <img src="assets/screenshots/live-translation.png" alt="ShalomCast Live Translation Monitor" width="100%"> | <img src="assets/screenshots/mobile-listen.png" alt="ShalomCast Mobile Listening Page" width="240"> |

## Features

### Announcements

- **Bundled offline AI voices (Supertonic 3 ONNX, 44.1 kHz)**: 10 built-in voices (female: Miriam, Rachel, Hannah, Ruth, Deborah; male: Joseph, David, Samuel, Paul, Moses) running on CPU via `onnxruntime-node`.
- **KO/EN auto-detection and pronunciation dictionary**: Detects Korean vs. English per sentence and cleans bulletin symbols (`※`, `①`–`⑩`, `☎`). Map abbreviations like `QT=큐티` or `EM=이엠` without changing displayed text.
- **Script editor and live teleprompter**: Switch between Split, Edit, and Prompter views with adjustable text size. Active sentences and words highlight in sync with actual audio timing. Click any word to set a start point, double-click to play immediately, or `Shift+Click` to set a stop marker.
- **Broadcast-safe playback and tone controls**: Speed (`0.65x`–`1.45x`), paragraph pause (`0.5s` default), sentence gap, and quality lock automatically while playing. A 3-segment lookahead buffer keeps playback smooth, and the Tone & FX panel adds 4 presets, 3-band EQ, leveler compression, and a short room tail.
- **Chimes and PA output routing**: Built-in Web Audio church bells (Sanctuary Bell, Westminster, Soft Closing Bell) or custom WAV/MP3 files, plus direct output selection via `setSinkId`. Chimes bypass voice EQ and compression.
- **Weekly script library**: Auto-save, search, duplicate, delete, and `.txt`/`.md` import/export. Toggle the entire app UI between Korean and English from the titlebar (`한 / EN`).

### Live Worship Interpretation (Korean to English)

- **Local Korean speech recognition**: One-time in-app download of Silero VAD + Moonshine Korean ONNX (~66 MB) for low-latency phrase chunking with `audiotext` artifact suppression, n-gram repeat trimming, and an RMS silence gate.
- **Two translation options**:
  - **Offline (TranslateGemma)**: Run translation locally with no API fees via a managed `llama-server`. Choose `4B` (~2.3 GB) for laptops/Mac mini or `12B` (~6.8 GB) for Mac Studio.
  - **Cloud (OpenAI-compatible API)**: Lightweight option for older booth computers. API keys are stored encrypted with macOS Keychain / Windows DPAPI.
- **Church glossary and drift protection**: Map Korean church terms (`대강절=Advent`, `권사님=Senior Deaconess`). When speech outpaces audio playback, the queue speeds up slightly and drops overly stale phrases so listeners stay near real time.
- **Mobile congregation page**: Save print-ready QR codes as PNG. Broadcast over church Wi-Fi by default, or attach a permanent Cloudflare Tunnel domain for remote listening ([docs/cloudflare-standby-worker.md](docs/cloudflare-standby-worker.md)). Defaults to Korean UI with English primary subtitles, a `한+영` / `영` toggle, word-by-word highlighting, iOS silent-switch-safe instant-sync audio, and an HLS background audio mode for locked screens.
- **Screen subtitles and booth output**: Open `/subtitles` as a transparent browser source in OBS or ProPresenter, and optionally route English interpretation audio to a separate speaker or transmitter.

## System Requirements

| Use Case | OS | CPU | GPU | RAM | Storage | Network / Audio |
|---|---|---|---|---|---|---|
| **Announcements only** | macOS 12+ (Apple Silicon)<br>Windows 10/11 (64-bit) | Min: 4-core (i5 8th / Ryzen 5 3000)<br>Rec: M1+ / i5 11th+ / Ryzen 5 5000+ | Not required | Min: 4 GB<br>Rec: 8 GB+ *(16 GB alongside ProPresenter/OBS)* | 1.5 GB free *(includes ~387 MB voice model)* | Offline<br>USB audio interface or mixer recommended |
| **Live interpretation (Cloud translation)** | macOS 12+ (Apple Silicon)<br>Windows 10/11 (64-bit) | 4-core+ (M1+ / i5 11th+ / Ryzen 5 5000+) | Not required | 8 GB+ *(16 GB with video apps)* | 2 GB+ SSD | Stable internet<br>Mixer/USB line input recommended |
| **Live interpretation (Offline 4B)** | macOS 13+ (Apple Silicon)<br>Windows 10/11 (64-bit) | Apple M1+ or equivalent | Optional | **16 GB+** | 5 GB+ SSD *(includes ~2.3 GB model)* | Offline *(internet only for public QR)* |
| **Live interpretation (Offline 12B)** | macOS 13+ (Apple Silicon)<br>Windows 10/11 (64-bit) | Apple M1 Pro/Max/Ultra+ *(Mac Studio recommended)* | PC: 12 GB+ VRAM recommended | **32 GB+** | 10 GB+ SSD *(includes ~6.8 GB model)* | Offline *(internet only for public QR)* |

Notes:

- On older PCs using announcements only, set `Tone & FX → Quality` to `5 steps (Fast)`.
- Prebuilt macOS release binaries currently target Apple Silicon (`arm64`). Intel Mac users can run from source (`npm start`) or build `x64`.
- For printed Sunday bulletin QR codes, use a permanent domain connected through Cloudflare Tunnel rather than a temporary quick-tunnel URL.

## Download and Install

Download the installers from **[GitHub Releases](https://github.com/eisenjimmy/ShalomCast/releases)**. **Supertonic 3 ONNX** is bundled inside so announcement reading works offline right after installation. Release artifacts and model weights are excluded from Git (`release/`, `models/`).

### macOS (`.dmg`)

1. Download `ShalomCast-1.1.0-mac-arm64.dmg` from the Releases page. (Intel Mac users can run from source.)
2. Open the `.dmg` file and drag `ShalomCast` into `Applications`.
3. Because release builds are unsigned, right-click `ShalomCast` in `Applications` and choose **Open → Open** on first launch. If macOS still blocks it, open **System Settings → Privacy & Security** and click **Open Anyway**.
4. When using Live Translation, click **Allow** when macOS asks for microphone access.

### Windows (`.exe`)

1. Download `ShalomCast-1.1.0-win-x64.exe` from the Releases page.
2. Run the installer. If Windows SmartScreen appears, click **More info → Run anyway**.
3. Launch `ShalomCast` from the Desktop or Start Menu.
4. After connecting a USB audio interface or mixer, click `↻` in the speaker or microphone selector to refresh devices.

### Optional Live Translation Setup (One-Time)

Open **Settings → Live Translation** to finish setup once:

<p align="center">
  <img src="assets/screenshots/settings-live.png" alt="ShalomCast Live Translation Settings" width="720">
</p>

1. Download the Korean speech pack (~66 MB) from the banner in the Live Translation tab.
2. Choose either **Offline on this Mac (TranslateGemma 4B / 12B)** or **Cloud Translation (API)**.
3. For remote access or printed bulletin QR codes, configure your domain and Cloudflare Tunnel token under **Public Link & Bulletin QR (Cloudflare)**. See **[docs/first-time-setup.md](docs/first-time-setup.md)** for details.

## Development

See **[docs/first-time-setup.md](docs/first-time-setup.md)** for sound-booth setup details.

```sh
git clone https://github.com/eisenjimmy/ShalomCast.git
cd ShalomCast
npm install
npm run download-model   # Downloads Supertonic 3 (~383 MB) into models/supertonic-3
npm start
```

Verification:

```sh
npm run check            # Syntax-checks main, worker, service, live, renderer, and scripts
npm run test:tts         # Synthesizes Korean, mixed KO/EN, and English test clips
```

## Controls and Shortcuts

| Action | Control / Shortcut |
|---|---|
| Play / Pause / Resume | `Play`, `Cmd/Ctrl + Enter`, or `Space` (outside inputs) |
| Stop | `Stop` or `Esc` |
| Save script | Auto-saves continuously, or `Cmd/Ctrl + S` |
| Set start position | Click a word in Prompter |
| Play from word | Double-click a word in Prompter |
| Set stop marker (range) | `Shift + Click` the ending word in Prompter |
| Adjust speed / pause / quality | Stop playback first (locked while playing) |
| Toggle Korean / English UI | `한 / EN` button in the titlebar |
| Route PA output | `Speaker` dropdown (`↻` refresh) |

## Packaging

Both platforms bundle `models/supertonic-3/` via `extraResources` and ship with `"asar": false` so `onnxruntime-node` native binaries load reliably across platforms.

```sh
CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:dir   # Unsigned macOS sanity build
npm run build:mac                                     # macOS .dmg and .zip
npm run build:win                                     # Windows x64 NSIS installer and .zip
npm run build:win:arm64                               # Windows ARM64 NSIS installer and .zip
```

For local unsigned macOS builds, pass `CSC_IDENTITY_AUTO_DISCOVERY=false` to avoid `@electron/osx-sign` `isbinaryfile` errors on large `.onnx` files. Signed build entitlements live in `build/entitlements.mac.plist`.

## Privacy and Security

- No accounts, analytics, or telemetry.
- The control API binds to `127.0.0.1:49160`; the congregation listener server runs separately on port `49161`.
- API keys and Cloudflare tokens are encrypted via OS Keychain (macOS) / DPAPI (Windows) rather than stored in plaintext JSON.
- See [SECURITY.md](SECURITY.md) for details.

## Repository Layout

```text
src/main.js                         Electron main process, window state, IPC
src/preload.cjs                     Context-isolated bridge (window.shalomCast)
src/secrets.js                      Encrypted secret store (Keychain / DPAPI)
src/service.js                      Local HTTP API (127.0.0.1:49160), scripts, settings, TTS routing
src/supertonic.js                   Supertonic 3 ONNX engine, KO/EN normalizer, fade shaping
src/tts-worker.js                   Serialized TTS Worker thread
src/live/pipeline.js                Live interpretation pipeline (VAD -> translate -> TTS -> stream)
src/live/stt-worker.js              Silero VAD + Moonshine Korean ONNX worker
src/live/stt-client.js              STT worker client
src/live/translator.js              Local TranslateGemma / OpenAI-compatible translator
src/live/local-llama-manager.js     Managed local llama-server lifecycle
src/live/asset-manager.js           STT pack, translator pack, and cloudflared downloader
src/live/hls-broadcaster.js         HLS segment and MP3 stream broadcaster
src/live/listener-server.js         Mobile listener page, subtitles, SSE, and /feed server (49161)
src/live/tunnel-manager.js          Cloudflare Tunnel lifecycle
src/live/public/listen.html         Mobile congregation page (Korean default)
src/live/public/subtitles.html      Transparent subtitle overlay for OBS / ProPresenter
src/renderer/app.js                 DSP/lookahead announcement player and highlighter
src/renderer/live-view.js           Live interpretation controller and mic capture
src/renderer/pcm-worklet.js         16 kHz PCM AudioWorklet
src/renderer/chime.js               Web Audio chimes and custom audio playback
src/renderer/segments.js            Paragraph/sentence splitter and timing weights
src/renderer/i18n.js                Korean / English UI strings
src/renderer/index.html             Main workspace markup
src/renderer/styles.css             Borderless monochrome dark UI styles
docs/first-time-setup.md            Booth setup guide
docs/cloudflare-standby-worker.md   Cloudflare standby worker guide
scripts/                            Model downloader, icon builder, TTS test, standby worker
```

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) and run `npm run check` before submitting a pull request.

## License and Attribution

- Application code: [MIT License](LICENSE) (Copyright (c) 2026 Jimmy Park)
- Voice model weights: [Supertone / Supertonic 3](https://huggingface.co/Supertone/supertonic-3) (`models/supertonic-3/LICENSE`)
- Architecture inspiration: [Murmur AI](https://github.com/eisenjimmy/LiveAITranslate)
