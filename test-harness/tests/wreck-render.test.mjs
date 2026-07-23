// Wreck RENDER contract. Run: node test-harness/tests/wreck-render.test.mjs
//
// This gate exists because of a coverage hole the 2026-07-19 audit measured:
//
//   placement  (wreckSites.js)   22 assertions
//   geometry   (wreck.js)        76 assertions
//   RENDER     (surfaceWorld)     0
//
// All three faults Mac reported -- wrecks drawn 1.74x the player, not scaling with the
// camera, and fire frozen -- lived in the one part of the feature nothing asserted. The
// geometry was provably correct the whole time; it was being drawn wrong.
//
// The render path is browser-coupled (canvas, projection, the frame clock), so this
// checks the CONTRACT at source level rather than pixels: the three relationships whose
// violation produced those bugs. That is narrow on purpose. A source-scanning gate is
// only worth having if it is written to catch the specific thing it claims to, which the
// same audit found the Phaser gate was not -- so every assertion here is proven against
// the exact prior defect it is meant to stop.
import { readFileSync } from 'fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// slice 1 split this gate's subject across the seam: sprite internals live in
// wreckRender.js, while the CALL SITE (the clock handed in) and the tod
// constant stayed in surfaceWorld. Both are read; each assert names its side.
const SRC = join(root, 'src', 'space', 'wreckRender.js');
const src = readFileSync(SRC, 'utf8');
const code = stripCode(src);
const worldCode = stripCode(readFileSync(join(root, 'src', 'space', 'surfaceWorld.js'), 'utf8'));

const t = harness('wreck-render');
const ok = t.ok;

ok('both sources were read and comments stripped', () => code.length > 5000 && worldCode.length > 20000);

// ── 1. the clock ───────────────────────────────────────────────────────────
// renderWreckSites(tod) passed the time-of-day CONSTANT (const tod = 0.32), so the
// repaint bucket never advanced and a burning wreck held one frame forever. nowT is in
// MILLISECONDS -- the scene passes `time: this._t * 1000` -- so it must be divided.
ok('the wreck renderer is given a running clock, not the time-of-day constant', () => {
  const call = worldCode.match(/renderWreckSites\(([^)]*)\)/);
  return !!call && !/\btod\b/.test(call[1]);
});

ok('that clock is converted to seconds', () => {
  const call = worldCode.match(/renderWreckSites\(([^)]*)\)/);
  return !!call && /nowT\s*\/\s*1000/.test(call[1]);
});

ok('tod is still a constant, so passing it would still be the bug', () =>
  /const\s+tod\s*=/.test(worldCode),
);

// ── 2. the sprite scale ────────────────────────────────────────────────────
// The wreck rendered at `scale: N / 46` = 2.0 while the player's machine renders at
// ROVER_SCALE = 1.15, so a found buggy read 1.74x the size of the identical one being
// driven. It must read the player's own constant, not a literal.
ok("the wreck sprite renders at the player's scale constant", () => {
  const block = code.slice(code.indexOf('function renderWreckSites'));
  const call = block.match(/renderRoverSprite\(rec\.buf[\s\S]{0,400}?\}\)/);
  return !!call && /scale:\s*ROVER_SCALE/.test(call[0]);
});

ok('no bare numeric scale is used for the wreck sprite', () => {
  const block = code.slice(code.indexOf('function renderWreckSites'));
  const call = block.match(/renderRoverSprite\(rec\.buf[\s\S]{0,400}?\}\)/);
  return !!call && !/scale:\s*[\d.]/.test(call[0]) && !/scale:\s*N\s*\//.test(call[0]);
});

// ── 3. the blit tracks the camera ──────────────────────────────────────────
// The destination was a fixed N x N, so a wreck held one screen size wherever the camera
// was -- it did not grow as you descended toward it. The player's blit scales by ZV
// (`w2 = blitBuf.width * ZV`), which eases per form, so the wreck must too.
ok('the wreck blit scales with the camera', () => {
  const block = code.slice(code.indexOf('function renderWreckSites'));
  // [[SurfaceView Arc]] V1 renamed the slice's view reads onto the shared
  // object; the law is unchanged, the spelling follows the code.
  return /const\s+dw\s*=\s*N\s*\*\s*V\.ZV/.test(block) && /const\s+dh\s*=\s*N\s*\*\s*V\.ZV/.test(block);
});

ok('the blit passes those scaled dimensions, not the raw buffer size', () => {
  const block = code.slice(code.indexOf('function renderWreckSites'));
  // Match to the CLOSING paren of the call, not the first inner one. The arguments
  // contain their own parens (Math.round(...)), so a lazy [\s\S]{0,300}?\) stopped
  // after the first argument and the assertion failed on correct code.
  // The SPRITE's blit specifically. A second depthClipDraw now precedes it -- the ground
  // shadow, which legitimately passes its own scaled dimensions -- so finding the first
  // call in the block matched the wrong one and failed on correct code.
  const at = block.indexOf('depthClipDraw(\n      rec.buf,');
  if (at < 0) return false;
  let d = 0;
  let end = at;
  for (let i = block.indexOf('(', at); i < block.length; i++) {
    if (block[i] === '(') d++;
    else if (block[i] === ')') {
      d--;
      if (d === 0) {
        end = i + 1;
        break;
      }
    }
  }
  const draw = block.slice(at, end);
  return /\bdw\b/.test(draw) && /\bdh\b/.test(draw) && !/,\s*N,\s*N,/.test(draw);
});

// The anchor is a named fraction so the buffer's ground row and the blit's vertical
// offset read ONE number. They drifted apart while both were spelled 0.72 by hand.
ok('the ground anchor is a single named constant', () => {
  if (!/const\s+WRECK_ANCHOR\s*=/.test(code)) return false;
  const block = code.slice(code.indexOf('function renderWreckSites'));
  return /anchorY:\s*N\s*\*\s*WRECK_ANCHOR/.test(block) && /WRECK_ANCHOR\s*\*\s*dh/.test(block);
});

// FLIGHT keeps the wreck a full sprite (Mac, 2026-07-22: "morph wreckage disappears when in
// flight"). The LOD-by-distance cutoff (past WRECK_FULL_DIST a wreck degrades to its plume,
// and a COLD one to nothing) is a ground-approach read; in flight you survey from altitude, so
// a wreck below you sits past 620 units and vanishes. The full-sprite distance is therefore
// form-aware: WRECK_FLIGHT_DIST in flight, WRECK_FULL_DIST on the ground.
ok('the full-sprite distance is form-aware, not a bare WRECK_FULL_DIST', () => {
  const block = code.slice(code.indexOf('function renderWreckSites'));
  // the cutoff the distance test compares against is chosen by isFlying()
  return (
    /const\s+fullDist\s*=\s*isFlying\(\)\s*\?\s*WRECK_FLIGHT_DIST\s*:\s*WRECK_FULL_DIST/.test(
      block,
    ) && /if\s*\(\s*dist\s*>\s*fullDist\s*\)/.test(block)
  );
});
ok('the flight cutoff is a named constant well past the ground one', () => {
  const g = code.match(/const\s+WRECK_FULL_DIST\s*=\s*(\d+)/);
  const f = code.match(/const\s+WRECK_FLIGHT_DIST\s*=\s*(\d+)/);
  return !!g && !!f && Number(f[1]) > Number(g[1]) * 4;
});
ok('the old bare cutoff is gone from the distance test', () => {
  const block = code.slice(code.indexOf('function renderWreckSites'));
  // the raw `dist > WRECK_FULL_DIST` form must not survive -- that was the bug
  return !/dist\s*>\s*WRECK_FULL_DIST/.test(block);
});

t.done();
