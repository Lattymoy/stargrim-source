// ═══════════════════════════════════════════════════════════════════════
// Combat / enemy audio: the anti-clash foundation + the first real voices.
//
// Every ENEMY sound routes through one compressed submix bus (so a swarm can't
// clip the master and the whole wave ducks under the player's own actions, which
// bypass the bus straight to the master). A voice manager caps + steals per type,
// jitters every instance, coalesces same-frame identical events to one voice, and
// pans + culls by screen-X.
//
// Each sound is built by a SYNTH BUILDER that connects its graph into a single
// `out` gain; the voice manager owns the routing (out -> [pan] -> bus/master),
// the level, the steal-fade, and the cleanup, so swapping a placeholder for a
// real synth is local to its builder.
//
// REAL so far: the GREATSWORD (a synthesized PLASMA blade, swing + contact hit), the
// HEAVYBOLT (slug + lob fire, bolt impact, lob blast), and the ENEMY VOICE (slam wind-up,
// death, the Lancer's blaster charge + fire) -- all baked from Mac's locked lab tunings.
// Placeholder blips left: the chain crunch (the `impact` type) + the player-side hit + coup.
// ═══════════════════════════════════════════════════════════════════════
import { ensureAudioBus } from './ambience.js';
import { arand } from './rng.js';

// ---- tunables (starting points; tuned by ear on-device) ----
const ENEMY_BUS_GAIN = 0.9; // the enemy submix level (the duck rides on top of this)
const DUCK_AMOUNT = 0.55; // bus dips to ~55% (about -5 dB) when a player action fires
const DUCK_ATTACK = 0.004; // s
const DUCK_RELEASE = 0.16; // s
const CAP = { plasma: 4, bolt: 4, blast: 3, impact: 4, attack: 3, death: 4, charge: 3, fire: 4 }; // max concurrent per type
const RATE_JITTER = 0.06; // +/- pitch, so stacked copies never phase-align
const START_JITTER = 0.005; // +/- s on start, same reason
const CULL_RAW = 1.35; // |screen-pan| past this is off-screen -> skip
const EDGE_ATTEN = 0.25; // how much an edge-of-screen sound drops vs centre
const STACK_GAIN_STEP = 0.18; // a same-frame cluster of n is (1 + step*(n-1)) louder, capped
const STACK_GAIN_MAX = 1.8;

// the GREATSWORD plasma blade -- synth params locked by Mac in the plasma lab
const PLASMA = {
  swing: { pitch: 260, sweep: 6, bright: 600, buzz: 0.6, dur: 0.46 },
  hit: { bright: 800, sizzle: 0.25, flare: 85, dur: 0.23 },
};
// the heavybolt: the slug bolt + the lob mortar, each with a fire and a landing
const HEAVYBOLT = {
  slugFire: { pitch: 100, snap: 2000, body: 40 },
  lobFire: { depth: 50, charge: 1.0 },
  impact: { bright: 1700, flare: 40 },
  blast: { boom: 35, crackle: 0.75 },
};
// the enemy's own voice: a slam wind-up, the machine's death, and the Lancer's blaster
const ENEMY = {
  attack: { pitch: 80, build: 1.0 },
  death: { tone: 100, burst: 800, boom: 35 },
  blaster: {
    charge: { pitch: 300, swell: 1.0 },
    fire: { pitch: 115, snap: 7000, grit: 0.0 },
  },
};

// the placeholder blip for the chain crunch + any unmapped fallback (the `impact` type)
const BLIP = {
  impact: { f: 300, wave: 'square', dur: 0.07, slide: 0.45 },
};
const PLAYER_BLIP = {
  hit: { f: 150, wave: 'sawtooth', dur: 0.18, slide: 0.6 },
  coup: { f: 80, wave: 'triangle', dur: 0.4, slide: 0.7 },
};
// the player MIX levels at the master (starting points Mac tunes on-device)
const PLAYER_LVL = {
  swing: 0.7, // greatsword swing
  swingHeavy: 0.85, // greatsword heavy finisher
  slug: 0.6, // heavybolt slug fire
  lob: 0.7, // heavybolt lob (mortar) fire
  hit: 0.6, // the player took a hit
  coup: 0.85, // the coup-de-grace
};

// ---- state ----
let _ready = false;
let _ctx = null;
let _master = null; // player sounds connect here directly (never ducked)
let _bus = null; // enemy submix gain (the duck node) -> compressor -> _master
let _noise = null; // a 1 s white-noise buffer, reused by every synth builder
const _active = {
  plasma: [],
  bolt: [],
  blast: [],
  impact: [],
  attack: [],
  death: [],
  charge: [],
  fire: [],
};
const _pending = Object.create(null);
let _flushQueued = false;

function ensure() {
  if (_ready) return true;
  const hub = ensureAudioBus();
  if (!hub) return false;
  _ctx = hub.ctx;
  _master = hub.master;
  _bus = _ctx.createGain();
  _bus.gain.value = ENEMY_BUS_GAIN;
  const comp = _ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 8;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.12;
  _bus.connect(comp);
  comp.connect(_master);
  _noise = _ctx.createBuffer(1, _ctx.sampleRate, _ctx.sampleRate);
  const d = _noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = arand() * 2 - 1;
  _ready = true;
  return true;
}

/** Screen-X (px) -> stereo pan, RAW (can exceed +/-1; the cull uses it, the panner clamps). */
export function panFromScreenX(sx, width) {
  return width > 0 ? (sx - width / 2) / (width / 2) : 0;
}

// a player action briefly pulls the whole enemy wave down so the action reads over it
function duck() {
  if (!_ready) return;
  const t = _ctx.currentTime;
  const g = _bus.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(ENEMY_BUS_GAIN * DUCK_AMOUNT, t + DUCK_ATTACK);
  g.linearRampToValueAtTime(ENEMY_BUS_GAIN, t + DUCK_ATTACK + DUCK_RELEASE);
}

// a fire past the type's cap stops the oldest ringing voice first
function takeSlot(type) {
  const pool = _active[type];
  while (pool.length >= CAP[type]) {
    const v = pool.shift();
    if (v) v.stop();
  }
}

// the jittered voice start time, so stacked copies never phase-align
function jitterStart() {
  return _ctx.currentTime + (arand() * 2 - 1) * START_JITTER;
}

// ═══ synth builders: connect a graph into `out`, return the sources to stop ═══

function buildBlip(spec, out, rMul) {
  const t = jitterStart();
  const f = spec.f * (1 + (arand() * 2 - 1) * RATE_JITTER) * rMul;
  const dur = spec.dur / rMul;
  const osc = _ctx.createOscillator();
  osc.type = spec.wave;
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, f * spec.slide), t + dur);
  const g = _ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.03);
  return [osc];
}

// the plasma SWING: detuned saw pair, pitch arc (rise + fall), AM buzz, bandpass
// sweep, amp swell + a filtered-noise air layer. `out` carries the level.
function buildPlasmaSwing(out, rMul) {
  const P = PLASMA.swing;
  const t = jitterStart();
  const dur = P.dur / rMul;
  const f0 = P.pitch * rMul;
  const fpk = f0 * Math.pow(2, P.sweep / 12);
  const o1 = _ctx.createOscillator();
  const o2 = _ctx.createOscillator();
  o1.type = 'sawtooth';
  o2.type = 'sawtooth';
  o2.detune.value = 9;
  for (const o of [o1, o2]) {
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(fpk, t + dur * 0.45);
    o.frequency.linearRampToValueAtTime(f0 * 0.8, t + dur);
  }
  const tone = _ctx.createGain();
  o1.connect(tone);
  o2.connect(tone);
  const buzz = _ctx.createGain();
  buzz.gain.value = 1 - P.buzz;
  const lfo = _ctx.createOscillator();
  lfo.type = 'square';
  lfo.frequency.value = 58;
  const lamt = _ctx.createGain();
  lamt.gain.value = P.buzz;
  lfo.connect(lamt);
  lamt.connect(buzz.gain);
  tone.connect(buzz);
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.4;
  bp.frequency.setValueAtTime(P.bright * 0.5, t);
  bp.frequency.linearRampToValueAtTime(P.bright, t + dur * 0.45);
  bp.frequency.linearRampToValueAtTime(P.bright * 0.6, t + dur);
  buzz.connect(bp);
  const env = _ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.85, t + dur * 0.4);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  bp.connect(env);
  env.connect(out);
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const nbp = _ctx.createBiquadFilter();
  nbp.type = 'bandpass';
  nbp.frequency.value = P.bright * 1.6;
  nbp.Q.value = 0.7;
  const ng = _ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.22, t + dur * 0.4);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  ns.connect(nbp);
  nbp.connect(ng);
  ng.connect(out);
  const end = t + dur + 0.05;
  o1.start(t);
  o2.start(t);
  lfo.start(t);
  ns.start(t);
  o1.stop(end);
  o2.stop(end);
  lfo.stop(end);
  ns.stop(end);
  return [o1, o2, lfo, ns];
}

// the plasma HIT: a noise-burst zap, a fast-gated highpass sizzle, and a sine
// flare pitching down (the discharge body). `out` carries the level.
function buildPlasmaHit(out, rMul) {
  const P = PLASMA.hit;
  const t = jitterStart();
  const dur = P.dur / rMul;
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = P.bright * rMul;
  bp.Q.value = 1.1;
  const zg = _ctx.createGain();
  zg.gain.setValueAtTime(0.9, t);
  zg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  ns.connect(bp);
  bp.connect(zg);
  zg.connect(out);
  const ns2 = _ctx.createBufferSource();
  ns2.buffer = _noise;
  const hpf = _ctx.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.frequency.value = 2600;
  const sg = _ctx.createGain();
  sg.gain.value = 0;
  const slfo = _ctx.createOscillator();
  slfo.type = 'square';
  slfo.frequency.value = 95;
  const samt = _ctx.createGain();
  samt.gain.setValueAtTime(0.5 * P.sizzle, t);
  samt.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.85);
  slfo.connect(samt);
  samt.connect(sg.gain);
  ns2.connect(hpf);
  hpf.connect(sg);
  sg.connect(out);
  const fo = _ctx.createOscillator();
  fo.type = 'sine';
  fo.frequency.setValueAtTime(P.flare * 4, t);
  fo.frequency.exponentialRampToValueAtTime(P.flare, t + dur * 0.7);
  const fg = _ctx.createGain();
  fg.gain.setValueAtTime(0.7, t);
  fg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  fo.connect(fg);
  fg.connect(out);
  const end = t + dur + 0.05;
  ns.start(t);
  ns2.start(t);
  slfo.start(t);
  fo.start(t);
  ns.stop(end);
  ns2.stop(end);
  slfo.stop(end);
  fo.stop(end);
  return [ns, ns2, slfo, fo];
}

// the heavybolt SLUG fire: a fast down-swept tone (the "pew"), a noise crack, and a
// low body thump. `out` carries the level (player path, straight to the master).
function buildSlugFire(out) {
  const P = HEAVYBOLT.slugFire;
  const t = jitterStart();
  const dur = 0.18;
  const o = _ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(P.pitch * 3, t);
  o.frequency.exponentialRampToValueAtTime(P.pitch * 0.6, t + 0.1);
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = P.pitch * 5;
  bp.Q.value = 1.2;
  const og = _ctx.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.6, t + 0.005);
  og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(bp);
  bp.connect(og);
  og.connect(out);
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const hp = _ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = P.snap;
  const ng = _ctx.createGain();
  ng.gain.setValueAtTime(0.5, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  ns.connect(hp);
  hp.connect(ng);
  ng.connect(out);
  const bo = _ctx.createOscillator();
  bo.type = 'sine';
  bo.frequency.setValueAtTime(P.body * 2, t);
  bo.frequency.exponentialRampToValueAtTime(P.body, t + 0.08);
  const bg = _ctx.createGain();
  bg.gain.setValueAtTime(0.5, t);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  bo.connect(bg);
  bg.connect(out);
  const end = t + dur + 0.05;
  o.start(t);
  ns.start(t);
  bo.start(t);
  o.stop(end);
  ns.stop(end);
  bo.stop(end);
  return [o, ns, bo];
}

// the heavybolt LOB fire: a low launch thump and a rising filtered-noise charge whoosh.
function buildLobFire(out) {
  const P = HEAVYBOLT.lobFire;
  const t = jitterStart();
  const dur = 0.3;
  const bo = _ctx.createOscillator();
  bo.type = 'sine';
  bo.frequency.setValueAtTime(P.depth * 1.6, t);
  bo.frequency.exponentialRampToValueAtTime(P.depth, t + 0.15);
  const bg = _ctx.createGain();
  bg.gain.setValueAtTime(0.7, t);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  bo.connect(bg);
  bg.connect(out);
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.8;
  bp.frequency.setValueAtTime(250, t);
  bp.frequency.linearRampToValueAtTime(1100, t + dur);
  const ng = _ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.4 * P.charge, t + dur * 0.5);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  ns.connect(bp);
  bp.connect(ng);
  ng.connect(out);
  const end = t + dur + 0.05;
  bo.start(t);
  ns.start(t);
  bo.stop(end);
  ns.stop(end);
  return [bo, ns];
}

// the heavybolt slug IMPACT: a noise zap and a sine flare pitching down. `out` carries level.
function buildBoltImpact(out, rMul) {
  const P = HEAVYBOLT.impact;
  const t = jitterStart();
  const dur = 0.2 / rMul;
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = P.bright * rMul;
  bp.Q.value = 1.1;
  const zg = _ctx.createGain();
  zg.gain.setValueAtTime(0.8, t);
  zg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.7);
  ns.connect(bp);
  bp.connect(zg);
  zg.connect(out);
  const fo = _ctx.createOscillator();
  fo.type = 'sine';
  fo.frequency.setValueAtTime(P.flare * 3.5, t);
  fo.frequency.exponentialRampToValueAtTime(P.flare, t + dur * 0.7);
  const fg = _ctx.createGain();
  fg.gain.setValueAtTime(0.6, t);
  fg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  fo.connect(fg);
  fg.connect(out);
  const end = t + dur + 0.05;
  ns.start(t);
  fo.start(t);
  ns.stop(end);
  fo.stop(end);
  return [ns, fo];
}

// the heavybolt lob BLAST: a low boom, a lowpassed noise body, and a fast-gated highpass
// crackle (the debris). `out` carries the level.
function buildBlast(out, rMul) {
  const P = HEAVYBOLT.blast;
  const t = jitterStart();
  const dur = 0.5 / rMul;
  const bo = _ctx.createOscillator();
  bo.type = 'sine';
  bo.frequency.setValueAtTime(P.boom * 2.5, t);
  bo.frequency.exponentialRampToValueAtTime(P.boom * 0.5, t + dur * 0.8);
  const bg = _ctx.createGain();
  bg.gain.setValueAtTime(0.8, t);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  bo.connect(bg);
  bg.connect(out);
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const lp = _ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 800;
  const ng = _ctx.createGain();
  ng.gain.setValueAtTime(0.6, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.6);
  ns.connect(lp);
  lp.connect(ng);
  ng.connect(out);
  const ns2 = _ctx.createBufferSource();
  ns2.buffer = _noise;
  const hp = _ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 3200;
  const cg = _ctx.createGain();
  cg.gain.value = 0;
  const lfo = _ctx.createOscillator();
  lfo.type = 'square';
  lfo.frequency.value = 70;
  const amt = _ctx.createGain();
  amt.gain.setValueAtTime(0.4 * P.crackle, t);
  amt.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lfo.connect(amt);
  amt.connect(cg.gain);
  ns2.connect(hp);
  hp.connect(cg);
  cg.connect(out);
  const end = t + dur + 0.05;
  bo.start(t);
  ns.start(t);
  ns2.start(t);
  lfo.start(t);
  bo.stop(end);
  ns.stop(end);
  ns2.stop(end);
  lfo.stop(end);
  return [bo, ns, ns2, lfo];
}

// the enemy ATTACK: the slam wind-up telegraph -- a rising saw whine through an opening
// lowpass + a swelling low noise rumble (the tension building into the slam).
function buildAttack(out, rMul) {
  const P = ENEMY.attack;
  const t = jitterStart();
  const dur = 0.45 / rMul;
  const o = _ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(P.pitch, t);
  o.frequency.exponentialRampToValueAtTime(P.pitch * 3, t + dur);
  const lpf = _ctx.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.setValueAtTime(300, t);
  lpf.frequency.exponentialRampToValueAtTime(1800, t + dur);
  const og = _ctx.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.32, t + dur * 0.7);
  og.gain.exponentialRampToValueAtTime(0.12, t + dur);
  o.connect(lpf);
  lpf.connect(og);
  og.connect(out);
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const lp2 = _ctx.createBiquadFilter();
  lp2.type = 'lowpass';
  lp2.frequency.value = 220;
  const ng = _ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.5 * P.build, t + dur * 0.8);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  ns.connect(lp2);
  lp2.connect(ng);
  ng.connect(out);
  const end = t + dur + 0.05;
  o.start(t);
  ns.start(t);
  o.stop(end);
  ns.stop(end);
  return [o, ns];
}

// the enemy DEATH: the machine destroyed -- a falling saw power-down, a noise crunch
// burst, and a low collapse boom. `out` carries the level.
function buildDeath(out, rMul) {
  const P = ENEMY.death;
  const t = jitterStart();
  const dur = 0.45 / rMul;
  const o = _ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(P.tone * 2, t);
  o.frequency.exponentialRampToValueAtTime(P.tone * 0.3, t + dur * 0.9);
  const lpf = _ctx.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.value = 2000;
  const og = _ctx.createGain();
  og.gain.setValueAtTime(0.3, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(lpf);
  lpf.connect(og);
  og.connect(out);
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = P.burst;
  bp.Q.value = 1.0;
  const bng = _ctx.createGain();
  bng.gain.setValueAtTime(0.6, t);
  bng.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  ns.connect(bp);
  bp.connect(bng);
  bng.connect(out);
  const bo = _ctx.createOscillator();
  bo.type = 'sine';
  bo.frequency.setValueAtTime(P.boom * 2, t);
  bo.frequency.exponentialRampToValueAtTime(P.boom * 0.5, t + dur * 0.7);
  const bg = _ctx.createGain();
  bg.gain.setValueAtTime(0.7, t);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.8);
  bo.connect(bg);
  bg.connect(out);
  const end = t + dur + 0.05;
  o.start(t);
  ns.start(t);
  bo.start(t);
  o.stop(end);
  ns.stop(end);
  bo.stop(end);
  return [o, ns, bo];
}

// the Lancer blaster CHARGE: the bore spooling up -- a rising saw whine through an
// opening lowpass + a rising bandpass-noise energy swell (the audible telegraph).
function buildBlasterCharge(out, rMul) {
  const P = ENEMY.blaster.charge;
  const t = jitterStart();
  const dur = 0.9 / rMul;
  const o = _ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(P.pitch, t);
  o.frequency.exponentialRampToValueAtTime(P.pitch * 4, t + dur);
  const lpf = _ctx.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.setValueAtTime(300, t);
  lpf.frequency.exponentialRampToValueAtTime(2500, t + dur);
  const og = _ctx.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.28, t + dur * 0.85);
  og.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
  o.connect(lpf);
  lpf.connect(og);
  og.connect(out);
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(500, t);
  bp.frequency.exponentialRampToValueAtTime(3000, t + dur);
  bp.Q.value = 1.2;
  const ng = _ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.3 * P.swell, t + dur * 0.85);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
  ns.connect(bp);
  bp.connect(ng);
  ng.connect(out);
  const end = t + dur + 0.1;
  o.start(t);
  ns.start(t);
  o.stop(end);
  ns.stop(end);
  return [o, ns];
}

// the Lancer blaster FIRE (per round): a harsh square down-sweep + an optional gritty AM
// buzz (grit 0 = clean) + a noise crack + a low thunk. `out` carries the level.
function buildBlasterFire(out, rMul) {
  const P = ENEMY.blaster.fire;
  const t = jitterStart();
  const dur = 0.16 / rMul;
  const o = _ctx.createOscillator();
  o.type = 'square';
  o.frequency.setValueAtTime(P.pitch * 3, t);
  o.frequency.exponentialRampToValueAtTime(P.pitch * 0.7, t + 0.09);
  const bp = _ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = P.pitch * 4;
  bp.Q.value = 1.0;
  const og = _ctx.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.5, t + 0.004);
  og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(bp);
  bp.connect(og);
  og.connect(out);
  const lfo = _ctx.createOscillator();
  lfo.type = 'square';
  lfo.frequency.value = 70 + P.grit * 120;
  const amt = _ctx.createGain();
  amt.gain.value = P.grit * 0.5;
  lfo.connect(amt);
  amt.connect(og.gain);
  const ns = _ctx.createBufferSource();
  ns.buffer = _noise;
  const hp = _ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = P.snap;
  const ng = _ctx.createGain();
  ng.gain.setValueAtTime(0.45, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
  ns.connect(hp);
  hp.connect(ng);
  ng.connect(out);
  const bo = _ctx.createOscillator();
  bo.type = 'sine';
  bo.frequency.setValueAtTime(P.pitch * 1.5, t);
  bo.frequency.exponentialRampToValueAtTime(P.pitch * 0.6, t + 0.06);
  const bg = _ctx.createGain();
  bg.gain.setValueAtTime(0.4, t);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  bo.connect(bg);
  bg.connect(out);
  const end = t + dur + 0.05;
  o.start(t);
  lfo.start(t);
  ns.start(t);
  bo.start(t);
  o.stop(end);
  lfo.stop(end);
  ns.stop(end);
  bo.stop(end);
  return [o, lfo, ns, bo];
}

// the enemy-bus synth dispatch: type -> builder (anything unmapped falls to a blip)
const ENEMY_SYNTH = {
  plasma: buildPlasmaHit,
  bolt: buildBoltImpact,
  blast: buildBlast,
  attack: buildAttack,
  death: buildDeath,
  charge: buildBlasterCharge,
  fire: buildBlasterFire,
};

// ═══ the enemy voice (panned, through the bus, capped + steal-faded) ═══

function emit(type, panRaw, level) {
  if (Math.abs(panRaw) > CULL_RAW) return; // off-screen -> silent
  const atten = 1 - EDGE_ATTEN * Math.min(1, Math.abs(panRaw)); // edges sit back a touch
  takeSlot(type);
  const out = _ctx.createGain();
  out.gain.value = level * atten;
  const pan = _ctx.createStereoPanner();
  pan.pan.value = Math.max(-1, Math.min(1, panRaw));
  out.connect(pan);
  pan.connect(_bus);
  const synth = ENEMY_SYNTH[type];
  const sources = synth ? synth(out, 1) : buildBlip(BLIP[type], out, 1);
  const pool = _active[type];
  const voice = {
    stop() {
      try {
        // fade the voice gain over ~12 ms before stopping, so a steal doesn't click
        const tt = _ctx.currentTime;
        const p = out.gain;
        const cur = p.value;
        p.cancelScheduledValues(tt);
        p.setValueAtTime(cur, tt);
        p.linearRampToValueAtTime(0.0001, tt + 0.012);
        for (const s of sources) {
          try {
            s.stop(tt + 0.02);
          } catch {
            // already ended
          }
        }
      } catch {
        // already ended
      }
    },
  };
  pool.push(voice);
  // in production the sources end + this frees the slot; the test caps via stealing
  if (sources[0])
    sources[0].onended = () => {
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
  if (!(type in _active)) type = 'impact'; // unknown kind -> the generic impact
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
/** A strike landed on an enemy. type 'plasma' = the greatsword; default = a generic impact. */
export function enemyHit(panRaw, power = 1, type = 'impact') {
  accumulate(type, panRaw, power);
}
/** An enemy committed an attack (a slam / bite wind-up). */
export function enemyAttack(panRaw) {
  accumulate('attack', panRaw, 1);
}
/** An enemy died (routed once through killEnemy). */
export function enemyDeath(panRaw) {
  accumulate('death', panRaw, 1);
}
/** The Lancer's blaster bore began its charge wind-up (the telegraph). */
export function enemyCharge(panRaw) {
  accumulate('charge', panRaw, 1);
}
/** The Lancer fired a blaster round. */
export function enemyFire(panRaw) {
  accumulate('fire', panRaw, 1);
}

// ---- player API (straight to the master, never ducked; each fires the duck) ----
function playerVoice(buildFn, level) {
  if (!ensure()) return;
  const out = _ctx.createGain();
  out.gain.value = level;
  out.connect(_master);
  buildFn(out);
  duck();
}
/** The player swung / fired. kind 'melee' = the greatsword plasma; 'gun' = the heavybolt. */
export function weaponSwing(kind, heavy = false) {
  if (kind === 'gun') {
    // heavy = the lob (mortar) launch; otherwise the slug bolt shot
    playerVoice(
      (out) => (heavy ? buildLobFire(out) : buildSlugFire(out)),
      heavy ? PLAYER_LVL.lob : PLAYER_LVL.slug,
    );
  } else {
    playerVoice(
      (out) => buildPlasmaSwing(out, heavy ? 0.82 : 1),
      heavy ? PLAYER_LVL.swingHeavy : PLAYER_LVL.swing,
    );
  }
}
/** The player took a hit. */
export function playerHit() {
  playerVoice((out) => buildBlip(PLAYER_BLIP.hit, out, 1), PLAYER_LVL.hit);
}
/** The player landed the coup-de-grace. */
export function playerCoup() {
  playerVoice((out) => buildBlip(PLAYER_BLIP.coup, out, 1), PLAYER_LVL.coup);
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
