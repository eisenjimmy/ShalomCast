import path from "node:path";
import { fileURLToPath } from "node:url";
import { SupertonicEngine } from "../src/supertonic.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modelDir = path.resolve(__dirname, "..", "models", "supertonic-3");

const CASES = [
  {
    name: "Korean church announcement with ※, date, time",
    text: "2026년 12월 27일 주일 오후 2시, 본당에서 성탄 감사 예배가 있습니다. ※ 주차 안내를 참고해 주세요.",
    voice: "F1",
    lang: "auto",
  },
  {
    name: "Mixed Korean + English",
    text: "이번 주 금요일 Youth Group 모임은 Zoom으로 진행됩니다.",
    voice: "M1",
    lang: "auto",
  },
  {
    name: "Pure English",
    text: "Welcome to Sunday worship. Please join us for fellowship right after the service.",
    voice: "F2",
    lang: "auto",
  },
  {
    name: "Distinct deep bass base voice (M5)",
    text: "샬롬, 오늘 예배에 참석하신 모든 분들께 평안과 은혜가 함께하시길 바랍니다.",
    voice: "M5",
    lang: "auto",
  },
  {
    name: "Dynamic L2-renormalized custom blend (F1 60% + M1 40%)",
    text: "Please note that Youth Group meets this Friday at 7:30 PM.",
    voiceSpec: { kind: "blend", voiceA: "F1", voiceB: "M1", ratio: 0.4 },
    lang: "auto",
  },
];

function validateWav(buf, expectedRate) {
  if (!Buffer.isBuffer(buf) || buf.length <= 10240) {
    throw new Error(`WAV too small: ${buf?.length || 0} bytes`);
  }
  const riff = buf.toString("ascii", 0, 4);
  const wave = buf.toString("ascii", 8, 12);
  const rate = buf.readUInt32LE(24);
  if (riff !== "RIFF" || wave !== "WAVE") {
    throw new Error(`Invalid WAV header: ${riff}/${wave}`);
  }
  if (rate !== expectedRate) {
    throw new Error(`Unexpected sample rate: ${rate} (expected ${expectedRate})`);
  }
}

async function main() {
  const initStart = Date.now();
  const engine = new SupertonicEngine(modelDir);
  await engine.init();
  console.log(`Supertonic 3 initialized in ${Date.now() - initStart} ms (sampleRate=${engine.sampleRate})`);

  for (const tc of CASES) {
    const t0 = Date.now();
    const res = await engine.synthesize(tc.text, {
      voice: tc.voice,
      voiceSpec: tc.voiceSpec,
      lang: tc.lang,
      speed: 1.0,
      totalStep: 8,
    });
    const elapsedMs = Date.now() - t0;

    validateWav(res.wavBuffer, 44100);
    if (!(res.durationSec > 0.5)) {
      throw new Error(`${tc.name}: duration too short (${res.durationSec})`);
    }
    if (!(res.speechStartSec >= 0 && res.speechStartSec < res.speechEndSec && res.speechEndSec <= res.durationSec + 0.01)) {
      throw new Error(`${tc.name}: invalid envelope start=${res.speechStartSec} end=${res.speechEndSec} dur=${res.durationSec}`);
    }

    const rtf = (elapsedMs / 1000) / res.durationSec;
    console.log(
      `PASS  ${tc.name}\n`
      + `      lang=${res.lang} voice=${res.voice} bytes=${res.wavBuffer.length} dur=${res.durationSec.toFixed(2)}s `
      + `env=[${res.speechStartSec.toFixed(2)}s..${res.speechEndSec.toFixed(2)}s] synth=${elapsedMs}ms (RTF=${rtf.toFixed(2)})`,
    );
  }

  await engine.dispose();
  console.log("\nAll Supertonic 3 synthesis tests passed.");
}

main().catch((err) => {
  console.error("TTS test failed:", err);
  process.exit(1);
});
