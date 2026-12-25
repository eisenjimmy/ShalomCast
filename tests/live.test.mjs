import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile, truncate } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setImmediate as tick } from "node:timers/promises";
import { createLivePipeline } from "../src/live/pipeline.js";
import { STT_PACK_FILES, sttModelsDir } from "../src/live/asset-manager.js";
import { SttWorkerClient } from "../src/live/stt-client.js";
import { OpenAiCompatTranslator } from "../src/live/translator.js";
import { encodePcm16Wav } from "../src/supertonic.js";
import { ChimePlayer } from "../src/renderer/chime.js";

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { resolve, promise };
}

async function fixture(t, synthesizeEnglish = async () => { throw Error("unexpected TTS"); }) {
  const dataRoot = await mkdtemp(path.join(tmpdir(), "shalom-live-"));
  t.after(() => rm(dataRoot, { recursive: true, force: true }));
  for (const { relPath, expectedBytes } of STT_PACK_FILES) {
    const file = path.join(sttModelsDir(dataRoot), relPath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, "test");
    await truncate(file, expectedBytes);
  }
  let client;
  t.mock.method(SttWorkerClient.prototype, "init", async function () {
    client = this;
    this.ready = true;
  });
  const live = createLivePipeline({
    appRoot: process.cwd(), dataRoot, getSettings: () => ({}), getSecret: () => "mock", synthesizeEnglish,
  });
  t.after(() => live.stopLive());
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    const job = deferred();
    requests.push({ ...job, messages: JSON.parse(body).messages });
    return Response.json({ choices: [{ message: { content: await job.promise } }] });
  });
  return { live, requests, send: (ko, fields) => client.onTranscript({ ko, ...fields }) };
}

test("long sentences retain their full post-speech budget and translation order", async (t) => {
  const spoken = [];
  const wavBuffer = encodePcm16Wav(new Float32Array(4410));
  const { live, send, requests } = await fixture(t, (text) => {
    spoken.push(text);
    return { wavBuffer, durationSec: 0.1 };
  });
  await live.startLive();
  send("첫째", { startedAtMs: Date.now() - 9400, endedAtMs: Date.now() - 1100 });
  send("둘째");
  await tick();
  assert.equal(requests.length, 1);
  requests[0].resolve("first");
  await tick();
  assert.equal(requests[1].messages.at(-2).content, "first");
  requests[1].resolve("second");
  await tick();
  assert.deepEqual(spoken, ["first", "second"]);
  send("늦음", { endedAtMs: Date.now() - 10000 });
  await tick();
  requests[2].resolve("stale");
  await tick();
  assert.equal(live.getStatusPayloadSync().droppedCount, 1);
  assert.equal(spoken.length, 2);
  assert.equal(live.getStatusPayloadSync().lastError, null);
  assert.ok(live.hlsBroadcaster.getStats().queuedAudioSec > 0);
  await live.pauseLive();
  assert.equal(live.hlsBroadcaster.getStats().queuedAudioSec, 0);
});

test("pause invalidates translation, queued audio and in-flight synthesis across resume", async (t) => {
  const pending = deferred();
  const spoken = [];
  const { live, send, requests } = await fixture(t, (en) => {
    spoken.push(en);
    return pending.promise;
  });
  const push = t.mock.method(live.hlsBroadcaster, "pushWavBuffer");
  const pcm = t.mock.method(SttWorkerClient.prototype, "pushPcm16", () => {});
  await live.startLive();
  send("A"); send("B"); send("C");
  await tick();
  requests[0].resolve("one");
  await tick();
  requests[1].resolve("two");
  await tick();
  assert.equal(live.getStatusPayloadSync().ttsQueueDepth, 1);
  const oldRevision = live.getStatusPayloadSync().modeRevision;
  await live.pauseLive();
  const resumed = await live.resumeLive();
  live.pushAudioPcm16(new Int16Array(1), oldRevision);
  assert.equal(pcm.mock.callCount(), 0);
  live.pushAudioPcm16(new Int16Array(1), resumed.modeRevision);
  assert.equal(pcm.mock.callCount(), 1);
  requests[2].resolve("three");
  pending.resolve({ wavBuffer: Buffer.alloc(0) });
  await tick();
  assert.equal(push.mock.callCount(), 0);
  assert.deepEqual(spoken, ["one"]);
  assert.equal(live.getStatusPayloadSync().ttsQueueDepth, 0);
  send("D");
  await tick();
  await live.stopLive();
  await live.startLive();
  requests[3].resolve("old session");
  await tick();
  assert.deepEqual(spoken, ["one"]);
});

test("live and demo are mutually exclusive, failed demo returns to idle", async (t) => {
  const { live } = await fixture(t);
  const start = live.startLive();
  await assert.rejects(live.runDemo(), /Stop live/);
  await start;
  await live.pauseLive();
  await assert.rejects(live.runDemo(), /Stop live/);
  await live.stopLive();
  await assert.rejects(live.runDemo(), /unexpected TTS/);
  assert.equal(live.mode, "idle");
  assert.equal(live.getStatusPayloadSync().demoRunning, false);
  assert.equal(live.hlsBroadcaster.running, false);
});

test("translation test uses supplied text without changing live history", async (t) => {
  const { live, requests } = await fixture(t);
  const result = live.testTranslate("오늘 본문");
  assert.equal(requests[0].messages.at(-1).content, "오늘 본문");
  requests[0].resolve("Today's reading");
  assert.equal((await result).en, "Today's reading");
  const translator = new OpenAiCompatTranslator();
  const history = ["a", "b", "c"].map((ko) => ({ ko, en: ko }));
  translator.history = history.slice();
  const probe = translator.probe({ apiKey: "mock" });
  assert.equal(requests[1].messages.length, 2);
  requests[1].resolve("welcome");
  await probe;
  assert.deepEqual(translator.history, history);
});

test("stopping a custom chime during loading suppresses playback and fallback", async (t) => {
  const chime = new ChimePlayer();
  const pending = deferred();
  t.mock.method(globalThis, "fetch", () => pending.promise);
  const preset = t.mock.method(chime, "playPreset", async () => {});
  const play = chime.play({}, {}, "custom", "intro");
  chime.stop();
  pending.resolve(new Response(null, { status: 404 }));
  await play;
  assert.equal(preset.mock.callCount(), 0);
});

test("Korean segmentation tolerates a breath and incomplete UTF-8", async () => {
  const { decodeSentencePieceTokens, shouldEndSpeech, trimTruncatedRepeat } = await import("../src/live/stt-worker.js");
  const vocab = new Map([[3, "▁예배"], [4, "<0xEC>"], [5, "<0x84>"], [6, "<0xB1>"]]);
  assert.equal(decodeSentencePieceTokens([3,4,5], vocab), "예배");
  assert.equal(decodeSentencePieceTokens([3,4,5,6], vocab), "예배성");
  assert.equal(shouldEndSpeech(4000, 600), false);
  assert.equal(shouldEndSpeech(6300, 32), false);
  assert.equal(shouldEndSpeech(6400, 256), true);
  assert.equal(shouldEndSpeech(9500, 0), true);
  assert.equal(trimTruncatedRepeat("담임 목사님께서 축도하십니다. 담임"), "담임 목사님께서 축도하십니다.");
  assert.equal(trimTruncatedRepeat("아멘. 아멘"), "아멘. 아멘");
  assert.equal(trimTruncatedRepeat("기도합시다. 기도합시다."), "기도합시다. 기도합시다.");
  assert.equal(trimTruncatedRepeat("오늘 말씀은 시편입니다. 오늘 말씀"), "오늘 말씀은 시편입니다.");
});

test("mixed speech, priority terms, optional correction and scripture safeguards", async (t) => {
  const { normalizeKoreanChurchStt, filterRelevantGlossary, unsafeReference } = await import("../src/live/translator.js");
  assert.equal(normalizeKoreanChurchStt("상도 여러분 주", ""), "상도 여러분 주");
  assert.equal(normalizeKoreanChurchStt("상도 여러분, 3장 16절", "상도 여러분=성도 여러분\n16절=17절"), "성도 여러분, 3장 16절");
  assert.equal(filterRelevantGlossary("담임목사님께서", "목사님=Pastor\n담임목사님=Senior Pastor\n축도=Benediction"), "담임목사님=Senior Pastor");
  assert.equal(filterRelevantGlossary("담임 목사님께서", "목사님=Pastor\n담임목사님=Senior Pastor"), "담임 목사님=Senior Pastor");
  assert.equal(filterRelevantGlossary("오늘 2부예배 후", ""), "2부예배=second service");
  assert.equal(filterRelevantGlossary("오늘 12부 예배 후", ""), "");
  assert.equal(filterRelevantGlossary("오늘 2부 예배 후", "2부예배=late service"), "2부 예배=late service");
  assert.match(filterRelevantGlossary("회개하지 않을 수 없습니다.", ""), /cannot help but/);
  assert.equal(unsafeReference("시편 23편 1절에서 6포절입니다.", "Psalm 23:1"), true);
  assert.equal(unsafeReference("10편 23편 1절입니다.", "Psalm 23:1"), true);
  assert.equal(unsafeReference("시편 23편 1절에서 6절입니다.", "Psalm 23:1-6."), false);
  assert.equal(unsafeReference("시편 23편 1절입니다.", 'Psalm 23:1, which reads: "The Lord..."'), true);
  assert.equal(unsafeReference("시편 23편 1절에서 요법절입니다.", "Psalm 23:1"), true);
  assert.equal(unsafeReference("시편 23편 1절입니다.", "Psalm 23, verse one."), false);
  assert.equal(unsafeReference("요한복음 3장 16절에서 18절입니다.", "John chapter three, verses sixteen to eighteen."), false);
  const translator = new OpenAiCompatTranslator();
  const fetch = t.mock.method(globalThis, "fetch", async (_, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.temperature, 0);
    assert.equal(body.repeat_penalty, 1.08);
    assert.ok(body.prompt.includes("English:\n\n\n성도 여러분"));
    assert.ok(!body.prompt.includes("Benediction"));
    return Response.json({ content: "Dear congregation" });
  });
  const config = { mode: "local-gemma", mixed: true, glossary: "축도=Benediction" };
  assert.equal((await translator.translate("Welcome to Youth Group.", config)).en, "Welcome to Youth Group.");
  assert.equal((await translator.translate("Room 2R1에 모여 주세요.", config)).review, true);
  assert.equal((await translator.translate("Meet in Room 201.", config)).en, "Meet in Room 201.");
  assert.equal((await translator.translate("성도 여러분", config)).en, "Dear congregation");
  assert.equal(fetch.mock.callCount(), 1);
});

test("clearing transcript discards late audio and conversation context", async (t) => {
  const spoken = [];
  const { live, send, requests } = await fixture(t, async text => {
    spoken.push(text);
    return { wavBuffer: encodePcm16Wav(new Float32Array(4410)), durationSec: .1 };
  });
  await live.startLive();
  send("A");
  await tick();
  requests[0].resolve("first");
  await tick();
  send("B");
  await tick();
  await live.clearTranscript();
  requests[1].resolve("late");
  await tick();
  send("C");
  await tick();
  assert.equal(requests[2].messages.length, 2);
  requests[2].resolve("new");
  await tick();
  assert.deepEqual(spoken, ["first", "new"]);
});

test("a 416 response cannot promote corrupt partial data", async (t) => {
  const { downloadFileResumable } = await import("../src/live/asset-manager.js");
  const dir = await mkdtemp(path.join(tmpdir(), "shalom-file-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "model");
  await writeFile(file + ".tmp", "bad");
  t.mock.method(globalThis, "fetch", async (_, options) =>
    options?.headers.Range ? new Response(null, { status: 416 }) : new Response("wrong"));
  await assert.rejects(downloadFileResumable("mock", file, () => {}, { expectedBytes: 5, sha256: "incorrect" }), /verification/);
  const { access } = await import("node:fs/promises");
  await assert.rejects(access(file), { code: "ENOENT" });
});

test("announcement OBS routes serve HTML, SSE events, and cached WAV audio", async (t) => {
  const { createListenerServer } = await import("../src/live/listener-server.js");
  const { HlsBroadcaster } = await import("../src/live/hls-broadcaster.js");
  const sampleWav = encodePcm16Wav(new Float32Array(2205));
  let state = { state: "idle", clipId: null, text: "" };
  const server = createListenerServer({
    appRoot: process.cwd(),
    host: "127.0.0.1",
    port: 0,
    hlsBroadcaster: new HlsBroadcaster(),
    getSnapshot: () => ({ mode: "idle", firstAudioSeq: 0, churchName: "Test", utterances: [] }),
    getAnnouncementState: () => state,
    getAnnouncementWav: (id) => (String(id) === "42" ? sampleWav : null),
  });
  const info = await server.start();
  t.after(() => server.stop());

  const pageRes = await fetch(`${info.url}/announcements`);
  assert.equal(pageRes.status, 200);
  assert.match(pageRes.headers.get("content-type") || "", /text\/html/);

  const wavRes = await fetch(`${info.url}/announcements/audio/42.wav`);
  assert.equal(wavRes.status, 200);
  assert.equal(wavRes.headers.get("content-type"), "audio/wav");
  assert.deepEqual(Buffer.from(await wavRes.arrayBuffer()), sampleWav);

  const ac = new AbortController();
  t.after(() => ac.abort());
  const sseRes = await fetch(`${info.url}/announcements/events`, { signal: ac.signal });
  assert.equal(sseRes.status, 200);
  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  let seen = "";
  while (!seen.includes("event: init")) {
    seen += decoder.decode((await reader.read()).value, { stream: true });
  }
  state = { state: "playing", clipId: 42, text: "주일 광고입니다." };
  server.broadcastAnnouncement(state);
  while (!seen.includes("event: announcement")) {
    seen += decoder.decode((await reader.read()).value, { stream: true });
  }
  assert.match(seen, /주일 광고입니다\./);
  assert.equal(server.listenerCount, 0);
  ac.abort();
});
