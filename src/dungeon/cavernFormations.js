// ── CAVERN FORMATIONS: where the rock grows, and what it blocks ──────────────
// [[Cavern Prop Arc]] S2a (2026-07-24). Mac locked two things on the design:
// formations BLOCK MOVEMENT, and crystals are REAL LIGHT. This module answers
// the first and hands the second its placements.
//
// THE PLACEMENT SUBSTRATE IS THE HEIGHTFIELD, NOT A SCATTER.
// The composite already knows floor from wall in one continuous number, so
// every rule here keys off it rather than inventing a parallel notion of
// where things belong. One multi-source BFS from the wall cells gives every
// floor cell its distance to rock, and the five kinds read that band:
//
//   stalactite  edge 1     the overhang -- the only place a ceiling reads
//   rubble      edge 1     wall bases, where collapse leaves it
//   stalagmite  edge 2-4   the drip line off the wall
//   crystal     edge 2-5   and FAR from the entry: the dark depths earn glow
//   column      edge >= 5  open floor, where a landmark reads and blocking
//                          bends the path into something worth walking
//
// BLOCKING IS A HEIGHTFIELD WRITE, NOT A NEW COLLIDER.
// `stampFormations` raises hf just past WALK_T under the blockers' trunks
// BEFORE buildDungeonNav runs. Player collision, the navmesh, and every foe's
// pathing already read that threshold, so all three obey the rock from one
// write and none of them needed to learn a new shape. The raise is small
// (WALK_T + 0.25, not ROCK) so the per-pixel shader does not paint a second
// stone pillar underneath the sprite that is already drawing one.
//
// PURE AND SEED-DRIVEN, like layoutFromSeed: same cavern, same rock, every
// visit and after every save, with nothing stored.
import { CELL } from './composite.js';
import { mulberry32 } from './modules.js';
import { WALK_T } from './dungeonNav.js';

// how far past the walk threshold a blocker's trunk sits. Enough that nav and
// collision refuse it; small enough that the shading keeps reading floor.
export const BLOCK_H = WALK_T + 0.25;

// per kind: the edge band it grows in, its trunk radius in world units (the
// sculpt's base, not its silhouette), whether it blocks, and how much floor
// it wants to itself.
export const KIND_RULES = {
  stalactite: { edge: [1, 1], trunk: 0, blocks: false, spacing: 26 },
  rubble: { edge: [1, 2], trunk: 0, blocks: false, spacing: 22 },
  stalagmite: { edge: [2, 4], trunk: 6, blocks: true, spacing: 30 },
  crystal: { edge: [2, 5], trunk: 0, blocks: false, spacing: 44 },
  column: { edge: [5, 99], trunk: 9, blocks: true, spacing: 70 },
};

// formations per 100k square world units of floor, per kind. A first pass Mac
// tunes by eye: sparse enough that a column stays an event.
const DENSITY = {
  stalactite: 5.5,
  rubble: 7,
  stalagmite: 6,
  crystal: 2.2,
  column: 1.6,
};

const ENTRY_CLEAR = 46; // no rock in the doorway you just walked through

/**
 * Every floor cell's distance to the nearest wall cell, in CELL units.
 * Multi-source BFS over the grid; walls are 0, floor counts outward.
 */
function edgeDistance(comp) {
  const { GW, GH, hf } = comp;
  const dist = new Int16Array(GW * GH).fill(-1);
  const q = new Int32Array(GW * GH);
  let head = 0,
    tail = 0;
  for (let i = 0; i < GW * GH; i++) {
    if (hf[i] >= WALK_T) {
      dist[i] = 0;
      q[tail++] = i;
    }
  }
  while (head < tail) {
    const i = q[head++];
    const gx = i % GW,
      gy = (i / GW) | 0;
    const d = dist[i] + 1;
    if (gx > 0 && dist[i - 1] < 0) {
      dist[i - 1] = d;
      q[tail++] = i - 1;
    }
    if (gx < GW - 1 && dist[i + 1] < 0) {
      dist[i + 1] = d;
      q[tail++] = i + 1;
    }
    if (gy > 0 && dist[i - GW] < 0) {
      dist[i - GW] = d;
      q[tail++] = i - GW;
    }
    if (gy < GH - 1 && dist[i + GW] < 0) {
      dist[i + GW] = d;
      q[tail++] = i + GW;
    }
  }
  return dist;
}

/**
 * Place the formations for a cavern. Pure: same comp + seed, same rock.
 * @param {object} comp the baked composite (hf, combat, bounds, GW/GH)
 * @param {number} seed the cavern seed
 * @param {{entry?: {x:number,y:number}}} opts
 * @returns {Array<{kind:string,x:number,y:number,v:number,yaw:number,blocks:boolean}>}
 */
export function placeFormations(comp, seed, opts = {}) {
  const { GW, GH, hf, combat, WXMIN, WYMIN } = comp;
  const dist = edgeDistance(comp);
  const rng = mulberry32((seed >>> 0 || 1) ^ 0x0caf0000);
  const entry = opts.entry || null;

  // the candidate pool: every walkable cell, with its edge band
  const floorCells = [];
  for (let i = 0; i < GW * GH; i++) {
    if (hf[i] >= WALK_T || dist[i] < 1) continue;
    floorCells.push(i);
  }
  if (!floorCells.length) return [];
  const floorArea = floorCells.length * CELL * CELL;

  // the entry's own distance field drives the crystals: glow belongs where
  // the walk has taken you away from the light you came in by.
  const entryDistOf = (wx, wy) =>
    entry ? Math.hypot(wx - entry.x, wy - entry.y) : Number.POSITIVE_INFINITY;
  let maxEntryDist = 1;
  for (const i of floorCells) {
    const wx = WXMIN + (i % GW) * CELL,
      wy = WYMIN + ((i / GW) | 0) * CELL;
    const d = entryDistOf(wx, wy);
    if (Number.isFinite(d) && d > maxEntryDist) maxEntryDist = d;
  }

  const out = [];
  const fits = (x, y, spacing) => {
    for (const f of out) {
      const s = Math.max(spacing, KIND_RULES[f.kind].spacing);
      if (Math.hypot(f.x - x, f.y - y) < s) return false;
    }
    return true;
  };

  // kinds in blocking-first order: a column claims its ground before the
  // dressing crowds in, so the landmark never loses to a pebble.
  const ORDER = ['column', 'stalagmite', 'crystal', 'stalactite', 'rubble'];
  for (const kind of ORDER) {
    const rule = KIND_RULES[kind];
    const want = Math.max(0, Math.round((floorArea / 100000) * DENSITY[kind]));
    let tries = want * 40;
    let made = 0;
    while (made < want && tries-- > 0) {
      const i = floorCells[(rng() * floorCells.length) | 0];
      const d = dist[i];
      if (d < rule.edge[0] || d > rule.edge[1]) continue;
      // a blocker never stands in an arena: the fight needs its ground clear
      if (rule.blocks && combat && combat[i]) continue;
      const gx = i % GW,
        gy = (i / GW) | 0;
      // jitter inside the cell so nothing reads as grid-aligned
      const x = WXMIN + (gx + 0.2 + rng() * 0.6) * CELL;
      const y = WYMIN + (gy + 0.2 + rng() * 0.6) * CELL;
      if (entry && Math.hypot(x - entry.x, y - entry.y) < ENTRY_CLEAR) continue;
      // crystals want the far half of the walk from the entry
      if (kind === 'crystal' && entryDistOf(x, y) < maxEntryDist * 0.45) continue;
      if (!fits(x, y, rule.spacing)) continue;
      out.push({
        kind,
        x,
        y,
        v: (rng() * 6) | 0,
        yaw: (rng() * 8) | 0,
        blocks: rule.blocks,
      });
      made++;
    }
  }
  return out;
}

/**
 * Raise the heightfield under every blocking formation's trunk. MUST run
 * before buildDungeonNav: the navmesh, player collision and foe pathing all
 * read hf against WALK_T, so this one write is the whole collision story.
 * @returns {number} how many cells were raised (the gate reads this)
 */
export function stampFormations(comp, formations) {
  const { GW, GH, hf, WXMIN, WYMIN } = comp;
  let raised = 0;
  for (const f of formations) {
    if (!f.blocks) continue;
    const r = KIND_RULES[f.kind].trunk;
    if (r <= 0) continue;
    const g0x = Math.max(0, Math.floor((f.x - r - WXMIN) / CELL));
    const g1x = Math.min(GW - 1, Math.ceil((f.x + r - WXMIN) / CELL));
    const g0y = Math.max(0, Math.floor((f.y - r - WYMIN) / CELL));
    const g1y = Math.min(GH - 1, Math.ceil((f.y + r - WYMIN) / CELL));
    for (let gy = g0y; gy <= g1y; gy++) {
      for (let gx = g0x; gx <= g1x; gx++) {
        const cx = WXMIN + gx * CELL,
          cy = WYMIN + gy * CELL;
        if (Math.hypot(cx - f.x, cy - f.y) > r) continue;
        const i = gy * GW + gx;
        if (hf[i] >= BLOCK_H) continue;
        hf[i] = BLOCK_H;
        raised++;
      }
    }
  }
  return raised;
}

// ── CRYSTAL LIGHT ────────────────────────────────────────────────────────────
// Mac locked it: the crystals are REAL LIGHT, not bright sprites. The shading
// is per PIXEL and a cavern carries ~25 crystals, so asking every pixel to
// walk every crystal is not affordable. Instead the light is baked ONCE onto
// the composite's own grid and sampled bilinearly at draw time -- exactly the
// shape `hfAt` already has, for exactly the same reason.
//
// No occlusion term: a shadow-casting pass is a different order of work, and
// the radius is deliberately short enough (about two rooms' wall thickness)
// that bleed into a neighbouring space stays rare rather than wrong-looking.
export const LIGHT_R = 72; // world units a crystal reaches

/**
 * Bake the crystal light field over the composite grid.
 * @returns {Float32Array} 0..1 per cell, GW * GH
 */
export function buildCrystalLight(comp, formations) {
  const { GW, GH, WXMIN, WYMIN } = comp;
  const light = new Float32Array(GW * GH);
  const lit = formations.filter((f) => f.kind === 'crystal');
  if (!lit.length) return light;
  const rc = Math.ceil(LIGHT_R / CELL);
  for (const f of lit) {
    const cgx = Math.floor((f.x - WXMIN) / CELL),
      cgy = Math.floor((f.y - WYMIN) / CELL);
    for (let gy = Math.max(0, cgy - rc); gy <= Math.min(GH - 1, cgy + rc); gy++) {
      for (let gx = Math.max(0, cgx - rc); gx <= Math.min(GW - 1, cgx + rc); gx++) {
        const d = Math.hypot(WXMIN + gx * CELL - f.x, WYMIN + gy * CELL - f.y);
        if (d >= LIGHT_R) continue;
        // squared falloff: a bright core that fades honestly, not a flat disc
        const k = 1 - d / LIGHT_R;
        light[gy * GW + gx] += k * k;
      }
    }
  }
  for (let i = 0; i < light.length; i++) if (light[i] > 1) light[i] = 1;
  return light;
}
