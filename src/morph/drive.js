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

/** Plan a booster hop that CLEARS the hazard or gap ahead, or refuse. The old
 *  auto-jump measured DEPTH to decide and fired a fixed impulse -- open-loop,
 *  so whether the machine came down on the far bank or in the lava was
 *  geometry's coin flip (measured on seed-fixed rivers: angled crossings
 *  grazed in at -0.1 to -1.7u; one meander sank every speed at every angle).
 *  Three lessons from tracing the failures, all encoded here:
 *
 *  1. HAZARD, NOT HEIGHT. A meandering lava river can run UPHILL -- ground at
 *     deck height 50u ahead can still be river bed. "Landable" is a caller
 *     predicate (lava band, deep water), never height alone; and hazard ahead
 *     triggers a hop even when the ground never dips (an uphill lava tongue
 *     is still something to jump).
 *  2. THE RUN-UP IS PART OF THE FLIGHT. Firing on an approach that still
 *     climbs re-grounds the machine one frame later (z <= gz on the ascent) --
 *     a stutter, not a jump. The whole parabola is validated sample by sample
 *     from launch to lip, and the impulse is RAISED until every intermediate
 *     clears; only then does the cap rule.
 *  3. REFUSE HONESTLY. Over the cap, or no safe landable ground in ballistic
 *     range: null. A hop that cannot clear must not fire -- mid-channel is
 *     strictly worse than the grounded crawl the machine falls back on.
 *
 *  Pure: ground and hazard are parameters, so the gate feeds synthetic
 *  cliffs and the live wiring feeds roverGroundH + the biome's liquid test.
 *  `vEff` discounts speed 8% for the held-stick air friction/accel balance
 *  measured in the integrator; the landing-assist only ever extends flights,
 *  so the discount is conservative both ways. */
export function planGapHop(px, py, vx, vy, z, ground, hazard, opts = {}) {
  const grav = opts.grav ?? 42;
  const cap = opts.cap ?? 30; // the machine's vertical impulse ceiling
  const deep = opts.deep ?? 7; // a drop this far below the deck is a gap, not terrain;
  // the SAME threshold defines landable: any safe ground less than `deep` below
  // the deck is a lip (dropping to lower ground is the easiest jump there is --
  // only the bed itself, and hazard, are not lips)
  const margin = opts.margin ?? 2.5; // clear the lip and every intermediate by this much
  // hazard normally also TRIGGERS a hop (an uphill lava tongue is still something
  // to jump), and the live wiring keeps that default on every biome now that the
  // traversal wall is air-gated (flight passes the shoreline; water gaps are
  // exactly what the hop exists for). The opt remains for a caller whose hazard
  // really is a wall the flight cannot pass: hazard then only guards landings,
  // and hazard samples cannot serve as the depth edge either.
  const triggerHazard = opts.triggerHazard ?? true;
  const speed = Math.hypot(vx, vy);
  if (speed < 1e-3) return null;
  const ux = vx / speed,
    uy = vy / speed;
  const look = 8 + speed * 0.1; // the old probe's detection window, kept for feel
  const STEP = 3;
  const gAt = [];
  const hAt = [];
  const sample = (i) => {
    if (gAt[i] === undefined) {
      const sx = px + ux * i * STEP,
        sy = py + uy * i * STEP;
      gAt[i] = ground(sx, sy);
      hAt[i] = hazard ? hazard(sx, sy) : false;
    }
  };
  // 1) something to jump must open inside the look window: a deep drop OR hazard ground
  const lookN = Math.ceil((look * 1.45) / STEP);
  let edgeI = -1;
  for (let i = 1; i <= lookN; i++) {
    sample(i);
    // when the hazard is a WALL (triggerHazard false), hazard samples cannot
    // serve as the depth edge either: a pond bed is deep, but hopping at it
    // just leaps the machine into the shoreline wall mid-air. Dry ravines
    // (deep and not hazard) still trigger on those worlds.
    if ((z - gAt[i] > deep && (triggerHazard || !hAt[i])) || (triggerHazard && hAt[i])) {
      edgeI = i;
      break;
    }
  }
  if (edgeI < 0) return null;
  const vEff = speed * 0.92;
  const tMax = (cap + Math.sqrt(cap * cap + 2 * grav * (deep + 2))) / grav;
  const maxI = Math.floor((vEff * tMax) / STEP);
  // 2) the lip: the first SAFE landable ground past the edge, within ballistic range
  let lipI = -1;
  let sawHazard = hAt[edgeI];
  for (let i = edgeI + 1; i <= maxI; i++) {
    sample(i);
    if (hAt[i]) sawHazard = true;
    if (!hAt[i] && z - gAt[i] <= deep) {
      lipI = i;
      break;
    }
  }
  // blocked carries whether the gap BEARS HAZARD: the caller suppresses the
  // blind crest/drop-off launches only then. A dry canyon beyond range keeps
  // today's drop-off arc (landing low on safe ground is fine); a lava channel
  // beyond range suppresses it -- the blind launch preempting the planner and
  // grazing into the lava is the measured failure this planner exists to end.
  if (lipI < 0) return { blocked: true, hazard: sawHazard };
  // 3) the impulse: enough for the lip, RAISED until the whole run clears -- the
  //    run-up before the edge and any spine mid-gap bind exactly like the lip.
  //    The demanded clearance RAMPS with distance: a skim just off the deck at
  //    the first sample (full margin 3u out needs absurd vz at speed -- the
  //    formula divides by a tiny t), growing to the full margin by ~12u past
  //    the edge, where the flight has real height to give.
  //    The march here runs at HALF the search step: a rise's last meter
  //    between two 3u samples is exactly where a skim-clearance parabola
  //    touched down in flight verification (the stutter class, leaking back
  //    through sampling resolution).
  const edgeD = edgeI * STEP;
  const lipD = lipI * STEP;
  let need = 12; // a real hop even when everything sits lower
  const raise = (d, g, m) => {
    const t = d / vEff;
    const req = (g - z + 0.5 * grav * t * t + m) / t;
    if (req > need) need = req;
  };
  for (let d = STEP / 2; d <= lipD; d += STEP / 2) {
    const m = d <= edgeD ? 0.05 : Math.min(margin, 0.05 + (d - edgeD) * 0.35);
    raise(d, ground(px + ux * d, py + uy * d), m);
  }
  // ramps rise INTO gaps here (levees, rims, crests): the run-up's supremum
  // sits in the last fraction of a unit before the cliff, between any fixed
  // march samples. One probe just shy of the edge, with margin enough to also
  // cover the live integrator's per-step Euler deficit against the plan's
  // continuous parabola.
  const preD = edgeD - 0.2;
  if (preD > 0) raise(preD, ground(px + ux * preD, py + uy * preD), 0.3);
  // the over-cap refusal carries the hazard verdict exactly like the no-lip
  // one: an over-cap LAVA gap must still suppress the blind launches
  return need <= cap ? { vz: need, dist: lipD } : { blocked: true, hazard: sawHazard };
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
