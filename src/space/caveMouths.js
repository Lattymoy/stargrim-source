// ── CAVE MOUTHS: where a planet's surface opens into a cavern.
//
// Cavern Integration Arc, Phase A. Placed exactly the way [[wreckSites]] and
// [[encounterZones]] place their things, and for the same reason: a coarse grid
// of CELLS, each of which may deterministically host one mouth, gated by a hash
// so only a fraction do. Every mouth is a pure function of (cell, seed) --
// nothing is stored, and the mouth at a given spot is the same mouth forever, on
// every device, without a save file knowing it exists.
//
// This module owns ONLY the math. It does not import a cavern, a bake or a
// renderer: it hands back a descriptor, and the scene turns that into a place by
// feeding the canonical cavern seed to the assembler. Keeping it pure is what
// makes the distribution testable in isolation, which is why the two modules it
// copies are shaped this way.
//
// WHY MOUTHS ARE RARER THAN WRECKS. A wreck is a thing you look at and drive on
// from; a mouth is a door out of the surface scene entirely, and Mac's framing --
// "planet surfaces will be cavern entrances and exits" -- makes a PAIR of them a
// route through terrain. Two mouths close together are a shortcut worth nothing.
// So the cell is large and the gate is tight, and the pairing (Phase C) will look
// for a partner at a distance rather than the nearest one.

import { isSurfaceGroundCloudOccluded } from './surfaceGroundVisibility.js';

function hashi(i, j, s) {
  let h = (i | 0) * 374761393 + (j | 0) * 668265263 + (s | 0) * 144124211;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The mouth in a cell, or null when the cell's gate is closed (most cells).
 * @param {number} ci cell index, x
 * @param {number} cj cell index, y
 * @param {number} cs cell size, world units
 * @param {number} seed the planet's own seed
 */
// DRY GROUND, injected -- see the same note in encounterZones.js. A cave mouth is a hole
// in the ground, and a hole under a lake is not a way in. (Mac, 2026-07-21.)
let _dry = null;
/** @param {null | ((x:number,y:number)=>boolean)} fn */
export function setMouthDryTest(fn) {
  _dry = typeof fn === 'function' ? fn : null;
}

export function mouthForCell(ci, cj, cs, seed) {
  // gate: salted differently from the wreck and zone gates, so a mouth is an
  // independent draw and CAN share ground with either. A wreck outside a cave
  // mouth reads as somebody who did not make it back out.
  const g = hashi(ci, cj, seed ^ 0x3c0e);
  if (g > MOUTH_CHANCE) return null;

  // jitter inside the cell so mouths never sit on a lattice
  const jx = hashi(ci, cj, seed ^ 0x0e1) - 0.5;
  const jy = hashi(ci, cj, seed ^ 0x0e2) - 0.5;
  const x = (ci + 0.5 + jx * MOUTH_JITTER) * cs;
  const y = (cj + 0.5 + jy * MOUTH_JITTER) * cs;
  if (_dry !== null && !_dry(x, y)) return null; // a hole under a lake is not a way in

  // WHICH WAY IT FACES. A mouth is cut into a hillside, so it has an outward
  // normal on the surface just as it does inside the cavern -- and the cavern
  // side already ranks its openings by facing, because a fixed camera can only
  // see some of them. Kept as an angle rather than a compass point: the surface
  // camera turns with the player, so nothing here needs to prefer one heading.
  const face = hashi(ci, cj, seed ^ 0x0e3) * Math.PI * 2;

  // SIZE. The cavern side paints its opening across a whole wall; the surface
  // side should read at the same scale from outside, so the mouth carries its
  // own width and the two ends can agree rather than each guessing.
  const w = MOUTH_W_MIN + hashi(ci, cj, seed ^ 0x0e4) * (MOUTH_W_MAX - MOUTH_W_MIN);

  // THE CAVERN BEHIND IT. Derived here so that a mouth and its cavern are one
  // fact: walk into the same hillside twice and it is the same place. Phase C
  // replaces this with a seed derived from the mouth PAIR -- a cave being a
  // route rather than a pocket -- and this single-ended form is what a dead-end
  // cavern will keep using.
  const cavernSeed = (hashi(ci, cj, seed ^ 0x0e5) * 0xffffffff) >>> 0;

  return { ci, cj, x, y, face, w, cavernSeed };
}

/**
 * Every mouth within `reach` cells of a world point. `walkable` (optional) drops
 * mouths that landed somewhere the player could never stand -- deep water, a
 * cliff -- the same clause wrecksNear takes.
 */
export function mouthsNear(wx, wy, cs, seed, walkable, reach = 2) {
  // Render-scoped cloud culling only. The scene restores the flag immediately
  // after painting, so update, collision and interaction queries still receive
  // the deterministic mouth set.
  if (isSurfaceGroundCloudOccluded()) return [];
  const ci0 = Math.floor(wx / cs);
  const cj0 = Math.floor(wy / cs);
  const out = [];
  for (let di = -reach; di <= reach; di++)
    for (let dj = -reach; dj <= reach; dj++) {
      const m = mouthForCell(ci0 + di, cj0 + dj, cs, seed);
      if (!m) continue;
      if (walkable && !walkable(m.x, m.y)) continue;
      out.push(m);
    }
  return out;
}

/** squared distance from a mouth to a point (no sqrt in the hot path) */
export function distSqTo(mouth, px, py) {
  const dx = mouth.x - px,
    dy = mouth.y - py;
  return dx * dx + dy * dy;
}

/** the nearest of a set, or null. The scene uses this for the enter prompt. */
export function nearestMouth(mouths, px, py) {
  let best = null,
    bd = Infinity;
  for (const m of mouths) {
    const d = distSqTo(m, px, py);
    if (d < bd) {
      bd = d;
      best = m;
    }
  }
  return best;
}

/**
 * Is the player close enough to enter? A mouth is entered by walking into it, the way the
 * surface already handles its own contact events -- no prompt, no button.
 *
 * THE HOLE YOU CAN SEE IS THE HOLE YOU ENTER (Mac 2026-07-21: "I found the sinkhole but
 * couldn't go into it"). This was a fixed 26 units while the sinkhole is DRAWN at HOLE_FRAC
 * of its own width -- so a 130-unit mouth showed a hole 56 units across and only accepted you
 * within 26 of its centre. The middle 47% of what you were looking at. Both now derive from
 * the same width and the same fraction, so they cannot disagree again.
 */
export function mouthRadius(mouth) {
  return (mouth.w * 0.5 * HOLE_FRAC) / 1;
}
/**
 * Is this world point INSIDE the hole -- the part you cannot stand on? A sinkhole is a hole:
 * you walk up to its rim and stop, you do not stroll across it (Mac 2026-07-21: footsteps
 * "shouldnt shoe up on the caverns or be able to be walked on"). Entry is the interact
 * button now, so nothing needs to walk in.
 */
export function inMouthHole(mouth, px, py) {
  const r = mouthRadius(mouth);
  return distSqTo(mouth, px, py) < r * r;
}

/**
 * Close enough to USE it. Wider than the hole itself, because you stand at the rim and press
 * interact rather than standing in a hole you cannot stand in.
 */
export function nearMouth(mouth, px, py) {
  const r = mouthRadius(mouth) + REACH_PAD;
  return distSqTo(mouth, px, py) <= r * r;
}

export function atMouth(mouth, px, py) {
  const r = mouthRadius(mouth);
  return distSqTo(mouth, px, py) <= r * r;
}

/**
 * THE PARTNER (Cavern Integration Arc, Phase C).
 *
 * Mac's framing: a cavern connects two surface mouths, so its exit puts you somewhere else on
 * the planet. That only works if both ends agree about which cavern they are, and nothing is
 * stored -- so the pairing has to be SYMMETRIC by construction, computable from either end.
 *
 * The rule is MUTUAL BEST. Each mouth scores every other mouth within reach and takes its
 * favourite; a pair exists only when the two choose each other. That is symmetric for free --
 * "A's favourite is B and B's favourite is A" reads the same from either side -- where any
 * rule of the form "nearest" or "first found" is not: B's nearest is often some third mouth,
 * and then the cavern you walk out of is not the one you walked into.
 *
 * The score prefers DISTANCE. A cave that comes out fifty metres away is a hole; one that
 * comes out across a mountain is a route, and a route is the reason to go through rather than
 * around. Ties break on the cell index, which is stable everywhere.
 *
 * A mouth with no mutual partner is a DEAD END -- a single-mouth cavern. That answers the
 * question the arc left open (whether every cavern is a through-route) with geography rather
 * than a roll: most mouths pair, some do not, and which is which is a fact about the planet.
 */
export function partnerFor(mouth, cs, seed, walkable, reach = PAIR_REACH) {
  const best = (m) => {
    let pick = null,
      score = -Infinity;
    for (const o of mouthsNear(m.x, m.y, cs, seed, walkable, reach)) {
      if (o.ci === m.ci && o.cj === m.cj) continue;
      const d = Math.sqrt(distSqTo(o, m.x, m.y));
      if (d < PAIR_MIN_DIST) continue; // too close to be worth a tunnel
      // farther is better; the cell index breaks a tie the same way from either end
      const sc = d * 1000 + ((o.ci * 31 + o.cj) % 1000);
      if (sc > score) {
        score = sc;
        pick = o;
      }
    }
    return pick;
  };
  const mine = best(mouth);
  if (!mine) return null;
  const theirs = best(mine);
  if (!theirs || theirs.ci !== mouth.ci || theirs.cj !== mouth.cj) return null;
  return mine;
}

/** True when two descriptors name the same deterministic surface mouth. */
export function sameMouthCell(a, b) {
  return !!a && !!b && a.ci === b.ci && a.cj === b.cj;
}

/**
 * The canonical endpoint order for a through cavern. It is based only on the mouth cells, so
 * both surface ends produce the same `entrance` and `exit` objects. This order is the one source
 * for seed hashing, cavern-side opening identity and surface return destinations.
 */
export function orderedMouthPair(a, b) {
  const aFirst = a.ci < b.ci || (a.ci === b.ci && a.cj <= b.cj);
  return aFirst ? { entrance: a, exit: b } : { entrance: b, exit: a };
}

/**
 * The seed of the cavern BETWEEN two mouths. Order-independent by construction: the two cells
 * are sorted before hashing, so walking in from either end computes the same number and finds
 * the same place. A cave is a place, not a roll.
 */
export function pairSeed(a, b) {
  const { entrance: p, exit: q } = orderedMouthPair(a, b);
  let h = (p.ci * 374761393 + p.cj * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h = (h + q.ci * 2246822519 + q.cj * 3266489917) | 0;
  h = Math.imul(h ^ (h >>> 15), 2654435761) | 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * The cavern a mouth opens. Paired mouths return one canonical seed, one canonical endpoint
 * map, and which cavern opening this particular surface mouth owns. An unpaired mouth is a dead
 * end: both cavern openings return to the same surface mouth.
 */
export function cavernFor(mouth, cs, seed, walkable) {
  const partner = partnerFor(mouth, cs, seed, walkable);
  if (!partner) {
    return {
      seed: mouth.cavernSeed,
      partner: null,
      throughRoute: false,
      entryKind: 'entrance',
      ends: { entrance: mouth, exit: mouth },
    };
  }
  const ends = orderedMouthPair(mouth, partner);
  return {
    seed: pairSeed(ends.entrance, ends.exit),
    partner,
    throughRoute: true,
    entryKind: sameMouthCell(mouth, ends.entrance) ? 'entrance' : 'exit',
    ends,
  };
}

// ── tunables (exported so the scene + harness share one source of truth) ──
// The cell is larger than the wreck cell (520) and the gate tighter than its
// 0.05, for the reason in the header: a mouth is a door out of the scene, and a
// pair of them is a route. At 0.035 / cell 900 the mean spacing between mouths
// is on the order of ten thousand units -- minutes of driving -- so finding one
// is an event and finding its partner is a journey.
// Mac, 2026-07-21: "I dont see any caverns spawning." At 0.035 the lattice put a mouth
// every ~4,811 world units -- 5.7x rarer than a seam (836u) and 9x rarer than a fight
// (537u) -- while the green landmark only carries 1,600u. Measured from 3,000 random
// standing points, the nearest mouth averaged 2,433u away, a marker was visible from just
// 30% of the map, and the worst corner was 8,357u from anything. A cavern is a whole other
// place and should stay the rarest of the three, but not so rare it is never met.
// 0.12 puts a mouth every ~2,598u; 0.15 tightens that to ~2,324u (Mac, 2026-07-22:
// "increase the chance of finding a cavern slightly"). Still the rarest of the three by a
// clear margin -- a seam sits ~1,240u apart and a fight ~1,073u -- so the ordering the
// landmarks depend on holds, and a cavern is met a little sooner.
export const MOUTH_CHANCE = 0.15; // fraction of cells holding a mouth
export const MOUTH_CELL = 900; // world units per cell
export const MOUTH_JITTER = 0.6; // wander inside the cell
export const MOUTH_W_MIN = 70; // world units across, the narrow end
export const MOUTH_W_MAX = 130; // and the wide
// the drawn hole, as a fraction of the mouth's width -- and therefore the entry zone too.
// The renderer takes this same constant, which is the point: one number for what you see and
// what you can walk into.
export const HOLE_FRAC = 0.86;
// the pairing's own reach, in CELLS, and the shortest tunnel worth digging. Reach 3 at cell
// 900 searches ~5,400 units around a mouth -- far enough that a partner is a journey, near
// enough that the search is a handful of cells rather than a planet.
export const PAIR_REACH = 3;
export const PAIR_MIN_DIST = 1200;
// how far past the rim the interact prompt reaches: you stand at the edge, not in it
export const REACH_PAD = 22;
// how the drawn hole shrinks with distance. The surface's projection is ORTHOGRAPHIC -- projX
// carries no depth term, so nothing on it scales and a wreck 500 units off is the size of one
// at 50. A hole in the ground reads wrong that way (Mac: "the caverns are the same size
// regardless of distance"), so the sinkhole takes a falloff of its own. It is 1 at the
// camera's own position, which is what keeps the hole you SEE the hole you can USE at the
// moment it matters.
export const DIST_FALLOFF = 1400;
export function mouthDistScale(mouth, camX, camY) {
  const d = Math.hypot(mouth.x - camX, mouth.y - camY);
  return 1 / (1 + d / DIST_FALLOFF);
}
