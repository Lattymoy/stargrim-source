// ── THE CAVERN'S FORMATIONS, DRAWN ───────────────────────────────────────────
// [[Cavern Prop Arc]] S2b (2026-07-24). The rock placed by cavernFormations.js
// becomes pixels here.
//
// THREE THINGS THIS FILE KNOWS, ALL OF THEM MEASURED RATHER THAN ASSUMED:
//
// 1. THE ATLAS IS ALREADY LOADED. cavern-spritebake writes factions.cavern
//    into the SAME manifest the foe bake writes, and loadFoeAtlas walks every
//    role in that manifest -- so SPRITES.img.cavern lands for free. A second
//    loader here would have been a duplicate fetch of a file already in
//    memory.
//
// 2. THE BAKE IS IN THIS CAMERA'S OWN PROJECTION. cavern-spritebake projects
//    with DEPTH_K = 0.6 and HEIGHT_K = 0.86, which are T_CT and T_HS exactly.
//    The sprite therefore carries the cavern's tilt already: it needs a
//    UNIFORM scale, never a second foreshortening, or the rock leans against
//    the ground it stands on.
//
// 3. THE SCALE IS CALIBRATED TO THE FIGURE, NOT TO ZV. The terrain's world
//    scale is ZV, but the crew figure is deliberately blitted at PIX ("the
//    surface's size", Mac 2026-07-19) and so does not obey ZV. Formations
//    stand next to FIGURES and every scale judgement Mac has made is
//    figure-relative, so the figure is the yardstick: we render one once,
//    measure its ink, and derive screen-pixels-per-world-unit from its own
//    declared PLAYER_HEIGHT_U. Nothing here is a typed constant that could
//    drift from the renderer -- the yardstick error of 2026-07-24 was exactly
//    that kind of typed constant.
import { PIX, ZV, T_CT } from './cavernTerrain.js';
import { PLAYER_HEIGHT_U } from './cavernPlayer.js';
import { SPRITES } from './cavernBodies.js';
import { buildFigure } from '../ui/figure.js';
import { renderRoverSprite } from '../morph/rover.js';
import { foePalette } from './foeFigures.js';
import { paletteForRGB } from '../space/formationPalette.js';

// screen pixels per world unit, measured from the figure on first use
let PX_PER_U = 0;

/**
 * Render one default figure and measure its ink height. The figure's declared
 * world height is PLAYER_HEIGHT_U, so ink/height is the conversion every
 * world-sized sprite in this view must use to stand beside it.
 */
export function calibrateToFigure() {
  if (PX_PER_U > 0) return PX_PER_U;
  if (typeof document === 'undefined') return 0;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const faces = buildFigure(foePalette('husk'), { phase: 0 });
  renderRoverSprite(c, faces, foePalette('husk'), {
    heading: -Math.PI / 2,
    scale: 20 / 16,
    sun: 55,
    bands: 4,
    anchorY: Math.round(64 * 0.92),
  });
  const d = c.getContext('2d').getImageData(0, 0, 64, 64).data;
  let top = -1,
    bot = -1;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      if (d[(y * 64 + x) * 4 + 3] > 8) {
        if (top < 0) top = y;
        bot = y;
        break;
      }
    }
  }
  const inkRows = top < 0 ? 0 : bot - top + 1;
  // ink rows are BUFFER pixels; the buffer blits at PIX
  PX_PER_U = inkRows > 0 ? (inkRows * PIX) / PLAYER_HEIGHT_U : 0;
  return PX_PER_U;
}

const scaleRgb = (c, k) => [
  Math.max(0, Math.min(255, Math.round(c[0] * k))),
  Math.max(0, Math.min(255, Math.round(c[1] * k))),
  Math.max(0, Math.min(255, Math.round(c[2] * k))),
];

/**
 * The formation renderer. Owns the per-biome resolve of the indexed atlas and
 * the draw, and exposes its formations for a depth-sorted pass to collect.
 */
export function createFormationRender({ field, view, formations, biome }) {
  let resolved = null;
  let resolvedKey = '';

  // A cavern biome carries PARSED rgb and a nullable tint, not hex -- so the
  // resolve enters formationPalette by its RGB door. A 'rock' cavern has no
  // tint at all, and its crystals take the ramp's lightest stop as their
  // accent: pale mineral glow in a barren cave, which is what calcite looks
  // like and what keeps the EMIT slot from collapsing to grey.
  function ensureResolved() {
    const img = SPRITES.img && SPRITES.img.cavern;
    const man = SPRITES.manifest && SPRITES.manifest.factions && SPRITES.manifest.factions.cavern;
    if (!img || !man) return null;
    const key = `${biome.name}|${biome.treat}`;
    if (resolvedKey === key && resolved) return resolved;
    const accent = biome.tint || biome.rgb[5];
    const pal = paletteForRGB(biome.rgb, accent);
    const mk = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    };
    // underground has no sun: the rock sits at the cavern's ambient, and only
    // the crystal's EMIT band is allowed to stay bright (it makes its own).
    const dim = pal.map((row, slot) => (slot === 4 ? row : row.map((c) => scaleRgb(c, 0.62))));
    const src = mk(img.width, img.height);
    const sctx = src.getContext('2d');
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(img, 0, 0);
    const idata = sctx.getImageData(0, 0, img.width, img.height);
    const d = idata.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] <= 8) continue;
      const row = dim[d[i] < 5 ? d[i] : 0];
      const c = row[d[i + 1] < 6 ? d[i + 1] : 5];
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = 255;
    }
    sctx.putImageData(idata, 0, 0);
    resolved = { img: src, man };
    resolvedKey = key;
    return resolved;
  }

  // ── PREPARED ONCE, NOT PER FRAME ──────────────────────────────────────────
  // [[Codebase Audit 2026-07-24f]]: the first cut of jobs() rebuilt an object
  // AND a closure for all ~252 formations every frame -- 30,240 allocations a
  // second at 60fps, pure GC pressure that no test could see. But a formation
  // is STATIC: its kind, seed, yaw and the ground beneath it never change, so
  // its atlas rect and its world point are known once. Only the camera moves.
  // So everything constant is prepared on first resolve, the job objects are
  // built once and REUSED, and a frame only writes two numbers into each.
  let prepared = null; // the reusable job list, sorted by world y
  let preparedKey = '';
  // ── THE PROPS SNAP IN PHASE WITH THE GROUND, NOT WITH THE SCREEN ───────────
  // (2026-07-25, Mac: "cavern prop jitter on character movement".) The terrain
  // rasterises at a SNAPPED camera and then slides the whole image by the
  // fraction the snap discarded, so the ground moves smoothly -- 0.79px every
  // frame. The props were flooring to an ABSOLUTE PIX lattice, so they jumped a
  // whole 3px at a time while the ground glided under them: rock that shivers
  // against its own floor. Snapping to the terrain's own lattice instead --
  // offset by the same discarded fraction -- puts every prop on the pixel grid
  // it is standing on. Same lesson as the horizon seam: phase with the world,
  // never with the display.
  let phX = 0,
    phY = 0;

  function prepare(R, s) {
    const { cellW, cellH, originX, originY, angles, variants, kinds } = R.man;
    const list = [];
    for (const f of F.formations) {
      const ki = kinds.indexOf(f.kind);
      if (ki < 0) continue;
      const j = {
        y: f.y,
        kind: f.kind,
        // static atlas rect
        sxSrc: (f.yaw % angles) * cellW,
        sySrc: (ki * variants + f.v) * cellH,
        cellW,
        cellH,
        // static world anchor
        wx: f.x,
        wy: f.y,
        z: field.hfAt(f.x, f.y),
        originX,
        originY,
        dw: Math.round(cellW * s),
        dh: Math.round(cellH * s),
        dx: 0,
        dy: 0,
        draw(vctx) {
          vctx.imageSmoothingEnabled = false;
          vctx.drawImage(R.img, j.sxSrc, j.sySrc, j.cellW, j.cellH, j.dx, j.dy, j.dw, j.dh);
        },
      };
      list.push(j);
    }
    // the rock never moves, so its depth order is fixed: sort ONCE
    list.sort((a, b) => a.y - b.y);
    return list;
  }

  const F = {
    formations: formations || [],

    /**
     * The formations as depth-sortable jobs, keyed on world y.
     * THE JOB CONTRACT IS SHARED with cavernBodies.jobs(): { y, kind, draw }.
     * The returned array is the SAME array every frame -- callers read it,
     * never keep it past the frame, and never push into it.
     */
    jobs() {
      const R = ensureResolved();
      if (!R) return [];
      const s = calibrateToFigure();
      if (!s) return [];
      const key = `${resolvedKey}|${s}|${F.formations.length}`;
      if (preparedKey !== key) {
        prepared = prepare(R, s);
        preparedKey = key;
      }
      // the only per-frame work: where the camera puts each one
      for (let i = 0; i < prepared.length; i++) {
        const j = prepared[i];
        const sx = view.projX(j.wx);
        const sy = view.projY(j.wy, j.z);
        const ox = phX * ZV,
          oy = phY * T_CT * ZV; // the terrain's own sub-pixel slide
        j.dx = Math.floor((sx - j.originX * s + ox) / PIX) * PIX - ox;
        j.dy = Math.floor((sy - j.originY * s + oy) / PIX) * PIX - oy;
      }
      return prepared;
    },

    /** the fraction the terrain's camera snap discarded, in world units */
    setGroundPhase(dx, dy) {
      phX = dx;
      phY = dy;
    },

    /** draw them all, in their own fixed depth order */
    draw(vctx) {
      const jobs = F.jobs();
      for (let i = 0; i < jobs.length; i++) jobs[i].draw(vctx);
    },
  };
  return F;
}
