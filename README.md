<p align="center">
  <img src="build/icon.png" width="84" alt="ShalomCast">
</p>

<h1 align="center">ShalomCast</h1>

<p align="center">
  교회 방송실에서 주일 예배 광고 낭독과 한국어 설교의 실시간 영어 통역을 한 앱에서 처리하는 macOS·Windows 데스크톱 프로그램입니다.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-18181b.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-18181b.svg" alt="macOS and Windows">
  <img src="https://img.shields.io/badge/TTS-Supertonic%203%20ONNX-18181b.svg" alt="Supertonic 3 ONNX">
  <img src="https://img.shields.io/badge/Electron-33-18181b.svg" alt="Electron 33">
</p>

<p align="center">
  <strong>한국어</strong> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="#화면-미리보기">화면 미리보기</a> ·
  <a href="#주요-기능">주요 기능</a> ·
  <a href="#시스템-요구-사양">시스템 요구 사양</a> ·
  <a href="#다운로드-및-설치-방법">설치 방법</a> ·
  <a href="#개발-환경-실행">개발 환경 실행</a> ·
  <a href="#방송실-조작과-단축키">조작과 단축키</a> ·
  <a href="docs/first-time-setup.md">방송실 설정 가이드</a>
</p>

---

## 소개

영상 촬영 없이 주보 광고만 깔끔하게 읽어주고 싶거나, 한국어 예배를 영어권 성도가 스마트폰으로 바로 들을 수 있게 하고 싶은 교회를 위해 만들었습니다. 광고 방송은 인터넷이나 별도 구독료 없이 내장된 Supertonic 3 ONNX 모델로 앱 안에서 바로 재생되며, 실시간 통역은 오프라인 로컬 번역(TranslateGemma)과 클라우드 API 중 교회 환경에 맞는 방식을 선택할 수 있습니다.

## 화면 미리보기

### 광고 방송 (원고 편집기 · 실시간 프롬프터)

<p align="center">
  <img src="assets/screenshots/announcements.png" alt="ShalomCast 광고 방송 화면" width="100%">
</p>

### 실시간 통역 (성도 QR 송출 · 모니터) 및 모바일 청취 화면

| 데스크톱 통역 모니터 | 성도 스마트폰 청취 페이지 (한국어 기본) |
| :---: | :---: |
| <img src="assets/screenshots/live-translation.png" alt="ShalomCast 실시간 통역 모니터" width="100%"> | <img src="assets/screenshots/mobile-listen.png" alt="ShalomCast 모바일 청취 화면" width="240"> |

## 주요 기능

### 광고 방송

- **내장 오프라인 AI 음성 (Supertonic 3 ONNX, 44.1 kHz)**: 여성 5종(미리암, 라헬, 한나, 룻, 드보라)과 남성 5종(요셉, 다윗, 사무엘, 바울, 모세) 총 10가지 목소리를 GPU 없이 CPU에서 실행합니다.
- **한/영 자동 인식과 발음 사전**: 문장별로 한국어와 영어를 구분하고 `※`, `①`–`⑩`, `☎` 같은 주보 기호를 정리해 읽습니다. `QT=큐티`, `EM=이엠` 같은 약어는 화면 글자를 바꾸지 않고 발음만 지정할 수 있습니다.
- **원고 편집기와 실시간 프롬프터**: 나란히, 편집, 프롬프터 보기를 전환하고 글자 크기를 조절할 수 있습니다. 재생 중인 문장과 단어가 실제 음성 구간에 맞춰 하이라이트되며, 단어를 클릭해 시작 위치를 잡고 더블클릭하면 바로 재생됩니다. `Shift+클릭`으로 종료 지점을 정할 수 있습니다.
- **방송 안전 잠금과 음색 조절**: 재생 중에는 속도(`0.65x`–`1.45x`), 문단 쉼(기본 `0.5s`), 문장 쉼, 품질 설정이 잠겨 음성이 중간에 변하지 않습니다. 3문장 선버퍼링으로 다음 문장을 미리 준비하고, 고급 톤 패널에서 4가지 프리셋(기본, 따뜻한 아나운서, 또렷한 방송, 부드러운 예배당), 3밴드 EQ, 음량 일정 유지, 짧은 룸 잔향을 조절할 수 있습니다.
- **차임벨과 PA 출력 지정**: 내장 종소리(성전 종소리, 웨스트민스터, 부드러운 종료 종소리)나 직접 올린 WAV/MP3 파일을 시작·종료음으로 쓸 수 있습니다. `스피커` 드롭다운에서 예배당 믹서나 오디오 인터페이스를 직접 고르면 되며, 차임벨은 음성 EQ와 컴프레서를 거치지 않습니다.
- **주간 스크립트 관리**: 자동 저장, 검색, 복제, 삭제, `.txt`/`.md` 파일 불러오기와 내보내기를 지원합니다. 상단 `한 / EN` 버튼으로 앱 메뉴 언어도 전환할 수 있습니다.

### 실시간 예배 통역 (한국어 → 영어)

- **한국어 음성 인식 (로컬 ONNX)**: 앱 안에서 1회 내려받는 Silero VAD + Moonshine Korean ONNX(약 66 MB)로 마이크나 믹서 입력을 문장 단위로 끊어 인식합니다. 짧은 발화에서 생기던 `audiotext` 오인식 억제와 반복 문장 절단, 무음 게이트가 적용되어 있습니다.
- **두 가지 번역 방식**:
  - **오프라인 로컬 번역 (TranslateGemma)**: 인터넷과 API 비용 없이 이 컴퓨터에서 직접 번역합니다. 표준 `4B`(약 2.3 GB)와 고품질 `12B`(약 6.8 GB) 중 사양에 맞게 내려받으며, 내부 `llama-server`는 앱이 자동으로 실행하고 종료합니다.
  - **클라우드 번역 (OpenAI 호환 API)**: 기존 PC 사양이 낮을 때 사용할 수 있습니다. API 키는 OS 키체인(macOS) 또는 DPAPI(Windows)로 암호화 저장됩니다.
- **교회·성경 용어집과 지연 보정**: `대강절=Advent`, `권사님=Senior Deaconess` 같은 표현을 용어집에 등록할 수 있습니다. 설교 속도가 빨라져 큐가 밀리면 재생 속도를 자동으로 올리고, 너무 오래된 문장은 건너뛰어 실시간과 벌어지지 않게 맞춥니다.
- **성도 스마트폰 청취 페이지**: 주보 인쇄용 QR 코드를 PNG로 저장할 수 있습니다. 교회 Wi-Fi 내부 송출은 기본으로 열리며, 고정 도메인이 있으면 Cloudflare Tunnel을 연결해 외부에서도 같은 주소로 접속할 수 있습니다([docs/cloudflare-standby-worker.md](docs/cloudflare-standby-worker.md)). 청취 페이지는 한국어 UI가 기본이며, 영어 자막과 `한+영` 전환, 단어별 하이라이트, iPhone 무음 스위치 상태에서도 재생되는 자막 동기화 오디오, 화면을 끄고 듣는 백그라운드 오디오(HLS) 전환을 지원합니다.
- **스크린 자막과 방송실 송출**: `/subtitles` 주소로 배경 투명 자막 오버레이를 열어 OBS나 ProPresenter 브라우저 소스로 올릴 수 있습니다. 필요한 경우 `예배당 송출` 토글로 지정한 스피커나 송출 장치에 영어 음성을 따로 내보낼 수 있습니다.

## 시스템 요구 사양

사용하는 기능에 따라 권장 사양이 다릅니다.

| 구분 | OS | CPU | GPU | 메모리 (RAM) | 저장 공간 | 네트워크 / 오디오 |
|---|---|---|---|---|---|---|
| **광고 방송 전용** | macOS 12+ (Apple Silicon)<br>Windows 10/11 (64-bit) | 최소: 4코어 (i5 8세대 / Ryzen 5 3000급)<br>권장: M1+ / i5 11세대+ / Ryzen 5 5000+ | 불필요 | 최소: 4 GB<br>권장: 8 GB+ *(ProPresenter·OBS 동시 실행 시 16 GB)* | 1.5 GB 여유 *(음성 모델 ~387 MB 포함)* | 인터넷 불필요<br>USB 오디오 인터페이스 또는 믹서 출력 권장 |
| **실시간 통역 (클라우드 번역)** | macOS 12+ (Apple Silicon)<br>Windows 10/11 (64-bit) | 4코어 이상 (M1+ / i5 11세대+ / Ryzen 5 5000+) | 불필요 | 8 GB 이상 *(영상 송출 앱 병행 시 16 GB)* | 2 GB 이상 SSD | 안정적인 인터넷<br>믹서/USB 오디오 입력 권장 |
| **실시간 통역 (오프라인 4B 표준)** | macOS 13+ (Apple Silicon)<br>Windows 10/11 (64-bit) | Apple M1+ 또는 동급 멀티코어 CPU | 선택 *(외장 GPU 시 더 빠름)* | **16 GB 이상** | 5 GB 이상 SSD *(번역 모델 ~2.3 GB 포함)* | 인터넷 불필요 *(외부 QR 송출 시 필요)* |
| **실시간 통역 (오프라인 12B 고품질)** | macOS 13+ (Apple Silicon)<br>Windows 10/11 (64-bit) | Apple M1 Pro/Max/Ultra+ *(Mac Studio 권장)* | PC는 VRAM 12 GB+ 권장 | **32 GB 이상** | 10 GB 이상 SSD *(번역 모델 ~6.8 GB 포함)* | 인터넷 불필요 *(외부 QR 송출 시 필요)* |

운용 참고사항:

- 광고 방송 단독으로 쓸 때 구형 PC라면 `고급 톤 → 품질`을 `5단계(빠름)`로 낮추면 한결 여유롭습니다.
- 현재 사전 빌드된 macOS 릴리스는 Apple Silicon(`arm64`) 기준입니다. Intel Mac에서는 소스에서 `npm start`로 실행하거나 `x64`로 직접 빌드해야 합니다.
- 인쇄용 주보 QR 코드에는 실행할 때마다 바뀌는 임시 링크 대신, 고정 도메인을 연결한 Cloudflare Tunnel 주소를 사용하세요.

## 다운로드 및 설치 방법

설치 파일은 **[GitHub Releases](https://github.com/eisenjimmy/ShalomCast/releases)**에서 받을 수 있습니다. 기본 음성 모델(`Supertonic 3 ONNX`)이 설치 파일 안에 포함되어 있어 추가 설치 없이 광고 방송을 바로 사용할 수 있습니다. (`release/`, `models/` 폴더는 Git 저장소에 올리지 않습니다.)

### macOS 설치 (`.dmg`)

1. Releases 페이지에서 `ShalomCast-1.1.0-mac-arm64.dmg` 파일을 내려받습니다. (Intel Mac은 아래 개발 환경 실행 참고)
2. `.dmg` 파일을 열고 `ShalomCast` 아이콘을 `Applications`(응용 프로그램) 폴더로 끌어다 놓습니다.
3. 처음 실행할 때 미서명 앱 경고가 뜨면 `Applications` 폴더에서 `ShalomCast`를 **우클릭 → 열기 → 열기**로 실행합니다. 그래도 차단되면 **시스템 설정 → 개인정보 보호 및 보안** 하단에서 **확인 없이 열기**를 누릅니다.
4. 실시간 통역을 사용할 때는 처음 마이크 권한 팝업이 뜨면 **허용**을 누릅니다.

### Windows 설치 (`.exe`)

1. Releases 페이지에서 `ShalomCast-1.1.0-win-x64.exe` 파일을 내려받습니다.
2. 설치 파일을 실행합니다. Windows SmartScreen 파란 경고 창이 뜨면 **추가 정보 → 실행**을 누릅니다.
3. 설치 마법사가 끝나면 바탕화면이나 시작 메뉴에서 `ShalomCast`를 실행합니다.
4. USB 오디오 인터페이스나 믹서 입력을 연결한 경우 앱 내 **스피커** / **마이크** 목록에서 `↻` 버튼을 눌러 장치를 선택합니다.

### 실시간 통역 초기 설정 (선택 사항, 1회)

앱 하단 **설정 → 실시간 통역** 탭에서 아래 항목만 한 번 설정하면 됩니다.

<p align="center">
  <img src="assets/screenshots/settings-live.png" alt="ShalomCast 환경 설정 - 실시간 통역" width="720">
</p>

1. `실시간 통역` 탭 상단 배너에서 한국어 음성인식 팩(약 66 MB)을 1회 내려받습니다.
2. 번역 방식에서 **컴퓨터 내장 번역 (TranslateGemma 4B / 12B)** 또는 **클라우드 번역 (API)**을 선택합니다.
3. 외부 접속이나 주보 인쇄용 QR 코드가 필요하면 **외부 접속 / 주보 QR (Cloudflare)** 항목에 고정 주소와 연결 토큰을 입력합니다. 자세한 설정은 **[docs/first-time-setup.md](docs/first-time-setup.md)**를 참고하세요.

## 개발 환경 실행

처음 방송실에 세팅하는 절차는 **[docs/first-time-setup.md](docs/first-time-setup.md)**에 정리해 두었습니다.

```sh
git clone https://github.com/eisenjimmy/ShalomCast.git
cd ShalomCast
npm install
npm run download-model   # models/supertonic-3에 Supertonic 3 (~383 MB) 다운로드
npm start
```

검증 명령어:

```sh
npm run check            # 메인, 워커, 서비스, 실시간 통역, 렌더러, 스크립트 구문 검사
npm run test:tts         # Supertonic 3 한국어/혼용/영어 합성 테스트
```

## 방송실 조작과 단축키

| 동작 | 조작 / 단축키 |
|---|---|
| 재생 / 일시정지 / 이어듣기 | `재생` 버튼, `Cmd/Ctrl + Enter`, 또는 `Space` (입력창 밖) |
| 정지 | `정지` 버튼 또는 `Esc` |
| 원고 저장 | 자동 저장 또는 `Cmd/Ctrl + S` |
| 시작 위치 지정 | 프롬프터에서 원하는 단어 클릭 |
| 해당 단어부터 바로 재생 | 프롬프터에서 원하는 단어 더블클릭 |
| 종료 위치 지정 (구간 재생) | 프롬프터에서 마지막 단어 `Shift + 클릭` |
| 속도 / 쉼 / 품질 변경 | 정지 후 조절 (재생 중 자동 잠금) |
| 앱 메뉴 한/영 전환 | 상단 제목줄 `한 / EN` 버튼 |
| PA 믹서 출력 선택 | `스피커` 드롭다운 (`↻` 새로고침) |

## 패키징

두 플랫폼 모두 `models/supertonic-3/`를 `extraResources`로 포함하고, `onnxruntime-node` 네이티브 모듈 로딩 안정성을 위해 `"asar": false`로 패키징합니다.

```sh
CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:dir   # macOS 미서명 디렉터리 빌드 테스트
npm run build:mac                                     # macOS .dmg, .zip
npm run build:win                                     # Windows x64 NSIS 설치 파일, .zip
npm run build:win:arm64                               # Windows ARM64 NSIS 설치 파일, .zip
```

로컬에서 미서명 macOS 빌드를 돌릴 때 `@electron/osx-sign`의 `isbinaryfile`이 대용량 `.onnx` 스캔 중 오류를 내면 `CSC_IDENTITY_AUTO_DISCOVERY=false`를 붙여 실행하세요. 서명 빌드용 권한은 `build/entitlements.mac.plist`에 설정되어 있습니다.

## 개인정보와 보안

- 계정, 원격 분석, 텔레메트리 없이 동작합니다.
- 제어용 HTTP 서버는 `127.0.0.1:49160` 로컬 루프백에만 열리고, 성도 청취 페이지 서버는 `49161` 포트에서 별도로 동작합니다.
- API 키와 Cloudflare 연결 토큰은 평문 `settings.json`에 저장하지 않고 OS 키체인(macOS) / DPAPI(Windows)에 암호화 저장합니다.
- 자세한 정책은 [SECURITY.md](SECURITY.md)를 확인하세요.

## 저장소 구조

```text
src/main.js                         Electron 메인 프로세스, 창 상태, IPC
src/preload.cjs                     컨텍스트 격리 브리지 (window.shalomCast)
src/secrets.js                      OS 키체인/DPAPI 기반 시크릿 저장소
src/service.js                      로컬 HTTP API (127.0.0.1:49160), 스크립트 CRUD, TTS 라우팅
src/supertonic.js                   Supertonic 3 ONNX 엔진, 한/영 정규화, 페이드 처리
src/tts-worker.js                   비동기 TTS Worker 스레드
src/live/pipeline.js                실시간 통역 파이프라인 (VAD → 번역 → TTS → 송출)
src/live/stt-worker.js              Silero VAD + Moonshine Korean ONNX 워커
src/live/stt-client.js              STT 워커 클라이언트
src/live/translator.js              TranslateGemma 로컬 / OpenAI 호환 API 번역기
src/live/local-llama-manager.js     내장 llama-server 수명 주기 관리
src/live/asset-manager.js           음성인식 팩·번역 팩·cloudflared 다운로더
src/live/hls-broadcaster.js         HLS 세그먼트 및 MP3 스트림 송출기
src/live/listener-server.js         성도 청취 페이지, 자막 오버레이, SSE 및 /feed 서버 (49161)
src/live/tunnel-manager.js          Cloudflare Tunnel 관리
src/live/public/listen.html         모바일 성도 청취 페이지 (한국어 기본)
src/live/public/subtitles.html      OBS / ProPresenter용 투명 자막 오버레이
src/renderer/app.js                 광고 재생 DSP/선버퍼링 플레이어 및 하이라이터
src/renderer/live-view.js           실시간 통역 탭 컨트롤러 및 마이크 캡처
src/renderer/pcm-worklet.js         16 kHz PCM AudioWorklet
src/renderer/chime.js               Web Audio 차임벨 합성 및 커스텀 파일 재생
src/renderer/segments.js            문단/문장 분리 및 타이밍 가중치 계산
src/renderer/i18n.js                한/영 UI 문자열 테이블
src/renderer/index.html             메인 창 마크업
src/renderer/styles.css             보더리스 다크 모노톤 스타일
docs/first-time-setup.md            방송실 초기 설정 가이드
docs/cloudflare-standby-worker.md   Cloudflare 대기 화면 워커 안내
scripts/                            모델 다운로더, 아이콘 생성, TTS 테스트, 대기 워커
```

## 기여

이슈 제보와 PR을 환영합니다. 기여 전 [CONTRIBUTING.md](CONTRIBUTING.md)를 읽고 `npm run check`를 실행해 주세요.

## 라이선스 및 출처

- 애플리케이션 코드: [MIT License](LICENSE) (Copyright (c) 2026 Jimmy Park)
- 기본 음성 모델: [Supertone / Supertonic 3](https://huggingface.co/Supertone/supertonic-3) (`models/supertonic-3/LICENSE`)
- 아키텍처 참고: [Murmur AI](https://github.com/eisenjimmy/LiveAITranslate)
