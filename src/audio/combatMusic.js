// ═══════════════════════════════════════════════════════════════════════
// Combat music: a generative driving synth loop (feel locked by Mac in the
// combat-music-variety lab). The counterpoint to ambience's calm surface
// "breathing" music -- where that fades sparse phrases over gaps, this is a
// relentless bar loop that takes over while a fight is sealed and yields back
// when it clears (the runtime stops the calm layer at the seal, restarts it on
// clear).
//
// Each fight ROLLS its own identity: a root, a tense MODE (Aeolian / Phrygian /
// Dorian / harmonic-minor / Phrygian-dom), a driving root-motion PROGRESSION,
// and one kick / hat / bass pattern from a library -- so no two fights groove
// or sit in the same key. The drone + bass walk the progression (a chord per
// couple of bars, the drone gliding between roots); the stab line draws from
// the mode + leans on the current chord. An INTENSITY arc (0..1, driven by the
// surface combat from how much of the wave is cleared) scales the hats, the
// stab density, an extra off-beat kick, and the brightness, so the loop builds
// toward the kill.
//
// All synthesized -- no files. One layer gain hangs off the SHARED master from
// ambience.js (one context, one limiter, one mobile EQ). A 16-step bar runs at
// `bpm`. Scheduling is the standard Web Audio lookahead: a setTimeout poll
// schedules every step due in the next 100 ms onto the audio clock, so tempo
// stays tight.
// ═══════════════════════════════════════════════════════════════════════
import { ensureAudioBus } from './ambience.js';

// Locked feel (the lab-tuned loop). Starting points -- Mac re-tunes on device. `key` is the
// roll base; each fight picks a root around it. The variety design (modes / progressions /
// pattern library) lives below; these knobs are the mix + tempo + brightness.
const CM = {
  bpm: 128,
  key: 55, // roll base (~A1); a fight rolls a root within a few semitones of it
  bright: 1200,
  pulse: 0.6,
  bass: 0.5,
  drone: 0.3,
  hat: 0.3,
  stab: 0.4,
};
const CM_GAIN = 0.5; // the combat-music layer trim (matches the lab master)

// tense modes for combat (one octave of semitones)
const CM_MODES = {
  Aeolian: [0, 2, 3, 5, 7, 8, 10],
  Phrygian: [0, 1, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  HarmMinor: [0, 2, 3, 5, 7, 8, 11],
  PhrygDom: [0, 1, 4, 5, 7, 8, 10],
};
// driving root-motion progressions (degrees into the mode, one chord per section)
const CM_PROGS = [
  [0, 5, 6],
  [0, 1],
  [0, 3],
  [0, 6, 5, 0],
  [0, 0, 5, 6],
  [0, 5, 3, 6],
];
// the rhythm pattern library (16-step indices); a fight rolls one of each
const CM_KICKS = {
  FourFloor: [0, 4, 8, 12],
  Synco: [0, 3, 6, 10, 12],
  Gallop: [0, 2, 3, 8, 10, 11],
  Driving: [0, 4, 6, 8, 12, 14],
};
const CM_HATS = {
  Offbeat: [2, 6, 10, 14],
  Eighths: [0, 2, 4, 6, 8, 10, 12, 14],
  Sixteenths: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
};
const CM_BASS = {
  Eighths: [0, 2, 4, 6, 8, 10, 12, 14],
  Synco: [0, 3, 6, 8, 11, 14],
  Gallop: [0, 2, 3, 8, 10, 11],
};
const SECTION_BARS = 2; // bars per chord -- the drone + bass walk the progression this often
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
let _bar = 0; // bars elapsed (drives the section walk)
let _sectionIdx = 0; // index into the fight's progression (the current chord)
let _drone = []; // sustained drone oscillators (glided across sections, stopped on fade-out)
let _wander = 2; // index into the mode for the stab line
let _intensity = 0.6; // the fight arc (0..1): scales hats, stabs, an extra kick + brightness
let _fight = null; // { key, modeName, mode, prog, kick, hat, bass } -- rolled per fight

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

const root = () => (_fight ? _fight.key : CM.key);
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
  const f = root() * Math.pow(2, (semi + 24) / 12);
  [-0.12, 0.12].forEach((dt) => {
    const o = _ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f * Math.pow(2, dt / 12);
    const lp = _ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = CM.bright * (1 + _intensity);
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
  const rs = rootSemi();
  [0, 7].forEach((iv) => {
    const f = root() * Math.pow(2, (rs + iv) / 12);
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
    _drone.push({ o, o2, g, iv });
  });
}
// glide the drone (+ its level) to the current chord at a section change -- a smooth harmonic walk
function reglide() {
  if (!_drone.length) return;
  const rs = rootSemi();
  const t = _ctx.currentTime;
  for (const d of _drone) {
    const f = root() * Math.pow(2, (rs + d.iv) / 12);
    d.o.frequency.setTargetAtTime(f, t, 0.08);
    d.o2.frequency.setTargetAtTime(f * 1.006, t, 0.08);
    d.g.gain.setTargetAtTime(CM.drone * 0.5, t, 0.1);
  }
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

// roll a fresh fight: a root around the base, a tense mode, a driving progression, and one
// kick / hat / bass pattern from the library -- the fight's groove + harmonic identity
function rollFight() {
  const mn = Object.keys(CM_MODES);
  const modeName = mn[(Math.random() * mn.length) | 0];
  const kn = Object.keys(CM_KICKS);
  const hn = Object.keys(CM_HATS);
  const bn = Object.keys(CM_BASS);
  _fight = {
    key: CM.key * Math.pow(2, (((Math.random() * 8) | 0) - 2) / 12),
    modeName,
    mode: CM_MODES[modeName],
    prog: CM_PROGS[(Math.random() * CM_PROGS.length) | 0],
    kick: CM_KICKS[kn[(Math.random() * kn.length) | 0]],
    hat: CM_HATS[hn[(Math.random() * hn.length) | 0]],
    bass: CM_BASS[bn[(Math.random() * bn.length) | 0]],
  };
}
// the current chord's root as a mode semitone (the progression's current degree)
function rootSemi() {
  return _fight.mode[_fight.prog[_sectionIdx % _fight.prog.length]];
}
// the diatonic triad on a mode degree (root/third/fifth, octave-wrapped) -- the stab leans on this
function triad(d) {
  const m = _fight.mode;
  const n = m.length;
  return [0, 2, 4].map((k) => m[(d + k) % n] + 12 * Math.floor((d + k) / n));
}
// one stab pitch: a wandering mode index, snapped toward the current chord's tones
function stabNote() {
  const chord = triad(_fight.prog[_sectionIdx % _fight.prog.length]);
  const m = _fight.mode;
  const n = m.length;
  _wander = Math.max(0, Math.min(n * 2 - 1, _wander + Math.round((Math.random() - 0.5) * 4)));
  let sc = m[_wander % n] + 12 * Math.floor(_wander / n);
  if (Math.random() < 0.5) {
    let best = sc;
    let bd = 99;
    for (const oct of [0, 12])
      for (const ct of chord)
        if (Math.abs(ct + oct - sc) < bd) {
          bd = Math.abs(ct + oct - sc);
          best = ct + oct;
        }
    sc = best;
  }
  return sc;
}

function scheduleStep(s, t) {
  if (_fight.kick.includes(s)) kick(t, CM.pulse);
  else if (_intensity > 0.7 && (s === 6 || s === 14)) kick(t, CM.pulse * 0.75); // the assault adds drive
  if (_fight.bass.includes(s)) bass(t, rootSemi(), CM.bass); // the bass rides the current chord root
  if (_fight.hat.includes(s)) hat(t, CM.hat);
  else if (_intensity > 0.45 && s % 2 === 1) hat(t, CM.hat * 0.45 * _intensity); // 16th fills build with intensity
  if (Math.random() < _intensity * 0.32) stab(t, stabNote(), CM.stab); // stab density rides the arc
}

function scheduler() {
  while (_nextStep < _ctx.currentTime + LOOKAHEAD) {
    scheduleStep(_step, _nextStep);
    _nextStep += stepDur();
    _step = (_step + 1) % 16;
    if (_step === 0) {
      _bar++;
      if (_bar % SECTION_BARS === 0) {
        _sectionIdx = (_sectionIdx + 1) % _fight.prog.length;
        reglide(); // walk the drone + bass to the next chord
      }
    }
  }
  _timer = setTimeout(scheduler, POLL);
}

// ---- public API ----
export function startCombatMusic() {
  if (!ensure() || _running) return;
  _running = true;
  _step = 0;
  _bar = 0;
  _sectionIdx = 0;
  _wander = 2;
  _intensity = 0.5; // start at the arc floor; the surface combat ramps it up as the wave clears
  rollFight(); // a fresh fight: key + mode + progression + patterns
  _nextStep = _ctx.currentTime + LOOKAHEAD;
  const t = _ctx.currentTime;
  _cm.gain.cancelScheduledValues(t);
  _cm.gain.setValueAtTime(Math.max(0.0001, _cm.gain.value), t);
  _cm.gain.linearRampToValueAtTime(CM_GAIN, t + FADE_IN);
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

/** Drive the fight arc (0..1): the surface combat loop sets this each frame from how much of
 *  the wave is cleared, so the music builds toward the kill. Clamped; safe before/after a fight. */
export function setCombatIntensity(v) {
  _intensity = Math.max(0, Math.min(1, v));
}

/** test-only introspection */
export function __combatMusicState() {
  return {
    on: _running,
    voices: _drone.length,
    intensity: _intensity,
    fight: _fight
      ? { modeName: _fight.modeName, prog: _fight.prog, sectionIdx: _sectionIdx }
      : null,
  };
}
