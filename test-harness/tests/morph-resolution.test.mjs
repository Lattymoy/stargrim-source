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

// ── S1a: THE TWO SCALES ───────────────────────────────────────────────────
// The bug this exists to prevent: S1 moved the projection OFFSETS (BW/2, HORIZON)
// into buffer space and left the SCALE (ZV) in canvas space. At RS 2 the world then
// drew at twice its correct scale -- the machine sat 30.8% down the frame instead of
// 46.3% -- and every gate stayed green, because a wrongly-SCALED world is still
// perfectly on-grid and a golden hash says a frame moved, never that it moved wrongly.
// Three scenarios were re-baselined onto the wrong frame before measurement caught it.
//
// The cure was naming the missing concept. These laws keep the two names apart.
const view = stripCode(readFileSync('src/space/surfaceView.js', 'utf8'));
const kernel = stripCode(readFileSync('src/space/terrainKernel.js', 'utf8'));
const drive = stripCode(readFileSync('src/space/surfaceDrive.js', 'utf8'));

t.ok('the view declares BOTH the authored lens and the render scale', () =>
  /\bZV:/.test(view) && /\bZVR:/.test(view) && /\bRS:/.test(view),
);

// THE LOAD-BEARING LAW. V.ZV is sim state; every DRAW must read V.ZVR. If a render
// site reads V.ZV again it is scaling buffer-space geometry by a canvas-space number,
// which is the original defect exactly.
t.ok('every V.ZV read is the ease, a ZVR derivation, or a deliberate canvas-lens pass', () => {
  const files = [
    'src/space/surfaceWorld.js',
    'src/space/surfaceCombat.js',
    'src/space/wreckRender.js',
    'src/space/extractorRig.js',
    'src/space/surfaceDrive.js',
    'src/space/surfaceAtmo.js',
  ];
  // The three legitimate contexts. Anything else is a DRAW scaling buffer-space
  // geometry by a canvas-space number -- the S1a defect, exactly.
  const ALLOWED = [
    /V\.ZV \+= \(zTgtV - V\.ZV\)/, // the sim eases the authored lens
    /V\.ZVR = V\.ZV \/ /, // the render scale is derived from it
    /ZVC: V\.ZV,/, // the canvas lens handed to the kernel for canvas-authored margins
  ];
  const strays = [];
  for (const f of files)
    for (const line of stripCode(readFileSync(f, 'utf8')).split('\n'))
      if (/V\.ZV\b(?!R)/.test(line) && !ALLOWED.some((re) => re.test(line))) strays.push(line.trim());
  return strays.length === 0;
});

t.ok('the sim eases the authored lens and derives the render scale beside it', () =>
  /V\.ZV \+= \(zTgtV - V\.ZV\)/.test(drive) && /V\.ZVR = V\.ZV \/ \(V\.RS \|\| 1\)/.test(drive),
);

t.ok('the frame head derives the render scale too, so a pre-tick frame is not stale', () =>
  /V\.RS = RS;/.test(world) && /V\.ZVR = V\.ZV \/ RS;/.test(world),
);

// RS MUST NOT APPEAR IN THE RASTER. It carried three separate meanings in there and
// the mixture is what broke. ZV (the render scale) already carries it.
t.ok('rasterTerrain never mentions RS -- the render scale already carries it', () => {
  const m = kernel.match(/export function rasterTerrain\(ctx\)[\s\S]*?\n}/);
  if (!m) return false;
  return !/\bRS\b/.test(m[0]);
});

// ── S2a: THE PARKED MACHINE OWNS ITS SPRITE ───────────────────────────────
// It used to re-blit the LIVE roverBuf/shadowBuf, so the machine you see on foot was
// the player's last raster held in a shared buffer and rescaled at blit time. That is
// only valid while the raster sits at a FIXED scale -- the moment S2c rasterises at
// ROVER_SCALE * ZVR it double-scales, and the error DRIFTS as the lens eases, which is
// the worst shape of bug to find later.
t.ok('the parked machine draws from its own buffers, never the live ones', () => {
  const m = world.match(/function renderParkedMorph\(\)[\s\S]*?\n}/);
  if (!m) return false;
  const body = m[0];
  return (
    /parkBuf/.test(body) &&
    /parkShadowBuf/.test(body) &&
    !/\broverBuf\b/.test(body) &&
    !/\bshadowBuf\b/.test(body)
  );
});

// Four paths put the pilot on foot and only two are dismounts that can freeze eagerly,
// so the lazy freeze is load-bearing, not belt-and-braces.
// ANCHORED ON CODE, NOT COMMENTS. The first cut of this assertion matched the comment
// beside the call -- and `world` is stripCode'd, so the comment is not there and the
// law could never pass. Gate Law 1, committed by the person writing the gate.
t.ok('the freeze is eager on BOTH real dismounts and lazy on the first parked frame', () => {
  const eager = (fn) => {
    const m = world.match(new RegExp(`function ${fn}\\(\\)[\\s\\S]*?\\n}`));
    return !!m && /freezeParkedSprite\(\);/.test(m[0]);
  };
  return (
    eager('exitMorph') &&
    eager('forceDismount') &&
    /if \(!parkFrozen && !freezeParkedSprite\(\)\) return;/.test(world)
  );
});

// A frozen sprite that is never thawed would follow you into the NEXT machine.
t.ok('every path back into a machine thaws the freeze', () => {
  // minus one for the declaration, which is the same spelling. Counting it made the
  // law unable to fire when a mount path dropped its thaw -- caught by break-proofing.
  const thaws = (world.match(/parkFrozen = false/g) || []).length - 1;
  const mounts = (world.match(/V\.onFoot = false/g) || []).length;
  return thaws >= mounts;
});

// ── S2c: THE BLIT IS ONE-TO-ONE ───────────────────────────────────────────
// The player morph rasterises at the LIVE render scale with the squash and the ship's
// lean baked in, so nothing is scaled or rotated at blit time. Any of these coming
// back means the sprite is being resampled again -- 96 -> 120 at ZV 1.25 duplicated
// some source pixels and dropped others, and the pattern churned while the lens eased.
t.ok('the player blit is 1:1 -- no resample at draw time', () => {
  const m = world.match(/const blitBuf = roverBuf;[\s\S]*?depthClipDraw\(blitBuf[^;]*;/);
  if (!m) return false;
  return /const w2 = blitBuf\.width,\s*\n?\s*h2 = blitBuf\.height;/.test(m[0]);
});

t.ok('the squash and the lean are baked at raster time', () =>
  /scaleX: rScaleX,/.test(world) && /scaleY: rScaleY,/.test(world) && /tilt: isShip \?/.test(world),
);

// A nearest rotation at an arbitrary angle gives irregular pixel shapes whatever the
// scale, so the rotation buffer cannot come back.
t.ok('tiltBuf is retired -- no raster is rotated', () => !/tiltBuf/.test(world));

t.done();
