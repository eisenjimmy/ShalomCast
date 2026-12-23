# Security Policy

## Reporting a Vulnerability

Please report security issues privately to the repository maintainer before opening a public issue.

## Local Service Boundary

This app starts an internal HTTP server bound strictly to `127.0.0.1` (default port `49160`) to serve the renderer UI, local script storage, and in-process TTS synthesis. Do not expose this port to a public network.

## Privacy & Offline Guarantee

- No account system, telemetry, or analytics.
- When using the default **Supertonic 3 ONNX** engine (or OS native TTS), all announcement text and generated audio stay 100% on your machine.
- Text is only sent over the network if you explicitly switch the engine to **HTTP** and configure an external `/v1/audio/speech` endpoint.

## Secrets & Custom Files

If you configure an optional HTTP TTS API key, it is stored locally in your OS user-data directory (`settings.json`). Do not commit `settings.json`, `.env`, API keys, or private announcement scripts.

## Supported Versions

Security updates target the latest GitHub release and the `main` branch.
