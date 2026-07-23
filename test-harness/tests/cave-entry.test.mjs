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
import { harness, stripCode } from '../lib/harness.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mouthForCell,
  atMouth,
  nearMouth,
  inMouthHole,
  mouthRadius,
  mouthDistScale,
  MOUTH_CELL,
  REACH_PAD,
} from '../../src/space/caveMouths.js';
import { layoutFromSeed } from '../../src/dungeon/cavernLayout.js';
import { biomeForRolls } from '../../src/dungeon/cavernBiomes.js';
import { bakeComposite } from '../../src/dungeon/composite.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const t = harness('cave-entry');
const assert = (c, m, got) => t.assert(c, got !== undefined ? m + ' -- ' + got : m);

// ── the world asks the right question ──
{
  const w = read('src/space/surfaceWorld.js');
  assert(/export function enteredMouth\(\)/.test(w), 'entry: the world exposes enteredMouth');
  const fn = w.slice(w.indexOf('export function enteredMouth()'));
  const body = fn.slice(0, fn.indexOf('\n}'));
  // the slice must EXIST before anything negative is asserted about it: "the world does not
  // transition itself" is satisfied by an empty string, so a rename of enteredMouth would
  // turn that check into an assertion about nothing. Three of those shipped green this arc.
  assert(
    body.length > 100,
    'entry: the enteredMouth body is where the test thinks it is',
    String(body.length),
  );
  // CONTRACT CHANGED 2026-07-21 (Mac: "the interaction button should be used for
  // entering"). This used to require isOnFoot() -- "you walk into a cave, you do not drive
  // into one" -- but entry is now a BUTTON in any form: a machine at the rim descends the
  // same as on foot, because inCaveHole blocks it from driving in. So the OLD assertion is
  // inverted: enteredMouth must NOT gate on form.
  assert(
    !/isOnFoot\(\)/.test(body),
    'entry: works in any form -- the button descends, it is not a mode',
  );
  assert(/nearMouth\(/.test(body), 'entry: it asks about the RIM, not the hole');
  assert(/mouthSpotOk\(/.test(body), 'entry: a mouth the ground rejected cannot be entered');
  assert(
    !/requestTransition|setScene/.test(body),
    "entry: the WORLD does not change scene -- that decision is the scene's",
  );
}

// ── the scene decides, and builds the cavern from the mouth ──
{
  const sc = read('src/space/surfaceScene.js');
  assert(/enteredMouth/.test(sc), 'entry: the scene polls the world');
  // PHASE C changed this: the cavern is the one BETWEEN a mouth and its partner, so both
  // ends open the same place. The seed comes from the pairing, and the pairing is asked of
  // the WORLD -- it needs the planet's placement seed and the siting test, and a partner that
  // failed its siting was never drawn.
  assert(/cavernForMouth\(mouth\)/.test(sc), 'entry: the cavern comes from the PAIRING');
  assert(/layoutFromSeed\(cav\.seed\)/.test(sc), "entry: built from the pair's seed");
  assert(/cavernExit/.test(sc), 'entry: and the far mouth is remembered for the exit');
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
  assert(
    built === seeds.length,
    'entry: every mouth opens a cavern that bakes and is coloured',
    `${built}/${seeds.length}`,
  );
}

// ── A SINKHOLE IS A HOLE (Mac 2026-07-21) ──
// You cannot walk over one, and the interact button is what takes you down. Three separate
// facts, so three separate checks: the hole blocks, the rim is reachable, and the drawing
// shrinks with distance while staying true at the spot you are standing on.
{
  const m = { x: 0, y: 0, w: 100 };
  const r = mouthRadius(m);
  assert(inMouthHole(m, 0, 0), 'hole: the centre cannot be stood on');
  assert(inMouthHole(m, r - 2, 0), 'hole: just inside the rim cannot be stood on');
  assert(!inMouthHole(m, r + 2, 0), 'hole: the rim itself can');
  assert(nearMouth(m, r + REACH_PAD - 2, 0), 'reach: standing at the rim can interact');
  assert(!nearMouth(m, r + REACH_PAD + 4, 0), 'reach: and a step further out cannot');
  assert(
    nearMouth(m, r + 1, 0) && !inMouthHole(m, r + 1, 0),
    'reach: there is somewhere to STAND that can interact -- the two are not the same ring',
  );

  const world = readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8');
  assert(/inCaveHole\(/.test(world), 'hole: the surface blocks movement into one');
  // The surface hands its blocking test to the SHARED movement function, so the property
  // lives in two places now and both are checked: the surface must include the hole in what
  // it forbids, and driveFoot must apply that test per axis. (The old assertion read the
  // surface's own per-axis lines, which moved into driveFoot when the motion was shared.)
  const wStart = world.indexOf('a sinkhole is a HOLE');
  const walkLine = wStart < 0 ? '' : world.slice(wStart, wStart + 400);
  assert(wStart >= 0, 'hole: the on-foot movement site is where the test thinks it is');
  assert(
    /inCaveHole\(x, y\)/.test(walkLine) && /inDeepWater\(x, y\)/.test(walkLine),
    'hole: the surface forbids standing in one, alongside deep water',
  );
  const drive = readFileSync(new URL('../../src/morph/drive.js', import.meta.url), 'utf8');
  const dStart = drive.indexOf('export function driveFoot');
  const dBody = dStart < 0 ? '' : drive.slice(dStart, drive.indexOf('\n}', dStart));
  assert(
    dBody.length > 200,
    'hole: driveFoot is where the test thinks it is',
    String(dBody.length),
  );
  assert(
    /free\(nx, st\.y\)/.test(dBody) && /free\(st\.x, ny\)/.test(dBody),
    'hole: and the shared motion applies it PER AXIS, so you slide along a rim',
  );

  // the drawing shrinks with range, and is exact where you stand
  assert(Math.abs(mouthDistScale(m, 0, 0) - 1) < 1e-9, 'distance: full size at the camera');
  assert(mouthDistScale(m, 900, 0) < 0.8, 'distance: smaller a screen away');
  assert(
    mouthDistScale(m, 4000, 0) < mouthDistScale(m, 900, 0),
    'distance: and smaller again further off',
  );
  assert(/mouthDistScale\(/.test(world), 'distance: the renderer applies it');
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

// ── Mac's four fixes, 2026-07-21: marker parity, morph block, button entry, form-agnostic
// extraction. All in browser-only code, so checked at source. Comments stripped so the
// gate does not match its own prose.
{
  const strip = stripCode;
  const w = strip(read('src/space/surfaceWorld.js'));
  const sc = strip(read('src/space/surfaceScene.js'));
  const bodyOf = (text, decl) => {
    const i = text.indexOf(decl);
    if (i < 0) return '';
    const j = text.indexOf('{', i);
    let d = 0;
    for (let k = j; k < text.length; k++) {
      if (text[k] === '{') d++;
      else if (text[k] === '}' && --d === 0) return text.slice(j, k + 1);
    }
    return '';
  };

  // #1 the marker filters on the same verdict the hole does, or the beacon lies
  const green = w.indexOf("'120,240,150'");
  assert(green > 0, '#1: the green mouth marker block is present');
  // window spans both sides of the colour constant: the mouth loop's filter may sit before
  // or after the rgb depending on how the block is ordered
  assert(
    /if \(!mouthSpotOk\([A-Za-z]+\)\) continue;/.test(w.slice(green - 600, green + 900)),
    '#1: the marker filters on mouthSpotOk, so it is 1:1 with the drawn hole',
  );
  assert(
    /if \(!mouthSpotOk\(/.test(bodyOf(w, 'function renderCaveMouths()')),
    '#1: the hole render still filters on the same verdict',
  );

  // #2 a grounded morph blocks the hole beside deep water, under the same shipLock
  // ([[SurfaceView Arc]] V4: the collision lines live in surfaceDrive now -- and
  //  this file's later sections already bind `drive` to morph/drive.js, so the
  //  surface drive reads under its own name)
  const surfDrive = read('src/space/surfaceDrive.js');
  assert(
    // [[SurfaceView Arc]] V4 moved updateMorph to surfaceDrive.js; the law spans the
    // seam. And the wall carries the gap-hop fix's AIR gate: it blocks GROUNDED
    // machines only -- flight passes over both the hole and deep water
    // (gap-hop's law owns the deep-water half; this one owns the hole half).
    /const blockX =\s*!shipLock && !buggy\.air &&[^;]*inCaveHole\(/.test(surfDrive) &&
      /const blockY =\s*!shipLock && !buggy\.air &&[^;]*inCaveHole\(/.test(surfDrive),
    '#2: the morph collision blocks inCaveHole for GROUNDED machines, lifted by shipLock like deep water',
  );

  // #3 the button enters, before the suit toggle, with a matching label
  const btn = bodyOf(sc, '\n  _onActionButton()');
  const mouthAt = btn.indexOf('_mouthInReach');
  const enterAt = btn.indexOf('_enterCaveMouth()');
  const toggleAt = btn.indexOf('enterMorph()');
  assert(mouthAt >= 0 && enterAt > mouthAt, '#3: the button descends at a mouth');
  assert(toggleAt > enterAt, '#3: and it does so BEFORE the suit toggle (overrides dismount)');
  const label = sc.indexOf('ENTER CAVERN');
  assert(
    label >= 0 &&
      label < sc.indexOf('FUNCTIONAL MORPH') &&
      label < sc.indexOf('ACTIVATE EXTRACTION'),
    '#3: ENTER CAVERN is the first label, matching the handler precedence',
  );

  // #4 extraction arms from any GROUND form (rover or walker), no isOnFoot gate on the
  // branch or the label -- but it is now withheld in FLIGHT (Mac 2026-07-22): you cannot arm
  // a seam you are flying over. So the branch guards on inDepositZone() && !isFlying(), never
  // on isOnFoot().
  assert(
    /if \(inDepositZone\(\) && !isFlying\(\)\) \{[\s\S]*?placeExtractor\(\);/.test(btn) &&
      !/isOnFoot\(\) && inDepositZone\(\)/.test(btn),
    '#4: the extraction branch is guarded by inDepositZone and the flight check, not isOnFoot',
  );
  assert(
    !/isOnFoot\(\) && inDepositZone\(\)[\s\S]*?'ACTIVATE EXTRACTION'/.test(
      read('src/space/surfaceScene.js'),
    ),
    '#4: and the ACTIVATE EXTRACTION label is not gated on isOnFoot either',
  );
}

if (t.tally().fail) t.done();
t.done();
