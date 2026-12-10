/* ═════════════════════════════════════════════════════════════════
   Blank — sound
   ─────────────────────────────────────────────────────────────────
   Synthesized with the Web Audio API. No audio files. No library.
   Layered like a real machine (after Snailmate's engine): every
   strike is a click + a body + a thunk; the carriage return is a
   zip, ratchet ticks, and a delayed margin bell.

     open     — a breath. Returning to today from earlier pages.
     page     — a paper turn. Any view transition.
     close    — a thud. "Done for today." (also presses the date seal)
     key      — one typebar strike, pitch-drifted per letter
     space    — a heavier bar thump
     back     — a softer reverse click for corrections
     bell     — the margin bell, once per line near the right edge
     carriage — zip + ratchet + bell. Enter sends the capsule home.

   Voices change the layers, not the script:
     classic — the honest machine    soft — hush, mostly click
     wooden  — low body, loud thunk

   Off by default. Opt-in.
   ═════════════════════════════════════════════════════════════════ */

window.Sound = (function () {
  "use strict";
  const KEY = "blank_sound";
  let ctx = null, master = null, enabled = false, lastKeyAt = 0, voice = "classic";
  const VOICES = {
    classic: { clickF: 2600, clickG: 0.30, bodyF: 950,  bodyG: 0.26, thumpF: 145, thumpG: 0.15, spaceG: 0.28 },
    soft:    { clickF: 2100, clickG: 0.16, bodyF: 800,  bodyG: 0.14, thumpF: 150, thumpG: 0.07, spaceG: 0.15 },
    wooden:  { clickF: 1500, clickG: 0.24, bodyF: 520,  bodyG: 0.30, thumpF: 105, thumpG: 0.24, spaceG: 0.32 },
  };
  function setVoice(v) { if (VOICES[v]) { voice = v; try { localStorage.setItem("blank_sound_voice", v); } catch {} } return voice; }
  function readPreference() { try { return localStorage.getItem(KEY) === "on"; } catch { return false; } }
  function savePreference(value) { try { localStorage.setItem(KEY, value ? "on" : "off"); } catch {} }
  function isEnabled() { return enabled; }
  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  function noise(c, t0, dest, dur, type, freq, q, gainV, sweepTo) {
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t0);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gainV, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }
  function tone(c, t0, dest, freq, type, dur, gainV) {
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(gainV, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(dest);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function breath(c, t0, dest) {
    const DUR = .5, src = c.createBufferSource();
    const len = Math.floor(c.sampleRate * DUR), buf = c.createBuffer(1, len, c.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    src.buffer = buf;
    const filter = c.createBiquadFilter(); filter.type = "lowpass"; filter.Q.value = .7;
    filter.frequency.setValueAtTime(200, t0);
    filter.frequency.linearRampToValueAtTime(900, t0 + DUR * .4);
    filter.frequency.linearRampToValueAtTime(300, t0 + DUR);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(.05, t0 + DUR * .35);
    gain.gain.linearRampToValueAtTime(0, t0 + DUR);
    src.connect(filter).connect(gain).connect(dest); src.start(t0); src.stop(t0 + DUR + .05);
  }
  function page(c, t0, dest) {
    const DUR = .22, src = c.createBufferSource();
    const len = Math.floor(c.sampleRate * DUR), buf = c.createBuffer(1, len, c.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    src.buffer = buf;
    const filter = c.createBiquadFilter(); filter.type = "bandpass"; filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(1200, t0);
    filter.frequency.linearRampToValueAtTime(2800, t0 + DUR * .7);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(.04, t0 + .03);
    gain.gain.linearRampToValueAtTime(.018, t0 + DUR * .6);
    gain.gain.linearRampToValueAtTime(0, t0 + DUR);
    src.connect(filter).connect(gain).connect(dest); src.start(t0); src.stop(t0 + DUR + .05);
  }
  function thud(c, t0, dest) {
    const DUR = .3, osc = c.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110, t0);
    osc.frequency.exponentialRampToValueAtTime(60, t0 + DUR);
    const oscGain = c.createGain();
    oscGain.gain.setValueAtTime(0, t0);
    oscGain.gain.linearRampToValueAtTime(.09, t0 + .008);
    oscGain.gain.exponentialRampToValueAtTime(.001, t0 + DUR);
    osc.connect(oscGain).connect(dest); osc.start(t0); osc.stop(t0 + DUR);
    noise(c, t0, dest, .03, "bandpass", 1800, 2, .03);
  }
  function strike(c, t0, dest) {
    const v = VOICES[voice] || VOICES.classic;
    const drift = 0.94 + Math.random() * 0.12;
    noise(c, t0, dest, .035, "highpass", v.clickF * drift, 0.7, v.clickG);
    noise(c, t0, dest, .07, "bandpass", (v.bodyF + Math.random() * 220) * drift, 1.1, v.bodyG);
    const o = c.createOscillator(); o.type = "triangle";
    o.frequency.setValueAtTime((v.thumpF + Math.random() * 40) * drift, t0);
    o.frequency.exponentialRampToValueAtTime(v.thumpF * 0.6, t0 + .05);
    const og = c.createGain();
    og.gain.setValueAtTime(v.thumpG, t0);
    og.gain.exponentialRampToValueAtTime(.001, t0 + .055);
    o.connect(og); og.connect(dest); o.start(t0); o.stop(t0 + .07);
  }
  function bell(c, t0, dest) {
    tone(c, t0, dest, 1975, "sine", .5, .085);
    tone(c, t0, dest, 3955, "sine", .22, .028);
  }
  function carriage(c, t0, dest) {
    tone(c, t0, dest, 92, "triangle", .1, .16);
    noise(c, t0, dest, .22, "bandpass", 480, 1.4, .2, 2600);
    [0, 55, 110].forEach((ms) => noise(c, t0 + ms / 1000, dest, .03, "bandpass", 2200, 2, .1));
    bell(c, t0 + .04, dest);
  }
  function play(kind) {
    if (!enabled) return;
    const c = ensureContext(); if (!c) return;
    const now = performance.now();
    if ((kind === "key" || kind === "space" || kind === "back") && now - lastKeyAt < 18) return;
    lastKeyAt = now;
    const t0 = c.currentTime + .01;
    const v = VOICES[voice] || VOICES.classic;
    try {
      if (kind === "open") breath(c, t0, master);
      else if (kind === "page") page(c, t0, master);
      else if (kind === "close") thud(c, t0, master);
      else if (kind === "key") strike(c, t0, master);
      else if (kind === "space") { noise(c, t0, master, .08, "bandpass", 470, 1, v.spaceG); tone(c, t0, master, 102, "triangle", .08, .13); }
      else if (kind === "back") { noise(c, t0, master, .05, "bandpass", 1650, 1.3, .18); tone(c, t0, master, 205, "triangle", .04, .07); }
      else if (kind === "bell") bell(c, t0, master);
      else if (kind === "tick") noise(c, t0, master, .018, "bandpass", 2400, 2, .05);
      else if (kind === "carriage" || kind === "return") carriage(c, t0, master);
    } catch {}
  }
  function setEnabled(value) { enabled = !!value; savePreference(enabled); if (enabled) ensureContext(); return enabled; }
  function toggle() { return setEnabled(!enabled); }
  function boot() {
    enabled = readPreference();
    try { const v = localStorage.getItem("blank_sound_voice"); if (v && VOICES[v]) voice = v; } catch {}
    if (enabled) document.addEventListener("pointerdown", () => ensureContext(), { once: true, passive: true });
  }
  return { boot, isEnabled, setEnabled, toggle, play, setVoice, getVoice: () => voice };
})();
