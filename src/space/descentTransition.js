// ── DESCENT launch transition (vessel → surface) ──────────────────────────────
// The space-side beat of an arrival: over the parked vessel frame, the morpher pod
// fires from the ship's actual screen position toward the body it is orbiting on a
// flaming trail, a flash masks the scene swap, then the surface scene's arrival is
// revealed (it then plays the descent through the atmosphere under its own flight).
// Modeled on warpTransition's shape: start / tick / render / done, the module owns
// the frame while running (Runtime freezes the scene underneath until done).

let D = null;

const LAUNCH = 0.85; // s — pod streaks from the ship into the body (slowed from 0.55 for a calmer drop)
const FLASH_DUR = 0.5; // s — the flash fades out, revealing the surface start
const TOTAL = LAUNCH + FLASH_DUR;

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Begin the descent launch.
 * @param {object} o
 *  backdrop  : canvas of the parked vessel frame (with the ship), at view size
 *  shipStart : { x, y, heading } — the ship's screen pose (the launch origin)
 *  target    : { x, y, r } — the orbited body's screen position (the pod's aim)
 *  toFrame   : canvas of the surface scene's first (arrival) frame
 *  viewW, viewH : the live render size
 */
export function startDescent(o) {
  const W = o.viewW || 1;
  const H = o.viewH || 1;
  D = {
    backdrop: o.backdrop || null,
    ship: o.shipStart || { x: W * 0.5, y: H * 0.5, heading: 0 },
    target: o.target || { x: W * 0.5, y: H * 0.32, r: 30 },
    toFrame: o.toFrame || null,
    t: 0,
  };
}

export function tickDescent(dtMs) {
  if (D) D.t += dtMs / 1000;
}

export function descentDone() {
  return !D || D.t >= TOTAL;
}

export function renderDescent(ctx, W, H) {
  if (!D) return;
  const t = D.t;
  ctx.imageSmoothingEnabled = false;

  if (t < LAUNCH) {
    // ── PHASE 1: the parked vessel frame + the pod firing from the ship ──
    if (D.backdrop) ctx.drawImage(D.backdrop, 0, 0, W, H);
    const k = t / LAUNCH;
    const ee = k * k; // accelerate away from the ship
    const sx = D.ship.x,
      sy = D.ship.y;
    const tx = D.target.x,
      ty = D.target.y;
    const px = sx + (tx - sx) * ee;
    const py = sy + (ty - sy) * ee;

    // flaming trail: warm segments fading back toward the launch point
    const segs = 11;
    for (let i = 1; i <= segs; i++) {
      const f = i / segs;
      const bx = px + (sx - px) * f * 0.55;
      const by = py + (sy - py) * f * 0.55;
      const a = (1 - f) * 0.55 * Math.min(1, k * 3);
      const rr = (3.4 * (1 - f) + 0.6) * (1 - 0.5 * ee);
      const col = i < 3 ? '255,242,205' : i < 7 ? '255,168,78' : '226,86,38';
      ctx.fillStyle = `rgba(${col},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(bx, by, rr, 0, Math.PI * 2);
      ctx.fill();
    }

    // pod head: a white-hot core in a warm glow, shrinking as it recedes
    const hr = 4.5 * (1 - 0.55 * ee);
    const g = ctx.createRadialGradient(px, py, 0, px, py, hr * 3);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.4, 'rgba(255,222,150,0.6)');
    g.addColorStop(1, 'rgba(255,168,78,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, hr * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.96)';
    ctx.beginPath();
    ctx.arc(px, py, hr * 0.7, 0, Math.PI * 2);
    ctx.fill();

    // the flash builds as the pod reaches the body
    const flash = smooth(0.82, 1, k);
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,252,245,${(flash * 0.92).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  } else {
    // ── PHASE 2: reveal the surface arrival, the flash fading out over it ──
    if (D.toFrame) ctx.drawImage(D.toFrame, 0, 0, W, H);
    const flash = 1 - Math.min(1, (t - LAUNCH) / FLASH_DUR);
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,252,245,${(flash * 0.92).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
}
