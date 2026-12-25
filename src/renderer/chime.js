// Web Audio sanctuary chime synthesizer + custom file playback routed through
// the app's shared AudioContext so it honors the selected PA output device.

const NOTE_PRESETS = {
  "bell-intro": [
    { freq: 523.25, delay: 0.0, duration: 1.9, gain: 0.42 }, // C5
    { freq: 659.25, delay: 0.28, duration: 2.0, gain: 0.38 }, // E5
    { freq: 783.99, delay: 0.56, duration: 2.4, gain: 0.45 }, // G5
  ],
  "westminster": [
    { freq: 659.25, delay: 0.0, duration: 1.1, gain: 0.38 }, // E5
    { freq: 523.25, delay: 0.42, duration: 1.1, gain: 0.38 }, // C5
    { freq: 587.33, delay: 0.84, duration: 1.1, gain: 0.38 }, // D5
    { freq: 392.0, delay: 1.26, duration: 2.3, gain: 0.46 }, // G4
  ],
  "bell-outro": [
    { freq: 783.99, delay: 0.0, duration: 1.4, gain: 0.38 }, // G5
    { freq: 659.25, delay: 0.28, duration: 1.5, gain: 0.36 }, // E5
    { freq: 523.25, delay: 0.58, duration: 2.5, gain: 0.44 }, // C5
  ],
};

function scheduleBellNote(ctx, destination, freq, startTime, duration, peakGain) {
  // Warm bell timbre: fundamental + gentle octave + subtle fifth shimmer
  const partials = [
    { ratio: 1.0, amp: 1.0, decay: 1.0 },
    { ratio: 2.0, amp: 0.32, decay: 0.68 },
    { ratio: 3.0, amp: 0.14, decay: 0.45 },
    { ratio: 4.02, amp: 0.05, decay: 0.28 },
  ];

  const nodes = [];
  for (const p of partials) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * p.ratio, startTime);

    const pDur = duration * p.decay;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain * p.amp), startTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + pDur);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + pDur + 0.05);
    nodes.push(osc);
  }
  return nodes;
}

export class ChimePlayer {
  constructor() {
    this.revision = 0;
    this.activeCleanup = null;
  }

  stop() {
    this.revision += 1;
    if (this.activeCleanup) {
      const cleanup = this.activeCleanup;
      this.activeCleanup = null;
      cleanup();
    }
  }

  async playPreset(ctx, destination, presetId, volume = 0.65) {
    this.stop();
    if (!presetId || presetId === "off") return;

    const notes = NOTE_PRESETS[presetId] || NOTE_PRESETS["bell-intro"];
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(Math.max(0.0001, Math.min(1, volume)), ctx.currentTime);
    masterGain.connect(destination);

    const baseTime = ctx.currentTime + 0.03;
    const allOscs = [];
    let totalEnd = 0;

    for (const note of notes) {
      const oscs = scheduleBellNote(ctx, masterGain, note.freq, baseTime + note.delay, note.duration, note.gain);
      allOscs.push(...oscs);
      totalEnd = Math.max(totalEnd, note.delay + note.duration);
    }

    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (this.activeCleanup === cancel) this.activeCleanup = null;
        try {
          masterGain.disconnect();
        } catch {
          // Ignore disconnect errors.
        }
        resolve();
      };
      const cancel = () => {
        try {
          const now = ctx.currentTime;
          masterGain.gain.cancelScheduledValues(now);
          masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
          for (const osc of allOscs) {
            try {
              osc.stop(now + 0.05);
            } catch {
              // Oscillator may already have stopped.
            }
          }
        } catch {
          // Ignore cleanup errors.
        }
        finish();
      };
      const timer = setTimeout(finish, Math.round((totalEnd + 0.08) * 1000));
      this.activeCleanup = cancel;
    });
  }

  async playCustom(ctx, destination, kind, volume = 0.65) {
    const revision = this.revision;
    const res = await fetch(`/api/chime-file?kind=${encodeURIComponent(kind)}&t=${Date.now()}`);
    if (!res.ok) throw new Error("Custom chime file could not be loaded.");
    const arrayBuffer = await res.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));

    if (revision !== this.revision) return;
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0001, Math.min(1, volume)), ctx.currentTime);
    source.connect(gain);
    gain.connect(destination);

    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (this.activeCleanup === cancel) this.activeCleanup = null;
        try {
          source.disconnect();
          gain.disconnect();
        } catch {
          // Ignore.
        }
        resolve();
      };
      const cancel = () => {
        try {
          source.stop();
        } catch {
          // Already stopped.
        }
        finish();
      };
      source.onended = finish;
      const timer = setTimeout(finish, Math.round((audioBuffer.duration + 0.4) * 1000));
      this.activeCleanup = cancel;
      source.start();
    });
  }

  async play(ctx, destination, presetId, kind, volume = 0.65) {
    if (!presetId || presetId === "off") return;
    if (presetId === "custom") {
      this.stop();
      const revision = this.revision;
      try {
        await this.playCustom(ctx, destination, kind, volume);
        return;
      } catch (err) {
        if (revision !== this.revision) return;
        console.warn("[ShalomCast] Custom chime failed, using preset:", err.message);
        await this.playPreset(ctx, destination, kind === "outro" ? "bell-outro" : "bell-intro", volume);
        return;
      }
    }
    await this.playPreset(ctx, destination, presetId, volume);
  }
}
