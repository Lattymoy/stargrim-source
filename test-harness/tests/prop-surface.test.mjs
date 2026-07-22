// PROPS ARE PART OF THE SURFACE contract. Run: node test-harness/tests/prop-surface.test.mjs
//
// Mac, 2026-07-22: the world props "have a circle shadow under them ... these props should
// follow the ground geometry properly. If placed on a hill, it should be angled with the
// hill ... they need to be a part of the surface and not stand out ... follow the same
// rendering." Root cause: props drew a flat billboard straight to the display with a plain
// drawImage plus an ad-hoc ellipse shadow -- no terrain occlusion, no slope, pasted ON the
// world. The fix routes a prop through the SAME depth-clip the morph uses (a crest hides
// it), drops the shadow entirely, and shears it to the ground slope (trees excepted, they
// grow vertical). This gate holds those facts against the source, since the render itself
// is a canvas pipeline a unit test cannot pixel-check headlessly, and adds the lean math so
// its sign and magnitude cannot drift.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const world = readFileSync(join(root, 'src/space/surfaceWorld.js'), 'utf8');

let pass = 0;
let fail = 0;
function ok(name, cond, detail = '') {
  if (cond) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}${detail ? ' -- ' + detail : ''}`);
  }
}

// Isolate the prop DRAW block: there are two "SURFACE PROPS" markers (the state section and
// the draw); take the draw one (the second), from it to the event ring that follows.
const firstMark = world.indexOf('SURFACE PROPS');
const propStart = world.indexOf('SURFACE PROPS', firstMark + 1);
const propEnd = world.indexOf('THE EVENT RING', propStart);
ok('the prop draw block is found', propStart > 0 && propEnd > propStart);
const block = world.slice(propStart, propEnd);

// ── 1. NO CONTACT SHADOW ───────────────────────────────────────────────────────
// The old ellipse pool is gone: no ellipse fill, no near-black shadow colour, no shadow
// alpha in the prop block. (The word "shadow" may survive in a comment explaining the
// removal, so gate on the CODE -- the ellipse call and the fill colour -- not the word.)
ok(
  'no ellipse shadow is drawn under a prop',
  !/gctx\.ellipse\(/.test(block),
  'ellipse still drawn',
);
ok(
  'no near-black shadow fill in the prop block',
  !/#05070e/.test(block),
  'shadow fill still present',
);

// ── 2. DRAWN THROUGH THE TERRAIN DEPTH-CLIP, like the morph ──────────────────────
ok('a prop is drawn via depthClipDraw', /depthClipDraw\(/.test(block), 'not depth-clipped');
ok(
  'the flat straight-to-display prop blit is gone',
  !/gctx\.drawImage\(\s*lit\b/.test(block) && !/gctx\.drawImage\(lit,/.test(block),
  'still blits the atlas straight to gctx',
);
// it passes the prop world Y + ground height, the same occlusion inputs the morph uses
ok('depth-clip gets the prop world Y', /const relY = pr\.y - cam\.y/.test(block));
ok(
  'depth-clip gets the prop ground height',
  /const baseH = roverGroundH\(pr\.x, pr\.y\)/.test(block),
);

// ── 3. SLOPE LEAN, with trees excepted ──────────────────────────────────────────
ok(
  'the prop reads the ground slope as a lean',
  /propSlopeLean\(pr\.x, pr\.y, isTree\)/.test(block),
);
ok('a lean shears the sprite (transform)', /sctx\.transform\(1, 0, -lean, 1, 0, 0\)/.test(block));
// trees are verdant landmarks, matched case-insensitively (the atlas keys upper-case)
ok(
  'trees are detected case-insensitively',
  /toUpperCase\(\) === 'VERDANT'/.test(block) && /pr\.kind === 'landmark'/.test(block),
  'tree check missing or case-fragile',
);

// ── 4. THE LEAN MATH: sign and magnitude cannot drift ────────────────────────────
// Reproduce propSlopeLean's formula and check it against a mocked slope. The lean is the
// cross-slope tangent (rise/run) times a settling bias, capped; NOT scaled by the
// elevation-relief factor (that would double-count).
const leanFn = (dzx, s, isTree) => {
  if (isTree) return 0;
  let lean = (dzx / (2 * s)) * 0.7;
  const cap = 0.5;
  if (lean > cap) lean = cap;
  else if (lean < -cap) lean = -cap;
  return lean;
};
// flat ground -> no lean
ok('flat ground leans 0', leanFn(0, 6, false) === 0);
// a tree never leans, however steep
ok('a tree never leans', leanFn(6, 6, true) === 0);
// ground rising to +x gives a positive lean whose top shears the OTHER way (downhill);
// the shear uses -lean, so a +lean tips the top toward -x. Check the value is the tangent*bias.
{
  const dzx = 3.6; // rise of 3.6 over run of 12 (s=6) -> grade 0.3
  const expect = 0.3 * 0.7;
  ok(
    'a 0.3 grade leans to its tangent*bias',
    Math.abs(leanFn(dzx, 6, false) - expect) < 1e-9,
    `${leanFn(dzx, 6, false)}`,
  );
}
// a cliff is capped, not toppled flat
ok('a cliff lean is capped at 0.5', leanFn(60, 6, false) === 0.5, `${leanFn(60, 6, false)}`);
ok('a reverse cliff is capped at -0.5', leanFn(-60, 6, false) === -0.5);
// the source uses exactly this formula (bias 0.7, cap 0.5), not the old relief-scaled one
const src = world.slice(
  world.indexOf('function propSlopeLean'),
  world.indexOf('function propSlopeLean') + 1000,
);
ok(
  'the source lean is the tangent*0.7',
  /\(dzx \/ \(2 \* s\)\) \* 0\.7/.test(src),
  'lean formula changed',
);
ok(
  'the source does NOT relief-scale the lean',
  !/\* T_HS \* ZV/.test(src),
  'lean is relief-scaled (double-counts)',
);
ok('the source caps the lean at 0.5', /const cap = 0\.5/.test(src));

console.log(`prop-surface: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
