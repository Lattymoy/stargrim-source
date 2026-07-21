// ── CAVE transition (surface → cavern, and back) ──────────────────────────────────────────
// Cavern Integration Arc, Phase B. Modelled on descentTransition's shape exactly:
// start / tick / render / done, the module owning the frame while it runs with the Runtime
// frozen underneath.
//
// WHAT IT WAS DOING BEFORE. Walking into a mouth requested `effect: 'descent'` -- the
// vessel's pod launch -- which the Runtime only plays when the outgoing scene provides a
// `landContext`. SurfaceScene has none, so the branch fell through and entry was an instant
// CUT: one frame you are on a hillside, the next you are underground. That is what this
// replaces.
//
// THE BEAT. The surface frame is held, and the world outside the mouth darkens inward toward
// it while the mouth itself brightens -- the light you are walking into becoming the only
// light there is. Then the aperture swallows the frame and the cavern's first frame is
// revealed through it, opening from the same point on screen. Reversed on the way out.
//
// It takes the mouth's SCREEN position from the caller rather than computing one: the surface
// knows where it drew that sinkhole, and a transition that recomputes a projection is a
// transition that can disagree with the picture it is leaving.

let C = null;

const CLOSE = 0.55; // s — the world dims and the aperture narrows onto the mouth
const OPEN = 0.45; // s — the cavern is revealed through it, widening back out
const TOTAL = CLOSE + OPEN;

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Begin the descent into a cave.
 * @param {object} o
 *  backdrop : canvas of the surface frame being left, at view size
 *  mouth    : { x, y, r } — the mouth's SCREEN position and radius, from the scene that drew it
 *  toFrame  : canvas of the cavern's first frame (supplied once the scene mounts)
 *  outward  : true when climbing OUT (the beat runs the same, the colours swap)
 *  viewW, viewH : the live render size
 */
export function startCave(o) {
  const W = o.viewW || 1;
  const H = o.viewH || 1;
  C = {
    backdrop: o.backdrop || null,
    mouth: o.mouth || { x: W * 0.5, y: H * 0.55, r: Math.min(W, H) * 0.08 },
    toFrame: o.toFrame || null,
    outward: !!o.outward,
    W,
    H,
    t: 0,
  };
}

export function tickCave(dtMs) {
  if (C) C.t += dtMs / 1000;
}

export function caveDone() {
  return !C || C.t >= TOTAL;
}

// (setCaveDestination went with the 2026-07-21 audit: the Runtime renders the destination's
// first frame BEFORE starting the beat, so there was never a later moment to hand one over.
// It was API written for a sequence that does not happen.)

export function renderCave(ctx, W, H) {
  if (!C) return;
  const t = C.t;
  const closing = t < CLOSE;
  // 0 at the start of a beat, 1 at its end
  const k = closing ? smooth(0, CLOSE, t) : smooth(CLOSE, TOTAL, t);

  // the frame underneath: the surface on the way down, the cavern on the way back up
  const under = closing ? C.backdrop : C.toFrame;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (under) ctx.drawImage(under, 0, 0, W, H);

  // THE APERTURE. Closing, it shrinks from the whole frame onto the mouth; opening, it grows
  // from the mouth back out. Everything outside it is dark -- not a fade to black over the
  // top, but the world beyond the opening going out, which is what walking into a hole looks
  // like from inside your own eyes.
  const far = Math.hypot(W, H); // enough to cover the frame from anywhere in it
  const r = closing ? far + (C.mouth.r - far) * k : C.mouth.r + (far - C.mouth.r) * k;
  const cx = C.mouth.x,
    cy = C.mouth.y;

  ctx.save();
  // punch the aperture out of a black cover: fill everything, then clear the circle
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createRadialGradient(cx, cy, Math.max(0, r * 0.72), cx, cy, Math.max(1, r));
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1, r), 0, Math.PI * 2);
  ctx.fill();
  // and solid black beyond the aperture's edge
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.arc(cx, cy, Math.max(1, r), 0, Math.PI * 2, true);
  ctx.fillStyle = '#000';
  ctx.fill();

  // THE LIGHT IN THE HOLE. While the world dims, the mouth itself warms -- the one bright
  // thing left. Climbing out it is the daylight above doing the same.
  const glow = closing ? k : 1 - k;
  if (glow > 0.01) {
    const gg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(2, C.mouth.r * 1.8));
    const warm = C.outward ? '255,238,200' : '150,190,225';
    gg.addColorStop(0, `rgba(${warm},${0.35 * glow})`);
    gg.addColorStop(1, `rgba(${warm},0)`);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, C.mouth.r * 1.8), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** for tests and tuning: where the beat is, 0..1 */
export function caveProgress() {
  return C ? Math.max(0, Math.min(1, C.t / TOTAL)) : 1;
}

export const CAVE_TIMING = { CLOSE, OPEN, TOTAL };
