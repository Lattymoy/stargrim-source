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

let _canvas = null;
let _ctx = null;
function ensureCanvas() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    _ctx = /** @type {CanvasRenderingContext2D} */ (_canvas.getContext('2d'));
  }
  return _ctx;
}

function plotRect(ctx, x, y, c, a) {
  if (a <= 0) return;
  ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1, a / 255).toFixed(3)})`;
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
  const accR = ac.surfaceR;
  ctx.drawImage(ac.canvas, Math.round(accX - accNative / 2), Math.round(midY - accNative / 2));

  // ── mass-transfer stream: donor inner edge -> accretor, curved + flowing ──
  const ramp = STAR_RAMP_RGB[donorClass] || STAR_RAMP_RGB.yellow_dwarf;
  const sx = donorX + donorR * 0.62;
  const sy = midY;
  const ex = accX - accR;
  const ey = midY;
  const bend = BN * 0.1; // orbital curve
  const ctrlX = (sx + ex) / 2;
  const ctrlY = midY + bend;
  const segs = 48;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const omu = 1 - u;
    const bx = omu * omu * sx + 2 * omu * u * ctrlX + u * u * ex;
    const by = omu * omu * sy + 2 * omu * u * ctrlY + u * u * ey;
    // bright clumps travelling toward the accretor (the feeding)
    const flow = 0.4 + 0.6 * Math.max(0, Math.sin(u * 14 - time * 5));
    const taper = 1 - 0.45 * u;
    const aCore = Math.round(60 + 150 * flow);
    plotRect(ctx, bx, by, ramp[4], aCore);
    plotRect(ctx, bx, by - 1, ramp[3], Math.round(aCore * 0.55));
    plotRect(ctx, bx, by + 1, ramp[3], Math.round(aCore * 0.55));
    if (taper > 0.72) plotRect(ctx, bx, by - 2, ramp[2], Math.round(aCore * 0.3));
  }
  // accretion hotspot where the stream lands on the accretor
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      if (ox * ox + oy * oy > 4) continue;
      const fall = ox * ox + oy * oy === 0 ? 1 : 0.5;
      plotRect(ctx, ex + ox, ey + oy, ramp[5], Math.round(150 * fall));
    }
  }

  return { canvas: _canvas, N: BN, surfaceR: donorR };
}
