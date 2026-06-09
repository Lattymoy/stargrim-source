// Bullet-hell core for the Crashdown dungeon slice.
//
// A room becomes a "nest" when the player crosses its threshold: its emitters
// switch on and lay down danmaku patterns scaled by the room's danger rating.
// Projectiles are world-space {x,y} with velocity; the scene draws + collides
// them. Clearing the room's enemies switches the nest dormant.
//
// This module is pure logic + a draw helper. It holds no canvas state; the
// scene passes ctx + a world->screen projector each frame. Tuning lives in
// BH_TUNING so balance is a pure dial-turn (pattern, rate, speed, count).

export const BH_TUNING = {
  // projectile motion
  BULLET_R: 3.2, // collision radius (world px) of an enemy bullet
  BULLET_SPEED_MIN: 70, // px/s at danger 0
  BULLET_SPEED_MAX: 130, // px/s at danger 1
  BULLET_LIFE: 6.0, // sec before a bullet self-culls
  MAX_BULLETS: 900, // hard cap (perf safety)
  // emitter cadence (seconds between volleys), eased by danger
  FIRE_INTERVAL_MIN: 2.6, // danger 0 (slow)
  FIRE_INTERVAL_MAX: 1.1, // danger 1 (frantic)
  // pattern shape
  SPREAD_COUNT_MIN: 3, // aimed-spread bullets at danger 0
  SPREAD_COUNT_MAX: 5,
  SPREAD_ARC: 36, // total degrees of an aimed spread
  RING_COUNT_MIN: 8, // ring-burst bullets at danger 0
  RING_COUNT_MAX: 13,
  SPIRAL_COUNT: 3, // arms fired per spiral tick
  SPIRAL_SPIN: 130, // deg/s the spiral emitter rotates
  // player hit
  PLAYER_HIT_R: 3.2, // player hurt-circle radius (world px), sized to the ZOOM 1.6 sprite
  CONTACT_DMG: 8, // damage per bullet that connects
};

const DEG = Math.PI / 180;

export function createBulletHell() {
  return {
    bullets: [], // {x,y,vx,vy,t,r,hue}
    rooms: [], // per-room runtime: {ref, active, cleared, emitters[], spin}
    started: false,
  };
}

/**
 * Bind the generated rooms to runtime nest state. Each room gets emitters whose
 * pattern is chosen by danger band. rooms[0] (spawn) is never a nest.
 */
export function initRooms(bh, rooms) {
  bh.rooms = rooms.map((r, i) => {
    const danger = r.danger || 0;
    let pattern;
    if (i === 0) pattern = 'none';
    else if (danger < 0.4) pattern = 'spread';
    else if (danger < 0.75) pattern = 'ring';
    else pattern = 'spiral';
    return {
      ref: r,
      danger,
      pattern,
      active: false,
      cleared: i === 0, // spawn room starts clear
      woke: false, // the scene wakes the pack (alert flash) on the activation edge
      fireT: 0,
      spin: Math.random() * 360,
    };
  });
}

const lerp = (a, b, t) => a + (b - a) * t;

/** Player entered tile (px,py world). Activate the room that contains it. */
export function updateRoomActivation(bh, tileX, tileY) {
  for (const rt of bh.rooms) {
    const r = rt.ref;
    const inside = tileX >= r.x0 && tileX <= r.x1 && tileY >= r.y0 && tileY <= r.y1;
    if (inside && !rt.active && !rt.cleared) {
      rt.active = true;
      rt.fireT = 0.4; // brief grace before the first volley
    }
  }
}

/** Mark a room cleared (caller decides when, e.g. all its enemies dead). */
export function clearRoom(rt) {
  rt.active = false;
  rt.cleared = true;
}

function spawnBullet(bh, x, y, ang, speed, hue) {
  if (bh.bullets.length >= BH_TUNING.MAX_BULLETS) return;
  bh.bullets.push({
    x,
    y,
    vx: Math.cos(ang) * speed,
    vy: Math.sin(ang) * speed,
    t: 0,
    r: BH_TUNING.BULLET_R,
    hue,
  });
}

/**
 * Advance all bullets + run active emitters.
 * @param {object} bh
 * @param {number} dt
 * @param {object} player  - {x, y, invuln}
 * @param {(x,y)=>number} tileSolid - returns 1 if the world point is a wall
 * @param {(dmg)=>void} onPlayerHit
 * @param {Array} emitterPoints - [{x,y,rt,pattern?,danger?,timer?}] world
 *   emitter origins for active rooms. pattern/danger override the room's; a
 *   timer object ({fireT,spin}) gives the emitter its own cadence (bosses).
 */
export function updateBulletHell(bh, dt, player, tileSolid, onPlayerHit, emitterPoints) {
  // 1) emitters fire
  for (const ep of emitterPoints) {
    const rt = ep.rt;
    const tm = ep.timer || rt; // per-emitter cadence if provided, else the room's
    tm.fireT -= dt;
    tm.spin += BH_TUNING.SPIRAL_SPIN * dt;
    const d = ep.danger ?? rt.danger;
    const pattern = ep.pattern || rt.pattern;
    const speed = lerp(BH_TUNING.BULLET_SPEED_MIN, BH_TUNING.BULLET_SPEED_MAX, d);
    const interval = lerp(BH_TUNING.FIRE_INTERVAL_MIN, BH_TUNING.FIRE_INTERVAL_MAX, d);
    if (tm.fireT > 0) continue;
    tm.fireT = interval;
    const toPlayer = Math.atan2(player.y - ep.y, player.x - ep.x);
    const hue = ep.hue ?? (d < 0.4 ? 28 : d < 0.75 ? 320 : 190); // amber / magenta / cyan
    if (pattern === 'spread') {
      const n = Math.round(lerp(BH_TUNING.SPREAD_COUNT_MIN, BH_TUNING.SPREAD_COUNT_MAX, d));
      const arc = BH_TUNING.SPREAD_ARC * DEG;
      for (let i = 0; i < n; i++) {
        const a = toPlayer + (n > 1 ? (i / (n - 1) - 0.5) * arc : 0);
        spawnBullet(bh, ep.x, ep.y, a, speed, hue);
      }
    } else if (pattern === 'ring') {
      const n = Math.round(lerp(BH_TUNING.RING_COUNT_MIN, BH_TUNING.RING_COUNT_MAX, d));
      const off = tm.spin * DEG;
      for (let i = 0; i < n; i++)
        spawnBullet(bh, ep.x, ep.y, off + (i / n) * Math.PI * 2, speed, hue);
    } else if (pattern === 'spiral') {
      const arms = BH_TUNING.SPIRAL_COUNT;
      const off = tm.spin * DEG;
      for (let i = 0; i < arms; i++)
        spawnBullet(bh, ep.x, ep.y, off + (i / arms) * Math.PI * 2, speed, hue);
      tm.fireT = interval * 0.55; // spirals tick faster for the stream look
    }
  }

  // 2) advance bullets, cull on wall / lifetime / player hit
  const hitR2 = BH_TUNING.PLAYER_HIT_R * BH_TUNING.PLAYER_HIT_R;
  for (let i = bh.bullets.length - 1; i >= 0; i--) {
    const b = bh.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.t += dt;
    if (b.t > BH_TUNING.BULLET_LIFE || tileSolid(b.x, b.y)) {
      bh.bullets.splice(i, 1);
      continue;
    }
    const dx = b.x - player.x,
      dy = b.y - player.y;
    if (dx * dx + dy * dy <= hitR2 + b.r * b.r) {
      bh.bullets.splice(i, 1);
      if (!player.invuln) onPlayerHit(BH_TUNING.CONTACT_DMG);
    }
  }
}

/** Draw all bullets. project(x,y)->{sx,sy} maps world to screen. */
// Pre-baked bullet sprites, one per (hue, radius-bucket). Three arc fills per
// bullet per frame is the wrong cost on mobile at 100+ bullets; baking the
// glow/body/core once and blitting collapses each bullet to one drawImage.
const bulletSprites = new Map();
function bulletSprite(hue, r) {
  const key = hue + ':' + r;
  let spr = bulletSprites.get(key);
  if (spr) return spr;
  const pad = Math.ceil(r * 2.2) + 1;
  const size = pad * 2;
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!c) return null; // headless callers draw nothing rather than crash
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  // outer glow
  g.fillStyle = `hsla(${hue},90%,60%,0.45)`;
  g.beginPath();
  g.arc(pad, pad, r * 2.2, 0, Math.PI * 2);
  g.fill();
  // mid body
  g.fillStyle = `hsl(${hue},95%,68%)`;
  g.beginPath();
  g.arc(pad, pad, r, 0, Math.PI * 2);
  g.fill();
  // hot core
  g.fillStyle = `hsl(${hue},100%,93%)`;
  g.beginPath();
  g.arc(pad, pad, r * 0.5, 0, Math.PI * 2);
  g.fill();
  spr = { canvas: c, pad };
  bulletSprites.set(key, spr);
  return spr;
}

export function drawBullets(bh, ctx, project) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter'; // bullets glow against the dark floor
  for (const b of bh.bullets) {
    const p = project(b.x, b.y);
    const spr = bulletSprite(b.hue, Math.round(b.r * 2) / 2); // half-px radius buckets
    if (spr) ctx.drawImage(spr.canvas, Math.round(p.sx - spr.pad), Math.round(p.sy - spr.pad));
  }
  ctx.restore();
}
