// ── WRECK: the damaged / derelict state of a morph found in the world ────────
//
// A post-process over a built face list, not a fourth builder. buildRover,
// buildWalker and buildShip already handle every family, topology and fold state
// between them; a wreck is what the world does TO one of those, so it applies to
// whatever came out and never needs to know which form it was handed.
//
// WHAT THE BIBLE ASKS FOR (see [[Morph Design]] Q6/Q7 and [[Universe Objects]]):
//
//   "function must be legible in form"                        -- Universe Objects
//   "Powered flicker vs dead-dark; breaches"                  -- the derelict row
//   "Morph goes CRITICAL -- a state, not an instant delete"   -- Morph Design
//   "husks stay loot popups"                                  -- Morph Design
//
// So a found morph is not simply damaged or not. It sits in one of three states,
// and the player has to read WHICH from across the field, because the states play
// differently: a FUNCTIONAL find can be claimed with an extraction device, a
// CRITICAL one cannot ("the chassis is gone"), and a HUSK is only a loot popup.
// Legibility is the requirement here, not decoration.
//
//   FUNCTIONAL  silhouette whole, lights live (maybe flickering), scorch and
//               scuffing only. Reads as: I can take this.
//   CRITICAL    breaches through the hull, panels buckled, lights dead or
//               sputtering, the machine settled on its side. Reads as: still a
//               machine, but it is not going anywhere.
//   HUSK        structure gone in chunks, everything charred, nothing lit,
//               collapsed. Reads as: pick it over and move on.
//
// DAMAGE COLOURS ARE FIXED, following src/sprite/ship/modules.js: "fire is fire
// regardless of hull paint". The same DMG values are reused deliberately so the
// 2D vessel sprites and the 3D morphs char to the same palette.
//
// Deterministic in `seed`: the wreck at a given world location is the same wreck
// every time it is looked at. `phase` drives flicker only, and nothing else reads
// it, so a static render can ignore it entirely.

import { flameRamp } from './morphgen.js';

// matches DMG in src/sprite/ship/modules.js -- keep in sync
const CHAR = [23, 27, 34];
const SCORCH = [12, 14, 18];
const EMBER = [255, 106, 31];
const EMBER_HOT = [255, 210, 74];

// The fire uses the genome's own flame vocabulary rather than two ad-hoc ember
// constants: flameRamp returns the same 4-stop ramp the engine plumes are built
// from, so a burning wreck and a running engine are lit from one palette. The
// 'smoky' kind is the one that belongs to a wreck -- it runs bright through
// orange and lands on smoke-grey, which is a fire going out rather than a fire
// being fed.
const WRECK_FLAME = flameRamp('smoky', () => 0.5, 24);

export const WRECK_STATE = {
  FUNCTIONAL: 'FUNCTIONAL',
  CRITICAL: 'CRITICAL',
  HUSK: 'HUSK',
};

// The state boundaries. A caller can pass either a state name or a raw 0..1
// damage; the bands exist so the three reads stay distinct instead of blurring
// into a continuum the player cannot classify at a glance.
const BAND = {
  FUNCTIONAL: [0.08, 0.3],
  CRITICAL: [0.45, 0.68],
  HUSK: [0.82, 1.0],
};

export function stateToDamage(state, r) {
  const b = BAND[state] || BAND.CRITICAL;
  return b[0] + (b[1] - b[0]) * (r == null ? 0.5 : r);
}

export function damageToState(d) {
  if (d < 0.38) return WRECK_STATE.FUNCTIONAL;
  if (d < 0.75) return WRECK_STATE.CRITICAL;
  return WRECK_STATE.HUSK;
}

// deterministic hash -> 0..1, same shape as the celestial derelict's randSeed
function rnd(seed, n) {
  let h = (seed ^ (n * 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const lerp = (a, b, t) => a + (b - a) * t;
const mixC = (a, b, t) => [
  Math.max(0, Math.min(255, Math.round(lerp(a[0], b[0], t)))),
  Math.max(0, Math.min(255, Math.round(lerp(a[1], b[1], t)))),
  Math.max(0, Math.min(255, Math.round(lerp(a[2], b[2], t)))),
];
const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

function centroid(f) {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of f.p) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = f.p.length || 1;
  return [x / n, y / n, z / n];
}

/**
 * Damage a built morph.
 *
 * @param {Array} faces        output of buildRover / buildWalker / buildShip
 * @param {object} opts
 *   state    one of WRECK_STATE (preferred -- keeps the three reads distinct)
 *   damage   raw 0..1, overrides `state` if given
 *   seed     integer; the same seed always yields the same wreck
 *   phase    0..1 animation clock, drives light flicker only
 *   grounded settle the machine as it fell (default true)
 * @returns {Array} a new face list; the input is not mutated
 */
export function wreckMorph(faces, opts = {}) {
  const seed = (opts.seed | 0) ^ 0x00d5;
  const dmg =
    opts.damage != null
      ? Math.max(0, Math.min(1, opts.damage))
      : stateToDamage(opts.state || WRECK_STATE.CRITICAL, rnd(seed, 3));
  if (dmg <= 0) return faces;
  const phase = (((opts.phase || 0) % 1) + 1) % 1;
  const grounded = opts.grounded !== false;

  // extent, so every threshold below is relative to the machine's own size and
  // the pass works unchanged on a buggy, a bot or a ship
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  for (const f of faces)
    for (const p of f.p)
      for (let i = 0; i < 3; i++) {
        if (p[i] < lo[i]) lo[i] = p[i];
        if (p[i] > hi[i]) hi[i] = p[i];
      }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;

  // ── BREACHES ──────────────────────────────────────────────────────────────
  // The bible names these directly. Holes are torn as CLUSTERS, not as scattered
  // dropped faces: a hull with random single faces missing reads as a rendering
  // fault, while a hull with two or three ragged holes reads as something that
  // was hit. Count and radius both climb with damage.
  const breachN = dmg < 0.3 ? 0 : Math.round(lerp(1, 5, (dmg - 0.3) / 0.7));
  const breaches = [];
  for (let i = 0; i < breachN; i++) {
    breaches.push({
      c: [
        lerp(lo[0], hi[0], rnd(seed, i * 7 + 11)),
        lerp(lo[1], hi[1], rnd(seed, i * 7 + 12)),
        lerp(lo[2], hi[2], rnd(seed, i * 7 + 13)),
      ],
      r: size * lerp(0.06, 0.17, rnd(seed, i * 7 + 14)) * lerp(0.6, 1.4, dmg),
    });
  }

  const out = [];
  let fi = 0;
  for (const f of faces) {
    fi++;
    const c = centroid(f);

    let torn = false;
    let edge = 0; // 0..1 proximity to a breach lip, for charring the rim
    for (const b of breaches) {
      const d = Math.hypot(c[0] - b.c[0], c[1] - b.c[1], c[2] - b.c[2]);
      if (d < b.r) {
        torn = true;
        break;
      }
      if (d < b.r * 1.8) edge = Math.max(edge, 1 - (d - b.r) / (b.r * 0.8));
    }
    if (torn) continue;

    // ── SCORCH ──────────────────────────────────────────────────────────────
    // Patchy, not uniform. A flat darken of the whole machine reads as a palette
    // swap; scorch has to sit in blotches with clean metal between them for the
    // eye to call it burnt. Low-frequency spatial hash gives the blotches, and
    // the rim of every breach is charred hardest.
    const bl = rnd(
      seed,
      (Math.floor(c[0] / (size * 0.18)) * 73856093) ^ (Math.floor(c[2] / (size * 0.18)) * 19349663),
    );
    let burn = Math.max(0, dmg * 1.15 * (0.35 + bl * 0.9) - 0.18);
    burn = Math.max(burn, edge * 0.85);
    burn = Math.min(1, burn);

    let col = f.b;
    if (burn > 0.01) col = mixC(col, rnd(seed, fi * 3 + 5) < 0.4 ? SCORCH : CHAR, burn * 0.9);

    // HEAT AT THE RIM. Flame was tried as geometry -- billboarded tongues
    // guttering on `phase` -- and pulled: animated panels read as cardboard stuck
    // to the hull rather than as fire. The information they carried was worth
    // keeping though, since a breached hull looks the same an hour after it died
    // and a week after, so freshness now lives in the RIM COLOUR instead. Metal
    // around a fresh tear glows down through the flame ramp into char, and a wreck
    // that has gone cold has no glow left at all. Static, no panels, and it still
    // says how recently this happened.
    if (edge > 0.25 && dmg < 0.72) {
      const heat = Math.min(1, (edge - 0.25) / 0.5) * (dmg < 0.3 ? 0 : 1);
      if (heat > 0.02) {
        const cool = Math.max(0, Math.min(1, (dmg - 0.3) / 0.42));
        const stop = WRECK_FLAME[Math.min(WRECK_FLAME.length - 1, 1 + Math.floor(cool * 2.4))];
        col = mixC(col, stop, heat * 0.72 * (1 - cool * 0.45));
      }
    }

    // ── POWERED FLICKER vs DEAD-DARK ────────────────────────────────────────
    // The derelict row's exact language. Emissive faces are identified by being
    // markedly brighter than the hull around them, so this needs no tagging in
    // the builders and survives any palette. A FUNCTIONAL find keeps its lights
    // and stutters them; past critical they go dead-dark for good, which is the
    // single clearest tell that a machine is beyond claiming.
    if (lum(f.b) > 190) {
      if (dmg < 0.38) {
        const on = rnd(seed, fi * 11 + Math.floor(phase * 8) * 977) > 0.28;
        col = on ? mixC(f.b, EMBER_HOT, 0.15) : mixC(CHAR, EMBER, 0.25);
      } else if (dmg < 0.75) {
        const on = rnd(seed, fi * 11 + Math.floor(phase * 8) * 977) > 0.82;
        col = on ? mixC(f.b, EMBER, 0.5) : CHAR;
      } else {
        col = SCORCH; // dead-dark
      }
    }

    out.push({ p: f.p.map((p) => [p[0], p[1], p[2]]), b: col, n: f.n, w: f.w });
  }

  // ── BUCKLE ────────────────────────────────────────────────────────────────
  // Panels crumple. Displacement runs on UNIQUE vertices: the builders share
  // corner arrays between adjacent faces (the ship's sweep pass carries the same
  // warning), so displacing per-face would tear welded seams apart and the hull
  // would come to pieces along every edge. Faces were deep-copied above, so a
  // Set over the new points is safe and does not touch the caller's model.
  const amp = size * 0.022 * Math.max(0, dmg - 0.15);
  if (amp > 1e-4) {
    const seen = new Set();
    let vi = 0;
    for (const f of out)
      for (const p of f.p) {
        if (seen.has(p)) continue;
        seen.add(p);
        vi++;
        p[0] += (rnd(seed, vi * 3 + 101) - 0.5) * amp * 2;
        p[1] += (rnd(seed, vi * 3 + 102) - 0.5) * amp * 2;
        p[2] += (rnd(seed, vi * 3 + 103) - 0.5) * amp * 2;
      }
  }

  // ── SETTLE ────────────────────────────────────────────────────────────────
  // A wreck lies where it fell. Roll and pitch grow with damage and the whole
  // body drops so it rests in the dirt rather than hovering at its driving
  // height. Applied last, over the buckled geometry, so the tilt carries the
  // deformation with it.
  if (grounded && dmg > 0.3) {
    const k = (dmg - 0.3) / 0.7;
    const roll = (rnd(seed, 41) - 0.5) * 0.9 * k;
    const pitch = (rnd(seed, 42) - 0.5) * 0.5 * k;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const seen = new Set();
    const pts = [];
    for (const f of out)
      for (const p of f.p) {
        if (seen.has(p)) continue;
        seen.add(p);
        pts.push(p);
        const y = p[1];
        const z = p[2] - lo[2];
        const y2 = y * cr - z * sr;
        const z2 = y * sr + z * cr;
        const x2 = p[0] * cp - z2 * sp;
        const z3 = p[0] * sp + z2 * cp;
        p[0] = x2;
        p[1] = y2;
        p[2] = z3 + lo[2];
      }
    // RE-SEAT on the ground. Rolling a wide body raises its vertical extent --
    // canting a ship 25 degrees turned 31 units of span into height, so the wreck
    // ended up TALLER than the intact machine and hanging above the spot it fell
    // on. Find the new lowest point and drop the whole thing back onto the
    // original ground line, then settle it slightly into the dirt.
    let nlo = 1e9;
    for (const p of pts) if (p[2] < nlo) nlo = p[2];
    const reseat = nlo - lo[2] + (hi[2] - lo[2]) * 0.06 * k;
    for (const p of pts) p[2] -= reseat;
  }

  return out;
}
