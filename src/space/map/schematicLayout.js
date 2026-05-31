// ─────────────────────────────────────────────────────────────
// System schematic layout (Stargrim) — pure geometry
//
// Turns a generated system into the left-to-right schematic's geometry: the
// orbital spine, body nodes in orbital order, moon sub-columns, the belt, the
// stargate terminus, and the habitable-band wash zones. Pure + deterministic —
// NO rendering, no canvas, no color (those are the renderer's job, Pieces 3+).
//
// Model (see docs/bible/02-Roadmap/System Schematic Arc.md):
//   - Bodies are EVENLY spaced left->right in orbital order (legible, ED-classic).
//   - A piecewise radius->x map (anchored on star@0 and the gate) lets
//     radius-based things (the band wash, the asteroid belt) land at their true
//     orbital position BETWEEN the evenly-spaced bodies — an honest band over a
//     legible body row.
//   - Body sizes are rank-clamped (never real scale): a gas giant reads bigger
//     than a moon, a star biggest, but nothing fills the screen.
//
// Coordinates are abstract "layout units" (≈ device px at scale 1); the renderer
// applies pan/zoom. Origin at top-left; the spine runs along y = spineY.
// ─────────────────────────────────────────────────────────────

import { habitableBand } from '../ecosystem.js';

export const LAYOUT_DEFAULTS = {
  // spine + horizontal rhythm
  starGapX: 26, // star centre x from the left edge
  firstGapX: 52, // gap from star centre to the first planet node
  pitchX: 64, // x between adjacent planet nodes (even spacing)
  gateGapX: 56, // gap from the last planet node to the gate terminus
  spineY: 70, // y of the spine line (label room sits above)
  // body size clamps (radius in layout units)
  starMinR: 16,
  starMaxR: 26,
  starSizeRef: 70,
  bodyMinR: 6,
  bodyMaxR: 18,
  bodySizeRef: 120,
  moonMinR: 3,
  moonMaxR: 6,
  moonSizeRef: 40,
  beltR: 5,
  beltSpanFrac: 0.34, // belt half-width as a fraction of pitchX (schematic field span)
  gateR: 11,
  stationMinR: 4,
  stationMaxR: 7,
  stationSizeRef: 50,
  // moon sub-column (below the spine)
  moonStem: 12, // gap from parent edge to the first moon
  moonPitch: 16, // vertical gap between stacked moons
  satLabelGap: 11, // extra room under each satellite for its label
  // distance label scale: AU = orbitRadius * auPerUnit
  auPerUnit: 1 / 500,
  // bounds padding (room for labels around the content)
  labelAbove: 30, // room above the spine for name/type/distance stacks
  marginX: 18,
  marginBottom: 22,
};

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const clampR = (size, minR, maxR, ref) => minR + (maxR - minR) * clamp01((size || 0) / ref);

// Build a piecewise-linear radius->x interpolator from sorted (radius,x) samples.
// Clamps outside the sample range. Robust to sparse systems (always has the
// star@0 and gate anchors).
function makeRadiusToX(samples) {
  const pts = samples.slice().sort((a, b) => a.r - b.r);
  // dedupe equal radii (keep first)
  const uniq = [];
  for (const p of pts) {
    if (uniq.length && Math.abs(uniq[uniq.length - 1].r - p.r) < 1e-6) continue;
    uniq.push(p);
  }
  return function radiusToX(r) {
    if (uniq.length === 0) return 0;
    if (r <= uniq[0].r) return uniq[0].x;
    if (r >= uniq[uniq.length - 1].r) return uniq[uniq.length - 1].x;
    for (let i = 1; i < uniq.length; i++) {
      if (r <= uniq[i].r) {
        const a = uniq[i - 1];
        const b = uniq[i];
        const t = (r - a.r) / (b.r - a.r || 1);
        return a.x + (b.x - a.x) * t;
      }
    }
    return uniq[uniq.length - 1].x;
  };
}

function fmtAU(orbitRadius, auPerUnit) {
  return `${(orbitRadius * auPerUnit).toFixed(2)} AU`;
}

// Normalize a planet's moons to an array (single `moon` today; forward-proof an
// eventual `moons` array).
function moonsOf(planet) {
  if (Array.isArray(planet.moons)) return planet.moons;
  if (planet.moon) return [planet.moon];
  return [];
}

/**
 * Lay out a generated system into schematic geometry.
 * @param {object} sys - from generateSystem()
 * @param {object} [opts] - overrides of LAYOUT_DEFAULTS
 * @returns {object} pure-data layout:
 *   { star, nodes[], belt|null, gate|null, bands[], spine, bounds, scale }
 */
export function layoutSystem(sys, opts = {}) {
  const o = { ...LAYOUT_DEFAULTS, ...opts };
  const spineY = o.spineY;

  // ── star (origin of the spine) ──
  const center = sys.center ||
    sys.star || { class: 'yellow_dwarf', size: 60, color: [240, 220, 100] };
  const starR = clampR(center.size, o.starMinR, o.starMaxR, o.starSizeRef);
  const star = {
    kind: 'star',
    id: center.id,
    name: sys.name || center.name,
    classId: center.class,
    color: center.color,
    seed: sys.seed >>> 0,
    x: o.starGapX,
    y: spineY,
    r: starR,
  };

  // ── planet nodes in orbital order ──
  const planets = (sys.planets || []).slice().sort((a, b) => a.orbitRadius - b.orbitRadius);
  /** @type {null | { kind: string, id: any, name: any, color: any, seed: number, parentId: any, x: number, y: number, r: number, stemFromY: number, stemToY: number }} */
  let station = null;

  const nodes = planets.map((p, i) => {
    const r = clampR(p.size, o.bodyMinR, o.bodyMaxR, o.bodySizeRef);
    const x = o.starGapX + o.firstGapX + i * o.pitchX;
    const node = {
      kind: 'planet',
      id: p.id,
      name: p.name,
      planetType: p.type,
      typeName: p.typeName || p.type,
      color: p.color,
      seed: bodySeed(sys.seed, p.id, i),
      orbitRadius: p.orbitRadius,
      auText: fmtAU(p.orbitRadius, o.auPerUnit),
      x,
      y: spineY,
      r,
      moons: [],
    };

    // sub-column hanging below the spine. A station orbits its planet like a
    // moon, so it shares the column — placed first (nearest orbit), then moons
    // below. Keeping everything below the spine avoids fighting the label band
    // that sits above it. Each satellite stems from the parent's bottom edge.
    let cursorY = spineY + r + o.moonStem;

    if (sys.station && sys.station.parentPlanet === p.id) {
      const st = sys.station;
      const sr = clampR(st.size, o.stationMinR, o.stationMaxR, o.stationSizeRef);
      const sy = cursorY + sr;
      station = {
        kind: 'station',
        id: st.id,
        name: st.name,
        color: st.color,
        seed: bodySeed(sys.seed, st.id, 777),
        parentId: p.id,
        x,
        y: sy,
        r: sr,
        stemFromY: spineY + r, // parent bottom edge
        stemToY: sy - sr, // station top edge
      };
      node.stationId = st.id;
      cursorY = sy + sr + o.satLabelGap + o.moonPitch;
    }

    const ms = moonsOf(p);
    node.moons = ms.map((m) => {
      const mr = clampR(m.size, o.moonMinR, o.moonMaxR, o.moonSizeRef);
      const my = cursorY + mr;
      const moon = {
        kind: 'moon',
        id: m.id,
        name: m.name,
        color: m.color,
        seed: bodySeed(sys.seed, m.id, i + 1),
        parentId: p.id,
        x, // same column as parent
        y: my,
        r: mr,
        stemFromY: spineY + r, // parent bottom edge
        stemToY: my - mr, // moon top edge
      };
      cursorY = my + mr + o.satLabelGap + o.moonPitch;
      return moon;
    });
    return node;
  });

  const lastNodeX = nodes.length ? nodes[nodes.length - 1].x : star.x;

  // ── stargate terminus (far right) ──
  let gate = null;
  if (sys.stargate) {
    const gx = lastNodeX + o.gateGapX;
    gate = {
      kind: 'stargate',
      id: sys.stargate.id,
      name: sys.stargate.name,
      seed: bodySeed(sys.seed, sys.stargate.id, 999),
      orbitRadius: Math.hypot(sys.stargate.x || 0, sys.stargate.y || 0),
      x: gx,
      y: spineY,
      r: o.gateR,
    };
  }

  // ── radius -> x interpolation (for the band wash + belt) ──
  const samples = [{ r: 0, x: star.x }];
  for (const n of nodes) samples.push({ r: n.orbitRadius, x: n.x });
  if (gate) samples.push({ r: gate.orbitRadius, x: gate.x });
  const radiusToX = makeRadiusToX(samples);

  // ── asteroid belt (at its orbital position on the spine) ──
  let belt = null;
  if (sys.asteroidBelt) {
    const b = sys.asteroidBelt;
    const cx = radiusToX(b.orbitRadius);
    // schematic span: a fraction of the inter-planet pitch so the field reads as
    // a band filling much of its gap (the generator's tiny `width` is to-scale,
    // not legible here — it can feed density later)
    const halfW = o.pitchX * o.beltSpanFrac;
    belt = {
      kind: 'belt',
      id: `belt_${sys.seed >>> 0}`,
      name: 'Asteroid Belt',
      x: cx,
      y: spineY,
      r: o.beltR,
      xFrom: cx - halfW,
      xTo: cx + halfW,
      orbitRadius: b.orbitRadius,
      auText: fmtAU(b.orbitRadius, o.auPerUnit),
    };
  }

  // ── spine extent + content bounds ──
  const rightMostX = gate
    ? gate.x + gate.r
    : lastNodeX + (nodes.length ? nodes[nodes.length - 1].r : star.r);
  const minX = 0;
  const maxX = rightMostX + o.marginX;
  const spine = { xFrom: star.x, xTo: gate ? gate.x : lastNodeX, y: spineY };

  // vertical extents from actual elements + label room
  let topY = star.y - star.r;
  let botY = star.y + star.r;
  for (const n of nodes) {
    topY = Math.min(topY, n.y - n.r);
    botY = Math.max(botY, n.y + n.r);
    for (const m of n.moons) botY = Math.max(botY, m.y + m.r);
  }
  // a station hangs below the spine in the satellite column (like a moon); its
  // label sits in the marginBottom room, same as moon labels
  if (station) botY = Math.max(botY, station.y + station.r);
  const minY = Math.max(0, topY - o.labelAbove);
  const maxY = botY + o.marginBottom;

  // ── habitable-band wash zones (the survival layer) ──
  const refRadius = nodes.length
    ? nodes[nodes.length - 1].orbitRadius
    : gate
      ? gate.orbitRadius
      : 1;
  const band = habitableBand(center.class, refRadius);
  const bands = [];
  if (band) {
    const xInner = radiusToX(band.inner);
    const xOuter = radiusToX(band.outer);
    // clamp + order so zones are contiguous and cover [minX, maxX]
    const a = Math.max(minX, Math.min(maxX, xInner));
    const b = Math.max(a, Math.min(maxX, xOuter));
    if (a > minX) bands.push({ kind: 'scorched', xFrom: minX, xTo: a });
    if (b > a) bands.push({ kind: 'habitable', xFrom: a, xTo: b });
    if (maxX > b) bands.push({ kind: 'frozen', xFrom: b, xTo: maxX });
  } else {
    bands.push({ kind: 'hostile', xFrom: minX, xTo: maxX });
  }

  return {
    star,
    nodes,
    station,
    belt,
    gate,
    bands,
    spine,
    bounds: { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY },
    refRadius,
  };
}

// Stable small hash of an id string -> uint32 (for per-body render seeds, so a
// body's surface is stable across layouts). FNV-1a.
function hashId(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Per-body render seed. CRITICAL: combine the SYSTEM seed with the body id, so
// the same body id in different systems (the generator names planets by index —
// every system has a "planet_0") does NOT collide to one shared seed. Without
// this, planet_0 of every system rendered identically (and seed-keyed paths
// could serve the wrong sprite). FNV-1a over `${sysSeed}:${id}`.
function bodySeed(sysSeed, id, fallbackIndex) {
  if (id) return hashId(`${sysSeed >>> 0}:${id}`);
  return (sysSeed >>> 0) + (fallbackIndex || 0);
}
