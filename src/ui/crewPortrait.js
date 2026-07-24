// ── CREW PORTRAITS ───────────────────────────────────────────────────────────
// A crew portrait is not an asset: it is the crew member, drawn by the same rig
// that draws them in the world, through the same `appearanceFor` that gives
// them their look. So a portrait cannot drift from the person it shows -- there
// is no second art path to fall out of sync.
//
// WHY THIS FILE EXISTS (2026-07-24, Mac: "ensure the crew portraits are
// correctly being used in the menu UI"). They were not, in three separate
// ways, all of them silent:
//   - shipPanel reads `entry.portrait`, and its controller wrote `img: null`.
//     The names never matched, so the real-portrait branch was unreachable
//     code and every slot fell back to the generic silhouette.
//   - `setStationPortraits` was exported and NEVER CALLED anywhere in src, so
//     the station's `portraitFor` returned null for every starfarer.
//   - the ship's crew records had no link to a starfarer at all -- no seed, no
//     callsign, purely positional -- so even a fixed key name had nothing to
//     draw. The controller read `k.callsign`, which never existed either, and
//     every stored crew label rendered as an empty string.
//
// The rig's palette is GLOBAL (setPalette mutates it), which is why
// stargazeScene renders candidates one at a time and captures each. The same
// rule holds here: render, capture, cache -- never hold a live rig canvas and
// expect it to survive the next portrait.
import {
  init as rigInit,
  setState as rigSetState,
  setPalette,
  createDefaultPose,
  drawRiggedIdle,
} from '../crew-rig.mjs';
import { appearanceFor } from '../starfarer/appearance.js';

// head-and-shoulders framing is the panel's job (it cover-scales and biases to
// keep the head), so this bakes the whole standing figure and lets each slot
// crop it. One image serves every menu that wants a face.
const W = 48;
const H = 64;

const CACHE = new Map();

/** the stable identity a portrait is cached and seeded by */
function keyOf(sf) {
  if (!sf) return null;
  if (sf.id !== undefined && sf.id !== null) return String(sf.id);
  if (sf.seed !== undefined && sf.seed !== null) return 's' + sf.seed;
  return null;
}

/**
 * appearanceFor reads `.seed` and NOTHING ELSE -- a subject carrying only an
 * id falls through to seed 0, which is why the first cut of the ship panel's
 * portraits rendered four identical faces for four crew. Anything without a
 * seed gets one hashed from its stable key, so a subject identified by name
 * or callsign still looks like an individual.
 */
function seededSubject(sf) {
  if (sf && sf.seed !== undefined && sf.seed !== null) return sf;
  const key = keyOf(sf);
  if (key === null) return sf;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return { ...sf, seed: h >>> 0 };
}

/**
 * The portrait for a starfarer, rendered once and cached.
 * @param {object} sf a starfarer (carries seed / id)
 * @returns {HTMLCanvasElement|null} null when there is nothing to draw, which
 *   every caller already handles by falling back to a silhouette
 */
export function crewPortrait(sf) {
  const key = keyOf(sf);
  if (!key || typeof document === 'undefined') return null;
  const hit = CACHE.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  // the recipe is stargazeScene's, deliberately: one figure, one appearance,
  // captured before the next setPalette overwrites the live palette
  setPalette(appearanceFor(seededSubject(sf)));
  rigInit({ canvas: c, originX: W / 2, originY: H - 6 });
  rigSetState({ facing: 1, mode: 'idle', af: 0 });
  drawRiggedIdle(createDefaultPose());
  CACHE.set(key, c);
  return c;
}

/** drop cached portraits (a new game, or a roster wipe) */
export function clearCrewPortraits() {
  CACHE.clear();
}
