<p align="center">
  <img src="assets/readme/hero.svg" alt="ShalomCast — 오프라인 교회 예배 광고 프롬프터 및 AI 보이스 리더">
</p>

<h1 align="center">ShalomCast</h1>

<p align="center">
  <strong>교회 예배 광고를 위한 100% 오프라인 AI 보이스 리더 &amp; 실시간 단어 하이라이트 프롬프터.</strong><br>
  주보 광고를 붙여넣고 한국어/영어 목소리를 고른 뒤 차임벨과 함께 예배당 PA로 바로 송출하세요 — 클라우드 없음, 구독료 없음, Python 설치 없음.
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
  <a href="README.md">English</a> · <strong>한국어</strong>
</p>

<p align="center">
  <a href="#주요-기능">주요 기능</a> ·
  <a href="#동작-원리">동작 원리</a> ·
  <a href="#시스템-요구-사양">시스템 요구 사양</a> ·
  <a href="#다운로드">다운로드</a> ·
  <a href="#빠른-시작-개발자용">빠른 시작</a> ·
  <a href="#패키징-macos--windows">패키징</a> ·
  <a href="docs/first-time-setup.md">방송실 설정 가이드</a>
</p>

---

## 개발 배경

많은 교회가 예배 후 광고를 영상 촬영 없이 깔끔하고 일관되게 안내하고 싶어하지만, 매달 클라우드 TTS 구독료를 내거나 예배 중 Wi-Fi가 끊기는 걱정을 하곤 합니다. **ShalomCast**는 빠른 온디바이스 다국어 AI 음성 모델(**Supertonic 3 ONNX**, 44.1 kHz)을 macOS·Windows 데스크톱 앱 안에 그대로 내장하여, 방송실 봉사자가 스크립트를 붙여넣고 **재생** 버튼만 누르면 바로 송출할 수 있게 만든 오픈소스 도구입니다.

## 주요 기능

<p align="center">
  <img src="assets/readme/features.svg" alt="주요 기능 요약: 내장 오프라인 AI, 실시간 단어 하이라이트, 차임벨 및 PA 라우팅, 주간 스크립트 및 발음 사전">
</p>

- **100% 오프라인 AI 보이스 (Supertonic 3 ONNX)** — 44.1 kHz 스튜디오급 음질의 **기본 음성 10종**(`F1`–`F5`, `M1`–`M5`, 실제 음역대 기준 정렬)을 앱에 내장했습니다. `onnxruntime-node` Worker 스레드에서 CPU만으로 실시간 대비 약 **5배 빠르게** 생성합니다 (`RTF ~0.20`).
- **한국어 · 영어 · 한/영 혼용 자동 감지** — 문장별로 한국어/영어를 자동 판별하며(수동 지정 가능), 주보 특수기호(`※`, `①`–`⑩`, `☎`, `~`, 글머리 기호 등)도 읽기 좋게 정리합니다.
- **한/영 UI 전환 (`한 / EN`)** — 상단 제목줄 버튼 한 번으로 모든 메뉴, 버튼, 툴팁, 설정 창, 안내 토스트를 한국어(기본)와 영어로 전환할 수 있습니다.
- **대형 스크립트 편집기 + 실시간 단어 하이라이트 프롬프터** — **나란히**, **편집**, **프롬프터** 보기 전환과 글자 크기 조절을 지원합니다. 현재 문장과 읽는 단어가 `AudioContext.currentTime` 및 실제 음성 활성 구간(RMS 엔벨로프)에 맞춰 실시간으로 강조됩니다.
- **원하는 위치에서 시작 / 정지** — 프롬프터에서 단어를 **클릭**해 시작 위치를 지정하고, **더블클릭**으로 즉시 재생하며, **`Shift + 클릭`**으로 종료 구간을 지정할 수 있습니다.
- **방송 안전 잠금 & 1줄 슬라이드 툴바** — 문장 중간 **일시정지 / 이어듣기**, **정지**, 이전/다음 문장 이동, **속도 슬라이더**(`0.65x`–`1.45x`), 문단 쉼(기본 `0.5s`), 3문장 선버퍼링을 제공합니다. 재생 중에는 속도·쉼·품질이 자동으로 잠겨 목소리가 갑자기 변조되지 않으며, 좁은 창에서도 메뉴가 두 줄로 꺾이지 않고 좌우 화살표(`‹` / `›`)로 부드럽게 슬라이드됩니다.
- **고급 톤 (Tone & FX)** — 음색 프리셋 4종(*기본*, *따뜻한 아나운서*, *또렷한 방송*, *부드러운 예배당*), 3밴드 Web Audio EQ, **음량 일정 유지**(컴프레서), 목소리 음량, 문장 쉼, 품질 단계를 제공합니다. 또한 보코더 끝부분 보존과 코사인 페이드 + 미세한 스튜디오 룸 잔향(여운)을 더해 마디 끝이 뚝 끊기지 않습니다.
- **예배당 차임벨 & PA 출력 라우팅** — 내장 Web Audio 종소리(*성전 종소리*, *웨스트민스터 차임*, *부드러운 종료 종소리*)와 사용자 지정 WAV/MP3 업로드를 지원하며, `setSinkId`로 믹서/오디오 인터페이스를 직접 선택할 수 있습니다. (차임벨은 음성 EQ/컴프레서를 거치지 않습니다.)
- **주간 스크립트 라이브러리 & 발음 사전** — 자동 저장, 검색, 복제, 삭제, `.txt`/`.md` 불러오기/내보내기를 지원합니다. 화면 글자는 유지한 채 `QT=큐티`, `EM=이엠`, `VBS=브이비에스` 같은 약어 발음만 지정할 수 있습니다.
- **보조 폴백 엔진** — 내장 모델이 없는 환경에서는 OS 기본 음성(`say` / Windows SAPI)으로 자동 폴백하며, OpenAI 호환 HTTP `/v1/audio/speech` API 옵션도 지원합니다.

## 동작 원리

<p align="center">
  <img src="assets/readme/how-it-works.svg" alt="로컬 인프로세스 처리 파이프라인 다이어그램">
</p>

## 시스템 요구 사양

ShalomCast는 **CPU 전용 경량 ONNX 모델(Supertonic 3)**을 사용하므로 고사양 GPU나 인터넷이 필요 없고, 일반적인 교회 방송실 PC·맥북에서도 여유롭게 실행됩니다.

| 항목 | 최소 사양 | 권장 사양 (예배당 방송실 기준) |
|---|---|---|
| **운영체제 (OS)** | macOS 12 이상 (Apple Silicon)<br>Windows 10 (64-bit) | macOS 13+ (Apple Silicon M1 이상)<br>Windows 10 / 11 (64-bit) |
| **CPU** | 4코어 이상 64-bit CPU<br>(Intel i5 8세대 / Ryzen 5 3000급) | Apple M1 이상 또는<br>Intel i5 11세대 / Ryzen 5 5000 이상 |
| **GPU (그래픽카드)** | **불필요** (CPU 추론) | **불필요** (외장 GPU / CUDA 불필요) |
| **메모리 (RAM)** | 4 GB *(앱 단독 사용량 약 0.8~1.3 GB)* | **8 GB 이상** *(ProPresenter·PowerPoint·OBS 동시 실행 시 16 GB 권장)* |
| **저장 공간** | 1.5 GB 여유 공간 *(내장 AI 모델 약 387 MB 포함)* | 2 GB 이상 SSD 여유 공간 |
| **네트워크** | **불필요 (100% 오프라인)** | **불필요** *(API 키·구독 없음)* |
| **오디오 출력** | 내장 스피커 / 3.5mm 출력 | USB 오디오 인터페이스 또는 디지털 믹서 (PA 직결) |

> **방송실 운용 팁:**
> - 구형 PC에서는 **`고급 톤 → 품질`**을 **5단계(빠름)**로, Apple Silicon 맥이나 최신 PC에서는 **8단계(균형)** 또는 **12단계(고품질)**로 두셔도 3문장 선버퍼링 덕분에 끊김 없이 자연스럽게 재생됩니다.
> - Python, 별도 드라이버, 클라우드 로그인 없이 설치 파일만 열면 바로 사용할 수 있습니다.
> - 현재 GitHub Release의 macOS 파일은 Apple Silicon(`arm64`)용입니다. Intel Mac에서는 소스에서 `npm start`로 실행하거나 `x64` 빌드가 필요합니다.

## 다운로드

사전 빌드된 오프라인 설치 파일(macOS `.dmg`/`.zip`, Windows `.exe`/`.zip`, **Supertonic 3 ONNX** 음성 모델 내장)은 **[GitHub Releases](https://github.com/eisenjimmy/ShalomCast/releases)** 페이지에서 내려받을 수 있습니다.

> 릴리스 바이너리는 Git 저장소에 포함하지 않고 별도 Releases로만 배포합니다 (`release/`, `models/`는 gitignored).

## 빠른 시작 (개발자용)

방송실 처음 설정 안내는 **[docs/first-time-setup.md](docs/first-time-setup.md)**를 참고하세요.

```sh
git clone https://github.com/eisenjimmy/ShalomCast.git
cd ShalomCast
npm install
npm run download-model   # Supertone/supertonic-3 (~383 MB) 모델을 models/supertonic-3에 다운로드
npm start
```

### 검증 명령어

```sh
npm run check            # 메인·워커·서비스·렌더러·스크립트 구문 검사
npm run test:tts         # Supertonic 3로 한국어·한/영 혼용·영어 음성 합성 테스트
```

## 방송실 조작 및 단축키

| 동작 | 조작 / 단축키 |
|---|---|
| 재생 / 일시정지 / 이어듣기 | `재생` 버튼, `Cmd/Ctrl + Enter`, 또는 `Space` (입력창 외부) |
| 정지 | `정지` 버튼 또는 `Esc` |
| 스크립트 저장 | 자동 저장 지원, 또는 `Cmd/Ctrl + S` |
| 시작 위치 지정 | 프롬프터에서 원하는 단어 **클릭** |
| 해당 단어부터 즉시 재생 | 프롬프터에서 원하는 단어 **더블클릭** |
| 종료 위치 지정 (구간 재생) | 프롬프터에서 마지막 단어 **`Shift + 클릭`** |
| 속도 / 쉼 / 품질 조절 | 정지 후 `속도` (`0.65x`–`1.45x`), `문단 쉼`, `고급 톤`에서 조정 (방송 중 잠김) |
| 한 / 영 UI 언어 전환 | 상단 제목줄 **`한 / EN`** 버튼 |
| 예배당 믹서 출력 선택 | **`스피커`** 드롭다운 (**↻** 새로고침) |

## 패키징 (macOS & Windows)

두 플랫폼 모두 `models/supertonic-3/`를 `extraResources`로 내장하며, `onnxruntime-node` 네이티브 바이너리 호환성을 위해 `"asar": false`로 패키징합니다.

```sh
CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:dir   # macOS 언팩드 앱 테스트 빌드
npm run build:mac                                     # macOS .dmg 및 .zip (미서명 빌드 시 CSC_IDENTITY_AUTO_DISCOVERY=false 추가)
npm run build:win                                     # Windows x64 NSIS 설치 파일 및 .zip
npm run build:win:arm64                               # Windows ARM64 NSIS 설치 파일 및 .zip
```

> **macOS 참고:** `build/entitlements.mac.plist`에 JIT 및 라이브러리 검증 비활성화가 설정되어 있어 서명 빌드에서도 `onnxruntime-node`가 정상 동작합니다. 로컬 미서명 빌드 시 `@electron/osx-sign`의 `isbinaryfile`이 대용량 `.onnx` 스캔 중 `RangeError`를 내는 경우 `CSC_IDENTITY_AUTO_DISCOVERY=false`를 붙여 실행하세요.

## 개인정보 및 로컬 구조

- 계정 생성, 원격 분석, 텔레메트리, 클라우드 API 호출이 전혀 필요 없습니다.
- 내부 HTTP 서버는 `127.0.0.1:49160` 로컬 루프백에만 바인딩됩니다.
- 주간 스크립트와 설정은 OS 사용자 데이터 디렉터리 안에만 로컬 저장됩니다.
- 자세한 내용은 [SECURITY.md](SECURITY.md)를 참고하세요.

## 저장소 구조

```text
src/main.js                Electron 메인 프로세스, 프레임리스 창 상태, 파일 다이얼로그 IPC
src/preload.cjs            컨텍스트 격리 렌더러 브리지 (window.shalomCast)
src/service.js             로컬 HTTP API (127.0.0.1:49160), 스크립트 CRUD, 설정, TTS 라우팅
src/supertonic.js          Supertonic 3 ONNX 엔진, 한/영 정규화, 페이드 처리, 모델 다운로더
src/tts-worker.js          메인 프로세스를 막지 않는 직렬화 Worker 스레드
src/renderer/i18n.js       한국어 / 영어 전체 UI 문자열 테이블 (한 / EN 전환)
src/renderer/index.html    워크스페이스 UI, 프롬프터, 고급 톤 드로어, 모달
src/renderer/styles.css    차분한 다크 테마 및 1줄 가로 슬라이드 레일 스타일
src/renderer/segments.js   문단/문장 분리기, 토큰 오프셋 및 타이밍 가중치
src/renderer/chime.js      Web Audio 교회 종소리 합성 및 커스텀 차임벨 재생
src/renderer/app.js        AudioContext DSP/룸 잔향 플레이어, 선버퍼링 큐, 하이라이터
assets/readme/             README용 커스텀 SVG 그래픽
docs/first-time-setup.md   영어 / 한국어 방송실 초기 설정 가이드
scripts/                   모델 다운로더, 아이콘 생성기, TTS 검증 테스트
```

## 기여하기

기여를 환영합니다! PR을 보내시기 전에 [CONTRIBUTING.md](CONTRIBUTING.md)를 읽고 `npm run check`를 실행해 주세요.

## 라이선스 및 출처

- 애플리케이션 코드: **[MIT License](LICENSE)** — Copyright (c) 2026 Jimmy Park.
- 음성 모델 가중치: **[Supertone / Supertonic 3](https://huggingface.co/Supertone/supertonic-3)** (`models/supertonic-3/LICENSE`).
- 아키텍처 및 다크 스튜디오 UI 영감: **[Murmur AI](https://github.com/eisenjimmy/LiveAITranslate)**.
