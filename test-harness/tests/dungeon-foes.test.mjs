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
  RAVAGER,
  IDOL,
  FLICKER,
  FLINCH_S,
  CORPSE_FADE_S,
  losClear,
  laneEnd,
  updateShot,
  killFoe,
} from '../../src/dungeon/foes.js';
import { MELEE_HIT_FLASH, GREATSWORD_COMBO, SMASH_PER_KILL } from '../../src/space/combatCore.js';
import { createCavernSim } from '../../src/dungeon/cavernSim.js';
import { allOf } from '../lib/harness.mjs';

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

// ═══════════════ THE RAVAGER (slice 2) ═══════════════
// an open-arena ctx: everything walkable, nothing blocks shots, straight paths,
// a shot collector, and a hit log.
const mkRavCtx = (player, dt, over = {}) => {
  const shots = [];
  const hits = [];
  return {
    ctx: {
      player,
      dt,
      findPath: openPath,
      repathS: 0.5,
      navWalkable: () => true,
      shotBlocked: () => false,
      spawnShot: (s) => shots.push(s),
      onPlayerHit: (dmg, knock, nx, ny) => hits.push({ dmg, knock, nx, ny }),
      ...over,
    },
    shots,
    hits,
  };
};

// ── R1. THE PLANTED LAW (Mac 2026-07-12: ranged units stand still) ──
{
  const P = { x: 100, y: 0 };
  const f = makeFoe(0, 0, 'ravager', 0);
  const { ctx, shots } = mkRavCtx(P, 1 / 60);
  // three full volleys: the ravager's position never changes by a single unit
  let volleys = 0,
    t = 0,
    lastAtk = 'idle',
    moved = false;
  while (t < 10 && volleys < 3) {
    updateFoe(f, ctx);
    t += 1 / 60;
    if (f.x !== 0 || f.y !== 0) moved = true;
    if (f.atk === 'recover' && lastAtk === 'volley') volleys++;
    lastAtk = f.atk;
  }
  assert(volleys === 3, 'planted: three volleys inside the window', `${volleys}`);
  assert(!moved, 'planted: it NEVER moves -- every volley fires from its ground');
  assert(shots.length === 9, 'planted: three 3-round volleys flew', `${shots.length}`);
  // out of reach: it tracks but never ignites
  const f2 = makeFoe(0, 0, 'ravager', 0);
  const far = { x: RAVAGER.RANGE + 60, y: 0 };
  const { ctx: c2 } = mkRavCtx(far, 1 / 60);
  for (let i = 0; i < 240; i++) updateFoe(f2, c2);
  assert(
    f2.atk === 'idle' && !f2.tele && f2.x === 0,
    'planted: out of reach = holds, still planted',
  );
}

// ── R2. lane lock + blind-fire honesty ──
{
  const P = { x: 150, y: 0 };
  const f = makeFoe(0, 0, 'ravager', 0);
  const { ctx, shots, hits } = mkRavCtx(P, 1 / 60);
  while (f.atk !== 'root') updateFoe(f, ctx);
  assert(f.tele.kind === 'lane', 'lane: one locked lane stamps at ignition');
  const L = { x: f.tele.x, y: f.tele.y, dx: f.tele.dx, dy: f.tele.dy };
  P.x += 300;
  P.y -= 200;
  for (let i = 0; i < 30; i++) updateFoe(f, ctx);
  assert(
    f.tele && f.tele.dx === L.dx && f.tele.dy === L.dy && f.tele.x === L.x,
    'lane: the bearing is locked (aim never re-tracks)',
  );
  for (let i = 0; i < 200 && f.atk !== 'recover'; i++) updateFoe(f, ctx);
  assert(shots.length === RAVAGER.VOLLEY, 'lane: the volley fired', `${shots.length}`);
  const sctx = { dt: 1 / 60, player: P, shotBlocked: () => false, onPlayerHit: ctx.onPlayerHit };
  let live = shots.slice();
  for (let i = 0; i < 400 && live.length; i++)
    live = live.filter((s) => updateShot(s, sctx) && Math.hypot(s.x, s.y) < 2000);
  assert(hits.length === 0, 'lane: a fled player is missed by every round (blind-fire honesty)');
}

// ── R3. volley timing + the dodge grammar (stand = eat, sidestep = clean) ──
{
  const P = { x: 150, y: 0 };
  const f = makeFoe(0, 0, 'ravager', 0);
  const { ctx, shots, hits } = mkRavCtx(P, 1 / 60);
  while (f.atk !== 'root') updateFoe(f, ctx);
  const times = [];
  let t = 0;
  while (f.atk !== 'recover') {
    const n0 = shots.length;
    updateFoe(f, ctx);
    t += 1 / 60;
    if (shots.length > n0) times.push(t);
  }
  assert(times.length === 3, 'volley: exactly three rounds');
  const gaps = [times[1] - times[0], times[2] - times[1]];
  assert(
    allOf(gaps, (g) => Math.abs(g - RAVAGER.VOLLEY_GAP) <= 1 / 45),
    'volley: rounds ride the 0.16s gap',
    gaps.map((g) => g.toFixed(3)).join(','),
  );
  const sctx = { dt: 1 / 60, player: P, shotBlocked: () => false, onPlayerHit: ctx.onPlayerHit };
  let live = shots.slice();
  for (let i = 0; i < 400 && live.length; i++) live = live.filter((s) => updateShot(s, sctx));
  assert(
    hits.length === 3 &&
      allOf(
        hits,
        (h) =>
          h.dmg === RAVAGER.DMG &&
          Math.abs(h.nx - shots[0].dx) < 1e-9 &&
          Math.abs(h.ny - shots[0].dy) < 1e-9,
      ),
    'volley: a standing player eats all three, knocked down the locked lane',
    `${hits.length}`,
  );
  const P2 = { x: 150, y: 0 };
  const f2 = makeFoe(0, 0, 'ravager', 0);
  const { ctx: c2, shots: s2, hits: h2 } = mkRavCtx(P2, 1 / 60);
  while (f2.atk !== 'root') updateFoe(f2, c2);
  P2.y += RAVAGER.LANE_W / 2 + RAVAGER.SHOT_R + 3;
  for (let i = 0; i < 200 && f2.atk !== 'recover'; i++) updateFoe(f2, c2);
  const sctx2 = { dt: 1 / 60, player: P2, shotBlocked: () => false, onPlayerHit: c2.onPlayerHit };
  let live2 = s2.slice();
  for (let i = 0; i < 400 && live2.length; i++)
    live2 = live2.filter((s) => updateShot(s, sctx2) && Math.hypot(s.x, s.y) < 2000);
  assert(h2.length === 0, 'dodge: the sidestep out of the lane costs zero');
}

// ── R4. walls: lanes end at rock, shots die on it ──
{
  // a wall at x = 60: shotBlocked past it
  const blocked = (x) => x >= 60;
  const ctx = { shotBlocked: blocked };
  assert(!losClear(ctx, 0, 0, 100, 0), 'walls: LOS breaks through rock');
  assert(losClear(ctx, 0, 0, 50, 0), 'walls: LOS holds short of it');
  const len = laneEnd(ctx, 0, 0, 1, 0, RAVAGER.LANE_MAX);
  assert(len >= 51 && len <= 60, 'walls: the lane ends at the wall face', `${len}`);
  const s = { x: 0, y: 0, dx: 1, dy: 0, speed: 220, r: 4, dmg: 9, knock: 70 };
  const sctx = { dt: 1 / 60, player: { x: 500, y: 500 }, shotBlocked: blocked };
  let alive = true;
  for (let i = 0; i < 100 && alive; i++) alive = updateShot(s, sctx);
  assert(!alive && s.x <= 63, 'walls: the round dies on the rock', s.x.toFixed(1));
}

// ── R5. LOS holds fire: the geometry is the player's cover ──
{
  // a wall between them: it faces the bearing but never charges; the wall falls
  // (LOS restored) and it ignites from the same ground.
  let wallUp = true;
  const wall = (x, y) => wallUp && x >= 40 && x <= 46 && y >= -60 && y <= 60;
  const P = { x: 100, y: 0 };
  const f = makeFoe(0, 0, 'ravager', 0);
  const { ctx } = mkRavCtx(P, 1 / 60, { shotBlocked: (x, y) => wall(x, y) });
  for (let i = 0; i < 240; i++) updateFoe(f, ctx);
  assert(f.atk === 'idle' && !f.tele, 'los: no sight = holds fire');
  assert(f.x === 0 && f.y === 0, 'los: holding fire does not mean walking');
  wallUp = false;
  for (let i = 0; i < 10 && f.atk !== 'root'; i++) updateFoe(f, ctx);
  assert(
    f.atk === 'root' && losClear(ctx, f.x, f.y, P.x, P.y),
    'los: sight restored = it ignites in place',
  );
}

// ── R6. the between-volley beat: RECOVER paces the gun, then it re-charges in place ──
{
  const P = { x: 100, y: 0 };
  const f = makeFoe(0, 0, 'ravager', 0);
  const { ctx } = mkRavCtx(P, 1 / 60);
  while (f.atk !== 'recover') updateFoe(f, ctx);
  let t = 0;
  while (f.atk === 'recover') {
    updateFoe(f, ctx);
    t += 1 / 60;
  }
  assert(
    t >= RAVAGER.RECOVER - 1 / 30 && t <= RAVAGER.RECOVER + 1 / 30,
    'pace: the recover beat runs full',
    t.toFixed(3),
  );
  for (let i = 0; i < 5 && f.atk !== 'root'; i++) updateFoe(f, ctx);
  assert(
    f.atk === 'root' && f.tele.x === 0 && f.tele.y === 0,
    'pace: the next lane fires from the same ground',
  );
}

// ── R7. a mid-charge kill drops the lane; frame-rate honesty ──
{
  const P = { x: 100, y: 0 };
  const f = makeFoe(0, 0, 'ravager', 0);
  const { ctx } = mkRavCtx(P, 1 / 60);
  while (f.atk !== 'root') updateFoe(f, ctx);
  hitFoe(f, RAVAGER.HP);
  assert(f.dead && f.tele === null, 'kill: a mid-charge death drops the locked lane');

  const run = (fps) => {
    const P2 = { x: 100, y: 0 };
    const f2 = makeFoe(0, 0, 'ravager', 0);
    const { ctx: c2, shots: s2 } = mkRavCtx(P2, 1 / fps);
    let t = 0,
      last = '',
      tl = [];
    while (t < 4) {
      updateFoe(f2, c2);
      t += 1 / fps;
      if (f2.atk !== last) {
        tl.push(f2.atk);
        last = f2.atk;
      }
    }
    return tl.join('>') + '|' + s2.length;
  };
  const a = run(30),
    b = run(120);
  assert(a === b, 'honesty: 30fps and 120fps walk the same ravager timeline', `${a} vs ${b}`);
}

// ═══════════════ THE IDOL (slice 3) ═══════════════
// ── I1. planted + the long lane + hitscan grammar ──
{
  // stand in the strip: exactly one hit, at the fill instant, knocked down-lane
  const P = { x: 200, y: 0 };
  const f = makeFoe(0, 0, 'idol', 0);
  const { ctx, hits } = mkRavCtx(P, 1 / 60);
  let t = 0,
    igniteT = -1,
    hitT = -1;
  while (t < 4 && hitT < 0) {
    const h0 = hits.length;
    updateFoe(f, ctx);
    t += 1 / 60;
    if (f.atk === 'root' && igniteT < 0) igniteT = t;
    if (hits.length > h0) hitT = t;
  }
  assert(f.x === 0 && f.y === 0, 'idol: planted -- it never moved');
  assert(
    hits.length === 1 && hits[0].dmg === IDOL.DMG,
    'idol: standing in the lane = exactly one heavy hit',
  );
  assert(
    Math.abs(hitT - igniteT - IDOL.CHARGE) <= 1 / 30,
    'idol: the beam fires at the instant the fill lands',
    (hitT - igniteT).toFixed(3),
  );
  assert(
    Math.abs(hits[0].nx - 1) < 1e-9 && hits[0].knock === IDOL.KNOCK,
    'idol: knocked down the lane',
  );
  assert(f.atk === 'recover' && f.beam, 'idol: recover + the beam afterglow');
  let rt = 0;
  const lx = f.x;
  while (f.atk === 'recover') {
    updateFoe(f, ctx);
    rt += 1 / 60;
  }
  assert(
    rt >= IDOL.RECOVER - 1 / 30 && rt <= IDOL.RECOVER + 1 / 30 && f.x === lx,
    'idol: the widest punish window, rooted',
    rt.toFixed(2),
  );
}

// ── I2. hitscan honesty: clear before the fill = zero; enter after = zero ──
{
  const P = { x: 200, y: 0 };
  const f = makeFoe(0, 0, 'idol', 0);
  const { ctx, hits } = mkRavCtx(P, 1 / 60);
  while (f.atk !== 'root') updateFoe(f, ctx);
  P.y += IDOL.LANE_W / 2 + 4; // clear the strip during the charge
  while (f.atk === 'root') updateFoe(f, ctx);
  assert(hits.length === 0, 'honesty: out of the strip at the instant = zero');
  // re-enter right after the beam: still zero (hitscan is one instant, not a lingering wall)
  P.y = 0;
  for (let i = 0; i < 30; i++) updateFoe(f, ctx);
  assert(hits.length === 0, 'honesty: stepping in AFTER the beam costs nothing');
}

// ── I3. the long lane: wall-to-wall reach, rock cuts it ──
{
  const wall = (x) => x >= 240;
  const P = { x: 200, y: 0 };
  const f = makeFoe(0, 0, 'idol', 0);
  const { ctx } = mkRavCtx(P, 1 / 60, { shotBlocked: (x, y) => wall(x) });
  while (f.atk !== 'root') updateFoe(f, ctx);
  assert(
    f.tele.len >= 231 && f.tele.len <= 240,
    'long lane: runs to the rock face',
    `${f.tele.len}`,
  );
  // open ground: the cap is the only limit
  const f2 = makeFoe(0, 0, 'idol', 0);
  const P2 = { x: 200, y: 0 };
  const { ctx: c2 } = mkRavCtx(P2, 1 / 60);
  while (f2.atk !== 'root') updateFoe(f2, c2);
  assert(f2.tele.len === IDOL.LANE_MAX, 'long lane: open ground runs the full cap');
  // a player BEHIND the idol relative to the lane: never hit (along < 0)
  const P3 = { x: -60, y: 0 };
  const f3 = makeFoe(0, 0, 'idol', 0);
  const { ctx: c3, hits: h3 } = mkRavCtx(P3, 1 / 60);
  while (f3.atk !== 'root') updateFoe(f3, c3);
  P3.x = -40; // behind the muzzle along the (locked) bearing? the lane locked TOWARD -x...
  // the lane locked toward the player at (-60, 0): dx = -1. Move the player PAST the idol
  // to +x: now along < 0 -- behind the beam.
  P3.x = 50;
  while (f3.atk === 'root') updateFoe(f3, c3);
  assert(h3.length === 0, 'long lane: behind the muzzle is outside the beam');
}

// ── I4. mid-charge kill drops the lane; LOS holds fire; frame honesty ──
{
  const P = { x: 200, y: 0 };
  const f = makeFoe(0, 0, 'idol', 0);
  const { ctx } = mkRavCtx(P, 1 / 60);
  while (f.atk !== 'root') updateFoe(f, ctx);
  hitFoe(f, IDOL.HP);
  assert(f.dead && f.tele === null, 'idol: a mid-charge kill drops the lane');

  const wallUpCtx = mkRavCtx({ x: 200, y: 0 }, 1 / 60, { shotBlocked: (x) => x >= 90 && x <= 96 });
  const f2 = makeFoe(0, 0, 'idol', 0);
  for (let i = 0; i < 240; i++) updateFoe(f2, wallUpCtx.ctx);
  assert(f2.atk === 'idle' && !f2.tele && f2.x === 0, 'idol: no sight = holds fire, planted');

  const run = (fps) => {
    const P2 = { x: 200, y: 0 };
    const f3 = makeFoe(0, 0, 'idol', 0);
    const { ctx: c3, hits: h3 } = mkRavCtx(P2, 1 / fps);
    let t = 0,
      last = '',
      tl = [];
    while (t < 4) {
      updateFoe(f3, c3);
      t += 1 / fps;
      if (f3.atk !== last) {
        tl.push(f3.atk);
        last = f3.atk;
      }
    }
    return tl.join('>') + '|' + h3.length;
  };
  assert(run(30) === run(120), 'idol: 30fps and 120fps walk the same timeline');
}

// ═══════════════ THE FLICKER (slice 4) ═══════════════
// ── F1. the cycle: solid window -> phase -> locked circle -> strike -> solid ──
{
  const P = { x: 60, y: 0 };
  const f = makeFoe(0, 0, 'flicker', 0);
  const { ctx, hits } = mkRavCtx(P, 1 / 60);
  assert(!f.phased && f.atk === 'idle', 'flicker: spawns SOLID with the window running');
  // ride the first window out
  let t = 0;
  while (f.atk === 'idle') {
    updateFoe(f, ctx);
    t += 1 / 60;
  }
  assert(
    t >= FLICKER.SOLID - 1 / 30 && t <= FLICKER.SOLID + 1 / 30,
    'flicker: the solid window runs full',
    t.toFixed(2),
  );
  assert(f.phased && f.atk === 'phase', 'flicker: then it is OUT of the world');
  // the gap, then the circle stamps ON the player
  while (f.atk === 'phase') updateFoe(f, ctx);
  assert(
    f.tele && f.tele.x === P.x && f.tele.y === P.y,
    'flicker: the circle stamps on the player',
  );
  const lock = { x: f.tele.x, y: f.tele.y };
  P.x += 200; // sprint away: the circle must not move
  for (let i = 0; i < 10; i++) updateFoe(f, ctx);
  assert(
    f.tele.x === lock.x && f.tele.y === lock.y,
    'flicker: the circle is LOCKED (never re-tracks)',
  );
  // it fills, materializes at the centre -- the fled player is clean
  while (f.atk === 'mat') updateFoe(f, ctx);
  assert(
    f.x === lock.x && f.y === lock.y && !f.phased,
    'flicker: materializes at the locked centre, solid',
  );
  assert(hits.length === 0, 'flicker: dodging the circle = zero damage');
}

// ── F2. eating the materialize + phased untouchability ──
{
  const P = { x: 60, y: 0 };
  const f = makeFoe(0, 0, 'flicker', 0);
  const { ctx, hits } = mkRavCtx(P, 1 / 60);
  // while SOLID it can be hurt
  assert(
    hitFoe(f, 1) === false && f.hp === FLICKER.HP - 1,
    'flicker: solid = touchable (flinch, damage)',
  );
  while (f.atk !== 'phase') updateFoe(f, ctx);
  // while PHASED it cannot -- no damage, no flinch, no kill
  const hpBefore = f.hp;
  assert(
    hitFoe(f, 99) === false && f.hp === hpBefore && !f.dead && f.hitT <= 0,
    'flicker: phased = untouchable',
  );
  // stand on the circle: eat the strike exactly once, knocked outward
  while (f.atk !== 'mat') updateFoe(f, ctx);
  for (let i = 0; i < 120 && f.atk === 'mat'; i++) updateFoe(f, ctx);
  assert(
    hits.length === 1 &&
      hits[0].dmg === FLICKER.DMG &&
      Math.abs(Math.hypot(hits[0].nx, hits[0].ny) - 1) < 1e-6,
    'flicker: standing on the circle eats the strike once, unit knock',
  );
  // now SOLID: kill it in the window
  assert(hitFoe(f, FLICKER.HP) === true && f.dead, 'flicker: the solid window is the kill');
}

// ── F3. range gate + frame honesty ──
{
  // player beyond RANGE at window end: it stays solid on re-check beats, never phases
  const P = { x: FLICKER.RANGE + 100, y: 0 };
  const f = makeFoe(0, 0, 'flicker', 0);
  const { ctx } = mkRavCtx(P, 1 / 60);
  for (let i = 0; i < 300; i++) updateFoe(f, ctx);
  assert(!f.phased && f.atk === 'idle', 'flicker: out of range = stays solid, waiting');
  const run = (fps) => {
    const P2 = { x: 60, y: 0 };
    const f2 = makeFoe(0, 0, 'flicker', 0);
    const { ctx: c2, hits: h2 } = mkRavCtx(P2, 1 / fps);
    let t = 0,
      last = '',
      tl = [];
    while (t < 4) {
      updateFoe(f2, c2);
      t += 1 / fps;
      if (f2.atk !== last) {
        tl.push(f2.atk);
        last = f2.atk;
      }
    }
    return tl.join('>') + '|' + h2.length;
  };
  assert(run(30) === run(120), 'flicker: 30fps and 120fps walk the same timeline');
}

if (failed > 0) process.exit(1);

// ── THE DAMAGE MODEL IS THE SURFACE'S (Mac 2026-07-21: "it all needs to be 1 to 1") ──
// hitFoe used to carry its own: its own flinch constant (0.18, commented "the surface
// pattern" -- the same number in two files with nothing making them agree) and its own knock
// fields. It delegates to combatCore.applyHit now, and keeps only what the surface has no
// equivalent of: the phased guard, and the death bookkeeping.
{
  const flinchShared = FLINCH_S === MELEE_HIT_FLASH;
  assert(flinchShared, 'foes: the flinch IS the surface constant, not a copy of its value');

  const a = makeFoe(0, 0, 'husk', 0);
  assert(a.vx === 0 && a.vy === 0, 'foes: knock velocity starts at zero, not undefined');
  // applyHit ADDS to the velocity where this file used to assign; an uninitialised field
  // made that NaN, and a corpse with a NaN position simply vanishes.
  const before = a.hp;
  hitFoe(a, 1, 1, 0, 40);
  assert(a.hp === before - 1, 'foes: a hit takes its damage');
  assert(a.hitT === MELEE_HIT_FLASH, 'foes: and flashes for the surface duration');
  assert(a.vx === 0, 'foes: a non-fatal hit does NOT knock -- kill only, both scenes');

  let killed = false,
    guard = 0;
  while (!killed && guard++ < 20) killed = hitFoe(a, 1, 1, 0, 40);
  assert(killed && a.dead, 'foes: it dies');
  assert(Number.isFinite(a.vx) && a.vx > 0, 'foes: the corpse carries the blow', String(a.vx));
  assert(a.tele === null && a.atk === 'idle', 'foes: and the roster bookkeeping still runs');

  const phased = makeFoe(0, 0, 'flicker', 0);
  phased.phased = true;
  const hp0 = phased.hp;
  hitFoe(phased, 1, 1, 0, 40);
  assert(phased.hp === hp0, 'foes: a phased body takes nothing -- the flicker law survives');
}

// ── BOTH WEAPONS, AND A KILL IS A KILL WHATEVER LANDED IT ──
// The heavybolt was not wired underground at all. Wiring it exposed a split: applyHit writes
// the hp, but what DEATH means to this roster lived inside hitFoe -- so a bolted body took
// damage past zero, was knocked across the room, and kept fighting. killFoe is that
// bookkeeping, and both paths call it.
{
  const bolted = makeFoe(0, 0, 'husk', 0);
  bolted.hp = 0; // as applyHit would leave it
  assert(!bolted.dead, 'foes: hp at zero is not yet death -- the bookkeeping has to run');
  assert(killFoe(bolted), 'foes: killFoe finalises it');
  assert(bolted.dead && bolted.tele === null && bolted.atk === 'idle',
    'foes: and drops the telegraph with the body, whatever landed the blow');
  assert(!killFoe(bolted), 'foes: killing a corpse twice does nothing');

  const alive = makeFoe(0, 0, 'husk', 0);
  assert(!killFoe(alive), 'foes: a living body is not killed by the bookkeeping alone');
  assert(!alive.dead, 'foes: and stays alive');
}


// ── THE SMASH METER AND THE COUP (Mac 2026-07-21: 1 to 1 with the surface) ──
// Charged by kills whatever landed them, spent on a finisher that clears the room. The
// surface's three conditions: the button was pressed, the gauge is FULL, and no flash is
// already running -- so a tap during hitstop is not lost and a held button cannot fire twice.
{
  const mk = () => {
    const s = createCavernSim({ field: { walkable: () => true, hfAt: () => -13 }, combo: GREATSWORD_COMBO });
    s.setWorld({ comp: null, nav: null, encRoll: null, zone: { active: false, takeSpawn: () => null, waveI: 0 } });
    s.place(0, 0);
    return s;
  };
  const s = mk();
  assert(s.smash === 0, 'smash: the gauge starts empty');
  s.requestSmash();
  s.step(0.016, 0, 0);
  assert(s.smashFlash === 0, 'smash: an empty gauge fires nothing');

  s.smash = 1;
  const f = makeFoe(40, 0, 'husk', 0);
  s.foes.push(f);
  s.requestSmash();
  s.step(0.016, 0, 0);
  assert(s.smashFlash > 0, 'smash: a full gauge fires');
  assert(s.smash === 0, 'smash: and spends it');
  assert(f.dead, 'smash: everything standing goes down');
  assert(Math.abs(Math.hypot(f.vx, f.vy) - 380) < 1, 'smash: launched at the surface speed', String(Math.hypot(f.vx, f.vy).toFixed(0)));

  // a second tap while the flash runs must not fire again
  const before = s.smashFlash;
  s.smash = 1;
  s.requestSmash();
  s.step(0.016, 0, 0);
  assert(s.smash === 1, 'smash: it will not fire twice through one flash');
  void before;

  // the gauge charges on a kill, at the surface's rate
  const t = mk();
  const g = makeFoe(30, 0, 'husk', 0);
  t.foes.push(g);
  for (let i = 0; i < 300 && !g.dead; i++) t.step(0.016, 0, 0);
  assert(g.dead, 'smash: the husk dies to the string');
  assert(Math.abs(t.smash - SMASH_PER_KILL) < 1e-9, 'smash: one kill charges SMASH_PER_KILL', String(t.smash));
}

console.log(`\ndungeon-foes: ${passed} passed, ${failed} failed`);
