// ─────────────────────────────────────────────────────────────
// Sound Signature Lab — solo-tune prototype (Stargrim)
//
// Establishes the GRIM, POWERFUL procedural sound palette for the game (not
// peppy). Built in the synth.js idiom (oscillator / noise / biquad / envelope,
// no audio files, iOS-safe context) and sketches the real bus structure
// (master → sfx + ambient) so routing carries forward to integration.
//
// The palette under tune:
//   • AMBIENT BED — the hostile-space atmosphere: a sub drone, a dissonant low
//     pad, filtered-noise wind, slow movement, and sparse metallic groans.
//     A live DANGER knob thickens + darkens it (maps to galaxyDanger later).
//   • WEAPON      — a heavy, weighty shot: sub thump + metallic FM crack + grit.
//   • IMPACT      — a hull hit: deep dissonant thud + ringing hull resonance.
//   • UI set      — cold, dry, mechanical: tick / confirm / deny.
//   • ALERT       — a deep ominous warning throb (no shrill alarm).
//
// Grim rules: low fundamentals, dissonant/minor intervals, filtered noise grit,
// inharmonic (metallic) FM, slow swells. No arpeggios, square blips, or
// major-key jingles.
// ─────────────────────────────────────────────────────────────

const TUNE = {
  volume: 0.85,

  // AMBIENT BED
  bedVol: 0.9,
  subFreq: 46, // sub drone fundamental (Hz)
  padInterval: 6, // semitones of the dissonant pad partner (6 = tritone)
  windAmount: 1.0, // filtered-noise air
  groanRate: 1.0, // sparse metallic groan frequency
  danger: 0.0, // 0..1 live threat (thickens/darkens the bed)

  // WEAPON (heavy)
  wpnVol: 0.9,
  wpnSubDrop: 1.0, // depth of the sub pitch-drop
  wpnMetal: 1.0, // metallic FM crack amount
  wpnGrit: 1.0, // noise-burst grit

  // IMPACT (hull hit)
  impVol: 0.9,
  impThud: 1.0,
  impRing: 1.0, // hull resonance length/dissonance

  // UI
  uiVol: 0.7,
  uiPitch: 1.0,

  // ALERT
  alertVol: 0.8,
  alertPulses: 3,
};

// ════════════════════════ audio engine (iOS-safe) ════════════════════════
let _ctx = null;
let _master = null;
let _sfxBus = null;
let _ambBus = null;
let _analyser = null;
let _noiseBuf = null;

function actx() {
  if (_ctx) return _ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  _ctx = new AC();
  _master = _ctx.createGain();
  _master.gain.value = TUNE.volume;
  _analyser = _ctx.createAnalyser();
  _analyser.fftSize = 1024;
  _master.connect(_analyser);
  _analyser.connect(_ctx.destination);
  _sfxBus = _ctx.createGain();
  _sfxBus.gain.value = 1;
  _sfxBus.connect(_master);
  _ambBus = _ctx.createGain();
  _ambBus.gain.value = 1;
  _ambBus.connect(_master);
  return _ctx;
}
function resume() {
  const c = actx();
  if (c.state === 'suspended' && c.resume) c.resume();
  return c;
}
function noise(c) {
  if (_noiseBuf && _noiseBuf.sampleRate === c.sampleRate) return _noiseBuf;
  const len = Math.floor(c.sampleRate * 2);
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  _noiseBuf = b;
  return b;
}
function noiseSrc(c) {
  const s = c.createBufferSource();
  s.buffer = noise(c);
  s.loop = true;
  return s;
}
const semis = (n) => Math.pow(2, n / 12);

// ════════════════════════ grim voices ════════════════════════

// AMBIENT BED — sustained; returns { stop, setDanger }.
function startBed() {
  const c = resume();
  const t = c.currentTime;
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.linearRampToValueAtTime(0.5 * TUNE.bedVol, t + 2.5); // slow swell in
  out.connect(_ambBus);

  // sub drone (deep, with a slow breathing tremolo)
  const sub = c.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = TUNE.subFreq;
  const subG = c.createGain();
  subG.gain.value = 0.5;
  const trem = c.createOscillator();
  trem.type = 'sine';
  trem.frequency.value = 0.13;
  const tremG = c.createGain();
  tremG.gain.value = 0.18;
  trem.connect(tremG);
  tremG.connect(subG.gain);
  sub.connect(subG);
  subG.connect(out);

  // dissonant low pad: root saw + a detuned partner a tritone-ish above,
  // through a slowly-sweeping lowpass
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 280;
  const swp = c.createOscillator();
  swp.type = 'sine';
  swp.frequency.value = 0.05;
  const swpG = c.createGain();
  swpG.gain.value = 120;
  swp.connect(swpG);
  swpG.connect(lp.frequency);
  const padG = c.createGain();
  padG.gain.value = 0.16;
  lp.connect(padG);
  padG.connect(out);
  const root = c.createOscillator();
  root.type = 'sawtooth';
  root.frequency.value = TUNE.subFreq * 2;
  const diss = c.createOscillator();
  diss.type = 'sawtooth';
  diss.frequency.value = TUNE.subFreq * 2 * semis(TUNE.padInterval);
  diss.detune.value = 6;
  root.connect(lp);
  diss.connect(lp);

  // filtered-noise wind/air
  const n = noiseSrc(c);
  const nbp = c.createBiquadFilter();
  nbp.type = 'bandpass';
  nbp.Q.value = 0.6;
  nbp.frequency.value = 380;
  const nswp = c.createOscillator();
  nswp.type = 'sine';
  nswp.frequency.value = 0.07;
  const nswpG = c.createGain();
  nswpG.gain.value = 220;
  nswp.connect(nswpG);
  nswpG.connect(nbp.frequency);
  const nG = c.createGain();
  nG.gain.value = 0.06 * TUNE.windAmount;
  n.connect(nbp);
  nbp.connect(nG);
  nG.connect(out);

  // DANGER layer: a tense higher drone (dissonant minor-2nd-ish), opens with threat
  const dg = c.createGain();
  dg.gain.value = 0.0001;
  dg.connect(out);
  const dOsc = c.createOscillator();
  dOsc.type = 'sawtooth';
  dOsc.frequency.value = TUNE.subFreq * 4 * semis(1);
  const dOsc2 = c.createOscillator();
  dOsc2.type = 'sawtooth';
  dOsc2.frequency.value = TUNE.subFreq * 4 * semis(1) + 1.5;
  const dlp = c.createBiquadFilter();
  dlp.type = 'lowpass';
  dlp.frequency.value = 700;
  dOsc.connect(dlp);
  dOsc2.connect(dlp);
  dlp.connect(dg);

  [sub, trem, swp, root, diss, nswp, dOsc, dOsc2].forEach((o) => o.start(t));
  n.start(t);

  // sparse metallic groans (haunted-hull creaks)
  let groanTimer = null;
  function scheduleGroan() {
    const gap = (3 + Math.random() * 6) / Math.max(0.1, TUNE.groanRate);
    groanTimer = setTimeout(() => {
      groan(c, out);
      scheduleGroan();
    }, gap * 1000);
  }
  scheduleGroan();

  function setDanger(d) {
    const now = c.currentTime;
    dg.gain.cancelScheduledValues(now);
    dg.gain.setTargetAtTime(0.0001 + 0.14 * d, now, 0.6);
    // open the wind + push the bed darker/tenser
    nG.gain.setTargetAtTime((0.06 + 0.05 * d) * TUNE.windAmount, now, 0.6);
    lp.frequency.setTargetAtTime(280 + 220 * d, now, 0.8);
  }
  setDanger(TUNE.danger);

  return {
    setDanger,
    stop() {
      const now = c.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.linearRampToValueAtTime(0.0001, now + 1.2);
      [sub, trem, swp, root, diss, nswp, dOsc, dOsc2, n].forEach((o) => {
        try {
          o.stop(now + 1.3);
        } catch (e) {
          void e;
        }
      });
      if (groanTimer) clearTimeout(groanTimer);
    },
  };
}
function groan(c, dest) {
  const t = c.currentTime;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.05, t + 0.4);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6 + Math.random());
  g.connect(dest);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 8 + Math.random() * 10;
  bp.frequency.value = 80 + Math.random() * 90;
  bp.connect(g);
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(70 + Math.random() * 50, t);
  o.frequency.linearRampToValueAtTime(60 + Math.random() * 30, t + 1.4);
  o.connect(bp);
  o.start(t);
  o.stop(t + 3);
}

// metallic FM transient helper (inharmonic = clang, not a tone)
function fmHit(c, dest, t, carrier, ratio, depth, dur, gainPeak, type = 'sine') {
  const g = c.createGain();
  g.gain.setValueAtTime(gainPeak, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(dest);
  const carr = c.createOscillator();
  carr.type = type;
  carr.frequency.value = carrier;
  const mod = c.createOscillator();
  mod.type = 'sine';
  mod.frequency.value = carrier * ratio;
  const modG = c.createGain();
  modG.gain.setValueAtTime(carrier * depth, t);
  modG.gain.exponentialRampToValueAtTime(1, t + dur * 0.8);
  mod.connect(modG);
  modG.connect(carr.frequency);
  carr.connect(g);
  carr.start(t);
  mod.start(t);
  carr.stop(t + dur + 0.05);
  mod.stop(t + dur + 0.05);
}

// WEAPON — heavy shot: sub thump + metallic crack + grit + tail
function playWeapon() {
  const c = resume();
  const t = c.currentTime;
  const v = TUNE.wpnVol;
  // sub thump
  const sg = c.createGain();
  sg.gain.setValueAtTime(0.6 * v, t);
  sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  sg.connect(_sfxBus);
  const so = c.createOscillator();
  so.type = 'sine';
  so.frequency.setValueAtTime(110, t);
  so.frequency.exponentialRampToValueAtTime(38 / Math.max(0.3, TUNE.wpnSubDrop), t + 0.12);
  so.connect(sg);
  so.start(t);
  so.stop(t + 0.35);
  // metallic crack
  fmHit(c, _sfxBus, t, 240, 2.76, 6 * TUNE.wpnMetal, 0.18, 0.34 * v, 'sawtooth');
  // grit burst
  const n = c.createBufferSource();
  n.buffer = noise(c);
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 700;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.32 * v * TUNE.wpnGrit, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  n.connect(hp);
  hp.connect(ng);
  ng.connect(_sfxBus);
  n.start(t);
  n.stop(t + 0.15);
  // low tail wash
  const n2 = c.createBufferSource();
  n2.buffer = noise(c);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 500;
  const ng2 = c.createGain();
  ng2.gain.setValueAtTime(0.12 * v, t + 0.02);
  ng2.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
  n2.connect(lp);
  lp.connect(ng2);
  ng2.connect(_sfxBus);
  n2.start(t);
  n2.stop(t + 0.4);
}

// IMPACT — hull hit: deep thud + dissonant ringing hull resonance + crunch
function playImpact() {
  const c = resume();
  const t = c.currentTime;
  const v = TUNE.impVol;
  const tg = c.createGain();
  tg.gain.setValueAtTime(0.6 * v * TUNE.impThud, t);
  tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
  tg.connect(_sfxBus);
  const to = c.createOscillator();
  to.type = 'sine';
  to.frequency.setValueAtTime(70, t);
  to.frequency.exponentialRampToValueAtTime(30, t + 0.18);
  to.connect(tg);
  to.start(t);
  to.stop(t + 0.36);
  // dissonant hull ring: two bandpassed partners a tritone apart, long decay
  const ringDur = 0.5 * TUNE.impRing;
  [185, 185 * semis(6)].forEach((f, i) => {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18 * v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ringDur + i * 0.1);
    g.connect(_sfxBus);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 14;
    bp.frequency.value = f;
    bp.connect(g);
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(bp);
    o.start(t);
    o.stop(t + ringDur + 0.3);
  });
  // crunch
  const n = c.createBufferSource();
  n.buffer = noise(c);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1;
  bp.frequency.value = 600;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.3 * v, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
  n.connect(bp);
  bp.connect(ng);
  ng.connect(_sfxBus);
  n.start(t);
  n.stop(t + 0.16);
}

// UI — cold, dry, mechanical
function playTick() {
  const c = resume();
  const t = c.currentTime;
  const g = c.createGain();
  g.gain.setValueAtTime(0.18 * TUNE.uiVol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  g.connect(_sfxBus);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1200;
  lp.connect(g);
  const o = c.createOscillator();
  o.type = 'square';
  o.frequency.value = 180 * TUNE.uiPitch;
  o.connect(lp);
  o.start(t);
  o.stop(t + 0.06);
}
function playConfirm() {
  const c = resume();
  const t = c.currentTime;
  // grounded, descending pair (not a cheerful rise)
  [220, 165].forEach((f, i) => {
    const st = t + i * 0.07;
    const g = c.createGain();
    g.gain.setValueAtTime(0.16 * TUNE.uiVol, st);
    g.gain.exponentialRampToValueAtTime(0.0001, st + 0.12);
    g.connect(_sfxBus);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    lp.connect(g);
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f * TUNE.uiPitch;
    o.connect(lp);
    o.start(st);
    o.stop(st + 0.14);
  });
}
function playDeny() {
  const c = resume();
  const t = c.currentTime;
  const g = c.createGain();
  g.gain.setValueAtTime(0.2 * TUNE.uiVol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  g.connect(_sfxBus);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  lp.connect(g);
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.value = 110 * TUNE.uiPitch;
  const o2 = c.createOscillator();
  o2.type = 'sawtooth';
  o2.frequency.value = 110 * TUNE.uiPitch * semis(1); // beating dissonance
  o.connect(lp);
  o2.connect(lp);
  o.start(t);
  o2.start(t);
  o.stop(t + 0.24);
  o2.stop(t + 0.24);
}

// ALERT — deep ominous throb (no shrill alarm)
function playAlert() {
  const c = resume();
  const t = c.currentTime;
  const pulses = Math.max(1, Math.round(TUNE.alertPulses));
  for (let i = 0; i < pulses; i++) {
    const st = t + i * 0.34;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, st);
    g.gain.linearRampToValueAtTime(0.22 * TUNE.alertVol, st + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, st + 0.3);
    g.connect(_sfxBus);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    lp.connect(g);
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 140;
    const o2 = c.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = 140 * semis(6); // tritone tension
    o.connect(lp);
    o2.connect(lp);
    o.start(st);
    o2.start(st);
    o.stop(st + 0.32);
    o2.stop(st + 0.32);
  }
}

// ════════════════════════ visualization (live spectrum) ════════════════════════
let canvas, vctx, freqData;
function drawScope() {
  requestAnimationFrame(drawScope);
  const W = canvas.width;
  const H = canvas.height;
  vctx.fillStyle = '#05060c';
  vctx.fillRect(0, 0, W, H);
  // grid
  vctx.strokeStyle = 'rgba(170,116,52,0.12)';
  vctx.lineWidth = 1;
  for (let gx = 0; gx < W; gx += 40) {
    vctx.beginPath();
    vctx.moveTo(gx, 0);
    vctx.lineTo(gx, H);
    vctx.stroke();
  }
  if (!_analyser) {
    vctx.fillStyle = 'rgba(244,222,186,0.4)';
    vctx.fillText('tap a sound to begin', 12, H / 2);
    return;
  }
  _analyser.getByteFrequencyData(freqData);
  // low-end weight is the grim signature — show the bottom ~half of the spectrum
  const bins = Math.floor(freqData.length * 0.5);
  const bw = W / bins;
  for (let i = 0; i < bins; i++) {
    const v = freqData[i] / 255;
    const h = v * H;
    const lit = 0.4 + v * 0.6;
    vctx.fillStyle = `rgba(255,${Math.round(196 + 30 * v)},${Math.round(99 + 60 * v)},${lit.toFixed(2)})`;
    vctx.fillRect(i * bw, H - h, Math.max(1, bw - 0.5), h);
  }
}

// ════════════════════════ boot + controls ════════════════════════
let bed = null;
function boot() {
  canvas = document.getElementById('scope');
  canvas.width = 360;
  canvas.height = 150;
  vctx = canvas.getContext('2d');
  vctx.font = '12px ui-monospace, monospace';
  freqData = new Uint8Array(512);
  wire();
  drawScope();
}

function wire() {
  const trig = {
    weapon: playWeapon,
    impact: playImpact,
    tick: playTick,
    confirm: playConfirm,
    deny: playDeny,
    alert: playAlert,
  };
  for (const [id, fn] of Object.entries(trig)) {
    const el = document.getElementById(id);
    if (el) el.onclick = () => fn();
  }
  document.getElementById('bed').onclick = (e) => {
    if (bed) {
      bed.stop();
      bed = null;
      e.target.classList.remove('on');
      e.target.textContent = 'AMBIENT BED';
    } else {
      resume();
      bed = startBed();
      e.target.classList.add('on');
      e.target.textContent = 'BED: ON';
    }
  };
  document.getElementById('copy').onclick = () => {
    navigator.clipboard.writeText(JSON.stringify(TUNE, null, 2));
    const b = document.getElementById('copy');
    const o = b.textContent;
    b.textContent = 'COPIED ✓';
    setTimeout(() => (b.textContent = o), 1100);
  };

  const panel = document.getElementById('sliders');
  const groups = {
    MASTER: ['volume'],
    'AMBIENT BED': ['bedVol', 'subFreq', 'padInterval', 'windAmount', 'groanRate', 'danger'],
    WEAPON: ['wpnVol', 'wpnSubDrop', 'wpnMetal', 'wpnGrit'],
    IMPACT: ['impVol', 'impThud', 'impRing'],
    UI: ['uiVol', 'uiPitch'],
    ALERT: ['alertVol', 'alertPulses'],
  };
  const ranges = {
    volume: [0, 1, 0.05],
    bedVol: [0, 1.5, 0.05], subFreq: [30, 70, 1], padInterval: [1, 12, 1], windAmount: [0, 2, 0.05], groanRate: [0, 3, 0.1], danger: [0, 1, 0.02],
    wpnVol: [0, 1.5, 0.05], wpnSubDrop: [0.3, 2, 0.05], wpnMetal: [0, 3, 0.05], wpnGrit: [0, 2, 0.05],
    impVol: [0, 1.5, 0.05], impThud: [0, 2, 0.05], impRing: [0, 2, 0.05],
    uiVol: [0, 1.5, 0.05], uiPitch: [0.5, 2, 0.05],
    alertVol: [0, 1.5, 0.05], alertPulses: [1, 6, 1],
  };
  for (const [title, keys] of Object.entries(groups)) {
    const h = document.createElement('div');
    h.className = 'grp';
    h.textContent = title;
    panel.appendChild(h);
    for (const key of keys) {
      const [min, max, step] = ranges[key];
      const row = document.createElement('label');
      row.className = 'sl';
      const name = document.createElement('span');
      name.textContent = key;
      const val = document.createElement('b');
      val.textContent = TUNE[key];
      const input = document.createElement('input');
      input.type = 'range';
      input.min = min;
      input.max = max;
      input.step = step;
      input.value = TUNE[key];
      input.oninput = () => {
        TUNE[key] = parseFloat(input.value);
        val.textContent = TUNE[key];
        if (key === 'volume' && _master) _master.gain.value = TUNE.volume;
        if (key === 'danger' && bed) bed.setDanger(TUNE.danger);
      };
      row.appendChild(name);
      row.appendChild(val);
      row.appendChild(input);
      panel.appendChild(row);
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
