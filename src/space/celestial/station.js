// ─────────────────────────────────────────────────────────────
// Station (built structure - procedural SOLID bodies, IN TUNING 2026-05-30)
//
// Researched redesign: iconic stations are LARGE solid bodies that spin for
// gravity, not thin armatures. Four archetypes - torus wheel, Ocellus sphere,
// O'Neill cylinder, faceted polyhedron (Coriolis cuboctahedron) - each rendered
// as a star-lit solid with a plated "city in space" surface: panel grid with
// beveled relief, dark seams, and scattered warm city-light windows that glow on
// the night side. Every station has one bold recessed docking MOUTH (mailslot)
// with retracting doors or a see-through phase gate, framed by green (approach) /
// red (rear) guidance beacons. Seed varies archetype, proportions, plating, light
// density, accent and dock type. stationConfig is pure (Node-testable).
// See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { randSeed, hashSeed } from './noise.js';
import { varyTuning } from './vary.js';
import { STATION_HULL_RGB, STATION_ACCENTS } from './palette.js';

/** Station look. Body radius etc. are FRACTIONS of the native canvas. */
export const STATION_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 128,
  BODY: 0.4, // body radius (frac of N)
  AMBIENT: 0.12,
  PLATE: 0.075, // plating cell size (frac of N) - surface panel scale
  BEVEL: 0.9, // plate relief strength
  WINDOW_DENSITY: 0.35, // 0..1 lit city-window cells
  TUBE: 0.34, // torus tube thickness (frac of ring radius)
  CYL_LEN: 0.92, // cylinder length (frac of 2*BODY)
  MOUTH_W: 0.26, // docking mouth width (frac of body span)
  MOUTH_H: 0.17, // docking mouth height
  FACETS: 1, // 1 = faceted shading on the polyhedron
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.25,
};

const STATION_VARY = [
  { key: 'BODY', lo: 0.34, hi: 0.45, spread: 0.4 },
  { key: 'PLATE', lo: 0.05, hi: 0.1, spread: 0.5 },
  { key: 'WINDOW_DENSITY', lo: 0.25, hi: 0.6, spread: 0.5 },
  { key: 'TUBE', lo: 0.26, hi: 0.42, spread: 0.5 },
  { key: 'MOUTH_W', lo: 0.2, hi: 0.32, spread: 0.4 },
];

const ACCENT_KEYS = Object.keys(STATION_ACCENTS);
const GREEN = [70, 230, 110];
const RED = [240, 60, 60];
const WARM = [255, 222, 150];
const INTERIOR = [9, 12, 20];

// cuboctahedron-ish facet normals (8 tri + 6 square dirs), normalized lazily
const FACET_DIRS = [
  [0, 1, 0],
  [0, -1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [1, 1, 1],
  [-1, 1, 1],
  [1, -1, 1],
  [-1, -1, 1],
  [1, 1, -1],
  [-1, 1, -1],
  [1, -1, -1],
  [-1, -1, -1],
].map((v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
});

/**
 * Discrete per-station picks (pure, deterministic). Superset of legacy shape.
 * @param {number} seed
 * @returns {{ ringStyle:number, accent:string, arch:number, hangerType:number }}
 */
export function stationConfig(seed) {
  const ringStyle = Math.floor(randSeed(seed, 201) * 3);
  const accent = ACCENT_KEYS[Math.floor(randSeed(seed, 202) * ACCENT_KEYS.length)];
  const arch = Math.floor(randSeed(seed, 203) * 4); // 0 torus / 1 sphere / 2 cylinder / 3 polyhedron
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

const M = {
  EMPTY: -1,
  HULL: 0,
  WINDOW: 1,
  SEAM: 2,
  BAY: 3,
  GLOW: 4,
  GATE: 5,
  TRIM: 6,
  BG: 7,
  BR: 8,
  STRUT: 9,
};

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

  const la = (spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE) * (Math.PI / 180);
  const lx = Math.cos(la);
  const ly = Math.sin(la);
  const lz = 0.6;
  const ll = Math.hypot(lx, ly) || 1;
  const lxs = lx / ll;
  const lys = ly / ll;

  const rnd = (salt) => randSeed(seed, salt);
  const mat = new Int8Array(N * N).fill(M.EMPTY);
  const sh = new Float32Array(N * N);
  const facetBuf = new Int8Array(N * N).fill(-1);
  const R = T.BODY * N;
  const cell = Math.max(2, T.PLATE * N);
  const amb = T.AMBIENT;

  // plated-surface shade + city windows from surface coords (u,v) and 3D normal
  function surface(o, nX, nY, nZ, u, v, band) {
    const diff = Math.max(0, nX * lx + nY * ly + nZ * lz);
    let shade = amb + (1 - amb) * diff;
    // plate grid in (u,v): seams + light-facing bevel relief
    const cu = u / cell;
    const cv = v / cell;
    const lu = (cu - Math.floor(cu)) * 2 - 1;
    const lv = (cv - Math.floor(cv)) * 2 - 1;
    const edge = Math.max(Math.abs(lu), Math.abs(lv));
    let m = M.HULL;
    if (edge > 0.84) {
      m = M.SEAM;
      shade *= 0.5;
    } else if (edge > 0.5) {
      const bevel =
        (Math.sign(lu) * lxs * Math.abs(lu) + Math.sign(lv) * lys * Math.abs(lv)) *
        (edge - 0.5) *
        2;
      shade *= 1 + T.BEVEL * bevel;
    }
    // city-light windows: clustered into lit districts, varied brightness, glow
    // strongest on the night side (a city seen from orbit)
    const iu = Math.floor(cu);
    const iv = Math.floor(cv);
    const ci = (iu * 92821 + iv * 53) & 0x7fffffff;
    const district = hashSeed(
      seed,
      ((Math.floor(iu / 3) * 131 + Math.floor(iv / 3) * 411) & 0x7fffffff) + band,
    );
    const dens = T.WINDOW_DENSITY * (district > 0.5 ? 1.2 : 0.05);
    if (edge < 0.72 && hashSeed(seed, ci + band * 7) < dens) {
      mat[o] = M.WINDOW;
      const wv = 0.45 + 0.55 * hashSeed(seed, ci + band + 9);
      sh[o] = wv * (0.55 + 0.45 * (1 - diff));
      return;
    }
    mat[o] = m;
    sh[o] = Math.max(0, Math.min(1, shade));
  }

  function strutLine(x1, y1, x2, y2, w) {
    let ax = x2 - x1;
    let ay = y2 - y1;
    const len = Math.hypot(ax, ay) || 1;
    ax /= len;
    ay /= len;
    for (let t = 0; t <= len; t += 0.5) {
      const bx = x1 + ax * t;
      const by = y1 + ay * t;
      for (let p = -w; p <= w; p += 0.5) {
        const px = Math.round(bx - ay * p);
        const py = Math.round(by + ax * p);
        if (px < 0 || py < 0 || px >= N || py >= N) continue;
        const o = py * N + px;
        if (mat[o] === M.EMPTY) {
          mat[o] = M.STRUT;
          sh[o] = 0.34;
        }
      }
    }
  }

  // ── archetype rasterizers ──
  function sphereLike(faceted) {
    for (let py = 0; py < N; py++) {
      for (let px = 0; px < N; px++) {
        const dx = px - cx;
        const dy = py - cy;
        const nx = dx / R;
        const ny = dy / R;
        const d2 = nx * nx + ny * ny;
        if (d2 > 1) continue;
        const z = Math.sqrt(1 - d2);
        const o = py * N + px;
        if (faceted) {
          // quantise the normal to the nearest facet -> flat-shaded polyhedron
          let bestI = 0;
          let best = -2;
          for (let i = 0; i < FACET_DIRS.length; i++) {
            const f = FACET_DIRS[i];
            const d = nx * f[0] + ny * f[1] + z * f[2];
            if (d > best) {
              best = d;
              bestI = i;
            }
          }
          const f = FACET_DIRS[bestI];
          const u = (bestI % 4) * 1000 + nx * 6 * cell;
          const v = bestI * 777 + ny * 6 * cell;
          facetBuf[o] = bestI;
          surface(o, f[0], f[1], f[2], u, v, bestI * 17);
        } else {
          const lon = Math.atan2(nx, z) + rot;
          const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
          surface(o, nx, ny, z, lon * R, lat * R, 0);
        }
      }
    }
  }

  function cylinder() {
    const hl = R * T.CYL_LEN;
    const hw = R * 0.5;
    const ax = 0;
    const ay = 1; // vertical
    for (let py = 0; py < N; py++) {
      for (let px = 0; px < N; px++) {
        const dx = px - cx;
        const dy = py - cy;
        const along = dx * ax + dy * ay;
        const perp = -dx * ay + dy * ax;
        if (Math.abs(along) > hl || Math.abs(perp) > hw) continue;
        const o = py * N + px;
        const np = perp / hw;
        let nz = Math.sqrt(Math.max(0, 1 - np * np));
        // end-cap doming
        const capT = (Math.abs(along) - (hl - hw * 0.6)) / (hw * 0.6);
        if (capT > 0) nz *= Math.max(0, 1 - capT * capT);
        const nX = -ay * np;
        const nY = ax * np;
        surface(o, nX, nY, nz, along, Math.asin(np) * hw, 0);
      }
    }
    // structural end rings
    for (const e of [-1, 1]) {
      const ey = e * (hl - 1);
      for (let px = -hw; px <= hw; px++) {
        const o = Math.round(cy + ey) * N + Math.round(cx + px);
        if (o >= 0 && o < N * N) {
          mat[o] = M.TRIM;
          sh[o] = 0.7;
        }
      }
    }
    // mid structural ribs (raised hull bands)
    for (const f of [-0.42, 0.42]) {
      const ry = f * hl;
      for (let px = -hw; px <= hw; px++) {
        const np = px / hw;
        const o = Math.round(cy + ry) * N + Math.round(cx + px);
        if (o >= 0 && o < N * N && mat[o] !== M.EMPTY && mat[o] !== M.WINDOW) {
          mat[o] = M.HULL;
          sh[o] = Math.min(1, 0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - np * np)));
        }
      }
    }
  }

  function torus() {
    const Rx = R;
    const Ry = R * 0.46;
    const tube = T.TUBE;
    // spokes + hub behind the ring
    const hub = R * 0.26;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + rot * 0.0;
      strutLine(cx, cy, cx + Math.cos(a) * Rx, cy + Math.sin(a) * Ry, 1.4);
    }
    for (let py = 0; py < N; py++) {
      for (let px = 0; px < N; px++) {
        const dx = px - cx;
        const dy = py - cy;
        const ex = dx / Rx;
        const ey = dy / Ry;
        const rad = Math.hypot(ex, ey);
        const t = (rad - 1) / tube; // -1..1 across the tube
        if (rad < 1e-3 || Math.abs(t) > 1) {
          // hub sphere
          const hnx = dx / hub;
          const hny = dy / hub;
          if (hnx * hnx + hny * hny <= 1) {
            const hz = Math.sqrt(1 - hnx * hnx - hny * hny);
            const lon = Math.atan2(hnx, hz) + rot;
            const lat = Math.asin(Math.max(-1, Math.min(1, hny)));
            surface(py * N + px, hnx, hny, hz, lon * hub, lat * hub, 7);
          }
          continue;
        }
        const o = py * N + px;
        const rdx = ex / rad;
        const rdy = ey / rad;
        const nz = Math.sqrt(Math.max(0, 1 - t * t));
        const nX = rdx * t;
        const nY = rdy * t;
        const theta = Math.atan2(ey, ex) + rot;
        surface(o, nX, nY, nz, theta * Rx * 0.5, Math.asin(t) * tube * Rx, 3);
      }
    }
  }

  const arch = cfg.arch;
  if (arch === 0) torus();
  else if (arch === 2) cylinder();
  else sphereLike(arch === 3 && T.FACETS > 0);

  // faceted polyhedron: ink the facet boundaries so it reads as a hard solid
  if (arch === 3 && T.FACETS > 0) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const o = y * N + x;
        const f = facetBuf[o];
        if (f < 0) continue;
        const a = y > 0 ? facetBuf[o - N] : -1;
        const b = y < N - 1 ? facetBuf[o + N] : -1;
        const c = x > 0 ? facetBuf[o - 1] : -1;
        const d = x < N - 1 ? facetBuf[o + 1] : -1;
        if (
          (a >= 0 && a !== f) ||
          (b >= 0 && b !== f) ||
          (c >= 0 && c !== f) ||
          (d >= 0 && d !== f)
        ) {
          mat[o] = M.SEAM;
          sh[o] = 0.12;
        }
      }
    }
  }

  // sphere: a built equatorial belt (superstructure ring) with accent rim lines
  if (arch === 1) {
    const bh = R * 0.17;
    for (let y = Math.floor(cy - bh); y <= Math.ceil(cy + bh); y++) {
      if (y < 0 || y >= N) continue;
      for (let x = 0; x < N; x++) {
        const o = y * N + x;
        if (mat[o] === M.EMPTY) continue;
        const dyb = (y - cy) / bh;
        if (Math.abs(dyb) > 1) continue;
        if (Math.abs(dyb) > 0.8) {
          mat[o] = M.TRIM;
          sh[o] = 0.62;
        } else if (mat[o] !== M.WINDOW) {
          mat[o] = M.SEAM;
          sh[o] = Math.min(sh[o], 0.46);
        }
      }
    }
  }

  // torus: blinking running lights spaced around the ring centreline
  if (arch === 0) {
    const Rx = R;
    const Ry = R * 0.46;
    const nlt = 20;
    for (let i = 0; i < nlt; i++) {
      const a = (i / nlt) * Math.PI * 2;
      if (Math.sin(i * 0.9 + rot * 3) <= 0.1) continue;
      const ix = Math.round(cx + Math.cos(a) * Rx);
      const iy = Math.round(cy + Math.sin(a) * Ry);
      if (ix < 0 || iy < 0 || ix >= N || iy >= N) continue;
      const o = iy * N + ix;
      if (mat[o] !== M.EMPTY) {
        mat[o] = M.TRIM;
        sh[o] = 0.95;
      }
    }
  }

  // ── silhouette structures: spires/masts poking past the limb sell "station" ──
  (function structures() {
    const ns = 3 + Math.floor(rnd(50) * 3);
    const baseR = R * 0.84;
    const sq = arch === 0 ? 0.66 : arch === 2 ? 1.05 : 0.84; // squash to match body
    const dishI = Math.floor(rnd(54) * ns);
    for (let i = 0; i < ns; i++) {
      const a = rnd(51 + i) * Math.PI * 2;
      const len = R * (0.16 + 0.26 * rnd(52 + i));
      const ca = Math.cos(a);
      const sa = Math.sin(a) * sq;
      const sx = cx + ca * baseR;
      const sy = cy + sa * baseR;
      const ex = cx + ca * (baseR + len);
      const ey = cy + sa * (baseR + len);
      const thick = rnd(53 + i) < 0.45 ? 1.6 : 0.9;
      strutLine(sx, sy, ex, ey, thick);
      if (i === dishI) {
        // comms dish: a small lit ellipse cap facing outward
        const dr = R * 0.12;
        for (let dy = -dr; dy <= dr; dy++) {
          for (let dx = -dr; dx <= dr; dx++) {
            const rr2 = (dx * dx) / (dr * dr) + (dy * dy) / (dr * dr * 0.5);
            if (rr2 > 1) continue;
            const ix = Math.round(ex + dx);
            const iy = Math.round(ey + dy * 0.6);
            if (ix < 0 || iy < 0 || ix >= N || iy >= N) continue;
            const o = iy * N + ix;
            mat[o] = rr2 > 0.55 ? M.TRIM : M.HULL;
            sh[o] = rr2 > 0.55 ? 0.7 : 0.3 + 0.5 * (1 - rr2); // concave: bright rim, dark dish
          }
        }
      } else {
        const ix = Math.round(ex);
        const iy = Math.round(ey);
        if (ix >= 0 && iy >= 0 && ix < N && iy < N) {
          mat[iy * N + ix] = Math.sin(rot * 3 + i * 2) > 0 ? M.BG : M.TRIM;
          sh[iy * N + ix] = 1;
        }
      }
    }
  })();

  // ── docking MOUTH (mailslot) carved into the front face ──
  (function mouth() {
    const mw = (arch === 2 ? R * 0.5 : R) * T.MOUTH_W * 2;
    const mh = R * T.MOUTH_H * 2;
    // anchor: sphere/poly centre-front; cylinder mid side; torus on the hub
    const ax = 0;
    const ay = arch === 0 ? R * 0.02 : 0;
    const perpLx = lxs;
    for (let py = Math.floor(cy + ay - mh - 2); py <= Math.ceil(cy + ay + mh + 2); py++) {
      for (let px = Math.floor(cx + ax - mw - 2); px <= Math.ceil(cx + ax + mw + 2); px++) {
        if (px < 0 || py < 0 || px >= N || py >= N) continue;
        const o = py * N + px;
        if (mat[o] === M.EMPTY) continue; // only carve where the body is
        const u = (px - (cx + ax)) / mw; // -1..1
        const v = (py - (cy + ay)) / mh;
        if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
        // recessed frame lip
        if (Math.abs(u) > 0.86 || Math.abs(v) > 0.86) {
          mat[o] = M.TRIM;
          sh[o] = 0.7 + 0.3 * (u * perpLx);
          continue;
        }
        const depth = 1 - Math.abs(v); // toward centre = deeper
        if (cfg.hangerType === 0) {
          // doors slide horizontally, retract by dockOpen
          const gap = dockOpen;
          if (Math.abs(u) >= gap) {
            const s = 0.5 + 0.4 * (Math.sign(u) * perpLx);
            let mm = M.HULL;
            if (Math.round((Math.abs(u) - v) * 18) % 5 < 2) mm = M.TRIM; // chevrons
            if (Math.abs(u) < gap + 0.06) mm = M.TRIM;
            mat[o] = mm;
            sh[o] = mm === M.TRIM ? 0.72 : Math.max(0.15, s);
            continue;
          }
        } else {
          // phase gate: translucent shimmer veil
          const shim = 0.5 + 0.5 * Math.sin(u * 9 + rot * 4 + v * 5);
          mat[o] = M.GATE;
          sh[o] = shim;
          continue;
        }
        // glowing interior
        mat[o] = M.GLOW;
        sh[o] = 0.3 + 0.7 * depth;
      }
    }
    // guidance beacons: green left (approach), red right (rear), blinking
    const blink = Math.sin(rot * 3) > -0.3;
    if (blink) {
      for (const dvy of [-1, 0, 1]) {
        put(cx + ax - mw - 2, cy + ay + dvy * mh * 0.6, M.BG);
        put(cx + ax + mw + 2, cy + ay + dvy * mh * 0.6, M.BR);
      }
    }
    function put(fx, fy, m) {
      const ix = Math.round(fx);
      const iy = Math.round(fy);
      if (ix < 0 || iy < 0 || ix >= N || iy >= N) return;
      mat[iy * N + ix] = m;
      sh[iy * N + ix] = 1;
    }
  })();

  // ── outline ──
  const outline = new Int8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const o = y * N + x;
      if (mat[o] === M.EMPTY) continue;
      const e =
        (y > 0 ? mat[o - N] : -1) === M.EMPTY ||
        (y < N - 1 ? mat[o + N] : -1) === M.EMPTY ||
        (x > 0 ? mat[o - 1] : -1) === M.EMPTY ||
        (x < N - 1 ? mat[o + 1] : -1) === M.EMPTY;
      if (e) outline[o] = 1;
    }
  }

  // ── resolve ──
  const img = cctx.createImageData(N, N);
  const data = img.data;
  const dark = STATION_HULL_RGB[0];
  for (let o = 0; o < N * N; o++) {
    const m = mat[o];
    if (m === M.EMPTY) {
      data[o * 4 + 3] = 0;
      continue;
    }
    let rgb;
    if (outline[o] && m !== M.GATE && m !== M.GLOW && m !== M.BG && m !== M.BR && m !== M.WINDOW) {
      rgb = dark;
    } else if (m === M.HULL || m === M.SEAM || m === M.STRUT) {
      rgb = STATION_HULL_RGB[Math.max(0, Math.min(5, Math.round(sh[o] * 5)))];
    } else if (m === M.WINDOW) {
      const g = Math.max(0.25, sh[o]);
      rgb = [Math.round(WARM[0] * g), Math.round(WARM[1] * g), Math.round(WARM[2] * g * 0.85)];
    } else if (m === M.BAY) {
      rgb = INTERIOR;
    } else if (m === M.GLOW) {
      const g = sh[o];
      rgb = [
        Math.round(INTERIOR[0] + (accent[0] - INTERIOR[0]) * g),
        Math.round(INTERIOR[1] + (accent[1] - INTERIOR[1]) * g),
        Math.round(INTERIOR[2] + (accent[2] - INTERIOR[2]) * g),
      ];
    } else if (m === M.GATE) {
      const g = 0.28 + 0.5 * sh[o];
      rgb = [
        Math.round(INTERIOR[0] + (accent[0] - INTERIOR[0]) * g),
        Math.round(INTERIOR[1] + (accent[1] - INTERIOR[1]) * g),
        Math.round(INTERIOR[2] + (accent[2] - INTERIOR[2]) * g),
      ];
    } else if (m === M.TRIM) {
      const g = 0.5 + 0.5 * Math.max(0, Math.min(1, sh[o]));
      rgb = [Math.round(accent[0] * g), Math.round(accent[1] * g), Math.round(accent[2] * g)];
    } else if (m === M.BG) {
      rgb = GREEN;
    } else if (m === M.BR) {
      rgb = RED;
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
