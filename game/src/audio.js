// audio.js — synthetic WebAudio sound for Senja Drift.
// Engine hum, tyre skid and boost whoosh are all oscillators and filtered
// noise made at runtime: no audio files, no network. Everything is guarded
// so the game still runs (silently) where audio is unavailable, and nothing
// starts until the player first interacts with the page.

export function makeAudio() {
  const audio = {
    ctx: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    skidGain: null,
    muted: false,
    ensure() {
      if (audio.ctx) return true;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        audio.ctx = new AC();
        audio.engineGain = audio.ctx.createGain();
        audio.engineGain.gain.value = 0;
        audio.engineGain.connect(audio.ctx.destination);
        audio.engineOsc = audio.ctx.createOscillator();
        audio.engineOsc.type = 'sawtooth';
        audio.engineOsc.frequency.value = 60;
        audio.engineOsc.connect(audio.engineGain);
        audio.engineOsc.start();
        audio.engineOsc2 = audio.ctx.createOscillator();
        audio.engineOsc2.type = 'square';
        audio.engineOsc2.frequency.value = 30;
        const g2 = audio.ctx.createGain();
        g2.gain.value = 0.4;
        audio.engineOsc2.connect(g2);
        g2.connect(audio.engineGain);
        audio.engineOsc2.start();
        // Skid: looped noise through a band-pass. The noise is made from a
        // fixed-seed generator, never Math.random, so nothing here can leak
        // into the simulation's determinism.
        const len = audio.ctx.sampleRate * 1;
        const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
        const data = buf.getChannelData(0);
        let s = 0x12345678;
        for (let i = 0; i < len; i++) {
          s = (s + 0x6d2b79f5) >>> 0;
          let t = s;
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          data[i] = (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
        }
        const src = audio.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const bp = audio.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 900;
        bp.Q.value = 1.2;
        audio.skidGain = audio.ctx.createGain();
        audio.skidGain.gain.value = 0;
        src.connect(bp);
        bp.connect(audio.skidGain);
        audio.skidGain.connect(audio.ctx.destination);
        src.start();
      } catch (e) {
        audio.ctx = null;
        return false;
      }
      return true;
    },
    resume() {
      if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
    },
    // Called every frame with the player's state; silent when muted.
    update(speed, drifting, boosting) {
      if (!audio.ctx || audio.muted) {
        if (audio.engineGain) audio.engineGain.gain.value = 0;
        if (audio.skidGain) audio.skidGain.gain.value = 0;
        return;
      }
      const t = audio.ctx.currentTime;
      const f = 55 + Math.abs(speed) * 0.32 + (boosting ? 40 : 0);
      audio.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
      audio.engineOsc2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      audio.engineGain.gain.setTargetAtTime(0.045 + Math.min(0.05, Math.abs(speed) * 0.00008), t, 0.08);
      audio.skidGain.gain.setTargetAtTime(drifting ? 0.05 : 0, t, 0.06);
    },
    beep(freq, dur, when = 0) {
      if (!audio.ctx || audio.muted) return;
      try {
        const t = audio.ctx.currentTime + when;
        const o = audio.ctx.createOscillator();
        const g = audio.ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.16, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g);
        g.connect(audio.ctx.destination);
        o.start(t);
        o.stop(t + dur + 0.02);
      } catch (e) { /* silent */ }
    },
    countdownBeep(final) {
      audio.beep(final ? 880 : 440, final ? 0.4 : 0.18);
    },
    finishJingle() {
      [523, 659, 784, 1046].forEach((f, i) => audio.beep(f, 0.28, i * 0.13));
    },
    toggleMute() {
      audio.muted = !audio.muted;
      return audio.muted;
    },
  };
  return audio;
}
