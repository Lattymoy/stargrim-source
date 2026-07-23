// ── THE ATTACK-REACH RING ────────────────────────────────────────────────────────────────
// The indicator on the ground that says how far the live combo step reaches, and which of the
// three hits the string is on. Extracted from surfaceWorld so the cavern shows it too (Mac
// 2026-07-21: "1 TO 1").
//
// It tracks the LIVE step's reach rather than the maximum, which is the whole point: a ring
// drawn at the longest reach in the string would promise a distance the current swing cannot
// deliver, and an enemy standing "inside the ring" would be whiffed at. It eases toward that
// reach rather than snapping, so the ring grows with a string that is opening up.
//
// The sword draws a full ground circle; the heavy bolt draws its firing LANE instead -- a
// wedge down the barrel line, because a slug only hits what is in front of it and a circle
// would lie about that. Both brighten while firing and dim while moving.
//
// The state (`ringR`, `ringArc`) belongs to the caller, because two scenes have two rings.

const EASE = 10; // per second, toward the live step's reach and arc
const COL = '125,232,243';

/**
 * Advance the eased ring toward the live step. Returns the state, mutated.
 * @param {{r:number, arc:number, step:number}} ring the caller's own ring state
 * @param {object} combo the live combo definition
 * @param {object|null} anim comboAnim's output, or null when the string is idle
 * @param {number} enemyR the body radius the reach is padded by
 * @param {number} dt seconds
 * @param {number} [rangeScale] per-scene reach multiplier on the BLADE range only
 *   (the enemy body radius is not scaled -- that is the foe's size, not our reach).
 *   The dungeon runs below 1; the surface leaves it at 1.
 */
export function stepRing(ring, combo, anim, enemyR, dt, rangeScale = 1) {
  const live = anim && !anim.idle ? anim.step : null;
  const targetR =
    (live ? live.range : Math.max(...combo.steps.map((w) => w.range))) * rangeScale + enemyR;
  const targetArc = live ? live.arc : combo.steps[0].arc;
  if (ring.r === 0) ring.r = targetR; // no grow-from-nothing on the first frame
  const k = Math.min(1, dt * EASE);
  ring.r += (targetR - ring.r) * k;
  ring.arc += (targetArc - ring.arc) * k;
  ring.step = live ? combo.steps.indexOf(live) : -1;
  return ring;
}

/**
 * Draw it at a screen position the caller projected, with that scene's own scales.
 * @param {object} o { cx, cy, zv, tct, heading, weapon, firing }
 */
export function drawRing(ctx, ring, o) {
  const rrx = ring.r * o.zv,
    rry = ring.r * o.zv * o.tct;
  const firing = !!o.firing;
  ctx.save();
  if (o.weapon === 'heavybolt') {
    // the firing LANE: a wedge from the machine down the barrel line
    const a0 = o.heading - ring.arc,
      a1 = o.heading + ring.arc;
    const rIn = 7 * o.zv;
    ctx.globalAlpha = firing ? 0.16 : 0.07;
    ctx.fillStyle = '#7de8f3';
    ctx.beginPath();
    ctx.ellipse(o.cx, o.cy, rrx, rry, 0, a0, a1);
    ctx.ellipse(o.cx, o.cy, rIn, rIn * o.tct, 0, a1, a0, true);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = firing ? 2.5 : 1.5;
    ctx.strokeStyle = `rgba(${COL},${firing ? 0.9 : 0.4})`;
    ctx.beginPath();
    ctx.ellipse(o.cx, o.cy, rrx, rry, 0, a0, a1);
    ctx.stroke();
  } else {
    ctx.lineWidth = firing ? 2.5 : 1.5;
    ctx.strokeStyle = `rgba(${COL},${firing ? 0.9 : 0.4})`;
    ctx.beginPath();
    ctx.ellipse(o.cx, o.cy, rrx, rry, 0, 0, 6.283);
    ctx.stroke();
  }
  // the string pips: which of the three hits the combo is on, at the south point
  const pipY = o.cy + Math.min(rry, 46 * o.zv * o.tct) + 6;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i <= ring.step ? '#7de8f3' : `rgba(${COL},0.25)`;
    ctx.fillRect(o.cx - 10 + i * 8, pipY, 5, 3);
  }
  ctx.restore();
}

/** a fresh ring, for a scene that has just mounted */
export function makeRing() {
  return { r: 0, arc: 0, step: -1 };
}
