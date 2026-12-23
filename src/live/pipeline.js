import os from "node:os";
import QRCode from "qrcode";
import { HlsBroadcaster, encodeWavToMp3Buffer } from "./hls-broadcaster.js";
import { createListenerServer } from "./listener-server.js";
import { OpenAiCompatTranslator } from "./translator.js";
import { SttWorkerClient } from "./stt-client.js";
import { TunnelManager } from "./tunnel-manager.js";
import {
  TRANSLATEGEMMA_MODELS,
  downloadCloudflared,
  downloadLlamaServer,
  downloadLocalTranslatorModel,
  downloadSttPack,
  findLlamaServerBinary,
  getLocalTranslatorModelPath,
  isLocalTranslatorReady,
  isLocalTranslatorReadySync,
  isSttPackReady,
  isSttPackReadySync,
  sttModelsDir,
} from "./asset-manager.js";
import { LocalLlamaManager } from "./local-llama-manager.js";

const MAX_UTTERANCES = 50;
const MAX_TTS_QUEUE = 2;
const STALE_AUDIO_MS = 9000;

function detectLanIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(ifaces)) {
    const isPhysical = /^(en|eth|wlan)\d+/i.test(name);
    for (const info of list || []) {
      if (info.family === "IPv4" && !info.internal) {
        candidates.push({ address: info.address, isPhysical });
      }
    }
  }
  const preferred = candidates.find((c) => c.isPhysical) || candidates[0];
  return preferred ? preferred.address : "127.0.0.1";
}

export function createLivePipeline({ appRoot, dataRoot, getSettings, getSecret, synthesizeEnglish }) {
  const listenerPort = Number(process.env.SHALOMCAST_LISTENER_PORT || 49161);
  const hlsBroadcaster = new HlsBroadcaster();
  const translator = new OpenAiCompatTranslator();
  const tunnel = new TunnelManager({ dataRoot, targetPort: listenerPort });
  const localLlama = new LocalLlamaManager({ dataRoot });
  const recommendedTier = os.totalmem() >= 28 * 1024 ** 3 ? "12b" : "4b";

  let mode = "idle"; // idle | live | paused
  let nextSeq = 1;
  let utterances = []; // ring buffer of immutable Utterance records
  let boothClients = new Set();
  let boothAudioCache = new Map(); // seq -> wavBuffer (keep last 8)
  let ttsQueue = [];
  let ttsBusy = false;
  let droppedCount = 0;
  let sttDownloadJob = null;
  let cfDownloadJob = null;
  let translatorDownloadJob = null;
  let lastError = null;
  let metrics = { sttMs: 0, translateMs: 0, ttsMs: 0, vadActive: false, vadProb: 0, lagMs: 0 };
  let demoRunning = false;
  let demoTimer = null;
  let demoIdx = 0;

  const sttClient = new SttWorkerClient({
    onTranscript: (ev) => {
      if (mode !== "live") return;
      handleKoreanTranscript(ev).catch((err) => {
        lastError = err.message;
        broadcastBooth("status", getStatusPayloadSync());
      });
    },
    onVad: (ev) => {
      metrics.vadActive = Boolean(ev.active);
      metrics.vadProb = Number(ev.prob || 0);
      broadcastBooth("vad", { active: metrics.vadActive, prob: metrics.vadProb });
    },
    onError: (msg) => {
      lastError = msg;
      broadcastBooth("status", getStatusPayloadSync());
    },
  });

  const listenerServer = createListenerServer({
    appRoot,
    host: process.env.SHALOMCAST_LISTENER_HOST || "0.0.0.0",
    port: listenerPort,
    hlsBroadcaster,
    getAudioWav: (seq) => boothAudioCache.get(Number(seq))?.wavBuffer || null,
    getAudioMp3: (seq) => boothAudioCache.get(Number(seq))?.mp3Buffer || null,
    getSnapshot: () => ({
      mode,
      churchName: getSettings().liveChurchName || "ShalomCast Live",
      utterances,
    }),
  });

  function broadcastBooth(eventName, payload) {
    const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of Array.from(boothClients)) {
      if (res.destroyed || res.writableEnded) {
        boothClients.delete(res);
        continue;
      }
      try { res.write(chunk); } catch { boothClients.delete(res); }
    }
  }

  function pushUtterance(utt) {
    const existingIdx = utterances.findIndex((u) => u.seq === utt.seq);
    if (existingIdx >= 0) utterances[existingIdx] = utt;
    else utterances.push(utt);
    while (utterances.length > MAX_UTTERANCES) utterances.shift();
    broadcastBooth("utterance", utt);
    listenerServer.broadcastSse("utterance", {
      seq: utt.seq,
      ko: utt.ko,
      en: utt.en,
      status: utt.status,
      startedAtMs: utt.startedAtMs,
      audioDurationMs: utt.audioDurationMs || 0,
      hlsDelayMs: utt.hlsDelayMs || 0,
      voicedAtMs: utt.voicedAtMs || 0,
    });
  }

  function effectivePublicUrl() {
    const settings = getSettings();
    const tStatus = tunnel.getStatus();
    if (tStatus.state === "running" && tStatus.url) return tStatus.url.replace(/\/+$/, "");
    if (settings.livePublicUrl) return settings.livePublicUrl.trim().replace(/\/+$/, "");
    return `http://${detectLanIp()}:${listenerServer.port || listenerPort}`;
  }

  function getStatusPayloadSync() {
    const settings = getSettings();
    const activePort = listenerServer.port || listenerPort;
    const localUrl = `http://127.0.0.1:${activePort}`;
    const lanUrl = `http://${detectLanIp()}:${activePort}`;
    return {
      mode,
      churchName: settings.liveChurchName || "ShalomCast Live",
      localUrl,
      listenerUrl: lanUrl,
      publicUrl: effectivePublicUrl(),
      configuredPublicUrl: settings.livePublicUrl || "",
      subtitlesUrl: `${localUrl}/subtitles?bg=transparent&size=42`,
      listeners: listenerServer.listenerCount,
      demoRunning,
      droppedCount,
      ttsQueueDepth: ttsQueue.length,
      metrics,
      lastError,
      hasOpenaiKey: Boolean(getSecret("openaiApiKey")),
      hasTunnelToken: Boolean(getSecret("cloudflareTunnelToken")),
      sttInstalled: isSttPackReadySync(dataRoot),
      sttReady: sttClient.ready,
      sttDownload: sttDownloadJob,
      cfDownload: cfDownloadJob,
      tunnel: tunnel.getStatus(),
      localTranslator: {
        mode: settings.liveTranslatorMode || "cloud",
        tier: settings.liveLocalModelTier || recommendedTier,
        recommendedTier,
        llamaInstalled: Boolean(findLlamaServerBinary(dataRoot)),
        ready4b: isLocalTranslatorReadySync(dataRoot, "4b"),
        ready12b: isLocalTranslatorReadySync(dataRoot, "12b"),
        llamaStatus: localLlama.getStatus(),
        downloadJob: translatorDownloadJob,
      },
      hls: hlsBroadcaster.getStats(),
    };
  }

  async function getStatus() {
    const [sttInstalled, ready4b, ready12b] = await Promise.all([
      isSttPackReady(dataRoot),
      isLocalTranslatorReady(dataRoot, "4b"),
      isLocalTranslatorReady(dataRoot, "12b"),
    ]);
    const base = getStatusPayloadSync();
    return {
      ...base,
      sttInstalled,
      localTranslator: {
        ...base.localTranslator,
        ready4b,
        ready12b,
      },
    };
  }

  function enqueueTts(utt) {
    // Anti-drift: keep queue bounded to MAX_TTS_QUEUE. Drop oldest queued audio if overwhelmed.
    while (ttsQueue.length >= MAX_TTS_QUEUE) {
      const stale = ttsQueue.shift();
      droppedCount += 1;
      pushUtterance({ ...stale, status: "dropped" });
    }
    ttsQueue.push(utt);
    drainTtsQueue();
  }

  async function drainTtsQueue() {
    if (ttsBusy) return;
    ttsBusy = true;
    try {
      while (ttsQueue.length > 0 && mode !== "idle") {
        const utt = ttsQueue.shift();
        const ageMs = Date.now() - utt.startedAtMs;
        if (ageMs > STALE_AUDIO_MS) {
          droppedCount += 1;
          pushUtterance({ ...utt, status: "dropped" });
          continue;
        }
        // Dynamic speed catch-up so a 45-min sermon never drifts behind the pastor.
        const lagMs = Math.max(ageMs, Math.round(hlsBroadcaster.getStats().queuedAudioSec * 1000));
        const speed = ttsQueue.length >= 2 || lagMs > 5500
          ? 1.22
          : ttsQueue.length >= 1 || lagMs > 3000
            ? 1.12
            : 1.0;

        const settings = getSettings();
        const startedAt = Date.now();
        try {
          const result = await synthesizeEnglish(utt.en, {
            voice: settings.liveVoice || "F1",
            lang: "en",
            speed,
            totalStep: 5,
            skipPronunciationMap: true,
          });
          metrics.ttsMs = Date.now() - startedAt;
          metrics.lagMs = Date.now() - utt.startedAtMs;

          const { queuedBeforeSec } = hlsBroadcaster.pushWavBuffer(result.wavBuffer);
          const mp3Buffer = encodeWavToMp3Buffer(result.wavBuffer);
          boothAudioCache.set(utt.seq, { wavBuffer: result.wavBuffer, mp3Buffer });
          while (boothAudioCache.size > 12) {
            const firstKey = boothAudioCache.keys().next().value;
            boothAudioCache.delete(firstKey);
          }
          const voiced = {
            ...utt,
            status: "voiced",
            audioDurationMs: Math.round(result.durationSec * 1000),
            hlsDelayMs: Math.round((queuedBeforeSec || 0) * 1000),
            voicedAtMs: Date.now(),
            speed,
          };
          pushUtterance(voiced);
          if (settings.liveBoothOutputEnabled) {
            broadcastBooth("booth-audio", { seq: utt.seq, durationMs: voiced.audioDurationMs });
          }
        } catch (err) {
          lastError = `Live TTS error: ${err.message}`;
        }
        broadcastBooth("status", getStatusPayloadSync());
      }
    } finally {
      ttsBusy = false;
    }
  }

  async function handleKoreanTranscript(ev) {
    const ko = String(ev.ko || "").trim();
    if (!ko) return;
    metrics.sttMs = ev.sttMs || 0;
    lastError = null;
    const seq = nextSeq++;
    const baseUtt = {
      seq,
      startedAtMs: ev.startedAtMs || Date.now(),
      endedAtMs: ev.endedAtMs || Date.now(),
      ko,
      en: "",
      status: "partial",
      audioDurationMs: 0,
    };
    broadcastBooth("utterance", baseUtt);

    const settings = getSettings();
    const translatorMode = settings.liveTranslatorMode || "cloud";
    const trConfig = translatorMode === "local-gemma"
      ? {
          mode: "local-gemma",
          tier: settings.liveLocalModelTier || recommendedTier,
          endpoint: localLlama.baseUrl,
          glossary: settings.liveGlossary,
        }
      : {
          mode: "cloud",
          endpoint: settings.liveTranslatorEndpoint,
          model: settings.liveTranslatorModel,
          apiKey: getSecret("openaiApiKey"),
          glossary: settings.liveGlossary,
        };
    const trRes = await translator.translate(ko, trConfig);
    metrics.translateMs = trRes.elapsedMs || 0;
    if (!trRes.en) return;

    const translated = { ...baseUtt, en: trRes.en, status: "translated" };
    pushUtterance(translated);
    enqueueTts(translated);
    broadcastBooth("status", getStatusPayloadSync());
  }

  async function startLive() {
    if (mode === "live") return getStatus();
    if (mode === "paused") return resumeLive();

    const ready = await isSttPackReady(dataRoot);
    if (!ready) {
      throw new Error("STT Pack (Silero VAD + Moonshine Korean) is not downloaded yet.");
    }
    const settings = getSettings();
    const translatorMode = settings.liveTranslatorMode || "cloud";
    if (translatorMode === "local-gemma") {
      const tier = settings.liveLocalModelTier || recommendedTier;
      const modelReady = await isLocalTranslatorReady(dataRoot, tier);
      if (!modelReady) {
        throw new Error(`TranslateGemma ${tier.toUpperCase()} is not downloaded yet. Open Settings → Live Translation.`);
      }
      await localLlama.ensureRunning(getLocalTranslatorModelPath(dataRoot, tier));
    } else {
      const isLocalEndpoint = /^https?:\/\/(127\.0\.0\.1|localhost|\[\:\:1\])/i.test(settings.liveTranslatorEndpoint || "");
      if (!isLocalEndpoint && !getSecret("openaiApiKey")) {
        throw new Error("OpenAI / Translator API key is missing. Set it in Settings → Live Translation.");
      }
    }

    lastError = null;
    droppedCount = 0;
    translator.resetHistory();
    hlsBroadcaster.start();
    await sttClient.init(sttModelsDir(dataRoot));
    mode = "live";
    listenerServer.broadcastSse("state", { mode, churchName: settings.liveChurchName || "ShalomCast Live" });
    broadcastBooth("status", getStatusPayloadSync());
    return getStatus();
  }

  async function pauseLive() {
    if (mode !== "live") return getStatus();
    mode = "paused";
    metrics.vadActive = false;
    await sttClient.reset();
    listenerServer.broadcastSse("state", { mode, churchName: getSettings().liveChurchName || "ShalomCast Live" });
    broadcastBooth("status", getStatusPayloadSync());
    return getStatus();
  }

  async function resumeLive() {
    if (mode !== "paused") return getStatus();
    mode = "live";
    listenerServer.broadcastSse("state", { mode, churchName: getSettings().liveChurchName || "ShalomCast Live" });
    broadcastBooth("status", getStatusPayloadSync());
    return getStatus();
  }

  function stopDemoLoop() {
    demoRunning = false;
    if (demoTimer) {
      clearTimeout(demoTimer);
      demoTimer = null;
    }
  }

  async function stopLive() {
    stopDemoLoop();
    mode = "idle";
    ttsQueue = [];
    metrics.vadActive = false;
    metrics.vadProb = 0;
    hlsBroadcaster.clearQueue();
    hlsBroadcaster.stop();
    await sttClient.dispose();
    await localLlama.stop();
    listenerServer.broadcastSse("state", { mode, churchName: getSettings().liveChurchName || "ShalomCast Live" });
    broadcastBooth("status", getStatusPayloadSync());
    return getStatus();
  }

  async function runDemo() {
    // Toggleable continuous real-time demo loop so iPhone lock-screen tests always have live speech.
    if (demoRunning) {
      stopDemoLoop();
      mode = "idle";
      hlsBroadcaster.clearQueue();
      listenerServer.broadcastSse("state", { mode, churchName: getSettings().liveChurchName || "ShalomCast Live" });
      broadcastBooth("status", getStatusPayloadSync());
      return { ok: true, demoRunning: false, mode, hls: hlsBroadcaster.getStats() };
    }

    const samples = [
      {
        ko: "성도 여러분, 주일 예배에 오신 것을 진심으로 환영합니다.",
        en: "Dear congregation, welcome warmly to our Sunday worship service.",
      },
      {
        ko: "오늘 함께 나눌 말씀은 시편 23편입니다.",
        en: "Today's scripture reading is from Psalm chapter twenty-three.",
      },
      {
        ko: "여호와는 나의 목자시니 내게 부족함이 없으리로다.",
        en: "The Lord is my shepherd; I shall not want.",
      },
      {
        ko: "이 시간 잠시 눈을 감고 함께 기도하시겠습니다.",
        en: "Let us close our eyes for a moment and pray together.",
      },
    ];

    demoRunning = true;
    demoIdx = 0;
    hlsBroadcaster.start();
    mode = "live";
    listenerServer.broadcastSse("state", { mode, churchName: getSettings().liveChurchName || "ShalomCast Live" });

    const emitOne = async () => {
      const s = samples[demoIdx % samples.length];
      demoIdx += 1;
      const seq = nextSeq++;
      const now = Date.now();
      const settings = getSettings();
      const res = await synthesizeEnglish(s.en, {
        voice: settings.liveVoice || "F1",
        lang: "en",
        speed: 1.0,
        totalStep: 5,
        skipPronunciationMap: true,
      });
      if (!demoRunning) return null;
      const { queuedBeforeSec } = hlsBroadcaster.pushWavBuffer(res.wavBuffer);
      const mp3Buffer = encodeWavToMp3Buffer(res.wavBuffer);
      boothAudioCache.set(seq, { wavBuffer: res.wavBuffer, mp3Buffer });
      while (boothAudioCache.size > 12) boothAudioCache.delete(boothAudioCache.keys().next().value);
      const voiced = {
        seq,
        startedAtMs: now,
        endedAtMs: Date.now(),
        ko: s.ko,
        en: s.en,
        status: "voiced",
        audioDurationMs: Math.round(res.durationSec * 1000),
        hlsDelayMs: Math.round((queuedBeforeSec || 0) * 1000),
        voicedAtMs: Date.now(),
      };
      pushUtterance(voiced);
      if (settings.liveBoothOutputEnabled) {
        broadcastBooth("booth-audio", { seq, durationMs: voiced.audioDurationMs });
      }
      broadcastBooth("status", getStatusPayloadSync());
      return voiced;
    };

    const scheduleNext = (lastDurationMs = 2800) => {
      if (!demoRunning) return;
      const delayMs = Math.max(1200, (lastDurationMs || 2800) + 650);
      demoTimer = setTimeout(async () => {
        if (!demoRunning) return;
        let nextDur = 2800;
        try {
          if (mode === "live") {
            const emitted = await emitOne();
            if (emitted?.audioDurationMs) nextDur = emitted.audioDurationMs;
          }
        } catch (err) {
          lastError = `Demo TTS error: ${err.message}`;
        }
        scheduleNext(nextDur);
      }, delayMs);
      if (typeof demoTimer.unref === "function") demoTimer.unref();
    };

    const first = await emitOne();
    scheduleNext(first?.audioDurationMs || 2800);
    broadcastBooth("status", getStatusPayloadSync());
    return { ok: true, demoRunning: true, mode, count: first ? 1 : 0, utterances: first ? [first] : [], hls: hlsBroadcaster.getStats() };
  }

  async function runPreflight() {
    const checks = [];
    const settings = getSettings();

    // 1. STT Pack
    const sttOk = await isSttPackReady(dataRoot);
    checks.push({
      key: "stt",
      ok: sttOk,
      detail: sttOk ? "Silero VAD + moonshine-base-ko ready" : "Not downloaded (~66 MB)",
    });

    // 2. Translator probe
    const translatorMode = settings.liveTranslatorMode || "cloud";
    if (translatorMode === "local-gemma") {
      const tier = settings.liveLocalModelTier || recommendedTier;
      const ready = await isLocalTranslatorReady(dataRoot, tier);
      if (!ready) {
        checks.push({ key: "translator", ok: false, detail: `TranslateGemma ${tier.toUpperCase()} not downloaded` });
      } else {
        try {
          await localLlama.ensureRunning(getLocalTranslatorModelPath(dataRoot, tier));
          const res = await translator.probe({
            mode: "local-gemma",
            tier,
            endpoint: localLlama.baseUrl,
            glossary: settings.liveGlossary,
          });
          checks.push({ key: "translator", ok: Boolean(res.en), detail: `${res.elapsedMs} ms (TranslateGemma ${tier.toUpperCase()})` });
        } catch (err) {
          checks.push({ key: "translator", ok: false, detail: err.message });
        }
      }
    } else {
      const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost|\[\:\:1\])/i.test(settings.liveTranslatorEndpoint || "");
      if (!isLocal && !getSecret("openaiApiKey")) {
        checks.push({ key: "translator", ok: false, detail: "API key missing" });
      } else {
        try {
          const res = await translator.probe({
            mode: "cloud",
            endpoint: settings.liveTranslatorEndpoint,
            model: settings.liveTranslatorModel,
            apiKey: getSecret("openaiApiKey"),
            glossary: settings.liveGlossary,
          });
          checks.push({ key: "translator", ok: Boolean(res.en), detail: `${res.elapsedMs} ms (${settings.liveTranslatorModel})` });
        } catch (err) {
          checks.push({ key: "translator", ok: false, detail: err.message });
        }
      }
    }

    // 3. Supertonic English TTS
    try {
      const t0 = Date.now();
      const tts = await synthesizeEnglish("Welcome to worship.", {
        voice: settings.liveVoice || "F1",
        lang: "en",
        speed: 1.0,
        totalStep: 5,
        skipPronunciationMap: true,
      });
      checks.push({ key: "tts", ok: tts.wavBuffer.length > 1000, detail: `${Date.now() - t0} ms (Supertonic 3 EN)` });
    } catch (err) {
      checks.push({ key: "tts", ok: false, detail: err.message });
    }

    // 4. Local listener server
    try {
      const r = await fetch(`http://127.0.0.1:${listenerServer.port || listenerPort}/health`);
      checks.push({ key: "listener", ok: r.ok, detail: `127.0.0.1:${listenerServer.port || listenerPort}` });
    } catch (err) {
      checks.push({ key: "listener", ok: false, detail: err.message });
    }

    // 5. Public round-trip probe (when configured or tunnel running)
    const pub = effectivePublicUrl();
    if (/^https:\/\//i.test(pub)) {
      try {
        const ctrl = new AbortController();
        const tm = setTimeout(() => ctrl.abort(), 5000);
        const r = await fetch(`${pub}/health`, { signal: ctrl.signal });
        clearTimeout(tm);
        checks.push({ key: "public", ok: r.ok, detail: r.ok ? `${pub} reachable` : `HTTP ${r.status}` });
      } catch {
        checks.push({ key: "public", ok: false, detail: `${pub} offline (start tunnel)` });
      }
    } else {
      checks.push({ key: "public", ok: true, detail: `LAN ready (${pub})` });
    }

    return { ok: checks.every((c) => c.ok), checks };
  }

  function startSttDownload() {
    if (sttDownloadJob?.running) return sttDownloadJob;
    const job = {
      running: true,
      status: "starting",
      file: "",
      completedFiles: 0,
      totalFiles: 5,
      totalBytesReceived: 0,
      totalExpectedBytes: 69446586,
      error: null,
    };
    sttDownloadJob = job;
    downloadSttPack(dataRoot, (ev) => {
      Object.assign(job, ev);
      broadcastBooth("status", getStatusPayloadSync());
    })
      .then(() => {
        job.status = "done";
      })
      .catch((err) => {
        job.status = "error";
        job.error = err.message;
      })
      .finally(() => {
        job.running = false;
        broadcastBooth("status", getStatusPayloadSync());
      });
    return job;
  }

  function startCloudflaredDownload() {
    if (cfDownloadJob?.running) return cfDownloadJob;
    const job = { running: true, status: "starting", file: "", receivedBytes: 0, totalBytes: 0, error: null };
    cfDownloadJob = job;
    downloadCloudflared(dataRoot, (ev) => {
      Object.assign(job, ev);
      broadcastBooth("status", getStatusPayloadSync());
    })
      .then(() => { job.status = "done"; })
      .catch((err) => { job.status = "error"; job.error = err.message; })
      .finally(() => {
        job.running = false;
        broadcastBooth("status", getStatusPayloadSync());
      });
    return job;
  }

  async function generateQr(format = "svg", targetUrl = "") {
    const url = targetUrl || effectivePublicUrl();
    if (format === "png") {
      const dataUrl = await QRCode.toDataURL(url, { width: 1024, margin: 2, color: { dark: "#000000", light: "#ffffff" } });
      return { url, dataUrl };
    }
    const svg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#111418", light: "#ffffff" } });
    return { url, svg };
  }

  function startTranslatorDownload(rawTier) {
    if (translatorDownloadJob?.running) return translatorDownloadJob;
    const tier = rawTier === "12b" ? "12b" : "4b";
    const spec = TRANSLATEGEMMA_MODELS[tier];
    const job = {
      running: true,
      tier,
      status: "starting",
      stage: "llama-server",
      file: "",
      receivedBytes: 0,
      totalBytes: spec.expectedBytes,
      error: null,
    };
    translatorDownloadJob = job;

    (async () => {
      job.stage = "llama-server";
      await downloadLlamaServer(dataRoot, (ev) => {
        job.file = ev.file || "llama-server";
        job.status = ev.status || "downloading";
        if (ev.receivedBytes !== undefined) job.receivedBytes = ev.receivedBytes;
        if (ev.totalBytes) job.totalBytes = ev.totalBytes;
        broadcastBooth("status", getStatusPayloadSync());
      });
      job.stage = "model";
      job.receivedBytes = 0;
      job.totalBytes = spec.expectedBytes;
      await downloadLocalTranslatorModel(dataRoot, tier, (ev) => {
        job.file = ev.file || spec.filename;
        job.status = ev.status || "downloading";
        if (ev.receivedBytes !== undefined) job.receivedBytes = ev.receivedBytes;
        if (ev.totalBytes) job.totalBytes = ev.totalBytes;
        broadcastBooth("status", getStatusPayloadSync());
      });
      job.status = "done";
      job.stage = "done";
    })()
      .catch((err) => {
        job.status = "error";
        job.error = err.message;
      })
      .finally(() => {
        job.running = false;
        broadcastBooth("status", getStatusPayloadSync());
      });
    return job;
  }

  async function testTranslate(rawText) {
    const ko = String(rawText || "성도 여러분, 주일 예배에 오신 것을 환영합니다.").trim();
    const settings = getSettings();
    const translatorMode = settings.liveTranslatorMode || "cloud";
    if (translatorMode === "local-gemma") {
      const tier = settings.liveLocalModelTier || recommendedTier;
      await localLlama.ensureRunning(getLocalTranslatorModelPath(dataRoot, tier));
      const res = await translator.probe({
        mode: "local-gemma",
        tier,
        endpoint: localLlama.baseUrl,
        glossary: settings.liveGlossary,
      });
      return { ok: true, ko, en: res.en, elapsedMs: res.elapsedMs, mode: "local-gemma", model: res.model };
    }
    const res = await translator.probe({
      mode: "cloud",
      endpoint: settings.liveTranslatorEndpoint,
      model: settings.liveTranslatorModel,
      apiKey: getSecret("openaiApiKey"),
      glossary: settings.liveGlossary,
    });
    return { ok: true, ko, en: res.en, elapsedMs: res.elapsedMs, mode: "cloud", model: res.model };
  }

  return {
    get listenerPort() { return listenerServer.port || listenerPort; },
    get mode() { return mode; },
    hlsBroadcaster,
    listenerServer,
    tunnel,
    localLlama,
    async startServer() {
      await listenerServer.start();
    },
    async stopAll() {
      await stopLive();
      await localLlama.stop();
      await tunnel.stop();
      await listenerServer.stop();
      for (const res of boothClients) {
        try { res.end(); } catch {}
      }
      boothClients.clear();
    },
    killSync() {
      localLlama.killSync();
      tunnel.killSync();
    },
    getStatus,
    getStatusPayloadSync,
    attachBoothEvents(req, res) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
      });
      res.write(`event: init\ndata: ${JSON.stringify({ status: getStatusPayloadSync(), utterances })}\n\n`);
      boothClients.add(res);
      const cleanup = () => boothClients.delete(res);
      req.on("close", cleanup);
      res.on("close", cleanup);
      res.on("error", cleanup);
    },
    pushAudioPcm16(int16Buf) {
      if (mode !== "live") return;
      sttClient.pushPcm16(int16Buf);
    },
    getBoothAudio(seq) {
      return boothAudioCache.get(Number(seq))?.wavBuffer || null;
    },
    startLive,
    pauseLive,
    resumeLive,
    stopLive,
    clearTranscript() {
      utterances = [];
      listenerServer.broadcastSse("clear", {});
      broadcastBooth("clear", {});
    },
    runDemo,
    runPreflight,
    startSttDownload,
    startCloudflaredDownload,
    startTranslatorDownload,
    testTranslate,
    generateQr,
    async startTunnel(modeReq = "named") {
      const settings = getSettings();
      const res = await tunnel.start({
        mode: modeReq === "quick" ? "quick" : "named",
        token: getSecret("cloudflareTunnelToken"),
        publicUrl: settings.livePublicUrl,
      });
      broadcastBooth("status", getStatusPayloadSync());
      return res;
    },
    async stopTunnel() {
      await tunnel.stop();
      broadcastBooth("status", getStatusPayloadSync());
      return tunnel.getStatus();
    },
  };
}
