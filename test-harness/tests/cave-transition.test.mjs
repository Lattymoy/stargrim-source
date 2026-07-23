// THE CAVE TRANSITION (Cavern Integration Arc, Phase B).
//
// A transition is hard to test and easy to leave untested -- it owns the frame for under a
// second and then is gone. But its CONTRACT is plain arithmetic: it starts, it advances on
// the clock it is given, it finishes exactly once, and the Runtime must stop driving it when
// it does. That much runs headlessly with no canvas at all.
//
// It matters more than usual here because entry had no transition for a week and nobody
// noticed: it requested `effect: 'descent'`, whose branch needs a `landContext` the surface
// has never had, so the branch fell through and the swap was an instant cut. Nothing failed.
// A test that asserts the Runtime knows this effect is the guard against that repeating.
import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
import { startCave, tickCave, caveDone, caveProgress, CAVE_TIMING } from '../../src/space/caveTransition.js';

let pass = 0,
  fail = 0;
function assert(ok, what, got) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL:', what, got !== undefined ? '-- ' + got : '');
  }
}

// ── the beat runs once, on the clock it is handed ──
{
  startCave({ viewW: 400, viewH: 300, mouth: { x: 100, y: 150, r: 20 } });
  assert(!caveDone(), 'cave: it is not finished the instant it starts');
  assert(caveProgress() === 0, 'cave: and it starts at zero');

  tickCave(CAVE_TIMING.CLOSE * 1000 * 0.5);
  assert(!caveDone(), 'cave: half way through the close, still running');
  const half = caveProgress();
  assert(half > 0 && half < 1, 'cave: progress advances', half.toFixed(3));

  tickCave(CAVE_TIMING.TOTAL * 1000);
  assert(caveDone(), 'cave: it finishes');
  assert(caveProgress() === 1, 'cave: at exactly one, not past it', String(caveProgress()));
}

// ── it advances only when ticked: a frozen runtime must not advance it ──
{
  startCave({ viewW: 400, viewH: 300 });
  const a = caveProgress();
  const b = caveProgress();
  assert(a === b, 'cave: reading progress does not advance it');
  tickCave(0);
  assert(caveProgress() === a, 'cave: a zero-length tick moves nothing');
}

// ── the two beats are both real, and the close comes first ──
{
  assert(CAVE_TIMING.CLOSE > 0 && CAVE_TIMING.OPEN > 0, 'cave: both halves have duration');
  assert(
    Math.abs(CAVE_TIMING.TOTAL - (CAVE_TIMING.CLOSE + CAVE_TIMING.OPEN)) < 1e-9,
    'cave: the total is the two halves',
  );
  startCave({ viewW: 400, viewH: 300 });
  tickCave(CAVE_TIMING.CLOSE * 1000 - 1);
  assert(!caveDone(), 'cave: not done at the end of the close -- the open still has to run');
}

// ── THE RUNTIME KNOWS THE EFFECT. This is the one that would have caught the week the
//    transition did not exist: entry asked for an effect whose branch it never matched.
{
  const rt = stripCode(readFileSync(new URL('../../src/game/Runtime.js', import.meta.url), 'utf8'));
  assert(/opts\.effect === 'cave'/.test(rt), "runtime: it handles effect 'cave'");
  assert(/startCave\(/.test(rt) && /renderCave\(/.test(rt) && /caveDone\(/.test(rt),
    'runtime: it starts, renders and ends the beat');

  const sc = stripCode(readFileSync(new URL('../../src/space/surfaceScene.js', import.meta.url), 'utf8'));
  const asked = sc.match(/effect: '(\w+)'/g) || [];
  assert(asked.includes("effect: 'cave'"), 'surface: entry asks for the cave effect', asked.join(' '));
  // and every effect the surface asks for must be one the Runtime actually branches on
  for (const a of asked) {
    const name = a.match(/'(\w+)'/)[1];
    assert(
      new RegExp(`opts\\.effect === '${name}'`).test(rt),
      `runtime: knows the '${name}' effect the surface requests`,
    );
  }
  // the surface must supply what that branch needs, or it falls through to a cut
  assert(/caveContext\(/.test(sc), 'surface: it provides the caveContext the branch reads');
}

console.log(`\ncave-transition: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
