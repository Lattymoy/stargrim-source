// ═══════════════════════════════════════════════════════════════════════
// UI audio: the procedural interface sound family (tap / confirm / cancel /
// toggle / error / open / close).
//
// All synthesized -- no samples, no licensing -- in one deep, weighty voice
// (tuning locked by Mac in the UI sound labs). Every sound routes through a
// single foreground layer gain that hangs off the SHARED master from
// ambience.js (one context, one limiter, one mobile EQ). UI sounds are brief
// and foreground: unlike the enemy bus they are NOT ducked, and they do not
// duck the bed or music. No voice manager -- they are short + infrequent, so
// the bus limiter alone absorbs the rare overlap.
//
// Shape of each: a deep body thump (the family's weight) under a short tonal
// gesture -- a pitched tick (tap/toggle), a two-note rise/fall (confirm/cancel),
// a dissonant buzz (error), or a filtered pitch sweep (open/close).
// ═══════════════════════════════════════════════════════════════════════
import { ensureAudioBus } from './ambience.js';
import { arand } from './rng.js';

// Locked tuning (the lab-tuned family). Starting points -- Mac re-tunes on device.
const UI = {
  tap: { pitch: 255, click: 0.12, body: 0.46, decay: 0.085 },
  confirm: { pitch: 330, rise: 7, bright: 1600, len: 0.18, body: 0.42 },
  cancel: { pitch: 330, drop: 5, bright: 1400, len: 0.16, body: 0.42 },
  toggle: { pitch: 300, step: 5, body: 0.35, decay: 0.1 },
  error: { pitch: 160, clash: 1, len: 0.28, body: 0.4 },
  open: { pitch: 220, rise: 9, bright: 1800, len: 0.24, body: 0.32 },
  close: { pitch: 320, drop: 9, bright: 1500, len: 0.2, body: 0.32 },
};
const UI_GAIN = 0.6; // the UI layer trim (matches the lab master Mac tuned against)

let _ctx = null;
let _ui = null; // the UI layer gain -> shared master
let _noise = null; // 0.2 s white-noise buffer for the click transients

// Bring up the context (shared, iOS-safe via ensureAudioBus) + the UI layer the
// first time a sound is asked for. Returns false if audio is unavailable.
function ensure() {
  if (_ctx) return true;
  const bus = ensureAudioBus();
  if (!bus) return false;
  _ctx = bus.ctx;
  _ui = _ctx.createGain();
  _ui.gain.value = UI_GAIN;
  _ui.connect(bus.master);
  const n = _ctx.createBuffer(1, Math.floor(_ctx.sampleRate * 0.2), _ctx.sampleRate);
  const d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = arand() * 2 - 1;
  _noise = n;
  return true;
}

// short exponential A/D envelope onto a gain node
function env(g, t, peak, atk, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

// the deep sub thump that carries the family's weight (p.body sets the level)
function bodyThump(t, p, mult, dur) {
  const b = _ctx.createOscillator();
  b.type = 'sine';
  b.frequency.value = p.pitch * mult;
  const bg = _ctx.createGain();
  env(bg, t, p.body, 0.008, dur);
  b.connect(bg);
  bg.connect(_ui);
  b.start(t);
  b.stop(t + dur + 0.05);
}

// TAP -- a bandpassed-noise click + a triangle pip with a slight downward tick + body
function synthTap(t) {
  const p = UI.tap;
  const n = _ctx.createBufferSource();
  n.buffer = _noise;
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1800;
  bp.Q.value = 1.2;
  const ng = _ctx.createGain();
  env(ng, t, p.click, 0.001, 0.022);
  n.connect(bp);
  bp.connect(ng);
  ng.connect(_ui);
  n.start(t);
  n.stop(t + 0.05);
  const o = _ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(p.pitch, t);
  o.frequency.exponentialRampToValueAtTime(p.pitch * 0.85, t + p.decay);
  const og = _ctx.createGain();
  env(og, t, 0.5, 0.004, p.decay);
  o.connect(og);
  og.connect(_ui);
  o.start(t);
  o.stop(t + p.decay + 0.03);
  bodyThump(t, p, 0.25, p.decay * 1.3);
}

// CONFIRM (dir +1, rising) / CANCEL (dir -1, falling) -- two triangle pips a few
// semitones apart with a bright sine harmonic through a lowpass, over the body
function synthTwoNote(t, p, dir) {
  const steps = [0, dir > 0 ? p.rise : -p.drop];
  steps.forEach((semi, i) => {
    const dt = i * p.len * 0.42;
    const f = p.pitch * Math.pow(2, semi / 12);
    const o = _ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const o2 = _ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    const lp = _ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = p.bright;
    lp.Q.value = 0.6;
    const g = _ctx.createGain();
    env(g, t + dt, 0.4, 0.01, p.len * 0.6);
    const g2 = _ctx.createGain();
    g2.gain.value = 0.35;
    o.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(_ui);
    o.start(t + dt);
    o2.start(t + dt);
    o.stop(t + dt + p.len);
    o2.stop(t + dt + p.len);
  });
  bodyThump(t, p, 0.25, p.len * 1.1);
}

// TOGGLE -- a switch click: bandpassed-noise + a triangle pip that hard-steps up
// (snap into place) + body
function synthToggle(t) {
  const p = UI.toggle;
  const n = _ctx.createBufferSource();
  n.buffer = _noise;
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2200;
  bp.Q.value = 1.5;
  const ng = _ctx.createGain();
  env(ng, t, 0.1, 0.001, 0.018);
  n.connect(bp);
  bp.connect(ng);
  ng.connect(_ui);
  n.start(t);
  n.stop(t + 0.04);
  const o = _ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(p.pitch, t);
  o.frequency.setValueAtTime(p.pitch * Math.pow(2, p.step / 12), t + 0.026);
  const og = _ctx.createGain();
  env(og, t, 0.45, 0.004, p.decay);
  o.connect(og);
  og.connect(_ui);
  o.start(t);
  o.stop(t + p.decay + 0.02);
  bodyThump(t, p, 0.25, p.decay * 1.3);
}

// ERROR -- two low sawtooth tones a dissonant interval apart, each sliding down,
// through a lowpass, over a heavier body: a clear "denied"
function synthError(t) {
  const p = UI.error;
  [0, p.clash].forEach((semi) => {
    const o = _ctx.createOscillator();
    o.type = 'sawtooth';
    const f = p.pitch * Math.pow(2, semi / 12);
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.92, t + p.len);
    const lp = _ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1200;
    lp.Q.value = 0.7;
    const g = _ctx.createGain();
    env(g, t, 0.3, 0.008, p.len);
    o.connect(lp);
    lp.connect(g);
    g.connect(_ui);
    o.start(t);
    o.stop(t + p.len + 0.02);
  });
  bodyThump(t, p, 0.5, p.len * 1.1);
}

// OPEN (dir +1, rise + brighten) / CLOSE (dir -1, fall + darken) -- a triangle
// pitch sweep tracked by a lowpass sweep, swelling in then out, over the body
function synthSweep(t, p, dir) {
  const semi = dir > 0 ? p.rise : -p.drop;
  const o = _ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(p.pitch, t);
  o.frequency.exponentialRampToValueAtTime(p.pitch * Math.pow(2, semi / 12), t + p.len * 0.8);
  const lp = _ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.8;
  const a = dir > 0 ? p.bright * 0.4 : p.bright;
  const z = dir > 0 ? p.bright : p.bright * 0.4;
  lp.frequency.setValueAtTime(a, t);
  lp.frequency.exponentialRampToValueAtTime(z, t + p.len * 0.8);
  const g = _ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.4, t + p.len * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + p.len);
  o.connect(lp);
  lp.connect(g);
  g.connect(_ui);
  o.start(t);
  o.stop(t + p.len + 0.02);
  bodyThump(t, p, 0.5, p.len);
}

// ---- public API: one call per UI event (fire-and-forget) ----
export function playUiTap() {
  if (!ensure()) return;
  synthTap(_ctx.currentTime + 0.005);
}
export function playUiConfirm() {
  if (!ensure()) return;
  synthTwoNote(_ctx.currentTime + 0.005, UI.confirm, 1);
}
export function playUiCancel() {
  if (!ensure()) return;
  synthTwoNote(_ctx.currentTime + 0.005, UI.cancel, -1);
}
export function playUiToggle() {
  if (!ensure()) return;
  synthToggle(_ctx.currentTime + 0.005);
}
export function playUiError() {
  if (!ensure()) return;
  synthError(_ctx.currentTime + 0.005);
}
export function playUiOpen() {
  if (!ensure()) return;
  synthSweep(_ctx.currentTime + 0.005, UI.open, 1);
}
export function playUiClose() {
  if (!ensure()) return;
  synthSweep(_ctx.currentTime + 0.005, UI.close, -1);
}
