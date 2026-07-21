// The procedural player morph is unknown at build time, so its omnidirectional
// atlas is baked once when the spec is assigned. Layout comes from the shared
// sprite-bake contract; geometry is retained alongside pixels so the live
// renderer can reuse the same frame for shadows and effect anchors.

import { OMNI_YAWS, cellForOmniFrame, planOmniAtlas } from '../render/omniSpriteBake.js';
import {
  beginMorphBake,
  endMorphBake,
  getLastMorphRasterSelection,
  noteMorphRasterResult,
  registerLastMorphGeometry,
  resetMorphBakeSession,
  setMorphBakeMeasurement,
} from './morphRuntimeCache.js';

export const GAIT_STEPS = 8;
export const YAWS = OMNI_YAWS;
export const MORPH_STEPS = 12;

const ACTIONS = [
  { name: 'walk-greatsword', frames: GAIT_STEPS },
  { name: 'walk-heavybolt', frames: GAIT_STEPS },
  { name: 'morph-bare', frames: 6 },
  { name: 'morph-greatsword', frames: 5 },
  { name: 'morph-heavybolt', frames: 5 },
  { name: 'ship-idle', frames: 1 },
  { name: 'ship-cruise', frames: 1 },
  { name: 'ship-thrust', frames: 1 },
];

export function planMorphAtlas(cellW, cellH) {
  return planOmniAtlas(ACTIONS, cellW, cellH, YAWS);
}

function actionMatchesForm(action, form) {
  return (
    (form === 'walk' && action.startsWith('walk-')) ||
    (form === 'morph' && action.startsWith('morph-')) ||
    (form === 'ship' && action.startsWith('ship-'))
  );
}

/**
 * Runtime cell selection is deliberately conservative. The builder facade first
 * resolves a cached geometry frame and records its exact action/frame. A raster
 * cell is returned only for that same frame, preventing an unarmed or neutral
 * sprite from replacing a live weapon, attack, bank, suspension or air pose.
 */
export function cellFor(plan, form, _u, yaw, cellW = plan.cellW, cellH = plan.cellH) {
  const selection = getLastMorphRasterSelection();
  if (!selection || !actionMatchesForm(selection.action, form)) {
    noteMorphRasterResult(false);
    return null;
  }
  const cell = cellForOmniFrame(plan, selection.action, selection.frame, yaw, cellW, cellH);
  noteMorphRasterResult(!!cell);
  return cell;
}

export function savedMsPerSecond(msPerBuild, fps = 60) {
  return msPerBuild * fps;
}

export function buildsAvoided(seconds, fps = 60) {
  return Math.round(seconds * fps);
}

/**
 * Bake one spec.
 *
 * Each action frame builds its geometry ONCE, snapshots the pose anchors, then
 * renders that immutable face list at all eight yaws. The old implementation
 * rebuilt the same row eight times—once per camera angle—which multiplied bake
 * cost without changing geometry.
 */
export function bakeMorph(deps, spec, makeCanvas, opts = {}) {
  const cellW = opts.cellW || 96;
  const cellH = opts.cellH || 84;
  const plan = planMorphAtlas(cellW, cellH);
  const C = deps.makePalette(opts.faction || 'ALLIANCE');
  const atlas = makeCanvas(plan.width, plan.height);
  const actx = atlas.getContext('2d');
  const scratch = makeCanvas(cellW, cellH);
  const scratchCtx = scratch.getContext('2d');
  const bot = spec.body.bot;
  const ship = spec.body.ship;
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let complete = false;

  // Only one player morph atlas is active. Replacing it must release the old
  // geometry frames as well as the old canvas or repeated claims leak bodies.
  resetMorphBakeSession();
  beginMorphBake();
  try {
    for (let rowIndex = 0; rowIndex < plan.rows.length; rowIndex++) {
      const row = plan.rows[rowIndex];
      const built = facesFor(deps, row, C, bot, ship);
      if (!built) continue;
      registerLastMorphGeometry(row.action, row.frame);

      for (let yaw = 0; yaw < YAWS; yaw++) {
        scratchCtx.clearRect(0, 0, cellW, cellH);
        deps.renderRoverSprite(scratch, built.faces, C, {
          heading: (yaw / YAWS) * Math.PI * 2,
          pitch: 0,
          roll: 0,
          susp: null,
          scale: opts.scale || 1.15,
          sun: opts.sunDeg != null ? opts.sunDeg : 50,
          bands: 4,
          anchorY: opts.anchorY != null ? opts.anchorY : Math.round(cellH * (27 / 42)),
        });
        actx.drawImage(scratch, yaw * cellW, rowIndex * cellH);
      }
    }
    complete = true;
  } finally {
    endMorphBake();
    if (!complete) resetMorphBakeSession();
  }

  const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
  setMorphBakeMeasurement({
    bakeMs: ended - started,
    atlasBytes: plan.width * plan.height * 4,
  });
  return { canvas: atlas, plan, cellW, cellH };
}

function facesFor(deps, row, C, bot, ship) {
  const action = row.action;

  if (action === 'walk-greatsword' || action === 'walk-heavybolt') {
    const weapon = action.slice('walk-'.length);
    return {
      kind: 'walker',
      faces: deps.buildWalker(
        C,
        {
          phase: (row.frame / GAIT_STEPS) * Math.PI * 2,
          mov: 1,
          m: 1,
          t: 0,
          weapon,
          ...(weapon === 'heavybolt' ? { gun: { aim: 0 } } : {}),
        },
        bot && bot.dims,
        bot && bot.topo,
      ),
    };
  }

  if (action === 'morph-bare') {
    const m = (row.frame / 5) * 0.5;
    return {
      kind: 'walker',
      faces: deps.buildWalker(
        C,
        { phase: 0, mov: 0, m, t: 0 },
        bot && bot.dims,
        bot && bot.topo,
      ),
    };
  }

  if (action === 'morph-greatsword' || action === 'morph-heavybolt') {
    const weapon = action.slice('morph-'.length);
    const m = 0.52 + (row.frame / 4) * 0.33;
    return {
      kind: 'walker',
      faces: deps.buildWalker(
        C,
        {
          phase: 0,
          mov: 0,
          m,
          t: 0,
          weapon,
          ...(weapon === 'heavybolt' ? { gun: { aim: 0 } } : {}),
        },
        bot && bot.dims,
        bot && bot.topo,
      ),
    };
  }

  if (action.startsWith('ship-')) {
    const thrust = action === 'ship-idle' ? 0 : action === 'ship-cruise' ? 0.5 : 1;
    return {
      kind: 'ship',
      faces: deps.buildShip(
        C,
        { s: 1, t: 0, gear: 0, thrust, bank: 0 },
        ship && ship.dims,
        ship && ship.topo,
      ),
    };
  }

  return null;
}
