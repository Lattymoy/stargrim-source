// ─────────────────────────────────────────────────────────────
// EXTRACTOR SPRITE BAKE
//
// The voxlight enemy-sprite workflow, ported into this repo for the extractor.
// The original (`tools/stargrim-spritebake.mjs`) lives in project-final and is
// not on this machine, so this is a re-implementation against the OUTPUT
// CONTRACT rather than a copy of the source -- the manifest shape, the atlas
// packing and the projection are all matched to `public/foes/`.
//
// THE PERFORMANCE LAW: everything is pre-rendered here so the runtime does
// nothing but drawImage. No voxel maths ships to the browser.
//
// PROJECTION is stargrim's oblique, the same one the foe atlases use:
//     screen x = world x
//     screen y = depth * 0.6 - height * 0.86
// Matching it matters more than any refinement -- a machine baked on a different
// camera sits in a different world to the enemies standing next to it.
//
// USAGE:  node tools/extractor-spritebake.mjs
// WRITES: public/foes/extractor.png + merges into stargrim-sprites.json
// ─────────────────────────────────────────────────────────────

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from './headlessCanvas.mjs';
import { buildExtractor, exFaces } from '../src/vessel/extractorModel.js';
import {
  OMNI_YAWS,
  cellForOmniFrame,
  planOmniAtlas,
  validateOmniPlan,
} from '../src/render/omniSpriteBake.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(HERE, '../public/foes');

// ── the shared contract ──
const ANGLES = OMNI_YAWS;
const DEPTH_K = 0.6; // stargrim oblique: depth -> screen y
const HEIGHT_K = 0.86; // stargrim oblique: height -> screen y
const PAD = 2; // transparent gutter so neighbours never bleed under filtering
const WORLD_HEIGHT = 44; // model units, foot plane to highest authored point

// ── the actions, which are the extractor's REAL states, not a generic set ──
// Each is a list of poses; a one-frame action is a static sprite.
const ACTIONS = {
  // folded, falling. The legs are in and the mast is stowed.
  descend: [{ legFold: 1, pistonT: 0 }],
  // the reach: legs coming down over four frames, played on the last of the drop
  reach: [{ legFold: 0.8 }, { legFold: 0.55 }, { legFold: 0.28 }, { legFold: 0 }],
  // planted and idle
  idle: [{}],
  // WORKING: the mast piston, the one loop that says it is mining
  work: [
    { pistonT: 0 },
    { pistonT: 0.45 },
    { pistonT: 0.85 },
    { pistonT: 1 },
    { pistonT: 0.7 },
    { pistonT: 0.28 },
  ],
  // the health ring emptying -- four steps, because steps read at distance
  hurt: [{ damage: 0.25 }, { damage: 0.5 }, { damage: 0.75 }],
  // dying: band dark, lamp guttering, head hung
  dying: [
    { damage: 0.95, headYaw: 0.6 },
    { damage: 1, headYaw: 1.2 },
  ],
  // launch: legs snapping back in
  launch: [{ legFold: 0.2 }, { legFold: 0.55 }, { legFold: 1 }],
};

// ── shading, matched to the vessel's own lambert + ramp lookup ──
const LIGHT = (() => {
  const v = [-0.42, -0.58, 0.7];
  const m = Math.hypot(...v);
  return v.map((c) => c / m);
})();

function shade(face) {
  const d = face.n[0] * LIGHT[0] + face.n[1] * LIGHT[1] + face.n[2] * LIGHT[2];
  // 0..4 into the ramp; emissive faces clamp to the top so a lamp stays a lamp
  // whichever way it happens to be pointing.
  const k = face.emit > 0.5 ? 4 : Math.max(0, Math.min(4, Math.round((d * 0.5 + 0.5) * 4)));
  const c = face.b[k];
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** Project a model vertex to sprite space at a given yaw. */
function project(v, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const x = v[0] * c - v[1] * s;
  const depth = v[0] * s + v[1] * c;
  const z = v[2];
  return { sx: x, sy: depth * DEPTH_K - z * HEIGHT_K, depth };
}

/** Painter's-order draw of the current exFaces into ctx, offset to (ox, oy). */
function drawFaces(ctx, yaw, ox, oy, scale) {
  const list = exFaces
    .map((f) => {
      const pts = f.p.map((v) => project(v, yaw));
      let d = 0;
      for (const p of pts) d += p.depth;
      return { f, pts, d: d / pts.length };
    })
    // far first: the oblique camera has no z-buffer here, so depth order IS the
    // occlusion. Sorting by centroid is enough for a convex-ish machine.
    .sort((a, b) => a.d - b.d);

  for (const { f, pts } of list) {
    ctx.fillStyle = shade(f);
    ctx.beginPath();
    pts.forEach((p, i) => {
      const X = ox + p.sx * scale;
      const Y = oy + p.sy * scale;
      if (i === 0) ctx.moveTo(X, Y);
      else ctx.lineTo(X, Y);
    });
    ctx.closePath();
    ctx.fill();
    // a hairline stroke in the same colour closes the seams between coplanar
    // quads that rounding would otherwise leave as transparent cracks
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/** Measure the model across every pose and yaw, so one cell size fits all. */
function measure(scale) {
  let mnx = 1e9,
    mny = 1e9,
    mxx = -1e9,
    mxy = -1e9;
  for (const poses of Object.values(ACTIONS)) {
    for (const pose of poses) {
      buildExtractor(pose);
      for (let a = 0; a < ANGLES; a++) {
        const yaw = (a / ANGLES) * Math.PI * 2;
        for (const f of exFaces) {
          for (const v of f.p) {
            const p = project(v, yaw);
            mnx = Math.min(mnx, p.sx * scale);
            mxx = Math.max(mxx, p.sx * scale);
            mny = Math.min(mny, p.sy * scale);
            mxy = Math.max(mxy, p.sy * scale);
          }
        }
      }
    }
  }
  return { mnx, mny, mxx, mxy };
}

export function bakeExtractor({
  outDir = OUT_DIR,
  baseManifestPath = resolve(OUT_DIR, 'stargrim-sprites.json'),
  quiet = false,
} = {}) {
  mkdirSync(outDir, { recursive: true });

  // figHeightPx 64 in the foe manifest is the FIGURE height; the extractor is a
  // machine roughly 2.5x a person. Its runtime scale is driven by the explicit
  // baked foot-to-head projection below, never by cell padding or the ground anchor.
  const SCALE = 2.0;
  const b = measure(SCALE);
  const cellW = Math.ceil(b.mxx - b.mnx) + PAD * 2;
  const cellH = Math.ceil(b.mxy - b.mny) + PAD * 2;
  const originX = -b.mnx + PAD;
  const originY = -b.mny + PAD;
  const figureHeightPx = Math.max(1, Math.round(WORLD_HEIGHT * HEIGHT_K * SCALE));

  const actionNames = Object.keys(ACTIONS);
  const plan = planOmniAtlas(
    actionNames.map((name) => ({ name, frames: ACTIONS[name].length })),
    cellW,
    cellH,
    ANGLES,
  );
  const planErrors = validateOmniPlan(plan);
  if (planErrors.length) throw new Error(`invalid extractor atlas plan: ${planErrors.join('; ')}`);

  const canvas = createCanvas(plan.width, plan.height);
  const ctx = canvas.getContext('2d');
  // HARD EDGES. These are pixel sprites sitting beside pixel-art foe atlases;
  // antialiased quad edges would give every face a soft fringe and blow the
  // palette out (measured: 477 distinct colours with AA on, against a 20-entry
  // ramp set). Off, the output is exactly the ramp.
  ctx.antialias = 'none';
  ctx.patternQuality = 'nearest';

  const actions = {};
  for (const row of plan.rows) {
    buildExtractor(ACTIONS[row.action][row.frame]);
    const cells = [];
    for (let yawIndex = 0; yawIndex < plan.yaws; yawIndex++) {
      const cell = cellForOmniFrame(plan, row.action, row.frame, yawIndex);
      const yaw = (yawIndex / plan.yaws) * Math.PI * 2;
      drawFaces(ctx, yaw, cell.x + originX, cell.y + originY, SCALE);
      cells.push(cell);
    }
    if (!actions[row.action]) actions[row.action] = [];
    actions[row.action].push(cells);
  }

  const atlasPath = resolve(outDir, 'extractor.png');
  writeFileSync(atlasPath, canvas.toBuffer('image/png'));

  // merge into the shared manifest rather than writing a second one, so the
  // runtime keeps ONE loader
  const manifestPath = resolve(outDir, 'stargrim-sprites.json');
  const m = existsSync(baseManifestPath)
    ? JSON.parse(readFileSync(baseManifestPath, 'utf8'))
    : { angles: plan.yaws, factions: {} };
  m.angles = plan.yaws;
  m.factions = m.factions || {};
  m.factions.extractor = {
    atlas: 'extractor.png',
    worldHeight: WORLD_HEIGHT,
    figureHeightPx,
    cellW,
    cellH,
    // where the FOOT PLANE sits inside a cell, so the runtime can stand it on
    // the ground instead of guessing a pivot
    originX: Math.round(originX),
    originY: Math.round(originY),
    actions,
  };
  writeFileSync(manifestPath, JSON.stringify(m, null, 1));

  if (!quiet) {
    console.log(`extractor.png  ${plan.width}x${plan.height}  cell ${cellW}x${cellH}`);
    console.log(
      `  ${actionNames.length} actions, ${plan.rows.length} frames, ${plan.yaws} yaws = ${plan.cells} cells`,
    );
    console.log(`  origin (${Math.round(originX)},${Math.round(originY)}) inside the cell`);
    console.log(`  figure height ${figureHeightPx}px = ${WORLD_HEIGHT} world units`);
    for (const n of actionNames) console.log(`  ${n.padEnd(9)} ${ACTIONS[n].length} frame(s)`);
  }

  return { atlasPath, manifestPath, faction: m.factions.extractor, plan };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  bakeExtractor();
}
