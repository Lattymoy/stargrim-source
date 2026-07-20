// ── THE WALKER'S DRIVE ────────────────────────────────────────────────────────────────
// Mac 2026-07-19: "combat, movement, etc should be 1 to 1 from the surface."
//
// The surface has driven the walker on these four numbers since the form existed, as locals
// inside surfaceWorld's updateMorph. The dungeon drove on its own -- instant velocity, no
// acceleration, no friction, no turn rate -- so the same machine handled like a different
// machine depending on which scene it stood in. They are one module now, imported by both,
// because two copies of a feel is a feel that drifts.
//
// ARCADE, deliberately (the surface's own comment): sharp accel in, quick stop out, low top
// speed. Friction is LIGHTER while a direction is commanded, so the machine holds its line
// under input instead of being fought by its own damping.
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
export function driveWalker(st, jx, jy, dt, free) {
  const D = WALKER_DRIVE;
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
