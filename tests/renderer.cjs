// Exercise the real renderer in an isolated, muted Electron window without models or hardware.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

// Chromium can still write caches after the quit event. Clean up from the parent.
if (!process.versions.electron) {
  const { spawnSync } = require("node:child_process");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "shalom-renderer-"));
  try {
    const result = spawnSync(require("electron"), [__filename, profile], { stdio: "inherit", timeout: 45000 });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    fs.rmSync(profile, { force: true, recursive: true, maxRetries: 3 });
  }
  return;
}

const { app, BrowserWindow, protocol } = require("electron");
app.setPath("userData", process.argv[2]);

function installMocks() {
  const scripts = ["A", "B"].map(id => ({ id, title: id, date: "2026-01-01", content: id }));
  const settings = { uiLocale: "en", chimeEnabled: false };
  const live = { mode: "idle", modeRevision: 0 };
  const m = window.mock = { writes: [], audio: [], casts: [], starts: 0, sinks: [], micCalls: 0, settings, live };
  window.shalomCast = { getConfig: async () => ({}), close: () => { m.close = true; } };
  window.EventSource = class extends EventTarget { constructor() { super(); m.events = this; } };
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: "audiooutput", deviceId: "broken" }];
  navigator.mediaDevices.getUserMedia = async () => { m.micCalls++; throw Error("mic denied"); };
  window.AudioContext = class extends AudioContext {
    constructor() { super({ sinkId: { type: "none" } }); }
    async setSinkId(id) { m.sinks.push(id); if (id) throw Error("disconnected"); }
    async decodeAudioData() { return this.createBuffer(1, this.sampleRate, this.sampleRate); }
    createBufferSource() {
      const src = super.createBufferSource();
      src.start = () => { m.starts++; m.currentSource = src; };
      return src;
    }
  };
  window.fetch = async (url, options = {}) => {
    if (url.startsWith("/feed")) return Response.json({ mode: "live", firstAudioSeq: 1, utterances: [] });
    if (url.startsWith("/audio/")) return new Promise(resolve => m.audio.push({ url, finish: () => resolve(new Response("clip")) }));
    if (url === "/api/live/audio") {
      m.captured = options.headers["X-Capture-Revision"];
      return new Response();
    }
    const body = options.body && JSON.parse(options.body);
    if (url === "/api/settings") {
      Object.assign(settings, body);
      return Response.json({ settings, status: { supertonic: { state: "ready" } } });
    }
    if (url === "/api/scripts") return Response.json({ scripts });
    if (url.startsWith("/api/scripts/")) {
      const id = url.split("/").pop();
      return new Promise(resolve => m.writes.push({ id, body, finish: () => resolve(Response.json({ script: { id, ...body } })) }));
    }
    if (url === "/api/announcements/cast") {
      m.casts.push(JSON.parse(options.body));
      return new Response(null, { status: 204 });
    }
    if (url === "/api/tts") return new Promise(resolve => m.audio.push({ ...body, finish: () => resolve(new Response("mock", { headers: { "X-ShalomCast-Clip-Id": "77" } })) }));
    if (url === "/api/live/test-translate") {
      m.sample = body;
      return Response.json({ en: "Welcome", model: "test", elapsedMs: 12 });
    }
    if (url === "/api/live/start") Object.assign(live, { mode: "live", modeRevision: 1 });
    if (url === "/api/live/stop") Object.assign(live, { mode: "idle", modeRevision: 2 });
    if (url.startsWith("/api/live/")) return Response.json({ live });
    throw Error(url);
  };
}

async function exercise() {
  const el = id => document.getElementById(id);
  const click = id => el(id).click();
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const until = async (fn, msg) => {
    for (let i = 0; i < 150; i++) {
      if (fn()) return;
      await sleep(20);
    }
    throw Error(msg + " / " + el("toast").textContent);
  };
  const select = i => document.querySelectorAll(".script-item")[i].click();
  const edit = value => {
    el("scriptTextarea").value = value;
    el("scriptTextarea").dispatchEvent(new Event("input"));
  };
  if (el("audioBtn")) {
    const send = (name, data) => mock.events.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) }));
    const voice = seq => send("utterance", { seq, status: "voiced", ko: "테스트", en: "test" });
    click("audioBtn");
    await until(() => el("audioBtn").classList.contains("listening"), "listener audio");
    voice(1);
    await until(() => mock.audio.length, "clip request");
    send("state", { mode: "paused", firstAudioSeq: 2 });
    check(el("liveAudio").muted, "stream not muted");
    send("state", { mode: "live", firstAudioSeq: 2 });
    mock.audio[0].finish();
    voice(1);
    voice(2);
    await until(() => mock.audio.length === 2, "resumed clip request");
    check(mock.starts === 0 && mock.audio[1].url === "/audio/2.mp3", "stale listener audio");
    mock.audio[1].finish();
    await until(() => mock.starts === 1, "new clip");
    console.log("PASS listener drops late clips across pause and resume");
    return;
  }
  await until(() => el("scriptTextarea").value === "A", "boot");
  edit("draft");
  select(1);
  await until(() => mock.writes.length, "flush before switch");
  check(mock.writes[0].id === "A" && mock.writes[0].body.content === "draft", "wrong target");
  select(0);
  check(el("scriptTextarea").value === "draft", "draft lost");
  edit("First sentence. Second sentence.");
  select(1);
  await sleep(30);
  check(mock.writes.length === 1, "concurrent writes");
  mock.writes[0].finish();
  await until(() => mock.writes.length === 2, "second write");
  mock.writes[1].finish();
  await sleep(30);
  select(1);
  check(el("scriptTextarea").value === "B", "inactive response replaced B");
  select(0);
  check(el("scriptTextarea").value === "First sentence. Second sentence.", "outdated response replaced A");
  console.log("PASS script switching and serialized saves");

  const field = el("scriptTextarea");
  field.setSelectionRange(0, "First sentence.".length);
  field.dispatchEvent(new Event("select"));
  check(!el("playSelection").hidden, "selection action missing");
  click("playSelection");
  await until(() => mock.audio.length, "TTS request");
  check(mock.audio.length === 1 && mock.audio[0].text === "First sentence.", "end marker ignored");
  click("playPauseButton");
  mock.audio[0].finish();
  await sleep(80);
  check(mock.starts === 0 && el("statusDot").dataset.state === "paused", "late playback");
  click("playPauseButton");
  await until(() => mock.starts === 1, "resume");
  click("stopButton");
  click("playPauseButton");
  await until(() => mock.audio.length === 2, "second TTS request");
  click("stopButton");
  mock.audio[1].finish();
  await sleep(80);
  check(mock.starts === 1, "stop ignored");
  console.log("PASS range, pause, resume and stop during synthesis");

  click("clearRangeButton");
  click("playPauseButton");
  await until(() => mock.audio.length === 4, "prefetch");
  mock.audio[2].finish();
  await until(() => document.querySelector(".active-word .lit"), "progressive highlight");
  edit("First sentence. New sentence.");
  mock.audio[3].finish();
  check(el("statusDot").dataset.state === "playing", "future edit stopped playback");
  mock.currentSource.onended();
  await until(() => mock.audio.length === 5, "replace prefetched sentence");
  check(mock.audio[4].text === "New sentence.", "obsolete future audio");
  mock.audio[4].finish();
  await until(() => mock.starts === 3, "start edited sentence");
  edit("첫 문장  [pause 2s]\n\n   다음 문장입니다.\n".repeat(30));
  check(el("stopButton").disabled, "changed passage kept playing");
  const mirror = el("prompterContent");
  await until(() => {mock.writes.at(-1).finish(); return mock.writes.at(-1).body.content === field.value}, "save Korean text");
  mock.writes.at(-1).finish();
  check(field.value === mirror.textContent, "mirror changed whitespace or pause tag");
  field.scrollTop = 450;
  await until(() => mirror.scrollTop === field.scrollTop, "synchronized scrolling");
  check(Math.abs(mirror.scrollHeight - field.scrollHeight) < 3, "line wrapping mismatch");
  console.log("PASS live edits, Korean layout, scroll and progressive highlight");
  const beforeDbl = mock.audio.length;
  field.setSelectionRange(0, 5);
  field.dispatchEvent(new Event("select"));
  check(!el("playSelection").hidden, "selection action missing before keyup");
  field.setSelectionRange(0, 0);
  field.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft" }));
  check(el("playSelection").hidden, "selection action stayed visible after keyup");
  edit("First sentence. Second sentence.");
  const secondIdx = field.value.indexOf("Second");
  field.setSelectionRange(secondIdx, secondIdx + "Second".length);
  field.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  await until(() => mock.audio.length > beforeDbl, "dblclick TTS request");
  check(el("playSelection").hidden && mock.audio[beforeDbl].text === "Second sentence.", "dblclick did not start from clicked word");
  click("stopButton");
  mock.audio[beforeDbl].finish();
  console.log("PASS double-click playback and selection hide on keyup");
  await until(() => mock.writes.at(-1)?.body.content === field.value, "flush previous edit before IME test");
  mock.writes.at(-1).finish();
  await sleep(30);
  const writesBeforeIme = mock.writes.length;
  field.dispatchEvent(new CompositionEvent("compositionstart"));
  edit("ㅎ");
  check(el("prompterContent").textContent === "ㅎ", "IME composition did not render live");
  await sleep(450);
  check(mock.writes.length === writesBeforeIme, "IME composition triggered save early");
  edit("한");
  field.dispatchEvent(new CompositionEvent("compositionend"));
  await until(() => mock.writes.length === writesBeforeIme + 1 && mock.writes.at(-1).body.content === "한", "save after IME compositionend");
  console.log("PASS Korean IME composition defers saves until compositionend");
  click("settingsButton");
  click("settingsTabBtnSharing");
  check(!el("settingsTabSharing").hidden && el("settingsTabLive").hidden, "sharing page");
  click("settingsTabBtnLive");
  el("sttEngine").value = "whisper-turbo";
  el("sttEngine").dispatchEvent(new Event("change"));
  el("translationSample").value = "환영합니다";
  click("settingsTestTranslateButton");
  await until(() => mock.sample, "translation probe");
  check(mock.sample.text === "환영합니다" && !mock.settings.liveSttEngine, "probe saved drafts");
  click("settingsCloseButton");
  check(!field.closest("[inert]"), "modal kept workspace disabled");
  console.log("PASS settings navigation and non-persistent translation test");

  const output = el("outputDeviceSelect");
  output.value = "__web_only__";
  output.dispatchEvent(new Event("change"));
  await until(() => !output.disabled && mock.settings.outputDeviceId === "__web_only__", "web-only output selection");
  check(mock.sinks.length === 0 && mock.casts.some(c => c.type === "play" && c.clipId === 77) && mock.casts.some(c => c.type === "stop"), "OBS cast or web-only output failed");
  output.value = "broken";
  output.dispatchEvent(new Event("change"));
  await until(() => !output.disabled, "output selection");
  check(mock.sinks.join(",") === "broken" && mock.settings.outputDeviceId === "__web_only__" && output.value === "__web_only__", "silent output fallback");
  console.log("PASS OBS announcement cast and web-only output");
  click("modeTabLive");
  click("liveGoLiveButton");
  await until(() => mock.micCalls && !el("liveGoLiveButton").disabled, "mic failure");
  check(mock.live.mode === "idle" && el("liveStatusPill").hidden, "false LIVE");
  console.log("PASS PA routing and microphone failure");

  // A generated, silent MediaStream exercises AudioWorklet setup without requesting a real mic.
  const source = new AudioContext();
  const stream = source.createMediaStreamDestination().stream;
  navigator.mediaDevices.getUserMedia = async () => stream;
  click("liveGoLiveButton");
  await until(() => mock.live.mode === "live", "start mixer");
  await until(() => mock.captured === "1", "worklet PCM capture");
  check(el("liveDemoButton").disabled, "demo available during live");
  stream.getAudioTracks()[0].dispatchEvent(new Event("ended"));
  await until(() => mock.live.mode === "idle" && el("liveStatusPill").hidden, "disconnected mixer");
  await source.close();
  console.log("PASS live microphone disconnect");

  click("modeTabAnnouncements");
  for (const write of mock.writes.slice(2)) write.finish();
  await sleep(30);
  const count = mock.writes.length;
  edit("before closing");
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  await until(() => mock.writes.length === count + 1, "close flush");
  check(event.defaultPrevented && !mock.close, "closed before save");
  mock.writes[count].finish();
  await until(() => mock.close, "close after save");
  console.log("PASS closing waits for save");
}

app.whenReady().then(async () => {
  protocol.handle("http", request => {
    const name = new URL(request.url).pathname.slice(1) || "index.html";
    if (!/^[a-z0-9.-]+\.(html|js|css)$/.test(name)) return new Response(null, { status: 404 });
    const folder = name === "listen.html" ? "../src/live/public" : "../src/renderer";
    let body = fs.readFileSync(path.join(__dirname, folder, name), "utf8");
    if (name.endsWith(".html")) body = body.replace("<head>", `<head><script>(${installMocks})();</script>`);
    const type = name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "text/html";
    return new Response(body, { headers: { "Content-Type": type + "; charset=utf-8" } });
  });
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  win.webContents.setAudioMuted(true);
  win.webContents.on("console-message", (_, level, message) => {
    if (level >= 3 || message.startsWith("PASS")) console.log(message);
  });
  for (const page of ["index.html", "listen.html"]) {
    await win.loadURL("http://127.0.0.1/" + page);
    await win.webContents.executeJavaScript(`(${exercise})()`, true);
  }
  app.exit(0);
}).catch(err => { console.error(err); app.exit(1); });
