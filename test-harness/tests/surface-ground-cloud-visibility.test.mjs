// Ground-object cloud visibility contract. Wreck and cavern providers are culled
// only during a cloud-covered render; deterministic placement remains unchanged.
import {
  isSurfaceGroundCloudOccluded,
  setSurfaceGroundCloudOccluded,
} from '../../src/space/surfaceGroundVisibility.js';
import { harness, stripCode } from '../lib/harness.mjs';
import { MOUTH_CELL, mouthForCell, mouthsNear } from '../../src/space/caveMouths.js';
import { WRECK_CELL, wreckForCell, wrecksNear } from '../../src/space/wreckSites.js';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const t = harness('surface-ground-cloud-visibility');
const ok = t.ok;

function findCell(make, size, seed) {
  for (let i = -30; i <= 30; i++)
    for (let j = -30; j <= 30; j++) {
      const item = make(i, j, size, seed);
      if (item) return item;
    }
  return null;
}

const seed = 137;
const mouth = findCell(mouthForCell, MOUTH_CELL, seed);
const wreck = findCell(wreckForCell, WRECK_CELL, seed);

ok('test fixtures resolve deterministic ground objects', () => !!mouth && !!wreck);

setSurfaceGroundCloudOccluded(false);
ok('ground objects remain queryable outside cloud rendering', () =>
  mouthsNear(mouth.x, mouth.y, MOUTH_CELL, seed, null, 0).length === 1 &&
  wrecksNear(wreck.x, wreck.y, WRECK_CELL, seed, null, 0).length === 1,
);

setSurfaceGroundCloudOccluded(true);
ok('cloud-covered rendering withholds wrecks and cavern entrances', () =>
  mouthsNear(mouth.x, mouth.y, MOUTH_CELL, seed, null, 0).length === 0 &&
  wrecksNear(wreck.x, wreck.y, WRECK_CELL, seed, null, 0).length === 0,
);
ok('visibility state reports the active cloud gate', () => isSurfaceGroundCloudOccluded());
setSurfaceGroundCloudOccluded(false);

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const scene = stripCode(readFileSync(join(root, 'src', 'space', 'surfaceSceneVisual.js'), 'utf8'));
const zones = stripCode(readFileSync(join(root, 'src', 'space', 'encounterZones.js'), 'utf8'));
ok('the scene scopes cloud culling to render and restores it afterward', () =>
  /setSurfaceGroundCloudOccluded\(cloudCoverActive\(this\._resolved\)\)/.test(scene) &&
  /finally\s*{\s*setSurfaceGroundCloudOccluded\(previous\)/.test(scene),
);
ok('waypoint providers are not cloud-culled', () => !/surfaceGroundVisibility/.test(zones));

t.done();
