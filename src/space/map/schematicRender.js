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
import { drawText, CELL_H } from '../../ui/pixelText.js';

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
  // labels (Piece 4): mixed-case names brightest, uppercase type tinted by
  // accent, distance dimmest — ED grammar, restrained.
  labelName: 'rgba(224,234,250,0.96)',
  labelDist: 'rgba(120,150,186,0.82)',
  labelStar: 'rgba(242,212,150,0.92)',
  typeAccent: {
    scorched: 'rgba(255,150,92,0.92)',
    temperate: 'rgba(120,212,150,0.92)',
    ice: 'rgba(152,202,236,0.92)',
    barren: 'rgba(182,184,196,0.9)',
    gas_giant: 'rgba(226,190,132,0.92)',
  },
  labelTypeDefault: 'rgba(160,190,215,0.88)',
  labelMoon: 'rgba(150,166,196,0.78)',
  labelStation: 'rgba(150,224,184,0.9)', // stations read teal/green (docking, safe harbour)
  labelGate: 'rgba(150,224,184,0.92)',
  labelGateType: 'rgba(120,200,170,0.82)',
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
    // moon sprites (rocky, lit toward the star)
    for (const m of n.moons) {
      const mr = renderBody({
        type: 'moon',
        seed: m.seed,
        rotation: 0,
        lightAngle: STAR_LIGHT_ANGLE,
      });
      if (mr) sprites.set(m.id, mr);
    }
  }

  // station sprite (emissive panels — no lightAngle dependence)
  if (layout.station) {
    const sr = renderBody({ type: 'station', seed: layout.station.seed, rotation: 0 });
    if (sr) sprites.set(layout.station.id, sr);
  }

  // stargate sprite
  if (layout.gate) {
    const gr = renderBody({ type: 'stargate', seed: layout.gate.seed, rotation: 0 });
    if (gr) sprites.set(layout.gate.id, gr);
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

  // ── branch stems (moon sub-columns below, station above) ──
  ctx.fillStyle = THEME.spine;
  for (const n of layout.nodes) {
    const bx = Math.round(view.toX(n.x));
    for (const m of n.moons) {
      const y0 = Math.round(view.toY(m.stemFromY));
      const y1 = Math.round(view.toY(m.stemToY));
      ctx.fillRect(bx, y0, 1, Math.max(1, y1 - y0));
    }
  }
  if (layout.station) {
    const bx = Math.round(view.toX(layout.station.x));
    const y0 = Math.round(view.toY(layout.station.stemFromY)); // parent bottom (higher on screen)
    const y1 = Math.round(view.toY(layout.station.stemToY)); // station top (lower on screen)
    ctx.fillRect(bx, y0, 1, Math.max(1, y1 - y0));
  }

  // ── body sprites at nodes (scaled from native, integer-snapped) ──
  const drawBody = (sprite, wx, wy, r) => {
    if (!sprite || !sprite.canvas) return;
    const d = Math.max(2, Math.round(2 * r * view.zoom));
    const x = Math.round(view.toX(wx) - d / 2);
    const y = Math.round(view.toY(wy) - d / 2);
    ctx.drawImage(sprite.canvas, x, y, d, d);
  };

  // planets first, star last (star is brightest, sits at the left edge)
  for (const n of layout.nodes) {
    drawBody(sprites.get(n.id), n.x, n.y, n.r);
    for (const m of n.moons) drawBody(sprites.get(m.id), m.x, m.y, m.r);
  }
  if (layout.station)
    drawBody(sprites.get(layout.station.id), layout.station.x, layout.station.y, layout.station.r);
  if (layout.gate)
    drawBody(sprites.get(layout.gate.id), layout.gate.x, layout.gate.y, layout.gate.r);
  drawBody(sprites.get('star'), layout.star.x, layout.star.y, layout.star.r);

  // ── labels (Piece 4) ──
  drawLabels(ctx, layout, view, W);
}

const LABEL_SCALE = 1;

function starClassName(classId) {
  return (classId || 'star').replace(/_/g, ' ').toUpperCase();
}

/**
 * Draw name / type / distance label stacks above each body, in the pixel font.
 * Planet labels share aligned rows (clearing the largest planet) so a row of
 * planets scans cleanly; the star carries the system name + class.
 */
function drawLabels(ctx, layout, view, W) {
  const s = LABEL_SCALE;
  const lineH = (CELL_H + 2) * s; // glyph cell + gap
  const gap = 5;
  const ySpine = view.toY(layout.spine.y);

  // aligned planet rows (cleared above the largest planet)
  let maxR = 0;
  for (const n of layout.nodes) maxR = Math.max(maxR, n.r);
  let distY = Math.round(ySpine - maxR * view.zoom - gap - lineH);
  let typeY = distY - lineH;
  let nameY = typeY - lineH;
  // clamp the stack so the top name never clips off the canvas
  if (nameY < 2) {
    const shift = 2 - nameY;
    nameY += shift;
    typeY += shift;
    distY += shift;
  }

  for (const n of layout.nodes) {
    const cx = view.toX(n.x);
    if (cx < -40 || cx > W + 40) continue; // skip well off-screen
    drawText(ctx, n.name, cx, nameY, {
      scale: s,
      color: THEME.labelName,
      align: 'center',
      baseline: 'top',
    });
    drawText(ctx, (n.typeName || '').toUpperCase(), cx, typeY, {
      scale: s,
      color: THEME.typeAccent[n.planetType] || THEME.labelTypeDefault,
      align: 'center',
      baseline: 'top',
    });
    drawText(ctx, n.auText, cx, distY, {
      scale: s,
      color: THEME.labelDist,
      align: 'center',
      baseline: 'top',
    });
    // moon names, tucked just under each moon
    for (const m of n.moons) {
      const mx = view.toX(m.x);
      const my = Math.round(view.toY(m.y) + m.r * view.zoom + 2);
      drawText(ctx, m.name, mx, my, {
        scale: s,
        color: THEME.labelMoon,
        align: 'center',
        baseline: 'top',
      });
    }
  }

  // star label (system name + class), cleared above the star
  const sx = view.toX(layout.star.x);
  if (sx > -60 && sx < W + 60) {
    let sClassY = Math.round(ySpine - layout.star.r * view.zoom - gap - lineH);
    let sNameY = sClassY - lineH;
    if (sNameY < 2) {
      const shift = 2 - sNameY;
      sNameY += shift;
      sClassY += shift;
    }
    drawText(ctx, layout.star.name || 'STAR', sx, sNameY, {
      scale: s,
      color: THEME.labelName,
      align: 'center',
      baseline: 'top',
    });
    drawText(ctx, starClassName(layout.star.classId), sx, sClassY, {
      scale: s,
      color: THEME.labelStar,
      align: 'center',
      baseline: 'top',
    });
  }

  // station name, tucked just under its sprite (like a moon label, but teal)
  if (layout.station) {
    const stx = view.toX(layout.station.x);
    if (stx > -40 && stx < W + 40) {
      const sty = Math.round(view.toY(layout.station.y) + layout.station.r * view.zoom + 2);
      drawText(ctx, layout.station.name, stx, sty, {
        scale: s,
        color: THEME.labelStation,
        align: 'center',
        baseline: 'top',
      });
    }
  }

  // gate label (name + STARGATE tag), above the terminus
  if (layout.gate) {
    const gx = view.toX(layout.gate.x);
    if (gx > -60 && gx < W + 60) {
      let gTypeY = Math.round(ySpine - layout.gate.r * view.zoom - gap - lineH);
      let gNameY = gTypeY - lineH;
      if (gNameY < 2) {
        const shift = 2 - gNameY;
        gNameY += shift;
        gTypeY += shift;
      }
      drawText(ctx, layout.gate.name || 'GATE', gx, gNameY, {
        scale: s,
        color: THEME.labelGate,
        align: 'center',
        baseline: 'top',
      });
      drawText(ctx, 'STARGATE', gx, gTypeY, {
        scale: s,
        color: THEME.labelGateType,
        align: 'center',
        baseline: 'top',
      });
    }
  }
}
