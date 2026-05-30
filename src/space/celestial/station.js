// ─────────────────────────────────────────────────────────────
// Station (built structure - procedural, IN TUNING 2026-05-30)
//
// Not a sphere: a large constructed object assembled from oriented
// hull capsules, habitation rings, solar arrays, struts, spires and
// blinking beacons. Three archetypes (spine / ring / cluster) give
// distinct silhouettes; sizes, counts, angles and detail vary by
// seed so every station feels unique. Every station has a HANGER:
// either sliding bay doors that retract on dockOpen, or a see-through
// shimmering phase gate. Cylinder-shaded hull, dark 1px outline, lit
// window grids. stationConfig (discrete picks) is pure (Node-testable).
// See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { randSeed } from './noise.js';
import { varyTuning } from './vary.js';
import { STATION_HULL_RGB, STATION_PANEL_RGB, STATION_ACCENTS } from './palette.js';

/** Station look. Sizes are FRACTIONS of the native canvas (scale-independent). */
export const STATION_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 112,
  HULL_L: 0.38, // main hull half-length (frac of N)
  HULL_W: 0.07, // main hull half-width
  MODULE_COUNT: 3, // attached habitat pods
  RING_TH: 0.18, // ring band thickness (normalized)
  PANEL_LEN: 0.34, // solar wing reach
  PANEL_HW: 0.07, // solar wing half-height
  PANEL_GRID: 4,
  WINDOW_DENSITY: 0.6, // 0..1 fraction of window cells lit
  HANGER_W: 0.13, // hanger bay half-width
  HANGER_H: 0.12, // hanger bay half-depth
  SPIRE_COUNT: 2,
  ARM_COUNT: 4, // cluster radial arms
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.3,
};

const STATION_VARY = [
  { key: 'HULL_L', lo: 0.3, hi: 0.44, spread: 0.5 },
  { key: 'HULL_W', lo: 0.05, hi: 0.1, spread: 0.5 },
  { key: 'MODULE_COUNT', lo: 1, hi: 5, spread: 0.6, round: true },
  { key: 'PANEL_LEN', lo: 0.24, hi: 0.42, spread: 0.5 },
  { key: 'ARM_COUNT', lo: 3, hi: 6, spread: 0.6, round: true },
  { key: 'WINDOW_DENSITY', lo: 0.4, hi: 0.85, spread: 0.5 },
  { key: 'HANGER_W', lo: 0.1, hi: 0.16, spread: 0.5 },
];

const ACCENT_KEYS = Object.keys(STATION_ACCENTS);

/**
 * Discrete per-station picks (pure, deterministic). Superset of the legacy
 * { ringStyle, accent } shape.
 * @param {number} seed
 * @returns {{ ringStyle:number, accent:string, arch:number, hangerType:number }}
 */
export function stationConfig(seed) {
  const ringStyle = Math.floor(randSeed(seed, 201) * 3); // 0 none / 1 single / 2 double
  const accent = ACCENT_KEYS[Math.floor(randSeed(seed, 202) * ACCENT_KEYS.length)];
  const arch = Math.floor(randSeed(seed, 203) * 3); // 0 spine / 1 ring / 2 cluster
  const hangerType = randSeed(seed, 204) < 0.5 ? 0 : 1; // 0 doors / 1 phase gate
  return { ringStyle, accent, arch, hangerType };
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

// material codes
const M = {
  EMPTY: -1,
  HULL: 0,
  PANEL: 1,
  STRUT: 2,
  WINDOW: 3,
  BAY: 4,
  GLOW: 5,
  GATE: 6,
  BEACON: 7,
  TRIM: 8,
};

/**
 * Render a station to a native-resolution offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning?, dockOpen? }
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
  const rot = spec.rotation || 0;
  const dockOpen = spec.dockOpen != null ? spec.dockOpen : 0;

  const N = Math.max(48, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const S = (f) => f * N; // fraction -> px

  const la = (spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE) * (Math.PI / 180);
  const lx = Math.cos(la);
  const ly = Math.sin(la);
  const lz = 0.55;

  const mat = new Int8Array(N * N).fill(M.EMPTY);
  const sh = new Float32Array(N * N);
  const rnd = (salt) => randSeed(seed, salt);
  const rr = (salt, lo, hi) => lo + rnd(salt) * (hi - lo);

  function put(px, py, m, shade) {
    const ix = px | 0;
    const iy = py | 0;
    if (ix < 0 || iy < 0 || ix >= N || iy >= N) return;
    const o = iy * N + ix;
    mat[o] = m;
    sh[o] = shade;
  }

  // ── oriented hull capsule (rounded rect), cylinder-shaded across its width ──
  function capsule(ox, oy, ax, ay, hl, hw, r, opts = {}) {
    const ext = Math.ceil(hl + hw + 2);
    const ccx = cx + ox;
    const ccy = cy + oy;
    const perpLx = -ay * lx + ax * ly; // light dotted with perp dir (for cylinder)
    for (let py = Math.floor(ccy - ext); py <= Math.ceil(ccy + ext); py++) {
      for (let px = Math.floor(ccx - ext); px <= Math.ceil(ccx + ext); px++) {
        const dx = px - ccx;
        const dy = py - ccy;
        const along = dx * ax + dy * ay;
        const perp = -dx * ay + dy * ax;
        if (Math.abs(along) > hl || Math.abs(perp) > hw) continue;
        const qa = Math.max(Math.abs(along) - (hl - r), 0);
        const qp = Math.max(Math.abs(perp) - (hw - r), 0);
        if (qa * qa + qp * qp > r * r) continue;
        const npp = Math.max(-1, Math.min(1, perp / hw));
        const nz = Math.sqrt(Math.max(0, 1 - npp * npp));
        let shade = 0.18 + 0.82 * Math.max(0, npp * perpLx + nz * lz);
        let m = M.HULL;
        if (opts.seam && Math.round(along + 256) % opts.seam === 0 && Math.abs(perp) < hw - 1)
          shade *= 0.68;
        // window grid on the hull face
        if (opts.windows && Math.abs(perp) < hw - 1.5) {
          const wc = Math.floor((along + hl) / 3);
          const pc = Math.floor((perp + hw) / 2.4);
          if (
            Math.round(along + 256) % 3 === 0 &&
            randSeed(seed + opts.wsalt, wc * 31 + pc) < opts.wlit
          ) {
            m = M.WINDOW;
            shade = 1;
          }
        }
        put(px, py, m, shade);
      }
    }
  }

  // ── habitation ring (elliptical band) with rotating lit windows ──
  function ring(ox, oy, rx, ry, th, windows, wlit) {
    const ccx = cx + ox;
    const ccy = cy + oy;
    for (let py = Math.floor(ccy - ry - 2); py <= Math.ceil(ccy + ry + 2); py++) {
      for (let px = Math.floor(ccx - rx - 2); px <= Math.ceil(ccx + rx + 2); px++) {
        const dx = px - ccx;
        const dy = py - ccy;
        const e = (dx / rx) ** 2 + (dy / ry) ** 2;
        if (Math.abs(e - 1) > th) continue;
        const rn = Math.hypot(dx / rx, dy / ry) || 1;
        const diff = Math.max(0, ((dx / rx) * lx + (dy / ry) * ly) / rn);
        let shade = 0.28 + 0.72 * diff;
        let m = M.HULL;
        const ang = Math.atan2(dy / ry, dx / rx);
        if (Math.sin(ang * windows + rot * 3) > 1 - wlit) {
          m = M.WINDOW;
          shade = 1;
        }
        put(px, py, m, shade);
      }
    }
  }

  // ── strut / truss (thin oriented bar) ──
  function strut(x1, y1, x2, y2, w) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    let ax = x2 - x1;
    let ay = y2 - y1;
    const len = Math.hypot(ax, ay) || 1;
    ax /= len;
    ay /= len;
    capsule(mx, my, ax, ay, len / 2, w, Math.min(w, 1.2), {});
    // overwrite as darker strut metal
    const ext = Math.ceil(len / 2 + w + 2);
    const ccx = cx + mx;
    const ccy = cy + my;
    for (let py = Math.floor(ccy - ext); py <= Math.ceil(ccy + ext); py++) {
      for (let px = Math.floor(ccx - ext); px <= Math.ceil(ccx + ext); px++) {
        const dx = px - ccx;
        const dy = py - ccy;
        const al = dx * ax + dy * ay;
        const pe = -dx * ay + dy * ax;
        if (Math.abs(al) <= len / 2 && Math.abs(pe) <= w) {
          const o = (py | 0) * N + (px | 0);
          if (px >= 0 && py >= 0 && px < N && py < N && mat[o] === M.HULL) {
            mat[o] = M.STRUT;
            sh[o] = 0.32;
          }
        }
      }
    }
  }

  // ── solar array (oriented panel with grid) ──
  function panel(ox, oy, ax, ay, gap, len, hw, grid) {
    const ccx = cx + ox;
    const ccy = cy + oy;
    const ext = Math.ceil(len + hw + 2);
    const litDot = ax * ly - ay * lx; // panel face vs light
    for (let py = Math.floor(ccy - ext); py <= Math.ceil(ccy + ext); py++) {
      for (let px = Math.floor(ccx - ext); px <= Math.ceil(ccx + ext); px++) {
        const dx = px - ccx;
        const dy = py - ccy;
        const al = dx * ax + dy * ay;
        const pe = -dx * ay + dy * ax;
        if (al < gap || al > len || Math.abs(pe) > hw) continue;
        let bi = litDot > 0 ? 4 : 2;
        if (Math.round(al - gap) % grid === 0) bi = 1; // cell grid line
        if (Math.abs(pe) >= hw - 1) bi = 0; // frame
        put(px, py, M.PANEL, bi / 5);
      }
    }
  }

  // ── HANGER: bay housing + opening (doors that retract, or a phase gate) ──
  function hanger(ox, oy, ax, ay, hbw, hbh, type, open) {
    const ccx = cx + ox;
    const ccy = cy + oy;
    const perpLx = -ay * lx + ax * ly;
    const ext = Math.ceil(hbh + hbw + 3);
    const shim = (p, a) => 0.5 + 0.5 * Math.sin(p * 0.7 + rot * 4 + a * 0.5);
    for (let py = Math.floor(ccy - ext); py <= Math.ceil(ccy + ext); py++) {
      for (let px = Math.floor(ccx - ext); px <= Math.ceil(ccx + ext); px++) {
        const dx = px - ccx;
        const dy = py - ccy;
        const al = dx * ax + dy * ay; // +out toward opening
        const pe = -dx * ay + dy * ax;
        if (al < -hbh - 1 || al > hbh + 1 || Math.abs(pe) > hbw + 1) continue;
        const onSide = Math.abs(pe) >= hbw - 2;
        const onBack = al <= -hbh + 2;
        // housing frame (sides + back wall)
        if (onSide || onBack) {
          const npp = Math.max(-1, Math.min(1, pe / hbw));
          const nz = Math.sqrt(Math.max(0, 1 - npp * npp));
          const shade = 0.18 + 0.82 * Math.max(0, npp * perpLx + nz * lz);
          let m = M.HULL;
          if (al > hbh - 3 && onSide) m = M.TRIM; // accent lip at the mouth
          put(px, py, m, shade);
          continue;
        }
        // interior opening region
        const depth = (al + hbh) / (2 * hbh); // 0 back .. 1 mouth
        if (type === 0) {
          // doors over the outer 0.62 of the bay; slide apart by `open`
          if (al > hbh - 2 * hbh * 0.62) {
            const gap = hbw * open;
            if (Math.abs(pe) >= gap) {
              const npp = Math.max(-1, Math.min(1, pe / hbw));
              const nz = Math.sqrt(Math.max(0, 1 - npp * npp));
              const shade = 0.2 + 0.8 * Math.max(0, npp * perpLx + nz * lz);
              let m = M.HULL;
              if (Math.round(Math.abs(pe) + al) % 5 < 2) m = M.TRIM; // warning chevrons
              if (Math.abs(pe) < gap + 1.5) m = M.TRIM; // door leading edge
              put(px, py, m, m === M.TRIM ? 0.72 : shade);
              continue;
            }
          }
        } else {
          // phase gate: bright mouth frame + translucent shimmering veil (see-through)
          if (al > hbh - 2 * hbh * 0.82) {
            if (al > hbh - 1.5) put(px, py, M.TRIM, 0.9);
            else put(px, py, M.GATE, shim(pe, al));
            continue;
          }
        }
        // interior: a lit hangar - glow brighter toward the back wall, centre guide
        if (Math.abs(pe) < 1.2 && depth > 0.45) put(px, py, M.TRIM, 0.6);
        else put(px, py, M.GLOW, 0.22 + 0.62 * (1 - depth));
      }
    }
  }

  function beacon(ox, oy, on) {
    if (!on) return;
    put(cx + ox, cy + oy, M.BEACON, 1);
  }

  // ── assemble by archetype ──
  const arch = cfg.arch;
  const wlit = T.WINDOW_DENSITY;
  if (arch === 0) {
    // SPINE: long hull + stacked side modules + optional ring + panel wings + hanger end
    const hl = S(T.HULL_L);
    const hw = S(T.HULL_W);
    panel(0, 0, 1, 0, S(T.HULL_W) + 2, S(T.PANEL_LEN), S(T.PANEL_HW), Math.round(T.PANEL_GRID));
    panel(0, 0, -1, 0, S(T.HULL_W) + 2, S(T.PANEL_LEN), S(T.PANEL_HW), Math.round(T.PANEL_GRID));
    if (cfg.ringStyle > 0)
      ring(0, 0, hl * 0.7, hw * 2.4, T.RING_TH, Math.round(rr(11, 10, 18)), wlit * 0.8);
    capsule(0, 0, 0, 1, hl, hw, hw * 0.6, { seam: 5, windows: true, wlit, wsalt: 5 });
    const nm = Math.round(T.MODULE_COUNT);
    for (let i = 0; i < nm; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const ay = rr(20 + i, -hl * 0.7, hl * 0.7);
      const mw = rr(30 + i, hw * 0.7, hw * 1.3);
      capsule(side * (hw + mw + 1), ay, 1, 0, mw, mw * 0.8, mw * 0.5, {
        seam: 4,
        windows: true,
        wlit,
        wsalt: 30 + i,
      });
      strut(side * hw, ay, side * (hw + 1), ay, 1.2);
    }
    hanger(0, hl + S(T.HANGER_H) - 1, 0, 1, S(T.HANGER_W), S(T.HANGER_H), cfg.hangerType, dockOpen);
    const ns = Math.round(T.SPIRE_COUNT);
    for (let i = 0; i < ns; i++) {
      const sx = rr(40 + i, -hw, hw);
      capsule(sx, -hl - S(0.06), 0, 1, S(0.06), 0.9, 0.9, {});
      beacon(sx, -hl - S(0.12), Math.sin(rot * 2.2 + i) > 0);
    }
  } else if (arch === 1) {
    // RING: dominant torus + central hub + spokes + hanger on hub + panels
    const rx = S(rr(50, 0.34, 0.42));
    const ry = rx * rr(51, 0.34, 0.5);
    const hubw = S(0.11);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      strut(0, 0, Math.cos(a) * rx, Math.sin(a) * ry, 1.4);
    }
    ring(0, 0, rx, ry, T.RING_TH * 0.9, Math.round(rr(52, 14, 22)), wlit);
    if (cfg.ringStyle === 2)
      ring(0, 0, rx * 0.6, ry * 0.6, T.RING_TH, Math.round(rr(53, 8, 14)), wlit * 0.8);
    panel(0, 0, 1, 0, hubw + 1, S(T.PANEL_LEN) * 0.7, S(T.PANEL_HW), Math.round(T.PANEL_GRID));
    panel(0, 0, -1, 0, hubw + 1, S(T.PANEL_LEN) * 0.7, S(T.PANEL_HW), Math.round(T.PANEL_GRID));
    capsule(0, 0, 0, 1, hubw, hubw * 0.85, hubw * 0.5, { seam: 4, windows: true, wlit, wsalt: 7 });
    hanger(
      0,
      hubw + S(T.HANGER_H) - 1,
      0,
      1,
      S(T.HANGER_W),
      S(T.HANGER_H),
      cfg.hangerType,
      dockOpen,
    );
    capsule(0, -hubw - S(0.06), 0, 1, S(0.06), 0.9, 0.9, {});
    beacon(0, -hubw - S(0.12), Math.sin(rot * 2.2) > 0);
  } else {
    // CLUSTER: central hub + radial arms ending in pods; one arm is the hanger
    const hub = S(0.12);
    const na = Math.round(T.ARM_COUNT);
    const hangerArm = Math.floor(rnd(60) * na);
    for (let i = 0; i < na; i++) {
      const a = (i / na) * Math.PI * 2 + rr(61 + i, -0.2, 0.2);
      const ax = Math.cos(a);
      const ay = Math.sin(a);
      const armLen = S(rr(70 + i, 0.16, 0.28));
      if (i === hangerArm) {
        strut(ax * hub, ay * hub, ax * (hub + armLen * 0.5), ay * (hub + armLen * 0.5), 1.4);
        hanger(
          ax * (hub + armLen),
          ay * (hub + armLen),
          ax,
          ay,
          S(T.HANGER_W),
          S(T.HANGER_H),
          cfg.hangerType,
          dockOpen,
        );
      } else if (rnd(80 + i) < 0.45) {
        // panel arm
        panel(ax * hub, ay * hub, ax, ay, 1, hub + armLen, S(T.PANEL_HW), Math.round(T.PANEL_GRID));
      } else {
        // pod arm
        const podw = S(rr(90 + i, 0.05, 0.08));
        strut(ax * hub, ay * hub, ax * (hub + armLen), ay * (hub + armLen), 1.4);
        capsule(
          ax * (hub + armLen + podw),
          ay * (hub + armLen + podw),
          ax,
          ay,
          podw * 1.4,
          podw,
          podw * 0.6,
          {
            seam: 4,
            windows: true,
            wlit,
            wsalt: 90 + i,
          },
        );
        beacon(
          ax * (hub + armLen + podw),
          ay * (hub + armLen + podw),
          Math.sin(rot * 2.2 + i) > 0.3,
        );
      }
    }
    if (cfg.ringStyle > 0)
      ring(0, 0, hub * 1.9, hub * 1.9, T.RING_TH, Math.round(rr(95, 12, 18)), wlit * 0.7);
    capsule(0, 0, 0, 1, hub, hub * 0.95, hub * 0.6, { seam: 5, windows: true, wlit, wsalt: 9 });
  }

  // ── outline pass: solid pixel touching empty -> dark hull edge ──
  const outline = new Int8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const o = y * N + x;
      if (mat[o] === M.EMPTY) continue;
      const up = y > 0 ? mat[o - N] : M.EMPTY;
      const dn = y < N - 1 ? mat[o + N] : M.EMPTY;
      const lf = x > 0 ? mat[o - 1] : M.EMPTY;
      const rg = x < N - 1 ? mat[o + 1] : M.EMPTY;
      if (up === M.EMPTY || dn === M.EMPTY || lf === M.EMPTY || rg === M.EMPTY) outline[o] = 1;
    }
  }

  // ── resolve to pixels ──
  const img = cctx.createImageData(N, N);
  const data = img.data;
  const dark = STATION_HULL_RGB[0];
  const interior = [9, 12, 20];
  for (let o = 0; o < N * N; o++) {
    const m = mat[o];
    if (m === M.EMPTY) {
      data[o * 4 + 3] = 0;
      continue;
    }
    let rgb;
    if (outline[o] && m !== M.GATE && m !== M.BEACON && m !== M.GLOW) {
      rgb = dark;
    } else if (m === M.HULL) {
      rgb = STATION_HULL_RGB[Math.max(0, Math.min(5, Math.round(sh[o] * 5)))];
    } else if (m === M.PANEL) {
      rgb = STATION_PANEL_RGB[Math.max(0, Math.min(5, Math.round(sh[o] * 5)))];
    } else if (m === M.STRUT) {
      rgb = STATION_HULL_RGB[Math.max(0, Math.min(5, Math.round(sh[o] * 5)))];
    } else if (m === M.WINDOW) {
      rgb = [255, 224, 140];
    } else if (m === M.BAY) {
      rgb = interior;
    } else if (m === M.GLOW) {
      const g = sh[o];
      rgb = [
        Math.round(interior[0] + (accent[0] - interior[0]) * g),
        Math.round(interior[1] + (accent[1] - interior[1]) * g),
        Math.round(interior[2] + (accent[2] - interior[2]) * g),
      ];
    } else if (m === M.GATE) {
      const g = sh[o];
      rgb = [
        Math.round(interior[0] + (accent[0] - interior[0]) * (0.26 + 0.5 * g)),
        Math.round(interior[1] + (accent[1] - interior[1]) * (0.26 + 0.5 * g)),
        Math.round(interior[2] + (accent[2] - interior[2]) * (0.26 + 0.5 * g)),
      ];
    } else if (m === M.BEACON) {
      rgb = accent;
    } else if (m === M.TRIM) {
      const g = 0.45 + 0.55 * (sh[o] || 0.6);
      rgb = [Math.round(accent[0] * g), Math.round(accent[1] * g), Math.round(accent[2] * g)];
    } else {
      rgb = dark;
    }
    data[o * 4] = rgb[0];
    data[o * 4 + 1] = rgb[1];
    data[o * 4 + 2] = rgb[2];
    data[o * 4 + 3] = 255;
  }
  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR: N / 2 };
}
