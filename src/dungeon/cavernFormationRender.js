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
import { PIX } from './cavernTerrain.js';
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

  const F = {
    formations: formations || [],

    /** every formation as a depth-sortable draw job, keyed on world y */
    jobs() {
      const R = ensureResolved();
      if (!R) return [];
      const s = calibrateToFigure();
      if (!s) return [];
      const { cellW, cellH, originX, originY, angles, variants, kinds } = R.man;
      const out = [];
      for (const f of F.formations) {
        const ki = kinds.indexOf(f.kind);
        if (ki < 0) continue;
        const row = ki * variants + f.v;
        const col = f.yaw % angles;
        const z = field.hfAt(f.x, f.y);
        const sx = view.projX(f.x);
        const sy = view.projY(f.y, z);
        const dw = cellW * s,
          dh = cellH * s;
        // the sprite's own foot plane lands on the ground point, grid-floored
        // onto the same pixel lattice every other sprite in this view uses
        const dx = Math.floor((sx - originX * s) / PIX) * PIX;
        const dy = Math.floor((sy - originY * s) / PIX) * PIX;
        out.push({
          y: f.y,
          kind: f.kind,
          draw(vctx) {
            vctx.imageSmoothingEnabled = false;
            vctx.drawImage(
              R.img,
              col * cellW,
              row * cellH,
              cellW,
              cellH,
              dx,
              dy,
              Math.round(dw),
              Math.round(dh),
            );
          },
        });
      }
      return out;
    },

    /** draw them all, sorted among themselves (far first) */
    draw(vctx) {
      const jobs = F.jobs();
      jobs.sort((a, b) => a.y - b.y);
      for (const j of jobs) j.draw(vctx);
    },
  };
  return F;
}
