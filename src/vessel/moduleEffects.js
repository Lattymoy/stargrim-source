// ─────────────────────────────────────────────────────────────
// MODULE EFFECTS — the Grade System's module curves resolved to runtime
// numbers (Grade Arc S5).
//
// Pure functions between the ladder (the single source of every locked value)
// and the consumers (morph roster, wages, warp cores, the hold, the map).
// A placed module is `{ type, col, row, w, h, grade }`; graded modules build
// ONCE and the grade is the only growth path (E start, S+ ceiling).
//
// THE SEAT GAP (flagged, [[Vessel Management]]): no seat→starfarer mapping
// exists yet, so `stationedProf` returns the P1 floor until that system is
// built — every effect below is fully grade-live and Proficiency-ready.
// ─────────────────────────────────────────────────────────────

import { dangerBand } from '../game/danger.js';
import {
  LADDER,
  isGrade,
  QUARTERS_CREW_CAP,
  HANGAR_SLOTS,
  HANGARLESS_SLOTS,
  REACTOR_FREE_JUMP_PCT,
  SENSORS_HOP_RADIUS,
  CARGO_HOLD_SLOTS,
  GALLEY_DISCOUNT_PCT,
  proficiencyMul,
  proficiencyStepGrade,
  ENGINE_ROLL_SHIFT,
  DANGER_ROLL_SHIFT,
} from '../grade/ladder.js';

/** The ten graded types; CORRIDOR and LIFT are exempt (no grade, multiples fine). */
export const GRADED_TYPES = Object.freeze([
  'command',
  'engine',
  'reactor',
  'gunnery',
  'sensors',
  'quarters',
  'galley',
  'workshop',
  'cargo',
  'hangar',
]);

/** The first placed module of a type, or null. */
export function findModule(modules, type) {
  if (!Array.isArray(modules)) return null;
  for (const m of modules) if (m && m.type === type) return m;
  return null;
}

/** A placed module's grade; a missing grade reads as the E floor. */
export function moduleGrade(modules, type) {
  const m = findModule(modules, type);
  if (!m) return null;
  return isGrade(m.grade) ? m.grade : 'E';
}

/**
 * The stationed hand's Proficiency for a module (Figure/Record Unification
 * Arc S2). The RECORD owns its seat, keyed by module TYPE, so this is a
 * straight lookup: whoever is seated here lends their Proficiency.
 *
 * An INJURED hand still works their post -- injured crew are fully usable
 * ([[Starfarers]]); the injury is the permadeath exposure, not a demotion.
 * A dead one does not: the roster drops them and their seat empties.
 *
 * `crew` absent (a caller with no roster to hand) is the documented P1 floor,
 * which is exactly what every effect returned before this arc.
 * @param {Array|null} crew the starfarer roster
 */
export function stationedProf(modules, type, crew) {
  if (!Array.isArray(crew)) return 1;
  const hand = crew.find((sf) => sf && sf.alive && sf.seat === type);
  return hand && hand.prof > 0 ? hand.prof : 1;
}

/** Build-once law: a graded type can be placed only while absent. */
/** The ENGINE's upward roll shift: its grade curve x the stationed hand. */
export function engineShiftK(modules, crew) {
  const k = ENGINE_ROLL_SHIFT[moduleGrade(modules, 'engine')] ?? 0;
  return k * proficiencyMul(stationedProf(modules, 'engine', crew));
}

/**
 * The whole tilt for a game's grade rolls (Grade Arc S8): the ENGINE's shift
 * PLUS the galaxy's danger band, stacked additively before the tilt --
 * QO's law: danger shifts, never caps.
 */
export function rollShiftK(game) {
  const mods = game && game.ship && game.ship.modules;
  const crew = game && game.crew && game.crew.starfarers;
  const band = dangerBand(game || {});
  return engineShiftK(mods, crew) + (DANGER_ROLL_SHIFT[band.id] ?? 0);
}

// ── THE UNLOCK LADDER (Module Unlock Arc, Mac 2026-07-24) ──────────────────
// Every module is ALWAYS present in the palette. A locked chip carries no
// grade; the FIRST upgrade unlocks it at E and makes it draggable, and the
// ladder runs from there. Costs are RAW materials, never refined -- refined
// feeds the weapon forge, raw feeds the ship, so the blade stays the prestige
// sink (a full +15 is ~300 raw against ~73 for a module's whole climb).
export const UNLOCK_GRADE = 'E';
export const MODULE_UPGRADE_COST = Object.freeze({
  E: Object.freeze({ id: 'mat2', qty: 8 }), // the unlock itself
  D: Object.freeze({ id: 'mat2', qty: 10 }),
  C: Object.freeze({ id: 'mat2', qty: 15 }),
  B: Object.freeze({ id: 'iso14', qty: 12 }),
  A: Object.freeze({ id: 'fo26', qty: 12 }),
  S: Object.freeze({ id: 'dex38', qty: 12 }),
  'S+': Object.freeze({ id: 'mint50', qty: 12 }),
});

/** Is this type unlocked (owned at some grade) on this vessel? */
export function isUnlocked(unlocks, type) {
  return !!(unlocks && isGrade(unlocks[type]));
}

/** The type's owned grade, or null while it is still locked. */
export function unlockedGrade(unlocks, type) {
  return isUnlocked(unlocks, type) ? unlocks[type] : null;
}

/**
 * What the NEXT step costs: the unlock when locked, the next rung otherwise.
 * @returns {{grade: string, id: string, qty: number}|null} null at the ceiling
 */
export function nextUpgradeCost(unlocks, type) {
  if (!GRADED_TYPES.includes(type)) return null;
  const g = unlockedGrade(unlocks, type);
  // The locked branch is written out on purpose. `LADDER.indexOf(null)` is -1,
  // so the fallthrough would land on LADDER[0] and happen to be right -- a
  // coincidence, not a contract. Say what is meant.
  const next = g === null ? UNLOCK_GRADE : LADDER[LADDER.indexOf(g) + 1];
  if (!next) return null;
  const c = MODULE_UPGRADE_COST[next];
  return c ? { grade: next, id: c.id, qty: c.qty } : null;
}

export function canPlace(modules, type) {
  if (!GRADED_TYPES.includes(type)) return true; // structural: multiples fine
  return !findModule(modules, type);
}

export function hydrateUnlocks(unlocks, modules) {
  const out = unlocks && typeof unlocks === 'object' ? unlocks : {};
  for (const m of Array.isArray(modules) ? modules : []) {
    if (m && GRADED_TYPES.includes(m.type) && !isGrade(out[m.type])) {
      out[m.type] = isGrade(m.grade) ? m.grade : 'E';
    }
  }
  if (!isGrade(out.command)) out.command = 'E'; // the run always owns COMMAND
  return out;
}

/**
 * THE LEDGER IS THE TRUTH. Stamp every placed module with the grade its run
 * OWNS, so the two representations can never drift apart (audit 2026-07-24k
 * found a placement born at 'E' voiding upgrades bought before the drop).
 * @returns {number} how many placements were corrected
 */
export function syncPlacedGrades(unlocks, modules) {
  if (!Array.isArray(modules) || !unlocks) return 0;
  let fixed = 0;
  for (const m of modules) {
    const owned = unlocks[m && m.type];
    if (m && isGrade(owned) && m.grade !== owned) {
      m.grade = owned;
      fixed++;
    }
  }
  return fixed;
}

/** Legacy saves: stamp the E floor onto any placed module missing its grade. */
export function hydrateModuleGrades(modules) {
  if (!Array.isArray(modules)) return modules;
  for (const m of modules) {
    if (m && m.type === 'medbay') m.type = 'workshop'; // the S6 rename, at the one load door
    if (m && GRADED_TYPES.includes(m.type) && !isGrade(m.grade)) m.grade = 'E';
  }
  return modules;
}

// ── the six live effects ─────────────────────────────────────
// Integer modules act at (grade + the P5 step); percent modules multiply by
// the Proficiency curve. Missing module = the documented floor per effect.

function stepped(modules, type, crew) {
  const g = moduleGrade(modules, type);
  if (g === null) return null;
  return proficiencyStepGrade(g, stationedProf(modules, type, crew));
}

/** Morph slots: the HANGAR's grade curve; hangarless holds exactly one. */
export function hangarSlotsFor(modules, crew) {
  const g = stepped(modules, 'hangar', crew);
  return g === null ? HANGARLESS_SLOTS : HANGAR_SLOTS[g];
}

/** Crew cap: the QUARTERS grade curve; quarterless floors at the E cap. */
export function quartersCapFor(modules, crew) {
  const g = stepped(modules, 'quarters', crew);
  return g === null ? QUARTERS_CREW_CAP.E : QUARTERS_CREW_CAP[g];
}

/** The chance (0..100) a jump consumes no core: the REACTOR's percent effect. */
export function reactorFreeJumpPctFor(modules, crew) {
  const g = moduleGrade(modules, 'reactor');
  if (g === null) return 0;
  return REACTOR_FREE_JUMP_PCT[g] * proficiencyMul(stationedProf(modules, 'reactor', crew));
}

/** The fog-of-war hop radius: the SENSORS grade curve (Infinity = the galaxy). */
export function sensorsRadiusFor(modules, crew) {
  const g = stepped(modules, 'sensors', crew);
  return g === null ? SENSORS_HOP_RADIUS.E : SENSORS_HOP_RADIUS[g];
}

/** Distinct-slot cap on the hold: the CARGO grade curve. */
export function cargoSlotsFor(modules, crew) {
  const g = stepped(modules, 'cargo', crew);
  return g === null ? CARGO_HOLD_SLOTS.E : CARGO_HOLD_SLOTS[g];
}

/** The discount (0..1) on all crew glint costs: the GALLEY's percent effect. */
export function galleyDiscountFor(modules, crew) {
  const g = moduleGrade(modules, 'galley');
  if (g === null) return 0;
  const pct = GALLEY_DISCOUNT_PCT[g] * proficiencyMul(stationedProf(modules, 'galley', crew));
  return Math.min(0.9, pct / 100);
}
