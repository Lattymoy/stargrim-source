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
// Smoke runs dark to pale as it disperses. The old ramp ended on SCORCH (12,14,18),
// nearly black, so the column DARKENED as it climbed -- the wrong way round. DMG.smoke
// (#363b44) was the old mid stop and SOOT sits just under it.
const SOOT = [38, 40, 47];
const ASH = [136, 140, 150];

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
  const prep = prepareWreck(faces, opts);
  return prep.all(opts.phase || 0);
}

/**
 * Split the wreck into its STATIC half and its moving half.
 *
 * Everything except the fire -- breaches, scorch, lights, buckling, settling -- is
 * fixed for a given (state, seed) and never changes again. The fire is the only
 * part that reads `phase`.
 *
 * A caller repainting a burning wreck eight times a second was running the whole
 * pass each time, so a quarter of every repaint went on recomputing a hull that
 * could not have changed. `prepareWreck` does that work once and hands back the
 * hull plus a `fire(phase)` closure, so a repaint costs only what actually moves.
 *
 * Same arguments as wreckMorph. Returns { hull, fire(phase), all(phase) }.
 */
export function prepareWreck(faces, opts = {}) {
  const seed = (opts.seed | 0) ^ 0x00d5;
  const dmg =
    opts.damage != null
      ? Math.max(0, Math.min(1, opts.damage))
      : stateToDamage(opts.state || WRECK_STATE.CRITICAL, rnd(seed, 3));
  // zero damage is a no-op, but it still has to answer the split contract rather
  // than handing back a bare array the caller cannot call .all() on
  if (dmg <= 0) return { hull: faces, fire: () => [], all: () => faces };
  // `phase` is no longer read here -- only the fire closure below uses it, and it
  // takes its own, which is what lets a caller repaint the fire without redoing
  // any of the static work.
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
  // A BREACH HAS TO BE ON THE HULL, NOT IN ITS BOUNDING BOX.
  //
  // These were placed by lerping between lo and hi -- a uniform point inside the AABB.
  // For any non-convex machine that is mostly AIR: a ship's wings, a walker's legs, the
  // gap under a chassis. So the hole, and the fire and smoke rooted on it, opened in
  // empty space beside the wreck. Measured before this change, every wreck of every form
  // was affected -- 120 of 120 -- with fire roots up to 27 units clear of the hull, on a
  // buggy only 13 units long.
  //
  // Anchoring to a face centroid guarantees attachment and reads better besides: damage
  // lands where there is structure to damage. rnd() is a hash of (seed, k) rather than a
  // stream, so choosing differently here shifts nothing downstream.
  for (let i = 0; i < breachN; i++) {
    const host = faces[Math.floor(rnd(seed, i * 7 + 11) * faces.length) % faces.length];
    const c = [0, 0, 0];
    for (const q of host.p) {
      c[0] += q[0];
      c[1] += q[1];
      c[2] += q[2];
    }
    c[0] /= host.p.length;
    c[1] /= host.p.length;
    c[2] /= host.p.length;
    breaches.push({
      c,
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
    // Patchy, not uniform: a flat darken reads as a palette swap, and the eye only
    // calls it burnt when there is clean metal between the burns.
    //
    // The pattern is SMOOTH -- summed sines, not a quantised bucket. An earlier
    // version hashed position into cells of size * 0.18, which on a 45-unit ship
    // is 8.25 units, about five cells across the whole hull: that does not paint
    // blotches, it paints hard-edged axis-aligned rectangles.
    //
    // And it RADIATES FROM THE DAMAGE rather than from an arbitrary grid. Metal is
    // blackest at the breach rims and fades outward, which is what actually happens
    // and what makes a burn look like it belongs to the hole beside it.
    const px = c[0] / size;
    const py = c[1] / size;
    const pz = c[2] / size;
    const so = rnd(seed, 907) * 6.28;
    const grain =
      0.5 +
      0.34 * Math.sin(px * 7.1 + pz * 4.3 + so) +
      0.22 * Math.sin(py * 11.7 - px * 5.9 + so * 1.7) +
      0.14 * Math.sin(pz * 17.3 + py * 9.1 - so * 2.3);

    let near = 0;
    for (const b of breaches) {
      const d = Math.hypot(c[0] - b.c[0], c[1] - b.c[1], c[2] - b.c[2]);
      const reach = b.r * 3.2;
      if (d < reach) near = Math.max(near, 1 - d / reach);
    }
    near *= near; // tighten the halo so it hugs the hole

    let burn = Math.max(0, dmg * 0.85 * (0.25 + grain * 0.75) - 0.16);
    burn = Math.max(burn, near * (0.35 + 0.65 * dmg));
    burn = Math.max(burn, edge * 0.9);
    // A FLOOR THAT DOES NOT DEPEND ON WHERE THE HOLES LANDED.
    //
    // The grain term above bottoms out at 0.05 when dmg is 1 and grain is 0, so a
    // low-grain face on a HUSK stayed near its original colour -- including an emissive
    // one. It only read as dead-dark because a breach halo usually happened to cover it,
    // which made "everything charred, nothing lit" an accident of breach placement. Move
    // the breaches and a light survives on a husk, which is exactly what happened when
    // they were anchored to the hull.
    //
    // Squared so CRITICAL keeps its variety (0.5 -> 0.21) while a husk cannot escape it.
    burn = Math.max(burn, dmg * dmg * 0.85);
    burn = Math.min(1, burn);

    let col = f.b;
    if (burn > 0.01) col = mixC(col, rnd(seed, fi * 3 + 5) < 0.4 ? SCORCH : CHAR, burn * 0.9);

    // ── LIGHTS: ONE STATE, NO FLICKER ───────────────────────────────────────
    // Emissive faces are found by being markedly brighter than the hull around
    // them, so this needs no tagging in the builders and survives any palette.
    //
    // They used to stutter on `phase`, chosen per face and binary. On a low-poly
    // hull every emissive face is a whole PANEL, so that did not read as a light
    // stuttering -- it read as 21 panels of 402 switching independently every
    // step, a strobing patchwork bolted to the hull. Cut entirely at Mac's call.
    // The lights hold one state per wreck state and the only thing that moves on
    // a wreck is the fire.
    if (lum(f.b) > 190) {
      if (dmg < 0.38)
        col = mixC(f.b, EMBER, 0.22); // still powered, running warm
      else if (dmg < 0.75)
        col = mixC(CHAR, EMBER, 0.3); // barely alive
      else col = SCORCH; // dead-dark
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
  let settleP = null;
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
    // the same transform, exposed so the breach centres can follow the hull
    settleP = (q) => {
      const y = q[1];
      const z = q[2] - lo[2];
      const y2 = y * cr - z * sr;
      const z2 = y * sr + z * cr;
      return [q[0] * cp - z2 * sp, y2, q[0] * sp + z2 * cp + lo[2] - reseat];
    };
  }

  const hull = out;

  // Everything above is fixed for this (state, seed). Only what follows moves.
  const makeFire = (phase) => {
    const out = [];
    // ── FIRE ────────────────────────────────────────────────────────────────
    // Fire is a CLOCK, not a decoration. It says the wreck is FRESH, which is the
    // one thing the silhouette cannot tell you: a breached hull looks the same an
    // hour later and a week later. So flame peaks at CRITICAL -- the machine that
    // just died -- and is gone from a husk, which the bible already wants dead-dark.
    //
    // This runs AFTER the settle, deliberately. Emitted before it, the flames were
    // rotated with the hull, so a wreck canted 25 degrees burned sideways. Fire
    // rises vertically however the machine came to rest, and the breach centres are
    // pushed through the same settle transform so the fires stay in their holes.
    //
    // Since the light flicker was cut, this is the ONLY thing that moves on a wreck.
    const FIRE_LO = 0.25;
    const FIRE_HI = 0.8;
    const fire =
      dmg < FIRE_LO || dmg > FIRE_HI
        ? 0
        : Math.sin(((dmg - FIRE_LO) / (FIRE_HI - FIRE_LO)) * Math.PI);
    if (fire > 0.02 && breaches.length) {
      // A tongue is built from more stops than the ramp has, interpolated, so the
      // colour runs continuously from a white-hot core up into smoke instead of
      // stepping through four flat bands. SEG is the detail knob.
      const SEG = 7;
      const rampAt = (u) => {
        const n = WRECK_FLAME.length - 1;
        const x = Math.max(0, Math.min(0.999, u)) * n;
        const i = Math.floor(x);
        return mixC(WRECK_FLAME[i], WRECK_FLAME[Math.min(n, i + 1)], x - i);
      };
      for (let bi = 0; bi < breaches.length; bi++) {
        const b0 = breaches[bi];
        const b = { r: b0.r, c: settleP ? settleP(b0.c) : b0.c };
        const tongues = 5 + Math.round(fire * 8);
        for (let ti = 0; ti < tongues; ti++) {
          const k = bi * 31 + ti * 7;
          // each tongue lives, dies and returns on its own cycle -- never all at once
          const life = (rnd(seed, k + 61) + phase * (0.6 + rnd(seed, k + 62) * 0.9)) % 1;
          if (life > 0.82) continue;
          // breathes rather than collapsing. Note the 0.5 + 0.5 * sin: writing
          // `0.72 + 0.28 * sin` treats a -1..1 sine as if it ran 0..1 and quietly
          // sets the real floor to 0.44, which halves every flame.
          const gut =
            0.72 + 0.28 * (0.5 + 0.5 * Math.sin(life * Math.PI * 2 + rnd(seed, k + 63) * 6.28));
          const h = size * (0.12 + 0.11 * rnd(seed, k + 64)) * fire * gut;
          if (h < size * 0.004) continue;
          // Rooted just inside the rim, so the fire reads as coming OUT of the hole --
          // but CLAMPED, because the rim is not guaranteed to be over metal. A breach
          // radius scales with the whole machine (size * 0.06..0.17), so on a 44-unit
          // ship a hole in a thin wing has a rim reaching well past the wing, and a
          // tongue emitted out there burns in mid-air. Measured after anchoring the
          // breach centres, ship roots still stood up to 9.75 units clear of the hull.
          //
          // The centre is on the hull by construction now, so pulling the tongues in
          // toward it is the cheap correctness: they still ring the hole, they just
          // cannot reach past what the hole was torn in.
          const ang = rnd(seed, k + 65) * Math.PI * 2;
          const rr = Math.min(b.r, size * 0.055) * (0.15 + 0.5 * rnd(seed, k + 66));
          const bx = b.c[0] + Math.cos(ang) * rr;
          const by = b.c[1] + Math.sin(ang) * rr;
          const bz = b.c[2];
          // Flame is scaled to the MACHINE, not to the hole. Scaling width off the
          // breach radius reads as reasonable and produces slabs: breaches run 5-8
          // units on a 44-unit ship, so a big hole grew a 3.5-unit-wide tongue.
          const wid = size * (0.013 + 0.011 * rnd(seed, k + 67));
          const lx = (rnd(seed, k + 68) - 0.5) * h * 0.2 * gut;
          const ly = (rnd(seed, k + 69) - 0.5) * h * 0.2 * gut;
          // the tip wanders independently of the base, so tongues curl rather than
          // leaning as straight sticks
          const curl = rnd(seed, k + 70) * 6.28;
          for (let sgi = 0; sgi < SEG; sgi++) {
            const t0 = sgi / SEG;
            const t1 = (sgi + 1) / SEG;
            // width falls away on a curve, not linearly: fat at the base, drawn to
            // a point at the tip, which is the shape that reads as flame
            const prof = (t) => Math.pow(1 - t, 0.75) * (1 - t * 0.12);
            const w0 = wid * prof(t0);
            const w1 = wid * prof(t1);
            const sway = (t) =>
              Math.sin(curl + t * 2.6 + phase * 6.28 * (0.5 + rnd(seed, k + 71))) * h * 0.09 * t;
            const z0 = bz + h * t0;
            const z1 = bz + h * t1;
            const x0 = bx + lx * t0 + sway(t0);
            const x1 = bx + lx * t1 + sway(t1);
            const y0 = by + ly * t0 + sway(t0) * 0.6;
            const y1 = by + ly * t1 + sway(t1) * 0.6;
            // hottest at the root, cooling into smoke at the tip. The bottom eighth
            // is pushed past the ramp's own top stop into EMBER_HOT so the base has
            // a white core rather than starting at pale orange.
            const u0 = t0 * 1.05;
            const cB = t0 < 0.14 ? mixC(EMBER_HOT, WRECK_FLAME[0], t0 / 0.14) : rampAt(u0);
            out.push({
              p: [
                [x0, y0 - w0, z0],
                [x0, y0 + w0, z0],
                [x1, y1 + w1, z1],
                [x1, y1 - w1, z1],
              ],
              b: cB,
              n: [0.45, 0.35, 0.82],
              w: null,
              fire: 1,
            });
          }
          // EMBERS: specks lifting off the tip and cooling as they go. Cheap (one
          // quad each) and they are what stops a tongue looking like a solid painted
          // shape -- the eye reads the scatter above the flame as heat.
          const sparks = 2 + Math.round(rnd(seed, k + 72) * 4 * fire);
          for (let si = 0; si < sparks; si++) {
            const sk = k * 5 + si * 13;
            const rise = ((rnd(seed, sk + 81) + phase * 1.6) % 1) * 1.5;
            if (rise > 1.25) continue;
            const sz = bz + h * (1 + rise * 0.85);
            const sp = wid * 0.42 * (1 - rise * 0.5);
            if (sp <= 0) continue;
            const sx = bx + lx + (rnd(seed, sk + 82) - 0.5) * h * 0.42 * rise;
            const sy = by + ly + (rnd(seed, sk + 83) - 0.5) * h * 0.42 * rise;
            out.push({
              p: [
                [sx - sp, sy - sp, sz],
                [sx + sp, sy - sp, sz],
                [sx + sp, sy + sp, sz],
                [sx - sp, sy + sp, sz],
              ],
              b: mixC(EMBER_HOT, WRECK_FLAME[WRECK_FLAME.length - 1], Math.min(1, rise * 0.9)),
              n: [0.45, 0.35, 0.82],
              w: null,
              fire: 1,
            });
          }

          // ── SMOKE ────────────────────────────────────────────────────────────
          // Smoke is what makes a burning wreck legible from a distance: the flame
          // is at hull scale, but the column above it is several times the machine's
          // own height and is the part you see first across a field.
          //
          // It behaves nothing like the flame and is built that way. It EXPANDS as it
          // climbs where the flame narrows, it DRIFTS steadily off-axis instead of
          // swaying about a root, it cools from the ramp's smoke stop toward the
          // scorch value so the top of the column dissolves into the sky rather than
          // ending on a hard edge, and it runs at a fraction of the flame's tongue
          // count so it reads as a few fat volumes rather than a comb of thin ones.
          if (ti % 2 === 0) {
            // PUFFS, not a ribbon. The first version emitted one connected quad strip
            // that widened as it rose, which in a flat-shaded opaque renderer draws a
            // solid straight-sided wedge -- it read as a shadow cast upward rather than
            // as smoke, and being that wide it buried the fire underneath it (249 flame
            // faces survived as 24 lit pixels, measured).
            //
            // Three things make it read as smoke instead:
            //   DISCRETE, WITH GAPS. Separated volumes let the eye see individual
            //   puffs, and the gaps let the flame show through near the base.
            //   LIGHTENS AS IT CLIMBS. Soot is dark at the source and disperses pale.
            //   The old ramp cooled toward SCORCH (12,14,18), which is nearly black, so
            //   the column got DARKER as it rose -- backwards.
            //   THINS OUT. The puffs grow but also scatter further apart with height,
            //   so the top of the column breaks up instead of ending on an edge.
            const PUFFS = 7;
            const sh = h * (3.1 + 2.4 * rnd(seed, k + 91));
            const drift = (rnd(seed, k + 92) - 0.5) * sh * 0.55;
            const drifty = (rnd(seed, k + 93) - 0.5) * sh * 0.55;
            const churn = rnd(seed, k + 94) * 6.28;
            // clear of the flame tip, so the fire is not painted over
            const root = bz + h * 1.02;
            for (let mi = 0; mi < PUFFS; mi++) {
              const t = (mi + 0.5) / PUFFS;
              // each puff is its own volume: a gap is left between it and the next
              const half = (sh / PUFFS) * (0.3 + 0.16 * t);
              const cz = root + sh * t;
              // widens off the flame, but nothing like the old 8.4x -- a plume that
              // wide is a wall
              const rad = wid * (1.0 + 4.8 * Math.pow(t, 0.7));
              const bil = Math.sin(churn + t * 3.1 + phase * 6.28 * 0.35) * sh * 0.1 * (0.3 + t);
              // scatter grows with height: dispersal, and it breaks the silhouette
              const sc = (n) => (rnd(seed, k + n + mi * 7) - 0.5) * rad * 1.5 * t;
              const cx = bx + lx + drift * t + bil + sc(120);
              const cy = by + ly + drifty * t + bil * 0.7 + sc(140);
              // dark soot at the source, pale ash at the top
              const base =
                t < 0.16
                  ? mixC(WRECK_FLAME[WRECK_FLAME.length - 1], SOOT, t / 0.16)
                  : mixC(SOOT, ASH, Math.min(1, (t - 0.16) / 0.84));
              // two quads crossed through the puff centre, so it holds a rounded
              // silhouette from any heading instead of turning edge-on
              for (let q = 0; q < 2; q++) {
                const a = q ? Math.PI / 2 : 0;
                const ux = Math.cos(a) * rad;
                const uy = Math.sin(a) * rad;
                out.push({
                  p: [
                    [cx - ux, cy - uy, cz - half],
                    [cx + ux, cy + uy, cz - half],
                    [cx + ux, cy + uy, cz + half],
                    [cx - ux, cy - uy, cz + half],
                  ],
                  b: base,
                  // tilt the normal per puff so neighbours do not all take the same
                  // shading band and flatten into one mass
                  n: [0.35 + 0.3 * Math.sin(churn + mi), 0.25, 0.87],
                  w: null,
                  fire: 1,
                  smoke: 1,
                });
              }
            }
          }
        }
      }
    }

    return out;
  };

  return {
    hull,
    fire: (phase) => makeFire((((phase || 0) % 1) + 1) % 1),
    all: (phase) => hull.concat(makeFire((((phase || 0) % 1) + 1) % 1)),
  };
}
