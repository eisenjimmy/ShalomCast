# First-Time Sound Booth Setup / 처음 설정 가이드

This guide walks your church media/sound team through setting up the app for Sunday service announcements.

---

## English Guide

### 1. Run the App

**From source (developers):**
```sh
npm install
npm run download-model
npm start
```

**From a packaged release (church booth volunteers):**
- **macOS:** Open the `.dmg` and drag the app into `Applications`. On first launch of an unsigned build, right-click → **Open**.
- **Windows:** Run the `.exe` installer (or extract the `.zip`).

Wait a moment until the titlebar pill turns green: **`Supertonic 3 · 준비됨 (오프라인)`** (or **`Supertonic 3 · Ready (Offline)`** after toggling **`한 / EN`** in the top-right corner).

### 2. Route Audio to Your Sanctuary PA

1. Connect your audio interface, USB mixer, or DI box before starting (or click the **↻** refresh button afterward).
2. In the top transport bar, pick your sanctuary mixer channel under **`Speaker` / `스피커`**.
3. Click **`Preview` / `미리듣기`** next to the voice selector to verify level on the soundboard before service.
4. Optional: click **`Tone & FX` / `고급 톤`** to pick an EQ preset (*Warm Host*, *Broadcast*, *Soft Chapel*) or enable **Broadcast Leveler** (chimes bypass voice EQ/compression).

### 3. Prepare Sunday Announcements

1. Click **`+ New`** in the **`Weekly Scripts` / `주간 스크립트`** sidebar (or **`Import` / `불러오기`** a `.txt` / `.md` bulletin file).
2. Paste your announcements into the **Script Editor**. Leave a **blank line** between separate announcements so the app inserts a clean pause gap (`Pause Gap`: `0.5s` default).
3. Click **`Settings` → `Pronunciation Dictionary`** to fix acronyms or names without changing the displayed text (one `KEY=VALUE` per line):
   ```text
   QT=큐티
   EM=이엠
   KM=케이엠
   VBS=브이비에스
   ```

### 4. Configure Chimes

1. Open **`Settings` → `Church Chime Bells`**.
2. Choose built-in **Sanctuary Bell (C-E-G)**, **Westminster Chime**, or upload your own `.wav`/`.mp3` chime.
3. Click **`test`** to balance chime volume against the AI voice.
4. Toggle **`chime`** in the top bar anytime.

### 5. Rehearse & Go Live

- Click **`Play`** (or press `Cmd/Ctrl + Enter`) to start from the beginning with the intro chime.
- **Click** any word in the Live Prompter to set a start point, **double-click** to jump straight into reading from that word, or **`Shift + Click`** a later word to stop after a specific announcement.
- Use **`Pause` / `Resume`** for live interruptions. To adjust **`Speed`** (`0.65x`–`1.45x`), **`Pause Gap`**, **`Sentence Gap`**, or **`Quality`**, press **`Stop`** first — these controls lock during active playback so voices never warp mid-service. EQ presets and voice level in **`Tone & FX`** can be auditioned live.

---

## 한국어 설정 가이드

1. **음성 엔진 준비**: 상단 상태 표시가 초록색 **`Supertonic 3 · 준비됨 (오프라인)`**으로 바뀌면 인터넷 연결 없이도 바로 사용할 수 있습니다. (오른쪽 위 **`한 / EN`** 버튼으로 UI 언어를 전환할 수 있습니다.)
2. **예배당 PA 출력 연결**: 상단 **`스피커`**에서 오디오 인터페이스/믹서 채널을 선택하고, 목소리 옆 **`미리듣기`** 버튼으로 음량을 미리 확인합니다.
3. **고급 톤(선택 사항)**: 상단 **`고급 톤`**에서 음색 프리셋(`따뜻한 아나운서`, `또렷한 방송`, `부드러운 예배당`), 3밴드 EQ, `음량 일정 유지`를 예배당 음향에 맞게 조정할 수 있습니다. (차임벨은 EQ/컴프레서를 거치지 않습니다.)
4. **주간 광고 작성**: 왼쪽 **`+ 새 원고`** 또는 **`불러오기`**로 광고를 불러온 뒤, 항목 사이에 **빈 줄**을 넣으면 설정한 쉼 시간(기본 `0.5s`)이 자동으로 들어갑니다.
5. **발음 사전 설정**: **`설정` → `발음 사전`**에 `QT=큐티`, `EM=이엠`, `VBS=브이비에스`처럼 입력하면 화면 글자는 유지하고 읽을 때만 자연스럽게 발음합니다.
6. **차임벨 확인**: **`설정` → `예배 광고 시작 / 종료 차임벨`**에서 내장 종소리 또는 교회 전용 WAV/MP3 파일을 선택하고 **`미리듣기`**로 밸런스를 맞춥니다.
7. **실전 재생 팁**:
   - 프롬프터에서 단어 **클릭** = 시작 위치 지정, **더블클릭** = 즉시 그 단어부터 재생, **`Shift + 클릭`** = 종료 위치 지정.
   - 방송 중 **`일시정지` / `이어듣기`**로 문장 중간에서도 정확히 멈추고 이어 읽을 수 있습니다. 속도·문단 쉼·문장 쉼·품질은 방송 중 안전하게 잠기므로 정지 후 조정하세요.
8. **내장 오프라인 보이스 (Supertonic 3, 추가 용량 0 MB)**:
   - 실제 음색이 구분되는 기본 10종(`F2` 높은 여성 ~ `F5` 깊은 여성, `M1` 밝은 남성 ~ `M5` 가장 깊은 저음 남성)을 별도 설정 없이 바로 사용할 수 있습니다.
