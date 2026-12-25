import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import fsp from "node:fs/promises";
import { tmpdir, totalmem } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Worker } from "node:worker_threads";
import {
  DEFAULT_VOICE_ID,
  SUPERTONIC_VOICES,
  computeSpeechEnvelope,
  detectLanguageForText,
  downloadSupertonicModel,
  isSupertonicModelReady,
} from "./supertonic.js";
import { createSecretStore } from "./secrets.js";
import { createLivePipeline } from "./live/pipeline.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rendererRoot = path.join(__dirname, "renderer");
const workerPath = path.join(__dirname, "tts-worker.js");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
};

const DEFAULT_SETTINGS = {
  uiLocale: "ko", // ko | en
  ttsEngine: "auto", // auto | supertonic | native | http
  voice: DEFAULT_VOICE_ID,
  language: "auto", // auto | ko | en
  speed: 1.0,
  pauseGapMs: 500,
  sentenceGapMs: 180,
  tonePreset: "flat", // flat | warm | crisp | soft | custom
  eqBass: 0,
  eqMid: 0,
  eqTreble: 0,
  voiceGain: 1.0,
  compressorEnabled: false,
  totalStep: 8,
  outputDeviceId: "",
  chimeEnabled: true,
  chimeIntro: "bell-intro", // off | bell-intro | westminster | custom
  chimeOutro: "bell-outro", // off | bell-outro | custom
  chimeVolume: 0.65,
  chimeCustomIntroPath: "",
  chimeCustomOutroPath: "",
  httpTtsEndpoint: "http://127.0.0.1:8880/v1/audio/speech",
  httpTtsModel: "kokoro",
  httpTtsApiKey: "",
  httpTtsVoice: "",
  fontSize: 22,
  pronunciationMap: "QT=큐티\nEM=이엠\nKM=케이엠\nCM=씨엠",
  // Live Korean -> English worship translation (non-secret preferences)
  liveChurchName: "ShalomCast Live",
  livePublicUrl: "",
  liveSttEngine: "moonshine",
  liveCorrections: "",
  liveTranslatorMode: "cloud", // cloud | local-gemma
  liveLocalModelTier: totalmem() >= 28 * 1024 ** 3 ? "12b" : "4b", // 4b | 12b
  liveTranslatorEndpoint: "https://api.openai.com/v1/chat/completions",
  liveTranslatorModel: "gpt-6-luna",
  liveVoice: "F1",
  liveInputDeviceId: "",
  liveInputDeviceLabel: "",
  liveBoothOutputEnabled: false,
  liveBoothOutputDeviceId: "",
  liveGlossary: "대강절=Advent\n권사님=Senior Deaconess\n장로님=Elder\n집사님=Deacon\n성찬식=Holy Communion\n수요예배=Wednesday Worship Service\n성도 여러분=Dear congregation\n담임목사님=Senior Pastor\n부목사님=Associate Pastor\n전도사님=Pastor\n주일예배=Sunday Worship Service\n새벽기도회=Dawn Prayer Meeting\n구역예배=Small Group Worship\n통성기도=Concerted Prayer\n축도=Benediction\n봉헌=Offering\n사순절=Lent\n부활절=Easter\n추수감사절=Thanksgiving Sunday\n성탄절=Christmas",
};

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function clamp(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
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

function sanitizeId(id) {
  return String(id || "").replace(/[^a-zA-Z0-9_-]/g, "");
}

function sendJson(res, status, value) {
  if (res.headersSent) return;
  const payload = Buffer.from(`${JSON.stringify(value)}\n`);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": payload.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(payload);
}

async function readRawBody(req, limit = 8 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("Request body is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req) {
  const raw = (await readRawBody(req, 4 * 1024 * 1024)).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, { ...options, stdio: ["ignore", "ignore", "pipe"] });
    const stderr = [];
    proc.stderr.on("data", (chunk) => stderr.push(chunk));
    proc.on("error", reject);
    proc.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with ${code}: ${Buffer.concat(stderr).toString("utf8").trim()}`));
    });
  });
}

function applyPronunciationMap(text, mapText) {
  let out = String(text || "");
  const lines = String(mapText || "").split(/\r?\n/);
  const pairs = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const from = line.slice(0, eq).trim();
    const to = line.slice(eq + 1).trim();
    if (from) pairs.push([from, to]);
  }
  // Replace longer keys first to avoid partial shadowing.
  pairs.sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of pairs) {
    const isAsciiWord = /^[A-Za-z0-9._-]+$/.test(from);
    if (isAsciiWord) {
      const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, "g");
      out = out.replace(regex, to);
    } else {
      out = out.replaceAll(from, to);
    }
  }
  return out;
}

function parseWavEnvelope(wavBuffer) {
  try {
    if (!wavBuffer || wavBuffer.length < 44) return { durationSec: 0, speechStartSec: 0, speechEndSec: 0, sampleRate: 22050 };
    if (wavBuffer.toString("ascii", 0, 4) !== "RIFF" || wavBuffer.toString("ascii", 8, 12) !== "WAVE") {
      return { durationSec: 0, speechStartSec: 0, speechEndSec: 0, sampleRate: 22050 };
    }
    let offset = 12;
    let sampleRate = 22050;
    let numChannels = 1;
    let bitsPerSample = 16;
    let dataOffset = 44;
    let dataSize = wavBuffer.length - 44;

    while (offset + 8 <= wavBuffer.length) {
      const chunkId = wavBuffer.toString("ascii", offset, offset + 4);
      const chunkSize = wavBuffer.readUInt32LE(offset + 4);
      if (chunkId === "fmt " && offset + 24 <= wavBuffer.length) {
        numChannels = wavBuffer.readUInt16LE(offset + 10);
        sampleRate = wavBuffer.readUInt32LE(offset + 12);
        bitsPerSample = wavBuffer.readUInt16LE(offset + 22);
      } else if (chunkId === "data") {
        dataOffset = offset + 8;
        dataSize = Math.min(chunkSize, wavBuffer.length - dataOffset);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }

    if (bitsPerSample !== 16 || sampleRate <= 0 || numChannels <= 0) {
      return { durationSec: 0, speechStartSec: 0, speechEndSec: 0, sampleRate };
    }
    const totalFrames = Math.floor(dataSize / (2 * numChannels));
    const samples = new Float32Array(totalFrames);
    for (let i = 0; i < totalFrames; i += 1) {
      samples[i] = wavBuffer.readInt16LE(dataOffset + i * 2 * numChannels) / 32768;
    }
    const durationSec = totalFrames / sampleRate;
    const { speechStartSec, speechEndSec } = computeSpeechEnvelope(samples, sampleRate);
    return { durationSec, speechStartSec, speechEndSec, sampleRate };
  } catch {
    return { durationSec: 0, speechStartSec: 0, speechEndSec: 0, sampleRate: 22050 };
  }
}

function detectNativeVoices() {
  const voices = [{ id: "system_default", gender: "U", label: "System Default (OS 기본 음성)" }];
  if (process.platform === "darwin") {
    const result = spawnSync("say", ["-v", "?"], { encoding: "utf8" });
    if (result.status === 0) {
      for (const line of result.stdout.split(/\r?\n/)) {
        const match = /^(.+?)\s+([a-z]{2})[_-]([A-Z]{2})\s+#/.exec(line.trim());
        if (match && (match[2] === "ko" || match[2] === "en")) {
          const name = match[1].trim();
          voices.push({ id: name, gender: "U", label: `${name} (${match[2]}-${match[3]})` });
        }
      }
    }
  } else if (process.platform === "win32") {
    const script = "Add-Type -AssemblyName System.Speech; [System.Speech.Synthesis.SpeechSynthesizer]::new().GetInstalledVoices() | ForEach-Object { [pscustomobject]@{ Name=$_.VoiceInfo.Name; Culture=$_.VoiceInfo.Culture.Name } } | ConvertTo-Json -Compress";
    const result = spawnSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" });
    if (result.status === 0 && result.stdout.trim()) {
      try {
        const parsed = JSON.parse(result.stdout);
        for (const v of Array.isArray(parsed) ? parsed : [parsed]) {
          voices.push({ id: v.Name, gender: "U", label: `${v.Name} (${v.Culture})` });
        }
      } catch {
        // Ignore parse error; default remains.
      }
    }
  }
  return voices;
}

class SupertonicWorkerClient {
  constructor() {
    this.worker = null;
    this.closing = false;
    this.pending = new Map();
    this.initPromise = null;
    this.status = {
      engine: "supertonic",
      state: "missing", // missing | loading | ready | error
      modelDir: "",
      sampleRate: 44100,
      lastError: null,
      lastSynthMs: null,
    };
  }

  _ensureWorker() {
    if (this.worker) return this.worker;
    const worker = new Worker(workerPath);
    worker.on("message", (msg) => {
      const entry = this.pending.get(msg?.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      clearTimeout(entry.timeout);
      if (msg.ok) entry.resolve(msg);
      else entry.reject(new Error(msg.error || "Supertonic worker error."));
    });
    worker.on("error", (err) => {
      this.status.state = "error";
      this.status.lastError = err.message;
      this._rejectAll(err);
    });
    worker.on("exit", (code) => {
      this.worker = null;
      if (code !== 0) {
        const err = new Error(`Supertonic worker exited with code ${code}.`);
        this.status.state = "error";
        this.status.lastError = err.message;
        this._rejectAll(err);
      }
    });
    this.worker = worker;
    return worker;
  }

  _call(payload, timeoutMs = 120000) {
    if (this.closing) return Promise.reject(new Error("Service shutting down."));
    const worker = this._ensureWorker();
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Supertonic request timed out (${payload.type}).`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timeout });
      worker.postMessage({ ...payload, id });
    });
  }

  _rejectAll(err) {
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timeout);
      entry.reject(err);
    }
    this.pending.clear();
  }

  async init(modelDir) {
    if (this.status.state === "ready" && this.status.modelDir === modelDir && this.worker) {
      return;
    }
    if (this.initPromise) return this.initPromise;

    this.status.modelDir = modelDir;
    this.status.state = "loading";
    this.status.lastError = null;
    this.initPromise = (async () => {
      const ready = await isSupertonicModelReady(modelDir);
      if (!ready) {
        this.status.state = "missing";
        this.status.lastError = null;
        return;
      }
      const res = await this._call({ type: "init", modelDir }, 120000);
      this.status.state = "ready";
      this.status.sampleRate = res.sampleRate || 44100;
      this.status.lastError = null;
    })()
      .catch((err) => {
        this.status.state = "error";
        this.status.lastError = err.message;
        throw err;
      })
      .finally(() => {
        this.initPromise = null;
      });
    return this.initPromise;
  }

  async synthesize(text, options) {
    if (this.status.state !== "ready") {
      if (this.initPromise) await this.initPromise;
      else if (this.status.modelDir) await this.init(this.status.modelDir);
    }
    if (this.status.state !== "ready") {
      throw new Error(this.status.lastError || "Supertonic 3 model is not installed.");
    }
    const res = await this._call({
      type: "synthesize",
      text,
      lang: options.lang || "auto",
      voice: options.voice || DEFAULT_VOICE_ID,
      voiceSpec: options.voiceSpec || null,
      speed: options.speed || 1.0,
      totalStep: options.totalStep || 8,
      silenceDuration: options.silenceDuration ?? 0.2,
    }, 120000);
    this.status.lastSynthMs = res.elapsedMs;
    this.status.lastError = null;
    return {
      wavBuffer: Buffer.from(res.wav),
      durationSec: res.durationSec,
      speechStartSec: res.speechStartSec,
      speechEndSec: res.speechEndSec,
      sampleRate: res.sampleRate,
      lang: res.lang,
      voice: res.voice,
      engine: "supertonic",
      elapsedMs: res.elapsedMs,
    };
  }

  async dispose() {
    this.closing = true;
    this._rejectAll(new Error("Service shutting down."));
    const worker = this.worker;
    if (!worker) return;
    // Do not destroy a Node environment while ONNX has a native callback in flight.
    await new Promise(resolve => {
      worker.once("exit", resolve);
      worker.postMessage({ id: randomUUID(), type: "dispose" });
    });
  }
}

class NativeTtsClient {
  constructor() {
    this.voices = detectNativeVoices();
    this.status = {
      engine: "native",
      state: ["darwin", "win32", "linux"].includes(process.platform) ? "ready" : "missing",
      lastError: null,
    };
  }

  async synthesize(text, options) {
    const startedAt = Date.now();
    const tempDir = await fsp.mkdtemp(path.join(tmpdir(), "shalomcast-native-"));
    const outPath = path.join(tempDir, "speech.wav");
    const requestedVoice = cleanText(options.voice);
    const knownVoice = this.voices.some((v) => v.id === requestedVoice) && requestedVoice !== "system_default"
      ? requestedVoice
      : "";
    const speed = clamp(options.speed, 1.0, 0.5, 2.0);
    const lang = detectLanguageForText(text, options.lang || "auto");

    try {
      if (process.platform === "darwin") {
        const wpm = Math.round(180 * speed);
        const args = ["-o", outPath, "--file-format=WAVE", "--data-format=LEI16@22050", "-r", String(wpm)];
        if (knownVoice) args.push("-v", knownVoice);
        args.push(text);
        await runProcess("say", args);
      } else if (process.platform === "win32") {
        const scriptPath = path.join(tempDir, "speak.ps1");
        const sapiRate = Math.max(-10, Math.min(10, Math.round((speed - 1.0) * 6)));
        await fsp.writeFile(scriptPath, [
          "Add-Type -AssemblyName System.Speech",
          "$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer",
          "$synth.Rate = [int]$env:SHALOMCAST_NATIVE_RATE",
          "if ($env:SHALOMCAST_NATIVE_VOICE) { try { $synth.SelectVoice($env:SHALOMCAST_NATIVE_VOICE) } catch {} }",
          "$synth.SetOutputToWaveFile($env:SHALOMCAST_NATIVE_OUT)",
          "$synth.Speak($env:SHALOMCAST_NATIVE_TEXT)",
          "$synth.Dispose()",
        ].join("\n"));
        await runProcess("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath], {
          env: {
            ...process.env,
            SHALOMCAST_NATIVE_OUT: outPath,
            SHALOMCAST_NATIVE_TEXT: text,
            SHALOMCAST_NATIVE_VOICE: knownVoice,
            SHALOMCAST_NATIVE_RATE: String(sapiRate),
          },
        });
      } else {
        const wpm = Math.round(160 * speed);
        const args = ["-w", outPath, "-s", String(wpm)];
        if (knownVoice) args.push("-v", knownVoice);
        args.push(text);
        await runProcess("espeak-ng", args);
      }

      const wavBuffer = await fsp.readFile(outPath);
      const env = parseWavEnvelope(wavBuffer);
      this.status.lastError = null;
      return {
        wavBuffer,
        durationSec: env.durationSec,
        speechStartSec: env.speechStartSec,
        speechEndSec: env.speechEndSec,
        sampleRate: env.sampleRate,
        lang,
        voice: knownVoice || "system_default",
        engine: "native",
        elapsedMs: Date.now() - startedAt,
      };
    } catch (err) {
      this.status.lastError = err.message;
      throw new Error(`Native TTS failed: ${err.message}`);
    } finally {
      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

class HttpTtsClient {
  async synthesize(text, options, settings) {
    const startedAt = Date.now();
    const endpoint = settings.httpTtsEndpoint || "http://127.0.0.1:8880/v1/audio/speech";
    const model = settings.httpTtsModel || "kokoro";
    const voice = cleanText(options.voice) || settings.httpTtsVoice || "af_heart";
    const speed = clamp(options.speed, 1.0, 0.5, 2.0);
    const lang = detectLanguageForText(text, options.lang || "auto");
    const headers = { "Content-Type": "application/json" };
    if (settings.httpTtsApiKey) headers.Authorization = `Bearer ${settings.httpTtsApiKey}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        input: text,
        voice,
        response_format: "wav",
        speed,
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`HTTP TTS returned ${response.status}: ${cleanText(detail).slice(0, 180)}`);
    }
    const wavBuffer = Buffer.from(await response.arrayBuffer());
    const env = parseWavEnvelope(wavBuffer);
    return {
      wavBuffer,
      durationSec: env.durationSec,
      speechStartSec: env.speechStartSec,
      speechEndSec: env.speechEndSec,
      sampleRate: env.sampleRate,
      lang,
      voice,
      engine: "http",
      elapsedMs: Date.now() - startedAt,
    };
  }
}

function defaultSeedScripts() {
  const sunday = upcomingSundayIso();
  const now = Date.now();
  return [
    {
      id: "seed-korean-sample",
      title: "주일 예배 광고 (샘플)",
      date: sunday,
      voice: DEFAULT_VOICE_ID,
      speed: 1.0,
      language: "auto",
      createdAt: now,
      updatedAt: now,
      content: [
        "할렐루야! 오늘 예배에 나오신 모든 성도님들을 주님의 이름으로 진심으로 환영합니다.",
        "",
        "첫째, 다음 주일 오후 2시에는 본당에서 전교인 성탄 감사 예배가 있습니다. ※ 주차 안내는 안내팀의 지시에 따라 제2주차장을 이용해 주시기 바랍니다.",
        "",
        "둘째, 이번 주 금요일 저녁 7시 30분에는 Youth Group 모임과 EM 청년부 성경공부가 교육관 2층과 Zoom으로 동시에 진행됩니다.",
        "",
        "셋째, 2027년 상반기 QT 묵상집이 로비 안내 데스크에 준비되어 있습니다. 필요한 성도님께서는 예배 후 신청해 주시기 바랍니다.",
        "",
        "이상으로 주일 광고를 마치겠습니다. 하나님 안에서 은혜 가득한 한 주 되시기를 축복합니다.",
      ].join("\n"),
    },
    {
      id: "seed-bilingual-sample",
      title: "Sunday Announcements (Bilingual)",
      date: sunday,
      voice: DEFAULT_VOICE_ID,
      speed: 1.0,
      language: "auto",
      createdAt: now - 1000,
      updatedAt: now - 1000,
      content: [
        "Good morning and welcome to our Sunday service. We are so glad you are worshiping with us today.",
        "",
        "First, please join us for coffee and fellowship in the Social Hall right after the service.",
        "",
        "둘째, 다음 주 수요일 저녁 7시 30분에는 본당에서 수요 찬양 기도회가 있습니다. Everyone is warmly invited to join us in prayer.",
        "",
        "Thank you, and may God bless your week ahead.",
      ].join("\n"),
    },
  ];
}

export async function createAnnouncerService({ appRoot, dataRoot = appRoot, resourcesRoot = appRoot, safeStorage = null }) {
  const settingsFile = path.join(dataRoot, "settings.json");
  const scriptsDir = path.join(dataRoot, "scripts");
  const host = process.env.SHALOMCAST_HOST || "127.0.0.1";
  const requestedPort = Number(process.env.SHALOMCAST_PORT || 49160);
  const secretStore = createSecretStore({ dataRoot, safeStorage });

  let settings = { ...DEFAULT_SETTINGS };
  let server = null;
  let url = null;
  let modelDownloadJob = null;

  const supertonic = new SupertonicWorkerClient();
  const nativeTts = new NativeTtsClient();
  const httpTts = new HttpTtsClient();
  const announcementAudioCache = new Map();
  let nextAnnouncementClipId = Date.now();
  let announcementState = {
    state: "idle",
    runId: 0,
    clipId: null,
    text: "",
    chime: null,
    offsetSec: 0,
    speechStartSec: 0,
    speechEndSec: 0,
    durationSec: 0,
    dsp: null,
    updatedAt: Date.now(),
  };

  function cacheAnnouncementWav(wavBuffer) {
    const clipId = ++nextAnnouncementClipId;
    announcementAudioCache.set(clipId, wavBuffer);
    while (announcementAudioCache.size > 30) {
      const oldest = announcementAudioCache.keys().next().value;
      announcementAudioCache.delete(oldest);
    }
    return clipId;
  }

  async function readAnnouncementChime(kind) {
    const filePath = kind === "outro" ? settings.chimeCustomOutroPath : settings.chimeCustomIntroPath;
    if (!filePath) return null;
    try {
      const buffer = await fsp.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      return { buffer, contentType: MIME_TYPES[ext] || "application/octet-stream" };
    } catch {
      return null;
    }
  }

  const livePipeline = createLivePipeline({
    appRoot,
    dataRoot,
    getSettings: () => settings,
    getSecret: (key) => secretStore.get(key),
    announcementHooks: {
      getAnnouncementState: () => announcementState,
      getAnnouncementWav: (id) => announcementAudioCache.get(Number(id)) || null,
      getAnnouncementChime: readAnnouncementChime,
    },
    synthesizeEnglish: (text, opts) => handleSynthesize({
      text,
      engine: "supertonic",
      lang: "en",
      voice: opts?.voice || settings.liveVoice || "F1",
      speed: opts?.speed ?? 1.0,
      totalStep: opts?.totalStep ?? 5,
      skipPronunciationMap: true,
    }),
  });

  function modelDirCandidates() {
    return [
      process.env.SHALOMCAST_MODEL_DIR,
      path.join(resourcesRoot || "", "models", "supertonic-3"),
      path.join(appRoot || "", "models", "supertonic-3"),
      path.join(dataRoot || "", "models", "supertonic-3"),
    ].filter(Boolean);
  }

  async function resolveModelDir() {
    for (const candidate of modelDirCandidates()) {
      if (await isSupertonicModelReady(candidate)) return candidate;
    }
    return path.join(dataRoot, "models", "supertonic-3");
  }

  async function loadSettings() {
    await secretStore.load();
    try {
      const parsed = JSON.parse(await fsp.readFile(settingsFile, "utf8"));
      // Migrate legacy plaintext httpTtsApiKey into secretStore.
      if (parsed && typeof parsed.httpTtsApiKey === "string" && parsed.httpTtsApiKey.trim()) {
        await secretStore.set("httpTtsApiKey", parsed.httpTtsApiKey);
        delete parsed.httpTtsApiKey;
      }
      settings = sanitizeSettings({ ...DEFAULT_SETTINGS, ...parsed });
    } catch {
      settings = { ...DEFAULT_SETTINGS };
    }
  }

  function sanitizeSettings(raw) {
    const allowedEngines = new Set(["auto", "supertonic", "native", "http"]);
    const allowedLangs = new Set(["auto", "ko", "en"]);
    const allowedIntros = new Set(["off", "bell-intro", "westminster", "custom"]);
    const allowedOutros = new Set(["off", "bell-outro", "custom"]);
    const allowedTonePresets = new Set(["flat", "warm", "crisp", "soft", "custom"]);
    return {
      uiLocale: raw.uiLocale === "en" ? "en" : "ko",
      ttsEngine: allowedEngines.has(raw.ttsEngine) ? raw.ttsEngine : "auto",
      voice: typeof raw.voice === "string" && raw.voice.trim() && !raw.voice.trim().startsWith("pulip:") && !raw.voice.trim().startsWith("announcer:")
        ? raw.voice.trim()
        : DEFAULT_VOICE_ID,
      language: allowedLangs.has(raw.language) ? raw.language : "auto",
      speed: clamp(raw.speed, 1.0, 0.6, 1.6),
      pauseGapMs: Math.round(clamp(raw.pauseGapMs, 500, 0, 3000)),
      sentenceGapMs: Math.round(clamp(raw.sentenceGapMs, 180, 0, 1000)),
      tonePreset: allowedTonePresets.has(raw.tonePreset) ? raw.tonePreset : "flat",
      eqBass: clamp(raw.eqBass, 0, -6, 6),
      eqMid: clamp(raw.eqMid, 0, -6, 6),
      eqTreble: clamp(raw.eqTreble, 0, -6, 6),
      voiceGain: clamp(raw.voiceGain, 1.0, 0.5, 1.5),
      compressorEnabled: Boolean(raw.compressorEnabled),
      totalStep: Math.round(clamp(raw.totalStep, 8, 4, 16)),
      outputDeviceId: typeof raw.outputDeviceId === "string" ? raw.outputDeviceId : "",
      chimeEnabled: raw.chimeEnabled !== false,
      chimeIntro: allowedIntros.has(raw.chimeIntro) ? raw.chimeIntro : "bell-intro",
      chimeOutro: allowedOutros.has(raw.chimeOutro) ? raw.chimeOutro : "bell-outro",
      chimeVolume: clamp(raw.chimeVolume, 0.65, 0, 1),
      chimeCustomIntroPath: typeof raw.chimeCustomIntroPath === "string" ? raw.chimeCustomIntroPath : "",
      chimeCustomOutroPath: typeof raw.chimeCustomOutroPath === "string" ? raw.chimeCustomOutroPath : "",
      httpTtsEndpoint: typeof raw.httpTtsEndpoint === "string" ? raw.httpTtsEndpoint.trim() : DEFAULT_SETTINGS.httpTtsEndpoint,
      httpTtsModel: typeof raw.httpTtsModel === "string" ? raw.httpTtsModel.trim() : DEFAULT_SETTINGS.httpTtsModel,
      httpTtsApiKey: "",
      httpTtsVoice: typeof raw.httpTtsVoice === "string" ? raw.httpTtsVoice.trim() : "",
      fontSize: Math.round(clamp(raw.fontSize, 22, 14, 42)),
      pronunciationMap: typeof raw.pronunciationMap === "string" ? raw.pronunciationMap : DEFAULT_SETTINGS.pronunciationMap,
      liveChurchName: typeof raw.liveChurchName === "string" && raw.liveChurchName.trim() ? raw.liveChurchName.trim().slice(0, 80) : DEFAULT_SETTINGS.liveChurchName,
      livePublicUrl: typeof raw.livePublicUrl === "string" ? raw.livePublicUrl.trim().replace(/\/+$/, "") : "",
      liveSttEngine: raw.liveSttEngine === "whisper-turbo" ? "whisper-turbo" : "moonshine",
      liveCorrections: typeof raw.liveCorrections === "string" ? raw.liveCorrections : "",
      liveTranslatorMode: raw.liveTranslatorMode === "local-gemma" ? "local-gemma" : "cloud",
      liveLocalModelTier: raw.liveLocalModelTier === "12b" ? "12b" : "4b",
      liveTranslatorEndpoint: typeof raw.liveTranslatorEndpoint === "string" && raw.liveTranslatorEndpoint.trim() ? raw.liveTranslatorEndpoint.trim() : DEFAULT_SETTINGS.liveTranslatorEndpoint,
      liveTranslatorModel: typeof raw.liveTranslatorModel === "string" && raw.liveTranslatorModel.trim() ? raw.liveTranslatorModel.trim() : DEFAULT_SETTINGS.liveTranslatorModel,
      liveVoice: typeof raw.liveVoice === "string" && raw.liveVoice.trim() ? raw.liveVoice.trim() : DEFAULT_SETTINGS.liveVoice,
      liveInputDeviceId: typeof raw.liveInputDeviceId === "string" ? raw.liveInputDeviceId : "",
      liveInputDeviceLabel: typeof raw.liveInputDeviceLabel === "string" ? raw.liveInputDeviceLabel : "",
      liveBoothOutputEnabled: Boolean(raw.liveBoothOutputEnabled),
      liveBoothOutputDeviceId: typeof raw.liveBoothOutputDeviceId === "string" ? raw.liveBoothOutputDeviceId : "",
      liveGlossary: typeof raw.liveGlossary === "string" ? raw.liveGlossary : DEFAULT_SETTINGS.liveGlossary,
    };
  }

  async function saveSettings(updates = {}) {
    const cleanUpdates = { ...updates };
    if (livePipeline.mode !== "idle" && ["liveSttEngine", "liveTranslatorMode", "liveLocalModelTier",
      "liveTranslatorEndpoint", "liveTranslatorModel", "liveCorrections", "openaiApiKey"].some(k =>
      k in cleanUpdates && cleanUpdates[k] !== settings[k])) {
      throw new Error("Stop live translation before changing engines or credentials.");
    }
    // Never write API keys or tunnel tokens to plaintext settings.json.
    if ("openaiApiKey" in cleanUpdates) {
      if (cleanUpdates.openaiApiKey !== undefined) await secretStore.set("openaiApiKey", cleanUpdates.openaiApiKey);
      delete cleanUpdates.openaiApiKey;
    }
    if ("cloudflareTunnelToken" in cleanUpdates) {
      if (cleanUpdates.cloudflareTunnelToken !== undefined) await secretStore.set("cloudflareTunnelToken", cleanUpdates.cloudflareTunnelToken);
      delete cleanUpdates.cloudflareTunnelToken;
    }
    if ("httpTtsApiKey" in cleanUpdates) {
      if (cleanUpdates.httpTtsApiKey !== undefined) await secretStore.set("httpTtsApiKey", cleanUpdates.httpTtsApiKey);
      delete cleanUpdates.httpTtsApiKey;
    }
    settings = sanitizeSettings({ ...settings, ...cleanUpdates });
    await fsp.mkdir(path.dirname(settingsFile), { recursive: true });
    await fsp.writeFile(settingsFile, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
    return settings;
  }

  function publicSettings() {
    return {
      ...settings,
      secrets: secretStore.summary(),
    };
  }

  async function ensureScriptsSeeded() {
    await fsp.mkdir(scriptsDir, { recursive: true });
    const entries = await fsp.readdir(scriptsDir);
    if (entries.some((f) => f.endsWith(".json"))) return;
    for (const seed of defaultSeedScripts()) {
      await fsp.writeFile(path.join(scriptsDir, `${seed.id}.json`), `${JSON.stringify(seed, null, 2)}\n`, "utf8");
    }
  }

  async function listScripts() {
    await ensureScriptsSeeded();
    const entries = await fsp.readdir(scriptsDir);
    const scripts = [];
    for (const file of entries) {
      if (!file.endsWith(".json")) continue;
      try {
        const parsed = JSON.parse(await fsp.readFile(path.join(scriptsDir, file), "utf8"));
        if (parsed && parsed.id) scripts.push(parsed);
      } catch {
        // Skip unreadable JSON files.
      }
    }
    scripts.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return scripts;
  }

  async function writeScript(script) {
    await fsp.mkdir(scriptsDir, { recursive: true });
    const filePath = path.join(scriptsDir, `${sanitizeId(script.id)}.json`);
    const temp = `${filePath}.${randomUUID()}.tmp`;
    try {
      await fsp.writeFile(temp, `${JSON.stringify(script, null, 2)}\n`, "utf8");
      await fsp.rename(temp, filePath);
    } finally {
      await fsp.rm(temp, { force: true }).catch(() => {});
    }
    return script;
  }

  async function readScript(id) {
    const safe = sanitizeId(id);
    if (!safe) return null;
    try {
      return JSON.parse(await fsp.readFile(path.join(scriptsDir, `${safe}.json`), "utf8"));
    } catch {
      return null;
    }
  }

  async function deleteScript(id) {
    const safe = sanitizeId(id);
    if (!safe) return false;
    try {
      await fsp.unlink(path.join(scriptsDir, `${safe}.json`));
      return true;
    } catch {
      return false;
    }
  }

  function startModelDownload() {
    if (modelDownloadJob?.running) return modelDownloadJob;
    const targetDir = path.join(dataRoot, "models", "supertonic-3");
    const job = {
      id: randomUUID(),
      running: true,
      targetDir,
      file: "",
      status: "starting",
      completedFiles: 0,
      totalFiles: 17,
      fileReceivedBytes: 0,
      fileTotalBytes: 0,
      totalBytesReceived: 0,
      error: null,
      startedAt: Date.now(),
      finishedAt: null,
    };
    modelDownloadJob = job;

    downloadSupertonicModel(targetDir, (ev) => {
      Object.assign(job, ev);
    })
      .then(async () => {
        job.status = "initializing";
        await supertonic.init(targetDir);
        job.status = "done";
      })
      .catch((err) => {
        job.error = err.message || String(err);
        job.status = "error";
      })
      .finally(() => {
        job.running = false;
        job.finishedAt = Date.now();
      });

    return job;
  }

  function activeEngineName() {
    if (settings.ttsEngine === "native") return "native";
    if (settings.ttsEngine === "http") return "http";
    if (settings.ttsEngine === "supertonic") return "supertonic";
    return supertonic.status.state === "ready" || supertonic.status.state === "loading" ? "supertonic" : "native";
  }

  async function statusPayload() {
    return {
      ok: true,
      activeEngine: activeEngineName(),
      supertonic: supertonic.status,
      native: nativeTts.status,
      voices: {
        supertonic: SUPERTONIC_VOICES,
        native: nativeTts.voices,
      },
      modelDownload: modelDownloadJob,
      announcementsObsUrl: livePipeline.getStatusPayloadSync().announcementsObsUrl,
    };
  }

  async function handleSynthesize(body) {
    const rawText = String(body.text || "").trim();
    if (!rawText) throw new Error("No text provided.");

    const processedText = body.skipPronunciationMap
      ? rawText
      : applyPronunciationMap(rawText, settings.pronunciationMap);
    const voiceId = body.voice || settings.voice || DEFAULT_VOICE_ID;
    const requestedEngine = body.engine || settings.ttsEngine || "auto";
    const options = {
      lang: body.lang || settings.language || "auto",
      voice: voiceId,
      voiceSpec: null,
      speed: clamp(body.speed ?? settings.speed, 1.0, 0.5, 2.0),
      totalStep: Math.round(clamp(body.totalStep ?? settings.totalStep, 8, 4, 16)),
      silenceDuration: clamp(body.silenceDuration, 0.2, 0, 1.5),
    };

    if (requestedEngine === "http") {
      return httpTts.synthesize(processedText, options, { ...settings, httpTtsApiKey: secretStore.get("httpTtsApiKey") });
    }
    if (requestedEngine === "native") {
      return nativeTts.synthesize(processedText, options);
    }
    if (requestedEngine === "supertonic") {
      return supertonic.synthesize(processedText, options);
    }

    // auto: prefer Supertonic 3 ONNX when ready, else fall back cleanly to native OS TTS.
    if (supertonic.status.state === "ready" || supertonic.status.state === "loading") {
      try {
        return await supertonic.synthesize(processedText, options);
      } catch (err) {
        if (supertonic.closing) throw err;
        console.warn("[ShalomCast] Supertonic failed, falling back to native TTS:", err.message);
      }
    }
    return nativeTts.synthesize(processedText, { ...options, voice: "system_default" });
  }

  async function handleApi(req, res, requestUrl) {
    const pathname = requestUrl.pathname;

    if (req.method === "GET" && pathname === "/api/status") {
      return sendJson(res, 200, await statusPayload());
    }

    if (req.method === "GET" && pathname === "/api/settings") {
      return sendJson(res, 200, { ok: true, settings: publicSettings(), status: await statusPayload() });
    }

    if (req.method === "PUT" && pathname === "/api/settings") {
      try {
        const body = await readJsonBody(req);
        await saveSettings(body);
        return sendJson(res, 200, { ok: true, settings: publicSettings(), status: await statusPayload() });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    // --- Live Translation Control Routes (127.0.0.1:49160 only) ---
    if (req.method === "GET" && pathname === "/api/live/status") {
      return sendJson(res, 200, { ok: true, live: await livePipeline.getStatus() });
    }
    if (req.method === "GET" && pathname === "/api/live/events") {
      return livePipeline.attachBoothEvents(req, res);
    }
    if (req.method === "POST" && pathname === "/api/live/audio") {
      try {
        const raw = await readRawBody(req, 512 * 1024);
        const usable = raw.length - (raw.length % 2);
        const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + usable);
        livePipeline.pushAudioPcm16(new Int16Array(ab), req.headers["x-capture-revision"]);
        res.writeHead(204);
        res.end();
        return;
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }
    if (req.method === "POST" && pathname === "/api/live/start") {
      try {
        return sendJson(res, 200, { ok: true, live: await livePipeline.startLive() });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }
    if (req.method === "POST" && pathname === "/api/live/pause") {
      return sendJson(res, 200, { ok: true, live: await livePipeline.pauseLive() });
    }
    if (req.method === "POST" && pathname === "/api/live/resume") {
      return sendJson(res, 200, { ok: true, live: await livePipeline.resumeLive() });
    }
    if (req.method === "POST" && pathname === "/api/live/stop") {
      return sendJson(res, 200, { ok: true, live: await livePipeline.stopLive() });
    }
    if (req.method === "POST" && pathname === "/api/live/clear") {
      await livePipeline.clearTranscript();
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && pathname === "/api/live/demo") {
      try {
        return sendJson(res, 200, await livePipeline.runDemo());
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }
    if (req.method === "POST" && pathname === "/api/live/preflight") {
      try {
        return sendJson(res, 200, await livePipeline.runPreflight());
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }
    if (req.method === "POST" && pathname === "/api/live/download-whisper") {
      return sendJson(res, 202, { ok: true, job: livePipeline.startWhisperDownload() });
    }
    if (req.method === "POST" && pathname === "/api/live/download-stt") {
      const job = livePipeline.startSttDownload();
      return sendJson(res, 202, { ok: true, job });
    }
    if (req.method === "POST" && pathname === "/api/live/download-cloudflared") {
      const job = livePipeline.startCloudflaredDownload();
      return sendJson(res, 202, { ok: true, job });
    }
    if (req.method === "POST" && pathname === "/api/live/download-translator") {
      try {
        const body = await readJsonBody(req);
        const tier = body.tier === "12b" ? "12b" : body.tier === "4b" ? "4b" : settings.liveLocalModelTier;
        const job = livePipeline.startTranslatorDownload(tier);
        return sendJson(res, 202, { ok: true, job });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }
    if (req.method === "POST" && pathname === "/api/live/test-translate") {
      try {
        const body = await readJsonBody(req);
        const draft = sanitizeSettings({ ...settings, ...body.settings });
        const key = body.settings?.openaiApiKey ||
          (draft.liveTranslatorEndpoint === settings.liveTranslatorEndpoint ? secretStore.get("openaiApiKey") : "");
        const result = await livePipeline.testTranslate(body.text, draft, key);
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }
    if (req.method === "POST" && pathname === "/api/live/tunnel/start") {
      try {
        const body = await readJsonBody(req);
        const tunnelStatus = await livePipeline.startTunnel(body.mode || "named");
        return sendJson(res, 200, { ok: true, tunnel: tunnelStatus });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }
    if (req.method === "POST" && pathname === "/api/live/tunnel/stop") {
      const tunnelStatus = await livePipeline.stopTunnel();
      return sendJson(res, 200, { ok: true, tunnel: tunnelStatus });
    }
    if (req.method === "GET" && pathname === "/api/live/qr") {
      try {
        const format = requestUrl.searchParams.get("format") === "png" ? "png" : "svg";
        const target = requestUrl.searchParams.get("url") || "";
        return sendJson(res, 200, { ok: true, ...(await livePipeline.generateQr(format, target)) });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }
    const boothAudioMatch = /^\/api\/live\/booth-audio\/(\d+)$/.exec(pathname);
    if (req.method === "GET" && boothAudioMatch) {
      const wav = livePipeline.getBoothAudio(boothAudioMatch[1]);
      if (!wav) return sendJson(res, 404, { ok: false, error: "Audio not found." });
      res.writeHead(200, {
        "Content-Type": "audio/wav",
        "Content-Length": wav.length,
        "Cache-Control": "no-store",
      });
      res.end(wav);
      return;
    }

    if (req.method === "POST" && pathname === "/api/model/download") {
      const existingDir = await resolveModelDir();
      if (
        supertonic.status.state === "ready" ||
        supertonic.status.state === "loading" ||
        (await isSupertonicModelReady(existingDir))
      ) {
        if (supertonic.status.state !== "ready" && supertonic.status.state !== "loading") {
          supertonic.init(existingDir).catch((err) => {
            console.warn("[ShalomCast] Supertonic init warning:", err.message);
          });
        }
        return sendJson(res, 200, {
          ok: true,
          alreadyReady: true,
          modelDir: existingDir,
          status: await statusPayload(),
        });
      }
      const job = startModelDownload();
      return sendJson(res, 202, { ok: true, job });
    }

    if (req.method === "POST" && pathname === "/api/announcements/cast") {
      try {
        const body = await readJsonBody(req);
        const type = String(body.type || "stop");
        const now = Date.now();
        if (type === "play") {
          announcementState = {
            state: "playing",
            runId: Number(body.runId || 0),
            clipId: Number(body.clipId || 0) || null,
            text: String(body.text || ""),
            chime: null,
            offsetSec: Math.max(0, Number(body.offsetSec || 0)),
            speechStartSec: Math.max(0, Number(body.speechStartSec || 0)),
            speechEndSec: Math.max(0, Number(body.speechEndSec || 0)),
            durationSec: Math.max(0, Number(body.durationSec || 0)),
            dsp: body.dsp && typeof body.dsp === "object" ? body.dsp : null,
            updatedAt: now,
          };
        } else if (type === "chime") {
          announcementState = {
            state: "chime",
            runId: Number(body.runId || 0),
            clipId: null,
            text: "",
            chime: body.chime && typeof body.chime === "object" ? body.chime : null,
            offsetSec: 0,
            speechStartSec: 0,
            speechEndSec: 0,
            durationSec: 0,
            dsp: null,
            updatedAt: now,
          };
        } else if (type === "pause") {
          announcementState = {
            ...announcementState,
            state: "paused",
            runId: Number(body.runId || announcementState.runId || 0),
            updatedAt: now,
          };
        } else {
          announcementState = {
            state: "idle",
            runId: Number(body.runId || 0),
            clipId: null,
            text: "",
            chime: null,
            offsetSec: 0,
            speechStartSec: 0,
            speechEndSec: 0,
            durationSec: 0,
            dsp: null,
            updatedAt: now,
          };
        }
        livePipeline.listenerServer.broadcastAnnouncement(announcementState);
        res.writeHead(204);
        res.end();
        return;
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === "POST" && pathname === "/api/tts") {
      try {
        const body = await readJsonBody(req);
        const result = await handleSynthesize(body);
        const headers = {
          "Content-Type": "audio/wav",
          "Content-Length": result.wavBuffer.length,
          "Cache-Control": "no-store",
          "X-ShalomCast-Engine": result.engine,
          "X-ShalomCast-Voice": encodeURIComponent(result.voice || ""),
          "X-ShalomCast-Lang": result.lang || "ko",
          "X-ShalomCast-Duration": String(Number(result.durationSec || 0).toFixed(4)),
          "X-ShalomCast-Speech-Start": String(Number(result.speechStartSec || 0).toFixed(4)),
          "X-ShalomCast-Speech-End": String(Number(result.speechEndSec || result.durationSec || 0).toFixed(4)),
          "X-ShalomCast-Elapsed-Ms": String(result.elapsedMs || 0),
        };
        if (body.cacheForCast) {
          headers["X-ShalomCast-Clip-Id"] = String(cacheAnnouncementWav(result.wavBuffer));
        }
        res.writeHead(200, headers);
        res.end(result.wavBuffer);
        return;
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === "GET" && pathname === "/api/chime-file") {
      const kind = requestUrl.searchParams.get("kind");
      const filePath = kind === "outro" ? settings.chimeCustomOutroPath : settings.chimeCustomIntroPath;
      if (!filePath) return sendJson(res, 404, { ok: false, error: "No custom chime configured." });
      try {
        const st = await fsp.stat(filePath);
        if (!st.isFile()) return sendJson(res, 404, { ok: false, error: "Chime file not found." });
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
          "Content-Length": st.size,
          "Cache-Control": "no-store",
        });
        createReadStream(filePath).pipe(res);
        return;
      } catch {
        return sendJson(res, 404, { ok: false, error: "Custom chime file could not be read." });
      }
    }

    if (req.method === "GET" && pathname === "/api/scripts") {
      return sendJson(res, 200, { ok: true, scripts: await listScripts() });
    }

    if (req.method === "POST" && pathname === "/api/scripts") {
      try {
        const body = await readJsonBody(req);
        const now = Date.now();
        const script = {
          id: sanitizeId(body.id) || `script-${randomUUID().slice(0, 8)}`,
          title: String(body.title || `주일 광고 (${upcomingSundayIso()})`).trim() || "새 스크립트",
          date: typeof body.date === "string" && body.date ? body.date : upcomingSundayIso(),
          content: typeof body.content === "string" ? body.content : "",
          voice: typeof body.voice === "string" && body.voice ? body.voice : settings.voice,
          speed: clamp(body.speed ?? settings.speed, 1.0, 0.6, 1.6),
          language: ["auto", "ko", "en"].includes(body.language) ? body.language : settings.language,
          createdAt: now,
          updatedAt: now,
        };
        await writeScript(script);
        return sendJson(res, 201, { ok: true, script });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    const scriptMatch = /^\/api\/scripts\/([^/]+)$/.exec(pathname);
    if (scriptMatch) {
      const id = decodeURIComponent(scriptMatch[1]);
      if (req.method === "PUT") {
        try {
          const existing = await readScript(id);
          if (!existing) return sendJson(res, 404, { ok: false, error: "Script not found." });
          const body = await readJsonBody(req);
          const updated = {
            ...existing,
            title: body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
            date: body.date !== undefined ? String(body.date) : existing.date,
            content: body.content !== undefined ? String(body.content) : existing.content,
            voice: body.voice !== undefined ? String(body.voice) : existing.voice,
            speed: body.speed !== undefined ? clamp(body.speed, existing.speed, 0.6, 1.6) : existing.speed,
            language: ["auto", "ko", "en"].includes(body.language) ? body.language : existing.language,
            updatedAt: Date.now(),
          };
          await writeScript(updated);
          return sendJson(res, 200, { ok: true, script: updated });
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
      }
      if (req.method === "DELETE") {
        const deleted = await deleteScript(id);
        return sendJson(res, deleted ? 200 : 404, { ok: deleted });
      }
    }

    return sendJson(res, 404, { ok: false, error: "Not found." });
  }

  async function serveStatic(res, pathname) {
    if (pathname === "/icon.png") {
      const iconPath = path.join(appRoot, "build", "icon.png");
      try {
        const st = await fsp.stat(iconPath);
        if (st.isFile()) {
          res.writeHead(200, {
            "Content-Type": "image/png",
            "Content-Length": st.size,
            "Cache-Control": "no-store",
          });
          createReadStream(iconPath).pipe(res);
          return;
        }
      } catch {
        // Fall through to 404.
      }
    }
    const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const resolved = path.resolve(rendererRoot, rel);
    if (!resolved.startsWith(rendererRoot)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    try {
      const st = await fsp.stat(resolved);
      if (!st.isFile()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
        "Content-Length": st.size,
        "Cache-Control": "no-store",
      });
      createReadStream(resolved).pipe(res);
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  }

  async function listenOnPort(port) {
    return new Promise((resolve, reject) => {
      const srv = createServer((req, res) => {
        const requestUrl = new URL(req.url || "/", `http://${host}`);
        if (requestUrl.pathname.startsWith("/api/")) {
          if (req.method === "OPTIONS") {
            res.writeHead(204);
            res.end();
            return;
          }
          handleApi(req, res, requestUrl).catch((err) => {
            sendJson(res, 500, { ok: false, error: err.message });
          });
          return;
        }
        serveStatic(res, requestUrl.pathname);
      });
      srv.once("error", reject);
      srv.listen(port, host, () => resolve(srv));
    });
  }

  return {
    get url() {
      return url;
    },
    get settings() {
      return settings;
    },
    get listenerPort() {
      return livePipeline.listenerPort;
    },
    get livePipeline() {
      return livePipeline;
    },
    killSync() {
      livePipeline.killSync();
    },
    async start() {
      await loadSettings();
      await ensureScriptsSeeded();

      const modelDir = await resolveModelDir();
      // Start loading Supertonic 3 ONNX asynchronously so window opens fast.
      supertonic.init(modelDir).catch((err) => {
        console.warn("[ShalomCast] Supertonic init warning:", err.message);
      });

      await livePipeline.startServer();

      try {
        server = await listenOnPort(requestedPort);
      } catch (err) {
        if (err && err.code === "EADDRINUSE" && requestedPort !== 0) {
          server = await listenOnPort(0);
        } else {
          throw err;
        }
      }
      const addr = server.address();
      url = `http://${host}:${addr.port}`;
      return { url, port: addr.port, listenerPort: livePipeline.listenerPort };
    },
    async stop() {
      await livePipeline.stopAll();
      await supertonic.dispose();
      if (server) {
        const srv = server;
        server = null;
        await new Promise((resolve) => srv.close(() => resolve()));
      }
    },
  };
}
