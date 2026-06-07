// ─────────────────────────────────────────────────────────────
// Object scale (single source of truth)
//
// The ship is the anchor unit: 1 ship-length = SHIP_LENGTH_M metres. Every
// physical class carries its true size (realSize + unit) and a no-fly
// standoff (perimeterMul, a multiple of the body's visual radius). On-screen
// size is always derived relative to context; this module just holds the
// truth + conversion helpers so the editor, flight view, and sim never drift.
// realSize is a RADIUS / half-extent. Numbers are PROPOSED until each class
// is ratified. See [[Universe Objects]].
// ─────────────────────────────────────────────────────────────

export const SHIP_LENGTH_M = 30; // PROPOSED anchor: one ship-length in metres

const UNIT_M = { m: 1, km: 1000, Rsun: 696000000, ly: 9.461e15 };

// Per-class scale, keyed by Class Editor body key. Stars vary by class
// (variant). `special` flags bodies whose visible extent != true size.
export const SCALE = {
  star: {
    byVariant: {
      red_dwarf: { realSize: 0.3, unit: 'Rsun', perimeterMul: 1.6 },
      yellow_dwarf: { realSize: 1.0, unit: 'Rsun', perimeterMul: 1.6 },
      white_dwarf: { realSize: 0.012, unit: 'Rsun', perimeterMul: 2.0 },
      blue_giant: { realSize: 8.0, unit: 'Rsun', perimeterMul: 1.8 },
      red_giant: { realSize: 50.0, unit: 'Rsun', perimeterMul: 1.5 },
    },
    default: { realSize: 1.0, unit: 'Rsun', perimeterMul: 1.6 },
  },
  gas: { realSize: 70000, unit: 'km', perimeterMul: 1.4 },
  rock: { realSize: 4000, unit: 'km', perimeterMul: 1.3 },
  moon: { realSize: 1700, unit: 'km', perimeterMul: 1.3 }, // Luna-class; smaller than a planet
  ice: { realSize: 5000, unit: 'km', perimeterMul: 1.3 },
  scorched: { realSize: 3500, unit: 'km', perimeterMul: 1.3 },
  temperate: { realSize: 6400, unit: 'km', perimeterMul: 1.3 },
  station: { realSize: 1.2, unit: 'km', perimeterMul: 1.6 },
  derelict: { realSize: 0.18, unit: 'km', perimeterMul: 1.8 },
  stargate: { realSize: 2.5, unit: 'km', perimeterMul: 1.5 },
  comet: { realSize: 8, unit: 'km', perimeterMul: 2.0 }, // nucleus
  asteroid: { realSize: 1.2, unit: 'km', perimeterMul: 1.6 },
  cracked: { realSize: 2500, unit: 'km', perimeterMul: 1.4 },
  blackhole: {
    realSize: 4000,
    unit: 'km',
    perimeterMul: 3.0,
    special: 'visible disk; true horizon far smaller',
  },
  neutron: {
    realSize: 12,
    unit: 'km',
    perimeterMul: 3.0,
    special: 'tiny body; magnetosphere/pulsar reads',
  },
};

/** Resolve a scale entry for a body key (+ variant for stars). null if N/A. */
export function scaleFor(bodyKey, variant) {
  const e = SCALE[bodyKey];
  if (!e) return null;
  if (e.byVariant) return e.byVariant[variant] || e.default;
  return e;
}

function pick(entry) {
  return Array.isArray(entry.realSize) ? entry.realSize[0] : entry.realSize;
}

/** Body RADIUS in metres. */
export function realMeters(entry) {
  return pick(entry) * (UNIT_M[entry.unit] || 1);
}

// Compression from real-metre radius to WORLD units. sqrt squashes the vast
// real range (a star is ~10^4x a moon) into a legible spread; this constant is
// the SINGLE source of truth shared by the flight renderer/sim AND the system
// generator (so orbit distances and body sizes are placed on the same scale and
// planets can never spawn inside the star). See flightScene bodyWorldRadius.
export const BODY_COMPRESS = 0.012;

/** Body radius in WORLD units (sqrt-compressed). null if the entry is missing. */
export function worldRadius(entry) {
  if (!entry) return null;
  return Math.sqrt(realMeters(entry)) * BODY_COMPRESS;
}

/** Body DIAMETER expressed in ship-lengths. */
export function shipLengths(entry) {
  return (2 * realMeters(entry)) / SHIP_LENGTH_M;
}

/**
 * Pixels for one ship-length, given the body's drawn radius in pixels.
 * shipPx = SHIP_LENGTH_M * (bodyRadiusPx / bodyRadiusMetres).
 */
export function shipPxFor(entry, bodyRadiusPx) {
  return SHIP_LENGTH_M * (bodyRadiusPx / realMeters(entry));
}

/** Human-readable size, e.g. "6400 km" or "180-500 m". */
export function formatSize(entry) {
  if (Array.isArray(entry.realSize))
    return `${entry.realSize[0]}-${entry.realSize[1]} ${entry.unit}`;
  return `${entry.realSize} ${entry.unit}`;
}
