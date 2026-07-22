// ── COMBAT CORE: the pure, testable heart of the Smash/Grow loop.
//
// Smash/Grow's defining mechanic: you ONLY attack when stopped. Moving cancels
// the combo. Stand still with an enemy in range and the character runs a fixed
// weapon STRING -- light, light, heavy finisher. A KILLING blow launches the
// enemy across the arena into the pinball (the "smash"); survivors take the hit
// but hold position. Movement is how you survive (group, kite, dodge
// telegraphs); standing still is how you deal damage. The tension between the
// two is the whole game.
//
// This module owns only the parts that must be deterministic and are worth
// testing in isolation:
//   - the combo timeline (which strike fires when, and the anim sample) so the
//     real weapon swing animations drive off one clock
//   - the pinball wall-reflection (a launched enemy bounces off the arena ring,
//     bleeding energy) -- the namesake feel
// The scene owns the live fight (enemy list, the player, spawning, the camera).

// A weapon combo is an ordered STRING of steps. Each step is one full swing
// with ITS OWN duration -- pacing is per hit (a fast opener, a violent slow
// finisher), not a uniform cycle. After the last step a REST beat holds the
// carry stance, then the string loops: hold your ground and the bot keeps
// swinging, exactly Smash/Grow's continuous auto-combo.
//   seq      which buildWalker attack track plays
//   dur      the step's duration in seconds
//   strikeAt 0..1 fraction of the step where the blade crosses the target
//            (the impact frame -- MUST sit on the track's contact snap)
//   dmg / range / knock / arc / heavy -- the strike's bite, reach, launch,
//            cone half-angle, and whether this is the launching finisher
//   stepIn   world units of REAL forward stride toward the target through
//            the wind-up: the gap-closer. Knockback used to push the target
//            out of the next hit's reach -- the combo defeated itself; the
//            stride is what lets a string CONNECT.
// `grace` is combo persistence: the string survives this long with no
// target in reach (a hopper mid-arc) instead of hard-resetting -- the old
// one-empty-frame reset was why the finisher never fired in play.
export const GREATSWORD_COMBO = {
  steps: [
    // RISING CUT: the fast opener -- a committed low-back load, then up-through
    {
      seq: 0,
      dur: 0.46,
      strikeAt: 0.52,
      dmg: 16,
      range: 30,
      knock: 95,
      arc: 1.5,
      heavy: false,
      stepIn: 10,
      gun: false,
    },
    // BOOSTER AERIAL CUT: leap + descending sweep, the widest light arc
    {
      seq: 1,
      dur: 0.52,
      strikeAt: 0.5,
      dmg: 18,
      range: 32,
      knock: 115,
      arc: 2.0,
      heavy: false,
      stepIn: 14,
      gun: false,
    },
    // BOOSTER SLAM: the launching finisher -- rocket up, hang, CRASH through
    {
      seq: 2,
      dur: 0.8,
      strikeAt: 0.55,
      dmg: 32,
      range: 36,
      knock: 290,
      arc: 2.8,
      heavy: true,
      stepIn: 6,
      gun: false,
    },
  ],
  rest: 0.3, // the settle beat after the slam before the string may loop
  grace: 0.5, // target-gap persistence -- bridges a full hopper hop-arc
};

// The heavy bolt's string: two SLUGS (long-lane single-target punts off the
// repeater cadence) into the MORTAR LOB -- a charged ballistic shell whose
// blast is the launching AoE finisher (the cannon's pinball beat). `seq`
// here picks the GUN cycle mode (0 fire / 1 lob), and each strikeAt sits
// EXACTLY on rover.js GUN_SHOT_AT for that mode -- the damage frame is the
// muzzle-flash frame. `gun`/`lob` flags drive the scene's resolution branch
// (a slug raycasts one target; the lob launches a shell, the blast does the
// work when it lands).
export const HEAVYBOLT_COMBO = {
  steps: [
    {
      seq: 0,
      dur: 0.55,
      strikeAt: 0.16,
      dmg: 14,
      range: 85,
      knock: 80,
      arc: 0.35,
      heavy: false,
      stepIn: 0,
      gun: true,
    },
    {
      seq: 0,
      dur: 0.55,
      strikeAt: 0.16,
      dmg: 14,
      range: 85,
      knock: 80,
      arc: 0.35,
      heavy: false,
      stepIn: 0,
      gun: true,
    },
    {
      seq: 1,
      dur: 0.95,
      strikeAt: 0.55,
      dmg: 26,
      range: 95,
      knock: 240,
      arc: 0.5,
      heavy: true,
      stepIn: 0,
      gun: true,
      lob: true,
    },
  ],
  rest: 0.25,
  grace: 0.5,
};

// The on-foot RIFLE (Mac 2026-07-22: "dungeon combat on foot only ... the player character
// using the same combat system ... we have a rifle and pistol state"). This is a ranged
// weapon like the heavybolt, but it belongs to the FIGURE, not the machine: it drives the
// figure's `shoot` pose (aim, ~6-7 shots/sec recoil, muzzle climb) rather than the walker's
// cannon. Mechanically it is a fast repeating single-shot -- every step fires one round, no
// melee fallback, no heavy lob -- so the string is one short step on a tight loop. The
// numbers are rifle-shaped against the heavybolt's cannon: less damage per round and a
// lighter knock than the bolt, but a much faster cadence and longer reach, so it reads as
// suppressing fire rather than a siege cannon. Fired rounds reuse spawnBolt/the bolts list
// and the shared foe/hit pipeline unchanged -- a rifle round is a projectile like any other.
export const RIFLE_COMBO = {
  steps: [
    {
      seq: 0,
      dur: 0.15, // ~6-7 rounds/sec, matching the figure's firePh cadence (idT * 6.5)
      strikeAt: 0.04, // the round leaves early in the step, near the recoil spike
      dmg: 9, // per round; low, because the cadence is high
      range: 130, // reaches further than the cannon's 95 -- a rifle, not a lobber
      knock: 40, // a nudge, not the bolt's 240 slam
      arc: 0.28, // a tight aim cone; the rifle is pointed, not swept
      heavy: false,
      stepIn: 0,
      gun: true,
    },
  ],
  rest: 0.0, // no rest beat: hold the trigger, keep firing
  grace: 0.5,
};

// One full loop of the string: every step plus the rest beat.
export function comboCycle(def) {
  let c = def.rest;
  for (const w of def.steps) c += w.dur;
  return c;
}

// The active step + the swing's 0..1 progress at combo-time t (looped).
// Drives the player's buildWalker atk channels so the real animation plays.
// In the REST gap it reports the last step held at 1 with idle:true -- the
// renderer drops the atk and the bot settles into the live carry stance.
export function comboAnim(def, t) {
  const cyc = comboCycle(def);
  let tt = ((t % cyc) + cyc) % cyc;
  for (const w of def.steps) {
    if (tt < w.dur) return { seq: w.seq, at: tt / w.dur, step: w, idle: false };
    tt -= w.dur;
  }
  const last = def.steps[def.steps.length - 1];
  return { seq: last.seq, at: 1, step: last, idle: true };
}

// Every strike whose contact instant falls in (prevT, curT]. comboT is
// absolute (it accumulates while the string holds and resets when it
// breaks), so this naturally handles looping across the cycle boundary.
// Returns the step objects that fired.
export function strikesInWindow(def, prevT, curT) {
  if (curT <= prevT) return [];
  const cyc = comboCycle(def);
  const fired = [];
  for (let c = Math.floor(prevT / cyc); c <= Math.floor(curT / cyc); c++) {
    let base = c * cyc;
    for (const w of def.steps) {
      const ct = base + w.dur * w.strikeAt;
      if (ct > prevT && ct <= curT) fired.push(w);
      base += w.dur;
    }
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

// ═══════════════════════════════════════════════════════════════════════════
// SHARED COMBAT LAW (extracted 2026-06-12 from surface-view's inline loop so
// every consumer runs ONE implementation -- identical by construction, never
// by transcription). Effects stay caller-side; these own
// every behavior-defining constant and formula.
// ═══════════════════════════════════════════════════════════════════════════

export const ENEMY_R = 6; // body radius for contact + separation
export const STOP_SPEED = 7; // below this the player is "stopped" and the combo runs
export const BOLT_SPEED = 340; // heavy-bolt slug speed
export const BOLT_HITSTOP = 0.05; // the bite a landed round applies (floor)
export const MELEE_HIT_FLASH = 0.18; // target flash on a blade hit
export const BOLT_HIT_FLASH = 0.14; // target flash on a landed round

// the contact bite per melee step: heavy lands hardest, the aerial cut snaps
export function hitstopFor(w) {
  return w.heavy ? 0.12 : w.seq === 1 ? 0.05 : 0.045;
}

// max engage reach for a combo: the longest step's range plus the body radius
export function comboReach(def) {
  return Math.max(...def.steps.map((w) => w.range)) + ENEMY_R;
}

// the STOP-TO-ATTACK gate: the string holds while stopped with a target in
// reach, and persists through brief gaps via the combo's own grace
export function holdsString({ stopped, blocked, inReach, active, graceT, grace }) {
  return stopped && !blocked && (inReach || (active && graceT < grace));
}

// wrapped turn toward a target heading at a rate (the cannon tracks at 30,
// the sword turns weighty at 12)
export function turnToward(face, target, rate, dt) {
  let dh = target - face;
  while (dh > Math.PI) dh -= 2 * Math.PI;
  while (dh < -Math.PI) dh += 2 * Math.PI;
  return face + dh * Math.min(1, dt * rate);
}

// STEP-IN: the windup stride toward the step's ideal range -- returns the
// advance for this frame (a position nudge, never velocity)
export function stepInAdvance(w, at, dist, dt) {
  if (at >= w.strikeAt || w.stepIn <= 0) return 0;
  const ideal = w.range * 0.55;
  if (dist <= ideal) return 0;
  return Math.min((w.stepIn / (w.dur * w.strikeAt)) * dt, dist - ideal);
}

// apply a landed hit to a target: damage, the hit flash, and the knock as a
// DIRECT velocity add along the line (the one true knock). When knockOnlyOnKill
// is set (player vs enemies), survivors take NO knock and hold position -- the
// knock becomes the killing blow's launch impulse, so the pinball is a death
// effect, not a per-hit shove. Other callers (enemy fire vs the player) knock
// every hit as before.
export function applyHit(target, dmgSource, nx, ny, flash, knockOnlyOnKill = false) {
  target.hp -= dmgSource.dmg;
  target.hitT = flash;
  if (!knockOnlyOnKill || target.hp <= 0) {
    target.vx += nx * dmgSource.knock;
    target.vy += ny * dmgSource.knock;
  }
}

// a heavy-bolt slug: fast straight round at bore height; the round carries
// the punch
export function spawnBolt(x, y, dx, dy, w) {
  return {
    x,
    y,
    dx,
    dy,
    sp: BOLT_SPEED,
    traveled: 0,
    range: w.range + ENEMY_R,
    dmg: w.dmg,
    knock: w.knock,
  };
}

// fly the bolts and resolve impacts (damage + knock applied here, the one
// source of truth); returns impact records for caller-side effects. Targets
// need {x, y, hp, vx, vy, hitT, dead}; an optional skip(t) excludes (e.g.
// launched bodies). Hit and spent rounds are removed in place.
export function updateBolts(bolts, dt, targets, skip, knockOnlyOnKill = false) {
  const impacts = [];
  const fizzles = [];
  for (let i = bolts.length - 1; i >= 0; i--) {
    const bo = bolts[i];
    const step = bo.sp * dt;
    bo.x += bo.dx * step;
    bo.y += bo.dy * step;
    bo.traveled += step;
    let hit = null;
    for (const t of targets) {
      if (t.dead || (skip && skip(t))) continue;
      const dd = (t.x - bo.x) ** 2 + (t.y - bo.y) ** 2;
      if (dd < (ENEMY_R + 2.5) ** 2) {
        hit = t;
        break;
      }
    }
    if (hit) {
      applyHit(hit, bo, bo.dx, bo.dy, BOLT_HIT_FLASH, knockOnlyOnKill);
      impacts.push({ bolt: bo, target: hit });
      bolts.splice(i, 1);
      continue;
    }
    if (bo.traveled >= bo.range) {
      // a clean miss fizzles -- the caller draws the pop where the round dies
      fizzles.push({ x: bo.x, y: bo.y });
      bolts.splice(i, 1);
    }
  }
  return { impacts, fizzles };
}
