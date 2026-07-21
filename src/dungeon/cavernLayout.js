// ── A CAVERN FROM A SEED ─────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase A. The layout generator, extracted from the prototype's
// editor so the GAME can build a cavern from nothing but a number.
//
// This is the keystone of the arc's plan: a cave mouth on a planet's surface carries a
// `cavernSeed`, and until something could turn that into rooms and connectors, walking into a
// hillside had nowhere to go. `layoutFromSeed` is that something -- pure, deterministic, and
// free of the editor entirely.
//
// What did NOT come across: `makeFootprint`, which builds a canvas thumbnail for the layout
// view. That is editor decoration rather than geometry, and a module the game imports has no
// business creating canvases. The prototype adds footprints to what this returns.
import { CELL } from './composite.js';
import { genModuleRoom, MODULES } from './modules.js';
import { mulberry32 } from './modules.js';

// ── SIZE (Mac 2026-07-21: "we also need to enlarge dungeons to account for this") ────────
// The cavern moves at a person's pace now -- 32 u/s, the surface's own on-foot speed -- and
// the rooms were sized when it moved at 54. Measured: a 44-cell room is 264 world units,
// 1.29 of this view's width, crossed in 8.3 seconds. A room barely wider than the screen
// reads as a diorama -- you see all of it from the doorway and you are through it before it
// becomes a place.
//
// 66 cells is 396 units: 1.94 screens, 12.4 seconds end to end. You cannot take it in at
// once, which is the difference between a room and a tableau. The spacing scales with it,
// because bigger rooms with the old gaps would sit proportionally closer than they did, and
// the spine's wander has to grow or a wider room simply swallows the jink.
// Exported: the prototype's editor seeds its own starter library and must build the SAME
// size of room, or the tuning surface arranges rooms the game never sees. It carried a
// literal 44 while this moved to 66, which is precisely the drift LIB_SEED was shared to
// prevent -- caught by the 2026-07-21 audit's own rule, one file later.
export const ROOM_CELLS = 66; // the room library's own size, in grid cells
const SIZE_SCALE = ROOM_CELLS / 44; // everything placed scales with the rooms it places
const JINK = Math.round(130 * SIZE_SCALE), // how far the spine wanders off centre
  GAP = Math.round(100 * SIZE_SCALE); // clearance between rooms
const JINK_PATTERN = [0, 1, -0.85, 0.6, -0.4, 0.3, -0.55, 0.45];
// The room library's own seed. Exported because the prototype's editor seeds its starter set
// from it too: if the two drifted, the tuning surface would be arranging different rooms than
// the game, which is the one thing a tuning surface must never do.
export const LIB_SEED = 20260719; // the library is fixed; a seed varies the ARRANGEMENT

const snap = (v) => Math.round(v / CELL) * CELL;
const halfW = (b, axis) => ((axis === 'x' ? b.gw : b.gh) * CELL) / 2;
const portIdx = (block, edge) => block.ports.findIndex((p) => p.edge === edge);

function overlapInst(cx, cy, blk, inst, m) {
  const ax1 = cx - halfW(blk, 'x') - m,
    ax2 = cx + halfW(blk, 'x') + m,
    ay1 = cy - halfW(blk, 'y') - m,
    ay2 = cy + halfW(blk, 'y') + m;
  const bx1 = inst.x - halfW(inst.block, 'x'),
    bx2 = inst.x + halfW(inst.block, 'x'),
    by1 = inst.y - halfW(inst.block, 'y'),
    by2 = inst.y + halfW(inst.block, 'y');
  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

/**
 * The room library: one block per kind, from a FIXED seed. A cavern's seed varies how its
 * rooms are arranged, not what a `cave` is -- so every cavern in the game is built from the
 * same six rooms, the way a tileset works, and two players describing "the long hall" mean
 * the same room.
 */
export function roomPool(libSeed = LIB_SEED) {
  return MODULES.map((kind, i) => ({
    ...genModuleRoom(kind, ROOM_CELLS, 0.4, undefined, (libSeed >>> 0 || 1) * 977 + i),
    name: kind,
  }));
}

/**
 * Rooms and connectors for a cavern, from its seed alone.
 * @param {number} seed the cavern's own seed (a mouth carries one)
 * @param {object} [opts]
 * @param {number} [opts.count] how many rooms on the spine
 * @param {object[]} [opts.pool] the room library, if the caller already built one
 * @returns {{instances: object[], connectors: object[], biomeRoll: number, variantRoll: number}}
 */
export function layoutFromSeed(seed, opts = {}) {
  const rnd = mulberry32(seed >>> 0 || 1);
  const pool = opts.pool || roomPool();
  const count = opts.count || 4 + Math.floor(rnd() * 4);
  const instances = [],
    connectors = [];

  // A HUB IS A JUNCTION, not a room that happens to have side ports. The original test asked
  // whether a block carried L or R ports, which discriminated while only `hub` did -- and
  // stopped the day every room opened on all four edges (2026-07-20). After that it was true
  // of everything: `nonHub` came out empty, `midPool` fell back to the whole pool, and the
  // hub slot placed whichever room happened to be first. Type is what still means it.
  const isHub = (b) => b.type === 'junction';
  const hubBlock = pool.find(isHub);
  const nonHub = pool.filter((b) => !isHub(b));
  const midPool = nonHub.length ? nonHub : pool;
  const pickMid = () => midPool[Math.floor(rnd() * midPool.length)];
  // boss = the largest-area room in the library, saved for the final slot
  const boss = pool.reduce((a, b) => (b.gw * b.gh > a.gw * a.gh ? b : a), pool[0]);
  // designate middle slots as hubs (branch points), if the library has a hub module
  const nHubs = hubBlock ? (count >= 8 ? 2 : count >= 5 ? 1 : 0) : 0;
  const hubSlots = new Set();
  for (let h = 0; h < nHubs; h++)
    hubSlots.add(Math.max(1, Math.min(count - 2, Math.round((count * (h + 1)) / (nHubs + 1)))));

  // main spine: a jinking vertical chain, B -> T linked
  let yc = 0;
  for (let i = 0; i < count; i++) {
    const b = i === count - 1 ? boss : hubSlots.has(i) ? hubBlock : pickMid();
    const x = snap(JINK_PATTERN[i % JINK_PATTERN.length] * JINK),
      y = snap(yc + (b.gh * CELL) / 2);
    instances.push({ block: b, x, y, hub: hubSlots.has(i) });
    if (i > 0)
      connectors.push({
        ai: i - 1,
        ap: portIdx(instances[i - 1].block, 'B'),
        bi: i,
        bp: portIdx(b, 'T'),
      });
    yc = y + (b.gh * CELL) / 2 + GAP;
  }

  // branches off each hub's free L/R ports, pushed clear of everything already placed
  for (const h of instances.filter((x) => x.hub)) {
    const hi = instances.indexOf(h);
    for (const edge of ['L', 'R']) {
      const branch = pickMid(),
        dir = edge === 'L' ? -1 : 1;
      const by = h.y;
      let bx = h.x + dir * (halfW(h.block, 'x') + GAP + halfW(branch, 'x')),
        tries = 0;
      while (instances.some((b) => overlapInst(bx, by, branch, b, GAP / 2)) && tries < 10) {
        bx += dir * 60;
        tries++;
      }
      if (instances.some((b) => overlapInst(bx, by, branch, b, GAP / 2))) continue;
      const bi = instances.length;
      instances.push({ block: branch, x: snap(bx), y: snap(by), hub: false });
      connectors.push({ ai: hi, ap: portIdx(h.block, edge), bi, bp: portIdx(branch, 'T') });
    }
  }

  // the cavern's own look, rolled from the same stream so a seed is the whole place: which
  // planet type it wears and which variant of it. Returned as rolls rather than a palette,
  // so this module never imports one -- the caller maps them onto its own biome list.
  return { instances, connectors, biomeRoll: rnd(), variantRoll: rnd() };
}
