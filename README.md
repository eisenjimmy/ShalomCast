<p align="center">
  <img src="build/icon.png" width="76" alt="ShalomCast">
</p>

<h1 align="center">ShalomCast</h1>

<p align="center">
  교회 방송실을 위한 오프라인 주보 광고 낭독 및 한국어 → 영어 실시간 예배 통역 앱
</p>

<p align="center">
  <a href="https://github.com/eisenjimmy/ShalomCast/releases/tag/v1.3.0"><img src="https://img.shields.io/badge/Release-v1.3.0-18181b.svg" alt="Release v1.3.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-18181b.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Platform-macOS%20(Apple%20Silicon)%20%7C%20Windows%20x64-18181b.svg" alt="Platforms">
  <img src="https://img.shields.io/badge/TTS-Supertonic%203%20ONNX-18181b.svg" alt="Supertonic 3 ONNX">
</p>

<p align="center">
  <strong>한국어</strong> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="#v130-주요-변경사항">v1.3.0 변경사항</a> ·
  <a href="#화면-미리보기">화면</a> ·
  <a href="#다운로드-및-설치">설치</a> ·
  <a href="#시스템-요구-사양">사양</a> ·
  <a href="#단축키">단축키</a> ·
  <a href="docs/first-time-setup.md">설정 가이드</a>
</p>

---

## v1.3.0 주요 변경사항

- **광고 방송 OBS 웹 송출**: 다른 PC의 OBS 브라우저 소스에서 **`http://<Mac/PC IP>:49161/announcements`** 주소로 광고 음성·차임벨·투명 자막을 그대로 받을 수 있습니다. 오디오만 필요하면 뒤에 `?caption=0`을 붙이세요.
- **원클릭 `OBS 링크` & 로컬 음소거 모드**: 광고 화면 상단에 **OBS 링크** 복사 버튼을 추가하고, `스피커` 목록에 **`OBS 웹 송출만 (이 컴퓨터 음소거)`** 옵션을 넣었습니다.
- **macOS 패키징 안정화**: APFS 클린 빌드 + ad-hoc 재서명으로 Apple Silicon `.dmg` 실행 오류를 해결하고 릴리스 안내를 정리했습니다.

*(이전 v1.2.0: 단일 통합 프롬프터, 더블클릭 즉시 재생, 한글 IME 조합 보호, 한영 혼용 Whisper Turbo, 성경 장·절 검수, 3탭 설정)*

## 화면 미리보기

<p align="center">
  <img src="assets/screenshots/announcements.png" alt="ShalomCast 광고 방송 화면" width="100%">
</p>

| 실시간 통역 모니터 | 성도 스마트폰 청취 화면 |
| :---: | :---: |
| <img src="assets/screenshots/live-translation.png" alt="ShalomCast 실시간 통역 모니터" width="100%"> | <img src="assets/screenshots/mobile-listen.png" alt="ShalomCast 모바일 청취 화면" width="220"> |

## 주요 기능

### 광고 방송
- **오프라인 AI 음성 (Supertonic 3 ONNX, 44.1 kHz)**: 여성 5종·남성 5종(성경 인물명 프리셋) 10가지 목소리를 GPU 없이 CPU에서 즉시 실행합니다.
- **한/영 자동 인식 & 발음 사전**: `※`, `①`–`⑩`, `☎` 기호 정리와 `QT=큐티`, `EM=이엠` 같은 약어 발음 매핑을 지원합니다.
- **통합 프롬프터 & 방송 안전 잠금**: 단어별 하이라이트, 3문장 선버퍼링, 재생 중 속도(`0.65x`–`1.45x`)·쉼·품질 자동 잠금, 고급 톤(4개 프리셋, 3밴드 EQ, 음량 일정 유지)을 제공합니다.
- **차임벨 · PA 출력 · OBS 웹 송출**: 내장/커스텀 차임벨(음성 EQ 우회), `스피커` 출력 지정, **`OBS 웹 송출만 (이 컴퓨터 음소거)`**, 다른 PC의 OBS 브라우저 소스로 광고 음성+투명 자막 송출(`/announcements`, `?caption=0` 오디오만)을 지원합니다.

### 실시간 예배 통역 (한국어 → 영어)
- **로컬 STT 선택**: Moonshine Korean(기본, ~66 MB) / Whisper Turbo(한영 혼용, ~574 MB) + Silero VAD
- **오프라인 또는 클라우드 번역**: 내장 **TranslateGemma**(4B / 12B, 무료·오프라인) 또는 OpenAI 호환 API(키는 OS 키체인/DPAPI 암호화 저장) 중 선택합니다.
- **성도 QR & 자막 오버레이**: 주보 인쇄용 QR PNG 저장, Cloudflare Tunnel 고정 도메인 외부 송출, OBS/ProPresenter용 투명 자막(`/subtitles`), 예배당 별도 스피커 출력, iOS 무음 스위치 대응 자막 동기화 오디오와 백그라운드 HLS 모드를 지원합니다.

## 다운로드 및 설치

**[GitHub Releases (v1.3.0)](https://github.com/eisenjimmy/ShalomCast/releases/tag/v1.3.0)**에서 운영체제에 맞는 설치 파일을 받으세요. 기본 음성 모델(`Supertonic 3 ONNX`)이 내장되어 광고 방송은 설치 직후 오프라인으로 바로 동작합니다.

| 플랫폼 | 파일명 |
|---|---|
| **Windows 64-bit** | `ShalomCast-1.3.0-win-x64.exe` |
| **macOS (Apple Silicon, M1–M4)** | `ShalomCast-1.3.0-mac-arm64.dmg` |

*(Intel Mac은 `onnxruntime-node` 최신 버전의 사전 빌드 미지원으로 사전 빌드 `.dmg`가 제공되지 않습니다.)*

- **macOS (첫 실행 안내)**:
  1. `.dmg`를 열고 `ShalomCast`를 **`Applications`(응용 프로그램)** 폴더로 드래그합니다. *(`.dmg` 안에서 바로 실행하지 마세요.)*
  2. 처음 실행 시 **`"ShalomCast" Not Opened`** (확인되지 않은 개발자) 창이 뜨면 **Move to Trash** 대신 **Done(완료)**을 누릅니다.
  3. 아래 둘 중 편한 방법으로 **1회만** 허용하면 다음부터 바로 열립니다.
     - **설정에서 허용**: **시스템 설정(System Settings) → 개인정보 보호 및 보안(Privacy & Security)** 아래쪽에서 **확인 없이 열기(Open Anyway)** 클릭 → Mac 비밀번호 입력
     - **터미널 한 줄 (가장 빠름)**:
       ```sh
       xattr -dr com.apple.quarantine /Applications/ShalomCast.app && open /Applications/ShalomCast.app
       ```
- **Windows**: `.exe`를 실행하고 SmartScreen 경고가 뜨면 **추가 정보 → 실행**을 누르세요.
- **실시간 통역(선택)**: 앱 하단 **설정 → 실시간 통역**에서 음성 인식 팩과 번역 방식을 1회 설정하면 됩니다. 자세한 순서는 **[방송실 설정 가이드](docs/first-time-setup.md)**를 참고하세요.

## 시스템 요구 사양

| 용도 | OS | CPU | 메모리 | 저장 공간 |
|---|---|---|---|---|
| **광고 방송 전용** | macOS 12+ (Silicon/Intel)<br>Windows 10/11 (64-bit) | 4코어 이상 | 4 GB+ *(권장 8 GB)* | 1.5 GB 여유 |
| **실시간 통역 (클라우드 API)** | macOS 12+ (Silicon/Intel)<br>Windows 10/11 (64-bit) | 4코어 이상 | 8 GB+ *(송출 앱 병행 16 GB)* | 2 GB SSD |
| **실시간 통역 (오프라인 4B)** | macOS 13+ / Windows 10/11 (64-bit) | Apple M1+ 또는 동급 | **16 GB+** | 5 GB SSD |
| **실시간 통역 (오프라인 12B)** | macOS 13+ / Windows 10/11 (64-bit) | M1 Pro/Max+ *(VRAM 12 GB+)* | **32 GB+** | 10 GB SSD |

> Whisper Turbo 선택 시 약 574 MB의 여유 공간과 추가 메모리가 필요합니다. Apple Silicon은 Metal 가속을 사용하며, CPU 전용 PC는 예배 전 지연 시간을 확인하세요.

## 단축키

| 동작 | 조작 |
|---|---|
| 재생 / 일시정지 / 이어듣기 | `Cmd/Ctrl + Enter` 또는 `Space` (입력창 밖) |
| 원하는 곳부터 바로 재생 | 단어 **더블클릭** |
| 구간만 재생 | 텍스트 드래그 → **선택한 부분 재생** |
| 시작 / 종료 위치 지정 | `Alt/Option + 클릭` / `Alt/Option + Shift + 클릭` |
| 정지 | `Esc` |
| 저장 | 자동 저장 또는 `Cmd/Ctrl + S` |
| 앱 언어 전환 | 상단 `한 / EN` |

<details>
<summary><strong>개발 환경 실행 · 테스트 · 패키징</strong></summary>

```sh
git clone https://github.com/eisenjimmy/ShalomCast.git
cd ShalomCast
npm install
npm run download-model   # Supertonic 3 (~383 MB) 다운로드
npm start
```

macOS에서 Whisper를 포함하려면 CMake와 Xcode 명령줄 도구를 설치한 뒤 `npm run build:whisper`를 먼저 실행하세요. Windows x64는 앱 내 설치 시 실행 파일도 자동으로 내려받습니다.

```sh
npm run check            # 구문 검사
npm test                 # 실시간 파이프라인 + 렌더러 회귀 테스트
npm run test:tts         # Supertonic 3 한/영 합성 테스트

CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:dir   # macOS 디렉터리 빌드
npm run build:mac                                     # macOS arm64 .dmg/.zip
npm run build:mac:x64                                 # macOS Intel x64 .dmg/.zip
npm run build:win                                     # Windows x64 .exe/.zip
```

</details>

<details>
<summary><strong>저장소 구조</strong></summary>

```text
src/main.js                         Electron 메인 프로세스, 창 상태, IPC
src/preload.cjs                     컨텍스트 격리 브리지
src/secrets.js                      OS 키체인/DPAPI 암호화 시크릿 저장소
src/service.js                      로컬 HTTP API (127.0.0.1:49160)
src/supertonic.js                   Supertonic 3 ONNX 엔진
src/tts-worker.js                   비동기 TTS Worker 스레드
src/live/pipeline.js                실시간 통역 파이프라인
src/live/local-whisper-manager.js   Whisper Turbo (127.0.0.1:49163)
src/live/stt-worker.js              Silero VAD + Moonshine Korean ONNX 워커
src/live/translator.js              TranslateGemma / OpenAI 호환 번역기
src/live/local-llama-manager.js     내장 llama-server 관리
src/live/asset-manager.js           모델 및 cloudflared 다운로더 (SHA-256 검증)
src/live/hls-broadcaster.js         HLS / MP3 송출기
src/live/listener-server.js         성도 청취·자막 오버레이 서버 (49161)
src/live/tunnel-manager.js          Cloudflare Tunnel 관리
src/live/public/                    listen.html, subtitles.html
src/renderer/                       단일 통합 프롬프터, 실시간 통역 UI, i18n
tests/                              live.test.mjs, renderer.cjs
docs/                               방송실 설정 가이드, Cloudflare 대기 워커
scripts/                            모델 다운로드, Whisper 빌드, 아이콘, 테스트
```

</details>

## 보안 · 기여 · 라이선스

- 계정·텔레메트리 없이 동작하며, API 키와 Cloudflare 토큰은 OS 키체인(macOS) / DPAPI(Windows)에 암호화 저장됩니다([SECURITY.md](SECURITY.md)).
- 이슈와 PR은 [CONTRIBUTING.md](CONTRIBUTING.md)를 참고해 주세요.
- 코드: [MIT License](LICENSE) · 음성 모델: [Supertone / Supertonic 3](https://huggingface.co/Supertone/supertonic-3) · 참고 아키텍처: [Murmur AI](https://github.com/eisenjimmy/LiveAITranslate)
