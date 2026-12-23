# Contributing

Thank you for helping make church announcements effortless, reliable, and offline-ready!

## Development Setup

```sh
git clone https://github.com/<your-org>/<your-repo>.git
cd <your-repo>
npm install
npm run download-model   # Downloads Supertonic 3 ONNX (~383 MB) into models/supertonic-3
npm start
```

## Pull Request Checklist

- Keep changes focused, clean, and reviewable.
- Run `npm run check`.
- If you touch `src/supertonic.js`, `src/tts-worker.js`, or text preprocessing, also run `npm run test:tts`.
- Update `README.md` or `docs/first-time-setup.md` when user-facing behavior or setup steps change.
- **Do not commit** `models/`, `.env`, API keys, personal file paths, church-specific private scripts, or `release/` artifacts.
- Do not bundle third-party model weights into git; keep them downloaded via `scripts/download-model.mjs` and packaged via `electron-builder` `extraResources`.

## Code Style

This project intentionally uses plain Electron, Node.js ESM, browser Web Audio APIs, and small focused modules—no heavy UI framework needed. Prefer vanilla HTML/CSS/JS and clear module boundaries.

## Reporting Bugs & Ideas

- Bugs: use the [Bug Report template](.github/ISSUE_TEMPLATE/bug_report.md).
- Ideas: use the [Feature Request template](.github/ISSUE_TEMPLATE/feature_request.md).
