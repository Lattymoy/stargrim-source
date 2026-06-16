// ─────────────────────────────────────────────────────────────
// Warp Sequence — solo-tune prototype (Stargrim)
//
// Tunes the tier-warp transition choreography in isolation, before any
// runtime integration. The same sequence plays on System<->Galaxy and
// Galaxy<->Universe (Option B: every tier crossing is a discrete warp); the
// only difference is whether the player ship is present.
//
// Beats (each independently tunable):
//   1 IDLE      — the source view (system: star+orbit+ship; galaxy: field)
//   2 CHARGE    — burnT ramps (the LOCKED aft-burn plume builds), hull energy
//                 glow builds, the ship squares up toward the tear vector
//   3 COUNTDOWN — "WARP ENGAGING" then 3 / 2 / 1, pulsing in the Title face
//   4 LAUNCH    — a tear opens ahead; the ship accelerates + recedes into it
//   5 DISTORT   — the SCREEN (world view) distorts (slice displacement + amber
//                 warm/cool split + bloom) cross-fading to the destination
//   6 SETTLE    — distortion eases out, the destination resolves, visor flips
//
// REAL assets (not faked): the mothership (renderVesselInto + the burn
// envelope), the cockpit frame (renderCockpitHud / renderVisorHud), the Title
// + Header display faces. The star-system + galaxy BACKDROPS are credible
// stand-ins for tuning the transition; integration swaps in renderStar /
// renderGalaxy. The tear + distortion are the authored VFX under tune here.
// ─────────────────────────────────────────────────────────────

import {
  PALETTE,
  DEFAULT_CFG,
  renderCockpitHud,
  renderVisorHud,
} from './cockpit-hud.js';
import { renderVesselInto, applyPaint } from '../src/vessel/vessel.js';
import { TITLE, glyphRows as titleRows, glyphWidth as titleW } from './title-font-data.js';
import { HEADER, glyphRows as headerRows, glyphWidth as headerW } from './header-font-data.js';

// render resolution (portrait, mobile-first; CSS scales up, pixelated)
const RW = 360;
const RH = 640;

// ── tuning defaults (every field is slider-bound; COPY TUNING dumps this) ──
const TUNE = {
  // CHARGE
  chargeDur: 1200, // ms the engines spool before the countdown
  burnPeak: 1.0, // plume drive at full charge (0..1.4)
  energyGlow: 0.8, // hull energy-build bloom (0..1.5)
  preShake: 0.6, // screen tremble during charge (0..2 px)
  squareUp: 0.7, // how hard the ship turns to face the tear during charge (0..1)

  // COUNTDOWN
  labelHold: 700, // ms "WARP ENGAGING" holds before the digits
  tick: 600, // ms per digit (3, 2, 1)
  pulseDepth: 0.22, // scale-pulse amount per tick (0..0.5)
  pulseRate: 9, // pulse speed
  labelTier: 'header', // 'header' | 'title' — the face for "WARP ENGAGING"
  labelScale: 3, // px-per-cell for "WARP ENGAGING"
  digitScale: 9, // px-per-cell for the big 3/2/1
  textGlow: 1.0, // amber bloom behind the text (0..2)

  // LAUNCH + TEAR
  tearOpen: 320, // ms for the tear to split fully open
  tearLen: 0.42, // tear length as a fraction of view height (0.1..0.9)
  tearWidth: 26, // tear max half-width at the belly (px)
  tearJag: 0.5, // edge raggedness (0..1)
  tearGlow: 1.1, // tear bloom + light spill (0..2)
  tearCore: 1.0, // white-hot core intensity (0..1.5)
  shipLaunch: 380, // ms for the ship to fly into the tear
  shipRecede: 0.9, // how small the ship shrinks into the tear (0..1)

  // DISTORT
  distortDur: 520, // ms the screen-distortion crossover runs
  distortAmp: 28, // max horizontal slice displacement (px)
  distortRows: 64, // number of horizontal slices (more = finer)
  distortFreq: 7, // vertical wave frequency of the displacement
  chromaSplit: 6, // amber warm/cool split offset at peak (px)
  whiteFlash: 0.7, // bloom-to-white at the crossover peak (0..1)
  rippleChrome: 0, // 0 = chrome stays a steady frame, 1 = chrome ripples too

  // SETTLE
  settleDur: 480, // ms for the destination to resolve clean
};

// ── variant / direction state ──
const STATE = {
  withShip: true, // true = system->galaxy (ship present); false = entering a galaxy
  loop: false,
  phase: 'idle',
  clock: 0, // ms within the current phase
  t: 0, // global seconds (animates backdrops + plume)
  digit: 3, // current countdown digit
};

// ── canvases ──
let canvas, ctx;
let worldBuf, worldCtx; // the "screen" / world view (gets distorted)
let destBuf, destCtx; // the destination view, rendered ahead for the crossover
let vbuf, vbctx, vid, vzbuf; // the real-ship raster target (z-buffered)
let shipCached = false; // true once the parked-pose ship frame is rastered (idle reuse)

// ── pixel display-text (amber, scaled, glow) using the real authored faces ──
function faceFor(tier) {
  return tier === 'title'
    ? { map: TITLE, rows: titleRows, w: titleW, cellH: 10 }
    : { map: HEADER, rows: headerRows, w: headerW, cellH: 9 };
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
  let x = Math.round(cx - m.w / 2);
  const y = Math.round(cy - m.h / 2);
  // amber bloom pass (offset blurry copies underneath)
  if (glow > 0) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.14 * glow;
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [0, 0]]) {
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

// ── credible STAND-IN backdrops, BAKED once (see bakeBackdrops). The starfields
// + orbit rings + the whole galaxy field are static, so they're rendered into
// offscreen buffers a single time; the per-frame path blits the buffer and only
// redraws the cheap animated bits (star pulse, planet). This turns ~1700
// fillRects + thousands of Math.sin PER FRAME into one drawImage. ──
let sysBakeBuf, galBakeBuf;

function bakeStarfield(c, W, H, seed, density) {
  for (let i = 0; i < density; i++) {
    const x = pseudo(seed + i * 2.13) * W;
    const y = pseudo(seed + i * 7.71) * H;
    const b = 0.3 + pseudo(seed + i * 3.3) * 0.6;
    c.fillStyle = `rgba(255,238,210,${b.toFixed(3)})`;
    c.fillRect(x, y, 1, 1);
  }
}

function bakeBackdrops(W, H) {
  // system: starfield + orbit rings (static layers only)
  sysBakeBuf = document.createElement('canvas');
  sysBakeBuf.width = W;
  sysBakeBuf.height = H;
  const s = sysBakeBuf.getContext('2d');
  s.fillStyle = '#05060c';
  s.fillRect(0, 0, W, H);
  bakeStarfield(s, W, H, 11, 130);
  s.strokeStyle = 'rgba(170,116,52,0.28)';
  s.lineWidth = 1;
  for (const rr of [70, 116, 168]) {
    s.beginPath();
    s.ellipse(W * 0.5, H * 0.42, rr, rr * 0.86, 0, 0, Math.PI * 2);
    s.stroke();
  }

  // galaxy: the entire field + core (fully static)
  galBakeBuf = document.createElement('canvas');
  galBakeBuf.width = W;
  galBakeBuf.height = H;
  const g = galBakeBuf.getContext('2d');
  g.fillStyle = '#04040a';
  g.fillRect(0, 0, W, H);
  bakeStarfield(g, W, H, 91, 90);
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

function drawStarSystem(c, W, H) {
  c.drawImage(sysBakeBuf, 0, 0);
  const sx = W * 0.5;
  const sy = H * 0.42;
  // animated star pulse + planet (cheap, per-frame on top of the bake)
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

// ── the tear: a jagged almond rift that splits open, white-hot core + amber spill ──
function drawTear(c, cx, cy, angle, openK, scale) {
  if (openK <= 0) return;
  const len = TUNE.tearLen * RH * openK * scale;
  const wid = TUNE.tearWidth * openK * scale;
  c.save();
  c.translate(cx, cy);
  c.rotate(angle);
  // outer amber glow spill
  const gg = c.createRadialGradient(0, 0, 0, 0, 0, len * 0.7);
  gg.addColorStop(0, `rgba(255,213,132,${(0.5 * TUNE.tearGlow).toFixed(3)})`);
  gg.addColorStop(1, 'rgba(255,196,99,0)');
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = gg;
  c.beginPath();
  c.ellipse(0, 0, wid * 2.4, len * 0.62, 0, 0, Math.PI * 2);
  c.fill();
  // the rift body — a jagged lens
  c.globalCompositeOperation = 'source-over';
  c.beginPath();
  const segs = 14;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const yy = (u - 0.5) * len;
    const belly = Math.cos((u - 0.5) * Math.PI);
    const jag = (pseudo(i * 3.1 + 0.5) - 0.5) * TUNE.tearJag * wid;
    const xx = belly * wid + jag;
    if (i === 0) c.moveTo(xx, yy);
    else c.lineTo(xx, yy);
  }
  for (let i = segs; i >= 0; i--) {
    const u = i / segs;
    const yy = (u - 0.5) * len;
    const belly = Math.cos((u - 0.5) * Math.PI);
    const jag = (pseudo(i * 3.1 + 9.5) - 0.5) * TUNE.tearJag * wid;
    const xx = -belly * wid + jag;
    c.lineTo(xx, yy);
  }
  c.closePath();
  const lg = c.createLinearGradient(-wid, 0, wid, 0);
  lg.addColorStop(0, 'rgba(255,196,99,0.0)');
  lg.addColorStop(0.5, `rgba(255,250,235,${(0.95 * TUNE.tearCore).toFixed(3)})`);
  lg.addColorStop(1, 'rgba(255,196,99,0.0)');
  c.fillStyle = lg;
  c.fill();
  // white-hot centreline
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = `rgba(255,255,255,${(0.9 * TUNE.tearCore).toFixed(3)})`;
  c.fillRect(-1.5, -len / 2, 3, len);
  c.restore();
}

// ── the screen distortion: per-row slice displacement (direct strip draws) +
// a cheap whole-image amber warm/cool split. No per-row canvas round-trips
// (the old path did ~8 canvas ops PER ROW; this is ~rows + 4 total). ──
function drawDistorted(c, src, W, H, k) {
  const rows = Math.max(8, TUNE.distortRows | 0);
  const sh = H / rows;
  const amp = TUNE.distortAmp * Math.sin(Math.PI * k); // peaks mid-crossover
  const split = TUNE.chromaSplit * Math.sin(Math.PI * k);
  // base: displaced horizontal strips, drawn directly
  for (let i = 0; i < rows; i++) {
    const sy = i * sh;
    const phase = (i / rows) * Math.PI * 2 * TUNE.distortFreq + STATE.t * 6;
    const dx = Math.sin(phase) * amp + (pseudo(i * 2.7 + k * 3) - 0.5) * amp * 0.6;
    c.drawImage(src, 0, sy, W, sh, dx, sy, W, sh);
  }
  // amber warm/cool split: two pre-tinted whole-image passes, offset (cheap)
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
  // bloom-to-white at the peak
  const flash = TUNE.whiteFlash * Math.sin(Math.PI * k);
  if (flash > 0.01) {
    c.save();
    c.globalAlpha = flash;
    c.fillStyle = '#fff3e0';
    c.fillRect(0, 0, W, H);
    c.restore();
  }
}

// two reusable whole-canvas tint buffers (slot 0 = warm, slot 1 = cool)
const tintBufs = [];
function tintWhole(src, W, H, tint, slot) {
  let b = tintBufs[slot];
  if (!b) {
    const cv = document.createElement('canvas');
    b = tintBufs[slot] = { cv, cx: cv.getContext('2d') };
  }
  if (b.cv.width !== W || b.cv.height !== H) {
    b.cv.width = W;
    b.cv.height = H;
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

// ── the real mothership, rasterized into the z-buffered target ──
// Re-rastering the full software 3D model + clearing the ~1.1M-element buffers
// every frame is the single heaviest op. The ship only changes while a beat is
// animating (charge/countdown/launch); in idle the pose is fixed, so we raster
// ONCE and reuse the cached buffer (shipCached is reset on entering idle / on a
// variant flip so the parked frame re-renders fresh exactly once).
function drawShip(c, W, H, cx, cy, scale, headingRad, burnT) {
  if (!vbuf) {
    vbuf = document.createElement('canvas');
    vbuf.width = W;
    vbuf.height = H;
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
      {
        yawRad: 0,
        headingRad,
        pitchRad: 0.26,
        scale,
        sunAngleDeg: 50,
        cx,
        cy,
      },
      STATE.t,
      burnT,
    );
    shipCached = true;
  }
  c.drawImage(vbuf, 0, 0);
}

// ── render one composite frame for the current phase ──
function renderFrame() {
  const W = RW;
  const H = RH;
  const src = STATE.withShip ? 'system' : 'galaxy';
  const dst = STATE.withShip ? 'galaxy' : 'system';

  // 1) build the WORLD view into worldBuf (this is the "screen" that distorts)
  if (src === 'system') drawStarSystem(worldCtx, W, H);
  else drawGalaxy(worldCtx, W, H);

  const sysCx = W * 0.5;
  const sysCy = H * 0.42;
  // ship lives between the star and the bottom; warp vector points downward
  // (out of the system); the tear opens along that vector ahead of the ship.
  const warpAngle = Math.PI / 2; // travel = +Y (down-screen)
  let shipCx = W * 0.5;
  let shipCy = H * 0.66;
  let shipScale = 0.17;
  let burnT = 0;
  let tearK = 0;
  let phaseTrem = 0;

  if (STATE.phase === 'charge') {
    const k = clamp01(STATE.clock / TUNE.chargeDur);
    burnT = ease(k) * TUNE.burnPeak;
    phaseTrem = TUNE.preShake * k;
  } else if (STATE.phase === 'countdown') {
    burnT = TUNE.burnPeak;
    phaseTrem = TUNE.preShake * 0.6;
  } else if (STATE.phase === 'launch') {
    const k = clamp01(STATE.clock / TUNE.shipLaunch);
    tearK = clamp01(STATE.clock / TUNE.tearOpen);
    burnT = TUNE.burnPeak * (1 + 0.4 * k);
    // the ship flies toward the tear belly and recedes into it
    const tearCy = shipCy - 4; // tear opens just ahead (overlapping the ship)
    shipCy = lerp(shipCy, tearCy, ease(k));
    shipScale = 0.17 * (1 - TUNE.shipRecede * ease(k));
    phaseTrem = TUNE.preShake * 0.8 * (1 - k);
  } else if (STATE.phase === 'distort' || STATE.phase === 'settle') {
    // ship is gone (through the tear); the screen itself takes over
    burnT = 0;
  }

  // draw the ship + tear into the WORLD buffer so they distort with the view
  if (STATE.withShip && (STATE.phase === 'idle' || STATE.phase === 'charge' || STATE.phase === 'countdown' || STATE.phase === 'launch')) {
    const heading = warpAngle - Math.PI / 2; // model nose (+Y) onto travel
    // energy-build glow on the hull during charge/countdown
    if (burnT > 0 && TUNE.energyGlow > 0 && STATE.phase !== 'launch') {
      worldCtx.save();
      worldCtx.globalCompositeOperation = 'lighter';
      const eg = worldCtx.createRadialGradient(shipCx, shipCy, 0, shipCx, shipCy, 46);
      const a = 0.22 * TUNE.energyGlow * burnT * (0.8 + 0.2 * Math.sin(STATE.t * 12));
      eg.addColorStop(0, `rgba(255,213,132,${a.toFixed(3)})`);
      eg.addColorStop(1, 'rgba(255,196,99,0)');
      worldCtx.fillStyle = eg;
      worldCtx.beginPath();
      worldCtx.arc(shipCx, shipCy, 46, 0, Math.PI * 2);
      worldCtx.fill();
      worldCtx.restore();
    }
    if (tearK > 0) drawTear(worldCtx, shipCx, shipCy - 4, warpAngle, tearK, 1);
    drawShip(worldCtx, W, H, shipCx, shipCy, shipScale, heading, burnT);
  } else if (!STATE.withShip && (STATE.phase === 'launch')) {
    // entering a galaxy: no ship — the tear opens centre-screen as a pure rift
    if (tearK > 0) drawTear(worldCtx, W * 0.5, H * 0.46, 0, tearK, 1.25);
  }

  // prepare the DESTINATION buffer for the crossover
  if (STATE.phase === 'distort' || STATE.phase === 'settle') {
    if (dst === 'system') drawStarSystem(destCtx, W, H);
    else drawGalaxy(destCtx, W, H);
  }

  // 2) blit world -> screen, with distortion + crossover during the warp-through
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const trem = phaseTrem ? (Math.random() - 0.5) * phaseTrem * 2 : 0;
  ctx.save();
  ctx.translate(trem, trem * 0.4);

  if (STATE.phase === 'distort') {
    const k = clamp01(STATE.clock / TUNE.distortDur);
    // crossfade source -> destination, both distorted together
    ctx.globalAlpha = 1;
    drawDistorted(ctx, worldBuf, W, H, k);
    ctx.globalAlpha = Math.pow(k, 1.4);
    drawDistorted(ctx, destBuf, W, H, k);
    ctx.globalAlpha = 1;
  } else if (STATE.phase === 'settle') {
    const k = clamp01(STATE.clock / TUNE.settleDur);
    ctx.drawImage(destBuf, 0, 0);
    // a last easing shimmer
    if (k < 1) drawDistorted(ctx, destBuf, W, H, (1 - k) * 0.4);
  } else {
    ctx.drawImage(worldBuf, 0, 0);
  }
  ctx.restore();

  // 3) cockpit chrome — a steady frame on top (optionally rippled)
  const cfg = DEFAULT_CFG.mobile;
  const onGalaxy =
    (STATE.withShip && (STATE.phase === 'distort' || STATE.phase === 'settle')) ||
    (!STATE.withShip && STATE.phase === 'idle');
  const loc = onGalaxy
    ? { icon: 'galaxy', name: 'PERSEUS REACH', sub: 'UNCHARTED' }
    : { icon: 'system', name: 'KEPLER-442', sub: 'ALLIANCE SPACE' };
  const hudState = { active: null, context: STATE.withShip ? 'orbit_star' : 'galaxy' };
  renderVisorHud(ctx, W, H, cfg, loc);
  renderCockpitHud(ctx, W, H, cfg, hudState);

  // 4) countdown overlay (drawn over chrome, in the real Title/Header faces)
  if (STATE.phase === 'countdown') {
    drawCountdownOverlay(ctx, W, H);
  }

  void sysCx;
  void sysCy;
}

function drawCountdownOverlay(c, W, H) {
  const cx = W / 2;
  if (STATE.clock < TUNE.labelHold) {
    // "WARP ENGAGING" intro
    const k = clamp01(STATE.clock / 180);
    c.save();
    c.globalAlpha = k;
    drawDisplay(c, 'WARP ENGAGING', cx, H * 0.32, {
      tier: TUNE.labelTier,
      scale: TUNE.labelScale,
      color: PALETTE.accentBright,
      glow: TUNE.textGlow,
    });
    c.restore();
    return;
  }
  // the big pulsing digit
  const into = STATE.clock - TUNE.labelHold;
  const idx = Math.floor(into / TUNE.tick);
  const digit = 3 - idx;
  if (digit < 1) return;
  STATE.digit = digit;
  const local = (into % TUNE.tick) / TUNE.tick; // 0..1 within this digit
  const pop = 1 + TUNE.pulseDepth * Math.exp(-local * 6) * Math.cos(local * TUNE.pulseRate); // snap-in pulse
  const fade = local < 0.85 ? 1 : 1 - (local - 0.85) / 0.15;
  c.save();
  c.globalAlpha = fade;
  // keep the WARP ENGAGING label small up top through the count
  drawDisplay(c, 'WARP ENGAGING', cx, H * 0.26, {
    tier: TUNE.labelTier,
    scale: Math.max(2, TUNE.labelScale - 1),
    color: PALETTE.accent,
    glow: TUNE.textGlow * 0.5,
  });
  drawDisplay(c, String(digit), cx, H * 0.46, {
    tier: 'title',
    scale: TUNE.digitScale * pop,
    color: PALETTE.labelActive,
    glow: TUNE.textGlow,
  });
  c.restore();
}

// ── phase machine ──
const SEQUENCE = ['charge', 'countdown', 'launch', 'distort', 'settle'];
function phaseDur(p) {
  switch (p) {
    case 'charge':
      return TUNE.chargeDur;
    case 'countdown':
      return TUNE.labelHold + TUNE.tick * 3;
    case 'launch':
      return Math.max(TUNE.shipLaunch, TUNE.tearOpen);
    case 'distort':
      return TUNE.distortDur;
    case 'settle':
      return TUNE.settleDur;
    default:
      return 0;
  }
}

function advance(dt) {
  STATE.t += dt / 1000;
  if (STATE.phase === 'idle') return;
  STATE.clock += dt;
  if (STATE.clock >= phaseDur(STATE.phase)) {
    const i = SEQUENCE.indexOf(STATE.phase);
    if (i < SEQUENCE.length - 1) {
      STATE.phase = SEQUENCE[i + 1];
      STATE.clock = 0;
    } else {
      // done
      if (STATE.loop) {
        play();
      } else {
        STATE.phase = 'idle';
        STATE.clock = 0;
        shipCached = false; // re-render the parked ship once on return to idle
        setPlayLabel('PLAY WARP');
      }
    }
  }
}

function play() {
  STATE.phase = 'charge';
  STATE.clock = 0;
  setPlayLabel('WARPING…');
}

// ── helpers ──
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

// ── boot ──
function boot() {
  canvas = document.getElementById('stage');
  canvas.width = RW;
  canvas.height = RH;
  ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  worldBuf = document.createElement('canvas');
  worldBuf.width = RW;
  worldBuf.height = RH;
  worldCtx = worldBuf.getContext('2d');
  destBuf = document.createElement('canvas');
  destBuf.width = RW;
  destBuf.height = RH;
  destCtx = destBuf.getContext('2d');
  applyPaint(0); // BASE coat mothership (seed 0)
  bakeBackdrops(RW, RH); // render the static starfield/galaxy layers ONCE

  wireControls();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(50, now - last);
    last = now;
    advance(dt);
    renderFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// ── controls ──
let playBtn;
function setPlayLabel(s) {
  if (playBtn) playBtn.textContent = s;
}

function wireControls() {
  playBtn = document.getElementById('play');
  playBtn.onclick = () => play();
  document.getElementById('loop').onclick = (e) => {
    STATE.loop = !STATE.loop;
    e.target.classList.toggle('on', STATE.loop);
  };
  document.getElementById('variant').onclick = (e) => {
    STATE.withShip = !STATE.withShip;
    e.target.textContent = STATE.withShip ? 'WITH SHIP (sys→gal)' : 'MINUS SHIP (→galaxy)';
    STATE.phase = 'idle';
    STATE.clock = 0;
    shipCached = false;
    setPlayLabel('PLAY WARP');
  };
  document.getElementById('tier').onclick = (e) => {
    TUNE.labelTier = TUNE.labelTier === 'title' ? 'header' : 'title';
    e.target.textContent = 'LABEL: ' + TUNE.labelTier.toUpperCase();
  };
  document.getElementById('copy').onclick = () => {
    navigator.clipboard.writeText(JSON.stringify(TUNE, null, 2));
    const b = document.getElementById('copy');
    const t = b.textContent;
    b.textContent = 'COPIED ✓';
    setTimeout(() => (b.textContent = t), 1100);
  };

  // build sliders from the TUNE schema
  const panel = document.getElementById('sliders');
  const groups = {
    CHARGE: ['chargeDur', 'burnPeak', 'energyGlow', 'preShake', 'squareUp'],
    COUNTDOWN: ['labelHold', 'tick', 'pulseDepth', 'pulseRate', 'labelScale', 'digitScale', 'textGlow'],
    TEAR: ['tearOpen', 'tearLen', 'tearWidth', 'tearJag', 'tearGlow', 'tearCore', 'shipLaunch', 'shipRecede'],
    DISTORT: ['distortDur', 'distortAmp', 'distortRows', 'distortFreq', 'chromaSplit', 'whiteFlash', 'rippleChrome'],
    SETTLE: ['settleDur'],
  };
  const ranges = {
    chargeDur: [200, 3000, 50], burnPeak: [0, 1.4, 0.02], energyGlow: [0, 1.5, 0.05],
    preShake: [0, 2, 0.05], squareUp: [0, 1, 0.05],
    labelHold: [0, 1600, 50], tick: [200, 1200, 50], pulseDepth: [0, 0.5, 0.01],
    pulseRate: [2, 20, 0.5], labelScale: [1, 6, 1], digitScale: [3, 16, 1], textGlow: [0, 2, 0.05],
    tearOpen: [80, 800, 20], tearLen: [0.1, 0.9, 0.02], tearWidth: [6, 60, 1], tearJag: [0, 1, 0.02],
    tearGlow: [0, 2, 0.05], tearCore: [0, 1.5, 0.05], shipLaunch: [120, 900, 20], shipRecede: [0, 1, 0.02],
    distortDur: [150, 1200, 20], distortAmp: [0, 60, 1], distortRows: [8, 120, 4], distortFreq: [1, 16, 0.5],
    chromaSplit: [0, 20, 0.5], whiteFlash: [0, 1, 0.02], rippleChrome: [0, 1, 1],
    settleDur: [120, 1200, 20],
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
