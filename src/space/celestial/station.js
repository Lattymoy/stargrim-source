// ─────────────────────────────────────────────────────────────
// Station (built structure, IN TUNING)
//
// Not a sphere: a constructed object in the ship art language - a
// metal hull spindle (cylinder-shaded), a habitation ring whose lit
// windows rotate as it spins, solar-panel wings with a grid, a dark
// 1px outline, and blinking nav beacons. Lit from the star
// direction. Seeded variation covers ring style, sizes, window
// count, and beacon color. stationConfig (discrete picks) is pure
// (Node-testable). Browser render. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { hashSeed } from './noise.js';
import { varyTuning } from './vary.js';
import { STATION_HULL_RGB, STATION_PANEL_RGB, STATION_ACCENTS } from './palette.js';

/** Station look (sizes in native px; baseline = center of variation). */
export const STATION_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 64,
  CORE_HW: 6, // core half-width
  CORE_HH: 16, // core half-height
  CORE_R: 4, // core corner radius
  RING_RX: 22, // ring ellipse radii
  RING_RY: 9,
  RING_TH: 0.16, // ring band thickness (normalized)
  PANEL_INNER: 9, // solar panel span from core
  PANEL_OUTER: 28,
  PANEL_HH: 6, // panel half-height
  PANEL_GRID: 4, // panel cell spacing
  WINDOWS: 10, // ring window count
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.3,
};

const STATION_VARY = [
  { key: 'CORE_HW', lo: 4, hi: 9, spread: 0.5 },
  { key: 'CORE_HH', lo: 10, hi: 22, spread: 0.5 },
  { key: 'RING_RX', lo: 16, hi: 26, spread: 0.5 },
  { key: 'RING_RY', lo: 6, hi: 12, spread: 0.5 },
  { key: 'PANEL_OUTER', lo: 20, hi: 30, spread: 0.5 },
  { key: 'WINDOWS', lo: 6, hi: 16, spread: 0.6, round: true },
];

const ACCENT_KEYS = Object.keys(STATION_ACCENTS);

/**
 * Discrete per-station picks (pure, deterministic).
 * @param {number} seed
 * @returns {{ ringStyle: number, accent: string }}
 */
export function stationConfig(seed) {
  const ringStyle = Math.floor(hashSeed(seed, 201) * 3); // 0 none / 1 single / 2 double
  const accent = ACCENT_KEYS[Math.floor(hashSeed(seed, 202) * ACCENT_KEYS.length)];
  return { ringStyle, accent };
}

let _canvas = null;
let _ctx = null;
function ensureCanvas() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    _ctx = /** @type {CanvasRenderingContext2D} */ (_canvas.getContext('2d'));
  }
  return _ctx;
}

function rrInside(dx, dy, hw, hh, r) {
  const qx = Math.max(Math.abs(dx) - (hw - r), 0);
  const qy = Math.max(Math.abs(dy) - (hh - r), 0);
  if (Math.abs(dx) > hw || Math.abs(dy) > hh) return false;
  return qx * qx + qy * qy <= r * r;
}

/**
 * Render a station to a native-resolution offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderStation(spec) {
  const base = spec.tuning || STATION_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, STATION_VARY);
  const cfg = stationConfig(seed);
  const accentKey =
    spec.variant != null ? ACCENT_KEYS[spec.variant % ACCENT_KEYS.length] : cfg.accent;
  const accent = STATION_ACCENTS[accentKey];
  const rotation = spec.rotation || 0;

  const N = Math.max(24, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const la = (spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE) * (Math.PI / 180);
  const lx = Math.cos(la);
  const ly = Math.sin(la);
  const lz = 0.55;
  const l2 = Math.hypot(lx, ly) || 1;

  // classify(dx,dy) -> { part } where part is 'core' | 'ring' | 'panel' | null
  function part(dx, dy) {
    if (rrInside(dx, dy, T.CORE_HW, T.CORE_HH, T.CORE_R)) return 'core';
    const ax = Math.abs(dx);
    if (Math.abs(dy) <= T.PANEL_HH && ax >= T.PANEL_INNER && ax <= T.PANEL_OUTER) return 'panel';
    if (Math.round(dy) === 0 && ax > T.CORE_HW && ax < T.PANEL_INNER) return 'panel'; // boom
    if (cfg.ringStyle > 0) {
      const e = (dx / T.RING_RX) ** 2 + (dy / T.RING_RY) ** 2;
      if (Math.abs(e - 1) <= T.RING_TH) return 'ring';
      if (cfg.ringStyle === 2 && Math.abs(e - 0.5) <= T.RING_TH * 0.8) return 'ring';
    }
    return null;
  }

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const o = (py * N + px) * 4;

      // Nav beacons: emissive dots at the panel tips, blinking out of phase.
      const blinkL = Math.sin(rotation * 2.2) > 0.2;
      const blinkR = Math.sin(rotation * 2.2 + Math.PI) > 0.2;
      const onTipL = Math.abs(dx + T.PANEL_OUTER) <= 1 && Math.abs(dy) <= 1 && blinkL;
      const onTipR = Math.abs(dx - T.PANEL_OUTER) <= 1 && Math.abs(dy) <= 1 && blinkR;
      if (onTipL || onTipR) {
        data[o] = accent[0];
        data[o + 1] = accent[1];
        data[o + 2] = accent[2];
        data[o + 3] = 255;
        continue;
      }

      const p = part(dx, dy);
      if (!p) {
        data[o + 3] = 0;
        continue;
      }

      // 1px dark outline where a neighbour is empty.
      if (!part(dx - 1, dy) || !part(dx + 1, dy) || !part(dx, dy - 1) || !part(dx, dy + 1)) {
        const c = STATION_HULL_RGB[0];
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = 255;
        continue;
      }

      let rgb;
      if (p === 'core') {
        // Cylinder shading across the width + horizontal module seams.
        const nx = Math.max(-1, Math.min(1, dx / T.CORE_HW));
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
        const diff = Math.max(0, (nx * lx) / l2 + nz * lz);
        let b = 0.22 + 0.78 * diff;
        if ((Math.round(dy) + 64) % 5 === 0) b *= 0.7; // seam
        // Core window column (dim warm).
        if (Math.abs(dx) <= 1 && (Math.round(dy) + 64) % 4 === 2 && Math.abs(dy) < T.CORE_HH - 3) {
          rgb = [235, 200, 110];
        } else {
          rgb = STATION_HULL_RGB[Math.max(0, Math.min(5, Math.round(b * 5)))];
        }
      } else if (p === 'ring') {
        const rn = Math.hypot(dx / T.RING_RX, dy / T.RING_RY) || 1;
        const diff = Math.max(0, ((dx / T.RING_RX) * lx + (dy / T.RING_RY) * ly) / (rn * l2));
        const b = 0.3 + 0.7 * diff;
        // Rotating lit windows around the ring.
        const ang = Math.atan2(dy / T.RING_RY, dx / T.RING_RX);
        const w = Math.sin(ang * T.WINDOWS + rotation * 3);
        if (w > 0.55) {
          rgb = [255, 224, 140];
        } else {
          rgb = STATION_HULL_RGB[Math.max(0, Math.min(5, Math.round(b * 5)))];
        }
      } else {
        // Solar panel: lit side brighter, grid cells, struts darker.
        const litSide = dx * lx > 0;
        let bi = litSide ? 3 : 2;
        const gx = Math.round(Math.abs(dx) - T.PANEL_INNER);
        if (gx % T.PANEL_GRID === 0) bi = 1; // grid line
        if (Math.abs(dy) >= T.PANEL_HH - 1) bi = 0; // frame
        rgb = STATION_PANEL_RGB[Math.max(0, Math.min(5, bi))];
      }
      data[o] = rgb[0];
      data[o + 1] = rgb[1];
      data[o + 2] = rgb[2];
      data[o + 3] = 255;
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR: N / 2 };
}
