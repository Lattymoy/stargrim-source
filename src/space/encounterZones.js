import { mouthForCell, mouthRadius, MOUTH_CELL } from './caveMouths.js';
// ── ENCOUNTER ZONES: procedural combat arenas over the limitless surface.
//
// The overworld is an infinite chunked plane. Encounter zones are placed the
// same way the terrain scatter is: a coarse grid of CELLS, each of which may
// deterministically host one zone, gated by a hash so only a fraction do and
// the result is a pure function of (cell, seed) -- no storage, stable forever.
//
// A zone is just a world point + radius + state. The SCENE owns the live
// fight (enemies, the energy wall, the camera); this module owns only the
// math that must be deterministic and is worth testing in isolation:
//   - where zones are (zonesNear)
//   - whether a candidate point is fightable ground (walkable gate, injected)
//   - the seal -> clear lifecycle (ZoneRuntime)
//
// Smash/Grow shape: walking into an idle zone SEALS it (a hard ring boxes
// you in); you clear the wave; the ring lifts; the zone never re-arms.

// The jittered centre of a cell, gate or no gate. Split out because the radius clamp
// below must measure against POTENTIAL neighbours, not surviving ones: if a closed gate
// let its neighbour grow, two zones would size themselves differently depending on which
// was evaluated first, and zoneForCell has to answer the same for a cell whoever asks.
function cellCentre(ci, cj, cs, seed) {
  const jx = hashi(ci, cj, seed ^ 0x11) - 0.5;
  const jy = hashi(ci, cj, seed ^ 0x29) - 0.5;
  return [(ci + 0.5 + jx * CELL_JITTER) * cs, (cj + 0.5 + jy * CELL_JITTER) * cs];
}

// ZONE PLACEMENT IS CACHED for the same reason seam placement is: zonesNear runs every
// frame from three call sites, and the answer for a cell cannot change within a surface.
// The separation clamp costs eight neighbour-centre evaluations per zone, which took the
// reach-8 confine lookup from 14 us to 109 us -- correct, and eight times the price of a
// constant. Cleared beside the seam cache on surface change.
const _zoneCache = new Map();
// PLACEMENT MISSES, COUNTED. The 2026-07-21 second audit found both of these functions
// sitting in the per-frame path costing thousands of microseconds a call, and every gate
// in the repo answered "is it right" while none answered "is it affordable". A wall-clock
// assertion would be flaky; the number that actually matters is deterministic -- how many
// times the expensive path runs. A cache that stops working shows up here as misses that
// never stop climbing, which is exactly the shape of the regression that got through.
export const placementStats = { zoneMiss: 0, seamMiss: 0 };
let _zoneCacheKey = '';

/** Drop every cached zone and seam. Called on surface change. */
export function clearZoneCaches() {
  placementStats.zoneMiss = 0;
  placementStats.seamMiss = 0;
  _zoneCache.clear();
  _zoneCacheKey = '';
  clearDepositCache();
}

// A zone candidate, fully determined by its cell and the run seed.
// cs = cell size (world units). seed = the run/world seed.
// Returns null when the cell's hash gate is closed (most cells).
export function zoneForCell(ci, cj, cs, seed) {
  const ck = seed + ':' + cs;
  if (ck !== _zoneCacheKey) {
    _zoneCache.clear();
    _zoneCacheKey = ck;
  }
  const k = ci * 73856093 + cj * 19349663;
  if (_zoneCache.has(k)) return _zoneCache.get(k);
  placementStats.zoneMiss++;
  // gate: only ZONE_CHANCE of cells hold an encounter
  const g = hashi(ci, cj, seed ^ 0x5a17);
  if (g > ZONE_CHANCE) {
    _zoneCache.set(k, null);
    return null;
  }
  // jitter the centre inside the cell so zones never sit on a lattice
  const [x, y] = cellCentre(ci, cj, cs, seed);
  if (!dryAt(x, y)) {
    _zoneCache.set(k, null);
    return null;
  }
  // radius + wave size scale with a per-zone roll (tougher zones are bigger)
  const r = hashi(ci, cj, seed ^ 0x3b);
  // NO TWO ARENAS MAY OVERLAP (Mac, 2026-07-21). Two circles are disjoint when the gap
  // between their centres is at least r1 + r2, so each zone takes at most HALF the
  // distance to its nearest neighbouring centre. Both sides apply the same rule to the
  // same pair, so r1 + r2 <= d/2 + d/2 = d falls out -- the separation is a property of
  // the geometry rather than something tuned until it looked right.
  //
  // What was here relied on the jitter cap alone, and its comment asserted the wrong
  // invariant: `dist >= ZONE_R_MAX`. Disjointness needs dist >= r1 + r2. Orthogonal
  // neighbours sit cs*(1 - CELL_JITTER) apart, which at the old cs of 320 was 224 --
  // less than two MINIMUM radii (260), so adjacent zones always overlapped and two
  // maximum ones (400 needed) overlapped by up to 145u. Measured over a 6400-cell block:
  // 1005 of 9367 neighbour pairs.
  let cap = Infinity;
  for (let di = -1; di <= 1; di++) {
    for (let dj = -1; dj <= 1; dj++) {
      if (di === 0 && dj === 0) continue;
      const [nx, ny] = cellCentre(ci + di, cj + dj, cs, seed);
      const half = Math.hypot(x - nx, y - ny) / 2;
      if (half < cap) cap = half;
    }
  }
  // A FIGHT YIELDS TO A CAVERN BY SHRINKING. The clamp above already caps the radius at
  // half the distance to the nearest neighbouring fight; a mouth caps it at the whole
  // distance, because a mouth is not going to move to meet it halfway. Costs nothing that
  // was not already being spent -- the radius was a clamped value before this line.
  const mouthGap = mouthReachNear(x, y, seed, ZONE_R_MAX);
  if (mouthGap < 0) {
    // the cell centre is inside the mouth itself: there is no fight to be had here
    _zoneCache.set(k, null);
    return null;
  }
  // ...but a fight squeezed under its tuned minimum is not a smaller fight, it is a speck.
  // Measured without this: 16 to 26 zones a seed came out between 1 and 31 units, which
  // would seal an arena narrower than the player standing in it. A cavern sitting that
  // close simply takes the ground, and the fight is dropped. Cheap -- roughly 20 of 1,600.
  //
  // Note this floor applies ONLY to the mouth clamp. The neighbour clamp above is still
  // allowed below ZONE_R_MIN, because there it means "the cell is tight", which is a
  // legitimate small arena rather than a fight with a hole in the middle of it.
  if (mouthGap > 0 && mouthGap < ZONE_R_MIN) {
    _zoneCache.set(k, null);
    return null;
  }
  if (mouthGap > 0 && mouthGap < cap) cap = mouthGap;
  const radius = Math.min(ZONE_R_MIN + (ZONE_R_MAX - ZONE_R_MIN) * r, cap);
  // THE WAVE RIDES THE RADIUS IT ACTUALLY GOT, not the roll. Bigger arenas carry bigger
  // waves -- that pairing is the point -- and reading the roll would put a seven-strong
  // wave in a ring the clamp had just cut to a third of its size, which is a worse fight
  // than the overlap this was fixing. Derived from the final radius so the two cannot
  // come apart.
  const rf = (radius - ZONE_R_MIN) / (ZONE_R_MAX - ZONE_R_MIN);
  const wave =
    ZONE_WAVE_MIN + Math.round((ZONE_WAVE_MAX - ZONE_WAVE_MIN) * Math.max(0, Math.min(1, rf)));
  const zone = { ci, cj, x, y, radius, wave, key: k };
  _zoneCache.set(k, zone);
  return zone;
}

// Every zone whose cell falls in the neighbourhood of a world point. Used by
// the scene each frame to know what is near the player. `walkable(x,y)` is
// injected (the scene's terrain test); a zone centred on un-fightable ground
// (water, a steep wall) is dropped so an arena never seals over a cliff.
export function zonesNear(wx, wy, cs, seed, walkable, reach = 1) {
  const ci0 = Math.floor(wx / cs);
  const cj0 = Math.floor(wy / cs);
  const out = [];
  for (let di = -reach; di <= reach; di++)
    for (let dj = -reach; dj <= reach; dj++) {
      const z = zoneForCell(ci0 + di, cj0 + dj, cs, seed);
      if (!z) continue;
      if (walkable && !walkable(z.x, z.y)) continue;
      out.push(z);
    }
  return out;
}

// The seal -> clear lifecycle for the zones the scene is tracking. The scene
// holds one of these; it maps a zone key to its state and drives the ring +
// wave from the transitions this returns. Pure state, no rendering.
export class ZoneRuntime {
  constructor() {
    this.states = new Map(); // key -> 'idle' | 'sealed' | 'cleared'
    this.active = null; // the key of the currently sealed zone (one at a time)
  }
  stateOf(key) {
    return this.states.get(key) || 'idle';
  }
  // Walking the player at (px,py): if they have entered an IDLE zone and no
  // other zone is sealed, seal it. Returns the zone that just sealed, else
  // null. A sealed zone elsewhere blocks new seals (one fight at a time).
  tryEnter(px, py, zones) {
    if (this.active != null) return null;
    for (const z of zones) {
      if (this.stateOf(z.key) !== 'idle') continue;
      const dx = px - z.x,
        dy = py - z.y;
      if (dx * dx + dy * dy <= z.radius * z.radius) {
        this.states.set(z.key, 'sealed');
        this.active = z.key;
        return z;
      }
    }
    return null;
  }
  // The wave for the active zone is down: lift the seal, mark it cleared so it
  // never re-arms. Returns the key that cleared, or null if nothing was active.
  clearActive() {
    if (this.active == null) return null;
    const k = this.active;
    this.states.set(k, 'cleared');
    this.active = null;
    return k;
  }
  isSealed(key) {
    return this.stateOf(key) === 'sealed';
  }
  isCleared(key) {
    return this.stateOf(key) === 'cleared';
  }
}

// The HARD WALL: keep a point inside the arena. Returns the corrected
// position clamped to (radius - pad) of the centre, plus whether it bit and
// the inward normal (for a wall spark / shove). The scene applies this to the
// player every frame while a zone is sealed -- the boxed-in feel.
export function confineToArena(px, py, cx, cy, radius, pad = 1.2) {
  const dx = px - cx,
    dy = py - cy;
  const d = Math.hypot(dx, dy);
  const lim = radius - pad;
  if (d <= lim || d < 1e-6) return { x: px, y: py, hit: false, nx: 0, ny: 0 };
  const nx = dx / d,
    ny = dy / d;
  return { x: cx + nx * lim, y: cy + ny * lim, hit: true, nx: -nx, ny: -ny };
}

// ── tunables (exported so the scene + harness share one source of truth) ──
// The cell is the DENSITY knob and the radius range is the FIGHT'S FEEL, so when the
// two could not both be satisfied the cell moved. Sized so the clamp above is insurance
// rather than the main event: at 480/0.8 only 5% of zones are trimmed at all, by 8u on
// average, and the full 130-200 range still appears. Measured against the old 320/0.36,
// density lands at 3.49/km2 against 3.58 -- a 2.5% loss to remove every overlap.
// (Sweep: 400/0.55 trims 37%, 450/0.7 trims 12%, 520/0.9 trims 1% but costs 6% density.)
// Mac, 2026-07-21: "increase the rarity of general fights. And space all the nodes out
// more." 0.8 put a fight every 537u, closer together than anything else in the world and
// close enough that leaving one arena put you in reach of the next. 0.2 doubles that to
// ~1,073u. The cell is unchanged: it was sized so the separation clamp barely bites, and
// a sparser lattice only makes it bite less.
export const ZONE_CHANCE = 0.2; // fraction of cells that hold a zone
export const CELL_JITTER = 0.3; // centre wander inside the cell, as a fraction of it
export const ZONE_R_MIN = 130;
export const ZONE_R_MAX = 200;
export const ZONE_WAVE_MIN = 3;
export const ZONE_WAVE_MAX = 7;

// ── CAVERNS WIN (Mac, 2026-07-21: "ensuring nothing overlaps"). A strict priority runs
// through this file, and it is an ordering by SCARCITY, not by importance-in-the-fiction:
//
//     a cavern  >  a fight  >  a seam
//
// A cavern is the rarest thing on the map and the only one that is a whole other place, so
// it is placed freely and the other two work around it. A fight is next: it yields to a
// cavern by SHRINKING, which costs nothing because its radius already clamps against its
// own neighbours. A seam yields last, by MOVING, which it already does around fights.
// The order is strict and acyclic, so no two things can both be waiting on the other.
//
// Cavern-to-cavern needs nothing: mouths sit ~2,598u apart with a radius of at most 56,
// and the measurement across 8,100 cells agrees -- zero.

/** How far a mouth near (x, y) reaches, or 0. Mouth cells are wide, so the scan is small. */
function mouthReachNear(x, y, seed, want) {
  const ci = Math.floor(x / MOUTH_CELL),
    cj = Math.floor(y / MOUTH_CELL);
  // a mouth can only matter within its own radius plus whatever is asking
  const reach = Math.ceil((want + 60) / MOUTH_CELL) + 1;
  let worst = 0;
  for (let di = -reach; di <= reach; di++) {
    for (let dj = -reach; dj <= reach; dj++) {
      const m = mouthForCell(ci + di, cj + dj, MOUTH_CELL, seed);
      if (!m) continue;
      const gap = Math.hypot(m.x - x, m.y - y) - mouthRadius(m);
      if (gap < 0) return -1; // the point is INSIDE the mouth
      if (worst === 0 || gap < worst) worst = gap;
    }
  }
  return worst;
}

// ── DRY GROUND (Mac, 2026-07-21: "ensuring nothing overlaps/spawns on water/liquid") ──
// These modules are PURE -- they know a lattice and a hash, not a planet -- so the terrain
// test is injected rather than imported. surfaceWorld hands in a predicate built from
// elevAt and WATER_LVL; a body with no liquid hands in nothing and every cell is dry.
// Applied AT PLACEMENT, not at draw: a node in a lake that is merely hidden is still a
// node the world spent, and the landmark pass was already filtering some of them at the
// render stage, which is why a zone could advertise and then refuse to seal.
let _dry = null;
/** @param {null | ((x:number,y:number)=>boolean)} fn */
export function setDryTest(fn) {
  _dry = typeof fn === 'function' ? fn : null;
  clearZoneCaches();
}
const dryAt = (x, y) => _dry === null || _dry(x, y);

// integer hash -> [0,1), matching the scene's ihash so placement is identical
function hashi(i, j, s) {
  let h = (i | 0) * 374761393 + (j | 0) * 668265263 + (s | 0) * 144124211;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ─────────────────────────────────────────────────────────────
// DEPOSIT CELLS — the same lattice, a different verb.
//
// Deposits are NOT finite per planet. The DANGER METER is what ends a stay, and
// two limiters doing one job fight each other: if the rock also ran out, a
// planet would have a hard ceiling on what it is worth and the meter would
// rarely be the thing that moved you on. So a world always has another seam.
// The INDIVIDUAL seam is still finite -- you work it out and walk to the next --
// but the planet is not.
//
// A coarser lattice than encounters (bigger cells, lower gate) so seams are
// something you travel between rather than trip over, and so an amber marker
// stays meaningful next to the cyan ones.
// ─────────────────────────────────────────────────────────────
export const DEPOSIT_CELL = 620; // world units per deposit cell
// Spaced with the fights (Mac, same note): 0.55 put a seam every 836u. 0.25 is ~1,240u,
// which keeps the ordering the landmarks depend on -- a fight is the commonest thing out
// there, a seam rarer, a cavern rarest.
export const DEPOSIT_CHANCE = 0.25; // fraction of cells holding a seam
export const DEPOSIT_R = 150; // ring radius

/** The deposit in a cell, or null when the cell's gate is closed. */
// SEAM PLACEMENT IS CACHED because depositsNear runs EVERY FRAME, twice, and the answer
// for a cell never changes within a surface -- it is a pure function of the cell, the
// seed and the zone lattice. Uncached, the zone-avoidance search below costs 150+
// zoneForCell evaluations per cell plus a peer scan that recurses into nine neighbours,
// which measured 1585 us/call at reach 1 and 3922 us at reach 2, against 29 us and 0.7 us
// before it existed. That is a third of a 60fps frame spent recomputing a constant.
// The seed/lattice key below is a backstop, not the real invalidation: surfaceWorld's
// SEED is a CONSTANT, so without an explicit clear this map would never drop an entry and
// would grow for every cell the player ever drove past, across every surface in a session.
// clearDepositCache() is called on surface change, beside zoneWalkCache.clear().
const _depCache = new Map();
let _depCacheKey = '';
/** Drop every cached seam. Called on surface change. */
export function clearDepositCache() {
  _depCache.clear();
  _depCacheKey = '';
}
function _depCacheFor(seed, zoneCell) {
  const k = seed + ':' + zoneCell;
  if (k !== _depCacheKey) {
    _depCache.clear();
    _depCacheKey = k;
  }
  return _depCache;
}

export function depositForCell(ci, cj, cs, seed, zoneCell = 0, peers = true) {
  // only the peers=true form is cached: the peers=false form is the recursion's inner
  // call and caching it would store a position that has not finished being decided
  const cache = peers ? _depCacheFor(seed, zoneCell) : null;
  const ck = peers ? ci * 73856093 + cj * 19349663 : 0;
  if (cache && cache.has(ck)) return cache.get(ck);
  if (cache) placementStats.seamMiss++;
  const g = hashi(ci, cj, seed ^ 0x7d02);
  if (g > DEPOSIT_CHANCE) {
    if (cache) cache.set(ck, null);
    return null;
  }
  const jx = hashi(ci, cj, seed ^ 0x13) - 0.5;
  const jy = hashi(ci, cj, seed ^ 0x2f) - 0.5;
  let x = (ci + 0.5 + jx * CELL_JITTER) * cs;
  let y = (cj + 0.5 + jy * CELL_JITTER) * cs;
  // A SEAM MUST NOT SIT IN A COMBAT ZONE. Both seal an arena, so an overlap is two
  // fights arguing over the same ground. Deposits ride their own lattice, so unlike
  // zone-to-zone this cannot be solved by sizing the cell -- it is solved by moving the
  // seam off whichever zone it is deepest inside, out to where the two rings just touch,
  // and re-checking. Six passes, because one push can land it in a neighbour.
  // A seam with nowhere to go is dropped: a world always has another (see above).
  // zoneCell 0 means "no zones on this body" (the gas giants), so nothing to avoid.
  if (zoneCell > 0) {
    const reach = Math.ceil((DEPOSIT_R + ZONE_R_MAX) / zoneCell) + 1;
    let clear = false;
    for (let pass = 0; pass < 6 && !clear; pass++) {
      let deepest = 0,
        hit = null;
      const zi = Math.floor(x / zoneCell),
        zj = Math.floor(y / zoneCell);
      for (let di = -reach; di <= reach; di++) {
        for (let dj = -reach; dj <= reach; dj++) {
          const z = zoneForCell(zi + di, zj + dj, zoneCell, seed);
          if (!z) continue;
          const pen = z.radius + DEPOSIT_R - Math.hypot(z.x - x, z.y - y);
          if (pen > deepest) {
            deepest = pen;
            hit = z;
          }
        }
      }
      // A SEAM YIELDS TO A CAVERN THE SAME WAY IT YIELDS TO A FIGHT -- by moving. It is
      // last in the priority, so it dodges both, and a mouth is checked in the same pass
      // as the fights so one push settles whichever is deepest rather than bouncing the
      // seam between the two.
      {
        const mci = Math.floor(x / MOUTH_CELL),
          mcj = Math.floor(y / MOUTH_CELL);
        const mr = Math.ceil((DEPOSIT_R + 60) / MOUTH_CELL) + 1;
        for (let di = -mr; di <= mr; di++) {
          for (let dj = -mr; dj <= mr; dj++) {
            const m = mouthForCell(mci + di, mcj + dj, MOUTH_CELL, seed);
            if (!m) continue;
            const pen = mouthRadius(m) + DEPOSIT_R - Math.hypot(m.x - x, m.y - y);
            if (pen > deepest) {
              deepest = pen;
              hit = { x: m.x, y: m.y, radius: mouthRadius(m) };
            }
          }
        }
      }
      if (!hit) clear = true;
      else {
        const dx = x - hit.x,
          dy = y - hit.y,
          d = Math.hypot(dx, dy) || 1;
        const out = hit.radius + DEPOSIT_R + 0.5;
        x = hit.x + (dx / d) * out;
        y = hit.y + (dy / d) * out;
      }
    }
    if (!clear) {
      if (cache) cache.set(ck, null);
      return null;
    }
    // Pushing a seam off a zone can push it onto another seam. Yield to the lower key so
    // the two never both move for the same collision, and test against the neighbour's
    // FINAL position -- computed here with the peer check off, which bounds the recursion
    // at one level and keeps the answer independent of who is asked first.
    if (peers) {
      const dr = Math.ceil((2 * DEPOSIT_R) / cs) + 1;
      const key = ci * 73856093 + cj * 19349663;
      for (let di = -dr; di <= dr; di++) {
        for (let dj = -dr; dj <= dr; dj++) {
          if (di === 0 && dj === 0) continue;
          const o = depositForCell(ci + di, cj + dj, cs, seed, zoneCell, false);
          if (!o || o.key >= key) continue;
          if (Math.hypot(o.x - x, o.y - y) < 2 * DEPOSIT_R) {
            if (cache) cache.set(ck, null);
            return null;
          }
        }
      }
    }
  }
  if (!dryAt(x, y)) {
    if (cache) cache.set(ck, null);
    return null;
  }
  const out = {
    ci,
    cj,
    x,
    y,
    radius: DEPOSIT_R,
    roll: hashi(ci, cj, seed ^ 0x41), // 0..1, sizes the seam against the band
    key: ci * 73856093 + cj * 19349663,
  };
  if (cache) cache.set(ck, out);
  return out;
}

/** Every deposit whose cell falls near a world point. */
export function depositsNear(wx, wy, cs, seed, reach = 1, zoneCell = 0) {
  const ci0 = Math.floor(wx / cs);
  const cj0 = Math.floor(wy / cs);
  const out = [];
  for (let di = -reach; di <= reach; di++) {
    for (let dj = -reach; dj <= reach; dj++) {
      const d = depositForCell(ci0 + di, cj0 + dj, cs, seed, zoneCell);
      if (d) out.push(d);
    }
  }
  return out;
}
