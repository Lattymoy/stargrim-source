// ─────────────────────────────────────────────────────────────
// Binary star (cosmetic interacting pair)
//
// Composes two renderStar discs side by side: a larger donor and a
// smaller, denser accretor. A curved mass-transfer stream of donor
// plasma flows across the gap into the accretor (Roche overflow), bent
// by orbital motion, with bright clumps that travel along it on the
// time clock so the matter visibly feeds, plus an accretion hotspot
// where it lands. Purely cosmetic - deterministic from seed.
//
// Returns a square canvas so it drops into the same draw path as a
// single body. See [[Celestial Bodies]]. Browser-only.
// ─────────────────────────────────────────────────────────────

import { renderStar, STAR_TUNING } from './star.js';
import { STAR_RAMP_RGB } from './palette.js';
import { fbm } from './noise.js';

let _canvas = null;
let _ctx = null;
function ensureCanvas() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    _ctx = /** @type {CanvasRenderingContext2D} */ (_canvas.getContext('2d'));
  }
  return _ctx;
}

function setPx(ctx, x, y, c) {
  ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

/**
 * Render a cosmetic interacting binary.
 * @param {object} spec
 * @param {string} [spec.donorClass]  bloated donor class (default red_giant)
 * @param {string} [spec.accClass]    dense accretor class (default white_dwarf)
 * @param {number} spec.seed
 * @param {number} [spec.rotation]
 * @param {number} [spec.time]
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderBinary(spec) {
  const donorClass = spec.donorClass || 'red_giant';
  const accClass = spec.accClass || 'white_dwarf';
  const seed = spec.seed >>> 0;
  const time = spec.time || 0;
  const rotation = spec.rotation || 0;

  const N0 = Math.round(STAR_TUNING.NATIVE);
  const BN = Math.round(N0 * 2.4);
  const ctx = ensureCanvas();
  _canvas.width = BN;
  _canvas.height = BN;
  ctx.clearRect(0, 0, BN, BN);
  ctx.imageSmoothingEnabled = false;

  const cxB = BN / 2;
  const midY = BN / 2;
  const sep = BN * 0.44;
  const donorX = cxB - sep / 2;
  const accX = cxB + sep / 2;

  // donor (full size)
  const d = renderStar({ classId: donorClass, seed, rotation, time });
  const donorR = d.surfaceR;
  ctx.drawImage(d.canvas, Math.round(donorX - N0 / 2), Math.round(midY - N0 / 2));

  // accretor (small + dense), rendered at reduced native for crisp pixels
  const accNative = Math.round(N0 * 0.62);
  const ac = renderStar({
    classId: accClass,
    seed: seed ^ 0x9a55,
    rotation: rotation * 1.7,
    time,
    tuning: { ...STAR_TUNING, NATIVE: accNative },
  });
  const ramp = STAR_RAMP_RGB[donorClass] || STAR_RAMP_RGB.yellow_dwarf;

  // ── accretion disk: donor material collected into a tilted ring around the
  // accretor, with a bright arc of matter orbiting on the time clock. Drawn
  // before the star so the accretor caps the disk's inner edge. ──
  const diskRx = accNative * 1.05;
  const diskRy = accNative * 0.42;
  const spin = time * 1.7;
  const GL = STAR_TUNING.GRAN_LO;
  const GO = STAR_TUNING.GRAN_OCT;
  for (let a = 0; a < Math.PI * 2; a += 0.04) {
    for (let band = 0; band < 5; band++) {
      const rr = 0.5 + band * 0.13;
      const dxp = accX + Math.cos(a) * diskRx * rr;
      const dyp = midY + Math.sin(a) * diskRy * rr;
      // same plasma as the body: granulation in disk coords, density shaded
      const gv = fbm(a * 3.4, rr * 6 + spin * 0.3, seed ^ 0x5d1, GO);
      const orbit = 0.5 + 0.5 * Math.sin(a * 2 - spin); // bright arc orbiting
      const radial = 1 - (rr - 0.5) / 0.62; // hotter inner, cooler outer
      const dens = (0.4 + 0.6 * orbit) * (0.45 + 0.55 * radial);
      const b = dens * (GL + (1 - GL) * gv);
      if (b < 0.2) continue; // granular edge
      setPx(ctx, dxp, dyp, ramp[Math.max(1, Math.min(5, Math.round(b * 5)))]);
    }
  }

  ctx.drawImage(ac.canvas, Math.round(accX - accNative / 2), Math.round(midY - accNative / 2));

  // ── mass-transfer stream: donor inner edge -> near edge of the disk. A crisp
  // ribbon (hot core line + cooler edge pixels) with bright knots travelling
  // along it on the time clock - the matter visibly feeding across. ──
  const sx = donorX + donorR * 0.6;
  const sy = midY;
  const ex = accX - diskRx * 0.7;
  const ey = midY - diskRy * 0.6;
  const ctrlX = (sx + ex) / 2;
  const ctrlY = midY - BN * 0.07; // gentle orbital arc up and over
  const segs = 60;
  let px = sx;
  let py = sy;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const omu = 1 - u;
    const bx = omu * omu * sx + 2 * omu * u * ctrlX + u * u * ex;
    const by = omu * omu * sy + 2 * omu * u * ctrlY + u * u * ey;
    const tx = bx - px;
    const ty = by - py;
    const tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl;
    const ny = tx / tl;
    px = bx;
    py = by;
    // travelling clumps of matter (dense + hot) moving toward the accretor
    const knot = Math.sin(u * 16 - time * 6);
    const halfW = knot > 0.4 ? 2 : 1;
    for (let w = -halfW; w <= halfW; w++) {
      const ad = Math.abs(w);
      // same plasma as the body: granulation + density through the ramp
      const gv = fbm(u * 11 + 3, w * 0.8, seed ^ 0x2aa, GO);
      const cross = 1 - ad / (halfW + 0.7);
      const dens = cross * (0.5 + 0.5 * Math.max(0, knot));
      const b = dens * (GL + (1 - GL) * gv) + (knot > 0.4 ? 0.22 : 0);
      if (b < 0.2) continue;
      setPx(ctx, bx + nx * w, by + ny * w, ramp[Math.max(1, Math.min(5, Math.round(b * 5)))]);
    }
  }

  // accretion hotspot where the stream lands on the disk
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      if (ox * ox + oy * oy > 4) continue;
      setPx(ctx, ex + ox, ey + oy, ox * ox + oy * oy === 0 ? ramp[5] : ramp[4]);
    }
  }

  return { canvas: _canvas, N: BN, surfaceR: donorR };
}
