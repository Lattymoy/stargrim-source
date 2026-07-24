// ─────────────────────────────────────────────────────────────
// THE LADDER — the Grade System's single source of truth.
//
// Every curve, weight, cost and cap the design locked (docs/bible/03-Systems/
// Grade System.md, Mac, 2026-07-24) lives HERE and only here. Game code
// consumes these tables; nothing redefines a grade value anywhere else. Pure
// data + pure lookups: this module imports nothing from game code, so any
// system (generator, morph spec, modules, caverns, warp, hold) can take it
// without a cycle.
//
// The ladder: E, D, C, B, A, S, S+ — worst to best, one integer value per
// grade for the integer stats (E=1 .. S+=7).
// ─────────────────────────────────────────────────────────────

export const LADDER = Object.freeze(['E', 'D', 'C', 'B', 'A', 'S', 'S+']);

/** 0-based rung on the ladder, or -1 for an unknown grade. */
export function gradeIndex(g) {
  return LADDER.indexOf(g);
}

/** The integer-stat value of a grade: E=1 .. S+=7. 0 for an unknown grade. */
export function gradeValue(g) {
  return gradeIndex(g) + 1;
}

/** True for a real grade on the ladder. */
export function isGrade(g) {
  return LADDER.includes(g);
}

// ── Recruit / drop roll weights (percent; S+ carved from C) ──
export const ROLL_WEIGHTS = Object.freeze({
  E: 8,
  D: 20,
  C: 34,
  B: 22,
  A: 12,
  S: 3,
  'S+': 1,
});

// ── Morphs ───────────────────────────────────────────────────
// Armor IS the health pool: percent of the base pool (surface arenaPlayerHP
// 100). Shield is an additive, non-regenerating barrier as a percent of the
// armor-graded max; rolls with the morph, an E roll grants nothing.
export const MORPH_ARMOR_PCT = Object.freeze({
  E: 100,
  D: 110,
  C: 120,
  B: 135,
  A: 150,
  S: 170,
  'S+': 200,
});
export const MORPH_SHIELD_PCT = Object.freeze({
  E: 0,
  D: 5,
  C: 15,
  B: 30,
  A: 50,
  S: 75,
  'S+': 100,
});

// Speeds: percent of the current top speed per form. Driving (buggy 150 u/s)
// and Flight (ship 235 u/s) share one curve; On-Foot (walker 54 u/s) climbs
// gentler — the walker is the combat-tuned form.
export const MORPH_DRIVE_FLIGHT_PCT = Object.freeze({
  E: 85,
  D: 90,
  C: 95,
  B: 100,
  A: 108,
  S: 116,
  'S+': 125,
});
export const MORPH_ONFOOT_PCT = Object.freeze({
  E: 100,
  D: 104,
  C: 108,
  B: 113,
  A: 118,
  S: 124,
  'S+': 130,
});

// ── Morph-mount weapons ──────────────────────────────────────
// Damage: percent of current (greatsword 32, heavybolt 26). Range stays pure
// grade-less current. The plus track is a PLAYER-side persistent value
// (+0..+15): each plus adds +2 percentage points, damage only —
//   final = base × (WEAPON_DMG_PCT[grade] + PLUS_DMG_PTS × plus) / 100.
export const WEAPON_DMG_PCT = Object.freeze({
  E: 90,
  D: 95,
  C: 100,
  B: 107,
  A: 115,
  S: 125,
  'S+': 140,
});
export const PLUS_MAX = 15;
export const PLUS_DMG_PTS = 2;

/** The morph-weapon damage multiplier for a grade at a plus level. */
export function weaponDamageMul(grade, plus = 0) {
  const p = Math.max(0, Math.min(PLUS_MAX, plus | 0));
  return ((WEAPON_DMG_PCT[grade] ?? 100) + PLUS_DMG_PTS * p) / 100;
}

/** The morph's max health: the armor curve over the base pool (surface 100). */
export function morphMaxHealth(grade, base = 100) {
  return Math.round((base * (MORPH_ARMOR_PCT[grade] ?? 100)) / 100);
}

/** The morph's shield barrier charge: the shield curve over the graded max. */
export function morphShieldCharge(grade, maxHp) {
  return Math.round(((maxHp | 0) * (MORPH_SHIELD_PCT[grade] ?? 0)) / 100);
}

/** The speed multiplier for a form: drive/flight share a curve, foot is gentler. */
export function morphSpeedMul(grade, form) {
  const table = form === 'foot' ? MORPH_ONFOOT_PCT : MORPH_DRIVE_FLIGHT_PCT;
  return (table[grade] ?? 100) / 100;
}

// ── Crew ─────────────────────────────────────────────────────
// Proficiency and Hitpoints are the grade's integer value (gradeValue: 1..7).
// Speed: percent of the cavern foot speed 112 u/s.
export const CREW_SPEED_PCT = Object.freeze({
  E: 95,
  D: 99,
  C: 103,
  B: 108,
  A: 113,
  S: 119,
  'S+': 125,
});

// Injury: at 0 Hitpoints a random roll — survive-as-injured at this percent,
// else death. Injuries heal after HEAL_SYSTEMS systems visited (the wage
// clock). Injured crew are fully usable; an injured crew member at 0 dies
// permanently, no roll.
export const INJURY_SURVIVE_PCT = Object.freeze({
  E: 50,
  D: 55,
  C: 60,
  B: 65,
  A: 70,
  S: 80,
  'S+': 90,
});
export const HEAL_SYSTEMS = 3;

// ── Crew weapons (the cavern arsenal) ────────────────────────
// Rolled at generation: class from CREW_WEAPON_CLASSES (equal thirds), the
// weapon's own grade rolled independently on ROLL_WEIGHTS; never swappable.
// Per-shot damage = gradeValue × class factor; Ticks (shots per combo) =
// gradeValue; Range = the class band stepped linearly tier 1..7.
export const CREW_WEAPON_CLASSES = Object.freeze(['melee', 'pistol', 'rifle']);
export const CREW_WEAPON_DMG_FACTOR = Object.freeze({ melee: 3, pistol: 2, rifle: 1 });
export const CREW_WEAPON_RANGE = Object.freeze({
  melee: Object.freeze({ min: 22, max: 40 }),
  pistol: Object.freeze({ min: 60, max: 120 }),
  rifle: Object.freeze({ min: 130, max: 190 }),
});

/** Per-shot damage for a crew weapon class at a grade. */
export function crewWeaponDamage(cls, grade) {
  return (CREW_WEAPON_DMG_FACTOR[cls] || 0) * gradeValue(grade);
}

/** Shots per combo (Ticks) at a grade. */
export function crewWeaponTicks(grade) {
  return gradeValue(grade);
}

/** Circle-radius range for a class at a grade: the band stepped tier 1..7. */
export function crewWeaponRange(cls, grade) {
  const band = CREW_WEAPON_RANGE[cls];
  if (!band) return 0;
  const t = gradeValue(grade);
  if (t < 1) return 0;
  return band.min + ((band.max - band.min) * (t - 1)) / (LADDER.length - 1);
}

// Foe HP rescaled to hit-count territory (one player hit = its damage; one
// foe hit on the crew = exactly 1 Hitpoint).
export const CAVERN_FOE_HP = Object.freeze({
  slammer: 8,
  lancer: 5,
  husk: 8,
  ravager: 5,
  idol: 14,
  flicker: 5,
});

// ── Modules (build once; grade is the only growth path) ──────
export const QUARTERS_CREW_CAP = Object.freeze({ E: 2, D: 3, C: 4, B: 5, A: 6, S: 8, 'S+': 10 });
export const HANGAR_SLOTS = Object.freeze({ E: 1, D: 1, C: 2, B: 3, A: 4, S: 5, 'S+': 6 });
export const HANGARLESS_SLOTS = 1;
export const REACTOR_FREE_JUMP_PCT = Object.freeze({
  E: 0,
  D: 5,
  C: 10,
  B: 15,
  A: 25,
  S: 35,
  'S+': 50,
});
// SENSORS: visible hop radius on the galaxy map; Infinity = the whole galaxy.
export const SENSORS_HOP_RADIUS = Object.freeze({
  E: 1,
  D: 2,
  C: 3,
  B: 4,
  A: 5,
  S: 6,
  'S+': Infinity,
});
export const CARGO_HOLD_SLOTS = Object.freeze({
  E: 8,
  D: 10,
  C: 12,
  B: 16,
  A: 20,
  S: 26,
  'S+': 32,
});
export const GALLEY_DISCOUNT_PCT = Object.freeze({
  E: 0,
  D: 5,
  C: 10,
  B: 15,
  A: 20,
  S: 30,
  'S+': 40,
});
export const WORKSHOP_PLUS_CEILING = Object.freeze({
  E: 2,
  D: 4,
  C: 6,
  B: 8,
  A: 10,
  S: 12,
  'S+': 15,
});

// ── The Proficiency bonus ────────────────────────────────────
// A stationed crew member's Proficiency (P, 1..7) boosts their module. P1
// grants nothing. Percent modules (REACTOR, GALLEY, ENGINE's weighting
// strength): effect × (1 + 0.1×(P−1)).
// Integer modules (SENSORS, HANGAR, QUARTERS, CARGO, WORKSHOP): +1 grade-step
// of effect at P ≥ 5, nothing below.
export const PROFICIENCY_PCT_PER_POINT = 0.1;
export const PROFICIENCY_STEP_THRESHOLD = 5;

/** The multiplier a Proficiency applies to a percent-module effect. */
export function proficiencyMul(p) {
  const v = Math.max(1, Math.min(7, p | 0));
  return 1 + PROFICIENCY_PCT_PER_POINT * (v - 1);
}

/** The grade a stationed Proficiency lets an integer module act at (+1 step at P≥5, capped S+). */
export function proficiencyStepGrade(grade, p) {
  const gi = gradeIndex(grade);
  if (gi < 0) return grade;
  if ((p | 0) < PROFICIENCY_STEP_THRESHOLD) return grade;
  return LADDER[Math.min(gi + 1, LADDER.length - 1)];
}

// ── Refining (the WORKSHOP's material job) ───────────────────
// Materials tier by scarcity, deposit bands descending. The WORKSHOP's grade
// gates the highest refinable tier, then improves the raw:refined ratio.
export const MATERIAL_TIER = Object.freeze({ mat2: 1, iso14: 2, fo26: 3, dex38: 4, mint50: 5 });
export const REFINE_TOP_TIER = Object.freeze({ E: 1, D: 2, C: 3, B: 4, A: 5, S: 5, 'S+': 5 });
export const REFINE_RATIO = Object.freeze({ E: 5, D: 5, C: 5, B: 5, A: 5, S: 4, 'S+': 3 });

// Plus costs: each plus consumes refined stock of a rising tier band.
// Bands by plus level: +1..+3 T1×2, +4..+6 T2×3, +7..+9 T3×4, +10..+12 T4×5,
// +13..+15 T5×6. Materials only — glint stays the crew economy.
export const PLUS_COST_BANDS = Object.freeze([
  Object.freeze({ from: 1, to: 3, tier: 1, refined: 2 }),
  Object.freeze({ from: 4, to: 6, tier: 2, refined: 3 }),
  Object.freeze({ from: 7, to: 9, tier: 3, refined: 4 }),
  Object.freeze({ from: 10, to: 12, tier: 4, refined: 5 }),
  Object.freeze({ from: 13, to: 15, tier: 5, refined: 6 }),
]);

/** The refined-stock cost of buying a given plus level (1..15), or null. */
export function plusCost(plus) {
  const p = plus | 0;
  for (const b of PLUS_COST_BANDS)
    if (p >= b.from && p <= b.to) return { tier: b.tier, refined: b.refined };
  return null;
}

// ── The CRITICAL wreck spill (Storage retired) ───────────────
// A downed machine spills the local body's material scaled by the WRECK's
// grade — units, cap 14.
export const WRECK_SPILL_UNITS = Object.freeze({ E: 4, D: 6, C: 8, B: 10, A: 12, S: 13, 'S+': 14 });

// ── THE ROLL TILT (Grade Arc S8) ─────────────────────────────────────────────
// QO's lock made law: danger and the ENGINE SHIFT the grade roll upward,
// never cap it. One knob `k` tilts the recruit/drop weights geometrically --
// weight_i x (1 + k)^i over the ladder index -- so k = 0 is the identity,
// every rung keeps mass (nothing is ever zeroed or walled), and rising k
// slides the distribution up the ladder smoothly. ENGINE and danger STACK by
// adding their k values before the tilt.
//
// The two curves below are AUTHORED HERE (flagged: mine, S8) inside the
// percent-module family's feel; one word from Mac retunes them.
export const ENGINE_ROLL_SHIFT = Object.freeze({
  E: 0,
  D: 0.05,
  C: 0.1,
  B: 0.16,
  A: 0.24,
  S: 0.34,
  'S+': 0.5,
});
export const DANGER_ROLL_SHIFT = Object.freeze({
  quiet: 0,
  roused: 0.06,
  hunting: 0.14,
  swarming: 0.24,
  overrun: 0.38,
});

/**
 * Tilt weighted pairs upward: [[item, w]] -> [[item, w x (1+k)^i]].
 * Pure; k <= 0 returns the pairs untouched (the identity).
 */
export function tiltWeights(pairs, k) {
  if (!(k > 0)) return pairs;
  return pairs.map(([item, w], i) => [item, w * Math.pow(1 + k, i)]);
}
