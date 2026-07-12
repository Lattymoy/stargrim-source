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
  FLINCH_S,
  CORPSE_FADE_S,
  losClear,
  laneEnd,
  updateShot,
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
  assert(
    shots.length === 18,
    'planted: three volleys of 3 PAIRS flew (6 rounds each)',
    `${shots.length}`,
  );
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

// ── R2. THE TWIN V: seam geometry, both lanes lock, blind-fire honesty ──
{
  const P = { x: 150, y: 0 };
  const f = makeFoe(0, 0, 'ravager', 0);
  const { ctx, shots, hits } = mkRavCtx(P, 1 / 60);
  while (f.atk !== 'root') updateFoe(f, ctx);
  assert(f.tele.kind === 'lanes' && f.tele.lanes.length === 2, 'twin: two lanes stamp at ignition');
  // seam geometry: the player at lock stands OUTSIDE both lanes, inside the seam --
  // distance from the player to each lane centreline sits in (W/2, W/2 + SEAM]
  const distToLane = (ln) => {
    // point-to-ray distance from the lane's OWN barrel along (dx, dy)
    const rx = P.x - ln.ox,
      ry = P.y - ln.oy;
    const t = Math.max(0, rx * ln.dx + ry * ln.dy);
    return Math.hypot(rx - ln.dx * t, ry - ln.dy * t);
  };
  const d0 = distToLane(f.tele.lanes[0]),
    d1 = distToLane(f.tele.lanes[1]);
  const centre = RAVAGER.LANE_W / 2 + RAVAGER.SEAM / 2; // centred: equidistant, exactly this
  assert(
    Math.abs(d0 - centre) < 0.5 && Math.abs(d1 - centre) < 0.5,
    'twin: the lock position is CENTRED in the constant seam corridor',
    `${d0.toFixed(1)}, ${d1.toFixed(1)} vs ${centre}`,
  );
  // split barrels: the lanes never share an origin, and the strips never overlap
  const g0 = f.tele.lanes[0],
    g1 = f.tele.lanes[1];
  const barrelGap = Math.hypot(g1.ox - g0.ox, g1.oy - g0.oy);
  assert(
    Math.abs(barrelGap - (RAVAGER.SEAM + RAVAGER.LANE_W)) < 1e-6,
    'twin: split barrels -- centrelines a full seam + width apart, strips never touch',
    barrelGap.toFixed(1),
  );
  assert(
    g0.dx === g1.dx && g0.dy === g1.dy,
    'twin: the lanes run parallel down the locked bearing',
  );
  // both lanes LOCK: the player sprints, neither bearing moves
  const L0 = { ...f.tele.lanes[0] },
    L1 = { ...f.tele.lanes[1] };
  P.x += 300;
  P.y -= 200;
  for (let i = 0; i < 30; i++) updateFoe(f, ctx);
  assert(
    f.tele.lanes[0].dx === L0.dx &&
      f.tele.lanes[0].dy === L0.dy &&
      f.tele.lanes[1].dx === L1.dx &&
      f.tele.lanes[1].dy === L1.dy,
    'twin: both bearings are locked (aim never re-tracks)',
  );
  // fly the volley at the fled player: every round misses
  for (let i = 0; i < 200 && f.atk !== 'recover'; i++) updateFoe(f, ctx);
  assert(shots.length === RAVAGER.VOLLEY * 2, 'twin: the volley fired in pairs', `${shots.length}`);
  const sctx = { dt: 1 / 60, player: P, shotBlocked: () => false, onPlayerHit: ctx.onPlayerHit };
  let live = shots.slice();
  for (let i = 0; i < 400 && live.length; i++)
    live = live.filter((s) => updateShot(s, sctx) && Math.hypot(s.x, s.y) < 2000);
  assert(hits.length === 0, 'twin: a fled player is missed by every round (blind-fire honesty)');
}

// ── R3. THE DODGE GRAMMAR: holding the seam threads, the sidestep eats a lane ──
{
  // hold perfectly still: every round passes on both sides -- the thread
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
  assert(times.length === 3, 'dodge: three pair-pulls');
  const gaps = [times[1] - times[0], times[2] - times[1]];
  assert(
    gaps.every((g) => Math.abs(g - RAVAGER.VOLLEY_GAP) <= 1 / 45),
    'dodge: pairs ride the 0.16s gap',
    gaps.map((g) => g.toFixed(3)).join(','),
  );
  const sctx = { dt: 1 / 60, player: P, shotBlocked: () => false, onPlayerHit: ctx.onPlayerHit };
  let live = shots.slice();
  for (let i = 0; i < 400 && live.length; i++)
    live = live.filter((s) => updateShot(s, sctx) && Math.hypot(s.x, s.y) < 2000);
  assert(hits.length === 0, 'dodge: HOLDING the seam threads all six rounds');

  // the panic sidestep: one seam-width lateral puts you in a lane -- rounds land
  const P2 = { x: 150, y: 0 };
  const f2 = makeFoe(0, 0, 'ravager', 0);
  const { ctx: c2, shots: s2, hits: h2 } = mkRavCtx(P2, 1 / 60);
  while (f2.atk !== 'root') updateFoe(f2, c2);
  P2.y += RAVAGER.SEAM / 2 + RAVAGER.LANE_W / 2 + 1; // into the upper lane
  for (let i = 0; i < 200 && f2.atk !== 'recover'; i++) updateFoe(f2, c2);
  const sctx2 = { dt: 1 / 60, player: P2, shotBlocked: () => false, onPlayerHit: c2.onPlayerHit };
  let live2 = s2.slice();
  for (let i = 0; i < 400 && live2.length; i++)
    live2 = live2.filter((s) => updateShot(s, sctx2) && Math.hypot(s.x, s.y) < 2000);
  assert(
    h2.length === 3 && h2.every((h) => h.dmg === RAVAGER.DMG),
    'dodge: the sidestep eats one full lane (three rounds)',
    `${h2.length}`,
  );

  // radial retreat along the seam: still threaded
  const P3 = { x: 150, y: 0 };
  const f3 = makeFoe(0, 0, 'ravager', 0);
  const { ctx: c3, shots: s3, hits: h3 } = mkRavCtx(P3, 1 / 60);
  while (f3.atk !== 'root') updateFoe(f3, c3);
  const step = 40 / 60; // walk-speed retreat straight down the bearing
  for (let i = 0; i < 200 && f3.atk !== 'recover'; i++) {
    P3.x += step;
    updateFoe(f3, c3);
  }
  const sctx3 = { dt: 1 / 60, player: P3, shotBlocked: () => false, onPlayerHit: c3.onPlayerHit };
  let live3 = s3.slice();
  for (let i = 0; i < 500 && live3.length; i++) {
    P3.x += step; // keeps retreating while rounds fly
    live3 = live3.filter((s) => updateShot(s, sctx3) && Math.hypot(s.x, s.y) < 3000);
  }
  assert(h3.length === 0, 'dodge: radial movement along the seam stays threaded');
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

console.log(`\ndungeon-foes: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
