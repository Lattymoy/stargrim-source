// ─────────────────────────────────────────────────────────────
// System schematic renderer (Stargrim) — Piece 3: the visible skeleton
//
// Paints the left-to-right schematic into a canvas: deep-void backdrop, the
// habitable-band wash (the survival layer), the orbital spine line, and the real
// renderBody celestial sprites at their layout nodes (star + planets), lit toward
// the star. NO labels (Piece 4), NO moons/stations/gate sprites yet (Piece 5).
//
// drawSchematic + getSchematicBundle run in the browser (renderBody needs a real
// canvas). fitView is pure + harness-tested. See
// docs/bible/02-Roadmap/System Schematic Arc.md (Piece 3).
//
// Colors live in THEME (tunable). Elite's GRAMMAR — dark void, thin lit lines,
// restrained state-color — in OUR cobalt/void palette, with our bodies as jewels.
// ─────────────────────────────────────────────────────────────

import { generateSystem } from '../systemGenerator.js';
import { renderBody } from '../celestial/index.js';
import { ROCK_TUNING } from '../celestial/rocky.js';
import { SCORCHED_TUNING } from '../celestial/scorched.js';
import { ICE_TUNING } from '../celestial/ice.js';
import { TEMPERATE_TUNING } from '../celestial/temperate.js';
import { GAS_TUNING } from '../celestial/gasGiant.js';
import { makeRng } from '../rng.js';
import { childSeed } from './cosmosSeeds.js';
import { layoutSystem } from './schematicLayout.js';

export const THEME = {
  void: '#04060d',
  star1: [255, 232, 196],
  star2: [200, 214, 255],
  star3: [228, 232, 245],
  spine: 'rgba(140,180,230,0.55)',
  spineCore: 'rgba(200,224,255,0.85)',
  // habitable-band wash (kind -> rgb), painted at low alpha behind the spine
  band: {
    scorched: [196, 84, 52],
    habitable: [78, 196, 120],
    frozen: [110, 156, 220],
    hostile: [170, 96, 220],
  },
  bandAlpha: 0.1,
  bandEdgeAlpha: 0.22, // a brighter sliver at each zone boundary
};

// per-seed cache: { layout, sprites: Map(key -> {canvas, N}) }
const _bundleCache = new Map();

// star direction on each planet's disc, in renderBody's lightAngle degrees.
// The star sits to the LEFT of every body, so light comes from the left.
const STAR_LIGHT_ANGLE = 200;

// The schematic is a legibility instrument, not the dramatic flight view: bodies
// must read their TYPE COLOR at a glance (scorched red, ice white, temperate
// green-blue, gas banded). The flight bodies use a low LIGHT_Z so they sit
// half-lit; here we light them near-frontally (high LIGHT_Z) with a lifted
// AMBIENT so the disc shows its colour, keeping a soft terminator on the
// anti-star side for form. Only lighting changes — the locked surfaces/ramps
// are untouched (we spread each body's own default tuning).
const SCHEMATIC_LIGHT = { LIGHT_Z: 0.82, AMBIENT: 0.26 };
const BODY_TUNING = {
  barren: ROCK_TUNING,
  scorched: SCORCHED_TUNING,
  ice: ICE_TUNING,
  temperate: TEMPERATE_TUNING,
  gas_giant: GAS_TUNING,
};
function schematicTuning(planetType) {
  const base = BODY_TUNING[planetType];
  return base ? { ...base, ...SCHEMATIC_LIGHT } : undefined;
}

/**
 * Build (and cache) the layout + rendered body sprites for a system seed.
 * Browser-only (renderBody needs a real canvas). Sprites render once at their
 * body NATIVE size and are scaled to the node at draw time.
 */
export function getSchematicBundle(seed, opts = {}) {
  const key = seed >>> 0;
  let b = _bundleCache.get(key);
  if (b) return b;
  const sys = generateSystem(key);
  const layout = layoutSystem(sys, opts.layout || {});
  const sprites = new Map();

  // star sprite (emissive — no lightAngle)
  sprites.set(
    'star',
    renderBody({ type: 'star', classId: layout.star.classId, seed: key, rotation: 0 }),
  );

  // planet sprites (lit near-frontally so type colour reads — see SCHEMATIC_LIGHT)
  for (const n of layout.nodes) {
    const r = renderBody({
      type: 'planet',
      planetType: n.planetType,
      seed: n.seed,
      rotation: 0,
      lightAngle: STAR_LIGHT_ANGLE,
      tuning: schematicTuning(n.planetType),
    });
    if (r) sprites.set(n.id, r);
  }

  b = { sys, layout, sprites };
  _bundleCache.set(key, b);
  if (_bundleCache.size > 16) _bundleCache.delete(_bundleCache.keys().next().value);
  return b;
}

/**
 * Compute a view transform fitting `bounds` into a WxH canvas.
 * @param {{minX,minY,maxX,maxY,w,h}} bounds
 * @param {number} W
 * @param {number} H
 * @param {object} [opts] - { mode:'fit'|'fitHeight', pad, zoom, align:'center'|'left',
 *                            panPxX, panPxY } panPx* are screen-px drag offsets.
 * @returns {{ zoom, offX, offY, toX:(wx)=>number, toY:(wy)=>number }}
 */
export function fitView(bounds, W, H, opts = {}) {
  const pad = opts.pad != null ? opts.pad : 6;
  const mode = opts.mode || 'fit';
  const align = opts.align || 'center';
  const bw = Math.max(1, bounds.w);
  const bh = Math.max(1, bounds.h);
  let zoom;
  if (opts.zoom != null) zoom = opts.zoom;
  else if (mode === 'fitHeight') zoom = (H - pad * 2) / bh;
  else zoom = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  zoom = Math.max(0.05, zoom);
  const panPxX = opts.panPxX || 0;
  const panPxY = opts.panPxY || 0;
  // horizontal: left-anchor (for wide, pannable systems) or centred
  let offX;
  if (align === 'left') offX = Math.round(pad - bounds.minX * zoom + panPxX);
  else offX = Math.round((W - bw * zoom) / 2 - bounds.minX * zoom + panPxX);
  // vertical: always centred (the spine band is short), + pan
  const offY = Math.round((H - bh * zoom) / 2 - bounds.minY * zoom + panPxY);
  const toX = (wx) => offX + wx * zoom;
  const toY = (wy) => offY + wy * zoom;
  return { zoom, offX, offY, toX, toY };
}

// faint, fixed deep-space starfield (seeded; not parallaxed in Piece 3)
function drawBackdrop(ctx, W, H, seed) {
  ctx.fillStyle = THEME.void;
  ctx.fillRect(0, 0, W, H);
  const rng = makeRng(childSeed(seed >>> 0, 0x5fed));
  const n = Math.floor(W * H * 0.006);
  for (let i = 0; i < n; i++) {
    const x = (rng() * W) | 0;
    const y = (rng() * H) | 0;
    const t = rng();
    const a = (0.1 + 0.4 * rng()).toFixed(3);
    const c = t > 0.85 ? THEME.star1 : t > 0.6 ? THEME.star2 : THEME.star3;
    ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a})`;
    ctx.fillRect(x, y, 1, 1);
  }
}

function rgba(c, a) {
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

/**
 * Draw the schematic skeleton (backdrop + band wash + spine + body sprites).
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} bundle - from getSchematicBundle
 * @param {object} view - from fitView
 * @param {number} W
 * @param {number} H
 */
export function drawSchematic(ctx, bundle, view, W, H) {
  const { layout, sprites } = bundle;
  ctx.imageSmoothingEnabled = false;

  drawBackdrop(ctx, W, H, bundle.sys.seed);

  // ── habitable-band wash (behind the spine) ──
  const yTop = view.toY(layout.bounds.minY);
  const yBot = view.toY(layout.bounds.maxY);
  for (const band of layout.bands) {
    const x0 = view.toX(band.xFrom);
    const x1 = view.toX(band.xTo);
    const col = THEME.band[band.kind] || THEME.band.hostile;
    // soft vertical wash, brighter toward the spine line
    const ySpine = view.toY(layout.spine.y);
    const g = ctx.createLinearGradient(0, yTop, 0, yBot);
    g.addColorStop(0, rgba(col, THEME.bandAlpha * 0.4));
    g.addColorStop(
      Math.max(0, Math.min(1, (ySpine - yTop) / Math.max(1, yBot - yTop))),
      rgba(col, THEME.bandAlpha),
    );
    g.addColorStop(1, rgba(col, THEME.bandAlpha * 0.4));
    ctx.fillStyle = g;
    ctx.fillRect(Math.round(x0), Math.round(yTop), Math.ceil(x1 - x0), Math.ceil(yBot - yTop));
    // boundary sliver
    ctx.fillStyle = rgba(col, THEME.bandEdgeAlpha);
    ctx.fillRect(Math.round(x1) - 1, Math.round(yTop), 1, Math.ceil(yBot - yTop));
  }

  // ── spine line ──
  const sy = Math.round(view.toY(layout.spine.y));
  const sx0 = Math.round(view.toX(layout.spine.xFrom));
  const sx1 = Math.round(view.toX(layout.spine.xTo));
  ctx.fillStyle = THEME.spine;
  ctx.fillRect(sx0, sy, sx1 - sx0, 1);
  ctx.fillStyle = THEME.spineCore;
  ctx.fillRect(sx0, sy, sx1 - sx0, 1); // (core overlays; subtle for now, glow in Piece 8)

  // ── body sprites at nodes (scaled from native, integer-snapped) ──
  const drawBody = (sprite, wx, wy, r) => {
    if (!sprite || !sprite.canvas) return;
    const d = Math.max(2, Math.round(2 * r * view.zoom));
    const x = Math.round(view.toX(wx) - d / 2);
    const y = Math.round(view.toY(wy) - d / 2);
    ctx.drawImage(sprite.canvas, x, y, d, d);
  };

  // planets first, star last (star is brightest, sits at the left edge)
  for (const n of layout.nodes) drawBody(sprites.get(n.id), n.x, n.y, n.r);
  drawBody(sprites.get('star'), layout.star.x, layout.star.y, layout.star.r);
}
