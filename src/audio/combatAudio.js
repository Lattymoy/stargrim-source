// ═══════════════════════════════════════════════════════════════════════
// Combat / enemy audio: the anti-clash foundation.
//
// The failure mode this prevents: N enemies hitting the SAME sound on the same
// frame stack into a comb-filtered flam (+6 dB per double, phase mush), and the
// sounds that matter get masked. So every enemy sound routes through one module
// that:
//   - sums all ENEMY sounds through a single compressed submix bus, so a swarm
//     can't clip the master AND the whole wave ducks as a unit under the
//     player's own actions (which bypass the bus straight to the master, so they
//     never duck and always cut through);
//   - caps + steals per sound TYPE (a fire past the cap stops the oldest voice);
//   - jitters every instance (pitch + start) so stacked copies never phase-align;
//   - coalesces same-frame identical events to ONE voice (8 deaths in a frame =
//     one death a touch louder, not eight);
//   - pans by screen-X and culls off-screen.
//
// PLACEHOLDER PASS: every sound here is a synth blip, distinct per type, so the
// routing / pan / caps / duck are audible + testable in-game RIGHT NOW. The real
// weapon / hit / death / attack / leap sounds drop in later, one at a time,
// behind this same API (procedural for the many-at-once, samples for the rare).
// ═══════════════════════════════════════════════════════════════════════
import { ensureAudioBus } from './ambience.js';

// ---- tunables (starting points; tuned by ear on-device) ----
const ENEMY_BUS_GAIN = 0.9; // the enemy submix level (the duck rides on top of this)
const DUCK_AMOUNT = 0.55; // bus dips to ~55% (about -5 dB) when a player action fires
const DUCK_ATTACK = 0.004; // s, how fast it ducks
const DUCK_RELEASE = 0.16; // s, how fast it recovers
const CAP = { hit: 4, attack: 3, death: 4, leap: 3 }; // max concurrent voices per type
const RATE_JITTER = 0.06; // +/- fraction on pitch, so stacked copies never align
const START_JITTER = 0.005; // +/- s on start, same reason
const CULL_RAW = 1.35; // |screen-pan| past this is off-screen -> skip the sound
const EDGE_ATTEN = 0.25; // how much an edge-of-screen sound drops vs centre
const STACK_GAIN_STEP = 0.18; // a same-frame cluster of n is (1 + step*(n-1)) louder, capped
const STACK_GAIN_MAX = 1.8;

// distinct placeholder timbre per ENEMY type (REPLACED by real sounds later)
const BLIP = {
  hit: { f: 300, wave: 'square', dur: 0.07, slide: 0.45 }, // a short downward thunk
  attack: { f: 175, wave: 'sawtooth', dur: 0.13, slide: 0.55 }, // a heavier wind
  death: { f: 120, wave: 'triangle', dur: 0.32, slide: 0.6 }, // a low descending groan
  leap: { f: 440, wave: 'sine', dur: 0.2, slide: 1.7 }, // a rising whoop (a launch)
};
// player sounds: straight to the master, never through the enemy bus
const PLAYER_BLIP = {
  swing: { f: 360, wave: 'square', dur: 0.08, slide: 0.5 },
  gun: { f: 220, wave: 'square', dur: 0.08, slide: 0.4 },
  hit: { f: 150, wave: 'sawtooth', dur: 0.18, slide: 0.6 },
  coup: { f: 80, wave: 'triangle', dur: 0.4, slide: 0.7 },
};

// ---- state ----
let _ready = false;
let _ctx = null;
let _master = null; // player sounds connect here directly (never ducked)
let _bus = null; // enemy submix gain (this is the duck node) -> compressor -> _master
const _active = { hit: [], attack: [], death: [], leap: [] }; // ringing voices per type
const _pending = Object.create(null); // type -> { n, panSum, level }, drained once per frame
let _flushQueued = false;

function ensure() {
  if (_ready) return true;
  const hub = ensureAudioBus();
  if (!hub) return false;
  _ctx = hub.ctx;
  _master = hub.master;
  _bus = _ctx.createGain();
  _bus.gain.value = ENEMY_BUS_GAIN;
  // the submix compressor: tames the SUM of many enemies so a wave can't clip the
  // master limiter. Gentle (4:1) so it glues without obviously pumping.
  const comp = _ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 8;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.12;
  _bus.connect(comp);
  comp.connect(_master);
  _ready = true;
  return true;
}

/**
 * Screen-X (px) -> stereo pan. RAW: can exceed +/-1 (an off-screen enemy), which
 * the cull uses; the panner itself clamps. Caller passes projX(e.x) + canvas width.
 */
export function panFromScreenX(sx, width) {
  return width > 0 ? (sx - width / 2) / (width / 2) : 0;
}

// the duck: a player action briefly pulls the whole enemy wave down so the action
// reads over it. Player sounds are on the master (not the bus), so they stay full.
function duck() {
  if (!_ready) return;
  const t = _ctx.currentTime;
  const g = _bus.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(ENEMY_BUS_GAIN * DUCK_AMOUNT, t + DUCK_ATTACK);
  g.linearRampToValueAtTime(ENEMY_BUS_GAIN, t + DUCK_ATTACK + DUCK_RELEASE);
}

// cap + steal: a fire past the type's cap stops the oldest ringing voice first
function takeSlot(type) {
  const pool = _active[type];
  while (pool.length >= CAP[type]) {
    const v = pool.shift();
    if (v) v.stop();
  }
}

// build one blip voice: osc -> gain (a quick AD envelope) -> [panner] -> dest
function blipVoice(spec, dest, panRaw, level, doPan) {
  if (!_ctx) return null;
  const t = _ctx.currentTime + (Math.random() * 2 - 1) * START_JITTER;
  const f = spec.f * (1 + (Math.random() * 2 - 1) * RATE_JITTER);
  const osc = _ctx.createOscillator();
  osc.type = spec.wave;
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, f * spec.slide), t + spec.dur);
  const g = _ctx.createGain();
  const peak = Math.max(0.0001, 0.5 * level);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + spec.dur);
  osc.connect(g);
  let tail = g;
  if (doPan) {
    const sp = _ctx.createStereoPanner();
    sp.pan.value = Math.max(-1, Math.min(1, panRaw));
    g.connect(sp);
    tail = sp;
  }
  tail.connect(dest);
  osc.start(t);
  osc.stop(t + spec.dur + 0.03);
  return { osc, gain: g };
}

// emit ONE enemy voice of a type (already coalesced + pan-averaged for the frame)
function emit(type, panRaw, level) {
  if (Math.abs(panRaw) > CULL_RAW) return; // off-screen -> silent
  const atten = 1 - EDGE_ATTEN * Math.min(1, Math.abs(panRaw)); // edges sit back a touch
  takeSlot(type);
  const v = blipVoice(BLIP[type], _bus, panRaw, level * atten, true);
  if (!v) return;
  const pool = _active[type];
  const voice = {
    stop() {
      try {
        // fade the gain over ~12 ms before stopping, so a stolen voice doesn't click
        const tt = _ctx.currentTime;
        const p = v.gain.gain;
        const cur = p.value;
        p.cancelScheduledValues(tt);
        p.setValueAtTime(cur, tt);
        p.linearRampToValueAtTime(0.0001, tt + 0.012);
        v.osc.stop(tt + 0.02);
      } catch {
        // already ended
      }
    },
  };
  pool.push(voice);
  // in production the osc ends + this frees the slot; the test caps via stealing
  v.osc.onended = () => {
    const i = pool.indexOf(voice);
    if (i >= 0) pool.splice(i, 1);
  };
}

// drain the frame's coalesced fires: one voice per type at the average pan, a
// touch louder for a bigger same-frame cluster (sub-linear, NOT n x louder)
function flush() {
  _flushQueued = false;
  for (const type in _pending) {
    const p = _pending[type];
    const pan = p.panSum / p.n;
    const stack = Math.min(STACK_GAIN_MAX, 1 + STACK_GAIN_STEP * (p.n - 1));
    emit(type, pan, p.level * stack);
    delete _pending[type];
  }
}

function accumulate(type, panRaw, level) {
  if (!ensure()) return;
  const p = _pending[type] || (_pending[type] = { n: 0, panSum: 0, level: 0 });
  p.n += 1;
  p.panSum += panRaw;
  p.level = Math.max(p.level, level);
  if (!_flushQueued) {
    _flushQueued = true;
    Promise.resolve().then(flush); // drain the frame's coalesced fires once, end of frame
  }
}

// ---- enemy API (coalesced + panned, through the enemy bus) ----
/** A strike landed on an enemy. panRaw from panFromScreenX(projX(e.x), BW). */
export function enemyHit(panRaw, power = 1) {
  accumulate('hit', panRaw, power);
}
/** An enemy committed an attack (a slam / bite wind-up). */
export function enemyAttack(panRaw) {
  accumulate('attack', panRaw, 1);
}
/** An enemy died (routed once through killEnemy). */
export function enemyDeath(panRaw) {
  accumulate('death', panRaw, 1);
}
/** An enemy booster-leapt in. */
export function enemyLeap(panRaw) {
  accumulate('leap', panRaw, 1);
}

// ---- player API (straight to the master, never ducked; each fires the duck) ----
/** The player swung / fired. kind: 'melee' | 'gun'. heavy = a finisher / mortar. */
export function weaponSwing(kind, heavy = false) {
  if (!ensure()) return;
  const base = kind === 'gun' ? PLAYER_BLIP.gun : PLAYER_BLIP.swing;
  const spec = heavy ? { ...base, dur: base.dur * 1.4 } : base;
  blipVoice(spec, _master, 0, heavy ? 0.7 : 0.55, false);
  duck();
}
/** The player took a hit. */
export function playerHit() {
  if (!ensure()) return;
  blipVoice(PLAYER_BLIP.hit, _master, 0, 0.6, false);
  duck();
}
/** The player landed the coup-de-grace (the screen-clearing finisher). */
export function playerCoup() {
  if (!ensure()) return;
  blipVoice(PLAYER_BLIP.coup, _master, 0, 0.85, false);
  duck();
}

/** Arena enter / exit. on -> warm the bus; off -> drop ringing voices + reset the duck. */
export function setCombatActive(on) {
  if (on) {
    ensure();
    return;
  }
  if (!_ready) return;
  for (const type in _active) {
    const pool = _active[type];
    for (const v of pool) v.stop();
    pool.length = 0;
  }
  const g = _bus.gain;
  g.cancelScheduledValues(_ctx.currentTime);
  g.value = ENEMY_BUS_GAIN;
}

/** Test-only introspection (the live caps + the duck schedule). Unused in production. */
export function __debug() {
  const active = {};
  for (const k in _active) active[k] = _active[k].length;
  return { ready: _ready, active, busGainCalls: _bus ? _bus.gain.calls : null };
}
