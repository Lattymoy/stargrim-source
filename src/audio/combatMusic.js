// ═══════════════════════════════════════════════════════════════════════
// Combat music: a generative driving synth loop (tuning locked by Mac in the
// combat-music lab). The counterpoint to ambience's calm surface "breathing"
// music -- where that fades sparse phrases over gaps, this is a relentless
// bar loop that takes over while a fight is sealed and yields back when it
// clears (the runtime stops the calm layer at the seal, restarts it on clear).
//
// All synthesized -- no files. One layer gain hangs off the SHARED master from
// ambience.js (one context, one limiter, one mobile EQ). A 16-step bar runs at
// `bpm`; each bar the bass riff + the stab line regenerate, so it evolves while
// it loops. Five voices: a sub KICK pulse, a driving 8th BASS ostinato, a
// sustained root+fifth power-chord DRONE, off-beat noise HATs, and a wandering
// minor-pentatonic STAB line (probabilistic, scaled by `drive`).
//
// Scheduling is the standard Web Audio lookahead: a setTimeout poll schedules
// every step due in the next 100 ms onto the audio clock, so tempo stays tight.
// ═══════════════════════════════════════════════════════════════════════
import { ensureAudioBus } from './ambience.js';

// Locked tuning (the lab-tuned loop). Starting points -- Mac re-tunes on device.
const CM = {
  bpm: 128,
  key: 55,
  drive: 0.5,
  bright: 1200,
  pulse: 0.6,
  bass: 0.5,
  drone: 0.3,
  hat: 0.3,
  stab: 0.4,
};
const CM_GAIN = 0.5; // the combat-music layer trim (matches the lab master)
const SCALE = [0, 3, 5, 7, 10]; // minor pentatonic
const FADE_IN = 0.4; // s -- the loop fades up at the seal
const FADE_OUT = 0.6; // s -- and fades down on clear (never a hard cut)
const LOOKAHEAD = 0.1; // s scheduled ahead
const POLL = 25; // ms scheduler poll

let _ctx = null;
let _cm = null; // the layer gain -> shared master
let _noise = null;
let _running = false;
let _timer = null;
let _nextStep = 0; // audio-clock time of the next step
let _step = 0; // 0..15 within the bar
let _drone = []; // sustained drone oscillators (stopped on fade-out)
let _bass = new Array(8).fill(0); // this bar's bass riff (one note per 8th)
let _wander = 2; // index into SCALE for the stab line

function ensure() {
  if (_ctx) return true;
  const bus = ensureAudioBus();
  if (!bus) return false;
  _ctx = bus.ctx;
  _cm = _ctx.createGain();
  _cm.gain.value = 0.0001;
  _cm.connect(bus.master);
  const n = _ctx.createBuffer(1, Math.floor(_ctx.sampleRate * 0.2), _ctx.sampleRate);
  const d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  _noise = n;
  return true;
}

const root = () => CM.key;
const stepDur = () => 60 / CM.bpm / 4; // a 16th note

// KICK -- a sine thump dropping fast, with a short noise click for attack
function kick(t, lvl) {
  if (lvl <= 0) return;
  const o = _ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.08);
  const g = _ctx.createGain();
  g.gain.setValueAtTime(lvl, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
  o.connect(g);
  g.connect(_cm);
  o.start(t);
  o.stop(t + 0.17);
  const n = _ctx.createBufferSource();
  n.buffer = _noise;
  const ng = _ctx.createGain();
  ng.gain.setValueAtTime(lvl * 0.5, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
  n.connect(ng);
  ng.connect(_cm);
  n.start(t);
  n.stop(t + 0.03);
}

// BASS -- a saw + square through a lowpass, a short driving note
function bass(t, semi, lvl) {
  if (lvl <= 0) return;
  const f = root() * Math.pow(2, semi / 12);
  const o = _ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.value = f;
  const o2 = _ctx.createOscillator();
  o2.type = 'square';
  o2.frequency.value = f;
  const lp = _ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = CM.bright;
  lp.Q.value = 1.2;
  const g = _ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(lvl, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
  o.connect(lp);
  o2.connect(lp);
  lp.connect(g);
  g.connect(_cm);
  o.start(t);
  o2.start(t);
  o.stop(t + 0.2);
  o2.stop(t + 0.2);
}

// HAT -- a very short highpassed-noise tick
function hat(t, lvl) {
  if (lvl <= 0) return;
  const n = _ctx.createBufferSource();
  n.buffer = _noise;
  const hp = _ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 6500;
  const g = _ctx.createGain();
  g.gain.setValueAtTime(lvl, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  n.connect(hp);
  hp.connect(g);
  g.connect(_cm);
  n.start(t);
  n.stop(t + 0.04);
}

// STAB -- two detuned saws an octave up through a resonant lowpass: the menace line
function stab(t, semi, lvl) {
  if (lvl <= 0) return;
  const f = root() * Math.pow(2, (semi + 12) / 12);
  [-0.12, 0.12].forEach((dt) => {
    const o = _ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f * Math.pow(2, dt / 12);
    const lp = _ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = CM.bright * 1.6;
    lp.Q.value = 2.2;
    const g = _ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(lvl * 0.5, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(lp);
    lp.connect(g);
    g.connect(_cm);
    o.start(t);
    o.stop(t + 0.16);
  });
}

// the sustained root+fifth power-chord tension bed (started at the seal, stopped on fade-out)
function startDrone() {
  stopDrone();
  [0, 7].forEach((semi) => {
    const f = root() * Math.pow(2, semi / 12);
    const o = _ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const o2 = _ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = f * 1.006;
    const lp = _ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 620;
    lp.Q.value = 0.7;
    const g = _ctx.createGain();
    g.gain.value = CM.drone * 0.5;
    o.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(_cm);
    o.start();
    o2.start();
    _drone.push({ o, o2 });
  });
}
function stopDrone() {
  for (const n of _drone) {
    try {
      n.o.stop();
      n.o2.stop();
    } catch {
      /* already stopped */
    }
  }
  _drone = [];
}

// regenerate this bar's bass riff: a driving root with a couple of pentatonic moves
function regenerate() {
  _bass = new Array(8).fill(0);
  const moves = 2 + (CM.drive > 0.6 ? 1 : 0);
  for (let i = 0; i < moves; i++) {
    const pos = 1 + Math.floor(Math.random() * 7);
    _bass[pos] = SCALE[1 + Math.floor(Math.random() * (SCALE.length - 1))];
  }
}

function scheduleStep(s, t) {
  if (s % 4 === 0 || (CM.drive > 0.6 && s === 14)) kick(t, CM.pulse);
  if (s % 2 === 0) bass(t, _bass[s / 2], CM.bass);
  if (s === 2 || s === 6 || s === 10 || s === 14) hat(t, CM.hat);
  else if (CM.drive > 0.5 && s % 2 === 1) hat(t, CM.hat * 0.5);
  if (Math.random() < CM.drive * 0.28) {
    _wander = Math.max(0, Math.min(SCALE.length - 1, _wander + (Math.random() < 0.5 ? -1 : 1)));
    stab(t, SCALE[_wander], CM.stab);
  }
}

function scheduler() {
  while (_nextStep < _ctx.currentTime + LOOKAHEAD) {
    scheduleStep(_step, _nextStep);
    _nextStep += stepDur();
    _step = (_step + 1) % 16;
    if (_step === 0) regenerate();
  }
  _timer = setTimeout(scheduler, POLL);
}

// ---- public API ----
export function startCombatMusic() {
  if (!ensure() || _running) return;
  _running = true;
  _step = 0;
  _nextStep = _ctx.currentTime + LOOKAHEAD;
  const t = _ctx.currentTime;
  _cm.gain.cancelScheduledValues(t);
  _cm.gain.setValueAtTime(Math.max(0.0001, _cm.gain.value), t);
  _cm.gain.linearRampToValueAtTime(CM_GAIN, t + FADE_IN);
  regenerate();
  startDrone();
  scheduler();
}

export function stopCombatMusic() {
  if (!_running) return;
  _running = false;
  if (_timer) clearTimeout(_timer);
  _timer = null;
  const t = _ctx.currentTime;
  _cm.gain.cancelScheduledValues(t);
  _cm.gain.setValueAtTime(_cm.gain.value, t);
  _cm.gain.linearRampToValueAtTime(0.0001, t + FADE_OUT); // graceful fade, never a hard cut
  setTimeout(stopDrone, FADE_OUT * 1000 + 50);
}

/** test-only introspection */
export function __combatMusicState() {
  return { on: _running, voices: _drone.length };
}
