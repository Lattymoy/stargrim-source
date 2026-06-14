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
  ORBIT_PAD: 1.05, // vessel ring = body visual radius * pad + floor (snug to the sprite edge, just clear of the glow)
  ORBIT_MIN_R: 58, // never parked inside a tiny body's sprite
  ORBIT_ANG_SPEED: 0.05, // rad/s parked drift around the body
  CRUISE_SPEED: 420, // world units/s -> duration = dist / speed, clamped:
  MIN_TRANSIT_S: 3.2, // a hop next door still reads as a journey
  MAX_TRANSIT_S: 9.0, // the far Kuiper line stays mobile-honest
  DEPART_FRAC: 0.22, // burn ramps up over the first fraction of the trip
  ARRIVE_FRAC: 0.26, // and brakes over the last
  STAR_CLEARANCE: 1.5, // transit path bends around the star at this × its radius (only body avoided)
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
    dir: 1,
    r: orbitRadius(b ? b.r : 0, T),
  };
}

/**
 * Select a destination: begins the authored transit. Selecting the body
 * already orbited (or an unknown id) is a no-op. Re-selecting mid-transit
 * re-targets cleanly from the vessel's CURRENT pose.
 */
export function selectTarget(state, targetId, posOf, tSec, T = TRANSIT_TUNING, starId = null) {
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
    // the star is the one body the path must not cross; null = no avoidance.
    starId: starId != null ? starId : state.starId != null ? state.starId : null,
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
    return { ...state, ang: state.ang + (state.dir || 1) * T.ORBIT_ANG_SPEED * dt };
  }
  const t = state.t + dt;
  if (t >= state.dur) {
    // arrival: park on the target's ring at the approach bearing. Choose the
    // drift DIRECTION (CW/CCW) whose tangent best continues the incoming heading
    // so the insertion flows instead of snapping ~90° to the orbit tangent.
    const dest = posOf(state.toId);
    const p = ringPoint(dest, state.x0, state.y0, T);
    const ang = Math.atan2(p.y - dest.y, p.x - dest.x);
    // the heading the ship had on arrival (tangent of the curve at the end ≈
    // straight chord here): toward the ring point from the start.
    const inHeading = Math.atan2(p.y - state.y0, p.x - state.x0);
    // the two possible drift tangents at this bearing:
    const tCCW = ang + Math.PI / 2;
    const tCW = ang - Math.PI / 2;
    const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const dir = angDiff(tCCW, inHeading) <= angDiff(tCW, inHeading) ? 1 : -1;
    return {
      mode: 'orbit',
      bodyId: state.toId,
      ang,
      dir,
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
      // tangent drift in the chosen direction (matches the arrival heading)
      heading: state.ang + (state.dir || 1) * (Math.PI / 2),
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
  const p0 = { x: state.x0, y: state.y0 };

  // STAR AVOIDANCE — the star is the only body the path may not cross. If the
  // straight chord p0→p1 passes within the star's keep-out radius, route along a
  // quadratic curve with a control point lifted away from the star; otherwise
  // the curve degenerates to the straight line. (No starId = always straight.)
  const ctrl = starDetourControl(p0, p1, state.starId ? posOf(state.starId) : null, T);

  // quadratic Bézier B(e) and its tangent B'(e) for position + heading.
  const me = 1 - e;
  const x = me * me * p0.x + 2 * me * e * ctrl.x + e * e * p1.x;
  const y = me * me * p0.y + 2 * me * e * ctrl.y + e * e * p1.y;
  const tx = 2 * me * (ctrl.x - p0.x) + 2 * e * (p1.x - ctrl.x);
  const ty = 2 * me * (ctrl.y - p0.y) + 2 * e * (p1.y - ctrl.y);
  // heading from the curve tangent; fall back to the chord if tangent is ~0.
  const heading =
    Math.abs(tx) + Math.abs(ty) > 1e-6 ? Math.atan2(ty, tx) : Math.atan2(p1.y - p0.y, p1.x - p0.x);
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

/**
 * Control point for a quadratic path p0→p1 that clears the star. Returns the
 * chord midpoint (→ straight line) when there's no star or the chord already
 * clears it; otherwise a point pushed perpendicular, away from the star, far
 * enough that the curve bows outside the keep-out radius.
 */
function starDetourControl(p0, p1, star, T) {
  const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
  if (!star) return mid;
  const keepOut = (star.r || 0) * (T.STAR_CLEARANCE || 1.5);
  if (keepOut <= 0) return mid;
  // distance from the star centre to the chord (segment p0→p1).
  const vx = p1.x - p0.x;
  const vy = p1.y - p0.y;
  const len2 = vx * vx + vy * vy || 1;
  let s = ((star.x - p0.x) * vx + (star.y - p0.y) * vy) / len2;
  s = Math.max(0, Math.min(1, s));
  const cx = p0.x + vx * s;
  const cy = p0.y + vy * s;
  const dStar = Math.hypot(star.x - cx, star.y - cy);
  if (dStar >= keepOut) return mid; // chord already clears the star
  // push the control point away from the star, perpendicular to the chord. A
  // quad curve reaches ~halfway to its control point at the midpoint, so lift
  // by ~2× the needed clearance from the midpoint.
  let nx = mid.x - star.x;
  let ny = mid.y - star.y;
  let nl = Math.hypot(nx, ny);
  if (nl < 1e-6) {
    // star ~on the chord midpoint: pick the chord normal instead.
    nx = -vy;
    ny = vx;
    nl = Math.hypot(nx, ny) || 1;
  }
  const lift = 2 * (keepOut - dStar + (star.r || 0) * 0.5);
  return { x: mid.x + (nx / nl) * lift, y: mid.y + (ny / nl) * lift };
}

/** The point on `dest`'s vessel ring nearest the approach from (ax, ay). */
function ringPoint(dest, ax, ay, T) {
  const r = orbitRadius(dest.r, T);
  const dx = ax - dest.x;
  const dy = ay - dest.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: dest.x + (dx / d) * r, y: dest.y + (dy / d) * r };
}
