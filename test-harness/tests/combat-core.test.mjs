// ═══════════════════════════════════════════════════════════════════════
// Combat core: the stop-to-attack combo timeline + pinball reflection.
//
//  1. comboAnim: continuous swing animation -- the active window covers the
//     whole cycle (no gaps), progress runs 0..1 inside each window, and the
//     cycle wraps so a held position loops the string.
//  2. strikesInWindow: each strike fires exactly once per cycle as comboT
//     sweeps its contact instant, correctly across cycle-boundary wraps, and
//     never fires when the clock stands still (the move-reset case).
//  3. inStrikeCone: range + forward-cone gating (and the ring case).
//  4. bounceInArena: a launched body is contained, its outward radial speed
//     flips with energy bleed, tangential motion is preserved -- on every
//     bearing -- and repeated bounces strictly lose energy (pinball decay).
//  5. addSmash: charges to a cap, never past, never below zero.
// ═══════════════════════════════════════════════════════════════════════
import {
  GREATSWORD_COMBO,
  HEAVYBOLT_COMBO,
  comboAnim,
  comboCycle,
  strikesInWindow,
  inStrikeCone,
  bounceInArena,
  addSmash,
  SMASH_PER_KILL,
  ENEMY_R,
  STOP_SPEED,
  BOLT_SPEED,
  BOLT_HITSTOP,
  MELEE_HIT_FLASH,
  BOLT_HIT_FLASH,
  hitstopFor,
  comboReach,
  holdsString,
  turnToward,
  stepInAdvance,
  applyHit,
  spawnBolt,
  updateBolts,
} from '../../src/space/combatCore.js';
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

// ── 1. the combo contract + comboAnim continuity ──
for (const def of [GREATSWORD_COMBO, HEAVYBOLT_COMBO]) {
  // structural contract: positive per-step durations, interior strike
  // instants, sane gap-close strides, a non-negative rest, real grace
  assert(
    allOf(def.steps, (w) => w.dur > 0 && w.strikeAt > 0 && w.strikeAt < 1),
    'combo: every step has a positive duration and an interior strike instant',
  );
  assert(
    allOf(def.steps, (w) => Number.isFinite(w.stepIn) && w.stepIn >= 0 && w.stepIn <= 20),
    'combo: gap-close strides are finite and bounded',
  );
  assert(def.rest >= 0 && def.grace > 0, 'combo: rest beat + grace window are sane');
  const cyc = comboCycle(def);
  assert(
    Math.abs(cyc - (def.steps.reduce((a, w) => a + w.dur, 0) + def.rest)) < 1e-9,
    'combo: the cycle is exactly the steps plus the rest beat',
  );

  // the steps walk cumulatively: just before each join the outgoing step is
  // at ~1; just after, the next step is at ~0 -- no gap, no overlap, no jump
  let joins = true;
  let acc = 0;
  for (let i = 0; i < def.steps.length; i++) {
    const before = comboAnim(def, acc + def.steps[i].dur - 1e-6);
    const after = comboAnim(def, acc + def.steps[i].dur + 1e-6);
    if (before.seq !== def.steps[i].seq || before.at < 0.999) joins = false;
    if (i + 1 < def.steps.length) {
      if (after.seq !== def.steps[i + 1].seq || after.at > 0.001) joins = false;
    } else if (def.rest > 0 && !after.idle) joins = false; // the rest beat follows the finisher
    acc += def.steps[i].dur;
  }
  assert(joins, 'combo: steps join seamlessly and the rest beat follows the finisher');

  // progress stays in [0,1], finite, on a valid seq, and idle appears ONLY
  // inside the rest gap -- across two full loops
  let ok = true;
  const stepsEnd = cyc - def.rest;
  for (let i = 0; i <= 800; i++) {
    const t = (i / 800) * cyc * 2;
    const a = comboAnim(def, t);
    if (!(a.at >= -1e-9 && a.at <= 1 + 1e-9) || !Number.isFinite(a.at)) ok = false;
    if (def.steps.findIndex((w) => w.seq === a.seq) < 0) ok = false;
    const inRest = ((t % cyc) + cyc) % cyc >= stepsEnd - 1e-9;
    if (
      def.rest > 1e-9 &&
      a.idle !== inRest &&
      Math.abs((((t % cyc) + cyc) % cyc) - stepsEnd) > 1e-6
    )
      ok = false;
  }
  assert(ok, 'combo: progress bounded + idle reported exactly in the rest gap, across the loop');

  const a0 = comboAnim(def, 0);
  assert(a0 && a0.at >= 0 && !a0.idle, 'combo: t=0 resolves cleanly into the first step');
}

// ── 2. strikesInWindow firing + anim alignment ──
{
  const def = GREATSWORD_COMBO;
  const cyc = comboCycle(def);
  // sweeping one full loop in fine increments fires every step exactly once
  const counts = new Map();
  let prev = 0;
  const N = 5000;
  for (let i = 1; i <= N; i++) {
    const cur = (i / N) * cyc;
    for (const w of strikesInWindow(def, prev, cur))
      counts.set(w.seq, (counts.get(w.seq) || 0) + 1);
    prev = cur;
  }
  let eachOnce = true;
  for (const w of def.steps) if ((counts.get(w.seq) || 0) !== 1) eachOnce = false;
  assert(eachOnce, 'strikes: each step fires exactly once per loop', JSON.stringify([...counts]));

  // across TWO loops, each fires twice (held ground keeps the string going)
  const c2 = new Map();
  prev = 0;
  for (let i = 1; i <= N; i++) {
    const cur = (i / N) * cyc * 2;
    for (const w of strikesInWindow(def, prev, cur)) c2.set(w.seq, (c2.get(w.seq) || 0) + 1);
    prev = cur;
  }
  let eachTwice = true;
  for (const w of def.steps) if ((c2.get(w.seq) || 0) !== 2) eachTwice = false;
  assert(eachTwice, 'strikes: the string loops -- each step fires twice over two loops');

  // a stalled clock (prev==cur) and a reset clock fire nothing
  assert(strikesInWindow(def, 0.5, 0.5).length === 0, 'strikes: a stalled clock fires nothing');
  assert(strikesInWindow(def, 0.9, 0.4).length === 0, 'strikes: a reset clock fires nothing');

  // ANIM <-> STRIKE LOCK: at each step's absolute strike instant, comboAnim
  // must report THAT step active at exactly strikeAt -- the impact frame the
  // scene resolves damage on is the frame the swing animation crosses the
  // target. (The old contract could drift these apart via the windups offset.)
  let aligned = true;
  let base = 0;
  for (const w of def.steps) {
    const ct = base + w.dur * w.strikeAt;
    const a = comboAnim(def, ct);
    if (a.seq !== w.seq || Math.abs(a.at - w.strikeAt) > 1e-6) aligned = false;
    base += w.dur;
  }
  assert(aligned, 'strikes: damage instants sit exactly on the swing animation impact frames');

  // strike instants are strictly ordered through the string
  let ordered = true;
  let lastCt = -1;
  base = 0;
  for (const w of def.steps) {
    const ct = base + w.dur * w.strikeAt;
    if (ct <= lastCt) ordered = false;
    lastCt = ct;
    base += w.dur;
  }
  assert(ordered, 'strikes: the string lands in order');

  // the finisher is the LAST beat, is heavy, and out-launches every light
  const fin = def.steps[def.steps.length - 1];
  assert(fin.heavy && fin.knock >= 200, 'strikes: the finisher is the heavy launching beat');
  assert(
    def.steps.filter((w) => !w.heavy).every((w) => w.knock < fin.knock),
    'strikes: light beats launch far less than the finisher',
  );
}

// ── 3. inStrikeCone ──
{
  // straight ahead, in range, narrow cone -> hit
  assert(inStrikeCone(10, 0, 26, 0, 0.5), 'cone: target dead ahead in range is hit');
  // behind, narrow cone -> miss
  assert(!inStrikeCone(-10, 0, 26, 0, 0.5), 'cone: target behind a narrow cone is missed');
  // out of range -> miss even dead ahead
  assert(!inStrikeCone(40, 0, 26, 0, 0.5), 'cone: out of range is missed');
  // a full ring (arc >= PI) hits any bearing in range
  let ring = true;
  for (let a = 0; a < 6.283; a += 0.2)
    if (!inStrikeCone(Math.cos(a) * 10, Math.sin(a) * 10, 26, 0, Math.PI)) ring = false;
  assert(ring, 'cone: a full-ring arc hits every bearing in range');
  // the cone respects facing: aim left, target left -> hit
  assert(inStrikeCone(-10, 0, 26, Math.PI, 0.6), 'cone: rotating the aim rotates the cone');
}

// ── 4. pinball reflection ──
{
  // inside: untouched
  const ins = bounceInArena(5, 0, 10, 0, 0, 0, 100);
  assert(!ins.hit && ins.x === 5 && ins.vx === 10, 'bounce: a body inside the ring is untouched');

  // a body driven outward is clamped to the wall and its outward speed flips
  const b = bounceInArena(120, 0, 80, 0, 0, 0, 100, 0.6);
  assert(b.hit, 'bounce: a body past the wall is caught');
  assert(Math.abs(Math.hypot(b.x, b.y) - 100) < 1e-6, 'bounce: clamped onto the ring');
  assert(b.vx < 0, 'bounce: outward radial velocity flips inward', `vx=${b.vx}`);

  // energy strictly drops on a bounce (restitution < 1)
  const speedBefore = Math.hypot(80, 0);
  const speedAfter = Math.hypot(b.vx, b.vy);
  assert(
    speedAfter < speedBefore,
    'bounce: a bounce bleeds energy',
    `${speedAfter.toFixed(1)} < ${speedBefore}`,
  );

  // tangential motion is preserved: hit the +x wall moving purely tangentially
  // (+y) and the y component survives
  const tang = bounceInArena(100, 0, 0, 50, 0, 0, 100, 0.6, 0);
  assert(Math.abs(tang.vy - 50) < 1e-6, 'bounce: tangential velocity is preserved');

  // repeated bounces decay toward rest -- a body fired hard settles, never gains
  let x = 0,
    y = 0,
    vx = 300,
    vy = 170,
    maxSpeed = Math.hypot(vx, vy);
  for (let i = 0; i < 400; i++) {
    x += vx * 0.016;
    y += vy * 0.016;
    vx *= 0.94;
    vy *= 0.94; // ground friction
    const r = bounceInArena(x, y, vx, vy, 0, 0, 100, 0.62);
    x = r.x;
    y = r.y;
    vx = r.vx;
    vy = r.vy;
    if (Math.hypot(vx, vy) > maxSpeed + 1e-6) maxSpeed = -1; // flag any energy gain
    if (Math.hypot(x, y) > 100 + 1e-6) maxSpeed = -2; // flag any escape
  }
  assert(
    maxSpeed > 0,
    'bounce: repeated bounces never gain energy or escape the ring',
    `${maxSpeed}`,
  );

  // every bearing: an outward shot is contained
  let allIn = true;
  for (let a = 0; a < 6.283; a += 0.05) {
    const r = bounceInArena(
      Math.cos(a) * 200,
      Math.sin(a) * 200,
      Math.cos(a) * 100,
      Math.sin(a) * 100,
      7,
      -3,
      80,
      0.6,
    );
    if (Math.hypot(r.x - 7, r.y + 3) > 80 + 1e-6) allIn = false;
    // the reflected radial component must point inward
    const nx = (r.x - 7) / 80,
      ny = (r.y + 3) / 80;
    if (r.vx * nx + r.vy * ny > 1e-6) allIn = false;
  }
  assert(allIn, 'bounce: contains + reflects inward on every bearing');
}

// ── 5. smash meter ──
{
  assert(addSmash(0, SMASH_PER_KILL) === SMASH_PER_KILL, 'smash: a kill charges the meter');
  assert(addSmash(0.95, 0.2) === 1, 'smash: charge caps at 1');
  assert(addSmash(0.5, -1) === 0, 'smash: never drops below 0');
  const kills = Math.ceil(1 / SMASH_PER_KILL);
  let m = 0;
  for (let i = 0; i < kills; i++) m = addSmash(m, SMASH_PER_KILL);
  assert(m === 1, 'smash: a full gauge in the expected number of kills', `${kills} kills`);
}

// ── SHARED COMBAT LAW (extraction contract: drift breaks HERE, not in play) ──
{
  assert(
    ENEMY_R === 6 &&
      STOP_SPEED === 7 &&
      BOLT_SPEED === 340 &&
      BOLT_HITSTOP === 0.05 &&
      MELEE_HIT_FLASH === 0.18 &&
      BOLT_HIT_FLASH === 0.14,
    'law: the constants hold',
  );
  assert(
    hitstopFor({ heavy: true }) === 0.12 &&
      hitstopFor({ heavy: false, seq: 1 }) === 0.05 &&
      hitstopFor({ heavy: false, seq: 0 }) === 0.045,
    'law: hitstop table heavy/aerial/light',
  );
  assert(
    comboReach({ steps: [{ range: 30 }, { range: 34 }, { range: 28 }] }) === 34 + ENEMY_R,
    'law: comboReach = max range + body radius',
  );
  assert(
    holdsString({
      stopped: true,
      blocked: false,
      inReach: true,
      active: false,
      graceT: 0,
      grace: 0.5,
    }),
    'law: stopped + inReach runs the string',
  );
  assert(
    !holdsString({
      stopped: false,
      blocked: false,
      inReach: true,
      active: true,
      graceT: 0,
      grace: 0.5,
    }),
    'law: moving never runs the string',
  );
  assert(
    holdsString({
      stopped: true,
      blocked: false,
      inReach: false,
      active: true,
      graceT: 0.3,
      grace: 0.5,
    }),
    'law: grace bridges a target gap',
  );
  assert(
    !holdsString({
      stopped: true,
      blocked: false,
      inReach: false,
      active: true,
      graceT: 0.6,
      grace: 0.5,
    }),
    'law: grace expires',
  );
  assert(
    !holdsString({
      stopped: true,
      blocked: true,
      inReach: true,
      active: true,
      graceT: 0,
      grace: 0.5,
    }),
    'law: blocked kills the string',
  );
  assert(
    Math.abs(turnToward(0.1, -0.1, 12, 1) - -0.1) < 1e-9,
    'law: turnToward reaches at the rate cap',
  );
  const wTw = turnToward(Math.PI - 0.05, -(Math.PI - 0.05), 30, 1);
  assert(Math.abs(wTw) > Math.PI - 0.06, 'law: turnToward wraps the short way', String(wTw));
  const wS = { strikeAt: 0.5, stepIn: 10, dur: 0.46, range: 30 };
  assert(stepInAdvance(wS, 0.2, 30, 0.016) > 0, 'law: step-in advances through the windup');
  assert(stepInAdvance(wS, 0.2, 30 * 0.55, 0.016) === 0, 'law: step-in stops at ideal range');
  assert(stepInAdvance(wS, 0.2, 30 * 0.55 + 0.01, 1) <= 0.0101, 'law: step-in never overshoots');
  assert(stepInAdvance(wS, 0.6, 30, 0.016) === 0, 'law: step-in off past the strike');
  const tH = { hp: 50, vx: 0, vy: 0, hitT: 0 };
  applyHit(tH, { dmg: 16, knock: 95 }, 1, 0, MELEE_HIT_FLASH);
  assert(
    tH.hp === 34 && tH.vx === 95 && tH.vy === 0 && tH.hitT === MELEE_HIT_FLASH,
    'law: applyHit = dmg + DIRECT knock + flash',
  );
  const bo1 = spawnBolt(0, 0, 1, 0, { range: 30, dmg: 20, knock: 120 });
  assert(
    bo1.sp === BOLT_SPEED && bo1.range === 30 + ENEMY_R && bo1.dmg === 20,
    'law: spawnBolt carries the law',
  );
  const boltsA = [bo1];
  const tgtA = { x: 10, y: 0, hp: 40, vx: 0, vy: 0, hitT: 0, dead: false };
  const res = updateBolts(boltsA, 0.05, [tgtA]);
  assert(
    res.impacts.length === 1 &&
      tgtA.hp === 20 &&
      tgtA.vx === 120 &&
      tgtA.hitT === BOLT_HIT_FLASH &&
      boltsA.length === 0,
    'law: bolt flies, impacts, applies (bolt flash), removes',
  );
  const boltsB = [spawnBolt(0, 0, 1, 0, { range: 10, dmg: 5, knock: 10 })];
  const resB = updateBolts(boltsB, 1, []);
  assert(
    boltsB.length === 0 && resB.fizzles.length === 1,
    'law: spent rounds fizzle at range (position reported)',
  );
  const lau = { x: 8, y: 0, hp: 40, vx: 0, vy: 0, hitT: 0, dead: false, launched: 1 };
  const boltsC = [spawnBolt(0, 0, 1, 0, { range: 40, dmg: 5, knock: 10 })];
  updateBolts(boltsC, 0.03, [lau], (t2) => t2.launched > 0);
  assert(lau.hp === 40, 'law: skip() excludes launched bodies');
  // knock-on-kill gate: with knockOnlyOnKill set, a SURVIVOR takes no knock and
  // holds position; only the killing blow imparts velocity (the pinball launch).
  const surv = { hp: 50, vx: 0, vy: 0, hitT: 0 };
  applyHit(surv, { dmg: 16, knock: 95 }, 1, 0, MELEE_HIT_FLASH, true);
  assert(
    surv.hp === 34 && surv.vx === 0 && surv.vy === 0,
    'law: knockOnlyOnKill -- a survivor holds position (no knock)',
  );
  const lethal = { hp: 10, vx: 0, vy: 0, hitT: 0 };
  applyHit(lethal, { dmg: 16, knock: 95 }, 1, 0, MELEE_HIT_FLASH, true);
  assert(
    lethal.hp === -6 && lethal.vx === 95,
    'law: knockOnlyOnKill -- the killing blow still launches',
  );
  const bSurv = { x: 10, y: 0, hp: 40, vx: 0, vy: 0, hitT: 0, dead: false };
  updateBolts(
    [spawnBolt(0, 0, 1, 0, { range: 30, dmg: 20, knock: 120 })],
    0.05,
    [bSurv],
    null,
    true,
  );
  assert(
    bSurv.hp === 20 && bSurv.vx === 0,
    'law: knockOnlyOnKill threads through updateBolts -- survivor unmoved',
  );
  const bKill = { x: 10, y: 0, hp: 15, vx: 0, vy: 0, hitT: 0, dead: false };
  updateBolts(
    [spawnBolt(0, 0, 1, 0, { range: 30, dmg: 20, knock: 120 })],
    0.05,
    [bKill],
    null,
    true,
  );
  assert(
    bKill.hp === -5 && bKill.vx === 120,
    'law: knockOnlyOnKill -- a lethal round still launches',
  );
}

console.log(`\ncombat-core: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
