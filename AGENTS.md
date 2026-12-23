# AI Agent Handoff

This repository is intended for public open-source development.

## Ground Rules

- Do not commit `models/`, `release/`, `.env`, API keys, local absolute paths, or personal runtime folders.
- Keep defaults portable across macOS and Windows.
- Prefer small, reversible changes that can be verified with `npm run check`.
- Keep the stack lightweight: plain Electron, Node.js ESM, `onnxruntime-node`, and vanilla HTML/CSS/JS.
- Never spread large audio buffers (`[...wav]`); always allocate and copy with `Float32Array`.
- Keep `unicode_indexer.json` lookups guarded against missing/negative entries before converting with `BigInt(...)`.
- When packaging on macOS exFAT volumes, keep `"asar": false` in `package.json` to avoid `._app.asar` AppleDouble integrity errors.

## Runtime Shape

- Electron main (`src/main.js`) starts a local HTTP service (`src/service.js`) on `127.0.0.1:49160`.
- TTS runs in a serialized Worker thread (`src/tts-worker.js`) using `src/supertonic.js` (`Supertonic 3 ONNX`, 44.1 kHz, 10 preset voices `F1`–`F5`, `M1`–`M5`).
- Fallback engines: OS `native` (`say` / Windows SAPI / `espeak-ng`) and OpenAI-compatible `http` (`/v1/audio/speech`).
- Renderer (`src/renderer/`) handles weekly scripts, segment/word offset parsing, Web Audio chimes, lookahead pre-buffering, `setSinkId` PA output routing, and live word-synced highlighting.

## Checks

```sh
npm run check
npm run test:tts
CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:dir   # macOS unsigned directory build
npm run build:win                                     # Windows x64 installer (run on Windows)
```
