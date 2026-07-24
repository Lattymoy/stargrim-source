// ─────────────────────────────────────────────────────────────
// CREW WEAPONS — the cavern arsenal (Grade Arc S4).
//
// Caverns are crew-only: the piloted crew member fights with the weapon they
// rolled at generation — Melee, Pistol or Rifle — and this module turns that
// roll into a live combo string in the Smash/Grow grammar combatCore already
// speaks (steps of { dur, strikeAt, dmg, range, knock, arc, gun }).
//
// The LOCKED numbers ride the ladder: per-shot damage = grade × class factor,
// Ticks = the grade value = shots per combo, Range = the class band stepped
// tier 1..7 ([[Grade System]], cavern balance). The cadence, knock and arc
// values here are FEEL, tuned by play like every other string — the locked
// table owns damage, count and reach; this file owns rhythm.
// ─────────────────────────────────────────────────────────────

import {
  crewWeaponDamage,
  crewWeaponTicks,
  crewWeaponRange,
  CREW_WEAPON_CLASSES,
} from '../grade/ladder.js';
import { SLASH_RATE, SLASH_IMPACT_PH } from '../ui/figure.js';

// Per-class rhythm: the guns' cadence is feel; MELEE's is NOT -- it is the
// figure's AUTHORED blade swing (figure.js: figureSlashPhase). One step = one
// full slash cycle and the strike lands exactly on the authored impact phase,
// the one-source-of-truth those constants exist for, so pose and hit can
// never drift apart.
const FEEL = Object.freeze({
  melee: Object.freeze({
    dur: 1 / SLASH_RATE,
    rest: 0.2,
    strikeAt: SLASH_IMPACT_PH,
    arc: 1.6,
    knock: 90,
    stepIn: 8,
    gun: false,
  }),
  pistol: Object.freeze({
    dur: 0.3,
    rest: 0.45,
    strikeAt: 0.1,
    arc: 0.3,
    knock: 45,
    stepIn: 0,
    gun: true,
  }),
  rifle: Object.freeze({
    dur: 0.15,
    rest: 0.35,
    strikeAt: 0.04,
    arc: 0.28,
    knock: 30,
    stepIn: 0,
    gun: true,
  }),
});

/**
 * Build the combo string a crew weapon fights with.
 * @param {string} cls  'melee' | 'pistol' | 'rifle'
 * @param {string} grade  a ladder grade; the weapon's own rolled grade
 */
export function makeCrewCombo(cls, grade) {
  const c = CREW_WEAPON_CLASSES.includes(cls) ? cls : 'rifle';
  const f = FEEL[c];
  const dmg = crewWeaponDamage(c, grade);
  const ticks = Math.max(1, crewWeaponTicks(grade));
  const range = crewWeaponRange(c, grade);
  const steps = [];
  for (let i = 0; i < ticks; i++) {
    const last = i === ticks - 1;
    steps.push({
      seq: i,
      dur: f.dur,
      strikeAt: f.strikeAt,
      dmg,
      range,
      // melee's closing swing lands heavier knock — the punctuation the
      // wind-up grammar expects; guns keep a flat nudge
      knock: !f.gun && last ? f.knock * 1.5 : f.knock,
      arc: f.arc,
      heavy: !f.gun && last,
      stepIn: f.stepIn,
      gun: f.gun,
    });
  }
  return { steps, rest: f.rest, grace: 0.5 };
}
