import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  OMNI_YAWS,
  cellForOmniFrame,
  cellForOmniManifestFrame,
  planOmniAtlas,
  validateOmniManifest,
} from '../../src/render/omniSpriteBake.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const manifest = JSON.parse(
  readFileSync(resolve(root, 'public/foes/stargrim-sprites.json'), 'utf8'),
);
const cavernBodies = readFileSync(resolve(root, 'src/dungeon/cavernBodies.js'), 'utf8');
const extractorBake = readFileSync(resolve(root, 'tools/extractor-spritebake.mjs'), 'utf8');

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let result = false;
  try {
    result = fn();
  } catch {
    result = false;
  }
  if (result) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}`);
  }
}

ok('the committed foe manifest satisfies the shared contract', () => {
  const errors = validateOmniManifest(manifest);
  if (process.env.VERBOSE && errors.length) console.log(errors);
  return errors.length === 0;
});
ok('the committed manifest keeps the canonical yaw count', () => manifest.angles === OMNI_YAWS);
ok('every packed foe frame keeps its exact committed source rectangle', () => {
  for (const faction of Object.values(manifest.factions)) {
    for (const [actionName, action] of Object.entries(faction.actions)) {
      if (Array.isArray(action)) continue;
      for (let frame = 0; frame < action.frames; frame++) {
        for (let yaw = 0; yaw < manifest.angles; yaw++) {
          const cell = cellForOmniManifestFrame(faction, actionName, frame, yaw, manifest.angles);
          if (
            !cell ||
            cell.x !== action.atlasX + yaw * action.frameW ||
            cell.y !== action.atlasY + frame * action.frameH ||
            cell.w !== action.frameW ||
            cell.h !== action.frameH
          ) {
            return false;
          }
        }
      }
    }
  }
  return true;
});
ok('the extractor manifest is exactly the shared plan for every frame and yaw', () => {
  const extractor = manifest.factions.extractor;
  const actionPlan = Object.entries(extractor.actions).map(([name, frames]) => ({
    name,
    frames: frames.length,
  }));
  const plan = planOmniAtlas(actionPlan, extractor.cellW, extractor.cellH, manifest.angles);
  for (const row of plan.rows) {
    for (let yaw = 0; yaw < plan.yaws; yaw++) {
      const planned = cellForOmniFrame(plan, row.action, row.frame, yaw);
      const committed = extractor.actions[row.action][row.frame][yaw];
      if (
        planned.x !== committed.x ||
        planned.y !== committed.y ||
        planned.w !== committed.w ||
        planned.h !== committed.h
      ) {
        return false;
      }
    }
  }
  return true;
});
ok('the cavern runtime no longer owns atlas coordinate arithmetic', () => {
  return (
    cavernBodies.includes('cellForOmniManifestFrame') &&
    !cavernBodies.includes('act.atlasX + oct * act.frameW') &&
    !cavernBodies.includes('act.atlasY + fi * act.frameH')
  );
});
ok('a missing manifest cell falls back to the slab instead of hiding the foe', () => {
  return cavernBodies.includes('if (cell) {') && !cavernBodies.includes('if (!cell) continue');
});
ok('the extractor baker consumes the shared planner and cell indexer', () => {
  return (
    extractorBake.includes('planOmniAtlas') &&
    extractorBake.includes('cellForOmniFrame') &&
    extractorBake.includes('OMNI_YAWS') &&
    !extractorBake.includes('const ANGLES = 8')
  );
});

console.log(`omni-sprite-manifest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
