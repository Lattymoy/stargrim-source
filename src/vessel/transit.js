// ─────────────────────────────────────────────────────────────
// VESSEL TRANSIT — the pure state machine behind "selecting a body
// auto-navigates and auto-orbits" (Vessel Integration Arc, the design
// lock). No free flight: the vessel is always either ORBITING a body or
// in an authored TRANSIT between two of them.
//
//   ORBIT(body)  -> selectTarget ->  TRANSIT (depart burn -> cruise ->
//   arrive brake) -> ORBIT(target)
//
// Pure: every function takes the state + a body-position resolver
// `posOf(id) -> { x, y, r }` (world position + visual radius at the
// caller's current sim time) and returns plain data. The scene owns the
// clock and the resolver (computeOrbits); the harness owns the proofs.
//
// Convergence is by CONSTRUCTION: the departure point is frozen at
// selection, the destination is sampled LIVE every frame (the target's
// current orbit point), and the vessel's position is an eased lerp
// between them — so at progress 1 the vessel IS on the target's orbit
// ring no matter how the body moved during the flight. No steering, no
// integration error, nothing to miss with.
// ─────────────────────────────────────────────────────────────

export const TRANSIT_TUNING = {
  ORBIT_PAD: 1.45, // vessel ring = body visual radius * pad + floor
  ORBIT_MIN_R: 58, // never parked inside a tiny body's sprite
  ORBIT_ANG_SPEED: 0.05, // rad/s parked drift around the body
  CRUISE_SPEED: 420, // world units/s -> duration = dist / speed, clamped:
  MIN_TRANSIT_S: 3.2, // a hop next door still reads as a journey
  MAX_TRANSIT_S: 9.0, // the far Kuiper line stays mobile-honest
  DEPART_FRAC: 0.22, // burn ramps up over the first fraction of the trip
  ARRIVE_FRAC: 0.26, // and brakes over the last
};

/** The vessel's parked ring radius around a body of visual radius r. */
export function orbitRadius(bodyR, T = TRANSIT_TUNING) {
  return Math.max(T.ORBIT_MIN_R, (bodyR || 0) * T.ORBIT_PAD);
}

/**
 * Park the vessel in orbit of a body (system entry parks on the star).
 * `ang` seeds from the current time so two entries don't look identical.
 */
export function startOrbit(bodyId, posOf, tSec, T = TRANSIT_TUNING) {
  const b = posOf(bodyId);
  return {
    mode: 'orbit',
    bodyId,
    ang: ((tSec || 0) * 0.13) % (Math.PI * 2),
    r: orbitRadius(b ? b.r : 0, T),
  };
}

/**
 * Select a destination: begins the authored transit. Selecting the body
 * already orbited (or an unknown id) is a no-op. Re-selecting mid-transit
 * re-targets cleanly from the vessel's CURRENT pose.
 */
export function selectTarget(state, targetId, posOf, tSec, T = TRANSIT_TUNING) {
  if (!state) return state;
  if (state.mode === 'orbit' && state.bodyId === targetId) return state;
  if (state.mode === 'transit' && state.toId === targetId) return state;
  const dest = posOf(targetId);
  if (!dest) return state;
  const here = vesselPose(state, posOf, tSec, T);
  const destRing = ringPoint(dest, here.x, here.y, T);
  const dist = Math.hypot(destRing.x - here.x, destRing.y - here.y);
  const dur = Math.max(T.MIN_TRANSIT_S, Math.min(T.MAX_TRANSIT_S, dist / T.CRUISE_SPEED));
  return {
    mode: 'transit',
    fromId: state.mode === 'orbit' ? state.bodyId : state.fromId,
    toId: targetId,
    t: 0,
    dur,
    x0: here.x,
    y0: here.y,
  };
}

/** Advance the state by dt seconds. Completing a transit parks in orbit. */
export function stepTransit(state, dt, posOf, tSec, T = TRANSIT_TUNING) {
  if (!state) return state;
  if (state.mode === 'orbit') {
    return { ...state, ang: state.ang + T.ORBIT_ANG_SPEED * dt };
  }
  const t = state.t + dt;
  if (t >= state.dur) {
    // arrival: park on the target's ring at the approach bearing
    const dest = posOf(state.toId);
    const p = ringPoint(dest, state.x0, state.y0, T);
    return {
      mode: 'orbit',
      bodyId: state.toId,
      ang: Math.atan2(p.y - dest.y, p.x - dest.x),
      r: orbitRadius(dest.r, T),
    };
  }
  return { ...state, t };
}

/**
 * Where the vessel IS: position, heading, and the burn envelope (0..1)
 * that drives the plume. Orbit: circles the LIVE body, heading tangent,
 * burn 0. Transit: eased lerp from the frozen departure point to the
 * live destination ring point; heading along travel; burn ramps over
 * DEPART_FRAC, sustains, falls over ARRIVE_FRAC.
 */
export function vesselPose(state, posOf, tSec, T = TRANSIT_TUNING) {
  if (state.mode === 'orbit') {
    const b = posOf(state.bodyId);
    const x = b.x + Math.cos(state.ang) * state.r;
    const y = b.y + Math.sin(state.ang) * state.r;
    return {
      x,
      y,
      heading: state.ang + Math.PI / 2, // the parked tangent drift
      burn: 0,
      mode: 'orbit',
      bodyId: state.bodyId,
      progress: 0,
    };
  }
  const dest = posOf(state.toId);
  const p1 = ringPoint(dest, state.x0, state.y0, T);
  const u = Math.max(0, Math.min(1, state.t / state.dur));
  const e = u * u * (3 - 2 * u); // smoothstep: still leaving, still braking
  const x = state.x0 + (p1.x - state.x0) * e;
  const y = state.y0 + (p1.y - state.y0) * e;
  // heading from the eased velocity direction (analytic, no history needed)
  const heading = Math.atan2(p1.y - state.y0, p1.x - state.x0);
  // burn envelope by trip fraction
  let burn;
  if (u < T.DEPART_FRAC) burn = u / T.DEPART_FRAC;
  else if (u > 1 - T.ARRIVE_FRAC) burn = Math.max(0, (1 - u) / T.ARRIVE_FRAC);
  else burn = 1;
  return {
    x,
    y,
    heading,
    burn,
    mode: 'transit',
    fromId: state.fromId,
    toId: state.toId,
    progress: u,
  };
}

/** The point on `dest`'s vessel ring nearest the approach from (ax, ay). */
function ringPoint(dest, ax, ay, T) {
  const r = orbitRadius(dest.r, T);
  const dx = ax - dest.x;
  const dy = ay - dest.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: dest.x + (dx / d) * r, y: dest.y + (dy / d) * r };
}
