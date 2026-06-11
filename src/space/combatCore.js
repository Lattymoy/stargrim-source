// ── COMBAT CORE: the pure, testable heart of the Smash/Grow loop.
//
// Smash/Grow's defining mechanic: you ONLY attack when stopped. Moving cancels
// the combo. Stand still with an enemy in range and the character runs a fixed
// weapon STRING -- light, light, heavy finisher -- the finisher launching
// enemies across the arena (the "smash"). Movement is how you survive (group,
// kite, dodge telegraphs); standing still is how you deal damage. The tension
// between the two is the whole game.
//
// This module owns only the parts that must be deterministic and are worth
// testing in isolation:
//   - the combo timeline (which strike fires when, and the anim sample) so the
//     real weapon swing animations drive off one clock
//   - the pinball wall-reflection (a launched enemy bounces off the arena ring,
//     bleeding energy) -- the namesake feel
// The scene owns the live fight (enemy list, the player, spawning, the camera).

// A weapon combo is an ordered set of WINDOWS within a looping cycle (seconds).
// Each window plays one swing animation (seq) over [t0,t1) and deals its damage
// at the swing's `contact` fraction. The cycle wraps: hold position and the
// string repeats, exactly like Smash/Grow's continuous auto-combo.
//   seq:     which buildWalker attack track plays
//   contact: 0..1 fraction of the window where the hit lands (the swing's
//            impact frame -- mirrors the bench STRIKE_AT)
//   dmg / range / knock: the strike's bite, reach, and launch impulse
//   arc:     half-angle (radians) of the strike's forward cone (Infinity = ring)
//   heavy:   the finisher -- big launch, the pinball beat
export const GREATSWORD_COMBO = {
  cycle: 1.5,
  windups: 0.12, // a beat of commitment before the first hit (you can't insta-swing)
  windows: [
    {
      seq: 0,
      t0: 0.0,
      t1: 0.45,
      contact: 0.48,
      dmg: 16,
      range: 42,
      knock: 90,
      arc: 1.9,
      heavy: false,
    },
    {
      seq: 1,
      t0: 0.45,
      t1: 0.9,
      contact: 0.45,
      dmg: 16,
      range: 42,
      knock: 110,
      arc: 2.5,
      heavy: false,
    },
    {
      seq: 2,
      t0: 0.9,
      t1: 1.5,
      contact: 0.55,
      dmg: 34,
      range: 52,
      knock: 300,
      arc: Math.PI,
      heavy: true,
    },
  ],
};

// The heavy-bolt "combo" is really a slow firing cadence: one heavy shot per
// cycle, a long forward cone, a big single-target launch (the slug punts).
export const HEAVYBOLT_COMBO = {
  cycle: 1.15,
  windups: 0.16,
  windows: [
    {
      seq: 0,
      t0: 0.0,
      t1: 1.15,
      contact: 0.16,
      dmg: 30,
      range: 80,
      knock: 150,
      arc: 0.5,
      heavy: true,
    },
  ],
};

// The active window + the swing's 0..1 progress at combo-time t (wrapped).
// Drives the player's buildWalker atk channels so the real animation plays.
export function comboAnim(def, t) {
  const cyc = def.cycle;
  const tt = ((t % cyc) + cyc) % cyc;
  for (const w of def.windows)
    if (tt >= w.t0 && tt < w.t1) return { seq: w.seq, at: (tt - w.t0) / (w.t1 - w.t0), window: w };
  const last = def.windows[def.windows.length - 1];
  return { seq: last.seq, at: 1, window: last };
}

// Every strike whose contact instant falls in (prevT, curT]. comboT is absolute
// (it accumulates while you stand still and resets to 0 the moment you move),
// so this naturally handles wrapping across cycle boundaries -- a held position
// keeps landing the looping string. Returns the window objects that fired.
export function strikesInWindow(def, prevT, curT) {
  if (curT <= prevT) return [];
  const fired = [];
  const startCycle = Math.floor(prevT / def.cycle);
  const endCycle = Math.floor(curT / def.cycle);
  for (let c = startCycle; c <= endCycle; c++)
    for (const w of def.windows) {
      const ct = c * def.cycle + w.t0 + (w.t1 - w.t0) * w.contact;
      if (ct > prevT && ct <= curT) fired.push(w);
    }
  return fired;
}

// Is a target inside a strike's reach + forward cone? `face` is the strike's
// aim (radians); arc is the cone half-angle. Used to resolve who a swing hits.
export function inStrikeCone(dx, dy, range, face, arc) {
  const d = Math.hypot(dx, dy);
  if (d > range) return false;
  if (!isFinite(arc) || arc >= Math.PI) return true; // a full ring
  let da = Math.atan2(dy, dx) - face;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  return Math.abs(da) <= arc;
}

// PINBALL: reflect a launched body off the inside of the arena ring. If it
// would cross the boundary, clamp it to the wall and flip the OUTWARD radial
// velocity component, scaled by restitution (energy bleed). Tangential motion
// is preserved, so bodies skid along the wall and ricochet -- the pinball read.
export function bounceInArena(x, y, vx, vy, cx, cy, radius, rest = 0.62, pad = 0) {
  const dx = x - cx,
    dy = y - cy;
  const d = Math.hypot(dx, dy);
  const lim = radius - pad;
  if (d <= lim || d < 1e-6) return { x, y, vx, vy, hit: false, nx: 0, ny: 0 };
  const nx = dx / d,
    ny = dy / d;
  const vn = vx * nx + vy * ny; // outward component
  let nvx = vx,
    nvy = vy;
  if (vn > 0) {
    nvx = vx - (1 + rest) * vn * nx;
    nvy = vy - (1 + rest) * vn * ny;
  }
  return { x: cx + nx * lim, y: cy + ny * lim, vx: nvx, vy: nvy, hit: true, nx: -nx, ny: -ny };
}

// The SMASH meter: kills charge it; it caps at 1. (Trivial, but one source of
// truth keeps the scene and any HUD honest.)
export function addSmash(meter, amount) {
  return Math.max(0, Math.min(1, meter + amount));
}
export const SMASH_PER_KILL = 0.14; // ~7 kills to a full gauge
