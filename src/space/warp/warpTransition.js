// ─────────────────────────────────────────────────────────────
// Warp Sequence — solo-tune prototype v2 (Stargrim)
//
// Deep immersive pass. The tier-warp (Option B) is one continuous experience:
// you are sitting in the cockpit, the drive spools, space tears, you punch
// through, you arrive. Built to FEEL right at the defaults — the sliders are a
// bonus, not a dependency.
//
// Immersion layers (all authored + tuned here, grounded in the house language):
//   • AUDIO   — procedural Web Audio in the synth.js idiom (no files): a rising
//               drive whine, countdown ticks, a sub-bass rip, a transit roar,
//               an arrival boom. iOS-safe (context created/resumed on the tap).
//   • CANOPY  — baked scanlines + vignette + edge curvature + faint flicker over
//               the whole frame, so it always reads as looking through glass.
//   • FTL     — the starfield stretches toward the warp vector as energy builds.
//   • TEAR    — fracture cracks spread, the rift opens, a shockwave rings out.
//   • TUNNEL  — radial warp streaks during transit; the cockpit UI itself
//               distorts through the punch (the original vision), then snaps back.
//   • ARRIVAL — the destination overshoots into frame and the HUD reboots.
//
// REAL assets: the mothership (renderVesselInto + the burn envelope), the
// cockpit frame (renderCockpitHud / renderVisorHud), the Title + Header faces.
// Star-system + galaxy backdrops are credible stand-ins (integration swaps in
// renderStar / renderGalaxy). The warp VFX + audio are the authored work.
// ─────────────────────────────────────────────────────────────

import { arand } from '../../audio/rng.js';
import { PALETTE, renderCockpitHud, renderVisorHud, cfgFor } from '../../ui/cockpitHud.js';
import { renderVesselInto, applyPaint } from '../../vessel/vessel.js';
import { glyphRows as titleRows, glyphWidth as titleW } from '../../ui/titleFont.js';
import { glyphRows as headerRows, glyphWidth as headerW } from '../../ui/headerFont.js';

const RW = 360;
const RH = 640;

// ── tuning (defaults are dialed for feel; COPY TUNING dumps them) ──
// Pinch lens around the warp ship (Mac-tuned in prototypes/warp-lens.html): a radial inward
// bend of the backdrop within a disc on the hull -- the wormhole forming as the drive charges.
const WARP_LENS = { radius: 62, strength: 0.45, softness: 0.44, rings: 15 };

const TUNE = {
  // CHARGE
  chargeDur: 1500,
  burnPeak: 0,
  energyGlow: 0,
  filaments: 0, // hull energy arcs (0/1)
  preShake: 2,

  // COUNTDOWN
  labelHold: 760,
  tick: 640,
  pulseDepth: 0.26,
  pulseRate: 11,
  labelTier: 'header',
  digitScale: 10,
  textGlow: 1.1,
  telemetry: 0, // system sub-labels (0/1); simplified off

  // LAUNCH + TEAR
  tear: 0, // master toggle for rift-tear / cracks / shockwave (0/1); simplified off
  rip: 0, // detailed FTL rip the ship punches through (0/1)
  tearOpen: 80,
  crackLead: 0, // ms cracks spread BEFORE the rift opens
  tearLen: 0.1,
  tearWidth: 6,
  tearJag: 0,
  tearGlow: 0,
  tearCore: 0,
  shockwave: 0, // ring burst on full-open (0..1.5)
  shipLaunch: 120,
  shipRecede: 0.5,
  shipStreak: 0, // motion trail length (0..2)

  // FTL STREAKS
  streakCount: 0,
  streakLen: 0, // length multiplier (0..2)
  streakGlow: 0,

  // TRANSIT / DISTORT
  distortDur: 510,
  distortAmp: 6,
  distortRows: 52,
  distortFreq: 7,
  radialWarp: 0.5, // barrel/zoom pulse strength (0..2)
  chromaSplit: 3,
  whiteFlash: 0.8,
  chromeRipple: 1, // cockpit UI distorts through the punch (0/1)
  tunnel: 1, // radial warp-tunnel streaks during transit (0/1)

  // ARRIVAL
  settleDur: 620,
  overshoot: 1.0, // destination zoom-overshoot on arrival (0..2)
  hudReboot: 1, // visor glitch-in on arrival (0/1)

  // CANOPY (always on)
  scanline: 0.5, // scanline darkness (0..1)
  vignette: 0.9, // edge darkening (0..1.5)
  flicker: 0.1, // canopy luminance flicker (0..1)

  // AUDIO
  aiAudio: 1, // use the AI-generated warp.mp3 for the jump (0/1)
  volume: 0.4, // warp SFX master (bumped from 0.25 for more presence)
};

const STATE = {
  loop: false,
  muted: false,
  phase: 'idle',
  prevPhase: 'idle',
  clock: 0,
  t: 0,
  digit: 3,
  lastDigit: 0,
  ringPulse: -1, // seconds since last countdown tick (for the ring), <0 = none
};

// ── canvases / buffers ──
let canvas, ctx;
let worldBuf, worldCtx;
let destBuf, destCtx;
let lensBuf, lensCtx; // backdrop snapshot the pinch lens reads from (can't scale a canvas onto itself)
let chromeBuf, chromeCtx; // cockpit UI rendered here so it can distort
let vbuf, vbctx, vid, vzbuf;
let shipCached = false;
let chromeLoc = ''; // cache key for the chrome buffer
let sysBakeBuf, galBakeBuf, glassBuf;
let stars = []; // FTL streak field (computed once)
const bgStarsSys = []; // real background-star positions (system backdrop)
const bgStarsGal = []; // real background-star positions (galaxy backdrop)

// ── runtime injection (set by startWarp) ──
let _fromBackdrop = null; // ship-less origin frame
let _toFrame = null; // destination frame
let _injStars = null; // origin star positions [{x,y,b}] for the warp lines
let _injBodies = null; // origin body positions [{x,y,r}] streaks mask off
let _mode = 'full'; // 'full' | 'condensed'
let _onComplete = null;
let _onArrive = null; // fired once when the warp reaches its final 'settle' phase (arrival)
let _fromLoc = null; // origin location label {icon,name,sub} for the chrome (early phase)
let _shipStart = null; // origin ship screen pose {x,y,heading} so the ship eases from it, not a snap
let _toLoc = null; // destination location label (arrival phase)
let _chromeScale = 1; // cockpit-chrome cfg scale (RH/VIRTUAL_H from the host) so the warp HUD matches the live overlay size
let _chromeW = RW; // the host buffer width the live HUD picks its profile from, so the warp chrome matches mobile/desktop
let _ready = false; // canvas/buffers built
let _running = false; // a warp is in progress
let warpW = RW; // dynamic render width (= RH * viewport aspect); height stays RH
let _builtW = 0; // width the buffers were last built at

// ════════════════════════ AUDIO (synth.js idiom) ════════════════════════
let _actx = null;
let _master = null;
let _charge = null; // sustained drive-whine handle
let _transit = null; // sustained roar handle
let _warpBuf = null; // decoded AI warp.mp3 (the jump)
let _arrivalBuf = null; // decoded AI warp-arrival.mp3 (completion)
let _chargeBuf = null; // decoded AI warp-charge.mp3 (the buildup)
let _chargeSrc = null; // playing buildup handle
let _warpLoading = false;

function audioCtx() {
  if (_actx) return _actx;
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
  if (!AC) return null;
  _actx = new AC();
  _master = _actx.createGain();
  _master.gain.value = TUNE.volume;
  _master.connect(_actx.destination);
  return _actx;
}
function audioResume() {
  const c = audioCtx();
  if (c && c.state === 'suspended' && c.resume) c.resume();
}
async function loadWarpAudio() {
  if ((_warpBuf && _chargeBuf && _arrivalBuf) || _warpLoading) return;
  _warpLoading = true;
  try {
    const c = audioCtx();
    if (!c) return;
    // resolve audio against the app base (Vite injects BASE_URL = the deploy
    // base, e.g. '/project-pace/'); a page-relative '../audio' path breaks when
    // the runtime is served from the site root instead of /prototypes/.
    const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
    const grab = async (f) =>
      c.decodeAudioData(await (await fetch(`${base}audio/signature/${f}`)).arrayBuffer());
    if (!_warpBuf) _warpBuf = await grab('warp.mp3');
    if (!_chargeBuf) _chargeBuf = await grab('warp-charge.mp3');
    if (!_arrivalBuf) _arrivalBuf = await grab('warp-arrival.mp3');
  } catch (e) {
    void e;
  } finally {
    _warpLoading = false;
  }
}
function playWarpCharge() {
  const c = audioCtx();
  if (!c || !_chargeBuf) return;
  stopWarpCharge(0.05);
  const src = c.createBufferSource();
  src.buffer = _chargeBuf;
  const g = c.createGain();
  g.gain.value = 1;
  src.connect(g);
  g.connect(_master);
  src.start();
  _chargeSrc = { src, g };
}
function stopWarpCharge(when) {
  if (!_chargeSrc || !_actx) return;
  const t = _actx.currentTime;
  try {
    _chargeSrc.g.gain.cancelScheduledValues(t);
    _chargeSrc.g.gain.setValueAtTime(_chargeSrc.g.gain.value, t);
    _chargeSrc.g.gain.linearRampToValueAtTime(0.0001, t + (when || 0.2));
    _chargeSrc.src.stop(t + (when || 0.2) + 0.05);
  } catch (e) {
    void e;
  }
  _chargeSrc = null;
}
function playWarpAi() {
  const c = audioCtx();
  if (!c || !_warpBuf) return;
  const src = c.createBufferSource();
  src.buffer = _warpBuf;
  const g = c.createGain();
  // warp.mp3 source was re-leveled -3.8dB for true-peak headroom (was clipping at +2.8 dBTP);
  // this gain restores the in-game jump to its tuned level. master tames the peak.
  g.gain.value = 1.55;
  src.connect(g);
  g.connect(_master);
  src.start();
}
function playWarpArrival() {
  const c = audioCtx();
  if (!c || !_arrivalBuf) return;
  const src = c.createBufferSource();
  src.buffer = _arrivalBuf;
  const g = c.createGain();
  // arrival source is ~13dB under the jump/charge at unity; lift it to ~4dB under the
  // jump (-18.6 LUFS eff) so the resolution lands present but settled. master tames the peak.
  g.gain.value = 2.7;
  src.connect(g);
  g.connect(_master);
  src.start();
}
function noiseSource(c, dur) {
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  // arand, not Math.random. This module builds its own AudioContext and schedules on
  // _actx.currentTime, so a draw here consumes a gameplay-stream value at a wall-time
  // dependent point and shifts every later gameplay draw -- the exact fault that made
  // a seeded combat capture refuse to reproduce (traced 2026-07-19). The audio-rng
  // gate did not catch this because it only walked src/audio/, and this is a live
  // module, not a dormant one.
  for (let i = 0; i < len; i++) d[i] = arand() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = buf;
  return s;
}
function stopVoice(v, when) {
  if (!v) return;
  const c = _actx;
  if (!c) return;
  const t = c.currentTime;
  try {
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0.0001, t + (when || 0.18));
    v.nodes.forEach((n) => {
      try {
        n.stop(t + (when || 0.18) + 0.02);
      } catch (e) {
        void e;
      }
    });
  } catch (e) {
    void e;
  }
}

// rising drive whine: detuned saws sweeping up + a noise swell through an
// opening lowpass — the engines spooling toward the jump.
function startCharge(durSec) {
  const c = audioCtx();
  if (!c || STATE.muted) return;
  audioResume();
  const t = c.currentTime;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + durSec * 0.9);
  g.connect(_master);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(300, t);
  lp.frequency.exponentialRampToValueAtTime(2600, t + durSec);
  lp.connect(g);
  const o1 = c.createOscillator();
  o1.type = 'sawtooth';
  o1.frequency.setValueAtTime(70, t);
  o1.frequency.exponentialRampToValueAtTime(720, t + durSec);
  const o2 = c.createOscillator();
  o2.type = 'sawtooth';
  o2.detune.value = 11;
  o2.frequency.setValueAtTime(70, t);
  o2.frequency.exponentialRampToValueAtTime(720, t + durSec);
  const n = noiseSource(c, durSec + 0.5);
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.09, t + durSec);
  o1.connect(lp);
  o2.connect(lp);
  n.connect(ng);
  ng.connect(lp);
  o1.start(t);
  o2.start(t);
  n.start(t);
  _charge = { gain: g, nodes: [o1, o2, n] };
}
function tickBeep(hz, strong) {
  const c = audioCtx();
  if (!c || STATE.muted) return;
  audioResume();
  const t = c.currentTime;
  const dur = strong ? 0.5 : 0.18;
  const peak = strong ? 0.26 : 0.15;

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(_master);

  // gently rolled off so the square edge has presence without harshness
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = hz * 4;
  lp.Q.value = 0.8;
  lp.connect(g);

  // warm body + a square edge, both lifted in pitch -- a small inflection on the
  // ticks, a big chirp on the strong "go"
  const lift = strong ? 1.5 : 1.05;
  const liftT = strong ? 0.09 : 0.03;
  const o1 = c.createOscillator();
  o1.type = 'triangle';
  o1.frequency.setValueAtTime(hz, t);
  o1.frequency.exponentialRampToValueAtTime(hz * lift, t + liftT);
  o1.connect(lp);
  const o2 = c.createOscillator();
  o2.type = 'square';
  o2.detune.value = 5;
  o2.frequency.setValueAtTime(hz, t);
  o2.frequency.exponentialRampToValueAtTime(hz * lift, t + liftT);
  const o2g = c.createGain();
  o2g.gain.value = 0.22;
  o2.connect(o2g).connect(lp);
  o1.start(t);
  o2.start(t);
  o1.stop(t + dur + 0.05);
  o2.stop(t + dur + 0.05);

  // a crisp highpassed click at the attack for tick definition
  const n = noiseSource(c, 0.05);
  const nf = c.createBiquadFilter();
  nf.type = 'highpass';
  nf.frequency.value = 2600;
  const ng = c.createGain();
  ng.gain.setValueAtTime(strong ? 0.16 : 0.1, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
  n.connect(nf).connect(ng).connect(_master);
  n.start(t);
  n.stop(t + 0.05);
}
// the rip: sub-bass drop + a downsweeping bandpassed noise burst.
function tearHit() {
  const c = audioCtx();
  if (!c || STATE.muted) return;
  audioResume();
  const t = c.currentTime;
  const sg = c.createGain();
  sg.gain.setValueAtTime(0.0001, t);
  sg.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
  sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  sg.connect(_master);
  const so = c.createOscillator();
  so.type = 'sine';
  so.frequency.setValueAtTime(140, t);
  so.frequency.exponentialRampToValueAtTime(34, t + 0.5);
  so.connect(sg);
  so.start(t);
  so.stop(t + 1.0);
  const n = noiseSource(c, 1.0);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.7;
  bp.frequency.setValueAtTime(2200, t);
  bp.frequency.exponentialRampToValueAtTime(180, t + 0.6);
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.3, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
  n.connect(bp);
  bp.connect(ng);
  ng.connect(_master);
  n.start(t);
}
// sustained transit roar: moving filtered noise + a low drone.
function startTransit(durSec) {
  const c = audioCtx();
  if (!c || STATE.muted) return;
  audioResume();
  const t = c.currentTime;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.08);
  g.gain.setValueAtTime(0.2, t + durSec * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);
  g.connect(_master);
  const n = noiseSource(c, durSec + 0.5);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 800;
  const lfo = c.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 6;
  const lfoG = c.createGain();
  lfoG.gain.value = 500;
  lfo.connect(lfoG);
  lfoG.connect(lp.frequency);
  const drone = c.createOscillator();
  drone.type = 'sawtooth';
  drone.frequency.value = 48;
  const dg = c.createGain();
  dg.gain.value = 0.5;
  drone.connect(dg);
  dg.connect(g);
  n.connect(lp);
  lp.connect(g);
  n.start(t);
  lfo.start(t);
  drone.start(t);
  _transit = { gain: g, nodes: [n, lfo, drone] };
}
// arrival: a low boom + a settling bright shimmer.
function arrivalHit() {
  const c = audioCtx();
  if (!c || STATE.muted) return;
  audioResume();
  const t = c.currentTime;
  const bg = c.createGain();
  bg.gain.setValueAtTime(0.0001, t);
  bg.gain.exponentialRampToValueAtTime(0.4, t + 0.03);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  bg.connect(_master);
  const bo = c.createOscillator();
  bo.type = 'sine';
  bo.frequency.setValueAtTime(90, t);
  bo.frequency.exponentialRampToValueAtTime(50, t + 0.8);
  bo.connect(bg);
  bo.start(t);
  bo.stop(t + 1.2);
  [523, 784, 1046].forEach((hz, i) => {
    const g = c.createGain();
    const st = t + 0.04 + i * 0.05;
    g.gain.setValueAtTime(0.0001, st);
    g.gain.exponentialRampToValueAtTime(0.06, st + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, st + 0.6);
    g.connect(_master);
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = hz;
    o.connect(g);
    o.start(st);
    o.stop(st + 0.7);
  });
}
function stopAllAudio() {
  stopWarpCharge(0.1); // the buildup is a stored source too (stopVoice misses it)
  stopVoice(_charge, 0.1);
  stopVoice(_transit, 0.1);
  _charge = null;
  _transit = null;
}

// ════════════════════════ display text (real faces) ════════════════════════
function faceFor(tier) {
  return tier === 'title'
    ? { rows: titleRows, w: titleW, cellH: 10 }
    : { rows: headerRows, w: headerW, cellH: 9 };
}
function measureDisplay(str, tier, scale) {
  const f = faceFor(tier);
  let w = 0;
  for (const ch of str) w += (f.w(ch) + 1) * scale;
  return { w: w - scale, h: f.cellH * scale };
}
function drawDisplay(c, str, cx, cy, { tier, scale, color, glow }) {
  const f = faceFor(tier);
  const m = measureDisplay(str, tier, scale);
  const x = Math.round(cx - m.w / 2);
  const y = Math.round(cy - m.h / 2);
  if (glow > 0) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.13 * glow;
    for (const [dx, dy] of [
      [-2, 0],
      [2, 0],
      [0, -2],
      [0, 2],
      [0, 0],
    ]) {
      paintGlyphs(c, str, f, x + dx, y + dy, scale, PALETTE.accent);
    }
    c.restore();
  }
  paintGlyphs(c, str, f, x, y, scale, color || PALETTE.labelActive);
  return m;
}
function paintGlyphs(c, str, f, x, y, scale, color) {
  c.fillStyle = color;
  let px = x;
  for (const ch of str) {
    const rows = f.rows(ch);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let col = 0; col < row.length; col++) {
        if (row[col] === '#') c.fillRect(px + col * scale, y + r * scale, scale, scale);
      }
    }
    px += (f.w(ch) + 1) * scale;
  }
}

// ════════════════════════ baked backdrops + canopy ════════════════════════
function bakeStarfield(c, W, H, seed, density, out) {
  if (out) out.length = 0;
  for (let i = 0; i < density; i++) {
    const x = pseudo(seed + i * 2.13) * W;
    const y = pseudo(seed + i * 7.71) * H;
    const b = 0.3 + pseudo(seed + i * 3.3) * 0.6;
    c.fillStyle = `rgba(255,238,210,${b.toFixed(3)})`;
    c.fillRect(x, y, 1, 1);
    if (out) out.push({ x, y, b });
  }
}
function bakeBackdrops(W, H) {
  sysBakeBuf = mkBuf(W, H);
  const s = sysBakeBuf.getContext('2d');
  s.fillStyle = '#05060c';
  s.fillRect(0, 0, W, H);
  bakeStarfield(s, W, H, 11, 130, bgStarsSys);
  s.strokeStyle = 'rgba(170,116,52,0.28)';
  s.lineWidth = 1;
  for (const rr of [70, 116, 168]) {
    s.beginPath();
    s.ellipse(W * 0.5, H * 0.42, rr, rr * 0.86, 0, 0, Math.PI * 2);
    s.stroke();
  }

  galBakeBuf = mkBuf(W, H);
  const g = galBakeBuf.getContext('2d');
  g.fillStyle = '#04040a';
  g.fillRect(0, 0, W, H);
  bakeStarfield(g, W, H, 91, 90, bgStarsGal);
  const cx = W * 0.5;
  const cy = H * 0.44;
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 1700; i++) {
    const t = pseudo(i * 1.7);
    const arm = i % 2;
    const rad = Math.pow(t, 0.62) * Math.min(W, H) * 0.46;
    const th = rad * 0.024 + arm * Math.PI + (pseudo(i * 5.1) - 0.5) * 0.5;
    const x = cx + Math.cos(th) * rad;
    const y = cy + Math.sin(th) * rad * 0.72;
    const fall = 1 - rad / (Math.min(W, H) * 0.46);
    const a = (0.05 + 0.32 * fall) * (0.4 + 0.6 * pseudo(i * 9.3));
    g.fillStyle = `rgba(255,224,182,${a.toFixed(3)})`;
    g.fillRect(x, y, 1, 1);
  }
  g.restore();
  const gg = g.createRadialGradient(cx, cy, 0, cx, cy, 90);
  gg.addColorStop(0, 'rgba(255,246,226,0.95)');
  gg.addColorStop(0.4, 'rgba(255,213,132,0.5)');
  gg.addColorStop(1, 'rgba(247,179,77,0)');
  g.fillStyle = gg;
  g.beginPath();
  g.arc(cx, cy, 90, 0, Math.PI * 2);
  g.fill();
}
// the cockpit canopy: scanlines + vignette + edge curvature + two faint glass
// reflection streaks. Baked once; the per-frame path blits it + a luminance
// flicker, so the whole view reads as "through glass" at near-zero cost.
function bakeGlass(W, H) {
  glassBuf = mkBuf(W, H);
  const c = glassBuf.getContext('2d');
  // scanlines
  c.fillStyle = `rgba(0,0,0,${(0.22 * TUNE.scanline).toFixed(3)})`;
  for (let y = 0; y < H; y += 2) c.fillRect(0, y, W, 1);
  // vignette + edge curvature
  const v = c.createRadialGradient(
    W / 2,
    H / 2,
    Math.min(W, H) * 0.3,
    W / 2,
    H / 2,
    Math.max(W, H) * 0.72,
  );
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, `rgba(0,0,0,${(0.62 * TUNE.vignette).toFixed(3)})`);
  c.fillStyle = v;
  c.fillRect(0, 0, W, H);
  // a faint amber inner rim (canopy frame glow)
  c.strokeStyle = 'rgba(255,196,99,0.05)';
  c.lineWidth = 6;
  c.strokeRect(3, 3, W - 6, H - 6);
  // two diagonal glass reflection streaks
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = 0.04;
  c.fillStyle = '#bcd2ff';
  c.translate(W * 0.3, 0);
  c.rotate(0.5);
  c.fillRect(-12, -H, 10, H * 3);
  c.fillRect(28, -H, 4, H * 3);
  c.restore();
}
function drawGlass(c, W, H) {
  c.drawImage(glassBuf, 0, 0);
  // luminance flicker (cheap, per-frame): a faint additive/!subtractive pulse
  const fl = TUNE.flicker * (0.5 + 0.5 * Math.sin(STATE.t * 60 + Math.sin(STATE.t * 13)));
  if (fl > 0.01) {
    c.save();
    c.globalAlpha = 0.03 * fl;
    c.fillStyle = '#fff1d8';
    c.fillRect(0, 0, W, H);
    c.restore();
  }
}

function drawStarSystem(c, W, H) {
  c.drawImage(sysBakeBuf, 0, 0);
  const sx = W * 0.5;
  const sy = H * 0.42;
  const pulse = 0.9 + 0.1 * Math.sin(STATE.t * 1.4);
  const g = c.createRadialGradient(sx, sy, 0, sx, sy, 60 * pulse);
  g.addColorStop(0, '#fff6e2');
  g.addColorStop(0.25, PALETTE.accentBright);
  g.addColorStop(0.6, PALETTE.accent);
  g.addColorStop(1, 'rgba(247,179,77,0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(sx, sy, 60 * pulse, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fff8ea';
  c.beginPath();
  c.arc(sx, sy, 15, 0, Math.PI * 2);
  c.fill();
  const pa = STATE.t * 0.25;
  const px = sx + Math.cos(pa) * 116;
  const py = sy + Math.sin(pa) * 116 * 0.86;
  c.fillStyle = '#caa15e';
  c.beginPath();
  c.arc(px, py, 8, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(20,12,4,0.45)';
  c.beginPath();
  c.arc(px + 2.5, py - 1, 8, 0, Math.PI * 2);
  c.fill();
}
function drawGalaxy(c) {
  c.drawImage(galBakeBuf, 0, 0);
}

// ════════════════════════ FTL star-streaks ════════════════════════
function buildStars(W, H) {
  stars = [];
  for (let i = 0; i < 320; i++) {
    stars.push({
      x: pseudo(i * 1.31 + 0.2) * W,
      y: pseudo(i * 2.77 + 0.6) * H,
      b: 0.4 + pseudo(i * 4.1) * 0.6,
    });
  }
}
// ── detailed FTL rip: a hot energy tear the ship punches through ──
function drawWarpRip(c, cx, cy, k) {
  if (k <= 0) return;
  const len = 70 + 80 * k; // vertical half-length of the tear
  const w = 3 + 11 * k; // core bulge width
  c.save();
  c.globalCompositeOperation = 'lighter';
  // outer glow halo (cool energy)
  const glow = c.createRadialGradient(cx, cy, 0, cx, cy, len * 0.95);
  glow.addColorStop(0, `rgba(190,215,255,${(0.34 * k).toFixed(3)})`);
  glow.addColorStop(0.5, `rgba(120,165,255,${(0.13 * k).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(90,130,255,0)');
  c.fillStyle = glow;
  c.beginPath();
  c.ellipse(cx, cy, w * 2.4, len * 0.95, 0, 0, Math.PI * 2);
  c.fill();
  // hot white core slit, tapered top and bottom
  const core = c.createLinearGradient(cx, cy - len, cx, cy + len);
  core.addColorStop(0, 'rgba(255,255,255,0)');
  core.addColorStop(0.5, `rgba(246,251,255,${(0.95 * k).toFixed(3)})`);
  core.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = core;
  c.beginPath();
  c.moveTo(cx, cy - len);
  c.quadraticCurveTo(cx + w, cy, cx, cy + len);
  c.quadraticCurveTo(cx - w, cy, cx, cy - len);
  c.fill();
  // crackling energy arcs branching off the seam (animated)
  c.lineCap = 'round';
  const arcs = 10;
  for (let i = 0; i < arcs; i++) {
    const tt = (i / (arcs - 1) - 0.5) * 2;
    let x = cx + (pseudo(i * 1.7) - 0.5) * w;
    let y = cy + tt * len * 0.82;
    const dir = i % 2 ? 1 : -1;
    c.strokeStyle = `rgba(205,228,255,${(0.55 * k * (0.6 + 0.4 * pseudo(i + STATE.t * 3))).toFixed(3)})`;
    c.lineWidth = 0.8 + k * 0.8;
    c.beginPath();
    c.moveTo(x, y);
    const segs = 3 + (i % 3);
    for (let j = 0; j < segs; j++) {
      x += dir * (5 + pseudo(i * 3.1 + j + STATE.t * 5) * (10 + 16 * k));
      y += (pseudo(i * 7.7 + j + STATE.t * 2) - 0.5) * 16;
      c.lineTo(x, y);
    }
    c.stroke();
  }
  // bright center flare, blowing open near the punch-through
  const fr = 16 + 46 * k * k;
  const fl = c.createRadialGradient(cx, cy, 0, cx, cy, fr);
  fl.addColorStop(0, `rgba(255,255,255,${(0.55 * k * k).toFixed(3)})`);
  fl.addColorStop(0.4, `rgba(200,225,255,${(0.3 * k * k).toFixed(3)})`);
  fl.addColorStop(1, 'rgba(170,205,255,0)');
  c.fillStyle = fl;
  c.beginPath();
  c.arc(cx, cy, fr, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

// ── real background stars streaked into warp lines (directional, body-masked) ──
function bodyMasked(x, y, bodies, pad) {
  for (let k = 0; k < bodies.length; k++) {
    const b = bodies[k];
    if ((x - b.x) ** 2 + (y - b.y) ** 2 < (b.r + pad) ** 2) return true;
  }
  return false;
}
function systemBodies(W, H) {
  const sx = W * 0.5;
  const sy = H * 0.42;
  const pa = STATE.t * 0.25;
  const px = sx + Math.cos(pa) * 116;
  const py = sy + Math.sin(pa) * 116 * 0.86;
  return [
    { x: sx, y: sy, r: 62 },
    { x: px, y: py, r: 12 },
  ];
}
function galaxyBodies(W, H) {
  return [{ x: W * 0.5, y: H * 0.44, r: 92 }];
}
// stars stretch toward a point AHEAD of the ship (not a burst around it); any
// star sitting on, or whose streak would cross, a body is skipped.
function drawStarStreaks(c, W, H, energy, bgStars, bodies) {
  if (energy <= 0.02 || !bgStars || !bgStars.length) return;
  const vpx = W * 0.5;
  const vpy = -H * 0.35; // well ahead / above the frame
  const maxLen = 170 * energy * energy;
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  for (let i = 0; i < bgStars.length; i++) {
    const st = bgStars[i];
    if (bodyMasked(st.x, st.y, bodies, 6)) continue;
    let dx = st.x - vpx;
    let dy = st.y - vpy;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    const reach = (0.3 + 0.7 * (st.y / H)) * maxLen * (0.6 + 0.4 * st.b);
    const ex = st.x + dx * reach;
    const ey = st.y + dy * reach;
    if (bodyMasked((st.x + ex) / 2, (st.y + ey) / 2, bodies, 4)) continue;
    if (bodyMasked(ex, ey, bodies, 4)) continue;
    const a = Math.min(0.7, st.b * (0.35 + 0.5 * energy)) * 0.55;
    c.strokeStyle = `rgba(255,${Math.round(236 - 30 * energy)},${Math.round(206 - 70 * energy)},${a.toFixed(3)})`;
    c.lineWidth = 0.5 + energy * 0.7;
    c.beginPath();
    c.moveTo(st.x, st.y);
    c.lineTo(ex, ey);
    c.stroke();
  }
  c.restore();
}

// ════════════════════════ tear (fracture → rift → shockwave) ════════════════════════
function drawCracks(c, cx, cy, angle, lead, len) {
  // branching fractures that race out along the warp axis before the rift opens
  c.save();
  c.translate(cx, cy);
  c.rotate(angle);
  c.globalCompositeOperation = 'lighter';
  const reach = len * 0.6 * lead;
  for (let side = -1; side <= 1; side += 2) {
    let y = 0;
    let x = 0;
    c.beginPath();
    c.moveTo(0, 0);
    const steps = 7;
    for (let i = 1; i <= steps; i++) {
      y = side * (i / steps) * reach;
      x = (pseudo(i * 3.7 + side * 2) - 0.5) * 10 * lead;
      c.lineTo(x, y);
      // a short branch
      if (i % 2 === 0) {
        c.moveTo(x, y);
        c.lineTo(x + (side > 0 ? 8 : -8) * lead, y + side * 6);
        c.moveTo(x, y);
      }
    }
    c.strokeStyle = `rgba(255,248,235,${(0.7 * lead).toFixed(3)})`;
    c.lineWidth = 1.4;
    c.stroke();
  }
  c.restore();
}
function drawTear(c, cx, cy, angle, openK, scale) {
  if (openK <= 0) return;
  const len = TUNE.tearLen * RH * openK * scale;
  const wid = TUNE.tearWidth * openK * scale;
  c.save();
  c.translate(cx, cy);
  c.rotate(angle);
  const gg = c.createRadialGradient(0, 0, 0, 0, 0, len * 0.7);
  gg.addColorStop(0, `rgba(255,213,132,${(0.5 * TUNE.tearGlow).toFixed(3)})`);
  gg.addColorStop(1, 'rgba(255,196,99,0)');
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = gg;
  c.beginPath();
  c.ellipse(0, 0, wid * 2.6, len * 0.62, 0, 0, Math.PI * 2);
  c.fill();
  c.globalCompositeOperation = 'source-over';
  c.beginPath();
  const segs = 16;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const yy = (u - 0.5) * len;
    const belly = Math.cos((u - 0.5) * Math.PI);
    const jag = (pseudo(i * 3.1 + 0.5) - 0.5) * TUNE.tearJag * wid;
    if (i === 0) c.moveTo(belly * wid + jag, yy);
    else c.lineTo(belly * wid + jag, yy);
  }
  for (let i = segs; i >= 0; i--) {
    const u = i / segs;
    const yy = (u - 0.5) * len;
    const belly = Math.cos((u - 0.5) * Math.PI);
    const jag = (pseudo(i * 3.1 + 9.5) - 0.5) * TUNE.tearJag * wid;
    c.lineTo(-belly * wid + jag, yy);
  }
  c.closePath();
  const lg = c.createLinearGradient(-wid, 0, wid, 0);
  lg.addColorStop(0, 'rgba(255,196,99,0)');
  lg.addColorStop(0.5, `rgba(255,250,235,${(0.95 * TUNE.tearCore).toFixed(3)})`);
  lg.addColorStop(1, 'rgba(255,196,99,0)');
  c.fillStyle = lg;
  c.fill();
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = `rgba(255,255,255,${(0.9 * TUNE.tearCore).toFixed(3)})`;
  c.fillRect(-1.5, -len / 2, 3, len);
  c.restore();
}
function drawShockwave(c, cx, cy, k) {
  // an expanding ring at the instant of full-open
  if (k <= 0 || k >= 1 || TUNE.shockwave <= 0) return;
  const r = 10 + k * 220;
  const a = (1 - k) * 0.5 * TUNE.shockwave;
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.strokeStyle = `rgba(255,236,200,${a.toFixed(3)})`;
  c.lineWidth = 2 + (1 - k) * 4;
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

// ════════════════════════ the mothership (cached) + launch streak ════════════════════════
function drawShip(c, W, H, cx, cy, scale, headingRad, burnT, streakK) {
  if (!vbuf) {
    vbuf = mkBuf(W, H);
    vbctx = vbuf.getContext('2d');
    vbctx.imageSmoothingEnabled = false;
    vid = vbctx.createImageData(W, H);
    vzbuf = new Float32Array(W * H);
  }
  const animating = STATE.phase !== 'idle';
  if (animating || !shipCached) {
    vid.data.fill(0);
    vzbuf.fill(0);
    renderVesselInto(
      { bctx: vbctx, id: vid, zbuf: vzbuf, BW: W, BH: H },
      { yawRad: 0, headingRad, pitchRad: 0.26, scale, sunAngleDeg: 50, cx, cy },
      STATE.t,
      burnT,
    );
    shipCached = true;
  }
  // warp: the hull stretches forward into a light-lance (directional, not radial)
  if (streakK > 0 && TUNE.shipStreak > 0) {
    const reach = 112 * streakK * TUNE.shipStreak; // forward smear (px, up = -Y)
    c.save();
    c.globalCompositeOperation = 'lighter';
    const lead = 26;
    for (let i = 1; i <= lead; i++) {
      const f = i / lead;
      c.globalAlpha = 0.07 * streakK * (1 - f * 0.8);
      c.drawImage(vbuf, 0, -reach * f);
    }
    for (let i = 1; i <= 6; i++) {
      const f = i / 6;
      c.globalAlpha = 0.05 * streakK * (1 - f);
      c.drawImage(vbuf, 0, reach * 0.32 * f);
    }
    c.restore();
    const tipY = cy - reach;
    const fr = 34 * streakK;
    const fl = c.createRadialGradient(cx, tipY, 0, cx, tipY, fr);
    fl.addColorStop(0, `rgba(226,238,255,${(0.55 * streakK).toFixed(3)})`);
    fl.addColorStop(0.5, `rgba(150,195,255,${(0.22 * streakK).toFixed(3)})`);
    fl.addColorStop(1, 'rgba(120,170,255,0)');
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = fl;
    c.beginPath();
    c.arc(cx, tipY, fr, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  // engine core: a hot bloom that intensifies with the burn
  if (burnT > 0) {
    const er = 26 + 10 * burnT;
    const ea = Math.min(0.6, 0.3 * burnT + 0.4 * streakK);
    const ec = c.createRadialGradient(cx, cy, 0, cx, cy, er);
    ec.addColorStop(0, `rgba(255,246,226,${ea.toFixed(3)})`);
    ec.addColorStop(0.4, `rgba(255,210,150,${(ea * 0.5).toFixed(3)})`);
    ec.addColorStop(1, 'rgba(255,180,90,0)');
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = ec;
    c.beginPath();
    c.arc(cx, cy, er, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  c.drawImage(vbuf, 0, 0);
}

// ════════════════════════ transit warp-tunnel ════════════════════════
function drawTunnel(c, W, H, k) {
  // radial light streaks rushing outward from centre during the punch
  const cx = W / 2;
  const cy = H * 0.46;
  c.save();
  c.globalCompositeOperation = 'lighter';
  const beams = 60;
  for (let i = 0; i < beams; i++) {
    const ang = (i / beams) * Math.PI * 2 + STATE.t * 0.6;
    const inner = 20 + k * 60;
    const outer = inner + (60 + k * 320) * (0.5 + pseudo(i * 2.3) * 0.6);
    const a = 0.04 + 0.18 * Math.sin(Math.PI * k) * pseudo(i * 5.1);
    c.strokeStyle = `rgba(255,236,200,${a.toFixed(3)})`;
    c.lineWidth = 0.6 + 1.4 * Math.sin(Math.PI * k);
    c.beginPath();
    c.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
    c.lineTo(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
    c.stroke();
  }
  c.restore();
}

// ════════════════════════ screen distortion ════════════════════════
const tintBufs = [];
function tintWhole(src, W, H, tint, slot) {
  let b = tintBufs[slot];
  if (!b) {
    const cv = mkBuf(W, H);
    b = tintBufs[slot] = { cv, cx: cv.getContext('2d') };
  }
  const x = b.cx;
  x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, W, H);
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = tint;
  x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
  return b.cv;
}
// per-row slice displacement + a radial zoom/barrel pulse + amber split.
function drawDistorted(c, src, W, H, k, radial) {
  const rows = Math.max(8, TUNE.distortRows | 0);
  const sh = H / rows;
  const amp = TUNE.distortAmp * Math.sin(Math.PI * k);
  const split = TUNE.chromaSplit * Math.sin(Math.PI * k);
  const zoom = 1 + radial * 0.18 * TUNE.radialWarp * Math.sin(Math.PI * k);
  const cx = W / 2;
  const cyc = H * 0.46;
  for (let i = 0; i < rows; i++) {
    const sy = i * sh;
    const phase = (i / rows) * Math.PI * 2 * TUNE.distortFreq + STATE.t * 6;
    const dx = Math.sin(phase) * amp + (pseudo(i * 2.7 + k * 3) - 0.5) * amp * 0.6;
    // radial barrel: rows further from centre shift outward as we zoom
    const ry = sy + sh / 2 - cyc;
    const szoom = 1 + (zoom - 1) * (Math.abs(ry) / (H * 0.5));
    const dh = sh * szoom;
    const dyc = cyc + ry * szoom - sh / 2;
    const dw = W * szoom;
    const dxc = cx - dw / 2 + dx;
    c.drawImage(src, 0, sy, W, sh, dxc, dyc, dw, dh);
  }
  if (split > 0.3) {
    const warm = tintWhole(src, W, H, '#ffd584', 0);
    const cool = tintWhole(src, W, H, '#b9742e', 1);
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.4;
    c.drawImage(warm, split, 0);
    c.drawImage(cool, -split, 0);
    c.restore();
  }
  const flash = TUNE.whiteFlash * Math.pow(Math.sin(Math.PI * k), 2);
  if (flash > 0.01) {
    c.save();
    c.globalAlpha = flash;
    c.fillStyle = '#fff3e0';
    c.fillRect(0, 0, W, H);
    c.restore();
  }
}

// Pinch lens: a radial inward bend of `src` within a disc of radius R about (cx,cy), drawn
// into `dctx`. Concentric annular slices each draw the source scaled toward the centre, so the
// field compresses inward (a gravitational-lens / wormhole feel); softness eases the bend off
// to nothing at the rim so there is no hard circle. Same slice family as drawDistorted, cheap.
function drawPinchLens(dctx, src, cx, cy, R, strength, soft, rings) {
  const TAU = Math.PI * 2;
  for (let i = 0; i < rings; i++) {
    const ri = (R * i) / rings;
    const ro = (R * (i + 1)) / rings;
    const t = (i + 0.5) / rings; // 0..1 mid-radius
    let f = Math.pow(t, strength);
    if (soft > 0) {
      const edge = 1 - soft;
      if (t > edge) {
        const u = (t - edge) / soft;
        const e = u * u * (3 - 2 * u); // smoothstep -> 1 at the rim
        f = f * (1 - e) + e;
      }
    }
    f = Math.max(0.05, Math.min(1, f));
    dctx.save();
    dctx.beginPath();
    dctx.arc(cx, cy, ro, 0, TAU);
    dctx.arc(cx, cy, ri, 0, TAU, true);
    dctx.clip('evenodd');
    dctx.translate(cx, cy);
    dctx.scale(f, f);
    dctx.translate(-cx, -cy);
    dctx.drawImage(src, 0, 0);
    dctx.restore();
  }
}

// ════════════════════════ cockpit chrome (cached, distortable) ════════════════════════
function renderChrome(W, H, loc, hudState) {
  if (!chromeBuf) {
    chromeBuf = mkBuf(W, H);
    chromeCtx = chromeBuf.getContext('2d');
  }
  const key = loc.name + '|' + hudState.context + '|' + _chromeW;
  if (key !== chromeLoc) {
    chromeCtx.clearRect(0, 0, W, H);
    // The cockpit HUD is designed for the VIRTUAL_H flight buffer; the warp frame is RH tall,
    // so scale the cfg up by the host-supplied chromeScale (RH/VIRTUAL_H) to keep the HUD the
    // same on-screen size as the live overlay. Pick the same mobile/desktop profile the live
    // HUD picks (by the host buffer width) so the chrome inherits desktop too -- otherwise it
    // renders small / the wrong profile and the UI visibly changes the moment a warp starts.
    const cfg = cfgFor(_chromeW, _chromeScale);
    renderVisorHud(chromeCtx, W, H, cfg, loc);
    renderCockpitHud(chromeCtx, W, H, cfg, hudState);
    chromeLoc = key;
  }
  return chromeBuf;
}

// ════════════════════════ countdown HUD ════════════════════════
function drawCountdown(c, W, H) {
  const cx = W / 2;
  const intoLabel = STATE.clock;
  // telemetry sub-labels through the spool
  if (TUNE.telemetry) {
    const lines = ['DRIVE SPOOLING', 'VECTOR LOCKED', 'ALIGNMENT 100%'];
    const li = Math.min(2, Math.floor(intoLabel / 280));
    c.save();
    c.globalAlpha = 0.7;
    drawDisplay(c, lines[li], cx, H * 0.18, {
      tier: 'header',
      scale: 2,
      color: PALETTE.accent,
      glow: 0.4,
    });
    c.restore();
  }
  if (STATE.clock < TUNE.labelHold) {
    const k = clamp01(STATE.clock / 200);
    // a flicker-in like a booting system
    const flick = STATE.clock < 120 ? (pseudo(Math.floor(STATE.t * 40)) > 0.3 ? 1 : 0.3) : 1;
    c.save();
    c.globalAlpha = k * flick;
    drawDisplay(c, 'WARP ENGAGING', cx, H * 0.3, {
      tier: TUNE.labelTier,
      scale: 3,
      color: PALETTE.accentBright,
      glow: TUNE.textGlow,
    });
    c.restore();
    drawChargeGauge(c, W, H, clamp01(STATE.clock / (TUNE.labelHold + TUNE.tick * 3)));
    return;
  }
  const into = STATE.clock - TUNE.labelHold;
  const digit = 3 - Math.floor(into / TUNE.tick);
  drawChargeGauge(c, W, H, clamp01(STATE.clock / (TUNE.labelHold + TUNE.tick * 3)));
  if (digit < 1) return;
  STATE.digit = digit;
  const local = (into % TUNE.tick) / TUNE.tick;
  const pop = 1 + TUNE.pulseDepth * Math.exp(-local * 6) * Math.cos(local * TUNE.pulseRate);
  const fade = local < 0.85 ? 1 : 1 - (local - 0.85) / 0.15;
  c.save();
  c.globalAlpha = 0.85;
  drawDisplay(c, 'WARP ENGAGING', cx, H * 0.24, {
    tier: TUNE.labelTier,
    scale: 2,
    color: PALETTE.accent,
    glow: TUNE.textGlow * 0.5,
  });
  c.globalAlpha = fade;
  drawDisplay(c, String(digit), cx, H * 0.46, {
    tier: 'title',
    scale: TUNE.digitScale * pop,
    color: PALETTE.labelActive,
    glow: TUNE.textGlow,
  });
  c.restore();
  // ring-pulse emanating on each tick
  if (STATE.ringPulse >= 0) {
    const rk = STATE.ringPulse / 0.5;
    if (rk < 1) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = `rgba(255,213,132,${((1 - rk) * 0.5).toFixed(3)})`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(cx, H * 0.46, 30 + rk * 90, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
  }
}
function drawChargeGauge(c, W, H, fill) {
  // a bracketed charge bar under the countdown
  const bw = W * 0.5;
  const x0 = (W - bw) / 2;
  const y = H * 0.6;
  c.save();
  c.strokeStyle = PALETTE.edgeDim;
  c.lineWidth = 1;
  c.strokeRect(x0 - 3, y - 3, bw + 6, 8);
  c.fillStyle = PALETTE.accent;
  c.fillRect(x0, y, bw * clamp01(fill), 2);
  // end brackets
  c.strokeStyle = PALETTE.edge;
  c.beginPath();
  c.moveTo(x0 - 5, y - 5);
  c.lineTo(x0 - 5, y + 7);
  c.moveTo(x0 + bw + 5, y - 5);
  c.lineTo(x0 + bw + 5, y + 7);
  c.stroke();
  c.restore();
}

// ════════════════════════ frame compose ════════════════════════
// a single energy scalar drives streaks + audio + feel across the beats
function warpEnergy() {
  switch (STATE.phase) {
    case 'charge':
      return 0.5 * ease(STATE.clock / TUNE.chargeDur);
    case 'countdown':
      return 0.5 + 0.18 * clamp01(STATE.clock / (TUNE.labelHold + TUNE.tick * 3));
    case 'launch':
      return 0.68 + 0.32 * clamp01(STATE.clock / TUNE.shipLaunch);
    case 'distort':
      return 1;
    case 'settle':
      return 1 - clamp01(STATE.clock / TUNE.settleDur);
    default:
      return 0;
  }
}

function renderFrame() {
  const W = warpW;
  const H = RH;
  const energy = warpEnergy();

  // Warp from the ship's actual orbit position: pin the ship to the captured scene
  // pose (injected at warp start) for the whole charge / countdown / launch, so the
  // rift opens where the ship is rather than gliding it to a centre anchor in front
  // of the star. Falls back to the centre anchor when there is no captured pose.
  let shipCx = W * 0.5;
  let shipCy = H * 0.66;
  let warpAngle = Math.PI / 2;
  if (_shipStart) {
    shipCx = _shipStart.x;
    shipCy = _shipStart.y;
    warpAngle = _shipStart.heading;
  }

  // ── 1. world buffer ──
  if (_fromBackdrop) worldCtx.drawImage(_fromBackdrop, 0, 0, W, H);
  else drawStarSystem(worldCtx, W, H);

  // warp lines from the real background stars, masked off the bodies
  drawStarStreaks(
    worldCtx,
    W,
    H,
    energy,
    _injStars || bgStarsSys,
    _injBodies || systemBodies(W, H),
  );

  // ship + charge effects + tear, per phase
  let burnT = 0;
  let tearK = 0;
  let crackLead = 0;
  let shipScale = 0.17;
  let launchK = 0;
  if (STATE.phase === 'charge') {
    burnT = ease(STATE.clock / TUNE.chargeDur) * TUNE.burnPeak;
  } else if (STATE.phase === 'countdown') {
    burnT = TUNE.burnPeak;
  } else if (STATE.phase === 'launch') {
    launchK = clamp01(STATE.clock / TUNE.shipLaunch);
    crackLead = clamp01(STATE.clock / TUNE.crackLead);
    tearK = clamp01((STATE.clock - TUNE.crackLead) / TUNE.tearOpen);
    burnT = TUNE.burnPeak * (1 + 0.4 * launchK);
    shipCy = lerp(shipCy, shipCy - 6, ease(launchK));
    shipScale = 0.17 * (1 - TUNE.shipRecede * ease(launchK));
  }

  // pinch lens: bend the backdrop inward toward the charging ship -- the wormhole forming.
  // Snapshot the field (backdrop + streaks, pre-ship) and warp it within a disc on the hull;
  // the ship + its glow/tear draw crisp on top below. The bend ramps in with the charge, holds
  // through the countdown, and releases as the ship lances out on launch.
  let lensK = 0;
  if (STATE.phase === 'charge') lensK = ease(STATE.clock / TUNE.chargeDur);
  else if (STATE.phase === 'countdown') lensK = 1;
  else if (STATE.phase === 'launch') lensK = 1 - ease(launchK);
  if (lensK > 0.002 && WARP_LENS.strength > 0) {
    lensCtx.clearRect(0, 0, W, H);
    lensCtx.drawImage(worldBuf, 0, 0);
    drawPinchLens(
      worldCtx,
      lensBuf,
      shipCx,
      shipCy,
      WARP_LENS.radius,
      WARP_LENS.strength * lensK,
      WARP_LENS.softness,
      WARP_LENS.rings,
    );
  }

  if (['idle', 'charge', 'countdown', 'launch'].includes(STATE.phase)) {
    const heading = warpAngle - Math.PI / 2;
    if (burnT > 0 && TUNE.energyGlow > 0 && STATE.phase !== 'launch') {
      const a = 0.22 * TUNE.energyGlow * burnT * (0.8 + 0.2 * Math.sin(STATE.t * 12));
      const eg = worldCtx.createRadialGradient(shipCx, shipCy, 0, shipCx, shipCy, 46);
      eg.addColorStop(0, `rgba(255,213,132,${a.toFixed(3)})`);
      eg.addColorStop(1, 'rgba(255,196,99,0)');
      worldCtx.save();
      worldCtx.globalCompositeOperation = 'lighter';
      worldCtx.fillStyle = eg;
      worldCtx.beginPath();
      worldCtx.arc(shipCx, shipCy, 46, 0, Math.PI * 2);
      worldCtx.fill();
      worldCtx.restore();
      if (TUNE.filaments) drawFilaments(worldCtx, shipCx, shipCy, burnT);
    }
    if (TUNE.tear) {
      if (crackLead > 0 && tearK <= 0)
        drawCracks(worldCtx, shipCx, shipCy - 4, warpAngle, crackLead, TUNE.tearLen * RH);
      if (tearK > 0) {
        drawTear(worldCtx, shipCx, shipCy - 4, warpAngle, tearK, 1);
        drawShockwave(worldCtx, shipCx, shipCy - 4, tearK);
      }
    }
    if (TUNE.rip && launchK > 0) drawWarpRip(worldCtx, shipCx, shipCy - 20, launchK);
    drawShip(worldCtx, W, H, shipCx, shipCy, shipScale, heading, burnT, launchK);
  }

  // destination buffer for the crossover
  if (STATE.phase === 'distort' || STATE.phase === 'settle') {
    if (_toFrame) destCtx.drawImage(_toFrame, 0, 0, W, H);
    else drawGalaxy(destCtx);
    drawStarStreaks(destCtx, W, H, energy * 0.7, bgStarsGal, galaxyBodies(W, H));
  }

  // ── 2. blit world → screen with distortion / crossover ──
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  // camera feel: tremble builds in charge/countdown, jolts on launch, settles
  let trem = 0;
  if (STATE.phase === 'charge') trem = TUNE.preShake * ease(STATE.clock / TUNE.chargeDur);
  else if (STATE.phase === 'countdown') trem = TUNE.preShake * 0.7;
  else if (STATE.phase === 'launch') trem = TUNE.preShake * (1.6 - launchK);
  else if (STATE.phase === 'distort')
    trem = 1.2 * Math.sin(Math.PI * clamp01(STATE.clock / TUNE.distortDur));
  // idle breathing
  const breath = STATE.phase === 'idle' ? Math.sin(STATE.t * 0.8) * 0.6 : 0;
  // audio-rng-exempt: camera tremor, drawn on the FRAME not the audio clock. Left on
  // Math.random deliberately -- moving it would change rendering and the surface
  // golden, and it does not carry the wall-time hazard the audio draws do. Flagged
  // here rather than hidden so the gate can distinguish the two.
  const tx = (trem ? (Math.random() - 0.5) * trem * 2 : 0) + breath;
  const ty = (trem ? (Math.random() - 0.5) * trem * 1.4 : 0) + breath * 0.5;
  ctx.save();
  ctx.translate(tx, ty);

  if (STATE.phase === 'distort') {
    const k = clamp01(STATE.clock / TUNE.distortDur);
    drawDistorted(ctx, worldBuf, W, H, k, 1);
    if (TUNE.tunnel) drawTunnel(ctx, W, H, k);
    ctx.globalAlpha = Math.pow(k, 1.5);
    drawDistorted(ctx, destBuf, W, H, k, 1);
    ctx.globalAlpha = 1;
  } else if (STATE.phase === 'settle') {
    const k = clamp01(STATE.clock / TUNE.settleDur);
    // destination overshoots in then settles
    const os = 1 + TUNE.overshoot * 0.12 * (1 - ease(k)) - (1 - ease(k)) * 0;
    const dw = W * os;
    const dh = H * os;
    ctx.drawImage(destBuf, (W - dw) / 2, H * 0.46 - dh * 0.46, dw, dh);
    if (k < 1) drawDistorted(ctx, destBuf, W, H, (1 - k) * 0.35, 0.4);
  } else {
    ctx.drawImage(worldBuf, 0, 0);
  }
  ctx.restore();

  // ── 3. cockpit chrome (can distort through the punch) ──
  const onGalaxy = STATE.phase === 'distort' || STATE.phase === 'settle';
  const loc = onGalaxy
    ? _toLoc || { icon: 'galaxy', name: 'PERSEUS REACH', sub: 'UNCHARTED' }
    : _fromLoc || { icon: 'system', name: 'KEPLER-442', sub: 'ALLIANCE SPACE' };
  const hudState = { active: null, context: 'orbit_star' };
  const chrome = renderChrome(W, H, loc, hudState);
  if (STATE.phase === 'distort' && TUNE.chromeRipple) {
    const k = clamp01(STATE.clock / TUNE.distortDur);
    drawDistorted(ctx, chrome, W, H, k * 0.8, 0.6);
  } else if (STATE.phase === 'settle' && TUNE.hudReboot) {
    // HUD reboot: a clean fade-in of the chrome (no strobe / jitter) over the first
    // third of the settle, so the cockpit returns smoothly instead of flickering.
    const k = clamp01(STATE.clock / TUNE.settleDur);
    ctx.save();
    ctx.globalAlpha = Math.min(1, k * 3);
    ctx.drawImage(chrome, 0, 0);
    ctx.restore();
  } else {
    ctx.drawImage(chrome, 0, 0);
  }

  // ── 4. countdown overlay ──
  if (STATE.phase === 'countdown') drawCountdown(ctx, W, H);

  // ── 5. canopy glass (over everything) ──
  drawGlass(ctx, W, H);
}

function drawFilaments(c, cx, cy, burnT) {
  // amber energy arcs crackling around the hull, converging to the engines
  c.save();
  c.globalCompositeOperation = 'lighter';
  const n = 5;
  for (let i = 0; i < n; i++) {
    const seed = Math.floor(STATE.t * 18) * 7 + i * 13;
    const ang = pseudo(seed) * Math.PI * 2;
    const r0 = 10 + pseudo(seed + 1) * 8;
    const r1 = 22 + pseudo(seed + 2) * 16;
    const x0 = cx + Math.cos(ang) * r0;
    const y0 = cy + Math.sin(ang) * r0;
    c.strokeStyle = `rgba(255,224,182,${(0.5 * burnT).toFixed(3)})`;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x0, y0);
    const mx = cx + Math.cos(ang) * r1 + (pseudo(seed + 3) - 0.5) * 14;
    const my = cy + Math.sin(ang) * r1 + (pseudo(seed + 4) - 0.5) * 14;
    c.lineTo(mx, my);
    c.stroke();
  }
  c.restore();
}

// ════════════════════════ phase machine ════════════════════════
const FULL_SEQ = ['charge', 'countdown', 'launch', 'distort', 'settle'];
const COND_SEQ = ['charge', 'launch', 'distort', 'settle'];
function sequence() {
  return _mode === 'condensed' ? COND_SEQ : FULL_SEQ;
}
function phaseDur(p) {
  if (_mode === 'condensed') {
    switch (p) {
      case 'charge':
        return 500;
      case 'launch':
        return 600;
      case 'distort':
        return 420;
      case 'settle':
        return 460;
      default:
        return 0;
    }
  }
  switch (p) {
    case 'charge':
      return TUNE.chargeDur;
    case 'countdown':
      return TUNE.labelHold + TUNE.tick * 3;
    case 'launch':
      return Math.max(TUNE.shipLaunch, TUNE.crackLead + TUNE.tearOpen);
    case 'distort':
      return TUNE.distortDur;
    case 'settle':
      return TUNE.settleDur;
    default:
      return 0;
  }
}
function onEnterPhase(p) {
  if (p === 'charge') {
    loadWarpAudio();
    if (_mode === 'condensed') {
      if (TUNE.aiAudio) playWarpAi(); // the jump sound front-loads its own charge
    } else if (TUNE.aiAudio) {
      playWarpCharge();
    } else {
      startCharge((TUNE.chargeDur + TUNE.labelHold + TUNE.tick * 3) / 1000);
    }
  } else if (p === 'launch') {
    if (_mode !== 'condensed') {
      tickBeep(990, true); // the "go"
      if (TUNE.aiAudio) playWarpAi();
      else tearHit();
      stopWarpCharge(0.18);
      stopVoice(_charge, 0.15);
      _charge = null;
    }
  } else if (p === 'distort') {
    if (!TUNE.aiAudio) startTransit(TUNE.distortDur / 1000);
  } else if (p === 'settle') {
    if (TUNE.aiAudio) playWarpArrival();
    else arrivalHit();
    stopVoice(_transit, 0.2);
    _transit = null;
    if (_onArrive) {
      const cb = _onArrive;
      _onArrive = null;
      cb(TUNE.settleDur / 1000); // hand back the settle duration (s) so the caller can time a fade
    }
  }
}

function advance(dt) {
  STATE.t += dt / 1000;
  if (STATE.ringPulse >= 0) STATE.ringPulse += dt / 1000;
  if (STATE.phase === 'idle') return;
  STATE.clock += dt;

  // countdown tick detection (for ring pulse + beeps)
  if (STATE.phase === 'countdown' && STATE.clock >= TUNE.labelHold) {
    const into = STATE.clock - TUNE.labelHold;
    const digit = 3 - Math.floor(into / TUNE.tick);
    if (digit >= 1 && digit !== STATE.lastDigit) {
      STATE.lastDigit = digit;
      STATE.ringPulse = 0;
      // 3 -> 2 -> 1 climbs in pitch, tightening into the launch "go"
      tickBeep(digit === 3 ? 520 : digit === 2 ? 620 : 730, false);
    }
  }

  if (STATE.clock >= phaseDur(STATE.phase)) {
    const seq = sequence();
    const i = seq.indexOf(STATE.phase);
    if (i < seq.length - 1) {
      STATE.phase = seq[i + 1];
      STATE.clock = 0;
      onEnterPhase(STATE.phase);
    } else {
      STATE.phase = 'idle';
      STATE.clock = 0;
      STATE.lastDigit = 0;
      shipCached = false;
      stopAllAudio();
      setPlayLabel('PLAY WARP');
      _running = false;
      if (_onComplete) {
        const cb = _onComplete;
        _onComplete = null;
        cb();
      }
    }
  }
}
function play() {
  audioResume();
  stopAllAudio();
  STATE.phase = 'charge';
  STATE.clock = 0;
  STATE.lastDigit = 0;
  STATE.ringPulse = -1;
  shipCached = false;
  onEnterPhase('charge');
  setPlayLabel('WARPING…');
}

// ════════════════════════ helpers ════════════════════════
function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
function ease(k) {
  return 1 - Math.pow(1 - clamp01(k), 3);
}
function lerp(a, b, k) {
  return a + (b - a) * k;
}
function pseudo(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function mkBuf(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv;
}

// ════════════════════════ boot ════════════════════════

function ensureCanvas() {
  if (_ready && _builtW === warpW) return;
  canvas = mkBuf(warpW, RH);
  ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  worldBuf = mkBuf(warpW, RH);
  worldCtx = worldBuf.getContext('2d');
  destBuf = mkBuf(warpW, RH);
  destCtx = destBuf.getContext('2d');
  lensBuf = mkBuf(warpW, RH);
  lensCtx = lensBuf.getContext('2d');
  applyPaint(0);
  bakeBackdrops(warpW, RH);
  bakeGlass(warpW, RH);
  buildStars(warpW, RH);
  // force the lazily-sized buffers to rebuild at the new width
  vbuf = null;
  shipCached = false;
  chromeBuf = null;
  chromeLoc = '';
  tintBufs.length = 0;
  _builtW = warpW;
  _ready = true;
}

const playBtn = null; // runtime: no DOM control; setPlayLabel is a no-op
function setPlayLabel(s) {
  if (playBtn) playBtn.textContent = s;
}

// Preload the warp audio buffers so the first warp's charge is not silent: the
// buffers decode async, and the charge sound fires synchronously at phase start,
// so without a preload it plays before the buffer exists. Idempotent (loadWarpAudio
// early-returns once cached). Decode works on a suspended context; startWarp
// resumes it on the warp gesture.
export function preloadWarpAudio() {
  loadWarpAudio();
}

/**
 * Begin a warp transition. The module renders an internal RW x RH cockpit
 * frame; renderWarp() blits it to the live canvas.
 * @param {object} opts
 *   fromBackdrop  ship-less origin frame (canvas/Image) drawn as the backdrop
 *   toFrame       destination frame (canvas/Image) crossed to on the punch
 *   stars         origin background-star positions [{x,y,b}] for the warp lines
 *   bodies        origin body positions [{x,y,r}] the streaks are masked off
 *   mode          'full' (vertical jump + countdown) | 'condensed' (lateral hop)
 *   onComplete    called once when the sequence finishes
 */
export function startWarp(opts = {}) {
  const vw = opts.viewW || RW;
  const vh = opts.viewH || RH;
  warpW = Math.max(240, Math.min(1920, Math.round(RH * (vw / vh))));
  ensureCanvas();
  _fromBackdrop = opts.fromBackdrop || null;
  _toFrame = opts.toFrame || null;
  _injStars = opts.stars || null;
  _injBodies = opts.bodies || null;
  _mode = opts.mode === 'condensed' ? 'condensed' : 'full';
  _onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;
  _onArrive = typeof opts.onArrive === 'function' ? opts.onArrive : null;
  _fromLoc = opts.fromLoc || null;
  _toLoc = opts.toLoc || null;
  _chromeScale = opts.chromeScale || 1;
  _chromeW = opts.chromeW || warpW;
  _shipStart = opts.shipStart || null;
  shipCached = false;
  _running = true;
  audioResume();
  play();
}

export function tickWarp(dt) {
  if (_running) advance(dt);
}

export function renderWarp(targetCtx, W, H) {
  if (!_ready) return;
  renderFrame();
  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(canvas, 0, 0, warpW, RH, 0, 0, W, H);
}

export function warpDone() {
  return !_running;
}

// the render width the warp uses for a given viewport (height is always RH);
// the Runtime renders warpContext + the dest frame at this size so they align.
export function warpWidthFor(viewW, viewH) {
  return Math.max(240, Math.min(1920, Math.round(RH * (viewW / viewH))));
}
export const WARP_REF_H = RH;
