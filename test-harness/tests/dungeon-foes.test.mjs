// ═══════════════════════════════════════════════════════════════════════
// Dungeon foes (Dungeon Combat Arc, Phase C): the kind framework + the HUSK
// against the locked combat grammar.
//
//  1. IGNITION: the pounce roots only inside the trigger band, off cooldown.
//  2. AIM LOCK: the telegraph is stamped at ignition and NEVER re-tracks --
//     the player moving after ignition moves the circle by exactly zero.
//  3. THE FILL RACE: tele.t runs ROOT + FLIGHT to zero; the landing happens
//     at fill = 1, never before.
//  4. DODGE LAW: outside the circle at landing = zero damage; inside = DMG
//     once, with inward-normal knock.
//  5. THE PUNISH WINDOW: landing -> rooted RECOVER seconds -> idle + cooldown;
//     no chase, no second ignition inside the window.
//  6. LIFECYCLE CONTRACT: hitT flinch on every hit; the killing blow drops a
//     mid-flight telegraph with the body; corpses fade on CORPSE_FADE_S.
//  7. FRAME-RATE HONESTY: 30fps and 120fps sims land the same state timeline
//     (within a frame's slack) -- dt-driven, never frame-counted.
// ═══════════════════════════════════════════════════════════════════════
import {
  makeFoe,
  updateFoe,
  hitFoe,
  HUSK,
  FLINCH_S,
  CORPSE_FADE_S,
} from '../../src/dungeon/foes.js';

let passed = 0;
let failed = 0;
function assert(cond, name, detail = '') {
  if (cond) {
    passed++;
  } else {
    failed++;
    console.log(`  FAIL: ${name}${detail ? ' -- ' + detail : ''}`);
  }
}

// a straight-line findPath stub: open ground, no walls (the grammar under test is the
// state machine; mesh routing is Phase A's proven ground).
const openPath = (a, b) => [
  { x: a.x, y: a.y },
  { x: b.x, y: b.y },
];
const mkCtx = (player, dt, onPlayerHit) => ({
  player,
  dt,
  findPath: openPath,
  repathS: 0.5,
  onPlayerHit,
});

// ── 1 + 2. ignition band + aim lock ──
{
  const P = { x: 60, y: 0 };
  const f = makeFoe(0, 0, 'husk', 0);
  // outside the band (too far): walks, never roots
  P.x = 200;
  for (let i = 0; i < 30; i++) updateFoe(f, mkCtx(P, 1 / 60));
  assert(f.atk === 'idle' && f.x > 0, 'ignition: beyond the band the husk chases');
  // inside the band: ignites
  P.x = f.x + 70;
  updateFoe(f, mkCtx(P, 1 / 60));
  assert(f.atk === 'root' && f.tele, 'ignition: roots inside the trigger band');
  const lockX = f.tele.x,
    lockY = f.tele.y;
  assert(lockX === P.x && lockY === P.y, 'ignition: the telegraph stamps the player position');
  // the player sprints away -- the circle must not move by even a unit
  P.x += 500;
  P.y += 300;
  for (let i = 0; i < 20; i++) updateFoe(f, mkCtx(P, 1 / 60));
  assert(
    f.tele && f.tele.x === lockX && f.tele.y === lockY,
    'aim lock: the telegraph never re-tracks',
  );
}

// ── 3. the fill race + landing timing ──
{
  const P = { x: 70, y: 0 };
  const f = makeFoe(0, 0, 'husk', 0);
  updateFoe(f, mkCtx(P, 1 / 60)); // ignite
  const total = HUSK.ROOT + HUSK.FLIGHT;
  assert(Math.abs(f.tele.total - total) < 1e-9, 'fill: total = ROOT + FLIGHT');
  let t = 0,
    landedAt = -1;
  while (t < total + 0.5 && landedAt < 0) {
    updateFoe(f, mkCtx(P, 1 / 60));
    t += 1 / 60;
    if (f.atk === 'recover' && landedAt < 0) landedAt = t;
  }
  assert(
    landedAt >= total - 1 / 30 && landedAt <= total + 1 / 30,
    'fill: the landing meets the boundary at fill = 1',
    `landed ${landedAt.toFixed(3)} vs ${total}`,
  );
  assert(f.x === 70 && f.y === 0, 'fill: the husk lands exactly on the locked centre');
}

// ── 4. the dodge law ──
{
  // stand still inside: hit once, with inward knock
  let hits = [];
  const P = { x: 70, y: 0 };
  const f = makeFoe(0, 0, 'husk', 0);
  const ctx = mkCtx(P, 1 / 60, (dmg, knock, nx, ny) => hits.push({ dmg, knock, nx, ny }));
  for (let i = 0; i < 90; i++) updateFoe(f, ctx);
  assert(
    hits.length === 1 && hits[0].dmg === HUSK.DMG,
    'dodge: standing in the circle eats DMG exactly once',
  );
  // dodge: step just past the radius before the fill lands -> zero damage
  hits = [];
  const P2 = { x: 70, y: 0 };
  const f2 = makeFoe(0, 0, 'husk', 0);
  const ctx2 = mkCtx(P2, 1 / 60, (dmg) => hits.push(dmg));
  updateFoe(f2, ctx2); // ignite at (70, 0)
  P2.y = HUSK.RADIUS + 2; // clear the shape
  for (let i = 0; i < 90; i++) updateFoe(f2, ctx2);
  assert(f2.atk === 'recover' || f2.cd > 0 || f2.atk === 'idle', 'dodge: the pounce still lands');
  assert(hits.length === 0, 'dodge: clearing the shape before the fill = zero damage');
}

// ── 4b. the dead-centre normal (traced 2026-07-12): a hit at the exact locked
//        centre must still knock -- along the flight heading, never (0, 0) ──
{
  const hits = [];
  const P = { x: 70, y: 0 };
  const f = makeFoe(0, 0, 'husk', 0);
  const ctx = mkCtx(P, 1 / 60, (dmg, knock, nx, ny) => hits.push({ nx, ny }));
  for (let i = 0; i < 90; i++) updateFoe(f, ctx); // P never moves: dead-centre landing
  assert(hits.length === 1, 'centre: the landing hit fires once');
  const n = Math.hypot(hits[0].nx, hits[0].ny);
  assert(n > 0.99 && n < 1.01, 'centre: the knock normal is unit-length, never zero', n.toFixed(3));
}

// ── 4c. the skirmish spacing: too close = back to the band, cornered = point-blank ──
{
  // open ground: a husk starting at dist 10 backs off, then ignites from the band
  const P = { x: 10, y: 0 };
  const f = makeFoe(0, 0, 'husk', 0);
  const ctx = mkCtx(P, 1 / 60);
  let ignitedAtD = -1;
  for (let i = 0; i < 600 && ignitedAtD < 0; i++) {
    updateFoe(f, ctx);
    if (f.atk === 'root') ignitedAtD = Math.hypot(P.x - f.x, P.y - f.y);
  }
  assert(
    ignitedAtD >= HUSK.POUNCE_MIN - 1,
    'spacing: backs off to the band before igniting',
    ignitedAtD.toFixed(1),
  );
  // cornered: walls everywhere behind -- ignites point-blank instead of face-hugging
  const P2 = { x: 10, y: 0 };
  const f2 = makeFoe(0, 0, 'husk', 0);
  const ctx2 = { ...mkCtx(P2, 1 / 60), walkable: (x) => x >= 0 }; // rock at x < 0
  let ignited2 = false;
  for (let i = 0; i < 240 && !ignited2; i++) {
    updateFoe(f2, ctx2);
    if (f2.atk === 'root') ignited2 = true;
  }
  assert(ignited2, 'spacing: a cornered husk still ignites (point-blank law)');
}

// ── 5. the punish window ──
{
  const P = { x: 70, y: 0 };
  const f = makeFoe(0, 0, 'husk', 0);
  const ctx = mkCtx(P, 1 / 60);
  updateFoe(f, ctx);
  // run to the landing
  while (f.atk !== 'recover') updateFoe(f, ctx);
  const lx = f.x,
    ly = f.y;
  // through the whole recovery: rooted (no movement), no re-ignition even in-band
  let t = 0;
  while (f.atk === 'recover') {
    updateFoe(f, ctx);
    t += 1 / 60;
    if (f.x !== lx || f.y !== ly) {
      assert(false, 'punish: the husk moved during recovery');
      break;
    }
  }
  assert(
    t >= HUSK.RECOVER - 1 / 30 && t <= HUSK.RECOVER + 1 / 30,
    'punish: the rooted window runs the full RECOVER',
    t.toFixed(3),
  );
  assert(f.cd > 0, 'punish: the cooldown arms on exit');
  // in-band but on cooldown: chases instead of igniting
  const beforeAtk = f.atk;
  updateFoe(f, ctx);
  assert(beforeAtk === 'idle' && f.atk === 'idle', 'punish: no ignition under cooldown');
}

// ── 6. the lifecycle contract ──
{
  const P = { x: 70, y: 0 };
  const f = makeFoe(0, 0, 'husk', 0);
  const ctx = mkCtx(P, 1 / 60);
  updateFoe(f, ctx); // ignite
  while (f.atk !== 'flight') updateFoe(f, ctx);
  assert(hitFoe(f, 1) === false && f.hitT === FLINCH_S, 'lifecycle: a non-lethal hit flinches');
  const killed = hitFoe(f, HUSK.HP); // finish it mid-flight
  assert(
    killed && f.dead && f.tele === null,
    'lifecycle: the killing blow drops the telegraph with the body',
  );
  let t = 0;
  while (f.fade > 0) {
    updateFoe(f, ctx);
    t += 1 / 60;
  }
  assert(
    t >= CORPSE_FADE_S - 1 / 30 && t <= CORPSE_FADE_S + 1 / 30,
    'lifecycle: the corpse fades on the surface law',
    t.toFixed(3),
  );
}

// ── 7. frame-rate honesty ──
{
  const run = (fps) => {
    const P = { x: 70, y: 0 };
    const f = makeFoe(0, 0, 'husk', 0);
    const ctx = mkCtx(P, 1 / fps);
    const timeline = [];
    let t = 0,
      last = '';
    while (t < 3) {
      updateFoe(f, ctx);
      t += 1 / fps;
      if (f.atk !== last) {
        timeline.push(f.atk + '@' + t.toFixed(2));
        last = f.atk;
      }
    }
    return timeline.map((s) => s.split('@')[0]).join('>') + '|' + f.cd.toFixed(1);
  };
  const a = run(30),
    b = run(120);
  assert(a === b, 'honesty: 30fps and 120fps walk the same state timeline', `${a} vs ${b}`);
}

console.log(`\ndungeon-foes: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
