// ── THE CAVERN'S TERRAIN ─────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 5. The march and everything that owns a buffer,
// moved verbatim from the walk view: the snapped camera, the column raymarch with its stone
// courses and ledge ink, the scroll cache, and the sub-pixel blit that puts the raster on
// screen.
//
// This is the piece the rest of the phase was clearing a path for. It needs only two things
// from outside itself -- a FIELD to sample (cavernField) and a SURFACE to colour with
// (cavernSurface) -- and it hands back the display camera, because the snap happens here and
// the overlays must project through the same quanta or they slide against the ground.
//
// The view's geometry lives here too, since the march defines it: the projection scales, the
// pixel grid, and the buffer dimensions that carry the sub-pixel margin.
export let RW = 270,
  RH = 480;
export const ZV = 1.32,
  T_CT = 0.6,
  T_HS = 0.86;
export const camZ = -12;
export let HORIZON = RH;
// ── THE PIXEL GRID (dungeon pixel-art piece 1): the terrain renders into a buffer 1/PIX the
// view size and upscales nearest -- one sample per PIX x PIX block, so the per-pixel grain
// becomes a chunky mosaic. Sprites / telegraphs / UI stay at view res on top.
export const PIX = 3;
export const ZVL = ZV / PIX;
export let RWL = Math.round(RW / PIX),
  RHL = Math.round(RH / PIX),
  HL = RHL; // the lo-space horizon (HORIZON = RH in view space)
// one lo pixel of margin on the right and bottom: what the sub-pixel slide exposes
export let BW = RWL + 1,
  BH = RHL + 1;

// DYNAMIC VIEW (Mac 2026-07-22: "the screen view is too small, it doesn't utilize the full
// screen ... utilize the way the surface works"). RW/RH were fixed at 270x480 -- a portrait
// keyhole -- so on a wider screen the cavern rendered a small box and the world scrolled
// through a narrow window, which is also why movement felt tiny (visible span ~204 world
// units regardless of screen). resizeCavernView tracks the real canvas the way the
// surface's sizeBuffers(w, h) does; ES-module live bindings mean every importer sees the
// new values without re-import. ZV/T_CT/T_HS/PIX/camZ are the unchanged look -- only SIZE
// tracks the screen.
let _viewW = RW,
  _viewH = RH;
export function resizeCavernView(W, H) {
  const w = Math.max(1, Math.round(W)),
    h = Math.max(1, Math.round(H));
  if (w === _viewW && h === _viewH) return false;
  _viewW = w;
  _viewH = h;
  RW = w;
  RH = h;
  HORIZON = RH;
  RWL = Math.round(RW / PIX);
  RHL = Math.round(RH / PIX);
  HL = RHL;
  BW = RWL + 1;
  BH = RHL + 1;
  return true;
}
const FALLOFF_STEPS = 4; // the slab's vertical falloff snaps to quarter steps
const COURSE_H = 3.2, // wall stone course height, world units
  BRICK_W = 7; // course brick width
// pixel-art piece 4: LEDGE INK. The rim keeps a WHISPER of the material beneath (INK_KEEP)
// over a flat floor (INK_FLOOR), so the line reads as drawn rather than as a hole -- and the
// blue floor is a touch higher so the ink sits cold against warm stone. These were bare
// literals inside inkRow while a constant named INK sat unread in the prototype describing an
// older design; the 2026-07-20 audit removed that one and named these (no value changed).
const INK_KEEP = 0.14,
  INK_FLOOR = 6,
  INK_FLOOR_B = 8;

export function createCavernTerrain({ field, surface }) {
  const loCanvas = document.createElement('canvas');
  loCanvas.width = BW;
  loCanvas.height = BH;
  const loCtx = loCanvas.getContext('2d');
  let frame = loCtx.createImageData(BW, BH);
  let fb = frame.data;
  let cacheKey = null; // { xB, yB, zB } in block units
  let perfMarchCols = 0,
    perfMarchMs = 0,
    perfFrames = 0;
  // the backdrop, banded like everything else, precomputed once
  let bgFill = new Uint8ClampedArray(BW * BH * 4);
  let _bw = BW,
    _bh = BH;
  // Rebuild the size-dependent buffers when the view changed. The backdrop is owned by the
  // scene (it is biome-coloured), so a resize drops the cached columns AND the old backdrop;
  // the scene re-sets a correctly-sized backdrop next frame via setBackdrop. Until it does,
  // bgFill is the right length (zero-filled) so the march never reads out of bounds.
  function ensureSize() {
    if (BW === _bw && BH === _bh) return false;
    _bw = BW;
    _bh = BH;
    loCanvas.width = BW;
    loCanvas.height = BH;
    frame = loCtx.createImageData(BW, BH);
    fb = frame.data;
    bgFill = new Uint8ClampedArray(BW * BH * 4);
    cacheKey = null;
    return true;
  }
  const T = {
    get perf() {
      return { marchCols: perfMarchCols, marchMs: +perfMarchMs.toFixed(2), frames: perfFrames };
    },
    setBackdrop(fill) {
      bgFill.set(fill);
      cacheKey = null; // a new backdrop invalidates every cached column
    },
    // Resize the view to a W x H display and rebuild the size-dependent buffers. Returns
    // true when the size changed, so the SCENE re-sets a correctly-sized backdrop AFTER
    // this (the terrain zero-fills bgFill on a size change to keep the march in bounds, so
    // the backdrop must be re-set afterward, never before). render() also calls
    // resizeCavernView + ensureSize, but the scene calls this first so the ordering is
    // deterministic; both are idempotent within a frame.
    resize(viewW, viewH) {
      if (viewW != null && viewH != null) resizeCavernView(viewW, viewH);
      return ensureSize();
    },
    invalidate() {
      cacheKey = null;
    },
    // Draws the terrain and returns the DISPLAY camera the overlays must project through.
    render(vctx, camX, camY, viewW, viewH) {
      // Track the display size the way the surface does. When the canvas changed, RW/RH and
      // the derived lo dims update, and ensureSize rebuilds the buffers to match before any
      // march reads them. Callers that omit viewW/viewH keep whatever size is current (the
      // headless oracle and any incremental caller), so this is backward compatible.
      if (viewW != null && viewH != null) resizeCavernView(viewW, viewH);
      ensureSize();
      // ── the SNAPPED terrain camera (jitter fix): the lo-res pass quantizes each camera
      // axis to its own lo-pixel quantum (x: 1/ZVL, depth: 1/(T_CT*ZVL), height:
      // 1/(T_HS*ZVL)). Between quantum crossings the raster is IDENTICAL frame to frame;
      // a crossing is a whole-block translation -- clean pixel-art scroll, zero shimmer.
      // Overlays (sprites / figure / telegraphs) keep the smooth camera; the residual
      // terrain-vs-overlay offset is bounded by one lo block.
      const xB = Math.floor(camX * ZVL),
        yB = Math.floor(camY * (T_CT * ZVL)),
        zB = Math.round(camZ * (T_HS * ZVL));
      const camXd = xB / ZVL; // the ONE display camera: overlays + terrain share these quanta
      const camYd = yB / (T_CT * ZVL);
      const camXs = camXd;
      const camYs = camYd;
      const camZs = zB / (T_HS * ZVL);
      const STEP = 2.0;
      // NO VOID BEYOND THE PLAY SPACE (Mac 2026-07-19: "the extendable area outside of the
      // entire play space should be wall coverage. No void" -- then, on the first attempt:
      // "I want the same texture, not a bandaid cover"). He was right about the first cut: it
      // painted the remaining rows with a flat rock tone and a falloff, a lid over the hole
      // rather than the wall itself.
      // The mass was never missing from the WORLD -- hfAt answers ROCK for everything off the
      // grid. It was missing from the MARCH: farEdge fenced the walk at WYMIN - 6, six units
      // past the layout, so a column left the play space and immediately ran out of samples
      // with the frame's top still unpainted. Unfenced, the walk continues into that rock and
      // the ordinary wall path draws it -- courses, brick joints, the band pipeline, the
      // biome's own material -- because it is the same rock, sampled the same way. The loop
      // still breaks the moment a column is covered (sil <= 0), so the extra distance costs
      // only the samples it takes to hit the mass.
      const farEdge = camYs - 620;
      const inkRow = (sx, yy) => {
        // piece 4: LEDGE INK -- the rim row goes to a FLAT near-dark (keeps a whisper of
        // the material hue), consistent regardless of the band beneath: a drawn line
        const idx = (yy * BW + sx) * 4;
        fb[idx] = fb[idx] * INK_KEEP + INK_FLOOR;
        fb[idx + 1] = fb[idx + 1] * INK_KEEP + INK_FLOOR;
        fb[idx + 2] = fb[idx + 2] * INK_KEEP + INK_FLOOR_B;
      };
      const marchCols = (cx0, cx1) => {
        const t0 = performance.now();
        for (let sx = cx0; sx < cx1; sx++) {
          // background for this column first (the cache may hold stale content here)
          for (let yy = 0; yy < BH; yy++) {
            const di = (yy * BW + sx) * 4,
              bi2 = di;
            fb[di] = bgFill[bi2];
            fb[di + 1] = bgFill[bi2 + 1];
            fb[di + 2] = bgFill[bi2 + 2];
            fb[di + 3] = 255;
          }
          const wx = camXs + (sx - RWL / 2) / ZVL;
          let sil = BH;
          let runRise = 0; // consecutive climbing rows (a wall face in progress)
          // THE FIRST DRAWN SPAN IS CUT BY THE FRAME, NOT BY TERRAIN. sil starts at RHL, so
          // the nearest sample fills from its projected top all the way to the bottom edge --
          // a span whose height is set by where the VIEW ends. Feeding it to the crest tracker
          // made every column believe a wall was climbing out of the bottom of the screen, and
          // the next flat sample inked its rim: a full-width dark line riding a few rows above
          // the bottom edge, moving with the camera (Mac, 2026-07-19). Measured 211 of 892 ink
          // calls landing in the bottom 14 rows over 2.5s of walking; 0 after.
          let clipped = true;
          // THE DEPTH LATTICE IS WORLD-FIXED (Mac 2026-07-19: "still a lot of pixel movement
          // when moving around"). The column's x samples already are -- camXs moves in whole
          // 1/ZVL steps and the columns are spaced 1/ZVL apart -- but DEPTH started the walk
          // at camYs itself and stepped by STEP. The camera's depth quantum is 1/(T_CT*ZVL)
          // = 3.788 world units and STEP is 2.0, so every crossing shifted the whole sample
          // sequence by 3.788 mod 2 = 1.788 units: the same slab was re-sampled at different
          // world points, its cell membership and noise re-rolled, and the surface CRAWLED
          // under a camera that was otherwise scrolling rigidly. Measured 13-15% of floor
          // pixels failing to survive a one-quantum scroll, 0% after. Snapping the start to
          // the STEP lattice makes a world point's shading invariant: moving only changes
          // WHICH samples are on screen.
          for (let wy = Math.floor(camYs / STEP) * STEP; wy >= farEdge; wy -= STEP) {
            const z = field.elev(wx, wy);
            let top = (HL + (wy - camYs) * T_CT * ZVL - (z - camZs) * T_HS * ZVL) | 0; // projY in lo space
            if (top < sil) {
              if (top < 0) top = 0;
              const base = surface.shade(wx, wy, z);
              const slabH = sil - top || 1;
              const A = HL + (wy - camYs) * T_CT * ZVL; // inverse-projY column term
              const wall = slabH > 2; // a tall span = a wall face; slivers = floor surface
              for (let yy = top; yy < sil; yy++) {
                const t = (yy - top) / slabH;
                // the world-height BLOCK VARIATION rode the same Bayer lattice and goes with it
                // (it was the other half of what the 2026-07-12 removal took): a 4x4 ordered
                // pattern reads as dithering wherever it lands, and on a wall face it was
                // drawing the lattice straight down the stone. The falloff stands alone.
                const h = camZs + (A - yy) / (T_HS * ZVL);
                let f = 1 - 0.4 * t * t;
                // ── THE MOUTH IS PART OF THE MARCH ────────────────────────────────────
                // Asked per ROW, on world coordinates, so the opening has a real silhouette
                // in the rock rather than a rectangle projected over it. The sky it shows
                // takes the SAME falloff as the stone around it and lands on the same lo
                // pixel -- which is the whole reason it blends where an overlay could not.
                const ap = surface.apertureAt(wx, wy, h);
                if (ap >= 0) {
                  const sky = surface.skyAt(wx, wy, ap);
                  const fa = Math.max(0.25, Math.round(f * FALLOFF_STEPS) / FALLOFF_STEPS);
                  const idx = (yy * BW + sx) * 4;
                  fb[idx] = sky[0] * fa;
                  fb[idx + 1] = sky[1] * fa;
                  fb[idx + 2] = sky[2] * fa;
                  continue; // no courses, no mortar: it is a hole, not a wall
                }
                if (wall) {
                  // piece 3: stone COURSES on the wall face -- mortar lines every COURSE_H of
                  // world height, brick joints staggered per course, flat one-step darkenings
                  const hm = ((h % COURSE_H) + COURSE_H) % COURSE_H;
                  if (hm < 0.55) f -= 0.25;
                  else {
                    const course = Math.floor(h / COURSE_H);
                    const jx =
                      (((wx + (course & 1) * (BRICK_W / 2)) % BRICK_W) + BRICK_W) % BRICK_W;
                    if (jx < 0.7) f -= 0.25;
                  }
                }
                f = Math.max(0.25, Math.round(f * FALLOFF_STEPS) / FALLOFF_STEPS);
                const idx = (yy * BW + sx) * 4;
                fb[idx] = base[0] * f;
                fb[idx + 1] = base[1] * f;
                fb[idx + 2] = base[2] * f;
              }
              // piece 4: the CREST -- a climbing run (>= 3 rows of wall) that flattens
              // into floor gets one lo pixel of ink on its rim row, the terrain's answer
              // to the sprites' rim line
              if (slabH >= 2 && !clipped) runRise += slabH;
              else {
                if (runRise >= 4) inkRow(sx, sil); // sil is still the run's top row here
                runRise = 0;
              }
              clipped = false;
              sil = top;
              if (sil <= 0) break;
            }
          }
          // a run that meets the backdrop: the silhouette rim against the cavern dark
          if (runRise >= 4 && sil >= 0 && sil < BH) inkRow(sx, sil);
        }
        perfMarchCols += cx1 - cx0;
        perfMarchMs += performance.now() - t0;
      };
      // ── the cache decision ──
      perfFrames++;
      let dirty = false;
      if (
        !cacheKey ||
        cacheKey.yB !== yB ||
        cacheKey.zB !== zB ||
        Math.abs(cacheKey.xB - xB) >= BW
      ) {
        marchCols(0, BW); // full re-march (first frame / depth or height crossing / teleport)
        dirty = true;
      } else if (cacheKey.xB !== xB) {
        // horizontal crossing: shift the rows by whole blocks, march only the exposure
        const dxB = xB - cacheKey.xB; // camera moved east -> content shifts left
        const shift = -dxB;
        for (let yy = 0; yy < BH; yy++) {
          const row = yy * BW * 4;
          if (shift > 0) {
            fb.copyWithin(row + shift * 4, row, row + (BW - shift) * 4);
          } else {
            fb.copyWithin(row, row - shift * 4, row + BW * 4);
          }
        }
        if (dxB > 0) marchCols(BW - dxB, BW);
        else marchCols(0, -dxB);
        dirty = true;
      }
      if (dirty) {
        loCtx.putImageData(frame, 0, 0);
        cacheKey = { xB, yB, zB };
      }
      vctx.imageSmoothingEnabled = false;
      // THE SUB-PIXEL SLIDE. The raster was built at the SNAPPED camera; the true camera is
      // ahead of it by the fraction the floor discarded. Drawing at that fraction, negated,
      // puts every world point exactly where the true camera says it belongs -- so the image
      // moves 0.79px on EVERY frame instead of 3px on every fourth. The extra lo pixel of
      // buffer is what fills the right and bottom edges the slide exposes.
      const offX = (camX - camXd) * ZV,
        offY = (camY - camYd) * T_CT * ZV;
      vctx.drawImage(loCanvas, 0, 0, BW, BH, -offX, -offY, BW * PIX, BH * PIX); // nearest upscale: the pixel grid
      return { camXd, camYd };
    },
  };
  return T;
}
