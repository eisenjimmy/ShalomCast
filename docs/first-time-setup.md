# 방송실 설치 및 처음 설정 가이드 (v1.3.0)

이 문서는 교회 방송실에서 **ShalomCast v1.3.0**을 macOS(`.dmg`)와 Windows(`.exe`)에 설치하고 광고 방송 및 실시간 통역을 준비하는 순서를 정리한 안내서입니다.

---

## 한국어 가이드

### 1. 설치하기

설치 파일은 **[GitHub Releases](https://github.com/eisenjimmy/ShalomCast/releases)** 페이지에서 내려받습니다.

#### macOS (`.dmg`)
1. **Apple Silicon (M1–M4)**: `ShalomCast-1.3.0-mac-arm64.dmg` 파일을 내려받습니다.
2. `.dmg`를 열고 `ShalomCast`를 `Applications`(응용 프로그램) 폴더로 드래그합니다. *(`.dmg` 안에서 바로 실행하지 마세요.)*
3. 첫 실행 시 **`"ShalomCast" Not Opened`** (확인되지 않은 개발자) 창이 뜨면 **Move to Trash** 대신 **Done(완료)**을 누른 뒤, 아래 둘 중 하나로 1회만 허용합니다.
   - **설정에서 허용**: **시스템 설정(System Settings) → 개인정보 보호 및 보안(Privacy & Security)** 아래쪽에서 **확인 없이 열기(Open Anyway)** 클릭 → Mac 비밀번호 입력
   - **터미널 한 줄 (가장 빠름)**:
     ```sh
     xattr -dr com.apple.quarantine /Applications/ShalomCast.app && open /Applications/ShalomCast.app
     ```
4. 실시간 통역에서 마이크/믹서 입력을 쓰려면 권한 요청 창에서 **허용**을 선택합니다.

#### Windows (`.exe`)
1. `ShalomCast-1.3.0-win-x64.exe` 파일을 내려받습니다.
2. 설치 파일을 실행하고, Windows SmartScreen 경고가 뜨면 **추가 정보 → 실행**을 누릅니다.
3. 설치가 완료되면 바탕화면 또는 시작 메뉴에서 `ShalomCast`를 실행합니다.

### 2. 광고 방송 설정

![광고 방송 화면](../assets/screenshots/announcements.png)

1. 오디오 인터페이스나 USB 믹서를 연결한 뒤 상단 **스피커** 드롭다운(`↻` 새로고침)에서 예배당 PA 출력을 선택합니다.
2. 목소리(여성 5종: 미리암·라헬·한나·룻·드보라 / 남성 5종: 요셉·다윗·사무엘·바울·모세)를 고르고 **미리듣기**로 음량을 확인합니다.
3. 필요하면 **고급 톤**에서 음색 프리셋(기본, 따뜻한 아나운서, 또렷한 방송, 부드러운 예배당), 3밴드 EQ, **음량 일정 유지**를 조정합니다. (차임벨은 EQ를 거치지 않습니다.)
4. 왼쪽 **+ 새 원고** 또는 **불러오기**로 주보 광고를 붙여넣습니다. 항목 사이에 **빈 줄**을 넣으면 문단 쉼(기본 `0.5s`)이 자동으로 적용됩니다.
5. `QT=큐티`, `EM=이엠`, `VBS=브이비에스` 같은 약어 발음은 **설정 → 광고 방송 → 발음 사전**에 한 줄에 하나씩 입력합니다.
6. 프롬프터에 직접 입력하고 **재생**합니다. 원하는 **단어를 더블클릭**하면 그 위치부터 바로 재생되며, 드래그한 뒤 **선택한 부분 재생**을 눌러 특정 구간만 재생할 수 있습니다. 낭독할 다음 문장은 재생 중에도 수정할 수 있고, 읽고 있거나 이미 읽은 문장을 바꾸면 재생이 정지합니다.
7. **다른 PC의 OBS로 광고 오디오·자막 보내기**: 상단 **OBS 링크** 버튼을 눌러 주소(`http://<IP>:49161/announcements`)를 복사하고 OBS **브라우저 소스**에 추가한 뒤 **「OBS를 통해 오디오 제어」**를 체크합니다. 오디오만 받으려면 주소 뒤에 `?caption=0`을 붙이세요. Mac 스피커에서 소리를 끄려면 **스피커** 목록에서 **OBS 웹 송출만 (이 컴퓨터 음소거)**를 선택합니다.

### 3. 실시간 통역 설정 (한국어 → 영어)

![실시간 통역 화면](../assets/screenshots/live-translation.png)

1. **설정 → 실시간 통역 → 음성 인식**에서 한국어 위주면 **Moonshine**(약 66 MB), 영어 이름이나 문장을 섞어 말하면 **한영 혼용 · Whisper Turbo**(모델 약 574 MB)를 선택합니다.
2. **설치**가 보이면 눌러 설치합니다. Whisper 사용 시 추가 메모리가 필요하며 Apple Silicon의 Metal 가속을 권장합니다. CPU만 사용하는 PC는 리허설에서 지연 시간을 확인하세요.

![실시간 통역 설정](../assets/screenshots/settings-live.png)

3. **번역 방식**을 선택합니다.
   - **컴퓨터 내장 번역 (TranslateGemma)**: 인터넷 없이 무료로 번역합니다. 일반 노트북/Mac mini(16 GB+)는 **표준(4B, 약 2.3 GB)**, Mac Studio(32 GB+)는 **고품질(12B, 약 6.8 GB)**을 권장합니다.
   - **클라우드 번역 (API)**: 사양이 낮은 컴퓨터에서 사용합니다. API 키는 OS 키체인/DPAPI에 암호화 저장됩니다.
4. **교회 용어 및 인식 교정**에서 용어집에 `대강절=Advent`를, 자주 틀리는 한국어 표현은 인식 교정에 `상도 여러분=성도 여러분`처럼 넣고 **설정 저장**을 누릅니다. **번역 테스트**는 텍스트만 확인합니다. 실제 마이크로 영문 이름과 호실, 성경 장·절을 미리 읽어 보세요. 인식 결과가 의심스러워 송출을 보류한 문장은 방송실에서 확인 후 다시 말해야 합니다.
5. **성도 QR 송출**: 교회 Wi-Fi 내부에서는 바로 접속되며, **주보용 QR 저장**으로 PNG 이미지를 뽑을 수 있습니다. 외부(LTE/5G)에서도 같은 주소로 접속하려면 **설정 → 외부 접속**에 고정 도메인과 연결 토큰을 입력한 뒤 **외부 접속 켜기**를 누르세요. (예배 중이 아닐 때 대기 화면이 필요하면 [cloudflare-standby-worker.md](cloudflare-standby-worker.md)를 참고하세요.)
6. **예배 스크린 자막**: `예배 스크린 자막 링크 복사`로 복사한 `/subtitles` 주소를 OBS나 ProPresenter 브라우저 소스에 추가하면 배경 투명 자막으로 띄울 수 있습니다.

### 4. 성도 스마트폰 청취 안내

<p align="center">
  <img src="../assets/screenshots/mobile-listen.png" alt="성도 모바일 청취 화면" width="240">
</p>

- 성도는 주보 QR을 스캔해 별도 앱 설치 없이 바로 영어 자막을 볼 수 있습니다.
- 오른쪽 위 `영` / `한+영` 버튼으로 한국어 원문 표시 여부를 전환할 수 있습니다.
- **이어폰으로 듣기**를 누르면 자막과 동기화된 영어 음성이 재생됩니다. iPhone에서 화면을 끄고 들으려면 하단의 **백그라운드 오디오로 전환** 링크를 누르세요.

---

## English Setup Guide

### 1. Install

Download installers from **[GitHub Releases](https://github.com/eisenjimmy/ShalomCast/releases)**.

- **macOS (`.dmg`)**: Download `ShalomCast-1.3.0-mac-arm64.dmg` (Apple Silicon M1–M4), and drag `ShalomCast` to **Applications** (do not launch from inside the `.dmg`). If macOS shows **`"ShalomCast" Not Opened`**, click **Done** (not *Move to Trash*), then allow it once via **System Settings → Privacy & Security → Open Anyway**, or run:
  ```sh
  xattr -dr com.apple.quarantine /Applications/ShalomCast.app && open /Applications/ShalomCast.app
  ```
- **Windows (`.exe`)**: Download `ShalomCast-1.3.0-win-x64.exe` and run it. If SmartScreen shows a warning, click **More info → Run anyway**.

### 2. Announcements Setup

1. Pick your audio interface or mixer under the **Speaker** dropdown (`↻` to refresh).
2. Choose one of the 10 bundled Supertonic 3 voices and click **Preview**. Adjust **Tone & FX** presets, 3-band EQ, or Broadcast Leveler as needed (chimes bypass voice EQ).
3. Add announcements in **+ New** or **Import** `.txt`/`.md`. Leave blank lines between announcements for paragraph pauses (`0.5s` default).
4. Add acronym overrides (`QT=큐티`, `EM=이엠`) under **Settings → Announcements → Pronunciation Dictionary**.
5. Type directly in the prompter. **Double-click any word** to play immediately from that point, or drag to select a passage and click **Play selection**. You may edit upcoming sentences during playback. Changing the current or a previous sentence stops playback.
6. **Send announcement audio & captions to OBS on another PC**: Click **OBS Link** in the toolbar to copy `http://<IP>:49161/announcements`, add it as a Browser Source in OBS, and enable **Control audio via OBS**. Append `?caption=0` for audio only, and select **OBS Web Output Only (Mute Local)** under **Speaker** to silence the host Mac.

### 3. Live Korean-to-English Translation Setup

1. Open **Settings → Live Translation → Speech recognition**. Choose Moonshine (~66 MB) for Korean or **Korean + English · Whisper Turbo** (~574 MB) for mixed speech. Click **Install** if prompted. Allow extra memory for Whisper. Apple Silicon with Metal is recommended. Check latency on CPU-only PCs.
2. Open **Settings → Live Translation** and select either **Offline (TranslateGemma 4B/12B)** or **Cloud (OpenAI-compatible API)**.
3. Add church terms (`대강절=Advent`) and optional corrections (`상도 여러분=성도 여러분`), then save settings. The text test checks translation only. Rehearse names, room numbers and scripture references through the microphone. Repeat any phrase flagged as skipped in the booth after checking the number.
4. Save the printable PNG with **Save Bulletin QR**. For permanent remote access outside church Wi-Fi, connect a Cloudflare Tunnel domain and token under **Settings → Sharing**. See [cloudflare-standby-worker.md](cloudflare-standby-worker.md) for an optional off-air standby page.
5. Copy the `/subtitles` URL to OBS or ProPresenter for transparent screen captions.
