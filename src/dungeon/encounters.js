// Dungeon encounters (Dungeon Combat Arc, Phase B) -- the seal-zone fights, pure and
// headless-testable. Three pieces:
//
//   1. rollEncounters(comp, chf, seed): BAKE-TIME, decision 5 made code -- every wave is
//      rolled here from the dive seed and fixed in play (same seed = same dungeon = same
//      fights; no live director). Each combat component becomes one encounter: seeded
//      wave count, per-wave slammer/lancer composition (the surface baseline; Phase C
//      kinds are the spice later), spawn points on NAV-WALKABLE cells inside the
//      component with minimum spacing and door standoff.
//   2. Gates: while a zone is sealed, its DOORS are walls. gateRects(enc) returns the
//      thin world-space rects across each door opening; pointInGates is the movement
//      clause the walk view (and enemies) add to walkable().
//   3. DungeonZoneRuntime: the surface ZoneRuntime's law, re-stated over components --
//      one fight at a time, enter an idle zone to seal it, a cleared zone never
//      re-arms -- PLUS the wave ladder from project-final's encounter.js: the current
//      wave must be fully dead AND every corpse faded before the next spawns; the seal
//      releases only when the LAST wave's corpses have faded (the surface law).
//
// The runtime owns no enemy simulation: the host feeds it the living/fading counts each
// tick (Phase B probes today, the Phase C roster tomorrow -- the lifecycle never changes).

import { CELL, makeHfSampler } from './composite.js';
// the dungeon seals the way the surface does -- one radius, one ring -- from the SAME module,
// so the two can never drift and a dungeon fight is the same size as a surface one.
import { confineToArena, ZONE_R_MIN, ZONE_R_MAX } from '../space/encounterZones.js';
export { confineToArena, ZONE_R_MIN, ZONE_R_MAX };
import { combatComponents, dungeonNavWalkable, WALK_T } from './dungeonNav.js';

// ── tuning (the locked surface bands, restated for rooms) ─────────────────────────────
export const WAVES_MIN = 2; // waves per encounter roll band
export const WAVES_MAX = 4;
export const SPAWN_MIN = 2; // spawns per wave roll band
export const SPAWN_MAX = 5;
export const SPAWN_SPACING = 24; // min world units between spawns in a wave
export const DOOR_STANDOFF = 36; // spawns keep this far from any door (no doorway camping)
export const CORPSE_FADE = 0.4; // seconds a corpse lingers (the surface fade law)
export const HUSK_CHANCE = 0.18; // per-spawn kind roll: locked spice on the baseline
export const RAVAGER_CHANCE = 0.14; // locked 2026-07-12: the planted lane turret
export const IDOL_CHANCE = 0.09; // locked 2026-07-12: the long-lane anchor (rare, heavy)
export const FLICKER_CHANCE = 0.12; // locked 2026-07-12: the materialize assassin
export const LANCER_CHANCE = 0.19; // then lancer, else slammer (baseline mix)

// mulberry32 -- the house seeded RNG (morphgen / starfarer / GEN LAYOUT all carry it).
export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// BAKE-time: roll every encounter from the dive seed. Deterministic: components come in
// raster order, each takes a component-salted stream, and candidate cells are scanned in
// member order, so (comp, chf, seed) -> byte-identical rolls, always.
// opts.excludeAt {x, y}: the component containing this world point rolls NO encounter --
// the entrance room is safe, the donor's spawn-room law.
export function rollEncounters(comp, chf, seed, opts = {}) {
  const { WXMIN, WYMIN } = comp;
  const { grid, comps } = combatComponents(comp);
  const excludeId = opts.excludeAt
    ? componentAt(grid, comp, opts.excludeAt.x, opts.excludeAt.y)
    : 0;
  const encounters = [];
  for (const c of comps) {
    if (c.id === excludeId) continue;
    const rnd = mulberry32(((seed >>> 0) ^ Math.imul(c.id, 0x9e3779b9)) >>> 0 || 1);
    // candidate spawn cells: component members that are nav-walkable (the enemy law)
    // and past the door standoff. World coords at cell centres.
    const cand = [];
    for (let i = 0; i < c.members.length; i += 2) {
      const x = WXMIN + (c.members[i] + 0.5) * CELL,
        y = WYMIN + (c.members[i + 1] + 0.5) * CELL;
      if (!dungeonNavWalkable(chf, x, y)) continue;
      let nearDoor = false;
      for (const d of c.doors) {
        const dx = x - d.x,
          dy = y - d.y;
        if (dx * dx + dy * dy < DOOR_STANDOFF * DOOR_STANDOFF) {
          nearDoor = true;
          break;
        }
      }
      if (!nearDoor) cand.push(x, y);
    }
    const nWaves = WAVES_MIN + Math.floor(rnd() * (WAVES_MAX - WAVES_MIN + 1));
    const waves = [];
    for (let w = 0; w < nWaves; w++) {
      const nSpawn = SPAWN_MIN + Math.floor(rnd() * (SPAWN_MAX - SPAWN_MIN + 1));
      const spawns = [];
      let guard = 0;
      while (spawns.length < nSpawn && guard++ < 400 && cand.length) {
        const k = Math.floor(rnd() * (cand.length / 2)) * 2;
        const x = cand[k],
          y = cand[k + 1];
        let ok = true;
        for (const s of spawns) {
          const dx = x - s.x,
            dy = y - s.y;
          if (dx * dx + dy * dy < SPAWN_SPACING * SPAWN_SPACING) {
            ok = false;
            break;
          }
        }
        if (ok) {
          // the kind roll: husk (locked 2026-07-12) is the spice on the slammer/lancer
          // baseline (decision 4: the dungeon roster is ADDITIVE to the surface morphs)
          const r = rnd();
          const kind =
            r < HUSK_CHANCE
              ? 'husk'
              : r < HUSK_CHANCE + RAVAGER_CHANCE
                ? 'ravager'
                : r < HUSK_CHANCE + RAVAGER_CHANCE + IDOL_CHANCE
                  ? 'idol'
                  : r < HUSK_CHANCE + RAVAGER_CHANCE + IDOL_CHANCE + FLICKER_CHANCE
                    ? 'flicker'
                    : r <
                        HUSK_CHANCE + RAVAGER_CHANCE + IDOL_CHANCE + FLICKER_CHANCE + LANCER_CHANCE
                      ? 'lancer'
                      : 'slammer';
          spawns.push({ x, y, kind });
        }
      }
      if (spawns.length) waves.push({ spawns });
    }
    if (waves.length) {
      // THE SEAL IS CHOSEN BY PROOF, NOT BY FAITH. A door-derived gate is one clean bar
      // across a passage and is what a seal should look like; the perimeter seal is
      // exhaustive but walks the component's whole jagged rim, which draws as a staircase of
      // fields at odd angles. So build the door gates, FLOOD the walkable space with them as
      // walls, and only fall back to the perimeter for a zone whose doors genuinely fail to
      // close it. Every zone is airtight either way, and most of them look right.
      // ── THE SEAL IS AN ARENA, AS ON THE SURFACE (Mac 2026-07-19: "reuse the same system
      // as the surface. Visuals and everything") ────────────────────────────────────────
      // Everything before this sealed a zone by blocking its WAYS OUT, and every version of
      // that failed in its own way: gates built from a door list missed openings the list
      // never knew about (32 of 52 zones escapable), and gates built from the component's own
      // rim were airtight but drew as a staircase of fields at odd angles. The surface never
      // had either problem, because it does not seal exits at all -- it confines the player to
      // a RADIUS (confineToArena) and draws one ring. Symmetric by construction, nothing to
      // miss, one clean visual. The dungeon takes the same model, from the same module so the
      // two cannot drift: the arena is centred on the component, sized to it, and clamped into
      // the surface's own ZONE_R band so a dungeon fight is the same size as a surface one.
      const half = Math.max(
        (c.bbox.x1 - c.bbox.x0 + 1) * CELL * 0.5,
        (c.bbox.y1 - c.bbox.y0 + 1) * CELL * 0.5,
      );
      const radius = Math.max(ZONE_R_MIN, Math.min(ZONE_R_MAX, half));
      encounters.push({
        id: c.id,
        anchor: c.anchor,
        doors: c.doors,
        arena: { x: c.anchor.x, y: c.anchor.y, radius },
        waves,
      });
    }
  }
  return { encounters, componentGrid: grid };
}

// the world-space gate rects across an encounter's doors: a bar GATE_T deep along the
// door's outward normal, spanning the opening width. Sealed = these are walls.
// 6 -> 12 (Mac 2026-07-19: the band should be "thicker, matching the original cell size").
// The seal's COLLISION and its band are one rect, so a gate blocks exactly as deep as it
// reads; gateRects derives from this constant and the suite asserts against it, so both
// follow. 12 is the floor cell's own size.
export const GATE_T = 12;
// THE GATE SEALS WHAT WAS CARVED, NOT THE NOMINAL WIDTH (Mac 2026-07-19: "there's enough
// room sometimes to walk past the gates"). seg() snaps its carve to whole CELLS -- floor on
// the low edge, ceil on the high one -- so a corridor of nominal width w ends up as much as
// one CELL wider on EACH side. The gate spanned w, the floor spanned w + 2*CELL, and the
// difference was a walkable gap at each jamb: measured 17 escapes in 56 pushes across four
// seeds, every one of them at 0.55w or 0.72w from the centre, i.e. outside w/2 and inside
// the real corridor. The pad closes it at the same place the carve opened it.
export const GATE_PAD = CELL; // the fallback pad, when a door carries no measurement

// ── THE SEAL IS THE COMPONENT'S OWN PERIMETER ──────────────────────────────────────────
// Gates used to be built from the DOOR LIST, and a door only reaches an encounter if
// combatComponents' inward ray happens to land on it -- it probes from past the carve depth
// for eight cells and, missing, records the component as "honestly doorless". So a zone
// could seal with one gate, or none, while its floor still ran out into the next room.
// Measured by flooding the walkable space from inside each seal with the gates as walls:
// 32 of 52 zones leaked, and the leaking ones were mostly the zones reporting zero or one
// door. Pushing at the doors that DID exist could never find that, which is why an earlier
// pass came back clean.
// A seal is now derived from the component itself: every member cell whose neighbour is
// walkable but belongs to a different component (or to none) is an escape, and the escape is
// sealed where it happens. It cannot miss an opening, because it never looks for one -- it
// walks the whole boundary. Contiguous escapes merge into runs so a doorway seals as one bar
// rather than as a row of squares.
// does the walkable space escape this zone with these gates as walls? The flood is the only
// honest test of a seal: pushing the player at the doors it HAS cannot find an opening that
// never got a door (an earlier pass came back clean that way while 32 of 52 zones leaked).
export function sealLeaks(comp, chf, grid, enc, gates) {
  const key = (x, y) => Math.round(x / CELL) + ',' + Math.round(y / CELL);
  const seen = new Set([key(enc.anchor.x, enc.anchor.y)]);
  const q = [[enc.anchor.x, enc.anchor.y]];
  const N = [
    [CELL, 0],
    [-CELL, 0],
    [0, CELL],
    [0, -CELL],
  ];
  let guard = 0;
  while (q.length && guard++ < 60000) {
    const cur = q.pop();
    for (let i = 0; i < 4; i++) {
      const nx = cur[0] + N[i][0],
        ny = cur[1] + N[i][1];
      const k = key(nx, ny);
      if (seen.has(k)) continue;
      if (!dungeonNavWalkable(chf, nx, ny)) continue;
      if (pointInGates(gates, nx, ny)) continue;
      seen.add(k);
      const cid = componentAt(grid, comp, nx, ny);
      if (cid !== enc.id && cid !== 0) return true; // reached another zone: the seal leaks
      q.push([nx, ny]);
    }
  }
  return false;
}

export function sealRects(comp, grid, compId, members) {
  const hfAt = makeHfSampler(comp);
  const { WXMIN, WYMIN, GW, GH } = comp;
  const wx = (gx) => WXMIN + (gx + 0.5) * CELL,
    wy = (gy) => WYMIN + (gy + 0.5) * CELL;
  const walkable = (gx, gy) => hfAt(wx(gx), wy(gy)) < WALK_T;
  // collect escapes as {dir, fixed, free} in GRID space so runs merge exactly
  const byLane = new Map();
  for (let i = 0; i < members.length; i += 2) {
    const gx = members[i],
      gy = members[i + 1];
    const N = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let n = 0; n < 4; n++) {
      const dx = N[n][0],
        dy = N[n][1];
      const nx = gx + dx,
        ny = gy + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      if (grid[ny * GW + nx] === compId) continue; // still inside the zone
      if (!walkable(nx, ny)) continue; // rock: nothing to seal
      // lane key: the direction plus the coordinate that does NOT vary along the run
      const fixed = dx !== 0 ? nx : ny;
      const free = dx !== 0 ? ny : nx;
      const k = n + ':' + fixed;
      if (!byLane.has(k)) byLane.set(k, { dx, dy, fixed, free: [] });
      byLane.get(k).free.push(free);
    }
  }
  const rects = [];
  for (const lane of byLane.values()) {
    lane.free.sort((a, b) => a - b);
    let run0 = lane.free[0],
      prev = lane.free[0];
    const flush = (a, b) => {
      // the sealed cell span, extended GATE_T deep along the escape direction
      const half = GATE_T / 2;
      if (lane.dx !== 0) {
        const cx = wx(lane.fixed);
        rects.push({
          x0: cx - half,
          x1: cx + half,
          y0: wy(a) - CELL / 2,
          y1: wy(b) + CELL / 2,
        });
      } else {
        const cy = wy(lane.fixed);
        rects.push({
          x0: wx(a) - CELL / 2,
          x1: wx(b) + CELL / 2,
          y0: cy - half,
          y1: cy + half,
        });
      }
    };
    for (let i = 1; i < lane.free.length; i++) {
      if (lane.free[i] === prev || lane.free[i] === prev + 1) {
        prev = lane.free[i];
        continue;
      }
      flush(run0, prev);
      run0 = prev = lane.free[i];
    }
    flush(run0, prev);
  }
  return rects;
}
export function gateRects(enc) {
  // DOORS FIRST, PERIMETER AS THE BACKSTOP. A door-derived gate is one clean bar across a
  // passage, which is what a seal should look like; the perimeter seal is exhaustive but
  // walks the component's whole jagged rim -- 111 rects on one encounter, drawn as a
  // staircase of fields at odd angles (Mac: "why are the left to right sections angled
  // weirdly and not symmetrical"). So the doors are used when they actually close the zone,
  // and the perimeter is what catches a zone whose doors do not. rollEncounters decides
  // which by flooding, and stores the answer.
  if (enc.doors && enc.doors.length && !enc.usePerimeter) {
    return enc.doors.map((d) => {
      const hw = d.sealHalf != null ? d.sealHalf : d.w / 2 + GATE_PAD,
        ht = GATE_T / 2;
      if (d.dx === 0) return { x0: d.x - hw, x1: d.x + hw, y0: d.y - ht, y1: d.y + ht };
      return { x0: d.x - ht, x1: d.x + ht, y0: d.y - hw, y1: d.y + hw };
    });
  }
  if (enc.seals && enc.seals.length) return enc.seals;
  return enc.doors.map((d) => {
    // sealHalf is measured against the carved floor at bake time and is the truth; the pad
    // is only the fallback for a door that predates it.
    const hw = d.sealHalf != null ? d.sealHalf : d.w / 2 + GATE_PAD,
      ht = GATE_T / 2;
    // dir is the outward normal: T/B doors run horizontally (span x), L/R span y.
    if (d.dx === 0) return { x0: d.x - hw, x1: d.x + hw, y0: d.y - ht, y1: d.y + ht };
    return { x0: d.x - ht, x1: d.x + ht, y0: d.y - hw, y1: d.y + hw };
  });
}
export function pointInGates(gates, x, y) {
  for (const g of gates) if (x > g.x0 && x < g.x1 && y > g.y0 && y < g.y1) return true;
  return false;
}

// which component (id, or 0) a world point stands in -- the runtime's entry test.
export function componentAt(componentGrid, comp, x, y) {
  const gx = Math.floor((x - comp.WXMIN) / CELL),
    gy = Math.floor((y - comp.WYMIN) / CELL);
  if (gx < 0 || gy < 0 || gx >= comp.GW || gy >= comp.GH) return 0;
  return componentGrid[gy * comp.GW + gx];
}

// ── the lifecycle ──────────────────────────────────────────────────────────────────────
// States per encounter id: 'idle' | 'sealed' | 'cleared'. One fight at a time. The host
// ticks it with the active fight's body counts; the runtime answers with what to do.
export class DungeonZoneRuntime {
  constructor(encounters) {
    this.encounters = encounters;
    this.states = new Map(); // id -> state
    this.active = null; // the sealed encounter, or null
    this.waveI = 0;
    this.pendingSpawn = false; // host must spawn wave `waveI` of `active`
  }
  stateOf(id) {
    return this.states.get(id) || 'idle';
  }
  isSealed(id) {
    return this.stateOf(id) === 'sealed';
  }
  isCleared(id) {
    return this.stateOf(id) === 'cleared';
  }
  // player stands at a component id (componentAt): seal an idle zone on entry, one at a
  // time. Returns the encounter just sealed (host spawns wave 0 via takeSpawn), else null.
  tryEnter(componentId) {
    if (this.active || !componentId) return null;
    const enc = this.encounters.find((e) => e.id === componentId);
    if (!enc || this.stateOf(enc.id) !== 'idle') return null;
    this.states.set(enc.id, 'sealed');
    this.active = enc;
    this.waveI = 0;
    this.pendingSpawn = true;
    return enc;
  }
  // the host asks: is there a wave to spawn right now? Consumes the flag and returns the
  // wave def (spawn once per ladder step -- the donor's `spawned` latch).
  takeSpawn() {
    if (!this.active || !this.pendingSpawn) return null;
    this.pendingSpawn = false;
    return { encId: this.active.id, waveI: this.waveI, wave: this.active.waves[this.waveI] };
  }
  // tick with the active fight's body state: `living` = enemies of the current wave not
  // yet dead; `fading` = dead but corpse not yet faded. Advances the ladder / releases
  // the seal per the law: next wave only after living 0 AND fading 0; the seal lifts
  // only when the LAST wave is fully faded. Returns 'wave' | 'cleared' | null.
  tick(living, fading) {
    if (!this.active || this.pendingSpawn) return null;
    if (living > 0 || fading > 0) return null;
    if (this.waveI + 1 < this.active.waves.length) {
      this.waveI++;
      this.pendingSpawn = true;
      return 'wave';
    }
    this.states.set(this.active.id, 'cleared');
    this.active = null;
    this.waveI = 0;
    return 'cleared';
  }
}
