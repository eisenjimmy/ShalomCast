// Modular Live Korean -> English Worship Translation booth view controller.

export function createLiveViewController({ bridge, apiJson, tr, showToast, getSettings, patchSettings, getStatus, onOpenSettings, onSwitchToLive }) {
  const el = {
    sttEngine: document.getElementById("sttEngine"),
    sttBadge: document.getElementById("sttBadge"),
    sttHelp: document.getElementById("sttHelp"),
    sttProgress: document.getElementById("sttProgress"),
    installStt: document.getElementById("installStt"),
    corrections: document.getElementById("corrections"),
    translationSample: document.getElementById("translationSample"),

    modeTabAnnouncements: document.getElementById("modeTabAnnouncements"),
    modeTabLive: document.getElementById("modeTabLive"),
    announcementsView: document.getElementById("announcementsView"),
    liveView: document.getElementById("liveView"),
    liveStatusPill: document.getElementById("liveStatusPill"),

    liveInputSelect: document.getElementById("liveInputSelect"),
    liveRefreshDevicesButton: document.getElementById("liveRefreshDevicesButton"),
    liveVuBar: document.getElementById("liveVuBar"),
    liveGoLiveButton: document.getElementById("liveGoLiveButton"),
    livePauseButton: document.getElementById("livePauseButton"),
    liveStopButton: document.getElementById("liveStopButton"),
    liveBoothOutputToggle: document.getElementById("liveBoothOutputToggle"),
    liveBoothOutputSelect: document.getElementById("liveBoothOutputSelect"),
    livePreflightButton: document.getElementById("livePreflightButton"),
    liveDemoButton: document.getElementById("liveDemoButton"),

    liveSetupBanner: document.getElementById("liveSetupBanner"),
    liveSetupText: document.getElementById("liveSetupText"),
    liveSttProgressWrap: document.getElementById("liveSttProgressWrap"),
    liveSttProgressBar: document.getElementById("liveSttProgressBar"),
    liveSttProgressText: document.getElementById("liveSttProgressText"),
    liveDownloadSttButton: document.getElementById("liveDownloadSttButton"),
    liveOpenSettingsButton: document.getElementById("liveOpenSettingsButton"),

    livePreflightPanel: document.getElementById("livePreflightPanel"),
    liveListenerBadge: document.getElementById("liveListenerBadge"),
    liveQrBox: document.getElementById("liveQrBox"),
    livePublicUrlText: document.getElementById("livePublicUrlText"),
    liveSaveQrButton: document.getElementById("liveSaveQrButton"),
    liveCopyUrlButton: document.getElementById("liveCopyUrlButton"),
    liveOpenLocalButton: document.getElementById("liveOpenLocalButton"),
    liveTunnelBadge: document.getElementById("liveTunnelBadge"),
    liveTunnelToggleButton: document.getElementById("liveTunnelToggleButton"),
    liveTelemetry: document.getElementById("liveTelemetry"),
    liveCopySubtitlesButton: document.getElementById("liveCopySubtitlesButton"),

    footerAnnouncementsInfo: document.getElementById("footerAnnouncementsInfo"),
    footerLiveInfo: document.getElementById("footerLiveInfo"),
    footerLiveDot: document.getElementById("footerLiveDot"),
    footerLiveStatus: document.getElementById("footerLiveStatus"),

    liveFreshnessLabel: document.getElementById("liveFreshnessLabel"),
    liveClearButton: document.getElementById("liveClearButton"),
    liveTranscriptScroll: document.getElementById("liveTranscriptScroll"),
    liveTranscriptEmpty: document.getElementById("liveTranscriptEmpty"),
    liveTranscriptList: document.getElementById("liveTranscriptList"),

    // Settings modal fields
    settingsCloudflaredBadge: document.getElementById("settingsCloudflaredBadge"),
    settingsLiveChurchName: document.getElementById("settingsLiveChurchName"),
    settingsLivePublicUrl: document.getElementById("settingsLivePublicUrl"),
    settingsTunnelTokenState: document.getElementById("settingsTunnelTokenState"),
    settingsTunnelToken: document.getElementById("settingsTunnelToken"),
    settingsDownloadCloudflaredButton: document.getElementById("settingsDownloadCloudflaredButton"),
    settingsLiveTranslatorMode: document.getElementById("settingsLiveTranslatorMode"),
    settingsLocalGemmaBox: document.getElementById("settingsLocalGemmaBox"),
    settingsCloudTranslatorBox: document.getElementById("settingsCloudTranslatorBox"),
    settingsLiveLocalTier: document.getElementById("settingsLiveLocalTier"),
    settingsLocalTranslatorBadge: document.getElementById("settingsLocalTranslatorBadge"),
    settingsLocalTranslatorHint: document.getElementById("settingsLocalTranslatorHint"),
    settingsDownloadTranslatorButton: document.getElementById("settingsDownloadTranslatorButton"),
    settingsTranslatorProgressWrap: document.getElementById("settingsTranslatorProgressWrap"),
    settingsTranslatorProgressBar: document.getElementById("settingsTranslatorProgressBar"),
    settingsTranslatorProgressText: document.getElementById("settingsTranslatorProgressText"),
    settingsTestTranslateButton: document.getElementById("settingsTestTranslateButton"),
    settingsTestTranslateResult: document.getElementById("settingsTestTranslateResult"),
    settingsLiveEndpoint: document.getElementById("settingsLiveEndpoint"),
    settingsLiveModel: document.getElementById("settingsLiveModel"),
    settingsOpenaiKeyState: document.getElementById("settingsOpenaiKeyState"),
    settingsOpenaiApiKey: document.getElementById("settingsOpenaiApiKey"),
    settingsLiveVoice: document.getElementById("settingsLiveVoice"),
    settingsLiveGlossary: document.getElementById("settingsLiveGlossary"),
    settingsQuickTunnelButton: document.getElementById("settingsQuickTunnelButton"),
  };

  let activeTab = "announcements";
  let liveStatus = null;
  let lastQrUrl = "";
  let eventSource = null;
  let captureCtx = null;
  let captureStream = null;
  let captureNode = null;
  let lastWarning = "";
  let starting = false;
  let boothSource = null;
  let boothRevision = 0;
  let boothAudioCtx = null;
  let currentBoothSinkId = "";
  let boothPlayChain = Promise.resolve();
  const uttCards = new Map();

  function setTab(tab) {
    activeTab = tab === "live" ? "live" : "announcements";
    const isLive = activeTab === "live";
    el.announcementsView.hidden = isLive;
    el.liveView.hidden = !isLive;
    el.modeTabAnnouncements.classList.toggle("active", !isLive);
    el.modeTabLive.classList.toggle("active", isLive);
    if (el.footerAnnouncementsInfo) el.footerAnnouncementsInfo.hidden = isLive;
    if (el.footerLiveInfo) el.footerLiveInfo.hidden = !isLive;
    if (isLive) {
      populateAudioDevices();
      refreshStatus();
      connectEvents();
      if (typeof onSwitchToLive === "function") onSwitchToLive();
    }
  }

  async function populateAudioDevices() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const s = getSettings() || {};

      // Mixer inputs
      const inputs = devices.filter((d) => d.kind === "audioinput");
      el.liveInputSelect.replaceChildren();
      const defIn = document.createElement("option");
      defIn.value = "";
      defIn.textContent = tr("liveDefaultInput");
      el.liveInputSelect.appendChild(defIn);
      for (const dev of inputs) {
        if (dev.deviceId === "default") continue;
        const opt = document.createElement("option");
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `Input ${dev.deviceId.slice(0, 6)}`;
        el.liveInputSelect.appendChild(opt);
      }
      // Match saved deviceId, falling back to label if macOS rotated the hash after reboot.
      let matchedInput = inputs.find((d) => d.deviceId && d.deviceId === s.liveInputDeviceId);
      if (!matchedInput && s.liveInputDeviceLabel) {
        matchedInput = inputs.find((d) => d.label === s.liveInputDeviceLabel);
      }
      if (s.liveInputDeviceId && !matchedInput) {
        el.liveInputSelect.add(new Option(tr("inputUnavailable"), s.liveInputDeviceId));
      }
      el.liveInputSelect.value = matchedInput?.deviceId || s.liveInputDeviceId || "";
      el.liveBoothOutputToggle.checked = Boolean(s.liveBoothOutputEnabled);
      el.liveBoothOutputSelect.hidden = !s.liveBoothOutputEnabled;

      // Optional FM transmitter output
      const outputs = devices.filter((d) => d.kind === "audiooutput");
      el.liveBoothOutputSelect.replaceChildren();
      const defOut = document.createElement("option");
      defOut.value = "";
      defOut.textContent = tr("systemDefaultSpeaker");
      el.liveBoothOutputSelect.appendChild(defOut);
      for (const dev of outputs) {
        if (dev.deviceId === "default") continue;
        const opt = document.createElement("option");
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `Output ${dev.deviceId.slice(0, 6)}`;
        el.liveBoothOutputSelect.appendChild(opt);
      }
      if (s.liveBoothOutputDeviceId && !outputs.some((d) => d.deviceId === s.liveBoothOutputDeviceId)) {
        el.liveBoothOutputSelect.add(new Option(tr("outputUnavailable"), s.liveBoothOutputDeviceId));
        stopBoothAudio();
      }
      el.liveBoothOutputSelect.value = s.liveBoothOutputDeviceId || "";
    } catch (err) {
      console.warn("[ShalomCast Live] enumerateDevices failed:", err.message);
    }
  }

  async function renderQr(url) {
    if (!url || url === lastQrUrl) return;
    try {
      const res = await apiJson(`/api/live/qr?format=svg&url=${encodeURIComponent(url)}`);
      lastQrUrl = res.url;
      el.liveQrBox.innerHTML = res.svg;
      el.livePublicUrlText.textContent = res.url;
    } catch (err) {
      console.warn("[ShalomCast Live] QR error:", err.message);
    }
  }

  function applyStatus(st) {
    if (!st || st.modeRevision < liveStatus?.modeRevision) return;
    if (captureNode && st.modeRevision !== liveStatus?.modeRevision) {
      captureNode.port.postMessage(st.mode === "live" && !st.demoRunning ? st.modeRevision : null);
    }
    liveStatus = st;
    const mode = st.mode || "idle";
    const isLive = mode === "live";
    const isPaused = mode === "paused";
    const active = isLive || isPaused;

    // Header pill visible across BOTH tabs when Live Translation is active
    el.liveStatusPill.hidden = !active;
    el.liveStatusPill.classList.toggle("paused", isPaused);
    el.liveStatusPill.textContent = isPaused
      ? tr("livePillPaused", { count: st.listeners || 0 })
      : tr("livePillLive", { count: st.listeners || 0 });

    if (!isLive) {
      el.liveVuBar.style.width = "0%";
      audioSendQueue = [];
      stopBoothAudio();
    }
    el.liveInputSelect.disabled = active || starting;
    el.liveDemoButton.disabled = starting || (active && !st.demoRunning);
    el.livePauseButton.disabled = !active;
    el.livePauseButton.textContent = isPaused ? tr("liveResume") : tr("livePauseWorship");
    el.liveStopButton.disabled = !active;
    el.liveDemoButton.textContent = st.demoRunning ? tr("liveDemoStop") : tr("liveDemo");
    el.liveDemoButton.classList.toggle("on", Boolean(st.demoRunning));
    el.liveListenerBadge.textContent = `${st.listeners || 0} ${tr("liveListeners")}`;

    const m = st.metrics || {};
    const totalMs = m.lagMs || (m.sttMs || 0) + (m.translateMs || 0) + (m.ttsMs || 0);
    if (active && totalMs > 0) {
      el.liveTelemetry.hidden = false;
      el.liveTelemetry.textContent = tr("liveResponseTime", { sec: (totalMs / 1000).toFixed(1) });
    } else {
      el.liveTelemetry.hidden = true;
    }
    el.liveFreshnessLabel.textContent = active
      ? (st.speechQueueDepth > 1 || st.ttsQueueDepth > 1 ? tr("liveCatchingUp") : tr("liveFreshnessLive"))
      : "";

    if (el.footerLiveDot) {
      el.footerLiveDot.dataset.state = isLive ? "playing" : isPaused ? "paused" : "idle";
    }
    if (el.footerLiveStatus) {
      const count = st.listeners || 0;
      if (isLive) el.footerLiveStatus.textContent = `${tr("liveFreshnessLive")} · ${count} ${tr("liveListeners")}`;
      else if (isPaused) el.footerLiveStatus.textContent = `${tr("livePausedShort")} · ${count} ${tr("liveListeners")}`;
      else el.footerLiveStatus.textContent = tr("liveStandby");
    }

    // Setup banner
    const sttInstalled = st.sttInstalled !== false;
    const turbo = st.sttEngine === "whisper-turbo";
    const dl = turbo ? st.whisperDownloadJob : st.sttDownload;
    updateSttSettings();
    if (active && st.lastError && st.lastError !== lastWarning) showToast(st.lastError, true);
    lastWarning = st.lastError;
    const lt = st.localTranslator || {};
    const usingLocal = (getSettings()?.liveTranslatorMode || lt.mode || "cloud") === "local-gemma";
    const activeTier = getSettings()?.liveLocalModelTier || lt.tier || "4b";
    const localReady = activeTier === "12b" ? Boolean(lt.ready12b) : Boolean(lt.ready4b);
    const needsKey = !usingLocal && !st.hasOpenaiKey && !/^https?:\/\/(127\.0\.0\.1|localhost)/i.test(getSettings()?.liveTranslatorEndpoint || "");
    const needsLocalModel = usingLocal && (!localReady || !lt.llamaInstalled);
    el.liveGoLiveButton.disabled = Boolean(active || starting || !sttInstalled || dl?.running);
    if (!sttInstalled || dl?.running) {
      el.liveSetupBanner.hidden = false;
      const unavailable = turbo && st.whisperAvailable === false;
      el.liveDownloadSttButton.hidden = Boolean(unavailable || dl?.running);
      el.liveOpenSettingsButton.hidden = false;
      el.liveSetupText.textContent = unavailable ? tr("whisperMissing") : turbo ? tr("sttAccurate") : tr("liveSetupDesc");
      if (dl && dl.running) {
        el.liveSttProgressWrap.hidden = false;
        const pct = downloadPercent(dl);
        el.liveSttProgressBar.style.width = `${pct}%`;
        el.liveSttProgressText.textContent = pct + "% · " + (dl.file || "");
      } else if (dl && dl.status === "error") {
        el.liveSttProgressWrap.hidden = false;
        el.liveSttProgressText.textContent = `Error: ${dl.error}`;
      } else {
        el.liveSttProgressWrap.hidden = true;
      }
    } else if (needsLocalModel) {
      el.liveSetupBanner.hidden = false;
      el.liveDownloadSttButton.hidden = true;
      el.liveSttProgressWrap.hidden = true;
      el.liveOpenSettingsButton.hidden = false;
      el.liveSetupText.textContent = tr("liveLocalMissingBanner");
    } else if (needsKey) {
      el.liveSetupBanner.hidden = false;
      el.liveDownloadSttButton.hidden = true;
      el.liveSttProgressWrap.hidden = true;
      el.liveOpenSettingsButton.hidden = false;
      el.liveSetupText.textContent = tr("liveKeyMissing");
    } else {
      el.liveSetupBanner.hidden = true;
    }

    // Tunnel status
    const t = st.tunnel || {};
    el.liveTunnelBadge.classList.toggle("ready", t.state === "running");
    if (t.state === "running") el.liveTunnelBadge.textContent = tr("liveTunnelRunning");
    else if (t.state === "starting") el.liveTunnelBadge.textContent = tr("liveTunnelStarting");
    else if (t.state === "error") el.liveTunnelBadge.textContent = `${tr("liveTunnelError")}: ${t.lastError || ""}`;
    else el.liveTunnelBadge.textContent = tr("liveTunnelStopped");
    el.liveTunnelToggleButton.textContent = t.state === "running" || t.state === "starting"
      ? tr("liveStopTunnel")
      : tr("liveStartTunnel");

    // Settings cloudflared badge & install button
    if (el.settingsCloudflaredBadge) {
      el.settingsCloudflaredBadge.textContent = t.installed ? tr("liveCfInstalled") : tr("liveCfMissing");
      el.settingsCloudflaredBadge.classList.toggle("ready", Boolean(t.installed));
    }
    if (el.settingsDownloadCloudflaredButton) {
      const cfBusy = Boolean(st.cfDownload && st.cfDownload.running);
      el.settingsDownloadCloudflaredButton.hidden = Boolean(t.installed) || cfBusy;
      el.settingsDownloadCloudflaredButton.disabled = cfBusy;
    }

    // Settings local TranslateGemma panel
    updateLocalTranslatorUi(lt);

    if (st.publicUrl) renderQr(st.publicUrl);
  }

  function downloadPercent(job) {
    const total = job.totalExpectedBytes || job.totalBytes;
    return total ? Math.min(100, Math.round(100 * (job.totalBytesReceived || job.receivedBytes || 0) / total)) : 0;
  }

  function updateSttSettings() {
    const st = liveStatus || {};
    const turbo = el.sttEngine.value === "whisper-turbo";
    const ready = turbo ? st.whisperReady : st.moonshineReady ?? st.sttInstalled;
    const unavailable = turbo && st.whisperAvailable === false;
    const job = turbo ? st.whisperDownloadJob : st.sttDownload;
    const active = st.mode === "live" || st.mode === "paused";
    el.sttBadge.textContent = tr(ready ? "liveLocalReady" : "liveLocalMissing");
    el.sttBadge.classList.toggle("ready", Boolean(ready));
    el.installStt.hidden = Boolean(ready || unavailable || job?.running);
    el.installStt.disabled = Boolean(st.sttDownload?.running || st.whisperDownloadJob?.running);
    el.sttProgress.hidden = !job?.running;
    el.sttProgress.max = 100;
    el.sttProgress.value = job ? downloadPercent(job) : 0;
    el.sttHelp.textContent = job?.running ? (job.file || "") + " · " + el.sttProgress.value + "%" :
      job?.error || tr(active ? "stopBeforeChange" : unavailable ? "whisperMissing" : turbo ? "accurateHelp" : "fastHelp");
    for (const control of [el.sttEngine, el.settingsLiveTranslatorMode, el.settingsLiveLocalTier,
      el.settingsLiveEndpoint, el.settingsLiveModel, el.settingsOpenaiApiKey, el.corrections]) control.disabled = active;
    el.settingsTestTranslateButton.disabled = active || testing;
  }

  let testing = false;
  function updateLocalTranslatorUi(lt = liveStatus?.localTranslator || {}) {
    if (!el.settingsLiveTranslatorMode) return;
    const isLocal = el.settingsLiveTranslatorMode.value === "local-gemma";
    el.settingsLocalGemmaBox.hidden = !isLocal;
    el.settingsCloudTranslatorBox.hidden = isLocal;
    if (!isLocal) return;

    const tier = el.settingsLiveLocalTier.value === "12b" ? "12b" : "4b";
    const modelReady = tier === "12b" ? Boolean(lt.ready12b) : Boolean(lt.ready4b);
    const engineReady = Boolean(lt.llamaInstalled);
    const ready = modelReady && engineReady;
    const job = lt.downloadJob;
    const downloading = Boolean(job && job.running);

    el.settingsLocalTranslatorBadge.textContent = ready ? tr("liveLocalReady") : tr("liveLocalMissing");
    el.settingsLocalTranslatorBadge.classList.toggle("ready", ready);
    el.settingsDownloadTranslatorButton.hidden = ready || downloading;
    el.settingsDownloadTranslatorButton.disabled = downloading;
    el.settingsLocalTranslatorHint.textContent = ready
      ? tr("liveLocalReadyHint")
      : tr("liveLocalMissingHint", { size: tier === "12b" ? "6.8 GB" : "2.3 GB" });

    if (downloading) {
      el.settingsTranslatorProgressWrap.hidden = false;
      const pct = job.totalBytes ? Math.min(100, Math.round((job.receivedBytes / job.totalBytes) * 100)) : 0;
      const mb = (Number(job.receivedBytes || 0) / 1048576).toFixed(0);
      el.settingsTranslatorProgressBar.style.width = `${pct}%`;
      el.settingsTranslatorProgressText.textContent = `${pct}% (${mb} MB)`;
    } else if (job && job.status === "error") {
      el.settingsTranslatorProgressWrap.hidden = false;
      el.settingsTranslatorProgressText.textContent = `Error: ${job.error}`;
    } else {
      el.settingsTranslatorProgressWrap.hidden = true;
    }
  }

  function renderUtterance(utt) {
    if (!utt || !utt.seq) return;
    el.liveTranscriptEmpty.hidden = true;
    let card = uttCards.get(utt.seq);
    if (!card) {
      card = document.createElement("article");
      card.className = "live-utt-card";
      const koEl = document.createElement("div");
      koEl.className = "live-utt-ko";
      const enEl = document.createElement("div");
      enEl.className = "live-utt-en";
      const metaEl = document.createElement("div");
      metaEl.className = "live-utt-meta tabular";
      card.append(koEl, enEl, metaEl);
      el.liveTranscriptList.appendChild(card);
      uttCards.set(utt.seq, card);
      while (uttCards.size > 60) {
        const firstKey = uttCards.keys().next().value;
        uttCards.get(firstKey)?.remove();
        uttCards.delete(firstKey);
      }
    }
    card.classList.toggle("dropped", utt.status === "dropped");
    card.querySelector(".live-utt-ko").textContent = utt.ko || "";
    card.querySelector(".live-utt-en").textContent = utt.status === "review" ? tr("checkReference")
      : utt.status === "skipped" ? tr("skipped") : utt.en || "…";
    const timeStr = new Date(utt.voicedAtMs || utt.startedAtMs || Date.now())
      .toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    card.querySelector(".live-utt-meta").textContent = utt.status === "dropped"
      ? `${timeStr} · ${tr("liveSubtitleOnly")}`
      : timeStr;
    for (const prev of el.liveTranscriptList.querySelectorAll(".live-utt-card.latest")) {
      prev.classList.remove("latest");
    }
    if (el.liveTranscriptList.lastElementChild) {
      el.liveTranscriptList.lastElementChild.classList.add("latest");
    }
    el.liveTranscriptScroll.scrollTop = el.liveTranscriptScroll.scrollHeight;
  }

  function stopBoothAudio() {
    boothRevision += 1;
    if (boothSource) {
      try { boothSource.stop(); } catch {}
      boothSource = null;
    }
  }

  async function routeBoothOutput(deviceId) {
    if (!boothAudioCtx || boothAudioCtx.state === "closed") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      boothAudioCtx = new AudioCtx();
      currentBoothSinkId = "";
    }
    const targetSink = deviceId || "";
    if (targetSink === currentBoothSinkId) return;
    if (typeof boothAudioCtx.setSinkId !== "function") {
      if (!targetSink) return;
      throw new Error(tr("outputUnavailable"));
    }
    try {
      await boothAudioCtx.setSinkId(targetSink);
      currentBoothSinkId = targetSink;
    } catch {
      throw new Error(tr("outputUnavailable"));
    }
  }

  async function playBoothAudio(seq) {
    const s = getSettings();
    if (!s?.liveBoothOutputEnabled || liveStatus?.mode !== "live") return;
    const revision = boothRevision;
    boothPlayChain = boothPlayChain.then(async () => {
      try {
        if (revision !== boothRevision) return;
        const res = await fetch(`/api/live/booth-audio/${seq}`);
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        if (revision !== boothRevision) return;
        await routeBoothOutput(s.liveBoothOutputDeviceId);
        if (boothAudioCtx.state === "suspended") await boothAudioCtx.resume();
        const audioBuf = await boothAudioCtx.decodeAudioData(buf);
        if (revision !== boothRevision) return;
        const src = boothAudioCtx.createBufferSource();
        boothSource = src;
        src.buffer = audioBuf;
        src.connect(boothAudioCtx.destination);
        await new Promise((resolve) => {
          src.onended = resolve;
          src.start(0);
        });
      } catch (err) {
        if (revision === boothRevision) showToast(err.message, true);
      }
    });
  }

  function connectEvents() {
    if (eventSource) return;
    eventSource = new EventSource("/api/live/events");
    eventSource.addEventListener("init", (ev) => {
      const data = JSON.parse(ev.data || "{}");
      if (data.status) applyStatus({ ...liveStatus, ...data.status });
      if (Array.isArray(data.utterances)) {
        for (const u of data.utterances) renderUtterance(u);
      }
    });
    eventSource.addEventListener("status", (ev) => {
      const st = JSON.parse(ev.data || "{}");
      applyStatus({ ...liveStatus, ...st });
    });
    eventSource.addEventListener("vad", (ev) => {
      const v = JSON.parse(ev.data || "{}");
      if (v.active) el.liveVuBar.style.opacity = "1";
    });
    eventSource.addEventListener("utterance", (ev) => {
      renderUtterance(JSON.parse(ev.data || "{}"));
    });
    eventSource.addEventListener("booth-audio", (ev) => {
      const data = JSON.parse(ev.data || "{}");
      if (data.seq) playBoothAudio(data.seq);
    });
    eventSource.addEventListener("clear", () => {
      stopBoothAudio();
      el.liveTranscriptList.replaceChildren();
      uttCards.clear();
      el.liveTranscriptEmpty.hidden = false;
    });
    // EventSource automatically reconnects after a transient disconnect.
  }

  let audioSendQueue = [];
  let audioSending = false;

  async function drainAudioSendQueue() {
    if (audioSending) return;
    audioSending = true;
    try {
      while (audioSendQueue.length > 0 && liveStatus?.mode === "live") {
        const { buf, revision } = audioSendQueue.shift();
        try {
          await fetch("/api/live/audio", {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream", "X-Capture-Revision": String(revision) },
            body: buf,
          });
        } catch {}
      }
    } finally {
      audioSending = false;
    }
  }

  async function startMicCapture() {
    stopMicCapture();
    const deviceId = el.liveInputSelect.value || getSettings()?.liveInputDeviceId || undefined;
    // Force AEC/NS/AGC off so mixer feeds stay clean and uncompressed.
    captureStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
    const stream = captureStream;
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState !== "live") throw new Error(tr("inputUnavailable"));
    track.onended = async () => {
      if (captureStream !== stream) return;
      stopMicCapture();
      showToast(tr("inputUnavailable"), true);
      if (!starting) await stopBroadcast();
    };
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    captureCtx = new AudioCtx();
    await captureCtx.audioWorklet.addModule("/pcm-worklet.js");
    if (captureCtx?.state === "suspended") await captureCtx.resume();
    if (captureStream !== stream || captureCtx.state !== "running") throw new Error(tr("inputUnavailable"));
    const source = captureCtx.createMediaStreamSource(captureStream);
    captureNode = new AudioWorkletNode(captureCtx, "pcm16-capture-processor");
    captureNode.port.onmessage = (ev) => {
      const { pcm, rms, revision } = ev.data || {};
      if (revision !== liveStatus?.modeRevision) return;
      if (rms !== undefined) {
        el.liveVuBar.style.width = `${Math.min(100, Math.round(rms * 420))}%`;
      }
      if (pcm && !starting && !liveStatus?.demoRunning && liveStatus?.mode === "live") {
        while (audioSendQueue.length >= 6) {
          audioSendQueue.shift();
        }
        audioSendQueue.push({ buf: pcm.buffer, revision });
        drainAudioSendQueue();
      }
    };
    source.connect(captureNode);
  }

  function stopMicCapture() {
    audioSendQueue = [];
    el.liveVuBar.style.width = "0%";
    if (captureNode) {
      captureNode.port.onmessage = null;
      try { captureNode.disconnect(); } catch {}
      captureNode = null;
    }
    if (captureStream) {
      for (const track of captureStream.getTracks()) track.stop();
      captureStream = null;
    }
    if (captureCtx) {
      captureCtx.close().catch(() => {});
      captureCtx = null;
    }
  }

  async function stopBroadcast() {
    stopMicCapture();
    stopBoothAudio();
    try {
      const res = await apiJson("/api/live/stop", { method: "POST" });
      applyStatus(res.live);
    } catch (err) {
      showToast(err.message, true);
      await refreshStatus();
    }
  }

  async function refreshStatus() {
    try {
      const res = await apiJson("/api/live/status");
      if (res.live) applyStatus(res.live);
    } catch (err) {
      console.warn("[ShalomCast Live] status failed:", err.message);
    }
  }

  function syncSettingsModal() {
    const s = getSettings() || {};
    const statusVoices = getStatus()?.voices?.supertonic || [];
    el.settingsLiveVoice.replaceChildren();
    const isEn = document.documentElement.lang === "en";
    for (const v of statusVoices) {
      const opt = document.createElement("option");
      opt.value = v.id;
      opt.textContent = isEn ? (v.labelEn || v.label) : v.label;
      el.settingsLiveVoice.appendChild(opt);
    }
    el.settingsLiveVoice.value = s.liveVoice || "F1";
    el.sttEngine.value = s.liveSttEngine || "moonshine";
    el.corrections.value = s.liveCorrections || "";
    updateSttSettings();
    el.settingsLiveChurchName.value = s.liveChurchName || "ShalomCast Live";
    el.settingsLivePublicUrl.value = s.livePublicUrl || "";
    el.settingsLiveTranslatorMode.value = s.liveTranslatorMode === "local-gemma" ? "local-gemma" : "cloud";
    el.settingsLiveLocalTier.value = s.liveLocalModelTier === "12b" ? "12b" : "4b";
    el.settingsLiveEndpoint.value = s.liveTranslatorEndpoint || "https://api.openai.com/v1/chat/completions";
    el.settingsLiveModel.value = s.liveTranslatorModel || "gpt-6-luna";
    el.settingsLiveGlossary.value = s.liveGlossary || "";
    el.settingsTestTranslateResult.textContent = "";
    el.settingsTunnelToken.value = "";
    el.settingsOpenaiApiKey.value = "";
    el.settingsTunnelTokenState.textContent = s.secrets?.has?.cloudflareTunnelToken ? tr("liveSecretSaved") : tr("liveSecretEmpty");
    el.settingsOpenaiKeyState.textContent = s.secrets?.has?.openaiApiKey ? tr("liveSecretSaved") : tr("liveSecretEmpty");
    el.liveBoothOutputToggle.checked = Boolean(s.liveBoothOutputEnabled);
    el.liveBoothOutputSelect.hidden = !s.liveBoothOutputEnabled;
    updateLocalTranslatorUi();
    refreshStatus();
  }

  function collectSettingsUpdates() {
    const updates = {
      liveSttEngine: el.sttEngine.value,
      liveCorrections: el.corrections.value,
      liveChurchName: el.settingsLiveChurchName.value.trim() || "ShalomCast Live",
      livePublicUrl: el.settingsLivePublicUrl.value.trim(),
      liveTranslatorMode: el.settingsLiveTranslatorMode.value === "local-gemma" ? "local-gemma" : "cloud",
      liveLocalModelTier: el.settingsLiveLocalTier.value === "12b" ? "12b" : "4b",
      liveTranslatorEndpoint: el.settingsLiveEndpoint.value.trim(),
      liveTranslatorModel: el.settingsLiveModel.value.trim() || "gpt-6-luna",
      liveVoice: el.settingsLiveVoice.value || "F1",
      liveGlossary: el.settingsLiveGlossary.value,
    };
    if (el.settingsTunnelToken.value.trim()) {
      updates.cloudflareTunnelToken = el.settingsTunnelToken.value.trim();
    }
    if (el.settingsOpenaiApiKey.value.trim()) {
      updates.openaiApiKey = el.settingsOpenaiApiKey.value.trim();
    }
    return updates;
  }

  function bindEvents() {
    el.modeTabAnnouncements.addEventListener("click", () => setTab("announcements"));
    el.modeTabLive.addEventListener("click", () => setTab("live"));
    el.liveStatusPill.addEventListener("click", () => setTab("live"));
    el.liveRefreshDevicesButton.addEventListener("click", populateAudioDevices);

    navigator.mediaDevices?.addEventListener?.("devicechange", populateAudioDevices);

    async function saveDevice(updates) {
      try {
        await patchSettings(updates);
      } catch (err) {
        showToast(err.message, true);
        await populateAudioDevices();
      }
    }

    el.liveInputSelect.addEventListener("change", () => {
      const opt = el.liveInputSelect.selectedOptions[0];
      return saveDevice({
        liveInputDeviceId: el.liveInputSelect.value,
        liveInputDeviceLabel: el.liveInputSelect.value ? opt?.textContent || "" : "",
      });
    });

    el.liveBoothOutputToggle.addEventListener("change", () => {
      const on = el.liveBoothOutputToggle.checked;
      stopBoothAudio();
      el.liveBoothOutputSelect.hidden = !on;
      return saveDevice({ liveBoothOutputEnabled: on });
    });

    el.liveBoothOutputSelect.addEventListener("change", async () => {
      const devId = el.liveBoothOutputSelect.value;
      stopBoothAudio();
      try {
        await routeBoothOutput(devId);
        await saveDevice({ liveBoothOutputDeviceId: devId });
      } catch (err) {
        el.liveBoothOutputSelect.value = getSettings()?.liveBoothOutputDeviceId || "";
        showToast(err.message, true);
      }
    });

    el.liveGoLiveButton.addEventListener("click", async () => {
      if (starting || liveStatus?.mode === "live" || liveStatus?.mode === "paused") return;
      starting = true;
      el.liveGoLiveButton.disabled = el.liveInputSelect.disabled = el.liveDemoButton.disabled = true;
      let requested = false;
      try {
        await startMicCapture();
        if (activeTab !== "live") return stopMicCapture();
        requested = true;
        const res = await apiJson("/api/live/start", { method: "POST" });
        if (!captureStream || activeTab !== "live") {
          await stopBroadcast();
          return;
        }
        applyStatus(res.live);
      } catch (err) {
        stopMicCapture();
        if (requested && !liveStatus?.demoRunning) await stopBroadcast();
        showToast(err.message, true);
      } finally {
        starting = false;
        applyStatus(liveStatus || { mode: "idle" });
      }
    });

    el.livePauseButton.addEventListener("click", async () => {
      try {
        const endpoint = liveStatus?.mode === "paused" ? "/api/live/resume" : "/api/live/pause";
        const res = await apiJson(endpoint, { method: "POST" });
        applyStatus(res.live);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    el.liveStopButton.addEventListener("click", stopBroadcast);

    el.liveDemoButton.addEventListener("click", async () => {
      el.liveDemoButton.disabled = true;
      try {
        connectEvents();
        const res = await apiJson("/api/live/demo", { method: "POST" });
        showToast(res.demoRunning ? tr("liveToastDemoDone") : tr("liveToastDemoStopped"));
        refreshStatus();
      } catch (err) {
        showToast(err.message, true);
      } finally {
        el.liveDemoButton.disabled = starting || (liveStatus?.mode !== "idle" && !liveStatus?.demoRunning);
      }
    });

    el.livePreflightButton.addEventListener("click", async () => {
      el.livePreflightButton.disabled = true;
      try {
        const res = await apiJson("/api/live/preflight", { method: "POST" });
        el.livePreflightPanel.hidden = false;
        el.livePreflightPanel.replaceChildren();
        const chipsWrap = document.createElement("div");
        chipsWrap.className = "preflight-chips";
        const checkLabels = {
          stt: tr("liveCheckStt"),
          translator: tr("liveCheckTranslator"),
          tts: tr("liveCheckTts"),
          listener: tr("liveCheckListener"),
          public: tr("liveCheckPublic"),
        };
        for (const chk of res.checks || []) {
          const span = document.createElement("span");
          span.className = `preflight-chip ${chk.ok ? "ok" : "fail"}`;
          const label = checkLabels[chk.key] || chk.key;
          span.textContent = `${chk.ok ? "✓" : "✕"} ${label}: ${chk.detail}`;
          chipsWrap.appendChild(span);
        }
        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "preflight-close";
        closeBtn.setAttribute("aria-label", tr("close"));
        closeBtn.title = tr("close");
        closeBtn.textContent = "×";
        closeBtn.addEventListener("click", () => {
          el.livePreflightPanel.hidden = true;
        });
        el.livePreflightPanel.append(chipsWrap, closeBtn);
        showToast(res.ok ? tr("liveToastPreflightOk") : tr("liveToastPreflightFail"), !res.ok);
      } catch (err) {
        showToast(err.message, true);
      } finally {
        el.livePreflightButton.disabled = false;
      }
    });

    el.sttEngine.addEventListener("change", updateSttSettings);
    el.installStt.addEventListener("click", () => installSpeech(el.sttEngine.value));
    el.liveDownloadSttButton.addEventListener("click", () => installSpeech(liveStatus?.sttEngine));
    async function installSpeech(engine) {
      try {
        connectEvents();
        el.installStt.disabled = true;
        await apiJson(engine === "whisper-turbo" ? "/api/live/download-whisper" : "/api/live/download-stt", { method: "POST" });
        showToast(tr("liveToastSttStarted"));
      } catch (err) {
        showToast(err.message, true);
      } finally {
        await refreshStatus();
      }
    }

    el.liveOpenSettingsButton.addEventListener("click", () => {
      if (typeof onOpenSettings === "function") onOpenSettings();
    });

    el.liveClearButton.addEventListener("click", () => {
      apiJson("/api/live/clear", { method: "POST" }).catch(() => {});
    });

    async function copyToClipboard(text) {
      const value = String(text || "").trim();
      if (!value) return false;
      try {
        if (bridge?.copyText) {
          await bridge.copyText(value);
          return true;
        }
      } catch {}
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(value);
          return true;
        }
      } catch {}
      try {
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }

    el.liveCopyUrlButton.addEventListener("click", async () => {
      const pub = liveStatus?.publicUrl || "";
      const url = /^https:\/\//i.test(pub)
        ? pub
        : (liveStatus?.localUrl || "http://127.0.0.1:49161");
      const ok = await copyToClipboard(url);
      showToast(ok ? tr("liveToastCopied") : "Copy failed", !ok);
    });

    if (el.liveOpenLocalButton) {
      el.liveOpenLocalButton.addEventListener("click", async () => {
        const url = liveStatus?.localUrl || "http://127.0.0.1:49161";
        if (bridge?.openExternal) {
          await bridge.openExternal(url).catch(() => {});
        } else {
          window.open(url, "_blank", "noopener");
        }
      });
    }

    el.liveCopySubtitlesButton.addEventListener("click", async () => {
      const fallbackBase = (liveStatus?.localUrl || "http://127.0.0.1:49161").replace(/\/+$/, "");
      const url = liveStatus?.subtitlesUrl || `${fallbackBase}/subtitles?bg=transparent&size=42`;
      if (!url) return;
      const ok = await copyToClipboard(url);
      showToast(ok ? tr("liveToastCopied") : "Copy failed", !ok);
    });

    el.liveSaveQrButton.addEventListener("click", async () => {
      try {
        const res = await apiJson(`/api/live/qr?format=png&url=${encodeURIComponent(liveStatus?.publicUrl || "")}`);
        const base64 = String(res.dataUrl || "").replace(/^data:image\/png;base64,/, "");
        if (bridge?.saveBinaryFile) {
          const saved = await bridge.saveBinaryFile({
            title: "Save Bulletin QR Code",
            defaultPath: "shalomcast-live-qr.png",
            base64,
          });
          if (!saved.canceled) showToast(tr("liveToastQrSaved"));
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });

    el.liveTunnelToggleButton.addEventListener("click", async () => {
      try {
        const running = liveStatus?.tunnel?.state === "running" || liveStatus?.tunnel?.state === "starting";
        if (running) {
          await apiJson("/api/live/tunnel/stop", { method: "POST" });
        } else {
          if (!liveStatus?.hasTunnelToken || !liveStatus?.tunnel?.installed) {
            if (typeof onOpenSettings === "function") onOpenSettings("sharing");
            showToast(tr("liveToastCfNeedSetup"));
            requestAnimationFrame(() => {
              document.getElementById("settingsPublicSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
            return;
          }
          await apiJson("/api/live/tunnel/start", { method: "POST", body: JSON.stringify({ mode: "named" }) });
        }
        setTimeout(refreshStatus, 800);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    el.settingsDownloadCloudflaredButton.addEventListener("click", async () => {
      try {
        connectEvents();
        await apiJson("/api/live/download-cloudflared", { method: "POST" });
        showToast(tr("liveToastCfStarted"));
        setTimeout(refreshStatus, 1500);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    el.settingsLiveTranslatorMode.addEventListener("change", () => updateLocalTranslatorUi());
    el.settingsLiveLocalTier.addEventListener("change", () => updateLocalTranslatorUi());

    el.settingsDownloadTranslatorButton.addEventListener("click", async () => {
      const tier = el.settingsLiveLocalTier.value === "12b" ? "12b" : "4b";
      try {
        connectEvents();
        await apiJson("/api/live/download-translator", {
          method: "POST",
          body: JSON.stringify({ tier }),
        });
        showToast(tr("liveToastTranslatorStarted"));
        refreshStatus();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    el.settingsTestTranslateButton.addEventListener("click", async () => {
      testing = true;
      el.settingsTestTranslateButton.disabled = true;
      el.settingsTestTranslateResult.textContent = tr("translating");
      try {
        const settings = collectSettingsUpdates();
        delete settings.cloudflareTunnelToken;
        const res = await apiJson("/api/live/test-translate", {
          method: "POST",
          body: JSON.stringify({ text: el.translationSample.value, settings }),
        });
        el.settingsTestTranslateResult.textContent = `"${res.en}" (${res.elapsedMs}ms · ${res.model})`;
      } catch (err) {
        el.settingsTestTranslateResult.textContent = `Error: ${err.message}`;
      } finally {
        testing = false;
        updateSttSettings();
      }
    });

    el.settingsQuickTunnelButton.addEventListener("click", async () => {
      try {
        await apiJson("/api/live/tunnel/start", { method: "POST", body: JSON.stringify({ mode: "quick" }) });
        setTimeout(refreshStatus, 2500);
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  async function pauseIfActiveForAnnouncements() {
    if (liveStatus?.mode === "live") {
      const res = await apiJson("/api/live/pause", { method: "POST" });
      applyStatus(res.live);
      showToast(tr("liveToastAutoPaused"));
    }
  }

  return {
    bindEvents,
    refreshStatus,
    syncSettingsModal,
    collectSettingsUpdates,
    pauseIfActiveForAnnouncements,
    isLiveTabActive: () => activeTab === "live",
  };
}
