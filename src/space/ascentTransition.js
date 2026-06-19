// ── ASCENT return transition (surface → vessel) ──────────────────────────────
// The space-side beat of a departure, the inverse of the descent. After the surface exit (the ship
// climbs out and clears frame under its own flight), the surface flares white as it blasts to orbit,
// then the vessel frame is revealed and the morpher pod streaks BACK from the body up to the parked
// mothership and docks. The flash masks the scene swap; the vessel scene (docked) is revealed once
// done. Same shape as descentTransition / warpTransition: start / tick / render / done, the module
// owns the frame while running (Runtime freezes the scene underneath until done).

let A = null;

const BLAST = 0.32; // s — the surface flares white as the ship blasts to orbit (flash builds)
const RETURN = 0.95; // s — the vessel revealed; the pod streaks back to it + docks (slowed from 0.62)
const TOTAL = BLAST + RETURN;

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Begin the ascent return.
 * @param {object} o
 *  fromFrame : canvas of the surface exit frame (the ship has cleared) — flares white in phase 1
 *  toFrame   : canvas of the vessel frame (the parked, docked mothership) — revealed in phase 2
 *  from      : { x, y } — the body's screen position (the pod's return origin)
 *  to        : { x, y } — the mothership's screen position (the dock)
 *  viewW, viewH : the live render size
 */
export function startAscent(o) {
  const W = o.viewW || 1;
  const H = o.viewH || 1;
  A = {
    fromFrame: o.fromFrame || null,
    toFrame: o.toFrame || null,
    from: o.from || { x: W * 0.5, y: H * 0.6 },
    to: o.to || { x: W * 0.5, y: H * 0.4 },
    t: 0,
  };
}

export function tickAscent(dtMs) {
  if (A) A.t += dtMs / 1000;
}

export function ascentDone() {
  return !A || A.t >= TOTAL;
}

export function renderAscent(ctx, W, H) {
  if (!A) return;
  const t = A.t;
  ctx.imageSmoothingEnabled = false;

  if (t < BLAST) {
    // ── PHASE 1: the surface flares white as the ship blasts to orbit ──
    if (A.fromFrame) ctx.drawImage(A.fromFrame, 0, 0, W, H);
    const flash = smooth(0, 1, t / BLAST) * 0.92;
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,252,245,${flash.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    return;
  }

  // ── PHASE 2: the vessel revealed; the pod streaks back from the body and docks ──
  if (A.toFrame) ctx.drawImage(A.toFrame, 0, 0, W, H);

  const k = Math.min(1, (t - BLAST) / RETURN);
  const ee = 1 - (1 - k) * (1 - k); // decelerate INTO the dock (ease-out, the inverse of the launch)
  const fx = A.from.x,
    fy = A.from.y;
  const tx = A.to.x,
    ty = A.to.y;
  const px = fx + (tx - fx) * ee;
  const py = fy + (ty - fy) * ee;

  const vis = 1 - smooth(0.9, 1, k); // the pod fades as it merges into the mothership at the dock
  if (vis > 0.01) {
    // flaming trail: warm segments fading back toward the body it came from
    const segs = 11;
    for (let i = 1; i <= segs; i++) {
      const f = i / segs;
      const bx = px + (fx - px) * f * 0.55;
      const by = py + (fy - py) * f * 0.55;
      const a = (1 - f) * 0.5 * Math.min(1, k * 3) * vis;
      const rr = 3.2 * (1 - f) + 0.6;
      const col = i < 3 ? '255,242,205' : i < 7 ? '255,168,78' : '226,86,38';
      ctx.fillStyle = `rgba(${col},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(bx, by, rr, 0, Math.PI * 2);
      ctx.fill();
    }

    // pod head: a white-hot core in a warm glow
    const hr = 4.2 * vis;
    const g = ctx.createRadialGradient(px, py, 0, px, py, hr * 3);
    g.addColorStop(0, `rgba(255,255,255,${(0.95 * vis).toFixed(3)})`);
    g.addColorStop(0.4, `rgba(255,222,150,${(0.6 * vis).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,168,78,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, hr * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${(0.96 * vis).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, hr * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // the flash carries over from the blast and fades out early in the return, revealing the vessel
  const flash = 1 - Math.min(1, k * 1.6);
  if (flash > 0) {
    ctx.fillStyle = `rgba(255,252,245,${(flash * 0.92).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }
}
