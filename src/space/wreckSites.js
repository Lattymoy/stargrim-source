// ── WRECK SITES: derelict morphs scattered over the limitless surface.
//
// Placed exactly the way [[encounterZones]] places arenas, and for the same
// reason: a coarse grid of CELLS, each of which may deterministically host one
// wreck, gated by a hash so only a fraction do. Every site is a pure function of
// (cell, seed) -- nothing is stored, and the wreck at a given spot is the same
// wreck forever, on every device, without a save file knowing it exists.
//
// This module owns ONLY the math. It does not import a builder and never touches
// geometry: it hands back a descriptor, and the scene turns that into a machine
// by feeding `morphSeed` to generateMorphSpec and the result to the builders and
// wreckMorph. Keeping it pure is what makes the distribution testable in
// isolation, which is the whole reason encounterZones is shaped this way.
//
// WHY WRECKS ARE THE PROCEDURAL SYSTEM'S WAY IN. The buggy audit
// ([[Buggy Audit 2026-07-19]]) found buildProcBuggy unwired, because the player's
// own machine is a fixed hero vehicle with a deliberately constant silhouette.
// Found morphs have the opposite requirement -- they SHOULD all differ, that is
// the point of finding one -- so a wreck site is where the genome belongs. And
// [[Morph Design]] Q6 closes the loop: a functional find can be entered and
// piloted, and becomes yours if you extract with it. So a rolled morph reaches
// the player's hands without anyone redesigning the hero buggy.

// A wreck candidate, fully determined by its cell and the run seed.
// cs = cell size (world units). seed = the run/world seed.
// Returns null when the cell's hash gate is closed (most cells).
export function wreckForCell(ci, cj, cs, seed) {
  // gate: only WRECK_CHANCE of cells hold a wreck. Salted differently from the
  // zone gate so wrecks and arenas are independent draws -- a wreck CAN land
  // inside an arena, which reads as the remains of whoever tried last.
  const g = hashi(ci, cj, seed ^ 0x7d1e);
  if (g > WRECK_CHANCE) return null;

  // jitter the site inside its cell so wrecks never sit on a lattice
  const jx = hashi(ci, cj, seed ^ 0x0d1) - 0.5;
  const jy = hashi(ci, cj, seed ^ 0x0d2) - 0.5;
  const x = (ci + 0.5 + jx * WRECK_JITTER) * cs;
  const y = (cj + 0.5 + jy * WRECK_JITTER) * cs;

  // STATE. Rarity inverts value, because the three states are not decoration --
  // [[Morph Design]] makes a FUNCTIONAL find device-extractable and effectively a
  // free morph, a CRITICAL one unclaimable ("the chassis is gone"), and a husk a
  // loot popup. A common functional find would hand out morphs; a rare one is an
  // event. So husks carry the distribution and functional finds are the tail.
  const sr = hashi(ci, cj, seed ^ 0x53a);
  const state =
    sr < HUSK_SHARE ? 'HUSK' : sr < HUSK_SHARE + CRITICAL_SHARE ? 'CRITICAL' : 'FUNCTIONAL';

  // FORM. A downed ship is a bigger event than an abandoned buggy and is rarer
  // to match. The scene reads this to choose which builder to run.
  const fr = hashi(ci, cj, seed ^ 0xf07);
  const form = fr < BUGGY_SHARE ? 'buggy' : fr < BUGGY_SHARE + BOT_SHARE ? 'bot' : 'ship';

  // The seed the machine itself is rolled from. Derived from the cell rather
  // than the site's position so it survives any later change to cell size or
  // jitter: re-tuning the layout must not silently reroll every machine on the
  // map into a different one.
  //
  // This goes through a proper avalanche rather than `imul(ci,A) ^ imul(cj,B)`.
  // XOR-of-two-multiplies collides readily -- measured, 198 of 8071 sites shared
  // a morphSeed with another site, and because wreckSeed was built the same way
  // with different constants, all 198 collided there too. 2.5% of the map was
  // exact duplicate wrecks: same machine, same tears, same everything.
  const morphSeed = mix(ci, cj, seed ^ 0x9e37);

  // Which way it came to rest. Wrecks lie at any angle -- unlike the player's
  // morph, nothing here is aligned to travel.
  const heading = hashi(ci, cj, seed ^ 0xa17) * Math.PI * 2;

  // Per-site wreck seed, so two wrecks that DO roll the same machine still tear
  // differently. Salted well away from morphSeed and run through the same
  // avalanche, so a collision in one does not imply a collision in the other.
  const wreckSeed = mix(ci, cj, seed ^ 0x85eb);

  return {
    ci,
    cj,
    x,
    y,
    state,
    form,
    morphSeed,
    wreckSeed,
    heading,
    key: ci * 73856093 + cj * 19349663,
  };
}

// Every wreck whose cell falls in the neighbourhood of a world point. `walkable`
// is injected the same way zonesNear takes it; a wreck centred on water or a
// cliff face is dropped rather than left hanging in the air.
//
// `reach` wants to be generous for wrecks even though it is small for zones: a
// burning wreck's smoke plume runs several times the machine's own height and is
// visible long before the hull resolves, so sites have to be known about from
// much further out than the point at which they can be interacted with.
export function wrecksNear(wx, wy, cs, seed, walkable, reach = 2) {
  const ci0 = Math.floor(wx / cs);
  const cj0 = Math.floor(wy / cs);
  const out = [];
  for (let di = -reach; di <= reach; di++)
    for (let dj = -reach; dj <= reach; dj++) {
      const w = wreckForCell(ci0 + di, cj0 + dj, cs, seed);
      if (!w) continue;
      if (walkable && !walkable(w.x, w.y)) continue;
      out.push(w);
    }
  return out;
}

// Squared distance from a point to a site, for the scene's proximity tests.
// Squared so the caller never needs a sqrt in a per-frame loop.
export function distSqTo(site, px, py) {
  const dx = px - site.x;
  const dy = py - site.y;
  return dx * dx + dy * dy;
}

// The nearest site to a point, or null. Used for the interaction prompt.
export function nearestWreck(sites, px, py) {
  let best = null;
  let bd = Infinity;
  for (const s of sites) {
    const d = distSqTo(s, px, py);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

// Only a burning wreck carries a plume, and only a CRITICAL one burns -- fire is
// a freshness clock (see [[Morph Design]]), so a husk is cold and a functional
// find shows a powered machine rather than a fire. The scene uses this to decide
// which distant sites are worth drawing a plume for when the hull is still too
// far away to resolve.
export function isBurning(site) {
  return site.state === 'CRITICAL';
}

// ── tunables (exported so the scene + harness share one source of truth) ──
// Mac, 2026-07-19 then corrected 2026-07-20. At 0.14 / cell 260 a wreck crossed the view
// every eight seconds of driving, which is scenery rather than a find. The first cut went
// to 0.05 / 520 and overshot badly -- Mac: "I don't see any wreckages on the surface
// anymore."
//
// THE NUMBER I TUNED ON WAS THE WRONG ONE. "A wreck crosses the view" counts every site,
// but 67% of them are cold. A HUSK or a CRITICAL hulk sitting on the ground is small and
// unlit; what makes a wreck findable at range is the PLUME, and only the CRITICAL third
// carries one. So the figure that governs discovery is:
//
//   seconds per find / 0.33
//
//   0.14 / 260     8s any  ->   25s spottable    scenery
//   0.05 / 520    94s any  ->  285s spottable    4.7 MINUTES. invisible.
//   0.09 / 430    36s any  ->  108s spottable    a find you can actually find
//
// This is the same shape as measuring the spec instead of the geometry: the metric was
// real, it just was not the one the player experiences.
export const WRECK_CHANCE = 0.09; // fraction of cells holding a wreck
// Named WRECK_JITTER, not CELL_JITTER. encounterZones already exports CELL_JITTER at
// 0.3, and two modules exporting one name at two values makes every reference to it in
// the bible ambiguous -- there is no way to write "CELL_JITTER is 0.3" and have it stay
// true. The same hazard already exists on CELL_H (three modules, 8 / 9 / 10).
export const WRECK_JITTER = 0.55; // wander inside the cell; wrecks may sit closer together than arenas
// Sized against the VIEW, not picked in the abstract. projX scales world to screen
// by ZV (1.25), so a 480-wide render sees about 384 world units across. The first
// value here was 460, which put mean spacing at 1,228 units -- a wreck could never
// be on screen, and the golden proved it by holding 16/16 when the renderer landed.
// 260 read as terrain dressing; 520 read as an empty world. 430 with a 0.09 gate puts
// mean spacing at 1,433 -- nearly three times an arena's ~533 -- so a wreck stays an
// event without the map feeling barren between them.
export const WRECK_CELL = 430;

// state shares, summing to 1. Husks carry the distribution; a functional find is
// the tail, because it is effectively a free morph.
export const HUSK_SHARE = 0.55;
export const CRITICAL_SHARE = 0.32;
export const FUNCTIONAL_SHARE = 0.13;

// form shares, summing to 1. A downed ship is the rare, large event.
export const BUGGY_SHARE = 0.5;
export const BOT_SHARE = 0.32;
export const SHIP_SHARE = 0.18;

// integer -> uint32, fully mixed. Used for the seeds handed to the generator,
// where collisions mean duplicate machines rather than a slightly uneven gate.
function mix(i, j, s) {
  let h = Math.imul((i | 0) ^ 0x27d4eb2d, 0x9e3779b1);
  h = Math.imul(h ^ ((j | 0) + 0x165667b1), 0x85ebca6b);
  h = Math.imul(h ^ (s | 0), 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2545f491);
  return (h ^ (h >>> 16)) >>> 0;
}

// integer hash -> [0,1), the same one encounterZones uses so both systems place
// against identical arithmetic
function hashi(i, j, s) {
  let h = (i | 0) * 374761393 + (j | 0) * 668265263 + (s | 0) * 144124211;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
