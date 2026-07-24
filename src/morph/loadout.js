// ─────────────────────────────────────────────────────────────
// MORPH LOADOUT — the Grade System's curves resolved to runtime numbers.
//
// Pure functions between the ladder (src/grade/ladder.js, the single source
// of every locked value) and the surface (surfaceWorld / surfaceDrive, which
// stamp these onto V). Nothing here touches scene state, so the gate can
// exercise the whole contract headless.
//
// The barrier's law (Mac, 2026-07-24, supersedes the S3 per-mount reading):
// the shield REFILLS ANYTIME OUT OF COMBAT — a steady climb back to max while
// no fight is sealed — and never refills inside one. Mounting a machine still
// grants its full pool and full barrier; encounters refill the pool only.
// ─────────────────────────────────────────────────────────────

import { morphMaxHealth, morphShieldCharge, weaponDamageMul } from '../grade/ladder.js';

/** The numbers a mounted machine carries: its grade, pool, and barrier. */
export function morphLoadout(spec) {
  const grade = (spec && spec.grade) || 'E';
  const hpMax = morphMaxHealth(grade);
  return { grade, hpMax, shieldMax: morphShieldCharge(grade, hpMax) };
}

/**
 * Drain a hit through the barrier first, then the pool. Returns the new
 * { shield, hp } — never mutates, never regenerates, floors at zero.
 */
export function drainPool(shield, hp, dmg) {
  let d = Math.max(0, dmg | 0);
  let s = Math.max(0, shield | 0);
  const a = Math.min(s, d);
  s -= a;
  d -= a;
  return { shield: s, hp: Math.max(0, (hp | 0) - d) };
}

/**
 * The equipped morph-mount weapon's damage multiplier for this game state:
 * grade × plus, per the locked curve. Missing state reads as the E floor.
 */
export function weaponDmgMulFor(game, weaponId) {
  const grade = (game && game.weapons && game.weapons[weaponId]) || 'E';
  const plus = (game && game.weaponPlus) | 0;
  return weaponDamageMul(grade, plus);
}

// Empty-to-full seconds for the out-of-combat shield refill. Feel, tunable.
export const SHIELD_REGEN_S = 5;

/**
 * The out-of-combat barrier climb: one frame's worth of refill toward max.
 * Pure — the caller decides WHEN (only while no combat is sealed).
 */
export function regenShield(shield, max, dt, seconds = SHIELD_REGEN_S) {
  const m = Math.max(0, max | 0);
  if (m <= 0) return 0;
  const rate = m / Math.max(0.001, seconds);
  return Math.min(m, Math.max(0, shield) + rate * Math.max(0, dt));
}
