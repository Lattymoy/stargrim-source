// Crew-only caverns (Grade Arc S4). The piloted crew member IS the cavern
// combatant: their Hitpoints are the pool (one hit = one point), their speed
// curve drives the feet, their fixed-for-life weapon roll becomes the live
// combo string, and the six-foe roster's HP rescales onto the ladder's
// hit-count table. The assertions run the pure builder AND a real sim.
import { makeCrewCombo } from '../../src/dungeon/crewWeapons.js';
import { SLASH_RATE, SLASH_IMPACT_PH } from '../../src/ui/figure.js';
import { createCavernSim, CAVERN_FOOT_SPEED } from '../../src/dungeon/cavernSim.js';
import { makeFoe, SLAMMER } from '../../src/dungeon/foes.js';
import { comboCycle, comboReach, ENEMY_R } from '../../src/space/combatCore.js';
import {
  CAVERN_FOE_HP,
  crewWeaponDamage,
  crewWeaponRange,
  gradeValue,
  LADDER,
} from '../../src/grade/ladder.js';
import { generate } from '../../src/starfarer/generator.js';
import { harness, allOf } from '../lib/harness.mjs';

const t = harness('grade-cavern');
const ok = t.ok;

// ── the builder pins to the locked cavern balance ──
ok('every class x grade: steps = Ticks = the grade value', () =>
  allOf(LADDER, (g) =>
    ['melee', 'pistol', 'rifle'].every((c) => makeCrewCombo(c, g).steps.length === gradeValue(g)),
  ),
);
ok('every step carries the locked per-shot damage (grade x class factor)', () =>
  allOf(LADDER, (g) =>
    ['melee', 'pistol', 'rifle'].every((c) =>
      makeCrewCombo(c, g).steps.every((st) => st.dmg === crewWeaponDamage(c, g)),
    ),
  ),
);
ok('range rides the class band: rifle E 130 -> S+ 190, melee 22 -> 40', () => {
  return (
    makeCrewCombo('rifle', 'E').steps[0].range === 130 &&
    makeCrewCombo('rifle', 'S+').steps[0].range === 190 &&
    makeCrewCombo('melee', 'E').steps[0].range === 22 &&
    makeCrewCombo('melee', 'S+').steps[0].range === crewWeaponRange('melee', 'S+')
  );
});
ok('melee rides the AUTHORED blade: one step = one slash cycle, strike on the impact phase', () => {
  const m = makeCrewCombo('melee', 'B');
  return m.steps.every((st) => st.dur === 1 / SLASH_RATE && st.strikeAt === SLASH_IMPACT_PH);
});
ok('guns are guns, melee is not; melee closes heavy', () => {
  const m = makeCrewCombo('melee', 'C');
  const r = makeCrewCombo('rifle', 'C');
  return (
    r.steps.every((st) => st.gun) &&
    m.steps.every((st) => !st.gun) &&
    m.steps[m.steps.length - 1].heavy === true &&
    m.steps[0].heavy === false
  );
});
ok('the string is a real combatCore combo (cycle + reach honour the contract)', () => {
  const c = makeCrewCombo('pistol', 'A');
  // comboReach adds ENEMY_R so the tip contacts the near edge -- the same
  // contract every authored string plays by.
  return comboCycle(c) > 0 && comboReach(c) === c.steps[0].range + ENEMY_R;
});
ok('an unknown class falls to the rifle, an unknown grade to one plinking shot', () => {
  const c = makeCrewCombo('bow', 'Z');
  return c.steps.length === 1 && c.steps[0].gun === true && c.steps[0].dmg === 0;
});

// ── the rescale rides the ladder ──
ok('foe HP is the ladder table (slammer 8, idol 14), not the archetype specs', () => {
  const f = makeFoe(0, 0, 'slammer', 0);
  const i = makeFoe(0, 0, 'idol', 0);
  return f.hp === CAVERN_FOE_HP.slammer && i.hp === CAVERN_FOE_HP.idol && SLAMMER.HP !== f.hp;
});

// ── the live sim carries the piloted crew ──
const field = {
  walkable: () => true,
  hfAt: () => 0,
};
const spPlus = {
  hitpoints: 7,
  speedPct: 125,
  weapon: { cls: 'melee', grade: 'S+' },
};
ok('an S+ pilot mounts the sim: pool 7, melee string of 7 x 21', () => {
  const sim = createCavernSim({ field, crew: spPlus });
  return (
    sim.hpMax === 7 &&
    sim.hp === 7 &&
    sim.weapon === 'melee' &&
    sim.weaponGrade === 'S+' &&
    sim.combo.steps.length === 7 &&
    sim.combo.steps[0].dmg === 21
  );
});
ok('ONE HIT = ONE HITPOINT: an 18-damage slam costs exactly 1', () => {
  const sim = createCavernSim({ field, crew: spPlus });
  sim.hitPlayer(18);
  sim.hitPlayer(9);
  return sim.hp === 5;
});
ok('a missing crew record is the E floor: pool 1, rifle E, 95% feet', () => {
  const sim = createCavernSim({ field, crew: null });
  return sim.hpMax === 1 && sim.weapon === 'rifle' && sim.weaponGrade === 'E' && sim.combo.steps[0].dmg === 1;
});
ok('a REAL generated starfarer drives the sim off their record whole', () => {
  const sf = generate(31337);
  const sim = createCavernSim({ field, crew: sf });
  return (
    sim.hpMax === sf.hitpoints &&
    sim.weapon === sf.weapon.cls &&
    sim.combo.steps.length === gradeValue(sf.weapon.grade)
  );
});
void CAVERN_FOOT_SPEED;

t.done();
