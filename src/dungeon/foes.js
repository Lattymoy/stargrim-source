// Dungeon foes: one state object per enemy, with every attack expressed in Stargrim's
// locked grammar -- wind-up, fixed truthful telegraph, commit, resolve, rooted recovery.
// Rendering consumes the state produced here; this module owns no DOM or canvas work.

import { applyHit, MELEE_HIT_FLASH } from '../space/combatCore.js';
import { CAVERN_FOE_HP } from '../grade/ladder.js';

// Surface baseline translated directly into the dungeon's figure roster.
export const SLAMMER = {
  WALK: 36,
  TRIGGER: 16,
  CHARGE: 1.0,
  RADIUS: 30,
  DMG: 18,
  KNOCK: 175,
  RECOVER: 0.8,
  COOLDOWN: 1.7,
  HP: 3,
};

export const LANCER = {
  RANGE: 320,
  CHARGE: 1.0,
  LANE_W: 10,
  LANE_MAX: 360,
  VOLLEY: 3,
  VOLLEY_GAP: 0.16,
  SHOT_SPEED: 220,
  SHOT_R: 4,
  DMG: 9,
  KNOCK: 70,
  RECOVER: 2.0,
  HP: 2,
};

export const HUSK = {
  WALK: 42,
  POUNCE_MIN: 40,
  POUNCE_MAX: 96,
  ROOT: 0.25,
  FLIGHT: 0.6,
  RADIUS: 22,
  DMG: 14,
  KNOCK: 140,
  RECOVER: 0.9,
  COOLDOWN: 2.2,
  ARC: 26,
  HP: 3,
};

export const RAVAGER = {
  RANGE: 280,
  CHARGE: 1.0,
  LANE_W: 10,
  LANE_MAX: 320,
  VOLLEY: 3,
  VOLLEY_GAP: 0.16,
  SHOT_SPEED: 220,
  SHOT_R: 4,
  DMG: 9,
  KNOCK: 70,
  RECOVER: 0.6,
  HP: 2,
};

export const IDOL = {
  RANGE: 340,
  CHARGE: 1.4,
  LANE_W: 12,
  LANE_MAX: 600,
  DMG: 16,
  KNOCK: 120,
  BEAM_T: 0.12,
  RECOVER: 1.1,
  HP: 4,
};

export const FLICKER = {
  RANGE: 220,
  SOLID: 1.4,
  GAP: 0.5,
  CHARGE: 0.7,
  RADIUS: 18,
  DMG: 12,
  KNOCK: 120,
  HP: 2,
};

const CORPSE_DRAG = 6.5;
export const CORPSE_FADE_S = 0.4;
export const FLINCH_S = MELEE_HIT_FLASH;

// ── THE RESCALE (Grade Arc S4) ── foe pools come from the LADDER's cavern
// balance table, not the archetype specs: crew damage runs 1..21 per shot, so
// hit-count HP is finally real (an E rifle plinks, an S+ shreds). The specs'
// own .HP fields stay as the pre-rescale record; nothing reads them here.
const HP_FOR_KIND = {
  slammer: CAVERN_FOE_HP.slammer,
  lancer: CAVERN_FOE_HP.lancer,
  husk: CAVERN_FOE_HP.husk,
  ravager: CAVERN_FOE_HP.ravager,
  idol: CAVERN_FOE_HP.idol,
  flicker: CAVERN_FOE_HP.flicker,
};

export function makeFoe(x, y, kind, waveI) {
  return {
    x,
    y,
    kind,
    waveI,
    hp: HP_FOR_KIND[kind] || 1,
    hitT: 0,
    vx: 0,
    vy: 0,
    dead: false,
    fade: 1,
    path: null,
    seg: 0,
    repath: 0,
    heading: 0,
    atk: 'idle',
    atkT: kind === 'flicker' ? FLICKER.SOLID : 0,
    cd: 0,
    tele: null,
    fx0: 0,
    fy0: 0,
    z: 0,
    spot: null,
    lastFire: null,
    volleyN: 0,
    volleyT: 0,
    beam: null,
    phased: false,
  };
}

export function updateFoe(f, ctx) {
  const dt = ctx.dt;
  if (f.dead) {
    f.fade -= dt / CORPSE_FADE_S;
    if (f.vx || f.vy) {
      const nx = f.x + f.vx * dt,
        ny = f.y + f.vy * dt;
      if (!ctx.walkable || ctx.walkable(nx, f.y)) f.x = nx;
      if (!ctx.walkable || ctx.walkable(f.x, ny)) f.y = ny;
      const drag = Math.max(0, 1 - CORPSE_DRAG * dt);
      f.vx *= drag;
      f.vy *= drag;
      if (Math.abs(f.vx) + Math.abs(f.vy) < 0.5) f.vx = f.vy = 0;
    }
    return;
  }

  if (f.hitT > 0) f.hitT -= dt;
  if (f.cd > 0) f.cd -= dt;
  if (f.beam) {
    f.beam.t -= dt;
    if (f.beam.t <= 0) f.beam = null;
  }

  if (f.kind === 'slammer') return updateSlammer(f, ctx);
  if (f.kind === 'lancer') return updatePlantedVolley(f, ctx, LANCER);
  if (f.kind === 'husk') return updateHusk(f, ctx);
  if (f.kind === 'ravager') return updatePlantedVolley(f, ctx, RAVAGER);
  if (f.kind === 'idol') return updateIdol(f, ctx);
  if (f.kind === 'flicker') return updateFlicker(f, ctx);
}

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
    const len = Math.hypot(dx, dy) || 1e-6;
    if (step < len) {
      f.x += (dx / len) * step;
      f.y += (dy / len) * step;
      f.heading = Math.atan2(dy, dx);
      return;
    }
    f.x = b.x;
    f.y = b.y;
    f.seg++;
    step -= len;
  }
}

// The surface slammer: walk to commitment range, stamp the player's current position, then
// root through the entire charge and recovery. Damage resolves only inside the locked circle.
function updateSlammer(f, ctx) {
  const dt = ctx.dt,
    player = ctx.player;
  if (f.atk === 'idle') {
    const dx = player.x - f.x,
      dy = player.y - f.y,
      dist = Math.hypot(dx, dy);
    if (f.cd > 0 || dist >= SLAMMER.TRIGGER) {
      chaseAlongMesh(f, ctx, SLAMMER.WALK);
      return;
    }
    f.heading = Math.atan2(dy, dx);
    f.atk = 'root';
    f.atkT = SLAMMER.CHARGE;
    f.tele = {
      kind: 'circle',
      x: player.x,
      y: player.y,
      r: SLAMMER.RADIUS,
      total: SLAMMER.CHARGE,
      t: SLAMMER.CHARGE,
    };
    return;
  }

  if (f.tele) f.tele.t = Math.max(0, f.tele.t - dt);
  if (f.atk === 'root') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      const tele = f.tele;
      const dx = player.x - tele.x,
        dy = player.y - tele.y;
      if (dx * dx + dy * dy <= SLAMMER.RADIUS * SLAMMER.RADIUS) {
        const len = Math.hypot(dx, dy);
        const nx = len > 1e-6 ? dx / len : Math.cos(f.heading),
          ny = len > 1e-6 ? dy / len : Math.sin(f.heading);
        ctx.onPlayerHit?.(SLAMMER.DMG, SLAMMER.KNOCK, nx, ny);
      }
      f.tele = null;
      f.atk = 'recover';
      f.atkT = SLAMMER.RECOVER;
    }
    return;
  }

  if (f.atk === 'recover') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'idle';
      f.cd = SLAMMER.COOLDOWN;
      f.path = null;
      f.repath = 0;
    }
  }
}

function updateHusk(f, ctx) {
  const dt = ctx.dt,
    player = ctx.player;
  if (f.atk === 'idle') {
    const dist = Math.hypot(player.x - f.x, player.y - f.y);
    if (dist < HUSK.POUNCE_MIN) {
      const len = dist || 1;
      const bx = f.x - ((player.x - f.x) / len) * HUSK.WALK * dt,
        by = f.y - ((player.y - f.y) / len) * HUSK.WALK * dt;
      if (!ctx.walkable || ctx.walkable(bx, by)) {
        f.x = bx;
        f.y = by;
        f.heading = Math.atan2(player.y - f.y, player.x - f.x);
        return;
      }
      if (f.cd > 0) return;
    } else if (f.cd > 0 || dist > HUSK.POUNCE_MAX) {
      chaseAlongMesh(f, ctx, HUSK.WALK);
      return;
    }
    if (f.cd <= 0) {
      f.atk = 'root';
      f.atkT = HUSK.ROOT;
      const total = HUSK.ROOT + HUSK.FLIGHT;
      f.tele = { kind: 'circle', x: player.x, y: player.y, r: HUSK.RADIUS, total, t: total };
      f.fx0 = f.x;
      f.fy0 = f.y;
      f.heading = Math.atan2(player.y - f.y, player.x - f.x);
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
    f.z = Math.sin(u * Math.PI) * HUSK.ARC;
    if (f.atkT <= 0) {
      f.x = f.tele.x;
      f.y = f.tele.y;
      f.z = 0;
      const dx = player.x - f.tele.x,
        dy = player.y - f.tele.y;
      if (dx * dx + dy * dy <= HUSK.RADIUS * HUSK.RADIUS) {
        const len = Math.hypot(dx, dy);
        const nx = len > 1e-6 ? dx / len : Math.cos(f.heading),
          ny = len > 1e-6 ? dy / len : Math.sin(f.heading);
        ctx.onPlayerHit?.(HUSK.DMG, HUSK.KNOCK, nx, ny);
      }
      f.tele = null;
      f.atk = 'recover';
      f.atkT = HUSK.RECOVER;
    }
    return;
  }
  if (f.atk === 'recover') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'idle';
      f.cd = HUSK.COOLDOWN;
      f.path = null;
      f.repath = 0;
    }
  }
}

// ctx.shotBlocked is the heightfield wall truth. Telegraphs and rounds use the same query.
export function losClear(ctx, ax, ay, bx, by) {
  const len = Math.hypot(bx - ax, by - ay);
  const n = Math.max(2, Math.ceil(len / 3));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (ctx.shotBlocked(ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
  }
  return true;
}

export function laneEnd(ctx, x, y, dx, dy, max) {
  const step = 3;
  for (let d = step; d <= max; d += step)
    if (ctx.shotBlocked(x + dx * d, y + dy * d)) return d - step;
  return max;
}

export function makeShot(x, y, dx, dy, spec) {
  return { x, y, dx, dy, speed: spec.speed, r: spec.r, dmg: spec.dmg, knock: spec.knock };
}

export function updateShot(shot, ctx) {
  const step = shot.speed * ctx.dt;
  const n = Math.max(1, Math.ceil(step / 3));
  for (let i = 0; i < n; i++) {
    shot.x += (shot.dx * step) / n;
    shot.y += (shot.dy * step) / n;
    if (ctx.shotBlocked(shot.x, shot.y)) return false;
    const px = ctx.player.x - shot.x,
      py = ctx.player.y - shot.y;
    if (px * px + py * py <= shot.r * shot.r) {
      ctx.onPlayerHit?.(shot.dmg, shot.knock, shot.dx, shot.dy);
      return false;
    }
  }
  return true;
}

// One implementation for every planted projectile unit. The Lancer and Ravager differ only
// by tuning; aim locking, line-of-sight gating, volley timing and recovery cannot drift.
function updatePlantedVolley(f, ctx, spec) {
  const dt = ctx.dt,
    player = ctx.player;
  if (f.atk === 'idle') {
    const dist = Math.hypot(player.x - f.x, player.y - f.y);
    f.heading = Math.atan2(player.y - f.y, player.x - f.x);
    if (f.cd > 0 || dist > spec.RANGE) return;
    if (!losClear(ctx, f.x, f.y, player.x, player.y)) return;
    const len = dist || 1;
    const dx = (player.x - f.x) / len,
      dy = (player.y - f.y) / len;
    f.atk = 'root';
    f.atkT = spec.CHARGE;
    f.tele = {
      kind: 'lane',
      x: f.x,
      y: f.y,
      dx,
      dy,
      w: spec.LANE_W,
      len: laneEnd(ctx, f.x, f.y, dx, dy, spec.LANE_MAX),
      total: spec.CHARGE,
      t: spec.CHARGE,
    };
    return;
  }

  if (f.tele) f.tele.t = Math.max(0, f.tele.t - dt);
  if (f.atk === 'root') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'volley';
      f.volleyN = spec.VOLLEY;
      f.volleyT = 0;
    }
    return;
  }
  if (f.atk === 'volley') {
    f.volleyT -= dt;
    if (f.volleyT <= 0 && f.volleyN > 0) {
      f.volleyN--;
      f.volleyT = spec.VOLLEY_GAP;
      ctx.spawnShot?.(
        makeShot(f.tele.x, f.tele.y, f.tele.dx, f.tele.dy, {
          speed: spec.SHOT_SPEED,
          r: spec.SHOT_R,
          dmg: spec.DMG,
          knock: spec.KNOCK,
        }),
      );
    }
    if (f.volleyN <= 0 && f.volleyT <= 0) {
      f.tele = null;
      f.atk = 'recover';
      f.atkT = spec.RECOVER;
    }
    return;
  }
  if (f.atk === 'recover') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'idle';
      f.cd = 0;
    }
  }
}

function updateIdol(f, ctx) {
  const dt = ctx.dt,
    player = ctx.player;
  if (f.atk === 'idle') {
    const dist = Math.hypot(player.x - f.x, player.y - f.y);
    f.heading = Math.atan2(player.y - f.y, player.x - f.x);
    if (f.cd > 0 || dist > IDOL.RANGE) return;
    if (!losClear(ctx, f.x, f.y, player.x, player.y)) return;
    const len = dist || 1;
    const dx = (player.x - f.x) / len,
      dy = (player.y - f.y) / len;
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
      const tele = f.tele;
      const rx = player.x - tele.x,
        ry = player.y - tele.y;
      const along = rx * tele.dx + ry * tele.dy;
      const across = Math.abs(rx * -tele.dy + ry * tele.dx);
      if (along >= 0 && along <= tele.len && across <= tele.w / 2)
        ctx.onPlayerHit?.(IDOL.DMG, IDOL.KNOCK, tele.dx, tele.dy);
      f.beam = {
        x: tele.x,
        y: tele.y,
        dx: tele.dx,
        dy: tele.dy,
        w: tele.w,
        len: tele.len,
        t: IDOL.BEAM_T,
      };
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
      f.cd = 0;
    }
  }
}

function updateFlicker(f, ctx) {
  const dt = ctx.dt,
    player = ctx.player;
  if (f.atk === 'idle') {
    f.heading = Math.atan2(player.y - f.y, player.x - f.x);
    f.atkT -= dt;
    if (f.atkT <= 0) {
      const dist = Math.hypot(player.x - f.x, player.y - f.y);
      if (dist > FLICKER.RANGE) {
        f.atkT = 0.2;
        return;
      }
      f.phased = true;
      f.atk = 'phase';
      f.atkT = FLICKER.GAP;
    }
    return;
  }
  if (f.atk === 'phase') {
    f.atkT -= dt;
    if (f.atkT <= 0) {
      f.atk = 'mat';
      f.tele = {
        kind: 'circle',
        x: player.x,
        y: player.y,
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
      f.x = f.tele.x;
      f.y = f.tele.y;
      f.phased = false;
      const dx = player.x - f.tele.x,
        dy = player.y - f.tele.y;
      if (dx * dx + dy * dy <= FLICKER.RADIUS * FLICKER.RADIUS) {
        const len = Math.hypot(dx, dy);
        const nx = len > 1e-6 ? dx / len : Math.cos(f.heading),
          ny = len > 1e-6 ? dy / len : Math.sin(f.heading);
        ctx.onPlayerHit?.(FLICKER.DMG, FLICKER.KNOCK, nx, ny);
      }
      f.tele = null;
      f.atk = 'idle';
      f.atkT = FLICKER.SOLID;
    }
  }
}

export function hitFoe(f, dmg = 1, nx = 0, ny = 0, knock = 0) {
  if (f.dead || f.phased) return false;
  applyHit(f, { dmg, knock }, nx, ny, FLINCH_S, true);
  return killFoe(f);
}

export function killFoe(f) {
  if (f.dead || f.hp > 0) return false;
  f.dead = true;
  f.tele = null;
  f.atk = 'idle';
  f.z = 0;
  return true;
}
