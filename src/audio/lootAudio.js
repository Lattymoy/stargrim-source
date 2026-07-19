// ═══════════════════════════════════════════════════════════════════════
// Loot audio: the pickup sounds (a common GLINT + a rare warp CORE).
//
// Synthesized -- no files. One layer gain hangs off the SHARED master from
// ambience.js (one context, one limiter, one mobile EQ); like the UI family
// these are brief + foreground, not ducked and not ducking the bed/music.
// Tuning locked by Mac in the loot lab.
//
// GLINT (every kill) is a short warm pip with a sparkle, and it CLIMBS: pickups
// within COMBO_GAP of each other step up a major-pentatonic scale, so the
// wave-clear vacuum -- which banks a pile of glints in ~0.6 s -- reads as a
// satisfying rising run instead of a flat repeated blip. The combo resets after
// a pause. CORE (a rare roll) is a richer three-note bell flourish + a shimmer
// tail: a notable reward, distinct from the glint.
// ═══════════════════════════════════════════════════════════════════════
import { ensureAudioBus } from './ambience.js';
import { arand } from './rng.js';

// Locked tuning (the lab-tuned pickups). Starting points -- Mac re-tunes on device.
const LOOT = {
  glint: { pitch: 440, len: 0.24, sparkle: 0.22, bright: 1500 },
  core: { pitch: 348, len: 0.3, spread: 4, shimmer: 0.5 },
};
const LOOT_GAIN = 0.5; // the loot layer trim (matches the lab master)
const PENTA = [0, 2, 4, 7, 9]; // major pentatonic -- the glint combo climb
const COMBO_GAP = 0.3; // s -- a pickup within this window steps the combo up; a longer gap resets
const COMBO_CAP = 10; // max combo step (two pentatonic octaves up)

let _ctx = null;
let _loot = null; // the loot layer gain -> shared master
let _noise = null;
let _combo = 0; // current combo step
let _lastPick = -10; // audio-clock time of the last glint

function ensure() {
  if (_ctx) return true;
  const bus = ensureAudioBus();
  if (!bus) return false;
  _ctx = bus.ctx;
  _loot = _ctx.createGain();
  _loot.gain.value = LOOT_GAIN;
  _loot.connect(bus.master);
  const n = _ctx.createBuffer(1, Math.floor(_ctx.sampleRate * 0.2), _ctx.sampleRate);
  const d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = arand() * 2 - 1;
  _noise = n;
  return true;
}

function env(g, t, peak, atk, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

// GLINT -- a warm triangle pip at the combo's pentatonic step, a high sine + a noise sparkle
function glint(t, idx) {
  const p = LOOT.glint;
  const semi = PENTA[idx % 5] + 12 * Math.floor(idx / 5);
  const f = p.pitch * Math.pow(2, semi / 12);
  const o = _ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = f;
  const g = _ctx.createGain();
  env(g, t, 0.4, 0.003, p.len);
  o.connect(g);
  g.connect(_loot);
  o.start(t);
  o.stop(t + p.len + 0.02);
  const o2 = _ctx.createOscillator();
  o2.type = 'sine';
  o2.frequency.value = f * 2;
  const g2 = _ctx.createGain();
  env(g2, t, 0.2 * p.sparkle, 0.002, p.len * 0.6);
  o2.connect(g2);
  g2.connect(_loot);
  o2.start(t);
  o2.stop(t + p.len);
  if (p.sparkle > 0) {
    const n = _ctx.createBufferSource();
    n.buffer = _noise;
    const bp = _ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = p.bright;
    bp.Q.value = 2.5;
    const ng = _ctx.createGain();
    env(ng, t, 0.18 * p.sparkle, 0.001, 0.02);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(_loot);
    n.start(t);
    n.stop(t + 0.04);
  }
}

// CORE -- a three-note ascending sine-bell flourish (root + spread + 2*spread) with a shimmer tail
function core(t) {
  const p = LOOT.core;
  [0, p.spread, p.spread * 2].forEach((semi, i) => {
    const dt = i * p.len * 0.16;
    const f = p.pitch * Math.pow(2, semi / 12);
    const o = _ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const g = _ctx.createGain();
    env(g, t + dt, 0.4, 0.004, p.len);
    o.connect(g);
    g.connect(_loot);
    o.start(t + dt);
    o.stop(t + dt + p.len + 0.05);
    const o2 = _ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2.76; // an inharmonic bell partial
    const g2 = _ctx.createGain();
    env(g2, t + dt, 0.16 * p.shimmer, 0.004, p.len * 0.7);
    o2.connect(g2);
    g2.connect(_loot);
    o2.start(t + dt);
    o2.stop(t + dt + p.len);
  });
  if (p.shimmer > 0) {
    const o = _ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = p.pitch * Math.pow(2, (p.spread * 2 + 12) / 12);
    const g = _ctx.createGain();
    env(g, t + p.len * 0.3, 0.12 * p.shimmer, 0.02, p.len * 1.1);
    o.connect(g);
    g.connect(_loot);
    o.start(t + p.len * 0.3);
    o.stop(t + p.len * 1.5);
  }
}

// ---- public API ----
export function playLootGlint() {
  if (!ensure()) return;
  const now = _ctx.currentTime;
  if (now - _lastPick < COMBO_GAP) _combo = Math.min(_combo + 1, COMBO_CAP);
  else _combo = 0;
  _lastPick = now;
  glint(now + 0.005, _combo);
}

export function playLootCore() {
  if (!ensure()) return;
  core(_ctx.currentTime + 0.005);
}

/** test-only introspection */
export function __lootState() {
  return { combo: _combo };
}
