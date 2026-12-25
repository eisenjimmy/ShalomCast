import { LocalModelServer } from "./local-llama-manager.js";
import { findWhisperServerBinary } from "./asset-manager.js";
import { encodePcm16Wav } from "../supertonic.js";

const WHISPER_PROMPT = "주일 예배에 오신 성도 여러분을 환영합니다.";

export class LocalWhisperManager extends LocalModelServer {
  constructor({ dataRoot, port = 49163 }) {
    super({ dataRoot, port: process.env.SHALOMCAST_WHISPER_PORT || port, name: "whisper-server",
      findBinary: findWhisperServerBinary, flags: ["--language", "ko", "--no-timestamps"] });
  }

  async transcribeFloat32(pcm, signal) {
    if (!this.proc || this.status.state !== "running") throw new Error("Whisper is offline.");
    const form = new FormData();
    form.append("file", new Blob([encodePcm16Wav(pcm, 16000)], { type: "audio/wav" }), "speech.wav");
    for (const [key, value] of Object.entries({
      language: "ko", translate: "false", temperature: "0", temperature_inc: "0",
      response_format: "json", prompt: WHISPER_PROMPT,
    })) form.set(key, value);
    const reqSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000);
    const started = Date.now();
    const response = await fetch(this.baseUrl + "/inference", {
      method: "POST", body: form, signal: reqSignal,
    });
    if (!response.ok) throw new Error("Whisper HTTP " + response.status);
    const ko = String((await response.json()).text || "").replace(/\s+/g, " ").trim();
    const rms = Math.sqrt(pcm.reduce((sum, x) => sum + x * x, 0) / Math.max(pcm.length, 1));
    if (!ko || /^(?:\[음악\]|\(음악\)|\(박수\)|audio\s*text|Korean and English\.)$/i.test(ko)) return null;
    if (rms < 0.015 && ko === WHISPER_PROMPT) return null;
    if (rms < 0.01 && /^(시청해\s*주셔서\s*감사합니다|구독과\s*좋아요|MBC 뉴스|자막 제공|다음 영상에서|아멘)[.! ]*$/i.test(ko)) return null;
    return { ko, sttMs: Date.now() - started };
  }
}
