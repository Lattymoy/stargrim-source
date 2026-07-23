// ── CAVERN ENTRY ─────────────────────────────────────────────────────────────────────────
// One pure answer to "where does this surface endpoint put the player inside the bake?"
//
// Composite openings are wall data: the visible aperture sits on the room's outward-facing
// port, while the player must stand on actual walkable floor just inside it. A paired cavern
// can be entered through either canonical opening, so instances[0] is not an entry contract.
// This resolver walks inward along the opening normal until it reaches the same heightfield
// threshold used by player collision and navmesh construction.

import { CELL, makeHfSampler } from './composite.js';
import { WALK_T } from './dungeonNav.js';

export const ENTRY_SCAN_MAX = 24 * CELL;

/**
 * @param {object} comp baked dungeon composite
 * @param {'entrance'|'exit'} kind canonical opening owned by the surface mouth used
 * @param {{x:number,y:number}} fallback known-safe room point
 * @returns {{x:number,y:number,kind:'entrance'|'exit',opening:object|null}}
 */
export function resolveCavernEntry(comp, kind = 'entrance', fallback = { x: 0, y: 0 }) {
  const requested = kind === 'exit' ? 'exit' : 'entrance';
  const opening =
    (comp.openings || []).find((o) => o.kind === requested) || (comp.openings || [])[0] || null;
  if (!opening) return { x: fallback.x, y: fallback.y, kind: 'entrance', opening: null };

  const hfAt = makeHfSampler(comp);
  const max = Math.max(ENTRY_SCAN_MAX, opening.w + CELL * 4);
  for (let d = CELL; d <= max; d += CELL) {
    const x = opening.x - opening.dx * d;
    const y = opening.y - opening.dy * d;
    if (hfAt(x, y) < WALK_T) return { x, y, kind: opening.kind, opening };
  }

  // A malformed opening must not strand scene construction. The fallback is the layout's
  // authored spawn-room centre, which the existing bake contract already treats as safe.
  return { x: fallback.x, y: fallback.y, kind: opening.kind, opening };
}
