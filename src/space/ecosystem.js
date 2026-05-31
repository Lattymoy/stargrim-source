// ─────────────────────────────────────────────────────────────
// Ecosystem gradient (Stargrim) — the habitable-band model
//
// The first slice of the ecosystem function Universe Objects proposed for
// src/space/ecosystem.js: where a star's habitable band sits, and how an orbit
// classifies into a thermal zone. Pure + deterministic. Consumed first by the
// System Schematic's habitable-band wash (the survival-instrument layer); later
// by the survival sim + (eventually) by deriving planet type from orbit.
//
// See docs/bible/03-Systems/Universe Objects.md (ecosystem gradient) +
// docs/bible/02-Roadmap/System Schematic Arc.md.
//
// IMPORTANT: a planet's thermal ZONE (this file) and its TYPE (the generator)
// are SEPARATE truths today — the generator assigns type freely, so a scorched
// world can legitimately sit in the outer/frozen band. The wash shows the
// star's thermal zones (where life COULD survive); the body shows what's
// actually there. Deriving type FROM the gradient is the OPEN ecosystem
// retrofit in Universe Objects; not done here.
//
// Bands are expressed as FRACTIONS of the system's outer reach so they adapt to
// any system's scale, with per-class character (red dwarf tight + close-in,
// blue giant pushed far out, neutron star none). ALL NUMBERS ARE PROPOSED —
// grounded in the Universe Objects band-character table, tuned later.
// ─────────────────────────────────────────────────────────────

// [innerFrac, outerFrac] of the system's outer-reach radius, per star class.
// null = no habitable band (whole system hostile).
// prettier-ignore
const HABITABLE_FRACTIONS = {
  yellow_dwarf: [0.45, 0.72], // the "kind" star: clean moderate band, best odds of green
  red_dwarf:    [0.30, 0.55], // dim: tight, close-in band
  white_dwarf:  [0.20, 0.42], // cooling remnant: faint, shrunken band
  blue_giant:   [0.55, 0.85], // violent + bright: band pushed far out, brutal inner
  red_giant:    [0.50, 0.80], // bloated: inner scorched/engulfed, band far out
  neutron_star: null,         // no habitable band — radiation, pulsar sweeps
};

const DEFAULT_CLASS = 'yellow_dwarf';

/**
 * The habitable band for a star class, in orbit-radius units.
 * @param {string} starClass
 * @param {number} refRadius - the system's outer reach (e.g. outermost orbit)
 * @returns {{ inner: number, outer: number } | null} null = no band (hostile)
 */
export function habitableBand(starClass, refRadius) {
  const frac =
    starClass in HABITABLE_FRACTIONS
      ? HABITABLE_FRACTIONS[starClass]
      : HABITABLE_FRACTIONS[DEFAULT_CLASS];
  if (!frac) return null;
  const ref = refRadius > 0 ? refRadius : 1;
  return { inner: frac[0] * ref, outer: frac[1] * ref };
}

/**
 * Classify an orbit into a thermal zone relative to its star's band.
 * @param {number} orbitRadius
 * @param {string} starClass
 * @param {number} refRadius - system outer reach
 * @returns {'scorched'|'habitable'|'frozen'|'hostile'}
 *   'hostile' only for no-band classes (neutron star).
 */
export function classifyOrbit(orbitRadius, starClass, refRadius) {
  const band = habitableBand(starClass, refRadius);
  if (!band) return 'hostile';
  if (orbitRadius < band.inner) return 'scorched';
  if (orbitRadius <= band.outer) return 'habitable';
  return 'frozen';
}

/** True if the class supports a habitable band at all. */
export function hasHabitableBand(starClass) {
  const frac =
    starClass in HABITABLE_FRACTIONS
      ? HABITABLE_FRACTIONS[starClass]
      : HABITABLE_FRACTIONS[DEFAULT_CLASS];
  return !!frac;
}
