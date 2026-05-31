// ─────────────────────────────────────────────────────────────
// System schematic renderer (Stargrim) — the left-to-right schematic
//
// Paints the schematic into a canvas: deep-void backdrop, habitable-band wash
// (the survival layer), orbital spine, real renderBody celestial sprites at their
// layout nodes (star, planets, moons, station, gate), labels, and the selection
// focus ring + survival info panel.
//
// drawSchematic + getSchematicBundle run in the browser (renderBody needs a real
// canvas). fitView / hitTest / describeBody are pure + harness-tested. See
// docs/bible/02-Roadmap/System Schematic Arc.md (Pieces 3-6).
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
import { classifyOrbit } from '../ecosystem.js';
import { drawText, measureText, CELL_H } from '../../ui/pixelText.js';

export const THEME = {
  void: '#04060d',
  star1: [255, 232, 196],
  star2: [200, 214, 255],
  star3: [228, 232, 245],
  spine: 'rgba(140,180,230,0.55)',
  spineCore: 'rgba(210,230,255,0.95)',
  spineGlow: [150, 190, 240], // soft bloom colour around the lit line
  // holographic finish (Piece 8) — all STATIC (no per-frame animation, so the
  // prototype's rAF loop still idles at rest; mobile-efficient by design)
  vignette: 'rgba(2,4,9,0.55)', // darkens the void edges (projection containment)
  scanline: 'rgba(120,150,200,0.035)', // faint every-other-row hologram texture
  // habitable-band wash (kind -> rgb), painted at low alpha behind the spine
  band: {
    scorched: [196, 84, 52],
    habitable: [78, 196, 120],
    frozen: [110, 156, 220],
    hostile: [170, 96, 220],
  },
  bandAlpha: 0.1,
  bandEdgeAlpha: 0.22, // a brighter sliver at each zone boundary
  belt: [156, 142, 120], // asteroid-field specks (rocky tan-grey)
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
  // selection focus ring + info panel
  focus: 'rgba(224,234,250,0.9)',
  panelBg: 'rgba(8,12,22,0.92)',
  panelBorder: 'rgba(60,84,128,0.85)',
  panelAccent: 'rgba(140,180,230,0.9)',
  panelKey: 'rgba(120,150,186,0.85)',
  panelVal: 'rgba(224,234,250,0.96)',
  panelNote: 'rgba(132,156,190,0.8)',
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
  // layout opts are a cold tuning path; only the default layout is cached (the
  // cache keys on seed alone, so caching a custom layout would be returned for
  // later default calls — and vice-versa).
  const useCache = !opts.layout || Object.keys(opts.layout).length === 0;
  if (useCache) {
    const hit = _bundleCache.get(key);
    if (hit) return hit;
  }
  const sys = generateSystem(key);
  const layout = layoutSystem(sys, opts.layout || {});
  const sprites = new Map();

  // renderBody (via renderLitBody) returns a SHARED module-level canvas that the
  // NEXT renderBody call overwrites — so each frame must be copied into its own
  // canvas immediately (also why sprites collapsed to the last body before).
  const snapshotCanvas = (r) => {
    if (!r || !r.canvas) return null;
    const c = document.createElement('canvas');
    c.width = r.canvas.width;
    c.height = r.canvas.height;
    c.getContext('2d').drawImage(r.canvas, 0, 0);
    return c;
  };

  // Bake a ROTATION FILMSTRIP for a body: render `frames` evenly-spaced rotations
  // ONCE here (build-time, cached per system) so runtime just blits a cached
  // frame — no per-frame sphere math (mobile-safe). The renderers already scroll
  // the surface in longitude via `rotation`; we sample one full turn. Returns
  // { frames:[canvas], N, surfaceR }. Emissive bodies (star/station) still bake a
  // strip so they animate consistently with the rest.
  const ROT_FRAMES = 12;
  const bakeStrip = (specBase) => {
    const frames = [];
    let N = 0;
    let surfaceR = 0;
    for (let f = 0; f < ROT_FRAMES; f++) {
      const rotation = (f / ROT_FRAMES) * Math.PI * 2;
      const r = renderBody({ ...specBase, rotation });
      const c = snapshotCanvas(r);
      if (!c) return null;
      frames.push(c);
      N = r.N;
      surfaceR = r.surfaceR;
    }
    return { frames, N, surfaceR };
  };

  // star (emissive corona — rotation scrolls its surface noise)
  const star = bakeStrip({ type: 'star', classId: layout.star.classId, seed: key });
  if (star) sprites.set('star', star);

  // planet sprites (lit near-frontally so type colour reads — see SCHEMATIC_LIGHT)
  for (const n of layout.nodes) {
    const r = bakeStrip({
      type: 'planet',
      planetType: n.planetType,
      seed: n.seed,
      lightAngle: STAR_LIGHT_ANGLE,
      tuning: schematicTuning(n.planetType),
    });
    if (r) sprites.set(n.id, r);
    // moon sprites (rocky, lit toward the star)
    for (const m of n.moons) {
      const mr = bakeStrip({
        type: 'moon',
        seed: m.seed,
        lightAngle: STAR_LIGHT_ANGLE,
      });
      if (mr) sprites.set(m.id, mr);
    }
  }

  // station sprite (emissive panels)
  if (layout.station) {
    const sr = bakeStrip({ type: 'station', seed: layout.station.seed });
    if (sr) sprites.set(layout.station.id, sr);
  }

  // stargate sprite
  if (layout.gate) {
    const gr = bakeStrip({ type: 'stargate', seed: layout.gate.seed });
    if (gr) sprites.set(layout.gate.id, gr);
  }

  const b = { sys, layout, sprites };
  if (useCache) {
    _bundleCache.set(key, b);
    if (_bundleCache.size > 16) _bundleCache.delete(_bundleCache.keys().next().value);
  }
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

/**
 * The horizontal pan limit (screen px) for a left-anchored view: pan ranges from
 * minPan (system's right edge at the viewport right) to 0 (left edge at pad).
 * @returns {{ minPan: number, maxPan: number }}
 */
export function panLimitsX(bounds, W, zoom, opts = {}) {
  const edgePad = opts.edgePad != null ? opts.edgePad : 16;
  const contentW = bounds.w * zoom;
  return { minPan: Math.min(0, W - contentW - edgePad), maxPan: 0 };
}

/** Clamp a horizontal pan to its limits. */
export function clampPanX(panPx, bounds, W, zoom, opts = {}) {
  const { minPan, maxPan } = panLimitsX(bounds, W, zoom, opts);
  return panPx > maxPan ? maxPan : panPx < minPan ? minPan : panPx;
}

/**
 * The pan offset (screen px) that places a body's x at `focusFrac` of the width,
 * clamped to the pan limits. Used to ease a tapped body toward a focal point.
 * Mirrors fitView's left-anchor transform: toX(wx) = pad - minX*zoom + pan + wx*zoom.
 * @param {Record<string, any>} [opts] pan options: opts.focusFrac 0..1 (default 0.5 = centred), opts.pad (default 8)
 */
export function focusPanX(bounds, bodyX, W, zoom, opts = {}) {
  const pad = opts.pad != null ? opts.pad : 8;
  const focusFrac = opts.focusFrac != null ? opts.focusFrac : 0.5;
  const target = focusFrac * W - pad + bounds.minX * zoom - bodyX * zoom;
  return clampPanX(target, bounds, W, zoom, opts);
}

/**
 * Find the body under a screen point (px, py). Pure given the layout + view.
 * Tests every drawn body (star, planets, moons, station, gate) and returns the
 * closest hit within a forgiving touch radius, or null. Moons/stations get a
 * minimum touch radius so tiny targets stay tappable on a phone.
 * @returns {object|null} the layout body (with its `kind`), or null
 */
export function hitTest(layout, view, px, py, opts = {}) {
  const touchPad = opts.touchPad != null ? opts.touchPad : 8; // extra screen px
  const minTouch = opts.minTouch != null ? opts.minTouch : 14; // min tap radius (screen px)
  let best = null;
  let bestD = Infinity;
  const consider = (body) => {
    if (!body) return;
    const cx = view.toX(body.x);
    const cy = view.toY(body.y);
    const rScreen = Math.max(minTouch, body.r * view.zoom + touchPad);
    const d = Math.hypot(px - cx, py - cy);
    if (d <= rScreen && d < bestD) {
      bestD = d;
      best = body;
    }
  };
  for (const n of layout.nodes) {
    consider(n);
    for (const m of n.moons) consider(m);
  }
  consider(layout.station);
  consider(layout.gate);
  consider(layout.star);
  // belt: a horizontal span on the spine (not a point) — hit if the tap is within
  // its x-span (padded) and within a vertical touch band of the spine. A planet
  // whose centre is nearer still wins (bestD comparison).
  if (layout.belt) {
    const bx0 = view.toX(layout.belt.xFrom) - touchPad;
    const bx1 = view.toX(layout.belt.xTo) + touchPad;
    const by = view.toY(layout.belt.y);
    if (px >= bx0 && px <= bx1 && Math.abs(py - by) <= minTouch) {
      const d = Math.abs(py - by);
      if (d < bestD) {
        bestD = d;
        best = layout.belt;
      }
    }
  }
  return best;
}

// thermal-zone verdicts — the survival read (the instrument's whole point)
const ZONE_VERDICT = {
  scorched: { label: 'SCORCHED ZONE', note: 'Lethal heat. Hostile to landing.' },
  habitable: { label: 'HABITABLE ZONE', note: 'Temperate band. Best survival odds.' },
  frozen: { label: 'FROZEN ZONE', note: 'Deep cold. Exposure-critical.' },
  hostile: { label: 'HOSTILE SYSTEM', note: 'No survivable band.' },
};

/**
 * Build a structured survival readout for a selected body. Pure: derives from
 * the layout body + system (the renderer/UI formats it). The thermal verdict
 * comes from the star's habitable band, NOT the body's type — a scorched world
 * in the frozen zone still reports FROZEN ZONE (where it sits), so the readout
 * answers "can I survive approaching this?" not "what rock is it?".
 * @returns {{ title, kind, rows: Array<{k,v,accent?}>, note?, zone? }|null}
 */
export function describeBody(body, layout, sys) {
  if (!body) return null;
  const rows = [];
  let note;
  const starClass = (sys.center || sys.star || {}).class;

  if (body.kind === 'star') {
    rows.push({ k: 'CLASS', v: starClassName(body.classId) });
    rows.push({ k: 'BODIES', v: String(layout.nodes.length) });
    note = 'System primary. Anchor of the orbital line.';
    return { title: body.name || 'STAR', kind: 'star', rows, note };
  }

  if (body.kind === 'planet') {
    const zone = classifyOrbit(body.orbitRadius, starClass, layout.refRadius);
    const verdict = ZONE_VERDICT[zone] || ZONE_VERDICT.hostile;
    rows.push({
      k: 'TYPE',
      v: (body.typeName || body.planetType || '').toUpperCase(),
      accent: zone,
    });
    rows.push({ k: 'ORBIT', v: body.auText });
    rows.push({ k: 'ZONE', v: verdict.label, accent: zone });
    const sats = [];
    if (body.stationId) sats.push('1 station');
    if (body.moons && body.moons.length)
      sats.push(`${body.moons.length} moon${body.moons.length > 1 ? 's' : ''}`);
    if (sats.length) rows.push({ k: 'ORBITERS', v: sats.join(', ') });
    return { title: body.name, kind: 'planet', rows, note: verdict.note, zone };
  }

  if (body.kind === 'moon') {
    const parent = layout.nodes.find((n) => n.id === body.parentId);
    rows.push({ k: 'TYPE', v: 'MOON' });
    if (parent) rows.push({ k: 'ORBITS', v: parent.name });
    note = 'Natural satellite.';
    return { title: body.name, kind: 'moon', rows, note };
  }

  if (body.kind === 'station') {
    const parent = layout.nodes.find((n) => n.id === body.parentId);
    rows.push({ k: 'TYPE', v: 'STATION' });
    if (parent) rows.push({ k: 'ORBITS', v: parent.name });
    note = 'Docking + resupply. Safe harbour.';
    return { title: body.name, kind: 'station', rows, note };
  }

  if (body.kind === 'stargate') {
    rows.push({ k: 'TYPE', v: 'STARGATE' });
    rows.push({ k: 'FUNCTION', v: 'SYSTEM EXIT' });
    note = 'Jump link to the next system.';
    return { title: body.name || 'STARGATE', kind: 'stargate', rows, note };
  }

  if (body.kind === 'belt') {
    rows.push({ k: 'TYPE', v: 'ASTEROID BELT' });
    if (body.auText) rows.push({ k: 'ORBIT', v: body.auText });
    note = 'Mineable debris field. Cover and resources.';
    return { title: body.name || 'Asteroid Belt', kind: 'belt', rows, note };
  }

  return { title: body.name || '—', kind: body.kind, rows, note };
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
  // vignette — darken the edges so the projection reads as contained
  const vg = ctx.createRadialGradient(
    W / 2,
    H / 2,
    Math.min(W, H) * 0.25,
    W / 2,
    H / 2,
    Math.max(W, H) * 0.62,
  );
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, THEME.vignette);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

// faint every-other-row hologram texture, drawn as a final overlay
function drawScanlines(ctx, W, H) {
  ctx.fillStyle = THEME.scanline;
  for (let y = 0; y < H; y += 2) ctx.fillRect(0, y, W, 1);
}

// the asteroid belt — a seeded speckle field across the belt's span, centred on
// the spine. Scatter is generated in LAYOUT space then transformed, so the
// asteroids stay fixed in the world and just pan with the view (no per-frame
// reshuffle / shimmer). Seeded off the system so it's stable run-to-run.
function drawBelt(ctx, belt, view, seed) {
  const wLayout = belt.xTo - belt.xFrom;
  if (wLayout <= 0) return;
  const rng = makeRng(childSeed(seed >>> 0, 0xbe17));
  const count = Math.max(10, Math.floor(wLayout * 1.3));
  const halfH = 5; // layout-unit vertical spread around the spine
  for (let i = 0; i < count; i++) {
    const lx = belt.xFrom + rng() * wLayout;
    const ly = belt.y + (rng() - rng()) * halfH; // clustered toward the spine
    const a = (0.25 + 0.5 * rng()).toFixed(3);
    ctx.fillStyle = rgba(THEME.belt, a);
    ctx.fillRect(Math.round(view.toX(lx)), Math.round(view.toY(ly)), 1, 1);
  }
}

function rgba(c, a) {
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

/**
 * Draw the schematic (backdrop + band wash + spine + bodies + labels), plus the
 * selection focus ring and survival info panel when a body is selected.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} bundle - from getSchematicBundle
 * @param {object} view - from fitView
 * @param {number} W
 * @param {number} H
 * @param {object} [opts] - { selectedId } id of the focused body
 */
export function drawSchematic(ctx, bundle, view, W, H, opts = {}) {
  const { layout, sprites } = bundle;
  const selectedId = opts.selectedId || null;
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

  // ── spine line (holographic: soft glow falloff + bright core) ──
  const sy = Math.round(view.toY(layout.spine.y));
  const sx0 = Math.round(view.toX(layout.spine.xFrom));
  const sx1 = Math.round(view.toX(layout.spine.xTo));
  const sw = sx1 - sx0;
  // glow: a few rows above/below at decreasing alpha (bloom around the line)
  for (let g = 3; g >= 1; g--) {
    const a = 0.06 * g;
    ctx.fillStyle = rgba(THEME.spineGlow, a);
    ctx.fillRect(sx0, sy - g, sw, 1);
    ctx.fillRect(sx0, sy + g, sw, 1);
  }
  ctx.fillStyle = THEME.spine;
  ctx.fillRect(sx0, sy - 1, sw, 3); // base body of the line
  ctx.fillStyle = THEME.spineCore;
  ctx.fillRect(sx0, sy, sw, 1); // bright core

  // ── asteroid belt (speckle field on the spine, between its bracketing planets) ──
  if (layout.belt) drawBelt(ctx, layout.belt, view, bundle.sys.seed);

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
  // Each body owns a baked rotation filmstrip; pick the frame from elapsed time.
  // A gentle base rate, nudged per body by its seed so they aren't lockstep (the
  // schematic isn't simulating real orbital periods — this just reads alive).
  const time = opts.time || 0;
  const ROT_RATE = 0.04; // turns per second (slow, calm)
  const frameFor = (sprite, seedish) => {
    if (!sprite || !sprite.frames || !sprite.frames.length) return null;
    const n = sprite.frames.length;
    const rate = ROT_RATE * (0.8 + 0.4 * (((seedish >>> 0) % 100) / 100)); // 0.8x–1.2x
    const idx = Math.floor(((time * rate) % 1) * n + n) % n;
    return sprite.frames[idx];
  };
  const drawBody = (sprite, wx, wy, r, seedish) => {
    const frame = frameFor(sprite, seedish);
    if (!frame) return;
    const d = Math.max(2, Math.round(2 * r * view.zoom));
    const x = Math.round(view.toX(wx) - d / 2);
    const y = Math.round(view.toY(wy) - d / 2);
    ctx.drawImage(frame, x, y, d, d);
  };

  // planets first, star last (star is brightest, sits at the left edge)
  for (const n of layout.nodes) {
    drawBody(sprites.get(n.id), n.x, n.y, n.r, n.seed);
    for (const m of n.moons) drawBody(sprites.get(m.id), m.x, m.y, m.r, m.seed);
  }
  if (layout.station)
    drawBody(
      sprites.get(layout.station.id),
      layout.station.x,
      layout.station.y,
      layout.station.r,
      layout.station.seed,
    );
  if (layout.gate)
    drawBody(
      sprites.get(layout.gate.id),
      layout.gate.x,
      layout.gate.y,
      layout.gate.r,
      layout.gate.seed,
    );
  drawBody(sprites.get('star'), layout.star.x, layout.star.y, layout.star.r, bundle.sys.seed);

  // ── selection focus ring (under labels, over bodies) ──
  if (selectedId) {
    const sel = findBodyById(layout, selectedId);
    if (sel) drawFocusRing(ctx, view, sel);
  }

  // ── labels (Piece 4) ──
  drawLabels(ctx, layout, view, W);

  // ── survival info panel (Piece 6) ──
  if (selectedId) {
    const sel = findBodyById(layout, selectedId);
    const readout = describeBody(sel, layout, bundle.sys);
    if (readout) drawInfoPanel(ctx, readout, W, H);
  }

  // ── holographic scanline overlay (Piece 8), last ──
  drawScanlines(ctx, W, H);
}

/** Find any body (star/planet/moon/station/gate) by id. */
export function findBodyById(layout, id) {
  if (!id) return null;
  if (layout.star && layout.star.id === id) return layout.star;
  if (layout.gate && layout.gate.id === id) return layout.gate;
  if (layout.station && layout.station.id === id) return layout.station;
  if (layout.belt && layout.belt.id === id) return layout.belt;
  for (const n of layout.nodes) {
    if (n.id === id) return n;
    for (const m of n.moons) if (m.id === id) return m;
  }
  return null;
}

// a static ED-style reticle around the selected body: a soft glow halo, a thin
// ring, four corner brackets, and cardinal ticks. Static (no per-frame anim) to
// keep the prototype/shell idle at rest — the selection reads clearly without it.
function drawFocusRing(ctx, view, body) {
  // a belt is a span, not a point — bracket its extent on the spine
  if (body.kind === 'belt') {
    const x0 = Math.round(view.toX(body.xFrom));
    const x1 = Math.round(view.toX(body.xTo));
    const cy = Math.round(view.toY(body.y));
    const h = 7; // half-height of the bracket band
    ctx.fillStyle = THEME.focus;
    // left + right vertical brackets with short inward feet
    for (const x of [x0, x1]) {
      ctx.fillRect(x, cy - h, 1, h * 2);
      const dir = x === x0 ? 1 : -1;
      ctx.fillRect(x, cy - h, dir * 3, 1);
      ctx.fillRect(x, cy + h - 1, dir * 3, 1);
    }
    // faint glow on the brackets
    ctx.fillStyle = rgba(THEME.spineGlow, 0.25);
    ctx.fillRect(x0 - 1, cy - h - 1, 1, h * 2 + 2);
    ctx.fillRect(x1 + 1, cy - h - 1, 1, h * 2 + 2);
    return;
  }

  const cx = Math.round(view.toX(body.x));
  const cy = Math.round(view.toY(body.y));
  const r = Math.round(Math.max(body.r * view.zoom, 6)) + 4;

  // soft glow halo (two faint rings just outside)
  ctx.strokeStyle = rgba(THEME.spineGlow, 0.18);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx + 0.5, cy + 0.5, r + 2, 0, Math.PI * 2);
  ctx.stroke();
  // crisp ring
  ctx.strokeStyle = THEME.focus;
  ctx.beginPath();
  ctx.arc(cx + 0.5, cy + 0.5, r, 0, Math.PI * 2);
  ctx.stroke();

  // four corner brackets just outside the ring (reticle feel)
  const o = r + 3; // bracket offset from centre
  const len = 4;
  ctx.fillStyle = THEME.focus;
  const corner = (sx, sy) => {
    ctx.fillRect(cx + sx * o, cy + sy * o, sx > 0 ? -len : len, 1);
    ctx.fillRect(cx + sx * o, cy + sy * o, 1, sy > 0 ? -len : len);
  };
  corner(-1, -1);
  corner(1, -1);
  corner(-1, 1);
  corner(1, 1);
}

// map a thermal zone to its accent colour (shared by labels + panel)
function zoneAccent(zone) {
  if (!zone) return THEME.panelAccent;
  const key =
    zone === 'habitable'
      ? 'temperate'
      : zone === 'frozen'
        ? 'ice'
        : zone === 'scorched'
          ? 'scorched'
          : 'barren';
  return THEME.typeAccent[key] || THEME.panelAccent;
}

// the survival info panel — a full-width bottom sheet (mobile-first) in the void
// palette, with the pixel font. The accent top edge keys off the body's thermal
// zone. Sits flush to the bottom edge like a sheet.
function drawInfoPanel(ctx, readout, W, H) {
  const s = 1;
  const pad = 7;
  const lineH = CELL_H + 3;
  const titleScale = 1;
  const valX = W - pad; // right-aligned value edge

  // decide per row: does "KEY ... VALUE" fit on one line, or must it stack?
  // (on a narrow phone a long value collides with the key — stack that row)
  const rowMeta = readout.rows.map((row) => {
    const kw = measureText(row.k, { scale: s }).w;
    const vw = measureText(String(row.v), { scale: s }).w;
    const fits = pad + kw + 6 + vw <= W - pad; // 6px min gap between key and value
    return { row, fits };
  });

  const rowsH = rowMeta.reduce((h, m) => h + (m.fits ? lineH : lineH * 2), 0);
  const noteH = readout.note ? lineH + 2 : 0;
  const panelH = pad + (CELL_H + 4) + rowsH + noteH + pad;
  const panelW = W;
  const px = 0;
  const py = H - panelH; // flush to the bottom edge (sheet)

  // sheet body + top hairline + accent edge
  ctx.fillStyle = THEME.panelBg;
  ctx.fillRect(px, py, panelW, panelH);
  ctx.strokeStyle = THEME.panelBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px + 0.5, py + 0.5);
  ctx.lineTo(px + panelW - 0.5, py + 0.5);
  ctx.stroke();
  ctx.fillStyle = zoneAccent(readout.zone);
  ctx.fillRect(px, py, panelW, 1);

  // title
  let y = py + pad;
  drawText(ctx, readout.title, px + pad, y, {
    scale: titleScale,
    color: THEME.labelName,
    baseline: 'top',
  });
  y += CELL_H + 4;

  // rows: key (dim) left, value (bright/accent) right-aligned — or stacked when
  // they don't fit (key line, then value right-aligned on the next line).
  for (const { row, fits } of rowMeta) {
    const vColor = row.accent ? zoneAccent(row.accent) : THEME.panelVal;
    drawText(ctx, row.k, px + pad, y, { scale: s, color: THEME.panelKey, baseline: 'top' });
    if (fits) {
      drawText(ctx, String(row.v), valX, y, {
        scale: s,
        color: vColor,
        align: 'right',
        baseline: 'top',
      });
      y += lineH;
    } else {
      y += lineH;
      drawText(ctx, String(row.v), valX, y, {
        scale: s,
        color: vColor,
        align: 'right',
        baseline: 'top',
      });
      y += lineH;
    }
  }

  // note (one line, dim)
  if (readout.note) {
    y += 2;
    drawText(ctx, readout.note, px + pad, y, { scale: s, color: THEME.panelNote, baseline: 'top' });
  }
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
