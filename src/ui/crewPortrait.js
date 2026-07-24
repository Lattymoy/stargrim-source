// ── CREW PORTRAITS ───────────────────────────────────────────────────────────
// A crew portrait is the crew member, drawn by the SAME renderer that draws
// them walking the ship: buildFigure + renderRoverSprite in CRT_AMBER. So the
// face in the menu and the figure at the console are one person, in one
// phosphor, and there is no second art path to fall out of sync.
//
// WHAT THIS FILE GOT WRONG FIRST (2026-07-24, Mac: "why are you using shit
// that's deprecated? Look at how the space station does it"). The first cut
// rendered portraits through crew-rig.mjs -- init/setState/drawRiggedIdle with
// appearanceFor's full-colour skin, hair and clothing. That path is the
// character-select screen's, not the menus': every figure in the ship and
// cavern views moved to buildFigure/renderRoverSprite, and this file was the
// only thing in src still importing crew-rig at all. Worse, it was
// full-colour inside an amber CRT panel -- wrong even when it drew.
//
// vesselCrew's own note is the design: the crew "read like they're drawn on
// the same amber CRT as the rest of the UI". Portraits obey that.
import { buildFigure, FIGURE_H } from './figure.js';
import { renderRoverSprite } from '../morph/rover.js';
import { CRT_AMBER } from './vesselCrew.js';

// the square voxel buffer, and the scale DERIVED from the figure's own height
// the way blitFigure derives it (N = FIGURE_H * scale + 8) -- never a typed
// number that could drift from the renderer
const N = 56;
const SCALE = (N - 8) / FIGURE_H;

const CACHE = new Map();

/** the stable identity a portrait is cached by */
function keyOf(sf) {
  if (!sf) return null;
  if (sf.id !== undefined && sf.id !== null) return String(sf.id);
  if (sf.seed !== undefined && sf.seed !== null) return 's' + sf.seed;
  return null;
}

/**
 * The portrait for a crew member or starfarer, rendered once and cached.
 * @param {object} sf anything carrying a stable id or seed
 * @returns {HTMLCanvasElement|null} null when there is nothing to draw, which
 *   every caller already handles by falling back to a silhouette
 */
export function crewPortrait(sf) {
  const key = keyOf(sf);
  if (!key || typeof document === 'undefined') return null;
  const hit = CACHE.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  // a standing idle figure, faced the way the roster strip reads
  const faces = buildFigure(CRT_AMBER, { t: 0 });
  renderRoverSprite(c, faces, CRT_AMBER, {
    heading: 0,
    scale: SCALE,
    sun: 55,
    anchorY: N - 2,
  });
  CACHE.set(key, c);
  return c;
}

/** drop cached portraits (a new game, or a roster wipe) */
export function clearCrewPortraits() {
  CACHE.clear();
}
