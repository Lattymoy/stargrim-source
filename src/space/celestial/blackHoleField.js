// Cinematic in-system black hole — a software-rendered, gravitationally-lensed
// tilted accretion disk (relativistic Doppler beaming, far side bent up over the
// void = the Gargantua halo), a double photon ring, orbiting hot-spot flares,
// HDR bloom + a warm heat-haze. Drawn live each frame into the system view at
// the central body's screen position; the surrounding starfield is lensed by the
// scene (lensBackgroundPoint). The galaxy-MAP core marker still uses the
// blackHole.js sprite — this is the descend (in-system) view only.
//
// The look is ported verbatim from prototypes/black-hole-system.html (Mac's eye
// is the spec; the approved tuning is frozen into the constants below).

const TILT = 68; // disk inclination (deg) — near edge-on for the over-the-top wrap
const SPIN = 0.9; // disk rotation speed (its own visual; independent of orbits)
const DOPPLER = 1.0; // relativistic beaming asymmetry (approaching side blazes)
const GLOW = 1.3; // disk emission strength
const LENS = 1.2; // gravitational bend (disk halo + photon-ring gather + bg stars)
const RING = 2.5; // photon-ring intensity
const BLOOM = 0.8; // HDR bloom amount
const DISK_IN = 1.28; // disk inner radius (in void-radius units)
const DISK_OUT = 4.7; // disk outer radius
const EXTENT = 5.7; // buffer half-extent (void-radius units) — covers disk + halo
const NSAMP = 9000; // disk point samples (bilinear-splatted, so this stays smooth)
const EXP = 1.15; // tonemap exposure
const TAU = 6.2831853;

// ── fixed disk sample set (seeded once; in void-radius units, so one set fits
//    any hole size). rho (void-R units), phi0, turbulence seed. ──
let _samples = null;

// Photon-ring geometry, stride 3: [cos(a), sin(a), doppler]. The ring angles +
// Doppler asymmetry are time-independent, so precompute them once; the per-frame
// loop only applies the radius (zoom) and the time shimmer.
const RING_N = 720;
let _ring = null;
function getRing() {
  if (_ring) return _ring;
  const a = new Float32Array(RING_N * 3);
  for (let i = 0; i < RING_N; i++) {
    const ang = (i / RING_N) * TAU;
    a[i * 3] = Math.cos(ang);
    a[i * 3 + 1] = Math.sin(ang);
    a[i * 3 + 2] = 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(ang - Math.PI));
  }
  _ring = a;
  return a;
}
function mkRnd(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Per-sample data, stride 8: [rhoU, phi0, spinRate, speed, radial, hot,
// spiralPhase, turbPhase]. Everything that depends only on the sample (not on
// time) is precomputed ONCE here so the per-frame disk loop does no pow/exp/log.
const SAMP_STRIDE = 8;
function getSamples() {
  if (_samples) return _samples;
  const r = mkRnd(0x51ed);
  const a = new Float32Array(NSAMP * SAMP_STRIDE);
  const span = DISK_OUT - DISK_IN;
  for (let i = 0; i < NSAMP; i++) {
    const o = i * SAMP_STRIDE;
    // r() call order preserved (rhoU, phi0, tw) so the disk is byte-identical
    const rhoU = DISK_IN + span * Math.pow(r(), 1.7);
    const phi0 = r() * TAU;
    const tw = r();
    const tt = (rhoU - DISK_IN) / span;
    a[o] = rhoU;
    a[o + 1] = phi0;
    a[o + 2] = SPIN * 1.7 * Math.pow(rhoU, -1.5); // spinRate (phi = phi0 + time*spinRate)
    a[o + 3] = Math.min(0.86, 0.5 * DOPPLER * Math.pow(rhoU, -0.5) * 1.7); // beaming speed
    a[o + 4] = Math.pow(1 - tt, 1.5) + 0.3 * Math.exp(-tt * 9); // radial falloff
    a[o + 5] = 1 - tt; // hot (colour temperature)
    a[o + 6] = -Math.log(rhoU) * 5.5 + tw * TAU; // spiral phase constant
    a[o + 7] = tw * 41.7 + rhoU * 2.3; // turbulence phase constant
  }
  _samples = a;
  return a;
}

// ── reusable buffers (one hole drawn per frame; resized on void-size change) ──
let _acc = null,
  _side = 0,
  _tmp = null,
  _tctx = null,
  _tid = null,
  _bloom = null,
  _bctx = null;
function ensureBufs(side) {
  if (side === _side) return;
  _side = side;
  _acc = new Float32Array(side * side * 3);
  _tmp = document.createElement('canvas');
  _tmp.width = side;
  _tmp.height = side;
  _tctx = _tmp.getContext('2d');
  _tid = _tctx.createImageData(side, side);
  const bs = Math.max(1, Math.round(side / 4));
  _bloom = document.createElement('canvas');
  _bloom.width = bs;
  _bloom.height = bs;
  _bctx = _bloom.getContext('2d');
  _bctx.imageSmoothingEnabled = true;
}

/**
 * Draw the black hole centered at screen (cx, cy) with event-horizon radius
 * `voidR` (screen px). `time` (seconds) drives disk rotation + flares.
 * Composites onto whatever is already on the context (the void occludes; the
 * disk/ring/flares/bloom/haze add light).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} cx
 * @param {number} cy
 * @param {number} voidR
 * @param {number} time
 */
export function renderBlackHoleField(ctx, cx, cy, voidR, time, opts) {
  if (!(voidR > 1) || typeof document === 'undefined') return;
  // diskless: draw just the void + photon ring (no accretion disc / flares / heat-haze),
  // so the galaxy-map core reads as a clean dark sphere + ring that blends into the
  // galaxy. The in-system core (vesselScene) passes nothing here -> full field, unchanged.
  const diskless = !!(opts && opts.diskless);
  const side = Math.max(64, Math.min(360, Math.round(2 * EXTENT * voidR)));
  ensureBufs(side);
  const acc = _acc;
  acc.fill(0);
  const BW = side,
    BH = side,
    c = side / 2;
  const RH = side / (2 * EXTENT); // void radius in buffer px (constant of EXTENT)
  const lensK = LENS * RH;

  // bilinear splat into the accumulation buffer (smooth plasma, not dots)
  const splat = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= BW - 1 || y >= BH - 1) return;
    const xi = x | 0,
      yi = y | 0,
      fx = x - xi,
      fy = y - yi;
    const w00 = (1 - fx) * (1 - fy),
      w10 = fx * (1 - fy),
      w01 = (1 - fx) * fy,
      w11 = fx * fy;
    let j = (yi * BW + xi) * 3;
    acc[j] += r * w00;
    acc[j + 1] += g * w00;
    acc[j + 2] += b * w00;
    acc[j + 3] += r * w10;
    acc[j + 4] += g * w10;
    acc[j + 5] += b * w10;
    j = ((yi + 1) * BW + xi) * 3;
    acc[j] += r * w01;
    acc[j + 1] += g * w01;
    acc[j + 2] += b * w01;
    acc[j + 3] += r * w11;
    acc[j + 4] += g * w11;
    acc[j + 5] += b * w11;
  };

  const incl = (TILT * Math.PI) / 180;
  const sinI = Math.sin(incl),
    cosI = Math.cos(incl);
  const samp = getSamples();

  // ── gravitationally lensed accretion disk ──
  const S = SAMP_STRIDE;
  for (let i = 0; !diskless && i < NSAMP; i++) {
    const o = i * S;
    const rhoU = samp[o],
      phi0 = samp[o + 1],
      spinRate = samp[o + 2],
      speed = samp[o + 3],
      radial = samp[o + 4],
      hot = samp[o + 5],
      spiralPhase = samp[o + 6],
      turbPhase = samp[o + 7];
    const rho = rhoU * RH;
    const phi = phi0 + time * spinRate;
    const cs = Math.cos(phi),
      sn = Math.sin(phi);
    let sx = rho * cs;
    const zz = rho * sn;
    let sy = -zz * cosI;
    const depth = zz * sinI;
    let b = Math.sqrt(sx * sx + sy * sy) + 1e-3;
    const sc = Math.sqrt(b * b + lensK * lensK) / b;
    sx *= sc;
    sy *= sc;
    b *= sc;
    if (depth > 0 && b < RH * 1.04) continue; // far side hidden behind the shadow
    const los = speed * -cs;
    const delta = 1 / (1 - los + 1e-2);
    const dc = delta < 0.05 ? 0.05 : delta;
    const beam = dc * dc * dc;
    const spiral = 0.5 + 0.5 * Math.sin(phi * 2 + spiralPhase);
    const turb = 0.45 + 0.55 * Math.abs(Math.sin(turbPhase + time * 1.7));
    const emit = radial * (0.5 + 0.5 * spiral) * turb * beam * GLOW * 1.3;
    const cr = 1.0 - los * 0.25,
      cg = 0.32 + 0.6 * hot + los * 0.05,
      cb = 0.1 + 0.85 * hot * hot + los * 0.5;
    splat(c + sx, c + sy, cr * emit, cg * emit, cb * emit);
  }

  // ── orbiting hot-spot flares (infalling matter) ──
  for (let h = 0; !diskless && h < 3; h++) {
    const hrho = 1.55 + h * 0.85;
    const phi = h * 2.1 + time * SPIN * 1.7 * Math.pow(hrho, -1.5);
    const cs = Math.cos(phi),
      sn = Math.sin(phi);
    let sx = hrho * RH * cs;
    const zz = hrho * RH * sn;
    let sy = -zz * cosI;
    const depth = zz * sinI;
    let b = Math.hypot(sx, sy) + 1e-3;
    const sc = Math.sqrt(b * b + lensK * lensK) / b;
    sx *= sc;
    sy *= sc;
    b *= sc;
    if (depth > 0 && b < RH * 1.04) continue;
    const speed = Math.min(0.86, 0.5 * DOPPLER * Math.pow(hrho, -0.5) * 1.7);
    const los = speed * -cs;
    const delta = 1 / (1 - los + 1e-2);
    const beam = Math.pow(delta < 0.05 ? 0.05 : delta, 3);
    const bri = beam * (0.55 + 0.45 * Math.sin(time * 3.3 + h * 2)) * GLOW * 2.0;
    const R = Math.max(3, RH * 0.18);
    for (let oy = -R; oy <= R; oy++)
      for (let ox = -R; ox <= R; ox++) {
        const d2 = ox * ox + oy * oy;
        if (d2 > R * R) continue;
        const w = Math.exp(-d2 / (R * 0.8)) * bri * 0.12;
        splat(c + sx + ox, c + sy + oy, w, w * (0.72 + 0.22 * los), w * (0.42 + 0.5 * los + 0.25));
      }
  }

  // ── photon ring (bright primary + faint inner echo), Doppler-asymmetric ──
  const ring = getRing();
  for (let i = 0; i < RING_N; i++) {
    const ca = ring[i * 3],
      sa = ring[i * 3 + 1],
      dop = ring[i * 3 + 2];
    const v = RING * 0.42 * dop * (0.9 + 0.1 * Math.sin(i * 2.3 + time * 5));
    splat(c + RH * 1.04 * ca, c + RH * 1.04 * sa, v, v * 0.97, v * 0.92);
    splat(c + RH * 1.0 * ca, c + RH * 1.0 * sa, v * 0.4, v * 0.4, v * 0.38);
  }

  // ── tonemap accumulation → temp canvas ──
  const d8 = _tid.data;
  for (let i = 0, p = 0; i < BW * BH; i++, p += 4) {
    const j = i * 3;
    const r = acc[j] * EXP,
      g = acc[j + 1] * EXP,
      bb = acc[j + 2] * EXP;
    d8[p] = 255 * (r / (r + 1));
    d8[p + 1] = 255 * (g / (g + 1));
    d8[p + 2] = 255 * (bb / (bb + 1));
    d8[p + 3] = 255;
  }
  _tctx.putImageData(_tid, 0, 0);

  // ── composite onto the scene ──
  const screenSide = 2 * EXTENT * voidR;
  const ox = cx - screenSide / 2,
    oy = cy - screenSide / 2;
  ctx.save();

  // the void: opaque black disc (occludes bodies / stars behind it)
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.arc(cx, cy, voidR, 0, TAU);
  ctx.fill();

  // disk + ring + flares (additive — the black buffer adds nothing)
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(_tmp, ox, oy, screenSide, screenSide);

  // bloom (downscale → blur on upscale → add)
  if (BLOOM > 0) {
    _bctx.clearRect(0, 0, _bloom.width, _bloom.height);
    _bctx.drawImage(_tmp, 0, 0, _bloom.width, _bloom.height);
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = BLOOM;
    ctx.drawImage(_bloom, ox, oy, screenSide, screenSide);
    ctx.globalAlpha = 1;
  }

  // warm heat-haze (disk's glow; skipped when diskless)
  if (!diskless) {
    const halo = ctx.createRadialGradient(cx, cy, voidR * 0.6, cx, cy, voidR * 7);
    halo.addColorStop(0, 'rgba(255,170,100,0)');
    halo.addColorStop(0.18, 'rgba(255,140,80,0.06)');
    halo.addColorStop(0.5, 'rgba(180,90,160,0.03)');
    halo.addColorStop(1, 'rgba(40,20,60,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(ox, oy, screenSide, screenSide);
  }

  ctx.restore();
}

/**
 * Gravitationally lens a background point (e.g. a backdrop star) around a hole
 * at screen (cx, cy) with event-horizon radius voidR. Returns displaced [x, y].
 * Smooth + bounded (r' = sqrt(r^2 + (k*voidR)^2)): far points barely move; points
 * behind the void are pushed just outside it (none land inside).
 * @returns {[number, number]}
 */
export function lensBackgroundPoint(cx, cy, voidR, x, y) {
  const dx = x - cx,
    dy = y - cy;
  const r = Math.hypot(dx, dy);
  if (r < 0.5) return [x, y];
  const k = LENS * voidR;
  const sc = Math.sqrt(r * r + k * k) / r;
  return [cx + dx * sc, cy + dy * sc];
}
