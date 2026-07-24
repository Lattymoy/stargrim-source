// The ladder gate. src/grade/ladder.js is the Grade System's single source of
// truth; this suite pins EVERY locked table to the bible values (Grade
// System.md, Mac, 2026-07-24). A drifted constant here is a design breach, not
// a tuning tweak — the doc is the contract and this file is its enforcement.
import {
  LADDER,
  gradeIndex,
  gradeValue,
  isGrade,
  ROLL_WEIGHTS,
  MORPH_ARMOR_PCT,
  MORPH_SHIELD_PCT,
  MORPH_DRIVE_FLIGHT_PCT,
  MORPH_ONFOOT_PCT,
  WEAPON_DMG_PCT,
  PLUS_MAX,
  PLUS_DMG_PTS,
  weaponDamageMul,
  CREW_SPEED_PCT,
  INJURY_SURVIVE_PCT,
  HEAL_SYSTEMS,
  CREW_WEAPON_CLASSES,
  CREW_WEAPON_DMG_FACTOR,
  CREW_WEAPON_RANGE,
  crewWeaponDamage,
  crewWeaponTicks,
  crewWeaponRange,
  CAVERN_FOE_HP,
  QUARTERS_CREW_CAP,
  HANGAR_SLOTS,
  HANGARLESS_SLOTS,
  REACTOR_FREE_JUMP_PCT,
  SENSORS_HOP_RADIUS,
  CARGO_HOLD_SLOTS,
  GALLEY_DISCOUNT_PCT,
  WORKSHOP_PLUS_CEILING,
  proficiencyMul,
  proficiencyStepGrade,
  MATERIAL_TIER,
  REFINE_TOP_TIER,
  REFINE_RATIO,
  PLUS_COST_BANDS,
  plusCost,
  WRECK_SPILL_UNITS,
} from '../../src/grade/ladder.js';
import { harness } from '../lib/harness.mjs';

const t = harness('grade-ladder');
const ok = t.ok;

const eq = (table, expect) => LADDER.every((g) => table[g] === expect[g]);
const covers = (table) => LADDER.every((g) => table[g] !== undefined);

// ── The ladder itself ──
ok('seven tiers, worst to best', () => LADDER.join(',') === 'E,D,C,B,A,S,S+');
ok('the ladder is frozen', () => Object.isFrozen(LADDER));
ok('gradeIndex walks 0..6', () => LADDER.every((g, i) => gradeIndex(g) === i));
ok('gradeValue is E=1 .. S+=7', () => gradeValue('E') === 1 && gradeValue('S+') === 7);
ok('an unknown grade values 0 and indexes -1', () => gradeValue('Z') === 0 && gradeIndex('Z') === -1);
ok('isGrade accepts the seven and nothing else', () => LADDER.every(isGrade) && !isGrade('F') && !isGrade(''));

// ── Roll weights ──
ok(
  'roll weights are E8/D20/C34/B22/A12/S3/S+1',
  () => eq(ROLL_WEIGHTS, { E: 8, D: 20, C: 34, B: 22, A: 12, S: 3, 'S+': 1 }),
);
ok('roll weights sum to 100', () => LADDER.reduce((n, g) => n + ROLL_WEIGHTS[g], 0) === 100);

// ── Morph curves ──
ok(
  'armor pool curve 100..200',
  () => eq(MORPH_ARMOR_PCT, { E: 100, D: 110, C: 120, B: 135, A: 150, S: 170, 'S+': 200 }),
);
ok(
  'shield barrier curve 0..100, E rolls nothing',
  () => eq(MORPH_SHIELD_PCT, { E: 0, D: 5, C: 15, B: 30, A: 50, S: 75, 'S+': 100 }),
);
ok(
  'driving/flight curve 85..125, B restores current',
  () =>
    eq(MORPH_DRIVE_FLIGHT_PCT, { E: 85, D: 90, C: 95, B: 100, A: 108, S: 116, 'S+': 125 }) &&
    MORPH_DRIVE_FLIGHT_PCT.B === 100,
);
ok(
  'on-foot curve 100..130, E is current',
  () => eq(MORPH_ONFOOT_PCT, { E: 100, D: 104, C: 108, B: 113, A: 118, S: 124, 'S+': 130 }),
);

// ── Morph-mount weapons + the plus track ──
ok(
  'weapon damage curve 90..140, C restores current',
  () =>
    eq(WEAPON_DMG_PCT, { E: 90, D: 95, C: 100, B: 107, A: 115, S: 125, 'S+': 140 }) &&
    WEAPON_DMG_PCT.C === 100,
);
ok('the plus track is +0..+15 at +2 points each', () => PLUS_MAX === 15 && PLUS_DMG_PTS === 2);
ok('S+ +15 multiplies 1.70', () => weaponDamageMul('S+', 15) === 1.7);
ok('a maxed E lands between B and A (1.20)', () => weaponDamageMul('E', 15) === 1.2);
ok('the plus clamps to 0..15', () => weaponDamageMul('E', 99) === 1.2 && weaponDamageMul('E', -5) === 0.9);

// ── Crew ──
ok(
  'crew speed curve 95..125 of the cavern 112',
  () => eq(CREW_SPEED_PCT, { E: 95, D: 99, C: 103, B: 108, A: 113, S: 119, 'S+': 125 }),
);
ok(
  'injury survive-roll 50..90',
  () => eq(INJURY_SURVIVE_PCT, { E: 50, D: 55, C: 60, B: 65, A: 70, S: 80, 'S+': 90 }),
);
ok('an injury heals after 3 systems visited', () => HEAL_SYSTEMS === 3);

// ── Crew weapons + cavern balance ──
ok('three classes, melee in the fold', () => CREW_WEAPON_CLASSES.join(',') === 'melee,pistol,rifle');
ok(
  'class damage factors melee 3 / pistol 2 / rifle 1',
  () =>
    CREW_WEAPON_DMG_FACTOR.melee === 3 &&
    CREW_WEAPON_DMG_FACTOR.pistol === 2 &&
    CREW_WEAPON_DMG_FACTOR.rifle === 1,
);
ok('per-shot damage = grade x factor (S+ melee 21)', () => crewWeaponDamage('melee', 'S+') === 21);
ok('Ticks = the grade value (E 1, S+ 7)', () => crewWeaponTicks('E') === 1 && crewWeaponTicks('S+') === 7);
ok(
  'range bands: melee 22-40, pistol 60-120, rifle 130-190',
  () =>
    CREW_WEAPON_RANGE.melee.min === 22 &&
    CREW_WEAPON_RANGE.melee.max === 40 &&
    CREW_WEAPON_RANGE.pistol.min === 60 &&
    CREW_WEAPON_RANGE.pistol.max === 120 &&
    CREW_WEAPON_RANGE.rifle.min === 130 &&
    CREW_WEAPON_RANGE.rifle.max === 190,
);
ok('range steps the band: rifle E is the current 130, S+ 190', () => {
  return crewWeaponRange('rifle', 'E') === 130 && crewWeaponRange('rifle', 'S+') === 190;
});
ok('an unknown class ranges 0', () => crewWeaponRange('bow', 'S') === 0);
ok('foe HP rescale: slammer 8, lancer 5, husk 8, ravager 5, idol 14, flicker 5', () => {
  const f = CAVERN_FOE_HP;
  return (
    f.slammer === 8 && f.lancer === 5 && f.husk === 8 && f.ravager === 5 && f.idol === 14 && f.flicker === 5
  );
});

// ── Modules ──
ok(
  'quarters crew cap 2..10',
  () => eq(QUARTERS_CREW_CAP, { E: 2, D: 3, C: 4, B: 5, A: 6, S: 8, 'S+': 10 }),
);
ok(
  'hangar slots 1/1/2/3/4/5/6, hangarless holds one',
  () => eq(HANGAR_SLOTS, { E: 1, D: 1, C: 2, B: 3, A: 4, S: 5, 'S+': 6 }) && HANGARLESS_SLOTS === 1,
);
ok('the hangar cap is 6 and E grants nothing over hangarless', () => {
  return HANGAR_SLOTS['S+'] === 6 && HANGAR_SLOTS.E === HANGARLESS_SLOTS;
});
ok(
  'reactor free-jump 0..50',
  () => eq(REACTOR_FREE_JUMP_PCT, { E: 0, D: 5, C: 10, B: 15, A: 25, S: 35, 'S+': 50 }),
);
ok('sensors hop radius 1..6 then the whole galaxy', () => {
  return (
    eq(SENSORS_HOP_RADIUS, { E: 1, D: 2, C: 3, B: 4, A: 5, S: 6, 'S+': Infinity }) &&
    SENSORS_HOP_RADIUS['S+'] === Infinity
  );
});
ok(
  'cargo hold slots 8..32',
  () => eq(CARGO_HOLD_SLOTS, { E: 8, D: 10, C: 12, B: 16, A: 20, S: 26, 'S+': 32 }),
);
ok(
  'galley discount 0..40, E useless',
  () => eq(GALLEY_DISCOUNT_PCT, { E: 0, D: 5, C: 10, B: 15, A: 20, S: 30, 'S+': 40 }),
);
ok(
  'workshop forge ceiling E+2..S++15',
  () => eq(WORKSHOP_PLUS_CEILING, { E: 2, D: 4, C: 6, B: 8, A: 10, S: 12, 'S+': 15 }),
);
ok('every module table covers the whole ladder', () => {
  return [
    QUARTERS_CREW_CAP,
    HANGAR_SLOTS,
    REACTOR_FREE_JUMP_PCT,
    SENSORS_HOP_RADIUS,
    CARGO_HOLD_SLOTS,
    GALLEY_DISCOUNT_PCT,
    WORKSHOP_PLUS_CEILING,
    MORPH_ARMOR_PCT,
    MORPH_SHIELD_PCT,
    MORPH_DRIVE_FLIGHT_PCT,
    MORPH_ONFOOT_PCT,
    WEAPON_DMG_PCT,
    CREW_SPEED_PCT,
    INJURY_SURVIVE_PCT,
    ROLL_WEIGHTS,
    WRECK_SPILL_UNITS,
  ].every(covers);
});

// ── The Proficiency bonus ──
ok('P1 grants nothing on percent modules', () => proficiencyMul(1) === 1);
ok('x1.1 per point above 1: P7 = x1.6', () => Math.abs(proficiencyMul(7) - 1.6) < 1e-9);
ok('integer modules step +1 grade at P5, capped at S+', () => {
  return (
    proficiencyStepGrade('B', 4) === 'B' &&
    proficiencyStepGrade('B', 5) === 'A' &&
    proficiencyStepGrade('S+', 7) === 'S+'
  );
});

// ── Refining + plus costs ──
ok('material tiers mat2..mint50 = T1..T5', () => {
  const m = MATERIAL_TIER;
  return m.mat2 === 1 && m.iso14 === 2 && m.fo26 === 3 && m.dex38 === 4 && m.mint50 === 5;
});
ok('workshop grade gates the top tier: E T1, A..S+ T5', () => {
  return REFINE_TOP_TIER.E === 1 && REFINE_TOP_TIER.A === 5 && REFINE_TOP_TIER['S+'] === 5;
});
ok('refine ratios 5:1 through A, S 4:1, S+ 3:1', () => {
  return REFINE_RATIO.E === 5 && REFINE_RATIO.A === 5 && REFINE_RATIO.S === 4 && REFINE_RATIO['S+'] === 3;
});
ok('plus cost bands rise 2..6 across T1..T5', () => {
  return (
    PLUS_COST_BANDS.length === 5 &&
    PLUS_COST_BANDS[0].refined === 2 &&
    PLUS_COST_BANDS[4].refined === 6 &&
    PLUS_COST_BANDS.every((b, i) => b.tier === i + 1)
  );
});
ok('plusCost walks the bands (+1 T1x2, +15 T5x6, +16 null)', () => {
  const a = plusCost(1),
    b = plusCost(15);
  return a.tier === 1 && a.refined === 2 && b.tier === 5 && b.refined === 6 && plusCost(16) === null;
});
ok('the full +15 costs 60 refined', () => {
  let total = 0;
  for (let p = 1; p <= 15; p++) total += plusCost(p).refined;
  return total === 60;
});

// ── The wreck spill ──
ok(
  'wreck spill 4..14 by the wreck grade, cap 14',
  () => eq(WRECK_SPILL_UNITS, { E: 4, D: 6, C: 8, B: 10, A: 12, S: 13, 'S+': 14 }) &&
    WRECK_SPILL_UNITS['S+'] === 14,
);

t.done();
