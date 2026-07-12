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
// BULWARK (slice 5) -- SHIELD PRESSURE + the MORTAR CIRCLE + the CORE FLANK PUNISH. The
// wall that walks at you: a slow mesh advance behind a frontal shield that BLOCKS hits
// inside its arc -- damage only lands from the flank or back (the core). On cadence,
// with the player in its band, it ROOTS (heading LOCKS -- the flank window opens), a
// mortar circle stamps on the player and fills, the shell lands, a rooted recover, then
// the walk resumes. It stands still to fire (the ranged rule honoured); the walk is
// pressure, never a reposition-to-fire.
// FLICKER (slice 4, LOCKED by Mac 2026-07-12) -- the MATERIALIZE CIRCLE IS THE TELEGRAPH. It phases out of the
// world (untouchable, unseen), a circle stamps ON the player's position (aim locks at
// the stamp) and fills; at the fill it MATERIALIZES at the circle's centre with the
// blade strike -- inside = hit, outside = clean -- then it is SOLID for a window: the
// only time it can be touched, the punish that carries the kind. Then it phases again.
// IDOL (slice 3, LOCKED by Mac 2026-07-12) -- the LONG locked lane, hitscan honest. A planted anchor with the
// biggest read in the roster: a wall-to-wall lane stamps at ignition and fills over a
// LONG charge; at the instant the fill meets the boundary the beam fires HITSCAN --
// in the strip at that instant = hit, no travel time, no post-fire dodge. The honesty
// is the length of the read: you clear the lane before the fill lands, or you wear it.
// Its recover is the roster's widest punish window.
// RAVAGER (slice 2, LOCKED by Mac 2026-07-12) -- a PLANTED single-lane turret (his
// rules: ranged units stand still; one lane, simple, works). It holds its ground; with
// the player in reach and in sight the 1.0s charge stamps ONE locked lane whose fill
// races the wind-up, then a 3-round volley rides it blind. No LOS = holds fire; the
// room's geometry is the player's cover, closing the gap is the counterplay.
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
  RANGE: 280, // reach: ignites only with the player inside it AND in line of sight
  CHARGE: 1.0, // the Lancer's locked wind-up: lanes stamp at ignition, fill over this
  LANE_W: 10, // per-lane strip width
  LANE_MAX: 320, // lane length cap (walls cut it shorter)
  VOLLEY: 3, // rounds per volley
  VOLLEY_GAP: 0.16, // seconds between rounds (Lancer parity)
  SHOT_SPEED: 220, // projectile travel, u/s
  SHOT_R: 4, // projectile hit radius vs the player
  DMG: 9, // per round (Lancer parity)
  KNOCK: 70,
  RECOVER: 0.6, // rooted beat between volleys -- the approach window on a planted gun
  HP: 2, // fragile -- closing the gap and flushing it is the counterplay
};

// ── the IDOL tuning block (solo-tune surface; every number is Mac's to move) ──────────
export const IDOL = {
  RANGE: 340, // reach: ignites only with the player inside it AND in line of sight
  CHARGE: 1.4, // the LONG read: the lane fills over this, then the beam is instant
  LANE_W: 12, // the strip
  LANE_MAX: 600, // effectively wall-to-wall; rock cuts it
  DMG: 16, // one heavy hit
  KNOCK: 120, // down-lane
  BEAM_T: 0.12, // render-only afterglow of the fired beam
  RECOVER: 1.1, // the roster's widest punish window
  HP: 4, // the anchor -- it takes commitment to drop
};

// ── the FLICKER tuning block (solo-tune surface; every number is Mac's to move) ───────
export const FLICKER = {
  RANGE: 220, // phases toward a strike only with the player inside this at phase-out
  SOLID: 1.4, // the vulnerability window after materializing -- the whole counterplay
  GAP: 0.5, // gone: the disorienting beat between vanishing and the circle stamping
  CHARGE: 0.7, // the materialize circle's fill -- the twitchiest read in the roster
  RADIUS: 18, // the strike circle
  DMG: 12,
  KNOCK: 120, // outward from the materialize point
  HP: 2, // only touchable while SOLID
};

// ── the BULWARK tuning block (solo-tune surface; every number is Mac's to move) ───────
export const BULWARK = {
  WALK: 24, // the ponderous advance, u/s
  SHIELD_ARC: 1.22, // radians each side of heading that BLOCKS damage (~70 deg)
  MORTAR_MIN: 60, // the lob band: fires only with the player inside it
  MORTAR_MAX: 240,
  AIM: 0.3, // the root beat at ignition -- heading LOCKS, the flank window opens
  CHARGE: 1.1, // the mortar circle's fill
  RADIUS: 26, // the shell circle (bigger than the slam's 30? no -- 26, heavy but fair)
  DMG: 15,
  KNOCK: 150,
  RECOVER: 0.7, // rooted after the shell -- still shielded, still flankable
  COOLDOWN: 3.2, // between mortars
  HP: 5, // the wall -- but only the core counts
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
    hp:
      kind === 'husk'
        ? HUSK.HP
        : kind === 'ravager'
          ? RAVAGER.HP
          : kind === 'idol'
            ? IDOL.HP
            : kind === 'flicker'
              ? FLICKER.HP
              : kind === 'bulwark'
                ? BULWARK.HP
                : 1,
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
    atkT: kind === 'flicker' ? FLICKER.SOLID : 0, // flicker spawns SOLID, window running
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
    beam: null, // the idol's fired beam afterglow (render-only): { x, y, dx, dy, w, len, t }
    phased: false, // the flicker: out of the world -- untouchable, undrawn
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

  if (f.beam) {
    f.beam.t -= dt;
    if (f.beam.t <= 0) f.beam = null;
  }
  if (f.kind === 'husk') return updateHusk(f, ctx);
  if (f.kind === 'ravager') return updateRavager(f, ctx);
  if (f.kind === 'idol') return updateIdol(f, ctx);
  if (f.kind === 'flicker') return updateFlicker(f, ctx);
  if (f.kind === 'bulwark') return updateBulwark(f, ctx);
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
// PLANTED (Mac's rule: ranged units stand still). It never moves. With the player in
// reach and in sight, the charge stamps the lane; without sight it holds fire and faces
// the last known bearing. Every volley fires from the same ground it spawned on.
function updateRavager(f, ctx) {
  const dt = ctx.dt,
    P = ctx.player;
  if (f.atk === 'idle') {
    const d = Math.hypot(P.x - f.x, P.y - f.y);
    f.heading = Math.atan2(P.y - f.y, P.x - f.x); // tracks while idle; LOCKS at ignition
    if (f.cd > 0 || d > RAVAGER.RANGE) return;
    if (!losClear(ctx, f.x, f.y, P.x, P.y)) return; // holds fire: geometry is your cover
    const L = d || 1;
    const dx = (P.x - f.x) / L,
      dy = (P.y - f.y) / L;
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
      f.cd = 0; // RECOVER is the between-volley beat; reach + LOS regate the next charge
    }
  }
}

// ── the IDOL ──────────────────────────────────────────────────────────────────────────
// PLANTED. The long lane stamps at ignition (wall-to-wall), the fill runs the CHARGE,
// and the beam is HITSCAN at the instant the fill lands: in the strip = hit, once.
function updateIdol(f, ctx) {
  const dt = ctx.dt,
    P = ctx.player;
  if (f.atk === 'idle') {
    const d = Math.hypot(P.x - f.x, P.y - f.y);
    f.heading = Math.atan2(P.y - f.y, P.x - f.x);
    if (f.cd > 0 || d > IDOL.RANGE) return;
    if (!losClear(ctx, f.x, f.y, P.x, P.y)) return;
    const L = d || 1;
    const dx = (P.x - f.x) / L,
      dy = (P.y - f.y) / L;
    f.atk = 'root';
    f.atkT = IDOL.CHARGE;
    f.tele = {
      kind: 'lane',
      x: f.x,
      y: f.y,
      dx,
      dy,
      w: IDOL.LANE_W,
      len: laneEnd(ctx, f.x, f.y, dx, dy, IDOL.LANE_MAX),
      total: IDOL.CHARGE,
      t: IDOL.CHARGE,
    };
    return;
  }
  if (f.tele) f.tele.t = Math.max(0, f.tele.t - dt);
  if (f.atk === 'root') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      // THE BEAM: hitscan the locked strip at this instant. Point-in-strip: project the
      // player onto the lane axis; inside [0, len] along it and within W/2 across = hit.
      const T = f.tele;
      const rx = P.x - T.x,
        ry = P.y - T.y;
      const along = rx * T.dx + ry * T.dy;
      const across = Math.abs(rx * -T.dy + ry * T.dx);
      if (along >= 0 && along <= T.len && across <= T.w / 2)
        ctx.onPlayerHit?.(IDOL.DMG, IDOL.KNOCK, T.dx, T.dy);
      f.beam = { x: T.x, y: T.y, dx: T.dx, dy: T.dy, w: T.w, len: T.len, t: IDOL.BEAM_T };
      f.tele = null;
      f.atk = 'recover';
      f.atkT = IDOL.RECOVER;
    }
    return;
  }
  if (f.atk === 'recover') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'idle';
      f.cd = 0; // reach + LOS regate the next charge
    }
  }
}

// ── the FLICKER ───────────────────────────────────────────────────────────────────────
// atk states: 'idle' = SOLID (the vulnerability window; it just stands, blade out) ->
// 'phase' = gone (untouchable, undrawn) -> 'mat' = the circle telegraph fills at the
// LOCKED point -> materialize strike -> 'idle'. First spawn starts SOLID.
function updateFlicker(f, ctx) {
  const dt = ctx.dt,
    P = ctx.player;
  if (f.atk === 'idle') {
    // SOLID: the punish window. It faces the player and waits it out.
    f.heading = Math.atan2(P.y - f.y, P.x - f.x);
    f.atkT -= dt;
    if (f.atkT <= 0) {
      const d = Math.hypot(P.x - f.x, P.y - f.y);
      if (d > FLICKER.RANGE) {
        f.atkT = 0.2; // player far: stay solid, re-check on a short beat
        return;
      }
      f.phased = true; // OUT: untouchable, undrawn
      f.atk = 'phase';
      f.atkT = FLICKER.GAP;
    }
    return;
  }
  if (f.atk === 'phase') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      // the circle stamps ON the player, NOW -- aim locks at the stamp
      f.atk = 'mat';
      f.tele = {
        kind: 'circle',
        x: P.x,
        y: P.y,
        r: FLICKER.RADIUS,
        total: FLICKER.CHARGE,
        t: FLICKER.CHARGE,
      };
    }
    return;
  }
  if (f.atk === 'mat') {
    f.tele.t = Math.max(0, f.tele.t - dt);
    if (f.tele.t <= 0) {
      // MATERIALIZE: the blade strike at the locked centre. Inside = hit, outward knock
      // (a dead-centre hit knocks along the approach bearing, the husk's traced law).
      f.x = f.tele.x;
      f.y = f.tele.y;
      f.phased = false;
      const dx = P.x - f.tele.x,
        dy = P.y - f.tele.y;
      if (dx * dx + dy * dy <= FLICKER.RADIUS * FLICKER.RADIUS) {
        const L = Math.hypot(dx, dy);
        const nx = L > 1e-6 ? dx / L : Math.cos(f.heading),
          ny = L > 1e-6 ? dy / L : Math.sin(f.heading);
        ctx.onPlayerHit?.(FLICKER.DMG, FLICKER.KNOCK, nx, ny);
      }
      f.tele = null;
      f.atk = 'idle';
      f.atkT = FLICKER.SOLID; // the window opens
    }
  }
}

// ── the BULWARK ───────────────────────────────────────────────────────────────────────
// 'idle' = the pressure walk (mesh advance, heading tracks travel + the shield rides
// it) -> 'root' (heading LOCKS -- the flank window) -> the mortar circle fills ->
// shell -> 'recover' (rooted, still shielded on the locked heading) -> walk.
function updateBulwark(f, ctx) {
  const dt = ctx.dt,
    P = ctx.player;
  if (f.atk === 'idle') {
    const d = Math.hypot(P.x - f.x, P.y - f.y);
    if (f.cd <= 0 && d >= BULWARK.MORTAR_MIN && d <= BULWARK.MORTAR_MAX) {
      // IGNITION: the heading LOCKS (the flank window) and the circle stamps NOW on the
      // player -- the fill runs AIM + CHARGE (the husk's pattern: everything locks at
      // ignition; the aim beat is part of the read, never a re-track window).
      f.atk = 'root';
      f.atkT = BULWARK.AIM;
      f.heading = Math.atan2(P.y - f.y, P.x - f.x);
      const total = BULWARK.AIM + BULWARK.CHARGE;
      f.tele = { kind: 'circle', x: P.x, y: P.y, r: BULWARK.RADIUS, total, t: total };
      return;
    }
    chaseAlongMesh(f, ctx, BULWARK.WALK); // the wall walks; the shield rides the heading
    return;
  }
  if (f.tele) f.tele.t = Math.max(0, f.tele.t - dt);
  if (f.atk === 'root') {
    f.atkT -= dt;
    if (f.atkT <= 0) f.atk = 'mortar'; // the circle is already down + filling
    return;
  }
  if (f.atk === 'mortar') {
    if (f.tele.t <= 0) {
      // the shell lands: inside the locked circle = hit, outward knock (dead-centre
      // falls back to the locked heading, the husk's traced law)
      const dx = P.x - f.tele.x,
        dy = P.y - f.tele.y;
      if (dx * dx + dy * dy <= BULWARK.RADIUS * BULWARK.RADIUS) {
        const L = Math.hypot(dx, dy);
        const nx = L > 1e-6 ? dx / L : Math.cos(f.heading),
          ny = L > 1e-6 ? dy / L : Math.sin(f.heading);
        ctx.onPlayerHit?.(BULWARK.DMG, BULWARK.KNOCK, nx, ny);
      }
      f.tele = null;
      f.atk = 'recover';
      f.atkT = BULWARK.RECOVER;
    }
    return;
  }
  if (f.atk === 'recover') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'idle';
      f.cd = BULWARK.COOLDOWN;
      f.path = null;
      f.repath = 0;
    }
  }
}

// damage a foe (the harness contact-hit today; the player weapon later). Returns true
// on the killing blow. Flinch on every hit; the corpse starts its fade.
export function hitFoe(f, dmg = 1, fromX, fromY) {
  if (f.dead) return false;
  if (f.phased) return false; // out of the world: nothing to hit (the flicker law)
  // THE SHIELD LAW (bulwark): a hit whose origin sits inside the frontal arc is BLOCKED
  // -- no damage, no flinch. Damage lands only from the flank or back (the core). Hits
  // with no origin (fromX undefined) bypass the shield -- callers that know where they
  // hit from must say so.
  if (f.kind === 'bulwark' && fromX !== undefined) {
    const a = Math.atan2(fromY - f.y, fromX - f.x);
    let rel = a - f.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) <= BULWARK.SHIELD_ARC) return false;
  }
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
