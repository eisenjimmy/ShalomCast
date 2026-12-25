import { parentPort } from "node:worker_threads";
import fs from "node:fs";
import path from "node:path";
import ort from "onnxruntime-node";

const SAMPLE_RATE = 16000;
const VAD_FRAME = 512; // 32 ms @ 16 kHz
const VAD_CONTEXT = 64;
const PRE_ROLL_SAMPLES = Math.floor(SAMPLE_RATE * 0.18);
const MIN_SPEECH_SAMPLES = Math.floor(SAMPLE_RATE * 0.45);
const SILENCE_HANG_MS = 720;
const SOFT_CUT_MS = 6000;
const HARD_CAP_MS = 9500;

let engine = "moonshine";
let queuedSpeech = 0;
export function shouldEndSpeech(durationMs, silenceMs) {
  return durationMs >= HARD_CAP_MS || silenceMs >= SILENCE_HANG_MS ||
    (durationMs >= SOFT_CUT_MS && silenceMs >= 250);
}

let vadSession = null;
let encoderSession = null;
let decoderSession = null;
let decoderConfig = null;
let idToToken = null;
let step0BanIds = new Set();
let initialized = false;
let currentModelDir = null;

// Streaming VAD & sermon chunking state
let vadState = null;
let vadContext = new Float32Array(VAD_CONTEXT);
let srTensor = null;
let frameRemainder = new Float32Array(0);
let preRollRing = new Float32Array(PRE_ROLL_SAMPLES);
let preRollWrite = 0;
let preRollFilled = false;
let inSpeech = false;
let speechChunks = [];
let speechSamples = 0;
let speechStartMs = 0;
let silenceMs = 0;
let lastVadReportMs = 0;
let audioChain = Promise.resolve();
let sttChain = Promise.resolve();

export function decodeSentencePieceTokens(tokenIds, tokenTable, eosId = 2, bosId = 1) {
  const pieces = [];
  for (const rawId of tokenIds) {
    const id = Number(rawId);
    if (id === eosId || id === bosId || id === 0) continue;
    const tok = tokenTable.get(id);
    if (tok !== undefined) pieces.push(tok);
  }
  const merged = [];
  const byteBuf = [];
  const flushBytes = () => {
    if (byteBuf.length > 0) {
      merged.push(new TextDecoder().decode(Uint8Array.from(byteBuf), { stream: true }));
      byteBuf.length = 0;
    }
  };
  for (const piece of pieces) {
    const byteMatch = /^<0x([0-9A-Fa-f]{2})>$/.exec(piece);
    if (byteMatch) {
      byteBuf.push(parseInt(byteMatch[1], 16));
    } else {
      flushBytes();
      merged.push(piece.replaceAll("▁", " "));
    }
  }
  flushBytes();
  return merged.join("").replaceAll("\uFFFD", "").replace(/\s+/g, " ").trim();
}

// Keep complete repetitions, including an intentional repeated prayer.
export function trimTruncatedRepeat(text) {
  const match = /(?:^|[.!?]\s+)([^.!?]+)[.!?]\s+([^.!?]+)$/u.exec(text);
  if (!match) return text;
  const [, previous, tail] = match;
  if (tail.length < 4 && !(/^[가-힣]{2,3}$/.test(tail) && previous.startsWith(tail + " "))) return text;
  if (tail.length >= previous.length || /\d/.test(tail) ||
      !previous.toLowerCase().startsWith(tail.toLowerCase())) return text;
  return text.slice(0, -tail.length).trimEnd();
}

function buildTokenTable(tokenizerPath) {
  const raw = JSON.parse(fs.readFileSync(tokenizerPath, "utf8"));
  const map = new Map();
  const vocab = raw?.model?.vocab;
  if (Array.isArray(vocab)) {
    for (let i = 0; i < vocab.length; i += 1) {
      map.set(i, vocab[i][0]);
    }
  } else if (vocab && typeof vocab === "object") {
    for (const [tok, id] of Object.entries(vocab)) {
      map.set(Number(id), tok);
    }
  }
  if (Array.isArray(raw?.added_tokens)) {
    for (const at of raw.added_tokens) {
      if (at?.id !== undefined && at?.content !== undefined) {
        map.set(Number(at.id), String(at.content));
      }
    }
  }
  return map;
}

let generation = 0;

function resetVadState() {
  generation += 1;
  vadState = new ort.Tensor("float32", new Float32Array(2 * 1 * 128), [2, 1, 128]);
  vadContext = new Float32Array(VAD_CONTEXT);
  frameRemainder = new Float32Array(0);
  preRollRing = new Float32Array(PRE_ROLL_SAMPLES);
  preRollWrite = 0;
  preRollFilled = false;
  inSpeech = false;
  speechChunks = [];
  speechSamples = 0;
  speechStartMs = 0;
  silenceMs = 0;
}

function pushPreRoll(sampleFrame) {
  for (let i = 0; i < sampleFrame.length; i += 1) {
    preRollRing[preRollWrite] = sampleFrame[i];
    preRollWrite += 1;
    if (preRollWrite >= PRE_ROLL_SAMPLES) {
      preRollWrite = 0;
      preRollFilled = true;
    }
  }
}

function readPreRoll() {
  const len = preRollFilled ? PRE_ROLL_SAMPLES : preRollWrite;
  const out = new Float32Array(len);
  if (!preRollFilled) {
    out.set(preRollRing.subarray(0, len), 0);
  } else {
    const tailLen = PRE_ROLL_SAMPLES - preRollWrite;
    out.set(preRollRing.subarray(preRollWrite), 0);
    out.set(preRollRing.subarray(0, preRollWrite), tailLen);
  }
  return out;
}

function concatSpeechChunks(chunks, total) {
  const out = new Float32Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function detectAndTrimRepeat(tokens, bosId = 1) {
  const start = tokens[0] === bosId ? 1 : 0;
  const body = tokens.slice(start);
  const maxK = Math.min(18, Math.floor(body.length / 2));
  for (let k = 1; k <= maxK; k += 1) {
    const neededReps = k <= 2 ? 3 : 2;
    if (body.length < k * neededReps) continue;
    let allMatch = true;
    const tailStart = body.length - k;
    for (let rep = 1; rep < neededReps && allMatch; rep += 1) {
      const prevStart = tailStart - rep * k;
      for (let j = 0; j < k; j += 1) {
        if (body[prevStart + j] !== body[tailStart + j]) {
          allMatch = false;
          break;
        }
      }
    }
    if (allMatch) {
      return {
        repeated: true,
        trimmed: tokens.slice(0, tokens.length - k * (neededReps - 1)),
      };
    }
  }
  return { repeated: false, trimmed: tokens };
}

function isHallucinatedTranscript(text) {
  const cleaned = String(text || "").trim();
  if (!cleaned) return true;
  if (/^audio\s*text$/i.test(cleaned)) return true;
  if (!/[\p{L}\p{N}]/u.test(cleaned)) return true;
  return false;
}

function argmaxRow(data, rowOffset, vocabSize, bannedIds = null) {
  let bestIdx = 0;
  let bestVal = -Infinity;
  for (let i = 0; i < vocabSize; i += 1) {
    if (bannedIds && bannedIds.has(i)) continue;
    const v = data[rowOffset + i];
    if (v > bestVal) {
      bestVal = v;
      bestIdx = i;
    }
  }
  return bestIdx;
}

async function initModels(modelDir, requestedEngine) {
  if (initialized && currentModelDir === modelDir && requestedEngine === engine) return;
  engine = requestedEngine;
  const sessionOpts = {
    executionProviders: ["cpu"],
    graphOptimizationLevel: "all",
    intraOpNumThreads: 2,
    interOpNumThreads: 1,
  };

  const vadPath = path.join(modelDir, "silero-vad", "model.onnx");
  vadSession = await ort.InferenceSession.create(vadPath, sessionOpts);
  srTensor = new ort.Tensor("int64", BigInt64Array.from([16000n]), [1]);
  currentModelDir = modelDir;
  resetVadState();
  if (engine === "whisper-turbo") {
    initialized = true;
    return;
  }
  const encPath = path.join(modelDir, "moonshine-base-ko", "encoder_model_quantized.onnx");
  const decPath = path.join(modelDir, "moonshine-base-ko", "decoder_model_merged_quantized.onnx");
  const cfgPath = path.join(modelDir, "moonshine-base-ko", "config.json");
  const tokPath = path.join(modelDir, "moonshine-base-ko", "tokenizer.json");

  decoderConfig = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  idToToken = buildTokenTable(tokPath);
  step0BanIds = new Set();
  for (const [id, tok] of idToToken.entries()) {
    if (tok === "▁audi" || tok === "▁audio" || tok === "audi" || tok === "audio") {
      step0BanIds.add(id);
    }
  }

  [encoderSession, decoderSession] = await Promise.all([
    ort.InferenceSession.create(encPath, sessionOpts),
    ort.InferenceSession.create(decPath, sessionOpts),
  ]);
  initialized = true;
}

function makeEmptyPastKv(cfg) {
  const layers = Number(cfg.decoder_num_hidden_layers || 8);
  const heads = Number(cfg.decoder_num_key_value_heads || cfg.decoder_num_attention_heads || 8);
  const headDim = Math.floor(Number(cfg.hidden_size || 416) / Number(cfg.decoder_num_attention_heads || 8));
  const feeds = {};
  for (let i = 0; i < layers; i += 1) {
    feeds[`past_key_values.${i}.decoder.key`] = new ort.Tensor("float32", new Float32Array(0), [1, heads, 0, headDim]);
    feeds[`past_key_values.${i}.decoder.value`] = new ort.Tensor("float32", new Float32Array(0), [1, heads, 0, headDim]);
    feeds[`past_key_values.${i}.encoder.key`] = new ort.Tensor("float32", new Float32Array(0), [1, heads, 0, headDim]);
    feeds[`past_key_values.${i}.encoder.value`] = new ort.Tensor("float32", new Float32Array(0), [1, heads, 0, headDim]);
  }
  return feeds;
}

async function transcribePcm(audioFloat32) {
  const durationSec = audioFloat32.length / SAMPLE_RATE;
  const encOut = await encoderSession.run({
    input_values: new ort.Tensor("float32", audioFloat32, [1, audioFloat32.length]),
  });
  const hiddenStates = encOut.last_hidden_state || encOut[encoderSession.outputNames[0]];

  const bosId = Number(decoderConfig.decoder_start_token_id ?? decoderConfig.bos_token_id ?? 1);
  const eosId = Number(decoderConfig.eos_token_id ?? 2);
  const maxTokens = Math.min(180, Math.max(12, Math.ceil(durationSec * 14)));
  const layers = Number(decoderConfig.decoder_num_hidden_layers || 8);
  const hasUseCache = decoderSession.inputNames.includes("use_cache_branch");

  let pastKv = makeEmptyPastKv(decoderConfig);
  let generated = [bosId];
  let currentId = bosId;

  for (let step = 0; step < maxTokens; step += 1) {
    const feeds = {
      input_ids: new ort.Tensor("int64", BigInt64Array.from([BigInt(currentId)]), [1, 1]),
      encoder_hidden_states: hiddenStates,
      ...pastKv,
    };
    if (hasUseCache) {
      feeds.use_cache_branch = new ort.Tensor("bool", [step > 0], [1]);
    }
    const decOut = await decoderSession.run(feeds);
    const logits = decOut.logits;
    const vocabSize = logits.dims[logits.dims.length - 1];
    const nextId = argmaxRow(logits.data, 0, vocabSize, step === 0 ? step0BanIds : null);
    if (nextId === eosId) break;
    generated.push(nextId);
    currentId = nextId;
    const repCheck = detectAndTrimRepeat(generated, bosId);
    if (repCheck.repeated) {
      generated = repCheck.trimmed;
      break;
    }

    const nextKv = {};
    for (let i = 0; i < layers; i += 1) {
      nextKv[`past_key_values.${i}.decoder.key`] = decOut[`present.${i}.decoder.key`];
      nextKv[`past_key_values.${i}.decoder.value`] = decOut[`present.${i}.decoder.value`];
      nextKv[`past_key_values.${i}.encoder.key`] = step === 0
        ? decOut[`present.${i}.encoder.key`]
        : pastKv[`past_key_values.${i}.encoder.key`];
      nextKv[`past_key_values.${i}.encoder.value`] = step === 0
        ? decOut[`present.${i}.encoder.value`]
        : pastKv[`past_key_values.${i}.encoder.value`];
    }
    pastKv = nextKv;
  }

  const text = decodeSentencePieceTokens(generated, idToToken, eosId, bosId);
  if (isHallucinatedTranscript(text)) return "";
  return trimTruncatedRepeat(text);
}

function enqueueTranscribe(pcm, startMs, endMs) {
  let sumSq = 0;
  for (let i = 0; i < pcm.length; i += 1) {
    sumSq += pcm[i] * pcm[i];
  }
  const rms = Math.sqrt(sumSq / Math.max(1, pcm.length));
  if (rms < 0.0035) return;

  if (engine === "whisper-turbo") {
    parentPort.postMessage({ type: "speech_segment", pcm, startedAtMs: startMs,
      endedAtMs: endMs, durationSec: pcm.length / SAMPLE_RATE }, [pcm.buffer]);
    return;
  }
  if (queuedSpeech >= 4) {
    parentPort.postMessage({ type: "error", message: "Recognition overloaded. Skipped a speech segment." });
    return;
  }
  queuedSpeech += 1;
  const current = generation;
  sttChain = sttChain.then(async () => {
    queuedSpeech -= 1;
    if (generation !== current) return;
    const startedAt = Date.now();
    try {
      const ko = await transcribePcm(pcm);
      const sttMs = Date.now() - startedAt;
      if (current === generation && !isHallucinatedTranscript(ko)) {
        parentPort.postMessage({
          type: "transcript",
          ko: ko.trim(),
          startedAtMs: startMs,
          endedAtMs: endMs,
          durationSec: pcm.length / SAMPLE_RATE,
          sttMs,
        });
      }
    } catch (err) {
      if (current !== generation) return;
      parentPort.postMessage({ type: "error", message: `STT error: ${err.message}` });
    }
  });
}

async function processAudioChunk(int16Chunk) {
  if (!initialized || !vadSession) return;
  const incoming = new Float32Array(int16Chunk.length);
  for (let i = 0; i < int16Chunk.length; i += 1) {
    incoming[i] = int16Chunk[i] / 32768;
  }

  const combined = new Float32Array(frameRemainder.length + incoming.length);
  combined.set(frameRemainder, 0);
  combined.set(incoming, frameRemainder.length);

  let offset = 0;
  const frameMs = (VAD_FRAME / SAMPLE_RATE) * 1000;
  while (offset + VAD_FRAME <= combined.length) {
    const frame = combined.subarray(offset, offset + VAD_FRAME);
    offset += VAD_FRAME;

    const inputBuf = new Float32Array(VAD_CONTEXT + VAD_FRAME);
    inputBuf.set(vadContext, 0);
    inputBuf.set(frame, VAD_CONTEXT);
    const out = await vadSession.run({
      input: new ort.Tensor("float32", inputBuf, [1, VAD_CONTEXT + VAD_FRAME]),
      state: vadState,
      sr: srTensor,
    });
    const prob = Number(out.output.data[0] || 0);
    vadState = out.stateN;
    vadContext.set(frame.subarray(VAD_FRAME - VAD_CONTEXT), 0);

    const now = Date.now();
    if (now - lastVadReportMs > 180) {
      lastVadReportMs = now;
      parentPort.postMessage({ type: "vad", active: inSpeech || prob >= 0.5, prob });
    }

    if (!inSpeech) {
      if (prob < 0.5) pushPreRoll(frame);
      else {
        inSpeech = true;
        speechStartMs = now;
        silenceMs = 0;
        const pre = readPreRoll();
        preRollWrite = 0;
        preRollFilled = false;
        speechChunks = [pre, new Float32Array(frame)];
        speechSamples = pre.length + frame.length;
      }
    } else {
      speechChunks.push(new Float32Array(frame));
      speechSamples += frame.length;
      if (prob < 0.35) silenceMs += frameMs;
      else silenceMs = 0;

      const durMs = (speechSamples / SAMPLE_RATE) * 1000;
      if (shouldEndSpeech(durMs, silenceMs)) {
        if (speechSamples >= MIN_SPEECH_SAMPLES) {
          const pcm = concatSpeechChunks(speechChunks, speechSamples);
          enqueueTranscribe(pcm, speechStartMs, now);
        }
        inSpeech = false;
        speechChunks = [];
        speechSamples = 0;
        silenceMs = 0;
      }
    }
  }
  frameRemainder = new Float32Array(combined.subarray(offset));
}

if (parentPort) {
  parentPort.on("message", async (msg) => {
    const { id, type } = msg || {};
    try {
      if (type === "init") {
        audioChain = initModels(msg.modelDir, msg.engine || "moonshine");
        await audioChain;
        parentPort.postMessage({ id, ok: true });
        return;
      }
      if (type === "audio") {
        const samples = msg.pcm instanceof Int16Array ? msg.pcm : new Int16Array(msg.pcm);
        audioChain = audioChain.then(
          () => processAudioChunk(samples),
          () => processAudioChunk(samples),
        );
        return;
      }
      if (type === "reset") {
        audioChain = audioChain.then(
          () => {
            if (initialized) resetVadState();
          },
          () => {
            if (initialized) resetVadState();
          },
        );
        await audioChain;
        parentPort.postMessage({ id, ok: true });
        return;
      }
      if (type === "dispose") {
        await audioChain.catch(() => {});
        initialized = false;
        generation += 1;
        await sttChain.catch(() => {});
        for (const s of [vadSession, encoderSession, decoderSession]) {
          if (s && typeof s.release === "function") await s.release().catch(() => {});
        }
        vadSession = null;
        encoderSession = null;
        decoderSession = null;
        parentPort.postMessage({ id, ok: true });
      }
    } catch (err) {
      if (id !== undefined) parentPort.postMessage({ id, ok: false, error: err.message });
      else parentPort.postMessage({ type: "error", message: err.message });
    } finally {
      if (type === "dispose") parentPort.close();
    }
  });
}
