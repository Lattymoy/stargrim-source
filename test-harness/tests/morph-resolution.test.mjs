// THE COMPOSITE FRAME BUFFER ([[Morph Resolution Coherence Arc]] S1, 2026-07-24).
//
// The surface used to draw terrain into a low-res buffer, upscale it to the canvas,
// and then paint sprites on top at FULL canvas resolution. That is what made the
// morph a higher-resolution object composited onto a lower-resolution world -- the
// "high-res sprite pasted on pixel art" look, measured at 236 one-pixel runs on the
// machine at RS 2 while the terrain around it sat on a clean 2px grid.
//
// Now every world-anchored draw lands in ONE buffer at world resolution and the
// whole composite is presented with ONE nearest upscale, so a sprite pixel IS a
// world pixel by construction rather than by per-sprite snapping.
//
// These are LAWS about the composite's shape, not spellings. The pixel evidence
// lives in the golden (surface-parity) and in
// test-harness/capture/morph-world-res-capture.mjs.
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';

const t = harness('morph-resolution');

const world = stripCode(readFileSync('src/space/surfaceWorld.js', 'utf8'));
const scene = stripCode(readFileSync('src/space/surfaceScene.js', 'utf8'));

// 1. THE WORLD DRAWS INTO THE COMPOSITE, NOT THE CANVAS. One seam, 583 readers
//    downstream: if this points at the passed-in ctx again, every sprite leaves
//    the world grid at once and nothing else has to change for it to happen.
t.ok('V.gctx is the composite context, never the passed-in canvas', () => {
  if (/V\.gctx\s*=\s*ctx\b/.test(world)) return false;
  return /V\.gctx\s*=\s*frameCtx\b/.test(world);
});

// 2. RS IS APPLIED EXACTLY ONCE. It used to divide the terrain buffer inside
//    sizeBuffers, which is precisely how the terrain became a low-res LAYER
//    rather than the world's resolution.
t.ok('sizeBuffers does not divide by RS -- the world size arrives already scaled', () => {
  const m = world.match(/function sizeBuffers\([\s\S]*?\n}/);
  if (!m) return false;
  return !/\/\s*RS\b/.test(m[0]);
});

t.ok('renderSurface derives the world buffer from the canvas by RS, with ceil', () =>
  /Math\.ceil\(w \/ RS\)/.test(world) && /Math\.ceil\(h \/ RS\)/.test(world),
);

// 3. TERRAIN AND COMPOSITE SHARE ONE RESOLUTION. If these ever differ the terrain
//    is being resampled into the frame, which is the defect wearing a new costume.
t.ok('terBuf and frameBuf are both exactly the world size', () =>
  /terBuf\.width = V\.BW;/.test(world) &&
  /terBuf\.height = V\.BH;/.test(world) &&
  /frameBuf\.width = V\.BW;/.test(world) &&
  /frameBuf\.height = V\.BH;/.test(world),
);

// 4. ONE PRESENT, NEAREST. Two presents, or a smoothed one, and the grid is gone.
t.ok('the composite presents once, nearest, at exactly world size x RS', () =>
  /imageSmoothingEnabled = false;\s*\n\s*ctx\.drawImage\(frameBuf, 0, 0, V\.BW \* RS, V\.BH \* RS\)/.test(
    world,
  ),
);

t.ok('no interpolated present survives in the surface renderer', () =>
  !/imageSmoothingQuality/.test(world),
);

// 5. THE HUD STAYS OUT (Mac's ruling). The scene draws the world first, then the
//    HUD and modals onto the CANVAS -- so text keeps canvas resolution and, just
//    as importantly, every scene hit rect stays in canvas space and input needs
//    no conversion. If the HUD moved inside the buffer both of those break.
t.ok('the scene renders the world, then the HUD, on the canvas', () => {
  const r = scene.indexOf('renderSurface(ctx');
  const hud = scene.indexOf('this._renderHud(ctx');
  return r > -1 && hud > r;
});

t.ok('the HUD is never handed the composite context', () => !/_renderHud\(frameCtx/.test(scene));

// 6. THE RS-CHANGE PATH. V.BW/V.BH are world dims now, so resizing them to
//    themselves would rebuild at the OLD resolution -- silently, and only
//    visible as a wrongly-scaled world after a settings change.
t.ok('a resolution change drops the buffer rather than resizing it to itself', () => {
  const m = world.match(/if \(nextRS !== RS\) \{[\s\S]*?\n  \}/);
  if (!m) return false;
  return /terBuf = null;/.test(m[0]) && !/sizeBuffers\(V\.BW, V\.BH\)/.test(m[0]);
});

t.done();
