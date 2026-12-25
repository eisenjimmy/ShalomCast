import { parentPort } from "node:worker_threads";
import { SupertonicEngine } from "./supertonic.js";

let engine = null;
let chain = Promise.resolve();
let closing = false;

function enqueue(task) {
  chain = chain.then(task, task);
  return chain;
}

parentPort.on("message", (msg) => {
  const { id, type } = msg || {};
  if (type === "dispose") closing = true;
  enqueue(async () => {
    if (closing && type !== "dispose") return;
    try {
      if (type === "init") {
        if (engine && engine.modelDir !== msg.modelDir) {
          await engine.dispose();
          engine = null;
        }
        if (!engine) {
          engine = new SupertonicEngine(msg.modelDir);
        }
        await engine.init();
        parentPort.postMessage({ id, ok: true, sampleRate: engine.sampleRate });
        return;
      }

      if (type === "synthesize") {
        if (!engine || !engine.initialized) {
          throw new Error("Supertonic engine is not initialized.");
        }
        const startedAt = Date.now();
        const result = await engine.synthesize(msg.text, {
          lang: msg.lang,
          voice: msg.voice,
          voiceSpec: msg.voiceSpec || null,
          speed: msg.speed,
          totalStep: msg.totalStep,
          silenceDuration: msg.silenceDuration,
        });
        const elapsedMs = Date.now() - startedAt;
        const wavCopy = new Uint8Array(result.wavBuffer.length);
        wavCopy.set(result.wavBuffer);
        parentPort.postMessage(
          {
            id,
            ok: true,
            wav: wavCopy,
            durationSec: result.durationSec,
            sampleRate: result.sampleRate,
            speechStartSec: result.speechStartSec,
            speechEndSec: result.speechEndSec,
            lang: result.lang,
            voice: result.voice,
            elapsedMs,
          },
          [wavCopy.buffer],
        );
        return;
      }

      if (type === "dispose") {
        if (engine) {
          await engine.dispose();
          engine = null;
        }
        parentPort.postMessage({ id, ok: true });
        return;
      }

      throw new Error(`Unknown worker message type: ${type}`);
    } catch (error) {
      parentPort.postMessage({
        id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (type === "dispose") parentPort.close();
    }
  });
});
