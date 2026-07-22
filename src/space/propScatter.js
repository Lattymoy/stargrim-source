// ─────────────────────────────────────────────────────────────
// PROP SCATTER — where props stand, and where they must not.
//
// Placement is on a LATTICE, the same shape encounter zones and deposits use, so
// props are deterministic per world (no save state, same rock in the same place
// every visit) and cost nothing to look up: you sample the cells near the camera
// rather than tracking a list.
//
// THE RULES, in the order they reject:
//
//  1. WATER. Nothing that GREW stands in water. A tree in a river is the single
//     most obvious placement error there is, and it is worse than a bare bank.
//     ROCK STRUCTURES may stand in it -- a boulder in a stream is correct, and
//     rock in shallow water is what makes a shoreline read as a shoreline rather
//     than a painted edge. (Mac's rule.)
//
//  2. SLOPE. Nothing stands on ground steeper than it could hold. A tree on a
//     cliff face reads as pasted on. Rock tolerates more slope than anything
//     living, because rock falls and lodges; a spire on a slope is a spire that
//     slid.
//
//  3. SPACING. A landmark near another landmark reads as a clump rather than a
//     feature. Each kind keeps its own distance.
//
// Nothing here draws. This module answers "is there a prop at this cell, and
// which", and the surface renders the answer.
// ─────────────────────────────────────────────────────────────

/** Cell size per kind. Landmarks are rare and far apart; clutter is dense. */
export const SCATTER_CELL = {
  landmark: 520,
  middle: 210,
  clutter: 96,
};

/** Fraction of cells that carry a prop, per kind. */
export const SCATTER_CHANCE = {
  landmark: 0.34,
  middle: 0.42,
  clutter: 0.55,
};

/**
 * Steepest ground each kind will stand on, as a height delta over one sample
 * step. Rock tolerates roughly double what plants do.
 */
export const MAX_SLOPE = {
  rock: 3.4,
  living: 1.7,
};

/** Biomes whose props are ROCK STRUCTURES and may therefore stand in water. */
export const ROCK_BIOMES = new Set(['LUNAR', 'BARREN', 'ICE', 'SCORCHED']);

/** Deterministic 0..1 from a cell and a salt. */
function hashCell(ci, cj, salt) {
  let n = (ci * 374761393 + cj * 668265263 + salt * 1442695040888963407) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * The prop in a cell, or null.
 *
 * @param {number} ci @param {number} cj cell indices
 * @param {string} kind 'landmark' | 'middle' | 'clutter'
 * @param {number} seed world seed
 * @param {number} variants how many variants the atlas carries for this kind
 */
export function propForCell(ci, cj, kind, seed, variants) {
  const cs = SCATTER_CELL[kind];
  const gate = hashCell(ci, cj, seed ^ 0x51ed);
  if (gate > SCATTER_CHANCE[kind]) return null;
  const jx = hashCell(ci, cj, seed ^ 0x1b7) - 0.5;
  const jy = hashCell(ci, cj, seed ^ 0x2c9) - 0.5;
  return {
    ci,
    cj,
    kind,
    // jittered well inside the cell, so two neighbours cannot end up touching
    x: (ci + 0.5 + jx * 0.66) * cs,
    y: (cj + 0.5 + jy * 0.66) * cs,
    variant: Math.floor(hashCell(ci, cj, seed ^ 0x3f1) * variants) % variants,
    yaw: Math.floor(hashCell(ci, cj, seed ^ 0x4a3) * 8) % 8,
    key: ci * 73856093 + cj * 19349663 + kind.length,
  };
}

/**
 * Decide whether a candidate may actually stand where it landed.
 *
 * @param {{x:number,y:number}} p
 * @param {object} env
 *   groundH(x,y)   terrain height
 *   waterLevel     the water line, or null where the world has no water
 *   biome          BIOME key, used only to decide rock vs living
 * @returns {boolean}
 */
export function propFits(p, env) {
  const { groundH, waterLevel, biome } = env;
  const rock = ROCK_BIOMES.has(biome);
  const h = groundH(p.x, p.y);

  // ── 1. WATER ──
  if (waterLevel != null && h < waterLevel) {
    // living things never stand in water, at any depth
    if (!rock) return false;
    // and even rock does not stand in the deep -- a boulder in open ocean is not
    // a shoreline, it is a mistake with a rationale
    if (h < waterLevel - 6) return false;
  }

  // ── 2. SLOPE ──
  // sampled as a cross rather than a single direction, so a prop on a ridge line
  // is rejected even when one axis happens to be flat
  const s = 6;
  const dx = Math.abs(groundH(p.x + s, p.y) - groundH(p.x - s, p.y));
  const dy = Math.abs(groundH(p.x, p.y + s) - groundH(p.x, p.y - s));
  const slope = Math.max(dx, dy);
  if (slope > (rock ? MAX_SLOPE.rock : MAX_SLOPE.living)) return false;

  return true;
}

/**
 * Every prop near a world point that passes its rules.
 *
 * @param {number} wx @param {number} wy centre (usually the camera)
 * @param {number} seed
 * @param {object} env see propFits
 * @param {{ landmark?:number, middle?:number, clutter?:number }} reach cells out per kind
 * @param {Record<string, number>} variantCount variants available per kind
 */
export function propsNear(wx, wy, seed, env, reach = {}, variantCount = {}) {
  const out = [];
  for (const kind of ['landmark', 'middle', 'clutter']) {
    const cs = SCATTER_CELL[kind];
    // clutter is dense but only worth drawing close in; landmarks are sparse and
    // must be visible from a long way off, which is why reach is per kind rather
    // than one radius
    const r = reach[kind] != null ? reach[kind] : kind === 'clutter' ? 2 : 3;
    const ci0 = Math.floor(wx / cs);
    const cj0 = Math.floor(wy / cs);
    const nv = variantCount[kind] || 6;
    for (let di = -r; di <= r; di++) {
      for (let dj = -r; dj <= r; dj++) {
        const p = propForCell(ci0 + di, cj0 + dj, kind, seed, nv);
        if (!p) continue;
        if (!propFits(p, env)) continue;
        out.push(p);
      }
    }
  }
  // far to near, so the surface can draw them in depth order without re-sorting
  out.sort((a, b) => a.y - b.y);
  return out;
}
