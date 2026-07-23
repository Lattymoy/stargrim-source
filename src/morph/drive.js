// ── THE WALKER'S DRIVE ────────────────────────────────────────────────────────────────
// Mac 2026-07-19: "combat, movement, etc should be 1 to 1 from the surface."
//
// The surface has driven the walker on these four numbers since the form existed, as locals
// inside surfaceDrive's updateMorph (surfaceWorld's until [[SurfaceView Arc]] V4). The dungeon drove on its own -- instant velocity, no
// acceleration, no friction, no turn rate -- so the same machine handled like a different
// machine depending on which scene it stood in. They are one module now, imported by both,
// because two copies of a feel is a feel that drifts.
//
// ARCADE, deliberately (the surface's own comment): sharp accel in, quick stop out, low top
// speed. Friction is LIGHTER while a direction is commanded, so the machine holds its line
// under input instead of being fought by its own damping.
// ── ON FOOT ──────────────────────────────────────────────────────────────────────────────
// The pace a person moves at, out of the machine. It lived in surfaceWorld as FIG_RUN_SPEED
// and the dungeon never saw it, so the cavern drove its walker at the MORPH's top speed --
// 54 against 32, and measured across each scene's own view that is a screen crossed 1.49x
// faster underground than on the ground above (Mac 2026-07-21: "movement in dungeons is too
// fast and needs to match the surface 1 to 1").
//
// You enter a cave ON FOOT. The cavern draws the walker because that is what you look like
// down there, but the pace is a person's, and it is this number in both places now.
export const FOOT_SPEED = 32; // world-u/s at full stick
// Not exported: nothing outside driveFoot can use these, and an export nobody reads is a
// promise of an interface that does not exist. FOOT_SPEED and FOOT_GAIT_RATE are exported
// because the surface and the cavern both name them; these two are internal arithmetic.
const FOOT_DEADZONE = 0.12; // below this the stick is at rest
export const FOOT_GAIT_RATE = 5.4; // rad/s of gait phase while walking
const FOOT_GAIT_EASE = 10; // how fast mov/run chase the stick (per second)

/**
 * ON-FOOT MOVEMENT, shared by the surface and the cavern.
 *
 * It was surfaceWorld's driveFigure, and the cavern drove with driveWalker instead -- so the
 * two agreed on a top speed of 32 and on nothing else. A person on the surface starts, stops
 * and turns INSTANTLY; the cavern's walker ramped over ~200ms, coasted on release and eased
 * its turn at 18. Same ceiling, different machine, which is not what 1-to-1 means (Mac
 * 2026-07-21: "yes, it all needs to be 1 to 1").
 *
 * A person is not a vehicle: there is no acceleration and no momentum here deliberately, and
 * partial stick is partial speed. `st` carries { x, y, heading, mov, run, phase } and is
 * mutated in place; `free` answers whether a point can be stood on and is applied PER AXIS so
 * you slide along a wall rather than sticking to it. Returns the speed actually travelled,
 * which is what a camera or a sprite reads.
 */
export function driveFoot(st, jx, jy, dt, free, speedLimit = FOOT_SPEED, gaitScale = 1) {
  const mag = Math.min(1, Math.hypot(jx || 0, jy || 0));
  let tgtMov = 0,
    tgtRun = 0,
    moved = 0;
  if (mag > FOOT_DEADZONE) {
    const dir = Math.atan2(jy, jx);
    st.heading = dir; // instant: a person turns on the spot
    const speed = mag * speedLimit;
    const nx = st.x + Math.cos(dir) * speed * dt,
      ny = st.y + Math.sin(dir) * speed * dt;
    const x0 = st.x,
      y0 = st.y;
    if (!free || free(nx, st.y)) st.x = nx;
    if (!free || free(st.x, ny)) st.y = ny;
    moved = Math.hypot(st.x - x0, st.y - y0) / (dt || 1);
    tgtMov = Math.min(1, mag * 1.4);
    tgtRun = mag > 0.6 ? Math.min(1, (mag - 0.6) / 0.3) : 0;
  }
  const k = Math.min(1, dt * FOOT_GAIT_EASE);
  st.mov = (st.mov || 0) + (tgtMov - (st.mov || 0)) * k;
  st.run = (st.run || 0) + (tgtRun - (st.run || 0)) * k;
  if (st.mov > 0.01)
    st.phase = (st.phase || 0) + dt * FOOT_GAIT_RATE * gaitScale * (1 + 1.5 * st.run);
  return moved;
}

export const WALKER_DRIVE = {
  ACCEL: 460, // world units per second per second
  MAX: 54, // top speed, capped by MAGNITUDE so diagonals are not faster than cardinals
  FRIC: 7.0, // per second, x0.4 while a direction is held
  TURN: 18, // heading ease rate; the walker is the sharpest of the three forms
  COAST_FACE: 8, // above this speed an uncommanded machine faces its travel
};

// One step of the drive. `st` carries {x, y, vx, vy, heading} and is mutated in place; `free`
// answers whether a world point can be stood on, and is applied PER AXIS so the machine
// slides along a wall rather than sticking to it -- and the velocity INTO the wall is zeroed
// so it stops pressing. Returns the resulting speed, which is what a gait reads.
export function driveWalker(st, jx, jy, dt, free, drive) {
  // the drive is a PARAMETER now: the surface's morph and the cavern's walker share every
  // number except top speed, and passing it beats copying the whole function to change one
  const D = drive || WALKER_DRIVE;
  st.vx += jx * D.ACCEL * dt;
  st.vy += jy * D.ACCEL * dt;
  const sp0 = Math.hypot(st.vx, st.vy);
  if (sp0 > D.MAX) {
    st.vx *= D.MAX / sp0;
    st.vy *= D.MAX / sp0;
  }
  const fr = Math.max(0, 1 - D.FRIC * dt * (jx || jy ? 0.4 : 1));
  st.vx *= fr;
  st.vy *= fr;
  const nx = st.x + st.vx * dt,
    ny = st.y + st.vy * dt;
  if (free(nx, st.y)) st.x = nx;
  else st.vx = 0;
  if (free(st.x, ny)) st.y = ny;
  else st.vy = 0;
  const speed = Math.hypot(st.vx, st.vy);
  const jmag = Math.hypot(jx, jy);
  if (jmag > 0.05) {
    const want = Math.atan2(jy, jx);
    let dh = want - st.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    st.heading += dh * Math.min(1, dt * D.TURN);
  } else if (speed > D.COAST_FACE) {
    st.heading = Math.atan2(st.vy, st.vx);
  }
  return speed;
}
