// ── WRECK RENDER: the drawing half of surface wrecks ─────────────────────────
// Extraction arc, slice 1 (2026-07-22): lifted from surfaceWorld.js with the
// moved bodies byte-identical (proven by the slice's diff script). Placement
// stays in wreckSites.js; interaction (reach, loot, claim) stays in
// surfaceWorld -- this module owns pixels only, and exports wreckSpotOk back
// because the interaction half asks the same ground question before offering
// a claim.
//
// THE SEAM, explicit and narrow:
//   - direct imports below: pure modules the bodies already leaned on
//   - initWreckRender(deps): bind-once references into surfaceWorld's live
//     world (the camera object, projection fns, terrain queries, the claimed
//     set) -- stable for the life of the module
//   - V (surfaceView.js): every per-frame view name reads the shared object
//     directly since [[SurfaceView Arc]] V1 retired the sync mirrors
import { wrecksNear, isBurning, WRECK_CELL } from './wreckSites.js';
import { wreckSpecOf } from './wreckSpec.js';
import { prepareWreck } from '../morph/wreck.js';
import { buildProcBuggy } from '../morph/morphbody.js';
import {
  makePalette,
  buildRover,
  buildWalker,
  buildShip,
  renderRoverSprite,
  renderRoverShadow,
  liveryFor,
} from '../morph/rover.js';
import { elevAt, roverGroundH, tempAmt, SUN, WATER_LVL, WATER_FLOOR } from './terrainKernel.js';
import { RENDER_FEATURES } from './renderFeatures.js';
import { V } from './surfaceView.js';

// bind-once seam (set by surfaceWorld at boot)
let cam,
  buggy,
  SEED,
  ROVER_SCALE,
  isFlying,
  depthClipDraw,
  projX,
  projY,
  inRiverCorridor,
  claimedSites;

export function initWreckRender(deps) {
  ({
    cam,
    buggy,
    SEED,
    ROVER_SCALE,
    isFlying,
    depthClipDraw,
    projX,
    projY,
    inRiverCorridor,
    claimedSites,
  } = deps);
}

// ── WRECK SITES: derelict morphs found out on the surface ────────────────────
//
// Placement comes from wreckSites (pure, hash-gated, nothing stored). This owns
// only the drawing, and the drawing is dominated by one problem: a critical wreck
// is around 740 faces against the player's 400, and several can be in view at
// once. Rebuilding and re-rendering all of them every frame is not affordable.
//
// Three things keep it cheap:
//
//   BUILD ONCE. The machine behind a site never changes, so its spec and base
//   geometry are built the first time it comes into view and cached against the
//   site key forever. This is the expensive half and it happens once.
//
//   REPAINT ON A BUCKET. Only the fire moves, so the sprite is re-rendered when
//   the phase bucket changes rather than every frame -- eight steps a second,
//   which is more than a distant flame needs.
//
//   LOD BY DISTANCE. Past WRECK_FULL_DIST the hull is a handful of pixels and not
//   worth 740 faces, so a distant site draws its smoke column only, straight to
//   canvas with no geometry at all. That is also the right READ: smoke on the
//   horizon resolving into a hull as you close on it is exactly how a wreck
//   should announce itself, and only fresh wrecks burn, so the lead expires.
const wreckCache = new Map(); // key -> { faces, buf, bucket }
const wreckWalkCache = new Map(); // key -> boolean (terrain is static, as with zones)
const WRECK_FULL_DIST = 620; // inside this, draw the machine; outside, plume only
// In FLIGHT the ground is surveyed from altitude, so the 620 ground cutoff would hide most
// wrecks (see renderWreckSites). The on-screen bounds cull is the real limiter there, so this
// is set well past the widest on-screen ground extent at cruise: any wreck that is visible at
// all draws its full hull rather than degrading to plume-or-nothing. The sprite is cached, so
// the extra draws are blits, not rebuilds.
const WRECK_FLIGHT_DIST = 6000;
const WRECK_PX = 46; // buffer half-size for a wreck sprite
// Ground-contact row as a FRACTION of the buffer, so the render and the blit read one
// number. Low, because the smoke column needs headroom above the hull.
const WRECK_ANCHOR = 0.72;

let WRECK_PAL = null;

export function wreckSpotOk(w) {
  let ok = wreckWalkCache.get(w.key);
  if (ok === undefined) {
    const zc = elevAt(w.x, w.y);
    const gx = elevAt(w.x + 6, w.y) - elevAt(w.x - 6, w.y);
    const gy = elevAt(w.x, w.y + 6) - elevAt(w.x, w.y - 6);
    // same verdict the zone advertiser uses: no water, no cliff face
    // the same verdict the mouth gets, including the lava river: a derelict half-sunk in
    // a lava flow is not somewhere you walk up to and loot
    ok =
      !(tempAmt > 0 && zc < WATER_LVL + 2) && Math.hypot(gx, gy) < 10 && !inRiverCorridor(w.x, w.y);
    wreckWalkCache.set(w.key, ok);
  }
  return ok;
}

// the machine behind a site, built once and kept
function wreckFaces(w) {
  let rec = wreckCache.get(w.key);
  if (rec) return rec;
  if (!WRECK_PAL) WRECK_PAL = makePalette('DESERT');
  // A dynamic site CARRIES its machine; a procedural one is born ONCE at the
  // session seam (wreckSpec.js) so render and claim always see the same roll.
  const spec = wreckSpecOf(w);
  // A FUNCTIONAL machine is not a corpse: it wears the livery the spec owns
  // (Mac's order -- wreckage keeps its own colour, never the default or the
  // rust). The dead keep WRECK_PAL.
  const PAL = w.state === 'FUNCTIONAL' ? liveryFor(spec) : WRECK_PAL;
  let base;
  if (w.form === 'bot')
    base = buildWalker(
      PAL,
      { phase: 0, mov: 0, m: 1, t: 0 },
      spec.body.bot.dims,
      spec.body.bot.topo,
    );
  else if (w.form === 'ship')
    base = buildShip(
      PAL,
      { s: 1, t: 0, gear: 1, thrust: 0 },
      spec.body.ship.dims,
      spec.body.ship.topo,
    );
  // buildProcBuggy, not buildRover. buildRover(C) takes ONLY a palette -- no dims, no
  // topo -- so passing the rolled spec was impossible and every buggy wreck on the map
  // came out the byte-identical machine. Measured before this change: 1 distinct
  // geometry across 400 sites, against bot 119 and ship 84, on the form that is HALF of
  // all sites. The nine buggy families the generator produces had never reached the
  // game. (Recorded in the Buggy Audit as "two buggies, the game renders the fixed
  // one"; this wires the other one for wrecks. The PLAYER's buggy is still fixed.)
  // the dims-less routing ([[Critical Rules]]): a spec with no buggy geometry is the
  // AUTHORED machine, and buildProcBuggy throws in sectionRing without dims. The starter is
  // exactly that spec, and a forfeited starter is now a wreck this function must draw.
  else if (spec.body && spec.body.buggy && spec.body.buggy.family) base = buildProcBuggy(PAL, spec);
  else base = buildRover(PAL);
  // prepare ONCE: breaches, scorch, lights, buckling and settling are fixed for
  // this site forever, and only the fire reads phase. Repainting through the full
  // pass spent 90% of every repaint recomputing a hull that could not change --
  // measured 1.84 ms against 0.18 ms for the fire alone.
  rec = { base, prep: null, buf: null, bucket: -1, shadow: null };
  wreckCache.set(w.key, rec);
  return rec;
}

// a distant site: the plume alone, drawn straight to canvas. No geometry, so a
// horizon full of smoke costs almost nothing.
function drawWreckPlume(w, sx, sy, t) {
  const puffs = 7;
  V.gctx.save();
  for (let i = 0; i < puffs; i++) {
    const k = i / puffs;
    const drift = Math.sin(t * 0.6 + i * 1.7 + w.key * 0.001) * 5 * (0.3 + k);
    const px = sx + drift;
    const py = sy - 8 - k * 52 * V.ZVR;
    const r = (2.5 + k * 11) * V.ZVR;
    // cools from the flame's smoke stop toward the sky as it climbs, matching
    // the geometry path's own ramp so near and far read as one effect
    const a = 0.3 * (1 - k) + 0.05;
    V.gctx.globalAlpha = a;
    V.gctx.fillStyle = `rgb(${54 - k * 18},${59 - k * 20},${68 - k * 22})`;
    V.gctx.beginPath();
    V.gctx.ellipse(px, py, r, r * 0.72, 0, 0, Math.PI * 2);
    V.gctx.fill();
  }
  V.gctx.globalAlpha = 1;
  V.gctx.restore();
}

export function renderWreckSites(t) {
  if (!RENDER_FEATURES.wrecks) return;
  // dev/test: what this call actually drew, so a probe can count sightings during real
  // driving instead of inferring them from density arithmetic
  const _sight =
    typeof window !== 'undefined'
      ? (window['__wreckSightings'] = { drawn: 0, burning: 0, keys: [], hits: [] })
      : null;
  if (V.gasGiantMode) return; // nothing has come down on a gas giant
  if (typeof window !== 'undefined' && window['__noWrecks']) return; // dev/test A-B
  const near = wrecksNear(cam.x, cam.y, WRECK_CELL, SEED, null, 2);
  if (!near.length) return;
  // back to front, so nearer wrecks paint over further ones
  near.sort((a, b) => a.y - b.y);
  const bucket = Math.floor(t * 8);
  for (const w of near) {
    if (claimedSites.has(w.key)) continue; // its machine is now the player, not a wreck beneath them
    if (!wreckSpotOk(w)) continue;
    let gz = roverGroundH(w.x, w.y);
    if (tempAmt > 0 && gz < WATER_FLOOR) gz = WATER_FLOOR;
    const sx = projX(w.x);
    const sy = projY(w.y, gz);
    if (sx < -80 || sx > V.BW + 80 || sy < -120 || sy > V.BH + 120) continue;
    const dx = w.x - buggy.x;
    const dy = w.y - buggy.y;
    const dist = Math.hypot(dx, dy);

    // LOD BY DISTANCE, but only ON THE GROUND. Past WRECK_FULL_DIST a driven-up wreck is a
    // few pixels and degrades to its smoke plume (and a cold one to nothing) -- the right
    // read when you close on it over the surface. IN FLIGHT that read inverts into a bug (Mac,
    // 2026-07-22: "morph wreckage disappears when in flight"): you survey the ground from
    // altitude, so a wreck sitting below you is routinely past 620 units of the ship, and
    // since only fresh wrecks burn, most are cold and vanish entirely -- no hull, no plume.
    // The off-screen bounds cull above already dropped anything not on screen, and the sprite
    // is cached (a cold hull is built once, then blitted), so a visible wreck costs a blit.
    // In flight we therefore keep drawing the hull for anything that survived the bounds cull:
    // the flight LOD distance is large enough that on-screen == full sprite.
    const fullDist = isFlying() ? WRECK_FLIGHT_DIST : WRECK_FULL_DIST;
    if (dist > fullDist) {
      if (isBurning(w)) {
        drawWreckPlume(w, sx, sy, t);
        if (_sight) {
          _sight.drawn++;
          _sight.burning++;
          _sight.keys.push(w.key);
          _sight.hits.push({ d: dist, lod: 'plume', px: 0 });
        }
      }
      continue;
    }
    if (_sight) {
      _sight.drawn++;
      if (isBurning(w)) _sight.burning++;
      _sight.keys.push(w.key);
      _sight.hits.push({ d: dist, lod: 'full', px: Math.round(WRECK_PX * 2 * V.ZVR) });
    }

    const rec = wreckFaces(w);
    if (!rec.buf) {
      rec.buf = document.createElement('canvas');
      rec.buf.width = rec.buf.height = WRECK_PX * 2;
    }
    // The shadow is cast by the HULL only, and it never changes, so it is built once
    // and kept -- unlike the sprite, which repaints while the fire burns. Flame and
    // smoke are excluded on purpose: they are not solid, and a hard silhouette of a
    // smoke column on the ground would read as a second wreck lying beside the first.
    if (!rec.shadow) {
      rec.shadow = document.createElement('canvas');
      rec.shadow.width = rec.shadow.height = WRECK_PX * 2;
      if (!rec.prep) rec.prep = prepareWreck(rec.base, { state: w.state, seed: w.wreckSeed });
      const shc = rec.shadow.getContext('2d');
      renderRoverShadow(shc, rec.prep.hull, {
        heading: w.heading,
        pitch: 0,
        roll: 0,
        susp: null,
        scale: ROVER_SCALE,
        ox: rec.shadow.width * 0.5,
        oy: rec.shadow.height * WRECK_ANCHOR,
        sunDir: SUN.dir,
        color: '#05070e',
      });
    }
    // only a burning wreck needs repainting; a cold one is drawn once and kept
    const needsPaint = rec.bucket < 0 || (isBurning(w) && rec.bucket !== bucket);
    if (needsPaint) {
      rec.bucket = bucket;
      const N = rec.buf.width;
      const bc = rec.buf.getContext('2d');
      bc.clearRect(0, 0, N, N);
      if (!rec.prep) rec.prep = prepareWreck(rec.base, { state: w.state, seed: w.wreckSeed });
      const faces = rec.prep.all((t * 0.35) % 1);
      renderRoverSprite(rec.buf, faces, WRECK_PAL, {
        heading: w.heading,
        // ROVER_SCALE, the same value the player's own machine renders at. This was
        // N / 46 = 2.0, which drew every wreck 1.74x the size of the identical machine
        // under the player -- a found buggy read bigger than the one being driven.
        scale: ROVER_SCALE,
        sun: (SUN.az * 180) / Math.PI,
        bands: 4,
        anchorY: N * WRECK_ANCHOR, // low anchor: the plume needs headroom in the buffer
      });
    }
    const N = rec.buf.width;
    // ── GROUND SHADOW ────────────────────────────────────────────────────────
    // The player's machine casts one (renderParkedMorph does the same thing with
    // shadowBuf) and a wreck did not, so a derelict sat on the terrain without touching
    // it -- the one cue that says an object is ON the ground rather than pasted over it.
    //
    // Same recipe as the player's, deliberately: renderRoverShadow projecting the HULL
    // onto the ground plane, alpha from the sun's elevation so a low sun throws a
    // fainter, longer-reading shadow. Only the hull casts -- flame and smoke are not
    // solid and a hard silhouette of a smoke column would read as a second wreck.
    if (rec.shadow) {
      const sbw = rec.shadow.width,
        sbh = rec.shadow.height;
      const sox = sbw * 0.5,
        soy = sbh * WRECK_ANCHOR;
      const hz = Math.hypot(SUN.dir[0], SUN.dir[1]) || 1e-4;
      const tEl = Math.max(0.32, SUN.dir[2] / hz);
      const shA = 0.46 * Math.max(0.3, Math.min(1, tEl * 1.6));
      if (shA > 0.012) {
        V.gctx.globalAlpha = shA;
        depthClipDraw(
          rec.shadow,
          Math.round(sx - sox * V.ZVR),
          Math.round(sy + 1 - soy * V.ZVR),
          sbw * V.ZVR,
          sbh * V.ZVR,
          w.y - cam.y,
          gz,
          undefined,
        );
        V.gctx.globalAlpha = 1;
      }
    }
    // The blit scales with ZV, exactly as the player's does (`w2 = blitBuf.width * ZV`).
    // It was drawn at a fixed N x N, so a wreck held one screen size no matter where the
    // camera was -- it did not grow as you descended toward it, and it did not shrink
    // when the walker's wider zoom kicked in. ZV eases per form (rover 1.25 / walker
    // 1.45), so reading it here keeps a wreck locked to the same world scale the player
    // is drawn at.
    const dw = N * V.ZVR;
    const dh = N * V.ZVR;
    V.gctx.imageSmoothingEnabled = false;
    depthClipDraw(
      rec.buf,
      Math.round(sx - dw / 2),
      Math.round(sy - WRECK_ANCHOR * dh),
      dw,
      dh,
      w.y - cam.y,
      gz,
      undefined,
    );
  }
}
