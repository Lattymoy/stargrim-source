// ─────────────────────────────────────────────────────────────
// Weapon icons (surface action button, combat mode)
//
// One solid amber SILHOUETTE per weapon type, drawn procedurally and scaled to
// the box size, each rotated to ICON_ANGLE so it reads dynamically. These mirror
// the in-game weapons (the plasma greatsword is a broad industrial slab blade,
// not a slim medieval sword). One weapon at a time, designed with Mac.
// ─────────────────────────────────────────────────────────────

import { PALETTE } from './cockpitHud.js';

const ICON_ANGLE = 0.7; // radians; weapon points up and to the right

/**
 * Draw a weapon icon silhouette centred on (cx, cy) in a box of size s.
 * @returns {boolean} true if `kind` has an icon and was drawn
 */
export function drawWeaponIcon(ctx, kind, cx, cy, s, P) {
  P = P || PALETTE;
  const r = s / 2;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.translate(cx, cy);
  ctx.rotate(ICON_ANGLE);

  let drew = true;
  if (kind === 'greatsword') {
    drawGreatsword(ctx, r, P);
  } else if (kind === 'heavybolt') {
    drawHeavyBolt(ctx, r, P);
  } else {
    drew = false;
  }
  ctx.restore();
  return drew;
}

// Plasma greatsword silhouette (around the origin, pointing up), traced from the
// rover.js rig: a broad industrial slab blade tapering to a fine point. In the
// rig the blade FACE (5.2u) is wider than the crossguard (3.4u), so no guard
// shows in profile -- the broad blade steps straight down to a slim grip and a
// counterweight pommel cap. One filled shape.
function drawGreatsword(ctx, r, P) {
  const pts = [
    [0, -0.95], // tip
    [0.18, -0.77],
    [0.26, -0.36],
    [0.33, 0.35], // blade base (broadest)
    [0.19, 0.41], // ricasso step-in
    [0.1, 0.45], // grip top
    [0.1, 0.88], // grip bottom
    [0.15, 0.88], // pommel cap top
    [0.15, 0.95], // pommel cap bottom
    [-0.15, 0.95],
    [-0.15, 0.88],
    [-0.1, 0.88],
    [-0.1, 0.45],
    [-0.19, 0.41],
    [-0.33, 0.35],
    [-0.26, -0.36],
    [-0.18, -0.77],
  ];
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const px = x * r;
    const py = y * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fillStyle = P.accent;
  ctx.fill();
}

// Heavy bolt silhouette (around the origin, muzzle up), composed from the
// rover.js rig's features: a chunky receiver, a long ribbed barrel into a flared
// muzzle brake, a big rotary drum magazine on the flank, an under-barrel fore
// grip, and a shoulder stock. Filled blocks (industrial/mechanical) + the drum
// circle, overlapping into one amber silhouette.
function drawHeavyBolt(ctx, r, P) {
  ctx.fillStyle = P.accent;
  const rect = (x, y, w, h) => ctx.fillRect(x * r, y * r, w * r, h * r);
  const circ = (cx, cy, rad) => {
    ctx.beginPath();
    ctx.arc(cx * r, cy * r, rad * r, 0, Math.PI * 2);
    ctx.fill();
  };

  // receiver (the bulk)
  rect(-0.18, 0.06, 0.36, 0.42);
  // shoulder stock (rear)
  rect(-0.15, 0.46, 0.3, 0.36);
  // barrel (long bore, muzzle up)
  rect(-0.07, -0.82, 0.14, 0.9);
  // heat-jacket rib rings
  rect(-0.115, -0.58, 0.23, 0.07);
  rect(-0.115, -0.42, 0.23, 0.07);
  rect(-0.115, -0.26, 0.23, 0.07);
  // muzzle brake (flared, two-step)
  rect(-0.15, -0.96, 0.3, 0.12);
  rect(-0.11, -0.85, 0.22, 0.05);
  // drum magazine (signature) bulging from the receiver flank
  circ(0.2, 0.28, 0.22);
  // under-barrel fore grip
  rect(-0.3, 0.12, 0.16, 0.12);
}
