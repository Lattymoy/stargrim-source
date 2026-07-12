// Dungeon foes (Dungeon Combat Arc, Phase C) -- the enemy-kind framework, translated
// from Stargrim's locked combat grammar (docs/bible/06-Combat/Ground Combat.md) into the
// dungeon walk view. Pure per-frame simulation: no rendering, no DOM -- the prototype
// draws what this returns, the suite drives it headlessly.
//
// THE GRAMMAR, restated as the framework contract:
//   - Charge-based + telegraphed: every attack is a FIXED SHAPE + a GROWING FILL racing
//     to meet it. Dodge = clear the shape before the fill lands.
//   - Aim LOCKS at ignition. The telegraph never re-tracks the player.
//   - Enemies ROOT to attack; the rooted RECOVERY after the hit is the punish window.
//   - One state object per enemy; kinds only ever write their own AI branch.
//   - hitT flinch on damage; knockback belongs to kills only (enemy side). Player
//     knock FROM enemy hits is the surface slammer's 175-knock pattern, kept.
//
// Kind slices land ONE AT A TIME (design + solo-tune + lock with Mac before the next).
// Telegraph shapes so far: 'circle' (a landing disc) and 'lane' (a locked firing strip).
// HUSK (LOCKED 2026-07-12) -- "a second slammer + a telegraphed pounce": a faster
// skirmisher that leaps from mid-range, the LANDING CIRCLE is the telegraph, aim locked
// at the leap's ignition, rooted recovery on the ground after the crash.
// RAVAGER (slice 2) -- "the mobile Lancer": the Lancer's locked firing grammar (charge
// locks a LANE, a 3-round volley rides it) + the reposition law: it NEVER fires twice
// from the same spot -- between volleys it paths through the dungeon to a new flanking
// position in its ring with line of sight. The travel + the charge root are its openings.

// ── the HUSK tuning block (solo-tune surface; every number is Mac's to move) ─────────
export const HUSK = {
  WALK: 42, // ground chase speed, world units/second (slammer is 36 -- the husk skirmishes)
  POUNCE_MIN: 40, // leap trigger band: roots + ignites when the player is inside it
  POUNCE_MAX: 96,
  ROOT: 0.25, // rooted aim beat at ignition -- the "crouch" read before the leap
  FLIGHT: 0.6, // airborne seconds; the landing fill races this + ROOT
  RADIUS: 22, // the landing circle (slammer's SLAM_R is 30 -- the husk hits tighter)
  DMG: 14,
  KNOCK: 140, // player knock on a landed hit (the slammer's 175 pattern, lighter)
  RECOVER: 0.9, // rooted crash recovery -- THE punish window
  COOLDOWN: 2.2, // seconds after recovery before the next pounce may ignite
  ARC: 26, // leap arc height, render-only (the sim is 2D; z is a show)
  HP: 3, // harness hp (contact "hits" until the player weapon lands in a later slice)
};

// ── the RAVAGER tuning block (solo-tune surface; every number is Mac's to move) ───────
export const RAVAGER = {
  MOVE: 40, // reposition travel speed, u/s
  BAND_MIN: 70, // the firing ring around the player
  BAND_MAX: 130,
  MIN_MOVE: 48, // never fires twice within this of the last firing spot
  CHARGE: 1.0, // the Lancer's locked wind-up: lane stamps at ignition, fills over this
  LANE_W: 10, // lane strip width
  LANE_MAX: 320, // lane length cap (walls cut it shorter)
  VOLLEY: 3, // rounds per volley
  VOLLEY_GAP: 0.16, // seconds between rounds (Lancer parity)
  SHOT_SPEED: 220, // projectile travel, u/s
  SHOT_R: 4, // projectile hit radius vs the player
  DMG: 9, // per round (Lancer parity)
  KNOCK: 70,
  RECOVER: 0.35, // brief rooted beat after the volley; the travel is the real opening
  HP: 2, // fragile -- flushing it out is the counterplay
};

export const CORPSE_FADE_S = 0.4; // the surface fade law (mirrors encounters.CORPSE_FADE)
export const FLINCH_S = 0.18; // hitT flinch length (the surface pattern)

// make a foe state object -- ONE object per enemy, the lifecycle contract. `kind` is the
// only branch selector; every kind reads/writes this same shape.
export function makeFoe(x, y, kind, waveI) {
  return {
    x,
    y,
    kind,
    waveI,
    hp: kind === 'husk' ? HUSK.HP : kind === 'ravager' ? RAVAGER.HP : 1,
    hitT: 0, // flinch timer
    dead: false,
    fade: 1, // corpse fade 1 -> 0 after death
    // movement / pathing (shared by grounded kinds)
    path: null,
    seg: 0,
    repath: 0,
    heading: 0,
    // attack state machine (kind-owned): 'idle' | 'root' | 'flight' | 'recover'
    atk: 'idle',
    atkT: 0, // seconds remaining in the current attack state
    cd: 0, // cooldown until the next ignition may fire
    // the locked telegraph (set at ignition, NEVER re-tracked)
    tele: null, // { x, y, r, total, t } -- t counts down; fill = 1 - t/total
    // flight kinematics (husk)
    fx0: 0,
    fy0: 0, // leap origin
    z: 0, // render-only arc height
    // reposition state (ravager): the chosen firing spot + the last spot fired from
    spot: null, // {x, y}
    lastFire: null, // {x, y}
    volleyN: 0, // rounds left in the current volley
    volleyT: 0, // time to the next round
  };
}

// ── the per-frame kind update ─────────────────────────────────────────────────────────
// ctx: { player: {x, y}, dt (seconds), findPath(from {x,y}, to {x,y}) -> [{x,y}]|null,
//        repathS (default 0.5), onPlayerHit(dmg, knock, nx, ny) }
// Returns nothing; mutates the foe. The host renders foe + foe.tele.
export function updateFoe(f, ctx) {
  const dt = ctx.dt;
  if (f.dead) {
    f.fade -= dt / CORPSE_FADE_S;
    return;
  }
  if (f.hitT > 0) f.hitT -= dt;
  if (f.cd > 0) f.cd -= dt;

  if (f.kind === 'husk') return updateHusk(f, ctx);
  if (f.kind === 'ravager') return updateRavager(f, ctx);
  // slammer / lancer remain Phase B contact probes until their own kind slices land:
  // slammers chase, lancers hold. (Their locked surface grammar ports in later slices.)
  if (f.kind === 'slammer') chaseAlongMesh(f, ctx, 36);
}

// shared grounded chase: repath on a timer, walk the funnel at `speed` u/s.
function chaseAlongMesh(f, ctx, speed) {
  f.repath -= ctx.dt;
  if (f.repath <= 0 || !f.path) {
    f.path = ctx.findPath({ x: f.x, y: f.y }, { x: ctx.player.x, y: ctx.player.y });
    f.seg = 0;
    f.repath = ctx.repathS ?? 0.5;
  }
  if (!f.path || f.path.length < 2) return;
  let step = speed * ctx.dt;
  while (step > 0 && f.seg + 1 < f.path.length) {
    const b = f.path[f.seg + 1];
    const dx = b.x - f.x,
      dy = b.y - f.y;
    const L = Math.hypot(dx, dy) || 1e-6;
    if (step < L) {
      f.x += (dx / L) * step;
      f.y += (dy / L) * step;
      f.heading = Math.atan2(dy, dx);
      step = 0;
    } else {
      f.x = b.x;
      f.y = b.y;
      f.seg++;
      step -= L;
    }
  }
}

// ── the HUSK ──────────────────────────────────────────────────────────────────────────
function updateHusk(f, ctx) {
  const dt = ctx.dt,
    P = ctx.player;
  if (f.atk === 'idle') {
    const d = Math.hypot(P.x - f.x, P.y - f.y);
    if (d < HUSK.POUNCE_MIN) {
      // TOO CLOSE: the skirmish identity -- back off toward the band. A blocked
      // backpedal (cornered against rock) drops the minimum: it pounces point-blank
      // rather than face-hugging forever (traced 2026-07-12: without this, a knocked
      // player inside the band left the husk chasing to dist 0 and never igniting).
      const L = d || 1;
      const bx = f.x - ((P.x - f.x) / L) * HUSK.WALK * dt,
        by = f.y - ((P.y - f.y) / L) * HUSK.WALK * dt;
      const can = !ctx.walkable || ctx.walkable(bx, by);
      if (can) {
        f.x = bx;
        f.y = by;
        f.heading = Math.atan2(P.y - f.y, P.x - f.x); // faces the player while retreating
        return;
      }
      if (f.cd > 0) return; // cornered but cooling: hold
      // cornered + ready: ignite point-blank
    } else if (f.cd > 0 || d > HUSK.POUNCE_MAX) {
      chaseAlongMesh(f, ctx, HUSK.WALK);
      return;
    }
    if (f.cd <= 0) {
      // IGNITION: root, and the aim LOCKS -- the telegraph lands where the player IS,
      // never where they go. The fill races ROOT + FLIGHT.
      f.atk = 'root';
      f.atkT = HUSK.ROOT;
      const total = HUSK.ROOT + HUSK.FLIGHT;
      f.tele = { kind: 'circle', x: P.x, y: P.y, r: HUSK.RADIUS, total, t: total };
      f.fx0 = f.x;
      f.fy0 = f.y;
      f.heading = Math.atan2(P.y - f.y, P.x - f.x);
    }
    return;
  }
  if (f.tele) f.tele.t = Math.max(0, f.tele.t - dt);
  if (f.atk === 'root') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'flight';
      f.atkT = HUSK.FLIGHT;
    }
    return;
  }
  if (f.atk === 'flight') {
    f.atkT -= dt;
    const u = Math.max(0, Math.min(1, 1 - f.atkT / HUSK.FLIGHT));
    f.x = f.fx0 + (f.tele.x - f.fx0) * u;
    f.y = f.fy0 + (f.tele.y - f.fy0) * u;
    f.z = Math.sin(u * Math.PI) * HUSK.ARC; // render-only arc
    if (f.atkT <= 0) {
      // THE LANDING: the fill met the boundary. Damage iff the player is still
      // inside the locked circle -- dodging cleared the shape.
      f.x = f.tele.x;
      f.y = f.tele.y;
      f.z = 0;
      const dx = P.x - f.tele.x,
        dy = P.y - f.tele.y;
      if (dx * dx + dy * dy <= HUSK.RADIUS * HUSK.RADIUS) {
        // knock normal: outward from the landing centre; a DEAD-CENTRE hit (dx=dy=0)
        // degenerates, so fall back to the flight heading (traced 2026-07-12: the zero
        // normal left the player at dist 0 and contact suicided the husk in 3 frames).
        const L = Math.hypot(dx, dy);
        const nx = L > 1e-6 ? dx / L : Math.cos(f.heading),
          ny = L > 1e-6 ? dy / L : Math.sin(f.heading);
        ctx.onPlayerHit?.(HUSK.DMG, HUSK.KNOCK, nx, ny);
      }
      f.tele = null;
      f.atk = 'recover';
      f.atkT = HUSK.RECOVER; // rooted: the punish window
    }
    return;
  }
  if (f.atk === 'recover') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'idle';
      f.cd = HUSK.COOLDOWN;
      f.path = null; // force a fresh path off the crash point
      f.repath = 0;
    }
  }
}

// ── LOS + lanes + shots (shared by ranged kinds; the harness and the suite both use) ──
// ctx.shotBlocked(x, y): true where a projectile stops -- the WALL truth (hf >= WALK_T),
// deliberately ignoring gates + the world border (lanes are honest; fights are indoors).
export function losClear(ctx, ax, ay, bx, by) {
  const L = Math.hypot(bx - ax, by - ay);
  const n = Math.max(2, Math.ceil(L / 3));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (ctx.shotBlocked(ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
  }
  return true;
}
// the lane's real length from (x, y) along (dx, dy): the first wall inside max wins.
export function laneEnd(ctx, x, y, dx, dy, max) {
  const step = 3;
  for (let d = step; d <= max; d += step) {
    if (ctx.shotBlocked(x + dx * d, y + dy * d)) return d - step;
  }
  return max;
}
// projectiles: pure per-frame. Returns false when the shot dies (wall or hit).
export function makeShot(x, y, dx, dy, spec) {
  return { x, y, dx, dy, speed: spec.speed, r: spec.r, dmg: spec.dmg, knock: spec.knock };
}
export function updateShot(s, ctx) {
  const step = s.speed * ctx.dt;
  const n = Math.max(1, Math.ceil(step / 3));
  for (let i = 0; i < n; i++) {
    s.x += (s.dx * step) / n;
    s.y += (s.dy * step) / n;
    if (ctx.shotBlocked(s.x, s.y)) return false;
    const px = ctx.player.x - s.x,
      py = ctx.player.y - s.y;
    if (px * px + py * py <= s.r * s.r) {
      ctx.onPlayerHit?.(s.dmg, s.knock, s.dx, s.dy);
      return false;
    }
  }
  return true;
}

// ── the RAVAGER ───────────────────────────────────────────────────────────────────────
// pick the next firing spot: candidates on the ring around the player, needing nav
// footing + LOS + real separation from the last firing spot; flanking bearings score
// higher (it circles, never backpedals in place). null = no spot (tiny room fallback).
function pickRavagerSpot(f, ctx) {
  const P = ctx.player;
  const bearing = Math.atan2(f.y - P.y, f.x - P.x);
  let best = null,
    bestScore = -Infinity;
  for (let k = 0; k < 16; k++) {
    // flank offsets first: +-50..130 degrees off the current bearing, alternating sides
    const off = (0.9 + 1.4 * ((k >> 1) / 8)) * (k & 1 ? 1 : -1); // +-0.9..2.13 rad flanks
    const th = bearing + off;
    const r = RAVAGER.BAND_MIN + (((k * 7919) % 61) / 60) * (RAVAGER.BAND_MAX - RAVAGER.BAND_MIN);
    const x = P.x + Math.cos(th) * r,
      y = P.y + Math.sin(th) * r;
    if (!ctx.navWalkable(x, y)) continue;
    if (!losClear(ctx, x, y, P.x, P.y)) continue;
    if (f.lastFire) {
      const dx = x - f.lastFire.x,
        dy = y - f.lastFire.y;
      if (dx * dx + dy * dy < RAVAGER.MIN_MOVE * RAVAGER.MIN_MOVE) continue;
    }
    const score = Math.abs(off) - Math.hypot(x - f.x, y - f.y) / 400; // flank hard, travel cheap
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  return best;
}

function updateRavager(f, ctx) {
  const dt = ctx.dt,
    P = ctx.player;
  if (f.atk === 'idle') {
    // arriving or arrived: needs a spot with footing + LOS, then ignites
    if (!f.spot) f.spot = pickRavagerSpot(f, ctx);
    const target = f.spot || { x: f.x, y: f.y };
    const d = Math.hypot(target.x - f.x, target.y - f.y);
    if (d > 3) {
      // travel the mesh to the spot (the reposition -- nav's workout)
      f.repath -= dt;
      if (f.repath <= 0 || !f.path) {
        f.path = ctx.findPath({ x: f.x, y: f.y }, target);
        f.seg = 0;
        f.repath = 0.6;
      }
      if (f.path && f.path.length > 1) {
        let step = RAVAGER.MOVE * dt;
        while (step > 0 && f.seg + 1 < f.path.length) {
          const b = f.path[f.seg + 1];
          const dx = b.x - f.x,
            dy = b.y - f.y;
          const L = Math.hypot(dx, dy) || 1e-6;
          if (step < L) {
            f.x += (dx / L) * step;
            f.y += (dy / L) * step;
            f.heading = Math.atan2(dy, dx);
            step = 0;
          } else {
            f.x = b.x;
            f.y = b.y;
            f.seg++;
            step -= L;
          }
        }
      } else if (!f.path || f.path.length < 2) {
        f.spot = null; // unreachable spot: repick next frame
      }
      return;
    }
    // at the spot: LOS may have rotted during travel -- repick, else IGNITE
    if (!losClear(ctx, f.x, f.y, P.x, P.y)) {
      f.spot = pickRavagerSpot(f, ctx);
      return;
    }
    const ldx = P.x - f.x,
      ldy = P.y - f.y;
    const L = Math.hypot(ldx, ldy) || 1;
    const dx = ldx / L,
      dy = ldy / L;
    f.atk = 'root'; // the CHARGE: the lane stamps NOW (aim locks at ignition) and fills
    f.atkT = RAVAGER.CHARGE;
    f.tele = {
      kind: 'lane',
      x: f.x,
      y: f.y,
      dx,
      dy,
      w: RAVAGER.LANE_W,
      len: laneEnd(ctx, f.x, f.y, dx, dy, RAVAGER.LANE_MAX),
      total: RAVAGER.CHARGE,
      t: RAVAGER.CHARGE,
    };
    f.heading = Math.atan2(dy, dx);
    return;
  }
  if (f.tele) f.tele.t = Math.max(0, f.tele.t - dt);
  if (f.atk === 'root') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      // the fill met the boundary: the volley rides the LOCKED lane, player moved or not
      f.atk = 'volley';
      f.volleyN = RAVAGER.VOLLEY;
      f.volleyT = 0;
    }
    return;
  }
  if (f.atk === 'volley') {
    f.volleyT -= dt;
    if (f.volleyT <= 0 && f.volleyN > 0) {
      f.volleyN--;
      f.volleyT = RAVAGER.VOLLEY_GAP;
      ctx.spawnShot?.(
        makeShot(f.tele.x, f.tele.y, f.tele.dx, f.tele.dy, {
          speed: RAVAGER.SHOT_SPEED,
          r: RAVAGER.SHOT_R,
          dmg: RAVAGER.DMG,
          knock: RAVAGER.KNOCK,
        }),
      );
    }
    if (f.volleyN <= 0 && f.volleyT <= 0) {
      f.lastFire = { x: f.x, y: f.y }; // this spot is spent -- the reposition law
      f.tele = null;
      f.atk = 'recover';
      f.atkT = RAVAGER.RECOVER;
    }
    return;
  }
  if (f.atk === 'recover') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'idle';
      f.spot = null; // force a fresh pick
      f.path = null;
      f.repath = 0;
    }
  }
}

// damage a foe (the harness contact-hit today; the player weapon later). Returns true
// on the killing blow. Flinch on every hit; the corpse starts its fade.
export function hitFoe(f, dmg = 1) {
  if (f.dead) return false;
  f.hp -= dmg;
  f.hitT = FLINCH_S;
  if (f.hp <= 0) {
    f.dead = true;
    // a mid-flight kill drops the locked telegraph with the body
    f.tele = null;
    f.atk = 'idle';
    f.z = 0;
    return true;
  }
  return false;
}
