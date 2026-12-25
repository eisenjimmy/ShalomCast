// AudioWorkletProcessor that captures mixer input, downsamples to 16 kHz mono Int16,
// and posts ~200 ms chunks + RMS VU meter level to the renderer.

const TARGET_RATE = 16000;
const CHUNK_SAMPLES = 3200; // 200 ms @ 16 kHz

class Pcm16CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / TARGET_RATE;
    this.cursor = 0;
    this.outBuf = new Int16Array(CHUNK_SAMPLES);
    this.outIdx = 0;
    this.sumSq = 0;
    this.rmsCount = 0;
    this.revision = null;
    this.port.onmessage = ({ data }) => {
      // Never carry a partial microphone frame across pause/resume.
      this.revision = data;
      this.cursor = this.outIdx = this.sumSq = this.rmsCount = 0;
    };
  }

  process(inputs) {
    if (this.revision === null) return true;
    const input = inputs[0];
    if (!input || !input.length) return true;
    const ch0 = input[0];
    if (!ch0 || !ch0.length) return true;

    for (let i = 0; i < ch0.length; i += 1) {
      const s = ch0[i];
      this.sumSq += s * s;
      this.rmsCount += 1;
    }

    while (this.cursor < ch0.length) {
      const idx = Math.floor(this.cursor);
      const frac = this.cursor - idx;
      const a = ch0[idx];
      const b = ch0[Math.min(ch0.length - 1, idx + 1)];
      const sample = a + (b - a) * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      this.outBuf[this.outIdx] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
      this.outIdx += 1;

      if (this.outIdx >= CHUNK_SAMPLES) {
        const rms = Math.sqrt(this.sumSq / Math.max(1, this.rmsCount));
        const copy = new Int16Array(this.outBuf);
        this.port.postMessage({ pcm: copy, rms, revision: this.revision }, [copy.buffer]);
        this.outIdx = 0;
        this.sumSq = 0;
        this.rmsCount = 0;
      }
      this.cursor += this.ratio;
    }
    this.cursor -= ch0.length;
    return true;
  }
}

registerProcessor("pcm16-capture-processor", Pcm16CaptureProcessor);
