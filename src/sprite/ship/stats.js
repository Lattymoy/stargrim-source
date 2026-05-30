// Pure movement stats derived from a ShipSpec.
// See docs/bible/03-Systems/Ships.md (Movement stats). Two inputs read off the
// hull - mass and thrust - yield three movement stats (speed, agility, weight)
// as multipliers around the Fighter (spindle) baseline (~1.0). Acceleration and
// turn-weight are NOT separate stats; they fall out of `weight`. Cosmetic-only
// spec in, gameplay-relevant handling numbers out, never authored.

const PROFILE_MASS = { slab: 0.8, spindle: 1.0, wedge: 1.3 }; // bulk by hull profile
const PROFILE_SLIM = { slab: 1.2, spindle: 1.0, wedge: 0.82 }; // slimness aids turning
const ROLE = { slab: 'scout', spindle: 'fighter', wedge: 'hauler' };

// Fighter baseline = defaultShipSpec (spindle): length 28, beam 16, 2 engines,
// size 2, intensity 0.65. Stats are expressed relative to this, so the Fighter
// reads ~1.0 across the board and Scout/Hauler scale off it.
const REF_MASS = 28 * 16 * 1.0;
const REF_THRUST = 2 * 2 * (0.5 + 0.5 * 0.65);
const REF_TWR = REF_THRUST / REF_MASS;
// Firepower baseline = the Fighter default engine intensity (0.65). See the
// combat model in docs/bible/06-Combat/Ship Combat.md.
const REF_FIRE = 0.7 + 0.3 * 0.65;

const fin = (v, d) => (Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * @param {object} spec a ShipSpec (cosmetic spec; fields are read defensively)
 * @returns {{ role: string, mass: number, thrust: number, speed: number, agility: number, weight: number, firepower: number, durability: number }}
 */
export function shipStats(spec) {
  const h = (spec && spec.hull) || {};
  const e = (spec && spec.engines) || {};
  const profile = PROFILE_MASS[h.profile] != null ? h.profile : 'spindle';
  const length = clamp(fin(h.length, 28), 8, 64);
  const beam = clamp(fin(h.beam, 16), 4, 40);
  const count = clamp(fin(e.count, 2), 1, 3);
  const size = clamp(fin(e.size, 2), 1, 5);
  const intensity = clamp(fin(e.intensity, 0.65), 0, 1);

  const mass = length * beam * PROFILE_MASS[profile];
  const thrust = count * size * (0.5 + 0.5 * intensity);
  const twr = thrust / mass; // thrust-to-weight ratio drives speed + agility

  // sqrt compresses the spread so multipliers stay in a sane, playable band.
  // Speed is thrust-to-weight with a small light-hull bonus (lighter darts).
  // Agility is mass-dominated + slimness (a light hull turns easily even with
  // modest engines - that is what makes a Scout nimble). Weight is raw mass.
  const lightBonus = Math.pow(REF_MASS / mass, 0.18);
  const speed = clamp(Math.sqrt(twr / REF_TWR) * lightBonus, 0.55, 1.7);
  const agility = clamp(Math.sqrt((REF_MASS / mass) * PROFILE_SLIM[profile]), 0.5, 1.8);
  const weight = clamp(mass / REF_MASS, 0.45, 2.2);

  // Combat stats (model A: hull = survive, weapon = damage).
  // Durability is hull-driven (mass), the HP pool the `damage` opt depletes -
  // bigger hull is tankier (exponent < 1 compresses so Scouts are not glass).
  // Firepower is weapon-driven only: armed (hardpoint + a mount) gives a baseline
  // auto-fire rate with a mild lift from engine intensity (weapon energy budget);
  // unarmed ships cannot auto-fire. Class does NOT scale damage - the hull only
  // governs how well you apply it (agility/speed) and survive it (durability).
  const w = (spec && spec.weapons) || {};
  const armed = w.style === 'hardpoint' && fin(w.count, 1) >= 1;
  const firepower = armed ? clamp((0.7 + 0.3 * intensity) / REF_FIRE, 0.6, 1.4) : 0;
  const durability = clamp(Math.pow(weight, 0.85), 0.45, 2.2);

  return {
    role: ROLE[profile],
    mass: Math.round(mass),
    thrust: +thrust.toFixed(2),
    speed: +speed.toFixed(2),
    agility: +agility.toFixed(2),
    weight: +weight.toFixed(2),
    firepower: +firepower.toFixed(2),
    durability: +durability.toFixed(2),
  };
}
