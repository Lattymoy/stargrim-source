// The surface curves gate (Grade Arc S3). The Grade System's morph + weapon
// curves go LIVE here: the mounted machine's grade drives its pool, barrier
// and top speeds, and the equipped weapon's grade + the persistent plus scale
// every strike. The assertions run the REAL seams: the pure loadout contract,
// the V-stamping in surfaceWorld, and the game-state E start.
import { morphLoadout, drainPool, weaponDmgMulFor, regenShield, SHIELD_REGEN_S } from '../../src/morph/loadout.js';
import { morphMaxHealth, morphShieldCharge, morphSpeedMul } from '../../src/grade/ladder.js';
import { V } from '../../src/space/surfaceView.js';
import { hydratePlayerMorph } from '../../src/space/surfaceWorld.js';
import { createGameState } from '../../src/game/gameState.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import { claim } from '../../src/game/morphRoster.js';
import { harness } from '../lib/harness.mjs';

const t = harness('grade-surface');
const ok = t.ok;

// ── the pure resolvers pin to the locked curves ──
ok('armor resolves the pool: E 100, B 135, S+ 200', () => {
  return morphMaxHealth('E') === 100 && morphMaxHealth('B') === 135 && morphMaxHealth('S+') === 200;
});
ok('the barrier is a percent of the GRADED max: S+ 200, A 75, E 0', () => {
  return (
    morphShieldCharge('S+', morphMaxHealth('S+')) === 200 &&
    morphShieldCharge('A', morphMaxHealth('A')) === 75 &&
    morphShieldCharge('E', morphMaxHealth('E')) === 0
  );
});
ok('speed muls: drive/flight share the curve (B 1.0, S+ 1.25), foot is gentler (S+ 1.3)', () => {
  return (
    morphSpeedMul('B', 'drive') === 1 &&
    morphSpeedMul('B', 'flight') === 1 &&
    morphSpeedMul('S+', 'drive') === 1.25 &&
    morphSpeedMul('S+', 'foot') === 1.3 &&
    morphSpeedMul('E', 'drive') === 0.85 &&
    morphSpeedMul('E', 'foot') === 1
  );
});
ok('morphLoadout reads the spec grade; a missing spec is the E floor', () => {
  const sp = morphLoadout({ grade: 'S+' });
  const none = morphLoadout(null);
  return (
    sp.hpMax === 200 && sp.shieldMax === 200 && none.grade === 'E' && none.hpMax === 100 && none.shieldMax === 0
  );
});

// ── the intake law: barrier first, never negative, never regenerating ──
ok('drainPool eats the barrier before the pool', () => {
  const r = drainPool(30, 100, 18);
  return r.shield === 12 && r.hp === 100;
});
ok('overflow crosses into the pool; both floor at zero', () => {
  const a = drainPool(10, 100, 25);
  const b = drainPool(0, 5, 99);
  return a.shield === 0 && a.hp === 85 && b.shield === 0 && b.hp === 0;
});

// ── the weapon multiplier reads game state, floors at E ──
ok('weaponDmgMulFor: S+ +15 = 1.70, missing state = the E floor 0.90', () => {
  const g = { weapons: { greatsword: 'S+' }, weaponPlus: 15 };
  return (
    weaponDmgMulFor(g, 'greatsword') === 1.7 &&
    weaponDmgMulFor(null, 'greatsword') === 0.9 &&
    weaponDmgMulFor({ weapons: {} }, 'heavybolt') === 0.9
  );
});

// ── the live seams: hydratePlayerMorph stamps V from the real game tree ──
ok('an S+ mount stamps V: grade, 200 pool, 200 barrier, full on mounting', () => {
  const game = createGameState(7);
  claim(game.morphs, generateMorphSpec(555, { grade: 'S+' }), 6, true);
  game.morphs.equipped = game.morphs.slots.length - 1;
  hydratePlayerMorph(game);
  return (
    V.morphGrade === 'S+' &&
    V.arenaPlayerHPMax === 200 &&
    V.arenaPlayerHP === 200 &&
    V.arenaPlayerShieldMax === 200 &&
    V.arenaPlayerShield === 200
  );
});
ok('the weapon side stamps from game state (grades + the persistent plus)', () => {
  const game = createGameState(8);
  game.weapons.greatsword = 'A';
  game.weaponPlus = 6;
  hydratePlayerMorph(game);
  return V.weaponGrades && V.weaponGrades.greatsword === 'A' && V.weaponPlus === 6;
});
ok('a NEW GAME mounts the E start: the authored starter, 100 pool, no barrier, E arsenal, +0', () => {
  const game = createGameState(9);
  hydratePlayerMorph(game);
  return (
    V.morphGrade === 'E' &&
    V.arenaPlayerHPMax === 100 &&
    V.arenaPlayerShieldMax === 0 &&
    game.weapons.greatsword === 'E' &&
    game.weapons.heavybolt === 'E' &&
    game.weaponPlus === 0
  );
});

// ── the barrier climbs out of combat (Mac, 2026-07-24) ──
ok('regenShield climbs at max/SHIELD_REGEN_S and clamps at max', () => {
  const half = regenShield(0, 200, SHIELD_REGEN_S / 2);
  return half === 100 && regenShield(199, 200, 10) === 200 && regenShield(50, 0, 10) === 0;
});
ok('a drained barrier walks back to full in SHIELD_REGEN_S of frames', () => {
  let sh = 0;
  for (let i = 0; i < 60 * SHIELD_REGEN_S; i++) sh = regenShield(sh, 150, 1 / 60);
  return Math.abs(sh - 150) < 1e-6;
});

t.done();
