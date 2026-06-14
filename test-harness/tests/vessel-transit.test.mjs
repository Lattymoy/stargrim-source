// ─────────────────────────────────────────────────────────────
// VESSEL TRANSIT harness — proves the "select a body, auto-navigate,
// auto-orbit" core against LIVE moving bodies (the real generator +
// computeOrbits), per the Vessel Integration Arc design lock.
// ─────────────────────────────────────────────────────────────
import {
  TRANSIT_TUNING,
  orbitRadius,
  startOrbit,
  selectTarget,
  stepTransit,
  vesselPose,
} from '../../src/vessel/transit.js';
import { generateSystem } from '../../src/space/systemGenerator.js';
import { computeOrbits } from '../../src/space/orbitalMechanics.js';

let pass = 0;
let fail = 0;
function ok(name, cond) {
  const v = typeof cond === 'function' ? cond() : cond;
  if (v) pass++;
  else {
    fail++;
    console.log(`  FAIL: ${name}`);
  }
}

// a live resolver over a real generated system: bodies MOVE with tSec
function makeResolver(sys) {
  return (tSec) => {
    const objs = computeOrbits(sys, tSec);
    const map = new Map();
    map.set('star', { x: sys.center.x || 0, y: sys.center.y || 0, r: (sys.center.size || 60) / 2 });
    for (const o of objs) {
      map.set(o.id, { x: o.worldX, y: o.worldY, r: (o.size || 10) / 2 });
    }
    return (id) => map.get(id);
  };
}

const sys = generateSystem(42);
ok('fixture: the generated system has planets to fly to', sys.planets.length >= 2);
const resolverAt = makeResolver(sys);

// ── 1. system entry: parked on the star's ring ──
{
  const posOf = resolverAt(0);
  const st = startOrbit('star', posOf, 0);
  const p = vesselPose(st, posOf, 0);
  const star = posOf('star');
  const d = Math.hypot(p.x - star.x, p.y - star.y);
  ok('entry: vessel parks ON the star ring', Math.abs(d - st.r) < 1e-6);
  ok('entry: parked burn is zero', p.burn === 0);
  ok('entry: ring respects the minimum', st.r >= TRANSIT_TUNING.ORBIT_MIN_R);
}

// ── 2. orbit drift: circles the LIVE body ──
{
  let t = 0;
  let st = startOrbit('star', resolverAt(0), 0);
  let okDrift = true;
  for (let i = 0; i < 200; i++) {
    t += 0.05;
    const posOf = resolverAt(t);
    st = stepTransit(st, 0.05, posOf, t);
    const p = vesselPose(st, posOf, t);
    const b = posOf('star');
    if (Math.abs(Math.hypot(p.x - b.x, p.y - b.y) - st.r) > 1e-6) okDrift = false;
    if (!Number.isFinite(p.x + p.y + p.heading)) okDrift = false;
  }
  ok('orbit: 10s of drift stays exactly on the ring, finite throughout', okDrift);
}

// ── 3. the transit: select a planet, converge onto ITS MOVING ring ──
{
  const target = sys.planets[sys.planets.length - 1].id; // the far one
  let t = 0;
  let st = startOrbit('star', resolverAt(0), 0);
  st = selectTarget(st, target, resolverAt(0), 0);
  ok('select: enters transit toward the chosen body', st.mode === 'transit' && st.toId === target);
  ok(
    'select: duration clamped to the mobile-honest band',
    st.dur >= TRANSIT_TUNING.MIN_TRANSIT_S && st.dur <= TRANSIT_TUNING.MAX_TRANSIT_S,
  );
  let burnPeak = 0;
  let burnAtStart = -1;
  let sawCruise = false;
  let finite = true;
  const dt = 1 / 60;
  let guard = 0;
  while (st.mode === 'transit' && guard++ < 20000) {
    t += dt;
    const posOf = resolverAt(t);
    const p = vesselPose(st, posOf, t);
    if (burnAtStart < 0) burnAtStart = p.burn;
    burnPeak = Math.max(burnPeak, p.burn);
    if (p.progress > 0.4 && p.progress < 0.6 && p.burn === 1) sawCruise = true;
    if (!Number.isFinite(p.x + p.y + p.heading + p.burn)) finite = false;
    st = stepTransit(st, dt, posOf, t);
  }
  ok('transit: completes (no infinite flight)', st.mode === 'orbit' && st.bodyId === target);
  const posOf = resolverAt(t);
  const p = vesselPose(st, posOf, t);
  const b = posOf(target);
  ok(
    'transit: arrival is EXACTLY on the moving target ring',
    Math.abs(Math.hypot(p.x - b.x, p.y - b.y) - orbitRadius(b.r)) < 1e-6,
  );
  ok(
    'transit: burn ramps from ~0, sustains at 1 mid-cruise',
    burnAtStart < 0.2 && sawCruise && burnPeak === 1,
  );
  ok('transit: finite throughout', finite);
}

// ── 4. mid-transit re-target: clean re-route from the current pose ──
{
  const a = sys.planets[0].id;
  const b2 = sys.planets[1].id;
  let t = 0;
  let st = startOrbit('star', resolverAt(0), 0);
  st = selectTarget(st, a, resolverAt(0), 0);
  for (let i = 0; i < 60; i++) {
    t += 1 / 60;
    st = stepTransit(st, 1 / 60, resolverAt(t), t);
  }
  const mid = vesselPose(st, resolverAt(t), t);
  st = selectTarget(st, b2, resolverAt(t), t);
  const after = vesselPose(st, resolverAt(t), t);
  ok('re-target: switches destination', st.mode === 'transit' && st.toId === b2);
  ok(
    "re-target: departs from the vessel's CURRENT pose (no teleport)",
    Math.hypot(after.x - mid.x, after.y - mid.y) < 1e-6,
  );
  let guard = 0;
  while (st.mode === 'transit' && guard++ < 20000) {
    t += 1 / 60;
    st = stepTransit(st, 1 / 60, resolverAt(t), t);
  }
  ok('re-target: converges onto the new body', st.mode === 'orbit' && st.bodyId === b2);
}

// ── 5. no-ops + bad input stay safe ──
{
  const posOf = resolverAt(0);
  let st = startOrbit('star', posOf, 0);
  ok('selecting the orbited body is a no-op', selectTarget(st, 'star', posOf, 0) === st);
  ok('selecting an unknown id is a no-op', selectTarget(st, 'nope_99', posOf, 0) === st);
  st = selectTarget(st, sys.planets[0].id, posOf, 0);
  ok(
    're-selecting the current destination is a no-op',
    selectTarget(st, sys.planets[0].id, posOf, 0) === st,
  );
}

// ── 6. star avoidance: a path that would cross the star bends around it ──
{
  // synthetic opposite-side bodies so the straight chord crosses the star.
  const bodies = {
    star: { x: 0, y: 0, r: 200 },
    pA: { x: -1500, y: 0, r: 30 },
    pB: { x: 1500, y: 0, r: 30 },
  };
  const posOf = (id) => bodies[id];
  let st = startOrbit('pA', posOf, 0);
  st = selectTarget(st, 'pB', posOf, 0, TRANSIT_TUNING, 'star');
  let t = 0;
  let minDist = Infinity;
  let finite = true;
  for (let i = 0; i < 600 && st.mode !== 'orbit'; i++) {
    const p = vesselPose(st, posOf, t, TRANSIT_TUNING);
    minDist = Math.min(minDist, Math.hypot(p.x - bodies.star.x, p.y - bodies.star.y));
    if (!Number.isFinite(p.x + p.y + p.heading)) finite = false;
    st = stepTransit(st, 1 / 60, posOf, t);
    t += 1 / 60;
  }
  ok('avoidance: path stays outside the star radius', minDist > bodies.star.r);
  ok('avoidance: heading stays finite along the curved path', finite);
  ok('avoidance: still parks at the destination', st.mode === 'orbit' && st.bodyId === 'pB');

  // CONTROL: without a starId the path is straight (passes through the star).
  let s2 = startOrbit('pA', posOf, 0);
  s2 = selectTarget(s2, 'pB', posOf, 0); // no starId
  let t2 = 0;
  let min2 = Infinity;
  for (let i = 0; i < 600 && s2.mode !== 'orbit'; i++) {
    const p = vesselPose(s2, posOf, t2, TRANSIT_TUNING);
    min2 = Math.min(min2, Math.hypot(p.x, p.y));
    s2 = stepTransit(s2, 1 / 60, posOf, t2);
    t2 += 1 / 60;
  }
  ok('control: no starId → path runs straight through the star', min2 < bodies.star.r);
}

console.log(`vessel-transit: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
