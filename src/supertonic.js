import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import * as ort from "onnxruntime-node";

export const SUPERTONIC_BASE_URL = "https://huggingface.co/Supertone/supertonic-3/resolve/main";

export const SUPERTONIC_FILES = [
  "onnx/duration_predictor.onnx",
  "onnx/text_encoder.onnx",
  "onnx/vector_estimator.onnx",
  "onnx/vocoder.onnx",
  "onnx/tts.json",
  "onnx/unicode_indexer.json",
  "voice_styles/F1.json",
  "voice_styles/F2.json",
  "voice_styles/F3.json",
  "voice_styles/F4.json",
  "voice_styles/F5.json",
  "voice_styles/M1.json",
  "voice_styles/M2.json",
  "voice_styles/M3.json",
  "voice_styles/M4.json",
  "voice_styles/M5.json",
  "LICENSE",
];

export const SUPERTONIC_VOICES = [
  { id: "F2", gender: "F", kind: "base", label: "미리암 · 밝고 높은 여성", labelEn: "Miriam · High Bright F" },
  { id: "F4", gender: "F", kind: "base", label: "라헬 · 경쾌한 여성", labelEn: "Rachel · Lively Mid-High F" },
  { id: "F1", gender: "F", kind: "base", label: "한나 · 따뜻한 표준 여성", labelEn: "Hannah · Warm Standard F" },
  { id: "F3", gender: "F", kind: "base", label: "룻 · 차분한 중음 여성", labelEn: "Ruth · Calm Alto F" },
  { id: "F5", gender: "F", kind: "base", label: "드보라 · 낮고 안정된 여성", labelEn: "Deborah · Deep Anchor F" },
  { id: "M1", gender: "M", kind: "base", label: "요셉 · 밝고 부드러운 남성", labelEn: "Joseph · Bright Tenor M" },
  { id: "M4", gender: "M", kind: "base", label: "다윗 · 표준 아나운서 남성", labelEn: "David · Steady Host M" },
  { id: "M2", gender: "M", kind: "base", label: "사무엘 · 진중한 저음 남성", labelEn: "Samuel · Warm Baritone M" },
  { id: "M3", gender: "M", kind: "base", label: "바울 · 또렷한 저음 남성", labelEn: "Paul · Crisp Baritone M" },
  { id: "M5", gender: "M", kind: "base", label: "모세 · 가장 깊은 저음 남성", labelEn: "Moses · Deep Bass M" },
];

export const SUPERTONIC_ALL_PRESETS = SUPERTONIC_VOICES;

export const DEFAULT_VOICE_ID = "F1";

const AVAILABLE_LANGS = new Set([
  "en", "ko", "ja", "ar", "bg", "cs", "da", "de", "el", "es", "et", "fi",
  "fr", "hi", "hr", "hu", "id", "it", "lt", "lv", "nl", "pl", "pt", "ro",
  "ru", "sk", "sl", "sv", "tr", "uk", "vi", "na",
]);

const BASE_VOICE_IDS = new Set(SUPERTONIC_VOICES.map((v) => v.id));
const VALID_VOICE_IDS = new Set(SUPERTONIC_VOICES.map((v) => v.id));

export function validateSupertonicStyleJson(raw, referenceDims = null) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Voice style JSON must be an object.");
  }
  const ttl = raw.style_ttl;
  const dp = raw.style_dp;
  if (!ttl || !Array.isArray(ttl.dims) || ttl.dims.length !== 3 || !Array.isArray(ttl.data)) {
    throw new Error("Missing or invalid style_ttl tensor.");
  }
  if (!dp || !Array.isArray(dp.dims) || dp.dims.length !== 3 || !Array.isArray(dp.data)) {
    throw new Error("Missing or invalid style_dp tensor.");
  }
  const ttlFlat = Float32Array.from(ttl.data.flat(Infinity));
  const dpFlat = Float32Array.from(dp.data.flat(Infinity));
  const ttlExpected = Number(ttl.dims[0]) * Number(ttl.dims[1]) * Number(ttl.dims[2]);
  const dpExpected = Number(dp.dims[0]) * Number(dp.dims[1]) * Number(dp.dims[2]);
  if (ttlExpected <= 0 || ttlFlat.length !== ttlExpected) {
    throw new Error(`style_ttl data length (${ttlFlat.length}) does not match dims [${ttl.dims.join(",")}].`);
  }
  if (dpExpected <= 0 || dpFlat.length !== dpExpected) {
    throw new Error(`style_dp data length (${dpFlat.length}) does not match dims [${dp.dims.join(",")}].`);
  }
  if (referenceDims) {
    if (ttl.dims[1] !== referenceDims.ttl[1] || ttl.dims[2] !== referenceDims.ttl[2]) {
      throw new Error(`style_ttl dims [${ttl.dims.join(",")}] do not match Supertonic 3 [${referenceDims.ttl.join(",")}].`);
    }
    if (dp.dims[1] !== referenceDims.dp[1] || dp.dims[2] !== referenceDims.dp[2]) {
      throw new Error(`style_dp dims [${dp.dims.join(",")}] do not match Supertonic 3 [${referenceDims.dp.join(",")}].`);
    }
  }
  return {
    ttlDims: [1, ttl.dims[1], ttl.dims[2]],
    dpDims: [1, dp.dims[1], dp.dims[2]],
    ttlFlat,
    dpFlat,
  };
}

export function containsKorean(text) {
  return /[가-힣ᄀ-ᇿ㄰-㆏]/.test(String(text || ""));
}

export function detectLanguageForText(text, preference = "auto") {
  const pref = String(preference || "auto").trim().toLowerCase();
  if (pref === "ko" || pref === "en") return pref;
  return containsKorean(text) ? "ko" : "en";
}

export function normalizeVoiceId(value, fallback = DEFAULT_VOICE_ID) {
  const id = String(value || "").trim().toUpperCase();
  return VALID_VOICE_IDS.has(id) ? id : fallback;
}

const CIRCLED_NUMERALS = {
  "①": "1. ",
  "②": "2. ",
  "③": "3. ",
  "④": "4. ",
  "⑤": "5. ",
  "⑥": "6. ",
  "⑦": "7. ",
  "⑧": "8. ",
  "⑨": "9. ",
  "⑩": "10. ",
};

const SYMBOL_REPLACEMENTS = {
  "–": "-",
  "‑": "-",
  "—": "-",
  "_": " ",
  "\u201C": '"',
  "\u201D": '"',
  "\u2018": "'",
  "\u2019": "'",
  "´": "'",
  "`": "'",
  "[": " ",
  "]": " ",
  "|": " ",
  "/": " ",
  "#": " ",
  "→": " ",
  "←": " ",
  "※": "참고: ",
  "•": " ",
  "●": " ",
  "○": " ",
  "■": " ",
  "□": " ",
  "▶": " ",
  "▷": " ",
  "▪": " ",
  "▫": " ",
  "◈": " ",
  "◆": " ",
  "◇": " ",
  "☎": "전화 ",
  "☏": "전화 ",
  "★": " ",
  "☆": " ",
  "·": " ",
  "ㆍ": " ",
  "~": "에서 ",
  "〜": "에서 ",
  "～": "에서 ",
  ...CIRCLED_NUMERALS,
};

const EXPR_REPLACEMENTS = {
  "@": " at ",
  "e.g.,": "for example, ",
  "i.e.,": "that is, ",
  "&": " and ",
};

const EXPRESSION_TAGS_RE = /<\/?(?:breath|sigh|laugh)>/gi;
const PAUSE_TAG_RE = /\[(?:pause|쉼)\s*\d+(?:\.\d+)?\s*(?:s|sec|초)?\]/gi;

class UnicodeProcessor {
  constructor(unicodeIndexerJsonPath) {
    this.indexer = JSON.parse(fs.readFileSync(unicodeIndexerJsonPath, "utf8"));
  }

  _preprocessText(rawText, lang) {
    let text = String(rawText || "");
    // Strip any stray inline pause tags defensively (handled by renderer timeline).
    text = text.replace(PAUSE_TAG_RE, " ");

    // Protect native Supertonic 3 expression tags (<breath>, <sigh>, <laugh>, </laugh>)
    // before symbol cleanup strips '<' and '>'.
    const savedTags = [];
    text = text.replace(EXPRESSION_TAGS_RE, (match) => {
      const idx = savedTags.length;
      savedTags.push(match.toLowerCase());
      return `\uE000${idx}\uE001`;
    });

    // Replace church bulletin symbols before NFKD decomposition
    for (const [k, v] of Object.entries(SYMBOL_REPLACEMENTS)) {
      text = text.replaceAll(k, v);
    }

    text = text.normalize("NFKD");

    // Remove emojis
    const emojiPattern = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu;
    text = text.replace(emojiPattern, " ");

    // Remove stray decorative symbols
    text = text.replace(/[♥♡©®™\\^<>]/g, "");

    for (const [k, v] of Object.entries(EXPR_REPLACEMENTS)) {
      text = text.replaceAll(k, v);
    }

    // Fix spacing around punctuation
    text = text
      .replace(/\s+,/g, ",")
      .replace(/\s+\./g, ".")
      .replace(/\s+!/g, "!")
      .replace(/\s+\?/g, "?")
      .replace(/\s+;/g, ";")
      .replace(/\s+:/g, ":")
      .replace(/\s+'/g, "'");

    while (text.includes('""')) text = text.replace('""', '"');
    while (text.includes("''")) text = text.replace("''", "'");
    while (text.includes("``")) text = text.replace("``", "`");

    // Restore protected Supertonic 3 expression tags
    if (savedTags.length) {
      text = text.replace(/\uE000(\d+)\uE001/g, (_m, i) => ` ${savedTags[Number(i)] || ""} `);
    }

    text = text.replace(/\s+/g, " ").trim();
    if (!text) text = ".";

    if (!/[.!?;:,'"')\]}…。」』】〉》›»>]$/.test(text)) {
      text += ".";
    }

    const safeLang = AVAILABLE_LANGS.has(lang) ? lang : "en";
    return `<${safeLang}>${text}</${safeLang}>`;
  }

  encodeSingle(rawText, lang) {
    const processed = this._preprocessText(rawText, lang);
    const len = processed.length;
    const ids = new BigInt64Array(len);
    const mask = new Float32Array(len);

    for (let i = 0; i < len; i += 1) {
      const code = processed.charCodeAt(i);
      const mapped = this.indexer[code];
      ids[i] = BigInt(typeof mapped === "number" && mapped >= 0 ? mapped : 0);
      mask[i] = 1.0;
    }

    return {
      textIdsTensor: new ort.Tensor("int64", ids, [1, len]),
      textMaskTensor: new ort.Tensor("float32", mask, [1, 1, len]),
      length: len,
    };
  }
}

export async function isSupertonicModelReady(modelDir) {
  if (!modelDir) return false;
  for (const rel of SUPERTONIC_FILES) {
    if (rel === "LICENSE") continue;
    try {
      const st = await fsp.stat(path.join(modelDir, rel));
      if (!st.isFile() || st.size === 0) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export function splitForSynthesis(text, lang) {
  const maxLen = lang === "ko" || lang === "ja" ? 120 : 300;
  const cleaned = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const sentenceParts = cleaned
    .split(/(?<!Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Sr\.|Jr\.|Ph\.D\.|etc\.|e\.g\.|i\.e\.|vs\.|Inc\.|Ltd\.|Co\.|Corp\.|St\.|Ave\.|Blvd\.)(?<=[.!?。！？])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks = [];
  let current = "";

  const pushOversized = (part) => {
    const pieces = part.split(/(?<=[,;:])\s+|\s+/).filter(Boolean);
    let buf = "";
    for (const piece of pieces) {
      if (!buf) {
        buf = piece;
      } else if (buf.length + 1 + piece.length <= maxLen) {
        buf += ` ${piece}`;
      } else {
        chunks.push(buf.trim());
        buf = piece;
      }
    }
    if (buf.trim()) chunks.push(buf.trim());
  };

  for (const sentence of sentenceParts) {
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current.trim());
        current = "";
      }
      pushOversized(sentence);
    } else if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= maxLen) {
      current += ` ${sentence}`;
    } else {
      chunks.push(current.trim());
      current = sentence;
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}

function concatFloat32Arrays(arrays, silenceSamples = 0) {
  if (arrays.length === 0) return new Float32Array(0);
  if (arrays.length === 1) return arrays[0];
  let total = 0;
  for (let i = 0; i < arrays.length; i += 1) {
    total += arrays[i].length;
    if (i > 0) total += silenceSamples;
  }
  const out = new Float32Array(total);
  let offset = 0;
  for (let i = 0; i < arrays.length; i += 1) {
    if (i > 0) offset += silenceSamples;
    out.set(arrays[i], offset);
    offset += arrays[i].length;
  }
  return out;
}

export function computeSpeechEnvelope(samples, sampleRate, threshold = 0.008) {
  const durationSec = samples.length / sampleRate;
  if (samples.length === 0 || durationSec <= 0) {
    return { speechStartSec: 0, speechEndSec: 0 };
  }

  const frameSize = Math.max(1, Math.floor(sampleRate * 0.01)); // 10 ms frame
  const numFrames = Math.floor(samples.length / frameSize);
  if (numFrames <= 1) {
    return { speechStartSec: 0, speechEndSec: durationSec };
  }

  let firstActive = -1;
  let lastActive = -1;

  for (let f = 0; f < numFrames; f += 1) {
    const start = f * frameSize;
    const end = Math.min(samples.length, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i += 1) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / (end - start));
    if (rms >= threshold) {
      if (firstActive === -1) firstActive = f;
      lastActive = f;
    }
  }

  if (firstActive === -1) {
    return { speechStartSec: 0, speechEndSec: durationSec };
  }

  const marginSec = 0.03;
  const speechStartSec = Math.max(0, firstActive * 0.01 - marginSec);
  const speechEndSec = Math.min(durationSec, Math.max(speechStartSec + 0.05, (lastActive + 1) * 0.01 + marginSec));
  return { speechStartSec, speechEndSec };
}

export function shapeSpeechEdges(samples, sampleRate, options = {}) {
  if (!samples || samples.length === 0) return new Float32Array(0);
  const threshold = Number(options.threshold ?? 0.0015);
  const headPadSec = Number(options.headPadSec ?? 0.06);
  const tailPadSec = Number(options.tailPadSec ?? 0.22);
  const fadeInSec = Number(options.fadeInSec ?? 0.01);
  const fadeOutSec = Number(options.fadeOutSec ?? 0.045);

  const frameSize = Math.max(1, Math.floor(sampleRate * 0.01));
  const numFrames = Math.floor(samples.length / frameSize);
  let firstActive = -1;
  let lastActive = -1;

  for (let f = 0; f < numFrames; f += 1) {
    const start = f * frameSize;
    const end = Math.min(samples.length, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i += 1) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    if (rms >= threshold) {
      if (firstActive === -1) firstActive = f;
      lastActive = f;
    }
  }

  let startIdx = 0;
  let endIdx = samples.length;
  if (firstActive !== -1) {
    startIdx = Math.max(0, firstActive * frameSize - Math.floor(headPadSec * sampleRate));
    endIdx = Math.min(samples.length, (lastActive + 1) * frameSize + Math.floor(tailPadSec * sampleRate));
  }

  if (endIdx <= startIdx) {
    startIdx = 0;
    endIdx = samples.length;
  }

  const out = new Float32Array(endIdx - startIdx);
  out.set(samples.subarray(startIdx, endIdx));

  const fadeInSamples = Math.min(out.length, Math.floor(fadeInSec * sampleRate));
  for (let i = 0; i < fadeInSamples; i += 1) {
    const gain = 0.5 * (1 - Math.cos((Math.PI * i) / Math.max(1, fadeInSamples)));
    out[i] *= gain;
  }

  const fadeOutSamples = Math.min(out.length, Math.floor(fadeOutSec * sampleRate));
  const fadeOutStart = out.length - fadeOutSamples;
  for (let i = 0; i < fadeOutSamples; i += 1) {
    const gain = 0.5 * (1 + Math.cos((Math.PI * i) / Math.max(1, fadeOutSamples)));
    out[fadeOutStart + i] *= gain;
  }

  return out;
}

export function encodePcm16Wav(samples, sampleRate = 44100) {
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buffer;
}

export class SupertonicEngine {
  constructor(modelDir) {
    this.modelDir = modelDir;
    this.onnxDir = path.join(modelDir, "onnx");
    this.styleDir = path.join(modelDir, "voice_styles");
    this.cfgs = null;
    this.textProcessor = null;
    this.dpOrt = null;
    this.textEncOrt = null;
    this.vectorEstOrt = null;
    this.vocoderOrt = null;
    this.styleCache = new Map();
    this.sampleRate = 44100;
    this.baseChunkSize = 512;
    this.chunkCompressFactor = 6;
    this.latentDimBase = 24;
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;
    const cfgPath = path.join(this.onnxDir, "tts.json");
    this.cfgs = JSON.parse(await fsp.readFile(cfgPath, "utf8"));
    this.sampleRate = this.cfgs.ae.sample_rate;
    this.baseChunkSize = this.cfgs.ae.base_chunk_size;
    this.chunkCompressFactor = this.cfgs.ttl.chunk_compress_factor;
    this.latentDimBase = this.cfgs.ttl.latent_dim;

    this.textProcessor = new UnicodeProcessor(path.join(this.onnxDir, "unicode_indexer.json"));

    const sessionOptions = {
      executionProviders: ["cpu"],
      graphOptimizationLevel: "all",
      intraOpNumThreads: Math.max(2, Math.min(4, os.cpus().length - 2)),
      interOpNumThreads: 1,
    };

    const [dpOrt, textEncOrt, vectorEstOrt, vocoderOrt] = await Promise.all([
      ort.InferenceSession.create(path.join(this.onnxDir, "duration_predictor.onnx"), sessionOptions),
      ort.InferenceSession.create(path.join(this.onnxDir, "text_encoder.onnx"), sessionOptions),
      ort.InferenceSession.create(path.join(this.onnxDir, "vector_estimator.onnx"), sessionOptions),
      ort.InferenceSession.create(path.join(this.onnxDir, "vocoder.onnx"), sessionOptions),
    ]);

    this.dpOrt = dpOrt;
    this.textEncOrt = textEncOrt;
    this.vectorEstOrt = vectorEstOrt;
    this.vocoderOrt = vocoderOrt;
    this.initialized = true;
  }

  loadBaseStyle(baseId) {
    const id = BASE_VOICE_IDS.has(String(baseId || "").toUpperCase())
      ? String(baseId).toUpperCase()
      : DEFAULT_VOICE_ID;
    const cacheKey = `base:${id}`;
    if (this.styleCache.has(cacheKey)) return this.styleCache.get(cacheKey);

    const stylePath = path.join(this.styleDir, `${id}.json`);
    const raw = JSON.parse(fs.readFileSync(stylePath, "utf8"));
    const validated = validateSupertonicStyleJson(raw);

    const style = {
      id,
      ttlDims: validated.ttlDims,
      dpDims: validated.dpDims,
      ttlData: validated.ttlFlat,
      dpData: validated.dpFlat,
      ttl: new ort.Tensor("float32", validated.ttlFlat, validated.ttlDims),
      dp: new ort.Tensor("float32", validated.dpFlat, validated.dpDims),
    };
    this.styleCache.set(cacheKey, style);
    return style;
  }

  _blendAndRenormalize(arrA, arrB, dims, ratio) {
    const out = new Float32Array(arrA.length);
    const inv = 1 - ratio;
    const rows = Number(dims[1]) || 1;
    const cols = Number(dims[2]) || arrA.length;

    for (let row = 0; row < rows; row += 1) {
      const start = row * cols;
      let normSqA = 0;
      let normSqB = 0;
      let normSqMix = 0;
      for (let c = 0; c < cols; c += 1) {
        const i = start + c;
        const va = arrA[i];
        const vb = arrB[i];
        const vm = va * inv + vb * ratio;
        out[i] = vm;
        normSqA += va * va;
        normSqB += vb * vb;
        normSqMix += vm * vm;
      }
      // Preserve interpolated per-token L2 norm so blended embeddings do not collapse toward the mean.
      const targetNorm = Math.sqrt(normSqA) * inv + Math.sqrt(normSqB) * ratio;
      const mixNorm = Math.sqrt(normSqMix);
      if (mixNorm > 1e-8 && targetNorm > 1e-8) {
        const scale = targetNorm / mixNorm;
        for (let c = 0; c < cols; c += 1) {
          out[start + c] *= scale;
        }
      }
    }
    return out;
  }

  loadBlendedStyle(voiceA, voiceB, ratio = 0.5, labelId = "") {
    const aId = BASE_VOICE_IDS.has(String(voiceA || "").toUpperCase()) ? String(voiceA).toUpperCase() : "F1";
    const bId = BASE_VOICE_IDS.has(String(voiceB || "").toUpperCase()) ? String(voiceB).toUpperCase() : aId;
    const r = Math.max(0, Math.min(1, Number.isFinite(Number(ratio)) ? Number(ratio) : 0.5));
    const cacheKey = `blend:${aId}:${bId}:${r.toFixed(3)}`;
    if (this.styleCache.has(cacheKey)) return this.styleCache.get(cacheKey);

    const styleA = this.loadBaseStyle(aId);
    const styleB = this.loadBaseStyle(bId);
    const ttlMix = this._blendAndRenormalize(styleA.ttlData, styleB.ttlData, styleA.ttlDims, r);
    const dpMix = this._blendAndRenormalize(styleA.dpData, styleB.dpData, styleA.dpDims, r);
    const style = {
      id: labelId || `${aId}+${bId}@${Math.round(r * 100)}`,
      ttlDims: styleA.ttlDims,
      dpDims: styleA.dpDims,
      ttlData: ttlMix,
      dpData: dpMix,
      ttl: new ort.Tensor("float32", ttlMix, styleA.ttlDims),
      dp: new ort.Tensor("float32", dpMix, styleA.dpDims),
    };
    this.styleCache.set(cacheKey, style);
    return style;
  }

  loadFileStyle(filePath, labelId = "") {
    const st = fs.statSync(filePath);
    const cacheKey = `file:${filePath}:${st.mtimeMs}`;
    if (this.styleCache.has(cacheKey)) return this.styleCache.get(cacheKey);

    const ref = this.loadBaseStyle("F1");
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const validated = validateSupertonicStyleJson(raw, { ttl: ref.ttlDims, dp: ref.dpDims });
    const style = {
      id: labelId || path.basename(filePath, ".json"),
      ttlDims: validated.ttlDims,
      dpDims: validated.dpDims,
      ttlData: validated.ttlFlat,
      dpData: validated.dpFlat,
      ttl: new ort.Tensor("float32", validated.ttlFlat, validated.ttlDims),
      dp: new ort.Tensor("float32", validated.dpFlat, validated.dpDims),
    };
    this.styleCache.set(cacheKey, style);
    return style;
  }

  loadStyle(voiceOrSpec) {
    if (voiceOrSpec && typeof voiceOrSpec === "object") {
      if (voiceOrSpec.kind === "blend") {
        return this.loadBlendedStyle(voiceOrSpec.voiceA, voiceOrSpec.voiceB, voiceOrSpec.ratio, voiceOrSpec.id);
      }
      if (voiceOrSpec.kind === "file" && voiceOrSpec.filePath) {
        return this.loadFileStyle(voiceOrSpec.filePath, voiceOrSpec.id);
      }
      if (voiceOrSpec.id) {
        return this.loadStyle(voiceOrSpec.id);
      }
    }

    const id = normalizeVoiceId(voiceOrSpec, DEFAULT_VOICE_ID);
    return this.loadBaseStyle(id);
  }

  _sampleNoisyLatent(durationSec) {
    const wavLen = Math.max(1, Math.floor(durationSec * this.sampleRate));
    const chunkSize = this.baseChunkSize * this.chunkCompressFactor;
    const latentLen = Math.max(1, Math.floor((wavLen + chunkSize - 1) / chunkSize));
    const latentDim = this.latentDimBase * this.chunkCompressFactor;

    const noisyLatent = new Float32Array(latentDim * latentLen);
    const eps = 1e-10;
    for (let i = 0; i < noisyLatent.length; i += 2) {
      const u1 = Math.max(eps, Math.random());
      const u2 = Math.random();
      const mag = Math.sqrt(-2.0 * Math.log(u1));
      const angle = 2.0 * Math.PI * u2;
      noisyLatent[i] = mag * Math.cos(angle);
      if (i + 1 < noisyLatent.length) {
        noisyLatent[i + 1] = mag * Math.sin(angle);
      }
    }

    const latentMask = new Float32Array(latentLen);
    latentMask.fill(1.0);

    return {
      noisyLatent,
      latentShape: [1, latentDim, latentLen],
      latentMaskTensor: new ort.Tensor("float32", latentMask, [1, 1, latentLen]),
    };
  }

  async _inferSingle(text, lang, style, totalStep, speed) {
    const { textIdsTensor, textMaskTensor } = this.textProcessor.encodeSingle(text, lang);

    const dpResult = await this.dpOrt.run({
      text_ids: textIdsTensor,
      style_dp: style.dp,
      text_mask: textMaskTensor,
    });

    const rawDur = Number(dpResult.duration.data[0]);
    const durSec = Math.max(0.08, rawDur / speed);

    const textEncResult = await this.textEncOrt.run({
      text_ids: textIdsTensor,
      style_ttl: style.ttl,
      text_mask: textMaskTensor,
    });

    const textEmbTensor = textEncResult.text_emb;
    let { noisyLatent, latentShape, latentMaskTensor } = this._sampleNoisyLatent(durSec);
    const totalStepTensor = new ort.Tensor("float32", Float32Array.of(totalStep), [1]);

    for (let step = 0; step < totalStep; step += 1) {
      const currentStepTensor = new ort.Tensor("float32", Float32Array.of(step), [1]);
      const vectorEstResult = await this.vectorEstOrt.run({
        noisy_latent: new ort.Tensor("float32", noisyLatent, latentShape),
        text_emb: textEmbTensor,
        style_ttl: style.ttl,
        text_mask: textMaskTensor,
        latent_mask: latentMaskTensor,
        total_step: totalStepTensor,
        current_step: currentStepTensor,
      });
      noisyLatent = new Float32Array(vectorEstResult.denoised_latent.data);
    }

    const vocoderResult = await this.vocoderOrt.run({
      latent: new ort.Tensor("float32", noisyLatent, latentShape),
    });

    const rawWav = vocoderResult.wav_tts.data;
    const expectedLen = Math.min(rawWav.length, Math.max(1, Math.floor(this.sampleRate * (durSec + 0.12))));
    const trimmed = new Float32Array(expectedLen);
    trimmed.set(rawWav.subarray(0, expectedLen));
    return trimmed;
  }

  async synthesize(text, options = {}) {
    if (!this.initialized) await this.init();

    const cleanInput = String(text || "").trim();
    if (!cleanInput) throw new Error("Empty text provided for synthesis.");

    const lang = detectLanguageForText(cleanInput, options.lang || "auto");
    const speed = Math.max(0.5, Math.min(2.0, Number(options.speed) || 1.0));
    const totalStep = Math.max(2, Math.min(20, Math.round(Number(options.totalStep) || 8)));
    const silenceSec = Math.max(0, Number(options.silenceDuration ?? 0.25));

    const style = this.loadStyle(options.voiceSpec || options.voice || DEFAULT_VOICE_ID);
    const voiceId = style.id;
    const chunks = splitForSynthesis(cleanInput, lang);
    const parts = [];

    for (const chunk of chunks) {
      const wavChunk = await this._inferSingle(chunk, lang, style, totalStep, speed);
      parts.push(wavChunk);
    }

    const silenceSamples = Math.floor(silenceSec * this.sampleRate);
    const combined = concatFloat32Arrays(parts, silenceSamples);
    const shaped = shapeSpeechEdges(combined, this.sampleRate);
    const durationSec = shaped.length / this.sampleRate;
    const { speechStartSec, speechEndSec } = computeSpeechEnvelope(shaped, this.sampleRate);
    const wavBuffer = encodePcm16Wav(shaped, this.sampleRate);

    return {
      wavBuffer,
      durationSec,
      sampleRate: this.sampleRate,
      speechStartSec,
      speechEndSec,
      lang,
      voice: voiceId,
    };
  }

  async dispose() {
    this.initialized = false;
    this.styleCache.clear();
    const sessions = [this.dpOrt, this.textEncOrt, this.vectorEstOrt, this.vocoderOrt];
    this.dpOrt = null;
    this.textEncOrt = null;
    this.vectorEstOrt = null;
    this.vocoderOrt = null;
    for (const session of sessions) {
      if (session && typeof session.release === "function") {
        await session.release().catch(() => {});
      }
    }
  }
}

export async function downloadSupertonicModel(targetDir, onProgress = () => {}) {
  await fsp.mkdir(targetDir, { recursive: true });
  const totalFiles = SUPERTONIC_FILES.length;
  let completedFiles = 0;
  let totalBytesReceived = 0;

  for (const relPath of SUPERTONIC_FILES) {
    const destPath = path.join(targetDir, relPath);
    const tmpPath = `${destPath}.tmp`;
    await fsp.mkdir(path.dirname(destPath), { recursive: true });

    try {
      const st = await fsp.stat(destPath);
      if (st.isFile() && st.size > 0) {
        completedFiles += 1;
        totalBytesReceived += st.size;
        onProgress({
          file: relPath,
          status: "cached",
          completedFiles,
          totalFiles,
          fileReceivedBytes: st.size,
          fileTotalBytes: st.size,
          totalBytesReceived,
        });
        continue;
      }
    } catch {
      // File missing; proceed with download.
    }

    const url = `${SUPERTONIC_BASE_URL}/${relPath}`;
    onProgress({
      file: relPath,
      status: "downloading",
      completedFiles,
      totalFiles,
      fileReceivedBytes: 0,
      fileTotalBytes: 0,
      totalBytesReceived,
    });

    const response = await fetch(url, {
      redirect: "follow",
      headers: { "User-Agent": "ShalomCast/1.0" },
      signal: AbortSignal.timeout(15 * 60 * 1000),
    });
    if (!response.ok || !response.body) {
      throw new Error(`Failed to download ${relPath}: HTTP ${response.status}`);
    }

    const fileTotalBytes = Number(response.headers.get("content-length") || 0);
    let fileReceivedBytes = 0;
    let lastEmit = 0;

    const meter = new TransformStream({
      transform(chunk, controller) {
        fileReceivedBytes += chunk.byteLength;
        totalBytesReceived += chunk.byteLength;
        const now = Date.now();
        if (now - lastEmit > 150) {
          lastEmit = now;
          onProgress({
            file: relPath,
            status: "downloading",
            completedFiles,
            totalFiles,
            fileReceivedBytes,
            fileTotalBytes,
            totalBytesReceived,
          });
        }
        controller.enqueue(chunk);
      },
    });

    await fsp.rm(tmpPath, { force: true }).catch(() => {});
    try {
      await pipeline(response.body.pipeThrough(meter), fs.createWriteStream(tmpPath));
      await fsp.rename(tmpPath, destPath);
    } catch (error) {
      await fsp.rm(tmpPath, { force: true }).catch(() => {});
      throw error;
    }

    completedFiles += 1;
    onProgress({
      file: relPath,
      status: "done",
      completedFiles,
      totalFiles,
      fileReceivedBytes,
      fileTotalBytes: fileTotalBytes || fileReceivedBytes,
      totalBytesReceived,
    });
  }

  return { modelDir: targetDir, totalFiles, totalBytesReceived };
}
