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
  gradeIndex,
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
 * The stationed hand's Proficiency for a module. THE SEAT GAP: no
 * seat→starfarer mapping exists yet, so this is the P1 floor for every
 * module until that wiring lands.
 */
export function stationedProf(_modules, _type) {
  return 1;
}

/** Build-once law: a graded type can be placed only while absent. */
/** The ENGINE's upward roll shift: its grade curve x the stationed hand. */
export function engineShiftK(modules) {
  const k = ENGINE_ROLL_SHIFT[moduleGrade(modules, 'engine')] ?? 0;
  return k * proficiencyMul(stationedProf(modules, 'engine'));
}

/**
 * The whole tilt for a game's grade rolls (Grade Arc S8): the ENGINE's shift
 * PLUS the galaxy's danger band, stacked additively before the tilt --
 * QO's law: danger shifts, never caps.
 */
export function rollShiftK(game) {
  const mods = game && game.ship && game.ship.modules;
  const band = dangerBand(game || {});
  return engineShiftK(mods) + (DANGER_ROLL_SHIFT[band.id] ?? 0);
}

export function canPlace(modules, type) {
  if (!GRADED_TYPES.includes(type)) return true; // structural: multiples fine
  return !findModule(modules, type);
}

/**
 * The upgrade action: one grade step up the ladder, S+ ceiling. Returns
 * { ok, grade, reason? } and mutates the placed module on success. The COST
 * is deliberately not here — it is an open design question (the WORKSHOP +
 * refined materials presumption, Q11) and lands with S6's workshop surface.
 */
export function upgradeModule(modules, type) {
  const m = findModule(modules, type);
  if (!m || !GRADED_TYPES.includes(type)) return { ok: false, reason: 'no-module' };
  const g = isGrade(m.grade) ? m.grade : 'E';
  const gi = gradeIndex(g);
  if (gi >= LADDER.length - 1) return { ok: false, reason: 'at-ceiling', grade: g };
  m.grade = LADDER[gi + 1];
  return { ok: true, grade: m.grade };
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

function stepped(modules, type) {
  const g = moduleGrade(modules, type);
  if (g === null) return null;
  return proficiencyStepGrade(g, stationedProf(modules, type));
}

/** Morph slots: the HANGAR's grade curve; hangarless holds exactly one. */
export function hangarSlotsFor(modules) {
  const g = stepped(modules, 'hangar');
  return g === null ? HANGARLESS_SLOTS : HANGAR_SLOTS[g];
}

/** Crew cap: the QUARTERS grade curve; quarterless floors at the E cap. */
export function quartersCapFor(modules) {
  const g = stepped(modules, 'quarters');
  return g === null ? QUARTERS_CREW_CAP.E : QUARTERS_CREW_CAP[g];
}

/** The chance (0..100) a jump consumes no core: the REACTOR's percent effect. */
export function reactorFreeJumpPctFor(modules) {
  const g = moduleGrade(modules, 'reactor');
  if (g === null) return 0;
  return REACTOR_FREE_JUMP_PCT[g] * proficiencyMul(stationedProf(modules, 'reactor'));
}

/** The fog-of-war hop radius: the SENSORS grade curve (Infinity = the galaxy). */
export function sensorsRadiusFor(modules) {
  const g = stepped(modules, 'sensors');
  return g === null ? SENSORS_HOP_RADIUS.E : SENSORS_HOP_RADIUS[g];
}

/** Distinct-slot cap on the hold: the CARGO grade curve. */
export function cargoSlotsFor(modules) {
  const g = stepped(modules, 'cargo');
  return g === null ? CARGO_HOLD_SLOTS.E : CARGO_HOLD_SLOTS[g];
}

/** The discount (0..1) on all crew glint costs: the GALLEY's percent effect. */
export function galleyDiscountFor(modules) {
  const g = moduleGrade(modules, 'galley');
  if (g === null) return 0;
  const pct = GALLEY_DISCOUNT_PCT[g] * proficiencyMul(stationedProf(modules, 'galley'));
  return Math.min(0.9, pct / 100);
}
