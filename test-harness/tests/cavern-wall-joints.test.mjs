// THE WALL'S VERTICAL JOINTS ARE AREA-SAMPLED ([[Cavern Scroll Distortion]], Mac 2026-07-24).
//
// Mac, with a screenshot: "look at the wall on the left and how it's lined up with the
// character" -- the cavern wall read as full-height vertical slats sweeping past as he moved,
// the effect he called shaving. Measured on his own capture: strong vertical edges on a
// 12-device-pixel lattice (exactly ONE lo column) present in up to 76% of rows.
//
// The cause was ALIASING, not shading. A column stands for 1/ZVL = 2.07 world units; the
// joint band is 0.7 wide. Point-sampling a feature narrower than the sample spacing meant
// 66% of joints fell between columns and vanished, while the survivors were painted a full
// column wide at the full 0.25 step -- a scatter of hard full-height bars.
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { jointDarken, ZVL } from '../../src/dungeon/cavernTerrain.js';

const t = harness('cavern-wall-joints');

const BRICK_W = 7;
const COL_W = 1 / ZVL;

// walk a camera across the wall and sample the columns it produces
function sweep(fn) {
  const out = [];
  for (let cam = 0; cam < 60; cam += 0.37)
    for (let c = 0; c < 40; c++) out.push(fn(cam + c * COL_W));
  return out;
}

t.ok(
  'the joint band really is narrower than a column: the aliasing precondition',
  () => 0.7 < COL_W && COL_W > 2,
);

t.ok('EVERY joint renders: none falls between column samples any more', () => {
  let missing = 0,
    total = 0;
  for (let cam = 0; cam < 60; cam += 0.37)
    for (let b = 0; b < 8; b++) {
      const jointX = b * BRICK_W + 0.35; // the middle of that brick's joint
      const wx = cam + Math.round((jointX - cam) / COL_W) * COL_W; // nearest column
      total++;
      if (jointDarken(wx, 0) <= 0.001) missing++;
    }
  return total > 500 && missing === 0;
});

t.ok('no column is darkened by more than the joint truly covers', () => {
  const vals = sweep((wx) => jointDarken(wx, 0));
  const max = Math.max(...vals);
  // full strength is 0.25; true coverage caps at 0.7/COL_W of it
  return max > 0.05 && max <= 0.25 * (0.7 / COL_W) + 1e-9;
});

t.ok('the hard all-or-nothing bar is gone: darkening is graded, not binary', () => {
  const vals = sweep((wx) => jointDarken(wx, 0)).filter((v) => v > 0.001);
  const distinct = new Set(vals.map((v) => v.toFixed(4)));
  return distinct.size > 3; // a binary joint would have exactly one non-zero value
});

t.ok('joints stagger by course, so the brickwork still bonds', () => {
  const a = sweep((wx) => jointDarken(wx, 0));
  const b = sweep((wx) => jointDarken(wx, 1));
  return a.join() !== b.join();
});

t.ok('the darkening is periodic in the brick width, and never negative', () => {
  const vals = sweep((wx) => jointDarken(wx, 0));
  if (vals.some((v) => v < 0)) return false;
  const x = 3.1;
  return Math.abs(jointDarken(x, 0) - jointDarken(x + BRICK_W, 0)) < 1e-9;
});

// the assertion below was first written `async`, and the harness REFUSED it: a thunk that
// returns a Promise is an object, which is truthy, so it would have passed unconditionally.
// Gate Law -- an assertion that cannot fail proves nothing.
t.ok('the march consumes the shared function rather than re-deriving the joint', () => {
  const src = stripCode(readFileSync('src/dungeon/cavernTerrain.js', 'utf8'));
  return src.includes('f -= jointDarken(wx, course);') && !src.includes('if (jx < 0.7)');
});

// ── THE FORMATION ATLAS MUST BE LOADED ([[Codebase Audit]] 2026-07-24) ───────────────────
// loadFoeAtlas is the only thing that populates SPRITES, and it was parked as dead on the
// reasoning that foes had gone procedural. True -- but the ROCK FORMATIONS still read
// SPRITES.img.cavern, so every cavern rendered with ZERO rocks (148-325 props per cave)
// silently, because ensureResolved() returns null and jobs() returns []. Nothing failed.
t.ok('the cavern scene loads the sprite atlas its formations depend on', () => {
  const scene = stripCode(readFileSync('src/dungeon/cavernScene.js', 'utf8'));
  return scene.includes('loadFoeAtlas(') && scene.includes("from './cavernBodies.js'");
});

t.ok('the formation renderer still sources its atlas from SPRITES, so the link is real', () => {
  const fr = stripCode(readFileSync('src/dungeon/cavernFormationRender.js', 'utf8'));
  return fr.includes('SPRITES.img') && fr.includes('SPRITES.manifest');
});

t.done();
