import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  OMNI_YAWS,
  cellForOmniManifestFrame,
  validateOmniManifest,
} from '../../src/render/omniSpriteBake.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const manifest = JSON.parse(readFileSync(resolve(root, 'public/foes/stargrim-sprites.json'), 'utf8'));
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
ok('packed foe coordinates are unchanged by the adapter', () => {
  const action = manifest.factions.husk.actions.walk;
  const cell = cellForOmniManifestFrame(manifest.factions.husk, 'walk', 3, 6, manifest.angles);
  return (
    cell.x === action.atlasX + 6 * action.frameW &&
    cell.y === action.atlasY + 3 * action.frameH &&
    cell.w === action.frameW &&
    cell.h === action.frameH
  );
});
ok('explicit extractor coordinates are unchanged by the adapter', () => {
  const action = manifest.factions.extractor.actions.reach;
  const cell = cellForOmniManifestFrame(manifest.factions.extractor, 'reach', 2, 7, manifest.angles);
  const legacy = action[2][7];
  return cell.x === legacy.x && cell.y === legacy.y && cell.w === legacy.w && cell.h === legacy.h;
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
