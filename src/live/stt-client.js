import { Worker } from "node:worker_threads";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class SttWorkerClient {
  constructor({ onSpeechSegment = () => {}, onTranscript = () => {}, onVad = () => {}, onError = () => {} } = {}) {
    this.worker = null;
    this.nextId = 1;
    this.pending = new Map();
    this.onSpeechSegment = onSpeechSegment;
    this.onTranscript = onTranscript;
    this.onVad = onVad;
    this.onError = onError;
    this.ready = false;
  }

  _ensureWorker() {
    if (this.worker) return;
    const workerPath = path.join(__dirname, "stt-worker.js");
    this.worker = new Worker(workerPath);
    this.worker.on("message", (msg) => {
      if (msg?.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(timer);
        if (msg.ok) resolve(msg);
        else reject(new Error(msg.error || "STT worker error"));
        return;
      }
      if (msg?.type === "speech_segment") this.onSpeechSegment(msg);
      else if (msg?.type === "transcript") this.onTranscript(msg);
      else if (msg?.type === "vad") this.onVad(msg);
      else if (msg?.type === "error") this.onError(msg.message || "STT error");
    });
    this.worker.on("error", (err) => {
      this.ready = false;
      this.onError(err.message);
    });
    this.worker.on("exit", () => {
      this.worker = null;
      this.ready = false;
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error("STT worker exited."));
      }
      this.pending.clear();
    });
  }

  _call(type, payload = {}, timeoutMs = 60000) {
    this._ensureWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`STT worker timed out (${type}).`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ id, type, ...payload });
    });
  }

  async init(modelDir, engine = "moonshine") {
    await this._call("init", { modelDir, engine }, 90000);
    this.ready = true;
  }

  pushPcm16(int16Buffer) {
    if (!this.worker || !this.ready) return;
    const copy = new Int16Array(int16Buffer.length);
    copy.set(int16Buffer);
    this.worker.postMessage({ type: "audio", pcm: copy }, [copy.buffer]);
  }

  async reset() {
    if (!this.worker) return;
    await this._call("reset", {}, 5000).catch(() => {});
  }

  async dispose() {
    this.ready = false;
    if (!this.worker) return;
    const w = this.worker;
    await new Promise(resolve => {
      w.once("exit", resolve);
      w.postMessage({ type: "dispose" });
    });
  }
}
