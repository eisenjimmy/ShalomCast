import {
  estimateScriptDurationSec,
  formatDurationClock,
  findPositionForCharOffset,
  parseScriptToSegments,
  sliceSegmentTokens,
} from "./segments.js";
import { ChimePlayer } from "./chime.js";
import { t } from "./i18n.js";
import { createLiveViewController } from "./live-view.js";

const bridge = window.shalomCast || null;
const LOOKAHEAD = 3;

const el = {
  statusDot: document.getElementById("statusDot"),
  engineBadge: document.getElementById("engineBadge"),
  uiLangButton: document.getElementById("uiLangButton"),
  minimizeButton: document.getElementById("minimizeButton"),
  maximizeButton: document.getElementById("maximizeButton"),
  closeButton: document.getElementById("closeButton"),

  prevButton: document.getElementById("prevButton"),
  playPauseButton: document.getElementById("playPauseButton"),
  playPauseIcon: document.getElementById("playPauseIcon"),
  playPauseLabel: document.getElementById("playPauseLabel"),
  stopButton: document.getElementById("stopButton"),
  nextButton: document.getElementById("nextButton"),

  voiceSelect: document.getElementById("voiceSelect"),
  previewVoiceButton: document.getElementById("previewVoiceButton"),
  languageSelect: document.getElementById("languageSelect"),
  speedField: document.getElementById("speedField"),
  speedLockBadge: document.getElementById("speedLockBadge"),
  speedDownButton: document.getElementById("speedDownButton"),
  speedSlider: document.getElementById("speedSlider"),
  speedUpButton: document.getElementById("speedUpButton"),
  speedValue: document.getElementById("speedValue"),
  pauseField: document.getElementById("pauseField"),
  pauseLockBadge: document.getElementById("pauseLockBadge"),
  pauseGapSelect: document.getElementById("pauseGapSelect"),
  outputDeviceSelect: document.getElementById("outputDeviceSelect"),
  refreshDevicesButton: document.getElementById("refreshDevicesButton"),
  chimeToggle: document.getElementById("chimeToggle"),
  voiceControlsToggle: document.getElementById("voiceControlsToggle"),
  toneActiveDot: document.getElementById("toneActiveDot"),
  voiceControlsDrawer: document.getElementById("voiceControlsDrawer"),
  tonePresetButtons: Array.from(document.querySelectorAll(".voice-drawer button[data-tone]")),
  compressorToggle: document.getElementById("compressorToggle"),
  sentenceGapField: document.getElementById("sentenceGapField"),
  sentenceGapLockBadge: document.getElementById("sentenceGapLockBadge"),
  sentenceGapSelect: document.getElementById("sentenceGapSelect"),
  drawerTotalStep: document.getElementById("drawerTotalStep"),
  resetToneButton: document.getElementById("resetToneButton"),
  eqBassSlider: document.getElementById("eqBassSlider"),
  eqBassValue: document.getElementById("eqBassValue"),
  eqMidSlider: document.getElementById("eqMidSlider"),
  eqMidValue: document.getElementById("eqMidValue"),
  eqTrebleSlider: document.getElementById("eqTrebleSlider"),
  eqTrebleValue: document.getElementById("eqTrebleValue"),
  voiceGainSlider: document.getElementById("voiceGainSlider"),
  voiceGainValue: document.getElementById("voiceGainValue"),

  scriptsSidebar: document.getElementById("scriptsSidebar"),
  newScriptButton: document.getElementById("newScriptButton"),
  importScriptButton: document.getElementById("importScriptButton"),
  scriptSearchInput: document.getElementById("scriptSearchInput"),
  scriptsList: document.getElementById("scriptsList"),

  scriptTitleInput: document.getElementById("scriptTitleInput"),
  scriptDateInput: document.getElementById("scriptDateInput"),
  saveStateLabel: document.getElementById("saveStateLabel"),
  rangeChip: document.getElementById("rangeChip"),
  rangeChipText: document.getElementById("rangeChipText"),
  clearRangeButton: document.getElementById("clearRangeButton"),
  fontDownButton: document.getElementById("fontDownButton"),
  fontUpButton: document.getElementById("fontUpButton"),
  exportScriptButton: document.getElementById("exportScriptButton"),
  copyObsAnnouncementsButton: document.getElementById("copyObsAnnouncementsButton"),

  playSelection: document.getElementById("playSelection"),
  scriptTextarea: document.getElementById("scriptTextarea"),
  prompterHint: document.getElementById("prompterHint"),
  prompterScroll: document.getElementById("prompterScroll"),
  prompterContent: document.getElementById("prompterContent"),

  progressFill: document.getElementById("progressFill"),
  progressLabel: document.getElementById("progressLabel"),
  durationLabel: document.getElementById("durationLabel"),
  bufferLabel: document.getElementById("bufferLabel"),
  levelBar: document.getElementById("levelBar"),
  settingsButton: document.getElementById("settingsButton"),
  aboutButton: document.getElementById("aboutButton"),

  settingsModal: document.getElementById("settingsModal"),
  settingsCloseButton: document.getElementById("settingsCloseButton"),
  settingsTabBtnAnnouncements: document.getElementById("settingsTabBtnAnnouncements"),
  settingsTabBtnLive: document.getElementById("settingsTabBtnLive"),
  settingsTabAnnouncements: document.getElementById("settingsTabAnnouncements"),
  settingsTabLive: document.getElementById("settingsTabLive"),
  modelStatusBadge: document.getElementById("modelStatusBadge"),
  settingsTotalStep: document.getElementById("settingsTotalStep"),
  supertonicModelBox: document.getElementById("supertonicModelBox"),
  modelPathText: document.getElementById("modelPathText"),
  downloadModelButton: document.getElementById("downloadModelButton"),
  modelProgressWrap: document.getElementById("modelProgressWrap"),
  modelProgressBar: document.getElementById("modelProgressBar"),
  modelProgressText: document.getElementById("modelProgressText"),
  settingsChimeIntro: document.getElementById("settingsChimeIntro"),
  settingsChimeOutro: document.getElementById("settingsChimeOutro"),
  testIntroChimeButton: document.getElementById("testIntroChimeButton"),
  testOutroChimeButton: document.getElementById("testOutroChimeButton"),
  settingsCustomIntroPath: document.getElementById("settingsCustomIntroPath"),
  settingsCustomOutroPath: document.getElementById("settingsCustomOutroPath"),
  pickIntroChimeButton: document.getElementById("pickIntroChimeButton"),
  pickOutroChimeButton: document.getElementById("pickOutroChimeButton"),
  settingsChimeVolume: document.getElementById("settingsChimeVolume"),
  chimeVolumeValue: document.getElementById("chimeVolumeValue"),
  settingsPronunciationMap: document.getElementById("settingsPronunciationMap"),
  settingsMessage: document.getElementById("settingsMessage"),
  settingsSaveButton: document.getElementById("settingsSaveButton"),

  aboutModal: document.getElementById("aboutModal"),
  aboutCloseButton: document.getElementById("aboutCloseButton"),
  aboutVersion: document.getElementById("aboutVersion"),

  toast: document.getElementById("toast"),
};

const state = {
  settings: null,
  status: null,
  scripts: [],
  activeScriptId: null,
  parsed: { paragraphs: [], segments: [] },
  statusPollTimer: null,
  toastTimer: null,
  searchQuery: "",
  uiLocale: "ko",
  hintKey: "hintReady",
  hintVars: {},
  saveStateKey: "saved",

  // User-selected start/end marker in prompter
  startPos: null, // { segmentIndex, tokenIndex }
  endPos: null,   // { segmentIndex, tokenIndex } | null

  // DOM lookup maps for fast highlight updates
  sentenceEls: new Map(),
  wordEls: new Map(), // `${segIdx}:${tokIdx}` -> span
  activeSentenceEl: null,
  activeWordEl: null,
  lastWordKey: "",
};

const chimePlayer = new ChimePlayer();

function tr(key, vars = {}) {
  return t(state.uiLocale, key, vars);
}

function setPrompterHint(key, vars = {}) {
  state.hintKey = key;
  state.hintVars = vars;
  if (el.prompterHint) el.prompterHint.textContent = tr(key, vars);
}

function setSaveState(key) {
  state.saveStateKey = key;
  el.saveStateLabel.textContent = tr(key);
  el.saveStateLabel.hidden = key === "saved";
  el.saveStateLabel.classList.toggle("dirty", key === "saving");
}

function applyUiLocale(locale) {
  state.uiLocale = locale === "en" ? "en" : "ko";
  document.documentElement.lang = state.uiLocale;
  el.scriptTextarea.setAttribute("aria-label", tr("editorPlaceholder"));
  el.uiLangButton.textContent = state.uiLocale === "ko" ? "한 / EN" : "EN / 한";

  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = tr(node.dataset.i18n);
  }
  for (const node of document.querySelectorAll("[data-i18n-placeholder]")) {
    node.placeholder = tr(node.dataset.i18nPlaceholder);
  }
  for (const node of document.querySelectorAll("[data-i18n-title]")) {
    node.title = tr(node.dataset.i18nTitle);
  }

  setPrompterHint(state.hintKey, state.hintVars);
  setSaveState(state.saveStateKey);
  updateEngineBadge();
  populateVoices();
  populateOutputDevices();
  renderScriptsList();
  renderMarkers();
  player.updateTransportUi();
  refreshScrollRails();
}

// --- Toast & Helpers -----------------------------------------------------

function showToast(message, isError = false) {
  clearTimeout(state.toastTimer);
  el.toast.textContent = message;
  el.toast.classList.toggle("error", isError);
  el.toast.hidden = false;
  state.toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, isError ? 4200 : 2400);
}

function fmtMb(bytes) {
  return `${(Number(bytes || 0) / (1024 * 1024)).toFixed(1)} MB`;
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function upcomingSundayIso() {
  const now = new Date();
  const diff = (7 - now.getDay()) % 7;
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  const y = sunday.getFullYear();
  const m = String(sunday.getMonth() + 1).padStart(2, "0");
  const d = String(sunday.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function posCompare(a, b) {
  if (a.segmentIndex !== b.segmentIndex) return a.segmentIndex - b.segmentIndex;
  return a.tokenIndex - b.tokenIndex;
}

// --- Playback Engine -----------------------------------------------------

const TONE_PRESETS = {
  flat: { eqBass: 0, eqMid: 0, eqTreble: 0, compressorEnabled: false },
  warm: { eqBass: 2.5, eqMid: 1.5, eqTreble: -0.5, compressorEnabled: true },
  crisp: { eqBass: -1.0, eqMid: 3.0, eqTreble: 2.0, compressorEnabled: true },
  soft: { eqBass: 1.5, eqMid: -0.5, eqTreble: -1.5, compressorEnabled: true },
};

let dspSaveTimer = null;

function isToneModified(s) {
  if (!s) return false;
  return Number(s.eqBass || 0) !== 0
    || Number(s.eqMid || 0) !== 0
    || Number(s.eqTreble || 0) !== 0
    || Number(s.voiceGain ?? 1.0) !== 1.0
    || Boolean(s.compressorEnabled);
}

function buildStudioRoomImpulse(ctx, decaySec = 0.42) {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * decaySec));
  const impulse = ctx.createBuffer(2, len, sr);
  let seed = 0x51a10ca5;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  const earlyTapsMs = [12, 19, 27, 34, 42];
  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i += 1) {
      const t = i / len;
      const env = Math.pow(1 - t, 2.8) * Math.exp(-3.2 * t);
      const raw = nextRand();
      lp = lp * 0.62 + raw * 0.38;
      data[i] = lp * env * 0.42;
    }
    for (let k = 0; k < earlyTapsMs.length; k += 1) {
      const tapIdx = Math.floor(((earlyTapsMs[k] + ch * 2.5) / 1000) * sr);
      if (tapIdx >= 0 && tapIdx < len) {
        data[tapIdx] += (ch === 0 ? 0.32 : 0.28) * Math.pow(0.72, k);
      }
    }
  }
  return impulse;
}

class AnnouncerPlayer {
  constructor() {
    this.mode = "idle";
    this.postAnnouncementCast({ type: "stop", runId: this.runId }); // idle | preparing | chime | playing | paused
    this.audioCtx = null;
    this.voiceInputNode = null;
    this.lowFilter = null;
    this.midFilter = null;
    this.highFilter = null;
    this.compressorNode = null;
    this.voiceGainNode = null;
    this.gainNode = null;
    this.analyser = null;
    this.levelData = null;

    this.runId = 0;
    this.playTicket = 0;
    this.queue = []; // array of playback items
    this.currentIdx = -1; // index into this.queue
    this.bufferCache = new Map(); // queue index -> { audioBuffer, durationSec, speechStartSec, speechEndSec, synthSpeed, tokens }
    this.inFlight = new Map(); // queue index -> Promise
    this.abortControllers = new Set();

    this.activeSource = null;
    this.previewSource = null;
    this.currentSinkId = "";
    this.hardwareSinkId = "";
    this.activeItem = null;
    this.activeAudioStartedAtCtx = 0; // ctx.currentTime snapshot when rate segment started
    this.activeMediaOffsetSec = 0;    // offset within item's audioBuffer at that snapshot
    this.activePlaybackRate = 1.0;
    this.pausedOffsetSec = 0;
    this.pauseTimer = null;
    this.inGap = false;
    this.rafId = null;
    this.levelRafId = null;
  }

  async ensureAudioContext(deviceId = state.settings?.outputDeviceId || "") {
    if (!this.audioCtx || this.audioCtx.state === "closed") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioCtx();

      // Master bus (chimes connect here untouched so voice EQ never colors bells)
      this.gainNode = this.audioCtx.createGain();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this.levelData = new Uint8Array(this.analyser.frequencyBinCount);
      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);

      // Voice DSP chain: input -> LowShelf -> MidPeak -> HighShelf -> Compressor -> VoiceGain -> Master
      this.voiceInputNode = this.audioCtx.createGain();
      this.lowFilter = this.audioCtx.createBiquadFilter();
      this.lowFilter.type = "lowshelf";
      this.lowFilter.frequency.value = 160;
      this.midFilter = this.audioCtx.createBiquadFilter();
      this.midFilter.type = "peaking";
      this.midFilter.frequency.value = 2800;
      this.midFilter.Q.value = 1.1;
      this.highFilter = this.audioCtx.createBiquadFilter();
      this.highFilter.type = "highshelf";
      this.highFilter.frequency.value = 7500;
      this.compressorNode = this.audioCtx.createDynamicsCompressor();
      this.compressorNode.attack.value = 0.008;
      this.compressorNode.release.value = 0.25;

      // Subtle parallel room tail so Supertonic 3's abrupt phrase-end silence decays naturally.
      this.voiceDryGain = this.audioCtx.createGain();
      this.voiceDryGain.gain.value = 1.0;
      this.voiceTailFilter = this.audioCtx.createBiquadFilter();
      this.voiceTailFilter.type = "lowpass";
      this.voiceTailFilter.frequency.value = 3200;
      this.voiceTailConvolver = this.audioCtx.createConvolver();
      this.voiceTailConvolver.buffer = buildStudioRoomImpulse(this.audioCtx, 0.42);
      this.voiceTailWetGain = this.audioCtx.createGain();
      this.voiceTailWetGain.gain.value = 0.15;
      this.voiceGainNode = this.audioCtx.createGain();

      this.voiceInputNode.connect(this.lowFilter);
      this.lowFilter.connect(this.midFilter);
      this.midFilter.connect(this.highFilter);
      this.highFilter.connect(this.compressorNode);
      this.compressorNode.connect(this.voiceDryGain);
      this.voiceDryGain.connect(this.voiceGainNode);
      this.compressorNode.connect(this.voiceTailFilter);
      this.voiceTailFilter.connect(this.voiceTailConvolver);
      this.voiceTailConvolver.connect(this.voiceTailWetGain);
      this.voiceTailWetGain.connect(this.voiceGainNode);
      this.voiceGainNode.connect(this.gainNode);

      this.applyVoiceDsp(state.settings);
      this.currentSinkId = "";
      this.hardwareSinkId = "";
    }
    if (deviceId !== this.currentSinkId) await this.applyOutputDevice(deviceId);
    if (this.audioCtx.state !== "running") {
      await this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  applyVoiceDsp(s) {
    if (!this.audioCtx || !this.lowFilter || !this.voiceGainNode) return;
    const now = this.audioCtx.currentTime;
    const bass = Number(s?.eqBass ?? 0);
    const mid = Number(s?.eqMid ?? 0);
    const treble = Number(s?.eqTreble ?? 0);
    const comp = Boolean(s?.compressorEnabled);
    const gain = Math.max(0.5, Math.min(1.5, Number(s?.voiceGain ?? 1.0)));
    const makeup = comp ? 1.12 : 1.0;

    this.lowFilter.gain.setTargetAtTime(bass, now, 0.02);
    this.midFilter.gain.setTargetAtTime(mid, now, 0.02);
    this.highFilter.gain.setTargetAtTime(treble, now, 0.02);
    this.compressorNode.threshold.setTargetAtTime(comp ? -20 : 0, now, 0.02);
    this.compressorNode.knee.setTargetAtTime(comp ? 22 : 0, now, 0.02);
    this.compressorNode.ratio.setTargetAtTime(comp ? 3.0 : 1, now, 0.02);
    if (this.voiceTailWetGain) {
      const tailLevels = { flat: 0.15, warm: 0.19, crisp: 0.13, soft: 0.24, custom: 0.16 };
      const wet = tailLevels[s?.tonePreset] ?? 0.15;
      this.voiceTailWetGain.gain.setTargetAtTime(wet, now, 0.03);
    }
    this.voiceGainNode.gain.setTargetAtTime(gain * makeup, now, 0.02);
  }

  postAnnouncementCast(payload) {
    fetch("/api/announcements/cast", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }

  async applyOutputDevice(deviceId) {
    if (deviceId === "__web_only__") {
      if (this.gainNode && this.audioCtx) {
        this.gainNode.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.01);
      }
      this.currentSinkId = "__web_only__";
      return;
    }
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(1, this.audioCtx.currentTime, 0.01);
    }
    const targetSink = deviceId || "";
    if (targetSink === this.hardwareSinkId) {
      this.currentSinkId = targetSink;
      return;
    }
    if (!this.audioCtx?.setSinkId) {
      if (!targetSink) {
        this.hardwareSinkId = "";
        this.currentSinkId = "";
        return;
      }
      throw new Error(tr("outputUnavailable"));
    }
    try {
      await this.audioCtx.setSinkId(targetSink);
      this.hardwareSinkId = targetSink;
      this.currentSinkId = targetSink;
    } catch {
      throw new Error(tr("outputUnavailable"));
    }
  }

  startLevelMeter() {
    if (this.levelRafId) return;
    const tick = () => {
      if (!this.analyser || !this.levelData || this.mode === "idle" || this.mode === "paused") {
        el.levelBar.style.width = "0%";
        this.levelRafId = null;
        return;
      }
      this.analyser.getByteTimeDomainData(this.levelData);
      let sum = 0;
      for (let i = 0; i < this.levelData.length; i += 1) {
        const v = (this.levelData[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / this.levelData.length);
      el.levelBar.style.width = `${Math.min(100, Math.round(rms * 340))}%`;
      this.levelRafId = requestAnimationFrame(tick);
    };
    this.levelRafId = requestAnimationFrame(tick);
  }

  buildQueue(startPos, endPos) {
    const segments = state.parsed.segments;
    if (!segments.length) return [];

    const sIdx = Math.max(0, Math.min(segments.length - 1, startPos?.segmentIndex ?? 0));
    const sTok = Math.max(0, startPos?.tokenIndex ?? 0);
    const hasEnd = Boolean(endPos);
    const eIdx = hasEnd ? Math.max(sIdx, Math.min(segments.length - 1, endPos.segmentIndex)) : segments.length - 1;
    const eTok = hasEnd ? endPos.tokenIndex : null;

    const items = [];
    for (let i = sIdx; i <= eIdx; i += 1) {
      const seg = segments[i];
      const tokStart = i === sIdx ? sTok : 0;
      const tokEnd = hasEnd && i === eIdx ? eTok : seg.tokens.length - 1;
      const slice = sliceSegmentTokens(seg, tokStart, tokEnd);
      if (!slice.text) continue;
      items.push({
        queueIdx: items.length,
        segmentIndex: seg.index,
        paragraphIndex: seg.paragraphIndex,
        isParagraphEnd: seg.isParagraphEnd,
        isPause: Boolean(seg.isPause),
        pauseMs: Number(seg.pauseMs || 0),
        text: slice.text,
        tokens: slice.tokens,
        tokenOffset: slice.startTokenIdx,
      });
    }
    return items;
  }

  refreshUpcoming() {
    if (this.mode === "idle") return;
    const idx = this.currentIdx;
    const item = this.queue[idx];
    const next = this.buildQueue(this.rangeStart, this.rangeEnd);
    // Keep already playing audio only when its position and text are unchanged.
    if (!item || !next[idx] || this.queue.slice(0, idx + 1).some((old, i) =>
      old.text !== next[i].text || old.segmentIndex !== next[i].segmentIndex ||
      old.tokens[0].charStart !== next[i].tokens[0].charStart)) {
      this.stop();
      setPrompterHint("hintEditStopped");
      return;
    }
    for (let i = idx + 1; i < this.queue.length; i++) {
      if (next[i]?.text === this.queue[i].text && next[i].segmentIndex === this.queue[i].segmentIndex &&
          next[i].tokens[0].charStart === this.queue[i].tokens[0].charStart && next[i].isParagraphEnd === this.queue[i].isParagraphEnd) {
        next[i] = this.queue[i];
        continue;
      }
      this.queue[i].controller?.abort();
      this.inFlight.delete(i);
      this.bufferCache.delete(i);
    }
    this.queue = this.queue.slice(0, idx + 1).concat(next.slice(idx + 1));
    for (let i = 0; i < idx; i++) markSentenceSpoken(this.queue[i].segmentIndex);
    if (this.inGap) markSentenceSpoken(item.segmentIndex);
    else highlightActiveSentence(item.segmentIndex);
    clearTimeout(this.editTimer);
    const runId = this.runId;
    this.editTimer = setTimeout(() => {
      if (runId === this.runId) this.prefetchFrom(idx + 1, runId);
    }, 260);
    this.updateFooterStats();
  }

  async synthesizeItem(item, runId) {
    const speed = Number(state.settings?.speed || 1.0);
    const controller = new AbortController();
    item.controller = controller;
    this.abortControllers.add(controller);

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          text: item.text,
          voice: state.settings?.voice,
          lang: state.settings?.language || "auto",
          speed,
          totalStep: state.settings?.totalStep || 8,
          cacheForCast: true,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `TTS HTTP ${res.status}`);
      }

      const speechStartSec = Number(res.headers.get("X-ShalomCast-Speech-Start") || 0);
      const speechEndSec = Number(res.headers.get("X-ShalomCast-Speech-End") || 0);
      const clipId = Number(res.headers.get("X-ShalomCast-Clip-Id") || 0) || null;
      const rawWav = await res.arrayBuffer();
      if (runId !== this.runId) return null;

      const ctx = await this.ensureAudioContext();
      const audioBuffer = await ctx.decodeAudioData(rawWav.slice(0));
      const durationSec = audioBuffer.duration;
      const safeStart = Math.max(0, Math.min(durationSec, speechStartSec || 0));
      const safeEnd = speechEndSec > safeStart ? Math.min(durationSec, speechEndSec) : durationSec;

      return {
        audioBuffer,
        durationSec,
        speechStartSec: safeStart,
        speechEndSec: safeEnd,
        synthSpeed: speed,
        clipId,
      };
    } finally {
      this.abortControllers.delete(controller);
    }
  }

  prefetchFrom(startQueueIdx, runId) {
    for (let i = startQueueIdx; i < Math.min(this.queue.length, startQueueIdx + LOOKAHEAD); i += 1) {
      if (this.bufferCache.has(i) || this.inFlight.has(i)) continue;
      const item = this.queue[i];
      if (item?.isPause) continue;
      const p = this.synthesizeItem(item, runId)
        .then((result) => {
          if (result && runId === this.runId && this.queue[i] === item) {
            this.bufferCache.set(i, result);
            this.updateFooterStats();
          }
          return result;
        })
        .catch((err) => {
          if (err?.name !== "AbortError" && runId === this.runId) {
            console.error("[ShalomCast] Prefetch error:", err);
          }
          return null;
        })
        .finally(() => {
          if (this.inFlight.get(i) === p) {
            this.inFlight.delete(i);
            this.updateFooterStats();
          }
        });
      this.inFlight.set(i, p);
    }
    this.updateFooterStats();
  }

  async getBufferFor(queueIdx, runId) {
    if (this.bufferCache.has(queueIdx)) return this.bufferCache.get(queueIdx);
    this.prefetchFrom(queueIdx, runId);
    const pending = this.inFlight.get(queueIdx);
    if (pending) {
      const res = await pending;
      if (res) return res;
    }
    if (runId !== this.runId) return null;
    // Direct retry if prefetch failed transiently
    const item = this.queue[queueIdx];
    const direct = await this.synthesizeItem(item, runId);
    if (direct && runId === this.runId) {
      this.bufferCache.set(queueIdx, direct);
    }
    return direct;
  }

  async start(startPos = null, endPos = state.endPos, options = {}) {
    if (!state.parsed.segments.length) {
      showToast(tr("toastNoScript"), true);
      return;
    }

    this.stop({ keepHighlights: false });
    const runId = this.runId;
    const effectiveStart = startPos || state.startPos || { segmentIndex: 0, tokenIndex: 0 };

    this.rangeStart = effectiveStart;
    this.rangeEnd = endPos;
    this.queue = this.buildQueue(effectiveStart, endPos);
    if (!this.queue.length) {
      showToast(tr("toastNoText"), true);
      return;
    }

    this.currentIdx = 0;
    this.mode = "preparing";
    this.updateTransportUi();

    try {
      const ctx = await this.ensureAudioContext();
      if (runId !== this.runId) return;
      if (liveView) await liveView.pauseIfActiveForAnnouncements();
      if (runId !== this.runId) return;
      this.mode = "playing";
      this.startLevelMeter();

      // Begin synthesizing first sentences immediately even while intro chime rings!
      this.prefetchFrom(0, runId);

      const startingFromTop = effectiveStart.segmentIndex === 0 && effectiveStart.tokenIndex === 0;
      const playIntro = options.withChime !== false
        && state.settings?.chimeEnabled
        && state.settings?.chimeIntro !== "off"
        && (startingFromTop || options.forceIntroChime);

      if (playIntro) {
        this.mode = "chime";
        setPrompterHint("hintIntroChime");
        this.updateTransportUi();
        this.postAnnouncementCast({
          type: "chime",
          runId,
          chime: { preset: state.settings.chimeIntro, kind: "intro", volume: state.settings.chimeVolume },
        });
        await chimePlayer.play(ctx, this.gainNode, state.settings.chimeIntro, "intro", state.settings.chimeVolume);
        if (runId !== this.runId) return;
        this.mode = "playing";
        this.updateTransportUi();
      }

      await this.playQueueIndex(0, 0, runId);
    } catch (err) {
      if (runId !== this.runId) return;
      showToast(tr("toastPlayError", { msg: err.message }), true);
      this.stop();
    }
  }

  async playQueueIndex(queueIdx, offsetSec = 0, runId = this.runId) {
    if (runId !== this.runId) return;
    const ticket = ++this.playTicket;
    try {
      await this.playSegment(queueIdx, offsetSec, runId, ticket);
    } catch (err) {
      if (runId !== this.runId || ticket !== this.playTicket) return;
      this.stop();
      showToast(tr("toastPlayError", { msg: err.message }), true);
    }
  }

  async playSegment(queueIdx, offsetSec, runId, ticket) {
    if (queueIdx >= this.queue.length) {
      // Finished script -> play outro chime if enabled
      if (state.settings?.chimeEnabled && state.settings?.chimeOutro !== "off") {
        this.mode = "chime";
        setPrompterHint("hintOutroChime");
        this.updateTransportUi();
        const ctx = await this.ensureAudioContext();
        if (runId !== this.runId) return;
        this.postAnnouncementCast({
          type: "chime",
          runId,
          chime: { preset: state.settings.chimeOutro, kind: "outro", volume: state.settings.chimeVolume },
        });
        await chimePlayer.play(ctx, this.gainNode, state.settings.chimeOutro, "outro", state.settings.chimeVolume);
        if (runId !== this.runId) return;
      }
      this.stop();
      setPrompterHint("hintFinished");
      showToast(tr("toastFinished"));
      return;
    }

    this.mode = "playing";
    this.updateTransportUi();
    this.activeItem = null;
    this.pausedOffsetSec = offsetSec;
    this.currentIdx = queueIdx;
    this.inGap = false;
    const item = this.queue[queueIdx];
    highlightActiveSentence(item.segmentIndex);
    this.updateFooterStats();

    // Handle explicit inline [pause Xs] / [쉼 Xs] segments cleanly without TTS calls.
    if (item.isPause) {
      this.mode = "playing";
      setPrompterHint("hintPauseTag", { sec: (item.pauseMs / 1000).toFixed(1) });
      this.updateTransportUi();
      this.prefetchFrom(queueIdx + 1, runId);
      const segFrac = this.queue.length ? (this.currentIdx + 0.5) / this.queue.length : 0;
      el.progressFill.style.width = `${Math.round(segFrac * 100)}%`;
      this.inGap = true;
      this.pauseTimer = setTimeout(() => {
        if (runId !== this.runId || this.mode !== "playing") return;
        markSentenceSpoken(item.segmentIndex);
        this.playQueueIndex(queueIdx + 1, 0, runId);
      }, item.pauseMs);
      return;
    }

    setPrompterHint("hintPreparing", { cur: queueIdx + 1, total: this.queue.length });
    this.prefetchFrom(queueIdx + 1, runId);
    const data = await this.getBufferFor(queueIdx, runId);
    if (runId !== this.runId || ticket !== this.playTicket) return;
    if (!data) {
      this.stop();
      showToast(tr("toastSynthFailed"), true);
      return;
    }

    const ctx = await this.ensureAudioContext();
    if (runId !== this.runId || ticket !== this.playTicket) return;
    const safeOffset = Math.max(0, Math.min(data.durationSec - 0.02, offsetSec));
    // Speed & pause are locked during playback so every segment plays natively at 1.0x without pitch/rate jumps.
    const rate = 1.0;

    const source = ctx.createBufferSource();
    source.buffer = data.audioBuffer;
    source.playbackRate.value = rate;
    source.connect(this.voiceInputNode || this.gainNode);

    this.activeSource = source;
    this.activeItem = { item, data };
    this.activeAudioStartedAtCtx = ctx.currentTime;
    this.activeMediaOffsetSec = safeOffset;
    this.activePlaybackRate = rate;
    this.mode = "playing";
    setPrompterHint("hintReading", { cur: queueIdx + 1, total: this.queue.length });
    this.updateTransportUi();
    this.startHighlightLoop(runId);

    source.onended = () => {
      if (this.activeSource !== source || runId !== this.runId || this.mode !== "playing") return;
      this.activeSource = null;
      this.stopHighlightLoop();

      // Mark all tokens in this segment as spoken
      markSentenceSpoken(item.segmentIndex);

      const isLast = queueIdx >= this.queue.length - 1;
      const nextItem = isLast ? null : this.queue[queueIdx + 1];
      const gapMs = isLast
        ? 380
        : nextItem?.isPause
          ? 0
          : item.isParagraphEnd
            ? Number(state.settings?.pauseGapMs ?? 500)
            : Number(state.settings?.sentenceGapMs ?? 180);

      this.inGap = true;
      this.pauseTimer = setTimeout(() => {
        if (runId !== this.runId || this.mode !== "playing") return;
        this.playQueueIndex(queueIdx + 1, 0, runId);
      }, gapMs);
    };

    this.postAnnouncementCast({
      type: "play",
      runId,
      clipId: data.clipId,
      text: item.text,
      offsetSec: safeOffset,
      speechStartSec: data.speechStartSec,
      speechEndSec: data.speechEndSec,
      durationSec: data.durationSec,
      dsp: {
        eqBass: state.settings?.eqBass ?? 0,
        eqMid: state.settings?.eqMid ?? 0,
        eqTreble: state.settings?.eqTreble ?? 0,
        compressorEnabled: Boolean(state.settings?.compressorEnabled),
        voiceGain: state.settings?.voiceGain ?? 1.0,
      },
    });
    source.start(0, safeOffset);
  }

  currentPlaybackOffsetSec() {
    if (!this.activeItem || !this.audioCtx) return 0;
    const elapsedCtx = Math.max(0, this.audioCtx.currentTime - this.activeAudioStartedAtCtx);
    return Math.min(
      this.activeItem.data.durationSec,
      this.activeMediaOffsetSec + elapsedCtx * this.activePlaybackRate,
    );
  }

  applyLiveSpeed(newSpeed) {
    if (this.mode !== "playing" || !this.activeSource || !this.activeItem || !this.audioCtx) return;
    const currentMediaPos = this.currentPlaybackOffsetSec();
    const rate = Math.max(0.5, Math.min(2.0, newSpeed / this.activeItem.data.synthSpeed));
    this.activeMediaOffsetSec = currentMediaPos;
    this.activeAudioStartedAtCtx = this.audioCtx.currentTime;
    this.activePlaybackRate = rate;
    this.activeSource.playbackRate.setValueAtTime(rate, this.audioCtx.currentTime);
    // Invalidate prefetched future segments so they synthesize natively at new speed
    for (const key of Array.from(this.bufferCache.keys())) {
      if (key > this.currentIdx) this.bufferCache.delete(key);
    }
  }

  pause() {
    if (this.mode === "chime" || this.mode === "preparing") {
      this.stop();
      return;
    }
    if (this.mode !== "playing") return;
    clearTimeout(this.pauseTimer);
    this.stopHighlightLoop();
    this.playTicket += 1;
    if (this.activeSource) this.pausedOffsetSec = this.currentPlaybackOffsetSec();
    if (this.inGap) {
      this.pausedOffsetSec = 0;
      this.currentIdx += 1;
      this.inGap = false;
    }
    if (this.activeSource) {
      const src = this.activeSource;
      this.activeSource = null;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore.
      }
    }
    this.mode = "paused";
    this.postAnnouncementCast({ type: "pause", runId: this.runId });
    setPrompterHint("hintPaused");
    this.updateTransportUi();
  }

  resume() {
    if (this.mode !== "paused") return;
    this.playQueueIndex(this.currentIdx, this.pausedOffsetSec, this.runId);
    this.startLevelMeter();
  }

  togglePlayPause() {
    if (this.mode === "playing" || this.mode === "chime" || this.mode === "preparing") {
      this.pause();
    } else if (this.mode === "paused") {
      this.resume();
    } else {
      this.start();
    }
  }

  jumpRelative(delta) {
    if (!state.parsed.segments.length) return;
    if (this.mode === "idle") {
      const curSeg = state.startPos?.segmentIndex ?? 0;
      const nextSeg = Math.max(0, Math.min(state.parsed.segments.length - 1, curSeg + delta));
      setStartMarker({ segmentIndex: nextSeg, tokenIndex: 0 });
      return;
    }
    if (this.mode === "chime" || this.mode === "preparing") return;
    const targetQueueIdx = Math.max(0, Math.min(this.queue.length - 1, this.currentIdx + delta));
    clearTimeout(this.pauseTimer);
    this.stopHighlightLoop();
    if (this.activeSource) {
      const src = this.activeSource;
      this.activeSource = null;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore.
      }
    }
    if (this.mode === "paused") {
      this.currentIdx = targetQueueIdx;
      this.pausedOffsetSec = 0;
      this.updateFooterStats();
      return;
    }
    this.playQueueIndex(targetQueueIdx, 0, this.runId);
  }

  stop(options = {}) {
    this.runId += 1;
    clearTimeout(this.pauseTimer);
    chimePlayer.stop();
    if (this.previewSource) {
      try { this.previewSource.stop(); } catch {}
      this.previewSource = null;
    }
    this.stopHighlightLoop();

    for (const controller of this.abortControllers) {
      controller.abort();
    }
    this.abortControllers.clear();
    this.inFlight.clear();
    this.bufferCache.clear();

    if (this.activeSource) {
      const src = this.activeSource;
      this.activeSource = null;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore.
      }
    }

    this.activeItem = null;
    this.queue = [];
    this.currentIdx = -1;
    this.pausedOffsetSec = 0;
    this.inGap = false;
    this.mode = "idle";
    this.postAnnouncementCast({ type: "stop", runId: this.runId });

    if (!options.keepHighlights) {
      clearPlaybackHighlights();
    }
    setPrompterHint("hintReady");
    this.updateTransportUi();
    this.updateFooterStats();
  }

  startHighlightLoop(runId) {
    this.stopHighlightLoop();
    const tick = () => {
      if (runId !== this.runId || this.mode !== "playing" || !this.activeItem) return;
      const { item, data } = this.activeItem;
      const posSec = this.currentPlaybackOffsetSec();
      const span = Math.max(0.05, data.speechEndSec - data.speechStartSec);
      const frac = Math.max(0, Math.min(1, (posSec - data.speechStartSec) / span));

      // Locate matching token for current normalized fraction
      let matchedLocalIdx = -1;
      for (let i = 0; i < item.tokens.length; i += 1) {
        const tok = item.tokens[i];
        if (!tok.speakable) continue;
        if (frac >= tok.startFrac && frac <= tok.endFrac) {
          matchedLocalIdx = i;
          break;
        }
        if (frac > tok.endFrac) matchedLocalIdx = i;
      }
      if (matchedLocalIdx >= 0) {
        const globalTokIdx = item.tokenOffset + matchedLocalIdx;
        const token = item.tokens[matchedLocalIdx];
        const progress = (frac - token.startFrac) / Math.max(0.001, token.endFrac - token.startFrac);
        highlightActiveWord(item.segmentIndex, globalTokIdx, item.tokenOffset, progress);
      }

      // Smoothly update segment progress bar
      const segFrac = this.queue.length ? (this.currentIdx + frac) / this.queue.length : 0;
      el.progressFill.style.width = `${Math.round(segFrac * 100)}%`;

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopHighlightLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  updateTransportUi() {
    const playing = this.mode === "playing" || this.mode === "chime" || this.mode === "preparing";
    const paused = this.mode === "paused";
    const locked = this.mode !== "idle";
    el.prompterContent.classList.toggle("reading", locked);

    el.playPauseIcon.innerHTML = playing ? "&#10074;&#10074;" : "&#9654;";
    el.playPauseLabel.textContent = playing ? tr("pause") : paused ? tr("resume") : tr("play");
    el.playPauseButton.classList.toggle("is-paused", paused);
    el.stopButton.disabled = !locked && !this.previewPending && !this.previewSource;
    el.previewVoiceButton.disabled = locked || Boolean(this.previewPending);
    el.outputDeviceSelect.disabled = locked || Boolean(this.previewPending) || Boolean(this.previewSource);
    el.prevButton.disabled = !locked && !state.parsed.segments.length;
    el.nextButton.disabled = !locked && !state.parsed.segments.length;

    // Lock Speed and Pause Gap controls while broadcasting (playing / chime / paused)
    el.speedSlider.disabled = locked;
    el.speedDownButton.disabled = locked;
    el.speedUpButton.disabled = locked;
    el.pauseGapSelect.disabled = locked;
    if (el.sentenceGapSelect) el.sentenceGapSelect.disabled = locked;
    if (el.drawerTotalStep) el.drawerTotalStep.disabled = locked;
    el.speedField.classList.toggle("is-locked", locked);
    el.pauseField.classList.toggle("is-locked", locked);
    if (el.sentenceGapField) el.sentenceGapField.classList.toggle("is-locked", locked);
    if (el.drawerQualityField) el.drawerQualityField.classList.toggle("is-locked", locked);
    el.speedLockBadge.hidden = !locked;
    el.pauseLockBadge.hidden = !locked;
    if (el.sentenceGapLockBadge) el.sentenceGapLockBadge.hidden = !locked;
    el.speedField.title = locked ? tr("lockedTooltip") : "";
    el.pauseField.title = locked ? tr("lockedTooltip") : "";

    if (playing) el.statusDot.dataset.state = "playing";
    else if (paused) el.statusDot.dataset.state = "paused";
    else if (state.status?.supertonic?.state === "loading") el.statusDot.dataset.state = "busy";
    else if (state.status?.supertonic?.state === "error") el.statusDot.dataset.state = "error";
    else el.statusDot.dataset.state = "ready";
  }

  updateFooterStats() {
    const total = this.queue.length || state.parsed.segments.length;
    const current = Math.min(total, this.currentIdx + 1);
    el.progressLabel.textContent = `${current} / ${total}`;
    if (el.bufferLabel) el.bufferLabel.textContent = `buf ${this.bufferCache.size}`;
    if (this.mode === "idle") {
      el.progressFill.style.width = "0%";
    }
  }
}

const player = new AnnouncerPlayer();

// --- Highlighting & Prompter Rendering -----------------------------------

function clearPlaybackHighlights() {
  if (state.activeSentenceEl) {
    state.activeSentenceEl.classList.remove("active-sentence");
    state.activeSentenceEl = null;
  }
  if (state.activeWordEl) {
    state.activeWordEl.classList.remove("active-word");
    state.activeWordEl = null;
  }
  for (const node of el.prompterContent.querySelectorAll(".past-sentence, .spoken-word")) {
    node.classList.remove("past-sentence", "spoken-word");
  }
  state.lastWordKey = "";
}

let manualScrollUntil = 0;
function followReading(node) {
  if (performance.now() < manualScrollUntil) return;
  const field = el.scriptTextarea;
  const box = field.getBoundingClientRect();
  const rect = node.getClientRects()[0];
  if (!rect || (rect.top >= box.top && rect.bottom < box.bottom - 22)) return;
  field.scrollBy({ top: rect.top - box.top - box.height * 0.32,
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}

function highlightActiveSentence(segIndex) {
  if (state.activeSentenceEl) {
    state.activeSentenceEl.classList.remove("active-sentence");
    state.activeSentenceEl.classList.add("past-sentence");
  }
  const node = state.sentenceEls.get(segIndex);
  if (node) {
    node.classList.remove("past-sentence");
    node.classList.add("active-sentence");
    state.activeSentenceEl = node;
    followReading(node);
  }
}

function markSentenceSpoken(segIndex) {
  const node = state.sentenceEls.get(segIndex);
  if (!node) return;
  node.classList.remove("active-sentence");
  node.classList.add("past-sentence");
  for (const w of node.querySelectorAll(".prompt-word")) {
    w.classList.remove("active-word");
    w.classList.add("spoken-word");
  }
  if (state.activeSentenceEl === node) state.activeSentenceEl = null;
  state.lastWordKey = "";
}

const graphemes = new Intl.Segmenter("ko", { granularity: "grapheme" });

function lightWord(word, progress) {
  if (!word) return;
  if (!word.childElementCount) {
    const frag = document.createDocumentFragment();
    for (const { segment } of graphemes.segment(word.textContent)) {
      const glyph = document.createElement("span");
      glyph.textContent = segment;
      frag.append(glyph);
    }
    word.replaceChildren(frag);
  }
  const count = Math.min(word.childElementCount, 1 + Math.floor(progress * word.childElementCount));
  if (word.litCount === count) return;
  word.litCount = count;
  for (let i = 0; i < word.childElementCount; i++) word.children[i].classList.toggle("lit", i < count);
}

function highlightActiveWord(segIndex, tokIndex, minTokIndex, progress) {
  const key = `${segIndex}:${tokIndex}`;
  if (state.lastWordKey === key) return lightWord(state.activeWordEl, progress);
  state.lastWordKey = key;

  if (state.activeWordEl) {
    state.activeWordEl.classList.remove("active-word");
    state.activeWordEl.classList.add("spoken-word");
  }

  for (let i = minTokIndex; i < tokIndex; i += 1) {
    const prev = state.wordEls.get(`${segIndex}:${i}`);
    if (prev) prev.classList.add("spoken-word");
  }

  const wordEl = state.wordEls.get(key);
  if (wordEl) {
    wordEl.classList.remove("spoken-word");
    wordEl.classList.add("active-word");
    state.activeWordEl = wordEl;
    lightWord(wordEl, progress);
    followReading(wordEl);
  }
}

function renderMarkers() {
  for (const node of el.prompterContent.querySelectorAll(".start-marker, .end-marker, .in-range")) {
    node.classList.remove("start-marker", "end-marker", "in-range");
  }

  if (state.startPos) {
    const startEl = state.wordEls.get(`${state.startPos.segmentIndex}:${state.startPos.tokenIndex}`);
    if (startEl) startEl.classList.add("start-marker");
  }

  if (state.endPos && state.startPos) {
    const endEl = state.wordEls.get(`${state.endPos.segmentIndex}:${state.endPos.tokenIndex}`);
    if (endEl) endEl.classList.add("end-marker");

    for (const seg of state.parsed.segments) {
      if (seg.index < state.startPos.segmentIndex || seg.index > state.endPos.segmentIndex) continue;
      for (let t = 0; t < seg.tokens.length; t += 1) {
        const pos = { segmentIndex: seg.index, tokenIndex: t };
        if (posCompare(pos, state.startPos) >= 0 && posCompare(pos, state.endPos) <= 0) {
          const wEl = state.wordEls.get(`${seg.index}:${t}`);
          if (wEl) wEl.classList.add("in-range");
        }
      }
    }
    el.rangeChip.hidden = false;
    el.rangeChipText.textContent = tr("rangeFromTo", { start: state.startPos.segmentIndex + 1, end: state.endPos.segmentIndex + 1 });
  } else if (state.startPos && (state.startPos.segmentIndex > 0 || state.startPos.tokenIndex > 0)) {
    el.rangeChip.hidden = false;
    el.rangeChipText.textContent = tr("rangeFrom", { start: state.startPos.segmentIndex + 1 });
  } else {
    el.rangeChip.hidden = true;
  }
}

function setStartMarker(pos) {
  state.startPos = pos;
  if (state.endPos && posCompare(state.endPos, pos) < 0) {
    state.endPos = null;
  }
  renderMarkers();
}

function setEndMarker(pos) {
  if (!state.startPos) {
    state.startPos = { segmentIndex: 0, tokenIndex: 0 };
  }
  if (posCompare(pos, state.startPos) < 0) {
    state.endPos = state.startPos;
    state.startPos = pos;
  } else {
    state.endPos = pos;
  }
  renderMarkers();
}

function syncPromptScroll() {
  el.prompterContent.scrollTop = el.scriptTextarea.scrollTop;
}

function renderPrompter() {
  const raw = el.scriptTextarea.value;
  state.parsed = parseScriptToSegments(raw);
  state.sentenceEls.clear();
  state.wordEls.clear();
  state.activeSentenceEl = null;
  state.activeWordEl = null;
  state.lastWordKey = "";

  const est = estimateScriptDurationSec(
    raw,
    state.settings?.speed || 1.0,
    state.settings?.pauseGapMs ?? 500,
    state.settings?.sentenceGapMs ?? 180,
  );
  el.durationLabel.textContent = `~${formatDurationClock(est)}`;

  const frag = document.createDocumentFragment();
  // The mirror must preserve every UTF-16 offset, including blank lines and tags.
  let offset = 0;
  for (const seg of state.parsed.segments) {
    frag.append(raw.slice(offset, seg.charStart));
    offset = seg.charStart;
    const sentence = document.createElement("span");
    sentence.className = "prompt-sentence";
    for (const [index, token] of seg.tokens.entries()) {
      sentence.append(raw.slice(offset, token.charStart));
      const word = document.createElement("span");
      word.className = "prompt-word";
      if (seg.isPause || token.isTag) word.classList.add("prompt-tag");
      word.textContent = raw.slice(token.charStart, token.charEnd);
      sentence.append(word);
      state.wordEls.set(`${seg.index}:${index}`, word);
      offset = token.charEnd;
    }
    frag.append(sentence);
    state.sentenceEls.set(seg.index, sentence);
  }
  frag.append(raw.slice(offset));
  el.prompterContent.replaceChildren(frag);
  syncPromptScroll();
  // Clamp stale markers
  if (state.startPos && state.startPos.segmentIndex >= state.parsed.segments.length) {
    state.startPos = null;
  }
  if (state.endPos && state.endPos.segmentIndex >= state.parsed.segments.length) {
    state.endPos = null;
  }
  renderMarkers();
  player.updateFooterStats();
}

// --- Scripts Sidebar & Persistence --------------------------------------

function renderScriptsList() {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.scripts.filter((s) => {
    if (!q) return true;
    return `${s.title} ${s.date} ${s.content}`.toLowerCase().includes(q);
  });

  const frag = document.createDocumentFragment();
  for (const script of filtered) {
    const item = document.createElement("div");
    item.className = "script-item";
    if (script.id === state.activeScriptId) item.classList.add("active");

    const title = document.createElement("div");
    title.className = "script-item-title";
    title.textContent = script.title || "Untitled";

    const meta = document.createElement("div");
    meta.className = "script-item-meta";
    const est = estimateScriptDurationSec(script.content, script.speed || state.settings?.speed || 1.0, state.settings?.pauseGapMs ?? 500);
    meta.innerHTML = `<span>${script.date || ""}</span><span>~${formatDurationClock(est)}</span>`;

    const actions = document.createElement("div");
    actions.className = "script-item-actions";

    const dupBtn = document.createElement("button");
    dupBtn.type = "button";
    dupBtn.title = tr("duplicateTitle");
    dupBtn.textContent = "⧉";
    dupBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      duplicateScript(script);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "delete-btn";
    delBtn.title = tr("deleteTitle");
    delBtn.textContent = "×";
    delBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      deleteScript(script);
    });

    actions.append(dupBtn, delBtn);
    item.append(title, meta, actions);
    item.addEventListener("click", () => selectScript(script.id));
    frag.appendChild(item);
  }
  el.scriptsList.replaceChildren(frag);
}

function selectScript(id) {
  const script = state.scripts.find((s) => s.id === id);
  if (!script) return;
  flushScript(state.activeScriptId);
  if (player.mode !== "idle") player.stop();
  state.activeScriptId = script.id;
  state.startPos = null;
  state.endPos = null;
  el.scriptTitleInput.value = script.title || "";
  el.scriptDateInput.value = script.date || upcomingSundayIso();
  el.scriptTextarea.value = script.content || "";
  el.scriptTextarea.scrollTop = 0;
  el.playSelection.hidden = true;
  setSaveState(pendingScripts.get(id)?.status || "saved");
  renderPrompter();
  renderScriptsList();
}

// Keep the editable copy current even when switching back before a PUT completes.
const pendingScripts = new Map();
const scriptWrites = new Map();

function scheduleSaveScript() {
  const id = state.activeScriptId;
  const script = state.scripts.find((item) => item.id === id);
  if (!script) return;
  const payload = {
    title: el.scriptTitleInput.value.trim() || "주일 광고",
    date: el.scriptDateInput.value || upcomingSundayIso(),
    content: el.scriptTextarea.value,
    voice: state.settings?.voice,
    speed: state.settings?.speed,
    language: state.settings?.language,
  };
  Object.assign(script, payload);
  clearTimeout(pendingScripts.get(id)?.timer);
  pendingScripts.set(id, { payload, status: "saving", timer: setTimeout(() => flushScript(id), 400) });
  setSaveState("saving");
}

function flushScript(id) {
  const draft = pendingScripts.get(id);
  if (!draft) return Promise.resolve(true);
  if (draft.write) return draft.write;
  clearTimeout(draft.timer);
  const previous = scriptWrites.get(id);
  draft.write = Promise.resolve(previous).then(async () => {
    try {
      const res = await apiJson(`/api/scripts/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(draft.payload),
      });
      if (pendingScripts.get(id) !== draft) return false;
      pendingScripts.delete(id);
      const script = state.scripts.find((item) => item.id === id);
      if (script) Object.assign(script, res.script);
      if (state.activeScriptId === id) setSaveState("saved");
      renderScriptsList();
      return true;
    } catch (err) {
      if (pendingScripts.get(id) === draft) {
        draft.status = "saveFailed";
        draft.write = null;
        if (state.activeScriptId === id) setSaveState("saveFailed");
        showToast(tr("toastSaveFailed", { msg: err.message }), true);
      }
      return false;
    } finally {
      if (pendingScripts.get(id) === draft || !pendingScripts.has(id)) scriptWrites.delete(id);
    }
  });
  scriptWrites.set(id, draft.write);
  return draft.write;
}

async function saveActiveScript() {
  scheduleSaveScript();
  if (await flushScript(state.activeScriptId)) showToast(tr("toastSaved"));
}

async function createScript(overrides = {}) {
  try {
    const date = overrides.date || upcomingSundayIso();
    const res = await apiJson("/api/scripts", {
      method: "POST",
      body: JSON.stringify({
        title: overrides.title || `주일 예배 광고 (${date})`,
        date,
        content: overrides.content || "",
      }),
    });
    state.scripts.unshift(res.script);
    selectScript(res.script.id);
    el.scriptTextarea.focus();
  } catch (err) {
    showToast(tr("toastCreatedFailed", { msg: err.message }), true);
  }
}

async function duplicateScript(script) {
  await createScript({
    title: `${script.title} (사본)`,
    date: script.date,
    content: script.content,
  });
}

async function deleteScript(script) {
  if (!confirm(tr("confirmDelete", { title: script.title }))) return;
  try {
    const draft = pendingScripts.get(script.id);
    clearTimeout(draft?.timer);
    await scriptWrites.get(script.id);
    await apiJson(`/api/scripts/${encodeURIComponent(script.id)}`, { method: "DELETE" });
    pendingScripts.delete(script.id);
    state.scripts = state.scripts.filter((s) => s.id !== script.id);
    if (state.activeScriptId === script.id) {
      if (state.scripts.length) {
        selectScript(state.scripts[0].id);
      } else {
        await createScript();
      }
    } else {
      renderScriptsList();
    }
  } catch (err) {
    flushScript(script.id);
    showToast(tr("toastDeleteFailed", { msg: err.message }), true);
  }
}

// --- Settings, Voices, Output Devices -----------------------------------

function voiceLabel(v) {
  return state.uiLocale === "en" ? (v.labelEn || v.label || v.name || v.id) : (v.label || v.name || v.id);
}

function appendVoiceOptGroup(parent, label, items) {
  if (!items || !items.length) return;
  const group = document.createElement("optgroup");
  group.label = label;
  for (const v of items) {
    const opt = document.createElement("option");
    opt.value = v.id;
    opt.textContent = voiceLabel(v);
    group.appendChild(opt);
  }
  parent.appendChild(group);
}

function populateVoices() {
  const current = state.settings?.voice || "F1";
  el.voiceSelect.replaceChildren();
  const allIds = [];

  const supertonicState = state.status?.supertonic?.state;
  const nativeOnly = supertonicState === "missing" || supertonicState === "error";
  if (nativeOnly) {
    const nativeList = state.status?.voices?.native || [];
    for (const v of nativeList) {
      const opt = document.createElement("option");
      opt.value = v.id;
      opt.textContent = v.label;
      el.voiceSelect.appendChild(opt);
      allIds.push(v.id);
    }
  } else {
    const base = state.status?.voices?.supertonic || [];
    appendVoiceOptGroup(el.voiceSelect, tr("groupBase"), base);
    allIds.push(...base.map((v) => v.id));
  }
  if (allIds.includes(current)) {
    el.voiceSelect.value = current;
  } else if (allIds.length) {
    el.voiceSelect.value = allIds[0];
  }
  refreshScrollRails();
}

async function populateOutputDevices() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const outputs = devices.filter((d) => d.kind === "audiooutput");
    const saved = state.settings?.outputDeviceId || "";
    el.outputDeviceSelect.replaceChildren();

    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = tr("systemDefaultSpeaker");
    el.outputDeviceSelect.appendChild(defOpt);

    const webOnlyOpt = document.createElement("option");
    webOnlyOpt.value = "__web_only__";
    webOnlyOpt.textContent = tr("outputWebOnly");
    el.outputDeviceSelect.appendChild(webOnlyOpt);

    for (const dev of outputs) {
      if (dev.deviceId === "default") continue;
      const opt = document.createElement("option");
      opt.value = dev.deviceId;
      opt.textContent = dev.label || `Output ${dev.deviceId.slice(0, 6)}`;
      el.outputDeviceSelect.appendChild(opt);
    }
    if (saved && saved !== "__web_only__" && !outputs.some((d) => d.deviceId === saved)) {
      el.outputDeviceSelect.add(new Option(tr("outputUnavailable"), saved));
      if (player.currentSinkId === saved) {
        player.stop();
        player.currentSinkId = null;
        showToast(tr("outputUnavailable"), true);
      }
    }
    el.outputDeviceSelect.value = saved;
  } catch (err) {
    console.warn("[ShalomCast] enumerateDevices failed:", err.message);
  }
  refreshScrollRails();
}

function updateEngineBadge() {
  const st = state.status?.supertonic;
  const active = state.status?.activeEngine || "supertonic";
  if (st?.state === "ready") {
    el.engineBadge.textContent = tr("badgeSupertonicReady");
    el.engineBadge.dataset.state = "ready";
    el.engineBadge.hidden = true;
  } else if (st?.state === "loading") {
    el.engineBadge.textContent = tr("badgeSupertonicLoading");
    el.engineBadge.dataset.state = "busy";
    el.engineBadge.hidden = false;
  } else if (st?.state === "missing") {
    el.engineBadge.textContent = tr("badgeSupertonicMissing");
    el.engineBadge.dataset.state = "busy";
    el.engineBadge.hidden = false;
  } else if (st?.state === "error") {
    el.engineBadge.textContent = tr("badgeSupertonicError", { active });
    el.engineBadge.dataset.state = "error";
    el.engineBadge.hidden = false;
  }

  // Modal status badge
  if (el.modelStatusBadge) {
    el.modelStatusBadge.textContent = st?.state === "ready" ? tr("modelReady") : st?.state === "missing" ? tr("modelMissing") : (st?.state || tr("checking"));
    el.modelStatusBadge.classList.toggle("ready", st?.state === "ready");
    el.modelPathText.textContent = st?.modelDir
      ? `${st.state === "ready" ? tr("modelReady") : st.lastError || tr("modelMissing")} · ${st.modelDir}`
      : tr("modelNotDownloaded");
  }

  const dl = state.status?.modelDownload;
  document.getElementById("supertonicModelBox").hidden = st?.state === "ready";
  const needsDownload = st?.state === "missing" || st?.state === "error";
  const isDownloading = Boolean(dl && dl.running);
  if (el.downloadModelButton) {
    el.downloadModelButton.hidden = !needsDownload || isDownloading;
    el.downloadModelButton.disabled = isDownloading;
  }
  if (isDownloading) {
    el.modelProgressWrap.hidden = false;
    const pct = dl.totalFiles ? Math.round((dl.completedFiles / dl.totalFiles) * 100) : 0;
    el.modelProgressBar.style.width = `${pct}%`;
    el.modelProgressText.textContent = `${dl.completedFiles}/${dl.totalFiles} · ${fmtMb(dl.totalBytesReceived)}`;
  } else if (dl && dl.status === "error" && needsDownload) {
    el.modelProgressWrap.hidden = false;
    el.modelProgressText.textContent = `Error: ${dl.error}`;
  } else {
    el.modelProgressWrap.hidden = true;
  }

  player.updateTransportUi();
}

function applySettingsToControls() {
  const s = state.settings;
  if (!s) return;
  el.languageSelect.value = s.language || "auto";
  el.speedSlider.value = Number(s.speed || 1.0).toFixed(2);
  el.speedValue.textContent = `${Number(s.speed || 1.0).toFixed(2)}x`;
  el.pauseGapSelect.value = String(s.pauseGapMs ?? 500);
  el.sentenceGapSelect.value = String(s.sentenceGapMs ?? 180);
  el.drawerTotalStep.value = String(s.totalStep || 8);
  el.chimeToggle.checked = s.chimeEnabled !== false;
  el.compressorToggle.checked = Boolean(s.compressorEnabled);
  el.eqBassSlider.value = String(s.eqBass ?? 0);
  el.eqMidSlider.value = String(s.eqMid ?? 0);
  el.eqTrebleSlider.value = String(s.eqTreble ?? 0);
  el.voiceGainSlider.value = String(Math.round((s.voiceGain ?? 1.0) * 100));
  const fmtDb = (v) => `${Number(v) > 0 ? "+" : ""}${Number(v).toFixed(1)} dB`;
  el.eqBassValue.textContent = fmtDb(s.eqBass ?? 0);
  el.eqMidValue.textContent = fmtDb(s.eqMid ?? 0);
  el.eqTrebleValue.textContent = fmtDb(s.eqTreble ?? 0);
  el.voiceGainValue.textContent = `${Math.round((s.voiceGain ?? 1.0) * 100)}%`;
  const preset = s.tonePreset || "flat";
  for (const btn of el.tonePresetButtons) {
    btn.classList.toggle("active", btn.dataset.tone === preset);
  }
  el.toneActiveDot.hidden = !isToneModified(s);
  player.applyVoiceDsp(s);
  el.prompterScroll.style.fontSize = `${s.fontSize || 22}px`;
  if (s.uiLocale && s.uiLocale !== state.uiLocale) {
    applyUiLocale(s.uiLocale);
  } else {
    populateVoices();
  }
}

function setSettingsTab(tab) {
  for (const button of el.settingsModal.querySelectorAll("[data-settings-tab]")) {
    const key = button.dataset.settingsTab;
    const panel = document.getElementById("settingsTab" + key[0].toUpperCase() + key.slice(1));
    panel.hidden = key !== tab;
    button.classList.toggle("active", key === tab);
    button.setAttribute("aria-selected", String(key === tab));
  }
  el.settingsModal.querySelector(".settings-scroll").scrollTop = 0;
}

function updateChimeFields() {
  for (const [choice, path, button] of [
    [el.settingsChimeIntro, el.settingsCustomIntroPath, el.testIntroChimeButton],
    [el.settingsChimeOutro, el.settingsCustomOutroPath, el.testOutroChimeButton],
  ]) {
    path.closest("label").hidden = choice.value !== "custom";
    const pending = choice.value === "custom" && (!path.value || path.value !==
      (choice === el.settingsChimeIntro ? state.settings.chimeCustomIntroPath : state.settings.chimeCustomOutroPath));
    button.disabled = pending || choice.value === "off";
    button.title = pending ? tr("previewSave") : tr("preview");
  }
}

function openSettingsModal(initialTab) {
  const s = state.settings;
  el.settingsTotalStep.value = String(s.totalStep || 8);
  el.settingsChimeIntro.value = s.chimeIntro || "bell-intro";
  el.settingsChimeOutro.value = s.chimeOutro || "bell-outro";
  el.settingsCustomIntroPath.value = s.chimeCustomIntroPath || "";
  el.settingsCustomOutroPath.value = s.chimeCustomOutroPath || "";
  el.settingsChimeVolume.value = String(s.chimeVolume ?? 0.65);
  el.chimeVolumeValue.textContent = `${Math.round((s.chimeVolume ?? 0.65) * 100)}%`;
  el.settingsPronunciationMap.value = s.pronunciationMap || "";
  el.settingsMessage.textContent = "";
  updateChimeFields();
  const targetTab = (["live","announcements","sharing"].includes(initialTab))
    ? initialTab
    : (liveView && liveView.isLiveTabActive() ? "live" : "announcements");
  setSettingsTab(targetTab);
  if (liveView) liveView.syncSettingsModal();
  el.settingsModal.hidden = false;
  for (const child of document.querySelector(".shell").children) {
    if (child !== el.settingsModal && !child.contains(el.settingsModal) && child.id !== "toast") child.inert = true;
  }
  el.settingsModal.querySelector("[data-settings-tab].active").focus();
  refreshStatus();
}

async function patchSettings(updates) {
  const res = await apiJson("/api/settings", {
    method: "PUT",
    body: JSON.stringify(updates),
  });
  state.settings = res.settings;
  state.status = res.status;
  applySettingsToControls();
  updateEngineBadge();
}

async function refreshStatus() {
  try {
    state.status = await apiJson("/api/status");
    updateEngineBadge();
    populateVoices();
    const busy =
      state.status?.supertonic?.state === "loading" ||
      state.status?.modelDownload?.running;
    if (busy) {
      clearTimeout(state.statusPollTimer);
      state.statusPollTimer = setTimeout(refreshStatus, 1000);
    }
  } catch (err) {
    console.warn("[ShalomCast] Status poll failed:", err.message);
  }
}

function setSpeed(rawValue) {
  if (player.mode !== "idle") {
    showToast(tr("lockedTooltip"), true);
    return;
  }
  const val = Math.max(0.65, Math.min(1.45, Math.round(Number(rawValue) * 20) / 20));
  el.speedSlider.value = val.toFixed(2);
  el.speedValue.textContent = `${val.toFixed(2)}x`;
  if (state.settings) state.settings.speed = val;
  const est = estimateScriptDurationSec(el.scriptTextarea.value, val, state.settings?.pauseGapMs ?? 500);
  el.durationLabel.textContent = `~${formatDurationClock(est)}`;
  patchSettings({ speed: val }).catch(() => {});
}

// --- Horizontal Scroll Rails ---------------------------------------------

const scrollRailUpdaters = [];

function refreshScrollRails() {
  requestAnimationFrame(() => {
    for (const update of scrollRailUpdaters) update();
  });
}

function initScrollRails() {
  const rails = document.querySelectorAll("[data-scroll-rail]");
  for (const rail of rails) {
    const track = rail.querySelector("[data-rail-track]");
    const prevBtn = rail.querySelector(".rail-prev");
    const nextBtn = rail.querySelector(".rail-next");
    if (!track || !prevBtn || !nextBtn) continue;

    const update = () => {
      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      const hasOverflow = maxScroll > 2;
      prevBtn.hidden = !hasOverflow || track.scrollLeft <= 2;
      nextBtn.hidden = !hasOverflow || track.scrollLeft >= maxScroll - 2;
    };

    prevBtn.addEventListener("click", () => {
      const step = Math.max(180, Math.round(track.clientWidth * 0.65));
      track.scrollBy({ left: -step, behavior: "smooth" });
    });
    nextBtn.addEventListener("click", () => {
      const step = Math.max(180, Math.round(track.clientWidth * 0.65));
      track.scrollBy({ left: step, behavior: "smooth" });
    });

    track.addEventListener("wheel", (ev) => {
      if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX) && track.scrollWidth > track.clientWidth && ev.target?.tagName !== "SELECT") {
        ev.preventDefault();
        track.scrollLeft += ev.deltaY;
      }
    }, { passive: false });

    track.addEventListener("scroll", update, { passive: true });
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(update);
      ro.observe(rail);
      ro.observe(track);
    }
    scrollRailUpdaters.push(update);
  }
  window.addEventListener("resize", refreshScrollRails);
  refreshScrollRails();
}

// --- Event Wiring --------------------------------------------------------

function bindEvents() {
  initScrollRails();
  let closing = false;
  window.addEventListener("beforeunload", (event) => {
    if (!bridge || !pendingScripts.size) return;
    event.preventDefault();
    event.returnValue = false;
    if (closing) return;
    closing = true;
    Promise.all(Array.from(pendingScripts.keys(), flushScript)).finally(() => {
      closing = false;
      if (!pendingScripts.size) bridge.close();
    });
  });
  // Window chrome & UI language toggle
  el.uiLangButton.addEventListener("click", () => {
    const nextLocale = state.uiLocale === "ko" ? "en" : "ko";
    applyUiLocale(nextLocale);
    patchSettings({ uiLocale: nextLocale }).catch(() => {});
  });
  el.minimizeButton.addEventListener("click", () => bridge?.minimize());
  el.maximizeButton.addEventListener("click", () => bridge?.toggleMaximize());
  el.closeButton.addEventListener("click", () => bridge?.close());

  // Transport controls
  el.playPauseButton.addEventListener("click", () => player.togglePlayPause());
  el.stopButton.addEventListener("click", () => player.stop());
  el.prevButton.addEventListener("click", () => player.jumpRelative(-1));
  el.nextButton.addEventListener("click", () => player.jumpRelative(1));

  // Voice / Language / Speed / Pause / Output / Chime
  el.voiceSelect.addEventListener("change", () => {
    patchSettings({ voice: el.voiceSelect.value })
      .then(() => refreshStatus())
      .catch((e) => showToast(e.message, true));
  });
  el.languageSelect.addEventListener("change", () => {
    patchSettings({ language: el.languageSelect.value }).catch((e) => showToast(e.message, true));
  });
  el.speedSlider.addEventListener("input", () => setSpeed(el.speedSlider.value));
  el.speedDownButton.addEventListener("click", () => setSpeed(Number(el.speedSlider.value) - 0.05));
  el.speedUpButton.addEventListener("click", () => setSpeed(Number(el.speedSlider.value) + 0.05));
  el.pauseGapSelect.addEventListener("change", () => {
    if (player.mode !== "idle") {
      el.pauseGapSelect.value = String(state.settings?.pauseGapMs ?? 500);
      showToast(tr("lockedTooltip"), true);
      return;
    }
    const gap = Number(el.pauseGapSelect.value);
    patchSettings({ pauseGapMs: gap }).catch((e) => showToast(e.message, true));
    renderPrompter();
  });
  el.outputDeviceSelect.addEventListener("change", async () => {
    const deviceId = el.outputDeviceSelect.value;
    el.outputDeviceSelect.disabled = true;
    try {
      await player.ensureAudioContext(deviceId);
      await patchSettings({ outputDeviceId: deviceId });
      showToast(tr("toastDeviceChanged"));
    } catch (err) {
      el.outputDeviceSelect.value = state.settings?.outputDeviceId || "";
      showToast(err.message, true);
    } finally {
      player.updateTransportUi();
    }
  });
  el.refreshDevicesButton.addEventListener("click", populateOutputDevices);
  el.chimeToggle.addEventListener("change", () => {
    patchSettings({ chimeEnabled: el.chimeToggle.checked }).catch(() => {});
  });

  // Advanced Voice Controls Drawer (Tone/EQ/Compressor/Sentence Gap/Quality)
  el.voiceControlsToggle.addEventListener("click", () => {
    const opening = el.voiceControlsDrawer.hidden;
    el.voiceControlsDrawer.hidden = !opening;
    el.voiceControlsToggle.setAttribute("aria-expanded", String(opening));
    refreshScrollRails();
  });

  const scheduleDspSave = (updates) => {
    if (state.settings) Object.assign(state.settings, updates);
    applySettingsToControls();
    clearTimeout(dspSaveTimer);
    dspSaveTimer = setTimeout(() => {
      patchSettings(updates).catch(() => {});
    }, 180);
  };

  for (const btn of el.tonePresetButtons) {
    btn.addEventListener("click", () => {
      const name = btn.dataset.tone;
      const p = TONE_PRESETS[name];
      if (!p) return;
      patchSettings({ tonePreset: name, ...p }).catch((e) => showToast(e.message, true));
    });
  }

  el.compressorToggle.addEventListener("change", () => {
    scheduleDspSave({ compressorEnabled: el.compressorToggle.checked, tonePreset: "custom" });
  });
  el.eqBassSlider.addEventListener("input", () => {
    scheduleDspSave({ eqBass: Number(el.eqBassSlider.value), tonePreset: "custom" });
  });
  el.eqMidSlider.addEventListener("input", () => {
    scheduleDspSave({ eqMid: Number(el.eqMidSlider.value), tonePreset: "custom" });
  });
  el.eqTrebleSlider.addEventListener("input", () => {
    scheduleDspSave({ eqTreble: Number(el.eqTrebleSlider.value), tonePreset: "custom" });
  });
  el.voiceGainSlider.addEventListener("input", () => {
    scheduleDspSave({ voiceGain: Number(el.voiceGainSlider.value) / 100 });
  });
  el.sentenceGapSelect.addEventListener("change", () => {
    if (player.mode !== "idle") {
      el.sentenceGapSelect.value = String(state.settings?.sentenceGapMs ?? 180);
      showToast(tr("lockedTooltip"), true);
      return;
    }
    patchSettings({ sentenceGapMs: Number(el.sentenceGapSelect.value) }).catch(() => {});
    renderPrompter();
  });
  el.drawerTotalStep.addEventListener("change", () => {
    if (player.mode !== "idle") {
      el.drawerTotalStep.value = String(state.settings?.totalStep ?? 8);
      showToast(tr("lockedTooltip"), true);
      return;
    }
    const steps = Number(el.drawerTotalStep.value);
    el.settingsTotalStep.value = String(steps);
    patchSettings({ totalStep: steps }).catch(() => {});
  });
  el.resetToneButton.addEventListener("click", () => {
    patchSettings({ tonePreset: "flat", ...TONE_PRESETS.flat, voiceGain: 1.0 }).catch(() => {});
  });

  el.previewVoiceButton.addEventListener("click", async () => {
    const runId = player.runId;
    player.previewPending = true;
    player.updateTransportUi();
    try {
      const ctx = await player.ensureAudioContext();
      if (runId !== player.runId) return;
      if (player.previewSource) {
        try {
          player.previewSource.stop();
        } catch {}
        player.previewSource = null;
      }
      const sample = state.settings?.language === "en"
        ? "Welcome to Sunday worship. Announcements will begin shortly."
        : "샬롬, 주일 예배 광고를 안내해 드리겠습니다.";
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sample,
          voice: el.voiceSelect.value,
          lang: el.languageSelect.value,
          speed: Number(el.speedSlider.value),
          totalStep: state.settings?.totalStep || 8,
        }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Preview failed");
      const buf = await res.arrayBuffer();
      if (ctx.state !== "running") await ctx.resume();
      const audioBuf = await ctx.decodeAudioData(buf.slice(0));
      if (runId !== player.runId) return;
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.connect(player.voiceInputNode || player.gainNode);
      player.previewSource = src;
      src.onended = () => {
        if (player.previewSource === src) player.previewSource = null;
        player.updateTransportUi();
      };
      src.start();
    } catch (err) {
      showToast(tr("toastPreviewFailed", { msg: err.message }), true);
    } finally {
      player.previewPending = false;
      player.updateTransportUi();
    }
  });

  // Scripts sidebar & editor
  el.newScriptButton.addEventListener("click", () => createScript());
  el.importScriptButton.addEventListener("click", async () => {
    if (!bridge) return;
    const res = await bridge.openTextFile();
    if (!res || res.canceled) return;
    await createScript({ title: res.title, content: res.content });
    showToast(tr("toastImported", { title: res.title }));
  });
  el.scriptSearchInput.addEventListener("input", () => {
    state.searchQuery = el.scriptSearchInput.value;
    renderScriptsList();
  });

  el.scriptTitleInput.addEventListener("input", scheduleSaveScript);
  el.scriptDateInput.addEventListener("change", scheduleSaveScript);
  const field = el.scriptTextarea;
  let isComposing = false;
  const updatePlaySelectionVisibility = () => {
    const hasTextSelection = field.selectionStart !== field.selectionEnd
      && Boolean(field.value.slice(field.selectionStart, field.selectionEnd).trim());
    el.playSelection.hidden = !hasTextSelection;
  };
  field.addEventListener("scroll", syncPromptScroll);
  field.addEventListener("wheel", () => { manualScrollUntil = performance.now() + 2500; }, { passive: true });
  field.addEventListener("select", updatePlaySelectionVisibility);
  field.addEventListener("keyup", updatePlaySelectionVisibility);
  field.addEventListener("click", (ev) => {
    updatePlaySelectionVisibility();
    if (!ev.altKey) return;
    const pos = findPositionForCharOffset(state.parsed.segments,
      field.selectionDirection === "backward" ? field.selectionStart : field.selectionEnd);
    if (ev.shiftKey) setEndMarker(pos);
    else setStartMarker(pos);
  });
  field.addEventListener("dblclick", () => {
    if (!state.parsed.segments.length) return;
    const startIdx = field.selectionStart;
    const endIdx = field.selectionEnd;
    const selected = field.value.slice(startIdx, endIdx);
    const leadingWs = selected.search(/\S/);
    if (leadingWs < 0) return;
    const pos = findPositionForCharOffset(state.parsed.segments, startIdx + leadingWs + 1);
    field.setSelectionRange(startIdx + leadingWs, startIdx + leadingWs);
    el.playSelection.hidden = true;
    state.endPos = null;
    setStartMarker(pos);
    player.start(pos, null, { withChime: false });
  });
  el.playSelection.addEventListener("click", () => {
    if (field.selectionStart === field.selectionEnd) return;
    const selected = field.value.slice(field.selectionStart, field.selectionEnd);
    if (!selected.trim()) return;
    const start = findPositionForCharOffset(state.parsed.segments, field.selectionStart + selected.search(/\S/) + 1);
    const end = findPositionForCharOffset(state.parsed.segments, field.selectionStart + selected.trimEnd().length);
    field.setSelectionRange(field.selectionEnd, field.selectionEnd);
    el.playSelection.hidden = true;
    setStartMarker(start);
    setEndMarker(end);
    player.start(start, end, { withChime: false });
  });
  field.addEventListener("compositionstart", () => {
    isComposing = true;
  });
  field.addEventListener("input", () => {
    manualScrollUntil = performance.now() + 2200;
    el.playSelection.hidden = true;
    renderPrompter();
    if (isComposing) {
      if (player.mode !== "idle" && player.queue[player.currentIdx]) {
        for (let i = 0; i < player.currentIdx; i++) markSentenceSpoken(player.queue[i].segmentIndex);
        if (player.inGap) markSentenceSpoken(player.queue[player.currentIdx].segmentIndex);
        else highlightActiveSentence(player.queue[player.currentIdx].segmentIndex);
      }
      return;
    }
    state.startPos = state.endPos = null;
    player.refreshUpcoming();
    scheduleSaveScript();
  });
  field.addEventListener("compositionend", () => {
    isComposing = false;
    state.startPos = state.endPos = null;
    renderPrompter();
    player.refreshUpcoming();
    scheduleSaveScript();
  });
  el.clearRangeButton.addEventListener("click", () => {
    state.startPos = null;
    state.endPos = null;
    renderMarkers();
  });

  el.fontDownButton.addEventListener("click", () => {
    const next = Math.max(14, (state.settings?.fontSize || 22) - 2);
    el.prompterScroll.style.fontSize = `${next}px`;
    patchSettings({ fontSize: next }).catch(() => {});
  });
  el.fontUpButton.addEventListener("click", () => {
    const next = Math.min(42, (state.settings?.fontSize || 22) + 2);
    el.prompterScroll.style.fontSize = `${next}px`;
    patchSettings({ fontSize: next }).catch(() => {});
  });
  el.exportScriptButton.addEventListener("click", async () => {
    if (!bridge) return;
    const name = (el.scriptTitleInput.value.trim() || "announcement").replace(/[\\/:*?"<>|]/g, "_");
    const res = await bridge.saveTextFile({
      title: "Export script",
      defaultPath: `${name}.txt`,
      text: el.scriptTextarea.value,
    });
    if (!res.canceled) showToast(tr("toastExported"));
  });
  if (el.copyObsAnnouncementsButton) {
    el.copyObsAnnouncementsButton.addEventListener("click", async () => {
      const obsUrl = state.status?.announcementsObsUrl || "http://127.0.0.1:49161/announcements";
      try {
        if (bridge?.copyText) await bridge.copyText(obsUrl);
        else await navigator.clipboard.writeText(obsUrl);
        showToast(tr("toastObsAnnouncementsCopied"));
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // Settings modal
  const closeSettingsModal = () => {
    el.settingsModal.hidden = true;
    for (const child of document.querySelector(".shell").children) child.inert = false;
    el.settingsButton.focus();
  };
  el.settingsButton.addEventListener("click", () => openSettingsModal());
  el.settingsCloseButton.addEventListener("click", closeSettingsModal);
  if (el.settingsTabBtnAnnouncements) {
    el.settingsTabBtnAnnouncements.addEventListener("click", () => setSettingsTab("announcements"));
  }
  if (el.settingsTabBtnLive) {
    el.settingsTabBtnLive.addEventListener("click", () => setSettingsTab("live"));
  }
  document.getElementById("settingsTabBtnSharing").addEventListener("click", () => setSettingsTab("sharing"));
  el.settingsChimeIntro.addEventListener("change", updateChimeFields);
  el.settingsChimeOutro.addEventListener("change", updateChimeFields);
  el.settingsChimeVolume.addEventListener("input", () => {
    el.chimeVolumeValue.textContent = `${Math.round(Number(el.settingsChimeVolume.value) * 100)}%`;
  });
  el.downloadModelButton.addEventListener("click", async () => {
    try {
      const res = await apiJson("/api/model/download", { method: "POST" });
      showToast(res.alreadyReady ? tr("toastModelAlreadyReady") : tr("toastModelDownloadStarted"));
      refreshStatus();
    } catch (err) {
      showToast(err.message, true);
    }
  });
  el.pickIntroChimeButton.addEventListener("click", async () => {
    const res = await bridge?.selectAudioFile();
    if (res && !res.canceled) {
      el.settingsCustomIntroPath.value = res.filePath;
      el.settingsChimeIntro.value = "custom";
    updateChimeFields();
    }
  });
  el.pickOutroChimeButton.addEventListener("click", async () => {
    const res = await bridge?.selectAudioFile();
    if (res && !res.canceled) {
      el.settingsCustomOutroPath.value = res.filePath;
      el.settingsChimeOutro.value = "custom";
    updateChimeFields();
    }
  });
  async function testChime(kind, preset) {
    if (player.mode !== "idle") return;
    const runId = player.runId;
    try {
      const ctx = await player.ensureAudioContext();
      if (runId === player.runId) await chimePlayer.play(ctx, player.gainNode, preset, kind, Number(el.settingsChimeVolume.value));
    } catch (err) {
      showToast(err.message, true);
    }
  }
  el.testIntroChimeButton.addEventListener("click", () => testChime("intro", el.settingsChimeIntro.value));
  el.testOutroChimeButton.addEventListener("click", () => testChime("outro", el.settingsChimeOutro.value));
  el.settingsSaveButton.addEventListener("click", async () => {
    try {
      await patchSettings({
        totalStep: Number(el.settingsTotalStep.value),
        chimeIntro: el.settingsChimeIntro.value,
        chimeOutro: el.settingsChimeOutro.value,
        chimeCustomIntroPath: el.settingsCustomIntroPath.value,
        chimeCustomOutroPath: el.settingsCustomOutroPath.value,
        chimeVolume: Number(el.settingsChimeVolume.value),
        pronunciationMap: el.settingsPronunciationMap.value,
        ...(liveView ? liveView.collectSettingsUpdates() : {}),
      });
      if (liveView) liveView.refreshStatus();
      refreshStatus();
      el.settingsMessage.textContent = tr("settingsSavedMsg");
      showToast(tr("toastSettingsSaved"));
      setTimeout(() => closeSettingsModal(), 350);
    } catch (err) {
      el.settingsMessage.textContent = err.message;
      showToast(tr("toastSaveFailed", { msg: err.message }), true);
    }
  });

  // About modal
  el.aboutButton.addEventListener("click", () => { el.aboutModal.hidden = false; });
  el.aboutCloseButton.addEventListener("click", () => { el.aboutModal.hidden = true; });

  // Backdrop click close
  for (const modal of [el.settingsModal, el.aboutModal]) {
    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) {
        if (modal === el.settingsModal) closeSettingsModal();
        else modal.hidden = true;
      }
    });
  }

  // Keyboard shortcuts
  window.addEventListener("keydown", (ev) => {
    if (ev.isComposing) return;
    if (!el.settingsModal.hidden) {
      if (ev.key === "Escape") closeSettingsModal();
      return;
    }
    const inEditable = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    const inLiveTab = Boolean(liveView && liveView.isLiveTabActive());
    if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter" && !inLiveTab) {
      ev.preventDefault();
      player.togglePlayPause();
    } else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "s" && !inLiveTab) {
      ev.preventDefault();
      saveActiveScript();
    } else if (ev.key === "Escape") {
      if (!el.settingsModal.hidden) closeSettingsModal();
      else if (!el.aboutModal.hidden) el.aboutModal.hidden = true;
      else if (!inLiveTab) player.stop();
    } else if (ev.key === " " && !inEditable && !inLiveTab) {
      ev.preventDefault();
      player.togglePlayPause();
    }
  });

  // Device hot-plug updates
  if (navigator.mediaDevices?.addEventListener) {
    navigator.mediaDevices.addEventListener("devicechange", populateOutputDevices);
  }
}

// --- Boot ----------------------------------------------------------------

const liveView = createLiveViewController({
  bridge,
  apiJson,
  tr,
  showToast,
  getSettings: () => state.settings,
  patchSettings,
  getStatus: () => state.status,
  onOpenSettings: (tab = "live") => openSettingsModal(tab),
  onSwitchToLive: () => {
    player.stop();
    refreshScrollRails();
  },
});

async function boot() {
  bindEvents();
  liveView.bindEvents();
  try {
    if (bridge) {
      const cfg = await bridge.getConfig();
      el.aboutVersion.textContent = cfg.version || "1.0.0";
    }
    const settingsRes = await apiJson("/api/settings");
    state.settings = settingsRes.settings;
    state.status = settingsRes.status;
    applyUiLocale(state.settings.uiLocale || "ko");
    applySettingsToControls();
    updateEngineBadge();
    await populateOutputDevices();

    const scriptsRes = await apiJson("/api/scripts");
    state.scripts = scriptsRes.scripts || [];
    if (state.scripts.length) {
      selectScript(state.scripts[0].id);
    } else {
      await createScript();
    }

    if (state.status?.supertonic?.state === "loading") {
      state.statusPollTimer = setTimeout(refreshStatus, 1000);
    }
    liveView.refreshStatus();
  } catch (err) {
    showToast(tr("toastInitError", { msg: err.message }), true);
    el.engineBadge.textContent = tr("badgeStartupError");
    el.engineBadge.dataset.state = "error";
    el.engineBadge.hidden = false;
  }
}

boot();
