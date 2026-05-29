// ─────────────────────────────────────────────────────────────────
// Procedural Ship System - public entry.
//
// A ship is described by a ShipSpec (plain data). generateShip() turns
// it into baked sprite payloads (side + rear + front) for a renderer.
//
//   import { generateShip, defaultShipSpec } from './src/sprite/ship/index.js';
//   const ship = generateShip(defaultShipSpec());
//   // ship.rear.runs / ship.side.runs  -> draw with the rig run renderer
//
// ShipSpec schema (every field has a sane default via sanitizeSpec):
//   hull:    { length, beam, noseTaper(0..1), tailTaper(0..1),
//              profile: 'spindle'|'wedge'|'slab' }
//   cockpit: { size, posT(0..1 toward nose), tint(GLASS key),
//              style: 'bubble'|'slit' }
//   engines: { count(1..3), size, glow(GLOW key), intensity(0..1),
//              spread(0..1), style: 'single'|'twin'|'triple'|'none' }
//   wings:   { span, sweep(-1..1), rootT(0..1),
//              style: 'delta'|'straight'|'forked'|'none' }
//   greebles:{ density(0..1), seed }
//   palette: { hull(HULL key), accent(ACCENT key) }
// ─────────────────────────────────────────────────────────────────

import { makeShipPalette, HULL_RAMPS, ACCENT_RAMPS, GLASS_RAMPS, GLOW_RAMPS } from './palette.js';
import { computeLayout, clamp, clamp01 } from './anatomy.js';
import { composeShipSide, composeShipRear, composeShipFront } from './compose.js';
import { bakeView } from './bake.js';
import { FRAMES } from './modules.js';

const VIEW_COMPOSERS = {
  side: composeShipSide,
  rear: composeShipRear,
  front: composeShipFront,
};

/** Build the runtime palette from a sanitized spec (glass tint comes
 *  from the cockpit, glow from the engines). */
function paletteFor(spec) {
  return makeShipPalette({
    hull: spec.palette.hull,
    accent: spec.palette.accent,
    glass: spec.cockpit.tint,
    glow: spec.engines.glow,
  });
}

const PROFILES = ['spindle', 'wedge', 'slab'];
const WING_STYLES = ['delta', 'straight', 'forked', 'none'];
const ENGINE_SHAPES = ['bell', 'ring', 'block', 'slot', 'cluster', 'long'];
const ENGINE_ANIMS = ['pulse', 'steady', 'strobe', 'surge', 'ripple'];
const WEAPON_STYLES = ['none', 'cannon', 'laser', 'missile', 'turret'];
const WEAPON_MOUNTS = ['wing', 'nose', 'hull'];

/** A clean, balanced default ship. */
export function defaultShipSpec() {
  return {
    hull: { length: 28, beam: 16, noseTaper: 0.18, tailTaper: 0.68, profile: 'spindle' },
    cockpit: { size: 3, posT: 0.66, tint: 'teal', style: 'bubble' },
    engines: {
      count: 2,
      size: 2,
      glow: 'ionBlue',
      intensity: 0.65,
      spread: 0.7,
      style: 'twin',
      shape: 'bell',
      anim: 'pulse',
    },
    wings: { span: 6, sweep: 0.5, rootT: 0.4, style: 'delta' },
    weapons: { style: 'cannon', mount: 'wing', count: 2, size: 1 },
    greebles: { density: 0.45, seed: 1 },
    palette: { hull: 'gunmetal', accent: 'ion' },
  };
}

/** Pick from a list deterministically by hashing the seed + salt. */
function pick(list, r) {
  return list[Math.floor(clamp01(r) * list.length) % list.length];
}

function rng(seed) {
  let s = (seed | 0) >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967295;
  };
}

/** Generate a coherent random ship from a single integer seed. */
export function randomShipSpec(seed = (Math.random() * 1e9) | 0) {
  const r = rng(seed);
  const hullKeys = Object.keys(HULL_RAMPS);
  const accentKeys = Object.keys(ACCENT_RAMPS);
  const glassKeys = Object.keys(GLASS_RAMPS);
  const glowKeys = Object.keys(GLOW_RAMPS);
  const count = 1 + Math.floor(r() * 3);
  const styleByCount = { 1: 'single', 2: 'twin', 3: 'triple' };
  return {
    hull: {
      length: Math.round(22 + r() * 16),
      beam: Math.round(11 + r() * 12),
      noseTaper: 0.1 + r() * 0.35,
      tailTaper: 0.45 + r() * 0.45,
      profile: pick(PROFILES, r()),
    },
    cockpit: {
      size: 2 + Math.floor(r() * 3),
      posT: 0.5 + r() * 0.3,
      tint: pick(glassKeys, r()),
      style: 'bubble',
    },
    engines: {
      count,
      size: 1 + Math.floor(r() * 3),
      glow: pick(glowKeys, r()),
      intensity: 0.4 + r() * 0.55,
      spread: 0.4 + r() * 0.55,
      style: styleByCount[count],
      shape: pick(ENGINE_SHAPES, r()),
      anim: pick(ENGINE_ANIMS, r()),
    },
    wings: {
      span: 3 + Math.floor(r() * 7),
      sweep: r() * 2 - 1,
      rootT: 0.3 + r() * 0.35,
      style: pick(WING_STYLES, r()),
    },
    weapons: {
      style: pick(WEAPON_STYLES, r()),
      mount: pick(WEAPON_MOUNTS, r()),
      count: Math.floor(r() * 5),
      size: 1 + Math.floor(r() * 3),
    },
    greebles: { density: 0.2 + r() * 0.6, seed: seed ^ 0x1234 },
    palette: { hull: pick(hullKeys, r()), accent: pick(accentKeys, r()) },
  };
}

/** Clamp/fill a partial or untrusted spec into a valid one. */
export function sanitizeSpec(input = {}) {
  const d = defaultShipSpec();
  const s = input;
  const h = s.hull || {};
  const c = s.cockpit || {};
  const e = s.engines || {};
  const w = s.wings || {};
  const g = s.greebles || {};
  const p = s.palette || {};
  const oneOf = (val, list, def) => (list.includes(val) ? val : def);
  const count = clamp(e.count ?? d.engines.count, 1, 3) | 0;
  return {
    hull: {
      length: clamp(Math.round(h.length ?? d.hull.length), 8, 64),
      beam: clamp(Math.round(h.beam ?? d.hull.beam), 4, 40),
      noseTaper: clamp01(h.noseTaper ?? d.hull.noseTaper),
      tailTaper: clamp01(h.tailTaper ?? d.hull.tailTaper),
      profile: oneOf(h.profile, PROFILES, d.hull.profile),
    },
    cockpit: {
      size: clamp(Math.round(c.size ?? d.cockpit.size), 1, 8),
      posT: clamp01(c.posT ?? d.cockpit.posT),
      tint: oneOf(c.tint, Object.keys(GLASS_RAMPS), d.cockpit.tint),
      style: oneOf(c.style, ['bubble', 'slit'], d.cockpit.style),
    },
    engines: {
      count,
      size: clamp(Math.round(e.size ?? d.engines.size), 1, 5),
      glow: oneOf(e.glow, Object.keys(GLOW_RAMPS), d.engines.glow),
      intensity: clamp01(e.intensity ?? d.engines.intensity),
      spread: clamp01(e.spread ?? d.engines.spread),
      style: oneOf(
        e.style,
        ['single', 'twin', 'triple', 'none'],
        { 1: 'single', 2: 'twin', 3: 'triple' }[count],
      ),
      shape: oneOf(e.shape, ENGINE_SHAPES, d.engines.shape),
      anim: oneOf(e.anim, ENGINE_ANIMS, d.engines.anim),
    },
    wings: {
      span: clamp(Math.round(w.span ?? d.wings.span), 0, 20),
      sweep: clamp(w.sweep ?? d.wings.sweep, -1, 1),
      rootT: clamp01(w.rootT ?? d.wings.rootT),
      style: oneOf(w.style, WING_STYLES, d.wings.style),
    },
    weapons: {
      style: oneOf((s.weapons || {}).style, WEAPON_STYLES, d.weapons.style),
      mount: oneOf((s.weapons || {}).mount, WEAPON_MOUNTS, d.weapons.mount),
      count: clamp(Math.round((s.weapons || {}).count ?? d.weapons.count), 0, 4) | 0,
      size: clamp(Math.round((s.weapons || {}).size ?? d.weapons.size), 1, 3),
    },
    greebles: {
      density: clamp01(g.density ?? d.greebles.density),
      seed: (g.seed ?? d.greebles.seed) | 0,
    },
    palette: {
      hull: oneOf(p.hull, Object.keys(HULL_RAMPS), d.palette.hull),
      accent: oneOf(p.accent, Object.keys(ACCENT_RAMPS), d.palette.accent),
    },
  };
}

/**
 * Build baked sprites for every view of a spec (static, phase 0).
 * @param {object} rawSpec ShipSpec (will be sanitized)
 * @returns {{ side, rear, front, spec, layout }}
 */
export function generateShip(rawSpec = defaultShipSpec()) {
  const spec = sanitizeSpec(rawSpec);
  const palette = paletteFor(spec);
  const layout = computeLayout(spec);
  const opts = { phase: 0 };
  return {
    spec,
    layout,
    side: bakeView(composeShipSide(spec, palette, layout, opts), 'side'),
    rear: bakeView(composeShipRear(spec, palette, layout, opts), 'rear'),
    front: bakeView(composeShipFront(spec, palette, layout, opts), 'front'),
  };
}

/**
 * Animation frames for one view (engine boosters loop over phase).
 * @param {object} rawSpec ShipSpec
 * @param {'side'|'rear'|'front'} view
 * @param {number} [n] frame count (default FRAMES)
 * @returns {{ frames: object[], view: string, spec: object }} baked frames
 */
export function generateShipFrames(rawSpec = defaultShipSpec(), view = 'rear', n = FRAMES) {
  const spec = sanitizeSpec(rawSpec);
  const palette = paletteFor(spec);
  const layout = computeLayout(spec);
  const composer = VIEW_COMPOSERS[view] || composeShipRear;
  const frames = [];
  for (let i = 0; i < n; i++) {
    frames.push(bakeView(composer(spec, palette, layout, { phase: i / n }), view));
  }
  return { frames, view, spec };
}

/** Lower-level: composed Grids for every view (for PNG inspection). */
export function generateShipGrids(rawSpec = defaultShipSpec(), opts = {}) {
  const spec = sanitizeSpec(rawSpec);
  const palette = paletteFor(spec);
  const layout = computeLayout(spec);
  return {
    spec,
    layout,
    side: composeShipSide(spec, palette, layout, opts).grid,
    rear: composeShipRear(spec, palette, layout, opts).grid,
    front: composeShipFront(spec, palette, layout, opts).grid,
  };
}

export {
  makeShipPalette,
  HULL_RAMPS,
  ACCENT_RAMPS,
  GLASS_RAMPS,
  GLOW_RAMPS,
  PROFILES,
  WING_STYLES,
  ENGINE_SHAPES,
  ENGINE_ANIMS,
  WEAPON_STYLES,
  WEAPON_MOUNTS,
};
