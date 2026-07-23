// ── MORPH ICONS ──────────────────────────────────────────────────────────────────────────
// The equipped machine rendered small, in a chosen FORM, as a UI icon (Mac 2026-07-23:
// "proper icons for this reflecting the morph design in bot form. With the ability to morph
// by tapping a button"). First consumer is the cargo panel's MORPH slot; the hangar view's
// slot rows are the obvious second.
//
// FOURTH CONSUMER OF THE DIMS-LESS SPEC ([[Critical Rules]]: treat any new spec consumer as
// a fourth until proven otherwise -- this one is, from birth): the authored starter carries
// no buggy geometry, so the buggy form routes on `body.buggy.family` to buildRover. The bot
// and ship builders take undefined dims and fall through to the authored machines, which is
// the null-A path the starter exists to exercise.
import {
  makePalette,
  buildRover,
  buildWalker,
  buildShip,
  renderRoverSprite,
} from '../morph/rover.js';
import { buildProcBuggy } from '../morph/morphbody.js';

export const ICON_FORMS = ['bot', 'buggy', 'ship'];

let PAL = null;

/** The faces of `spec` in `form`, headlessly buildable (no document). */
export function morphIconFaces(spec, form) {
  if (!PAL) PAL = makePalette('ALLIANCE');
  const b = (spec && spec.body) || {};
  if (form === 'bot')
    return buildWalker(
      PAL,
      { phase: 0, mov: 0, m: 1, t: 0 },
      b.bot ? b.bot.dims : undefined,
      b.bot ? b.bot.topo : undefined,
    );
  if (form === 'ship')
    return buildShip(
      PAL,
      { s: 1, t: 0, gear: 1, thrust: 0 },
      b.ship ? b.ship.dims : undefined,
      b.ship ? b.ship.topo : undefined,
    );
  return b.buggy && b.buggy.family ? buildProcBuggy(PAL, spec) : buildRover(PAL);
}

// one cache entry per (spec identity, form): specs are immutable objects, so identity is the
// right key and an equip swap naturally repaints
const cache = new Map();

/**
 * A canvas holding `spec` rendered in `form`, cached. Needs a document; callers in gates use
 * morphIconFaces instead.
 * @returns {HTMLCanvasElement}
 */
export function morphIconCanvas(spec, form, px = 72) {
  const key = form + ':' + px;
  let bySpec = cache.get(spec);
  if (bySpec && bySpec[key]) return bySpec[key];
  if (!bySpec) cache.set(spec, (bySpec = {}));
  const c = document.createElement('canvas');
  c.width = c.height = px;
  renderRoverSprite(c, morphIconFaces(spec, form), PAL, {
    heading: 0.7, // three-quarter view: the read every machine gallery uses
    scale: (px / 46) * 0.82,
    sun: 35,
    bands: 4,
    anchorY: px * 0.66,
  });
  bySpec[key] = c;
  return c;
}
