// ── COMBAT DROPS ─────────────────────────────────────────────────────────────────────────
// What a kill leaves on the ground, and what happens to it. Extracted from surfaceWorld so
// the cavern drops the same loot the same way (Mac 2026-07-21: "I don't get why underground
// is not in parity with the surface").
//
// It was not a gap anybody designed. The cavern came out of the prototype walk view, whose
// fights existed to tune enemy behaviour and never paid anything -- and Phase 0's discipline
// was to change NOTHING while extracting, so the prototype's silence came across intact. The
// result was a scene where you clear waves for no reward at all.
//
// The physics are the surface's: a blob pops off the body with an outward kick and a vertical
// arc, falls under gravity, settles, and bobs. When the fight ends the arena VACUUMS what is
// left to the player along a curved bezier rather than making them walk the room picking
// things up -- the curve and the float are the reason it reads as a reward rather than a
// chore. A knockout banks nothing: the unswept loot is lost with the fight.
//
// This module owns the model and the motion. What a drop is WORTH, and where it goes when it
// banks, stay with the caller -- the surface stows glint in the on-person stash and a cavern
// may want somewhere else, and a module that decided that for both would be guessing.

export const GLINT_PER_KILL = 8; // glint blob value per enemy kill (Economy & Loot)
export const CORE_DROP_CHANCE = 0.08; // chance a kill also drops a Warp Core
const DROP_GRAVITY = 150; // world-u/s^2 on a falling blob
// These ARE the surface's numbers, not new ones. The first extraction wrote 0.55 and 1.7
// against the surface's live 0.6 and 1.6 -- a divergence in the exact physics the module was
// meant to unify, and the 2026-07-21 audit's own finding. The surface imports them now, so
// there is one sweep, at one duration, and it is the one the shipped game runs.
export const VAC_DUR = 0.6; // seconds for the sweep to reach the player
export const VAC_EASE = 1.6; // >1 eases IN: it hangs, then rushes
export const VAC_ZPEAK = 26; // how high the sweep arcs on its way
export const VAC_ARC = 1.0; // sideways bow of the curve (0 = a straight line)

/**
 * A blob off a body. `rnd` is passed in so a caller with a seeded stream can have repeatable
 * drops; the surface passes Math.random, which is what it always used.
 */
export function makeDrop(x, y, kind, amt, rnd = Math.random) {
  const a = rnd() * Math.PI * 2;
  const s = 12 + rnd() * 10;
  return {
    x,
    y,
    z: 6 + rnd() * 4,
    kind,
    amt,
    age: 0,
    vx: Math.cos(a) * s,
    vy: Math.sin(a) * s,
    vz: 38 + rnd() * 28,
    vac: false, // being swept
    vt: 0, // time along the sweep
    sx: 0, // where the sweep started, and its control point
    sy: 0,
    sz: 0,
    cx: 0,
    cy: 0,
  };
}

/** the kill's own drops: always glint, rarely a core */
export function dropsForKill(x, y, rnd = Math.random) {
  const out = [makeDrop(x, y, 'glint', GLINT_PER_KILL, rnd)];
  if (rnd() < CORE_DROP_CHANCE) out.push(makeDrop(x, y, 'core', 1, rnd));
  return out;
}

/**
 * Begin the sweep. The control point bows the curve sideways from the straight line, so the
 * blobs arc in rather than sliding along it -- with VAC_ARC at 0 they would.
 */
export function startVacuum(drops, px, py) {
  for (const d of drops) {
    if (d.vac) continue;
    d.vac = true;
    d.vt = 0;
    d.sx = d.x;
    d.sy = d.y;
    d.sz = d.z;
    const mx = (d.x + px) / 2,
      my = (d.y + py) / 2;
    const nx = -(py - d.y),
      ny = px - d.x;
    const nl = Math.hypot(nx, ny) || 1;
    d.cx = mx + (nx / nl) * 40 * VAC_ARC;
    d.cy = my + (ny / nl) * 40 * VAC_ARC;
  }
}

/**
 * Step every drop. Returns the ones that ARRIVED this frame -- the caller banks them, because
 * where loot goes is the caller's business. Arrived drops are removed from the array.
 */
export function updateDrops(drops, dt, px, py) {
  const banked = [];
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.age += dt;
    if (d.vac) {
      d.vt += dt;
      const t = Math.min(1, d.vt / VAC_DUR),
        te = Math.pow(t, VAC_EASE),
        u = 1 - te;
      d.x = u * u * d.sx + 2 * u * te * d.cx + te * te * px;
      d.y = u * u * d.sy + 2 * u * te * d.cy + te * te * py;
      d.z = d.sz * (1 - te) + VAC_ZPEAK * Math.sin(Math.PI * te);
      if (t >= 1) {
        banked.push(d);
        drops.splice(i, 1);
      }
    } else if (d.z > 0 || d.vz !== 0) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.vz -= DROP_GRAVITY * dt;
      if (d.z <= 0) {
        d.z = 0;
        d.vz = 0;
        d.vx = 0;
        d.vy = 0;
      }
    }
  }
  return banked;
}

/** the idle bob a settled blob has, so it reads as a thing to pick up rather than scenery */
export function dropBob(d) {
  return d.z === 0 && !d.vac ? Math.sin((d.age + d.x) * 3) * 1.5 : 0;
}
