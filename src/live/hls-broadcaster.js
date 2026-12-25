import lamejs from "@breezystack/lamejs";

const TARGET_SAMPLE_RATE = 44100; // Universal MPEG-1 Layer 3 (0xFF 0xFB), matches Supertonic 3 natively
const MP3_BITRATE_KBPS = 48;
const FRAME_SAMPLES = 1152; // MPEG-1 Layer 3 @ 44.1 kHz
const FRAMES_PER_SEGMENT = 76; // 76 * 1152 = 87,552 samples = 1.985s exact
const TICK_FRAMES = 4; // 4 * 1152 = 4,608 samples = 104.49ms exact (76 / 4 = 19 ticks per segment)
const TICK_SAMPLES = FRAME_SAMPLES * TICK_FRAMES;
const TICKS_PER_SEGMENT = FRAMES_PER_SEGMENT / TICK_FRAMES; // 19
const RECENT_TICK_LIMIT = 4; // ~418ms priming burst on /live.mp3 connect
const SEGMENT_SAMPLES = FRAME_SAMPLES * FRAMES_PER_SEGMENT;
const SEGMENT_DURATION_SEC = SEGMENT_SAMPLES / TARGET_SAMPLE_RATE; // 1.985
const SEGMENT_RING_SIZE = 12;
const PLAYLIST_WINDOW = 5;
const MAX_PCM_QUEUE_SAMPLES = TARGET_SAMPLE_RATE * 16; // Hard 16s cap
const MAX_MP3_CLIENT_BACKPRESS = 65536;

export function encodeWavToMp3Buffer(wavBuffer) {
  const { samples, sampleRate } = parsePcm16Wav(wavBuffer);
  const int16 = convertToTargetInt16(samples, sampleRate);
  if (int16.length === 0) return Buffer.alloc(0);
  const encoder = new lamejs.Mp3Encoder(1, TARGET_SAMPLE_RATE, MP3_BITRATE_KBPS);
  const parts = [];
  for (let offset = 0; offset < int16.length; offset += FRAME_SAMPLES) {
    const end = Math.min(int16.length, offset + FRAME_SAMPLES);
    const frame = end - offset === FRAME_SAMPLES
      ? int16.subarray(offset, end)
      : (() => {
          const pad = new Int16Array(FRAME_SAMPLES);
          pad.set(int16.subarray(offset, end), 0);
          return pad;
        })();
    const encoded = encoder.encodeBuffer(frame);
    if (encoded && encoded.length > 0) parts.push(Buffer.from(encoded));
  }
  const flushed = encoder.flush();
  if (flushed && flushed.length > 0) parts.push(Buffer.from(flushed));
  return Buffer.concat(parts);
}

export function convertToTargetInt16(float32Samples, srcRate = TARGET_SAMPLE_RATE) {
  if (!float32Samples || float32Samples.length === 0) return new Int16Array(0);
  if (srcRate === TARGET_SAMPLE_RATE) {
    const out = new Int16Array(float32Samples.length);
    for (let i = 0; i < float32Samples.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, float32Samples[i]));
      out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    }
    return out;
  }
  const ratio = srcRate / TARGET_SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(float32Samples.length / ratio));
  const out = new Int16Array(outLen);
  const lastIdx = float32Samples.length - 1;
  for (let i = 0; i < outLen; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = float32Samples[idx];
    const b = float32Samples[Math.min(lastIdx, idx + 1)];
    const sample = a + (b - a) * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return out;
}

export function parsePcm16Wav(wavBuffer) {
  const buf = Buffer.isBuffer(wavBuffer) ? wavBuffer : Buffer.from(wavBuffer);
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Invalid WAV buffer.");
  }
  let offset = 12;
  let sampleRate = 44100;
  let channels = 1;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataLength = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (chunkId === "fmt " && chunkSize >= 16) {
      channels = buf.readUInt16LE(bodyStart + 2);
      sampleRate = buf.readUInt32LE(bodyStart + 4);
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (chunkId === "data") {
      dataStart = bodyStart;
      dataLength = Math.min(chunkSize, buf.length - bodyStart);
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataStart < 0 || bitsPerSample !== 16) {
    throw new Error("Unsupported WAV format (expected PCM16).");
  }
  const frameBytes = 2 * channels;
  const numFrames = Math.floor(dataLength / frameBytes);
  const float32 = new Float32Array(numFrames);
  for (let i = 0; i < numFrames; i += 1) {
    let sum = 0;
    const frameOff = dataStart + i * frameBytes;
    for (let ch = 0; ch < channels; ch += 1) {
      sum += buf.readInt16LE(frameOff + ch * 2) / 32768;
    }
    float32[i] = sum / channels;
  }
  return { samples: float32, sampleRate };
}

function encodeSynchsafe32(value) {
  return Buffer.from([
    (value >> 21) & 0x7f,
    (value >> 14) & 0x7f,
    (value >> 7) & 0x7f,
    value & 0x7f,
  ]);
}

// RFC 8216 Section 3.4 packed-audio ID3v2.4 PRIV timestamp for iOS Safari HLS alignment.
export function buildId3PrivTimestamp(pts90k) {
  const owner = Buffer.from("com.apple.streaming.transportStreamTimestamp\0", "ascii");
  const ptsBuf = Buffer.alloc(8);
  const ptsBig = BigInt(Math.max(0, Math.floor(pts90k))) & 0x1ffffffffn;
  ptsBuf.writeBigUInt64BE(ptsBig, 0);

  const framePayload = Buffer.concat([owner, ptsBuf]);
  const frameHeader = Buffer.alloc(10);
  frameHeader.write("PRIV", 0, "ascii");
  encodeSynchsafe32(framePayload.length).copy(frameHeader, 4);
  frameHeader.writeUInt16BE(0, 8);

  const tagBodyLen = frameHeader.length + framePayload.length;
  const id3Header = Buffer.alloc(10);
  id3Header.write("ID3", 0, "ascii");
  id3Header[3] = 4; // ID3v2.4
  id3Header[4] = 0;
  id3Header[5] = 0;
  encodeSynchsafe32(tagBodyLen).copy(id3Header, 6);

  return Buffer.concat([id3Header, frameHeader, framePayload]);
}

export class HlsBroadcaster {
  constructor() {
    this.encoder = new lamejs.Mp3Encoder(1, TARGET_SAMPLE_RATE, MP3_BITRATE_KBPS);
    this.running = false;
    this.timer = null;
    this.nextSeq = Math.floor(Date.now() / 1000);
    this.totalSamplesEmitted = 0;
    this.segments = []; // [{ seq, buffer, mp3Body, createdAt }]
    this.pcmChunks = []; // Int16Array queue
    this.pcmQueuedSamples = 0;
    this.mp3Clients = new Set();
    this.tickSilence = new Int16Array(TICK_SAMPLES);
    this.currentSegParts = [];
    this.currentSegFrames = 0;
    this.currentSegStartSamples = 0;
    this.recentMp3Ticks = [];
    this.bytesSent = 0;
    this.startedAt = 0;
    this.lastSegmentAt = 0;
    this.lastVoiceAt = 0;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.startedAt = Date.now();
    this.segments = [];
    this.currentSegParts = [];
    this.currentSegFrames = 0;
    this.currentSegStartSamples = this.totalSamplesEmitted;
    this.recentMp3Ticks = [];
    // Seed 3 initial segments immediately so iOS Safari can start playing without stalling.
    this._emitFullSegment();
    this._emitFullSegment();
    this._emitFullSegment();
    const tickIntervalMs = Math.round((TICK_SAMPLES / TARGET_SAMPLE_RATE) * 1000);
    this.timer = setInterval(() => {
      if (!this.running) return;
      this._emitNextTick();
    }, tickIntervalMs);
    if (typeof this.timer.unref === "function") this.timer.unref();
  }

  stop() {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.pcmChunks = [];
    this.pcmQueuedSamples = 0;
    for (const res of this.mp3Clients) {
      try {
        res.end();
      } catch {
        // Ignore closed socket.
      }
    }
    this.mp3Clients.clear();
  }

  clearQueue() {
    // Discard encoder lookahead as well as unplayed PCM and priming audio.
    this.encoder = new lamejs.Mp3Encoder(1, TARGET_SAMPLE_RATE, MP3_BITRATE_KBPS);
    this.recentMp3Ticks = [];
    this.currentSegParts = [];
    this.currentSegFrames = 0;
    this.currentSegStartSamples = this.totalSamplesEmitted;
    this.pcmChunks = [];
    this.pcmQueuedSamples = 0;
  }

  pushWavBuffer(wavBuffer) {
    const { samples, sampleRate } = parsePcm16Wav(wavBuffer);
    const int16 = convertToTargetInt16(samples, sampleRate);
    if (int16.length === 0) return { durationSec: 0, queuedBeforeSec: 0 };

    const queuedBeforeSec = this.pcmQueuedSamples / TARGET_SAMPLE_RATE;

    // Add a short 220ms trailing pause between queued live utterances.
    const padSamples = Math.floor(TARGET_SAMPLE_RATE * 0.22);
    const padded = new Int16Array(int16.length + padSamples);
    padded.set(int16, 0);

    // Prevent runaway queue lag: drop oldest excess if queue exceeds 16s.
    while (this.pcmQueuedSamples + padded.length > MAX_PCM_QUEUE_SAMPLES && this.pcmChunks.length > 0) {
      const dropped = this.pcmChunks.shift();
      this.pcmQueuedSamples -= dropped.length;
    }
    this.pcmChunks.push(padded);
    this.pcmQueuedSamples += padded.length;
    this.lastVoiceAt = Date.now();
    return {
      durationSec: int16.length / TARGET_SAMPLE_RATE,
      queuedBeforeSec,
    };
  }

  _pullPcmSamples(targetSamples, silenceFallback) {
    if (this.pcmQueuedSamples === 0) return silenceFallback;
    const out = new Int16Array(targetSamples);
    let filled = 0;
    while (filled < targetSamples && this.pcmChunks.length > 0) {
      const head = this.pcmChunks[0];
      const need = targetSamples - filled;
      if (head.length <= need) {
        out.set(head, filled);
        filled += head.length;
        this.pcmQueuedSamples -= head.length;
        this.pcmChunks.shift();
      } else {
        out.set(head.subarray(0, need), filled);
        this.pcmChunks[0] = head.subarray(need);
        this.pcmQueuedSamples -= need;
        filled += need;
      }
    }
    return out;
  }

  _encodeMp3Chunk(pcmInt16) {
    const parts = [];
    for (let offset = 0; offset < pcmInt16.length; offset += FRAME_SAMPLES) {
      const end = Math.min(pcmInt16.length, offset + FRAME_SAMPLES);
      const frame = end - offset === FRAME_SAMPLES
        ? pcmInt16.subarray(offset, end)
        : (() => {
            const pad = new Int16Array(FRAME_SAMPLES);
            pad.set(pcmInt16.subarray(offset, end), 0);
            return pad;
          })();
      const encoded = this.encoder.encodeBuffer(frame);
      if (encoded && encoded.length > 0) {
        parts.push(Buffer.from(encoded));
      }
    }
    return Buffer.concat(parts);
  }

  _emitFullSegment() {
    for (let i = 0; i < TICKS_PER_SEGMENT; i += 1) {
      this._emitNextTick();
    }
  }

  _emitNextTick() {
    const pcm = this._pullPcmSamples(TICK_SAMPLES, this.tickSilence);
    const mp3Tick = this._encodeMp3Chunk(pcm);
    if (mp3Tick.length === 0) return;

    this.recentMp3Ticks.push(mp3Tick);
    while (this.recentMp3Ticks.length > RECENT_TICK_LIMIT) {
      this.recentMp3Ticks.shift();
    }

    // Fan out raw MP3 ticks immediately (~104ms) to continuous /live.mp3 clients.
    for (const res of Array.from(this.mp3Clients)) {
      if (res.destroyed || res.writableEnded) {
        this.mp3Clients.delete(res);
        continue;
      }
      if (res.writableLength > MAX_MP3_CLIENT_BACKPRESS) {
        res.destroy();
        this.mp3Clients.delete(res);
        continue;
      }
      try {
        res.write(mp3Tick);
        this.bytesSent += mp3Tick.length;
      } catch {
        this.mp3Clients.delete(res);
      }
    }

    this.currentSegParts.push(mp3Tick);
    this.currentSegFrames += TICK_FRAMES;
    this.totalSamplesEmitted += TICK_SAMPLES;

    if (this.currentSegFrames >= FRAMES_PER_SEGMENT) {
      const mp3Body = Buffer.concat(this.currentSegParts);
      const pts90k = Math.round((this.currentSegStartSamples * 90000) / TARGET_SAMPLE_RATE);
      const id3Tag = buildId3PrivTimestamp(pts90k);
      const segmentBuf = Buffer.concat([id3Tag, mp3Body]);
      const seq = this.nextSeq;
      this.nextSeq += 1;
      this.lastSegmentAt = Date.now();

      this.segments.push({ seq, buffer: segmentBuf, mp3Body, createdAt: this.lastSegmentAt });
      while (this.segments.length > SEGMENT_RING_SIZE) {
        this.segments.shift();
      }
      this.currentSegParts = [];
      this.currentSegFrames = 0;
      this.currentSegStartSamples = this.totalSamplesEmitted;
    }
  }

  getPlaylist() {
    const list = this.segments.slice(-PLAYLIST_WINDOW);
    const mediaSeq = list.length ? list[0].seq : 0;
    const lines = [
      "#EXTM3U",
      "#EXT-X-VERSION:3",
      "#EXT-X-TARGETDURATION:2",
      `#EXT-X-MEDIA-SEQUENCE:${mediaSeq}`,
      "#EXT-X-DISCONTINUITY-SEQUENCE:0",
    ];
    for (const seg of list) {
      lines.push(`#EXTINF:${SEGMENT_DURATION_SEC.toFixed(3)},`);
      lines.push(`/segments/seg-${seg.seq}.mp3`);
    }
    return `${lines.join("\n")}\n`;
  }

  getSegment(seq) {
    const num = Number(seq);
    const found = this.segments.find((s) => s.seq === num);
    return found ? found.buffer : null;
  }

  attachMp3Client(req, res) {
    res.writeHead(200, {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    // Burst only the last ~418ms of raw MP3 ticks (~2.5 KB) so browsers join right at the live edge.
    for (const tickBuf of this.recentMp3Ticks) {
      if (tickBuf && tickBuf.length > 0) {
        res.write(tickBuf);
      }
    }
    this.mp3Clients.add(res);
    const cleanup = () => this.mp3Clients.delete(res);
    req.on("close", cleanup);
    res.on("close", cleanup);
    res.on("error", cleanup);
  }

  getStats() {
    return {
      running: this.running,
      segments: this.segments.length,
      nextSeq: this.nextSeq,
      queuedAudioSec: Number((this.pcmQueuedSamples / TARGET_SAMPLE_RATE).toFixed(2)),
      mp3Clients: this.mp3Clients.size,
      bytesSent: this.bytesSent,
      speaking: this.lastVoiceAt > 0 && Date.now() - this.lastVoiceAt < 8000,
      targetDurationSec: Number(SEGMENT_DURATION_SEC.toFixed(3)),
      bitrateKbps: MP3_BITRATE_KBPS,
    };
  }
}
