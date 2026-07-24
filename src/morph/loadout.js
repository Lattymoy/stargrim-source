// ─────────────────────────────────────────────────────────────
// MORPH LOADOUT — the Grade System's curves resolved to runtime numbers.
//
// Pure functions between the ladder (src/grade/ladder.js, the single source
// of every locked value) and the surface (surfaceWorld / surfaceDrive, which
// stamp these onto V). Nothing here touches scene state, so the gate can
// exercise the whole contract headless.
//
// The barrier's granularity (Grade Arc S3): the shield ROLLS WITH THE MORPH,
// so the charge belongs to the MACHINE MOUNT — mounting a machine grants its
// full pool and full barrier; encounters refill the pool (the existing
// every-encounter-starts-at-full law) but NEVER the barrier. Non-regen means
// per-machine, not per-encounter.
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
