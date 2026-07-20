// ─────────────────────────────────────────────────────────────
// Starfarer SFX — fully synthetic (procedural Web Audio), no audio files.
//
// Each "voice" schedules oscillator/noise/filter/envelope nodes on a given
// AudioContext at a start time and outputs to a destination node. The live Sfx
// wrapper owns one shared AudioContext + master gain and plays a voice "now".
//
// Node-safe: no browser globals are touched at import time; ac() returns null
// outside a browser so gameplay imports don't crash test harnesses.
// iOS-safe: the context is created lazily inside a user gesture and resume()d on
// every trigger (iOS starts contexts suspended and drifts back on background).
//
// Voices are exported individually so they can be rendered on an OfflineAudioContext
// for verification (check the rendered buffer is non-silent).
// ─────────────────────────────────────────────────────────────

import { arand } from '../audio/rng.js';

let _ctx = null;
function ac() {
  if (_ctx) return _ctx;
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
  if (!AC) return null;
  _ctx = new AC();
  return _ctx;
}
function ready(ctx) {
  if (ctx && ctx.state === 'suspended' && ctx.resume) ctx.resume();
}

// cached 1s white-noise buffer per context
let _noiseBuf = null;
let _noiseCtx = null;
function noiseBuffer(ctx) {
  if (_noiseBuf && _noiseCtx === ctx) return _noiseBuf;
  const len = Math.floor(ctx.sampleRate * 1.0);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  // arand, not Math.random. The audio layer must not draw from the gameplay stream:
  // audio fires on the AUDIO clock, so the number of values consumed between two
  // gameplay ticks depends on wall time and every later gameplay draw shifts, which is
  // what made a seeded combat capture refuse to reproduce (traced 2026-07-19).
  // This module is dormant -- nothing imports it yet -- so the violation was latent,
  // and the audio-rng gate could not see it because that gate only walked src/audio/.
  for (let i = 0; i < len; i++) d[i] = arand() * 2 - 1;
  _noiseBuf = buf;
  _noiseCtx = ctx;
  return buf;
}

// ── voices ──────────────────────────────────────────────────

/** Energy bolt: a bright downward zap + a click transient. */
export function voiceBolt(ctx, dest, t0) {
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(1300, t0);
  o.frequency.exponentialRampToValueAtTime(180, t0 + 0.14);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(4200, t0);
  lp.frequency.exponentialRampToValueAtTime(700, t0 + 0.14);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
  o.connect(lp).connect(g).connect(dest);
  o.start(t0);
  o.stop(t0 + 0.18);

  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx);
  const nf = ctx.createBiquadFilter();
  nf.type = 'highpass';
  nf.frequency.value = 1200;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.3, t0);
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
  n.connect(nf).connect(ng).connect(dest);
  n.start(t0);
  n.stop(t0 + 0.05);
}

/** Sustained beam: detuned saw/square hum with vibrato + a crackle layer. */
export function voiceBeam(ctx, dest, t0, dur = 0.32) {
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.value = 190;
  const o2 = ctx.createOscillator();
  o2.type = 'square';
  o2.frequency.value = 379;
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 22;
  const lfoG = ctx.createGain();
  lfoG.gain.value = 14;
  lfo.connect(lfoG).connect(o.frequency);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 620;
  bp.Q.value = 1.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
  g.gain.setValueAtTime(0.3, t0 + Math.max(0.03, dur - 0.05));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(bp);
  o2.connect(bp);
  bp.connect(g).connect(dest);

  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx);
  n.loop = true;
  const nf = ctx.createBiquadFilter();
  nf.type = 'bandpass';
  nf.frequency.value = 2200;
  nf.Q.value = 0.8;
  const ng = ctx.createGain();
  ng.gain.value = 0.06;
  n.connect(nf).connect(ng).connect(g);

  o.start(t0);
  o2.start(t0);
  lfo.start(t0);
  n.start(t0);
  o.stop(t0 + dur);
  o2.stop(t0 + dur);
  lfo.stop(t0 + dur);
  n.stop(t0 + dur);
}

/** Reload: vent hiss → rising charge whine → seat click. */
export function voiceReload(ctx, dest, t0) {
  // vent hiss
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx);
  const nf = ctx.createBiquadFilter();
  nf.type = 'highpass';
  nf.frequency.value = 900;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t0);
  ng.gain.exponentialRampToValueAtTime(0.26, t0 + 0.04);
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
  n.connect(nf).connect(ng).connect(dest);
  n.start(t0);
  n.stop(t0 + 0.4);

  // rising charge whine
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(220, t0 + 0.3);
  o.frequency.exponentialRampToValueAtTime(900, t0 + 0.7);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0 + 0.3);
  g.gain.exponentialRampToValueAtTime(0.2, t0 + 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.75);
  o.connect(g).connect(dest);
  o.start(t0 + 0.3);
  o.stop(t0 + 0.8);

  // seat click
  const c = ctx.createOscillator();
  c.type = 'square';
  c.frequency.value = 140;
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(0.0001, t0 + 0.78);
  cg.gain.exponentialRampToValueAtTime(0.35, t0 + 0.8);
  cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.88);
  c.connect(cg).connect(dest);
  c.start(t0 + 0.78);
  c.stop(t0 + 0.9);
}

/** Melee whoosh: bandpass-swept noise. kind 0/1/2 = slash/thrust/overhead. */
export function voiceMelee(ctx, dest, t0, kind = 0) {
  const dur = [0.18, 0.14, 0.22][kind] || 0.18;
  const f0 = [1800, 2400, 1500][kind] || 1800;
  const f1 = [480, 820, 380][kind] || 480;
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.4;
  bp.frequency.setValueAtTime(f0, t0);
  bp.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.4, t0 + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  n.connect(bp).connect(g).connect(dest);
  n.start(t0);
  n.stop(t0 + dur + 0.02);
}

// ── live wrapper (used by gameplay) ─────────────────────────
let _master = null;
function master(ctx) {
  if (_master && _master.context === ctx) return _master;
  _master = ctx.createGain();
  _master.gain.value = 0.55;
  _master.connect(ctx.destination);
  return _master;
}
function play(voice, ...args) {
  const c = ac();
  if (!c) return;
  ready(c);
  voice(c, master(c), c.currentTime, ...args);
}

export const Sfx = {
  bolt: () => play(voiceBolt),
  beam: (dur) => play(voiceBeam, dur),
  reload: () => play(voiceReload),
  melee: (kind) => play(voiceMelee, kind),
  resume: () => {
    const c = ac();
    ready(c);
  },
};
