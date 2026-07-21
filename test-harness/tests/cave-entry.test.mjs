// WALKING INTO A CAVE MOUTH (Cavern Integration Arc, Phase A).
//
// The parts are covered where they can be: caveMouths' placement and entry radius have their
// own suite, cavernLayout's determinism has one, and the biome list is pure. What this checks
// is the JOIN -- that the surface asks, the scene decides, and the cavern is built from the
// mouth's own seed -- because that join spans a world module, a scene and the runtime, and
// the last time a join like it broke (CavernScene calling a deleted drawOpenings) nothing
// caught it for a commit.
//
// Static, deliberately. Driving the real walk-in needs a browser, a booted planet, stepping
// out of the rover through the UI and then finding a mouth that is minutes apart by design.
// That is a playtest, not a test, and it is honest to say so rather than fake it.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mouthForCell, atMouth, mouthRadius, MOUTH_CELL } from '../../src/space/caveMouths.js';
import { layoutFromSeed } from '../../src/dungeon/cavernLayout.js';
import { biomeForRolls } from '../../src/dungeon/cavernBiomes.js';
import { bakeComposite } from '../../src/dungeon/composite.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
let pass = 0,
  fail = 0;
function assert(ok, what, got) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL:', what, got !== undefined ? '-- ' + got : '');
  }
}

// ── the world asks the right question ──
{
  const w = read('src/space/surfaceWorld.js');
  assert(/export function enteredMouth\(\)/.test(w), 'entry: the world exposes enteredMouth');
  const fn = w.slice(w.indexOf('export function enteredMouth()'));
  const body = fn.slice(0, fn.indexOf('\n}'));
  assert(/isOnFoot\(\)/.test(body), 'entry: you walk into a cave, you do not drive into one');
  assert(/atMouth\(/.test(body), 'entry: it uses the shared radius, not its own number');
  assert(/mouthSpotOk\(/.test(body), 'entry: a mouth the ground rejected cannot be entered');
  assert(
    !/requestTransition|setScene/.test(body),
    'entry: the WORLD does not change scene -- that decision is the scene\'s',
  );
}

// ── the scene decides, and builds the cavern from the mouth ──
{
  const sc = read('src/space/surfaceScene.js');
  assert(/enteredMouth/.test(sc), 'entry: the scene polls the world');
  assert(/layoutFromSeed\(mouth\.cavernSeed\)/.test(sc), "entry: the cavern comes from THAT mouth's seed");
  assert(/to: 'cavern'/.test(sc), 'entry: it transitions to the cavern scene');
  assert(/cavernReturn/.test(sc), 'entry: it remembers where to put the player back');
  assert(/biomeForRolls\(/.test(sc), 'entry: the biome is rolled from the same seed as the rooms');
}

// ── and the far end can actually build what it is handed ──
{
  let built = 0;
  const seeds = [];
  for (let i = -30; i < 30 && seeds.length < 6; i++) {
    const m = mouthForCell(i, 3, MOUTH_CELL, 2026);
    if (m) seeds.push(m.cavernSeed);
  }
  assert(seeds.length >= 3, 'entry: the sample found mouths to enter', String(seeds.length));
  for (const s of seeds) {
    const lay = layoutFromSeed(s);
    const biome = biomeForRolls(lay.biomeRoll, lay.variantRoll);
    const comp = bakeComposite(lay.instances, lay.connectors, -13, biome.type === 'STATION');
    if (comp.GW > 0 && comp.openings.length && biome.rgb && biome.rgb.length) built++;
  }
  assert(built === seeds.length, 'entry: every mouth opens a cavern that bakes and is coloured', `${built}/${seeds.length}`);
}

// ── the radius is the HOLE, at whatever width the mouth rolled ──
{
  for (const w of [70, 100, 130]) {
    const m = { x: 1000, y: 1000, w };
    const r = mouthRadius(m);
    assert(atMouth(m, 1000, 1000), `entry: standing on it enters (w=${w})`);
    assert(atMouth(m, 1000 + r - 1, 1000), `entry: anywhere in the hole enters (w=${w})`);
    assert(!atMouth(m, 1000 + r + 2, 1000), `entry: outside the hole does not (w=${w})`);
  }
}

console.log(`\ncave-entry: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
