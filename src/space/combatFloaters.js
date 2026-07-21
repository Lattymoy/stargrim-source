// ── FLOATERS ─────────────────────────────────────────────────────────────────────────────
// The numbers and words that rise off a struck body and fade. Extracted from surfaceWorld so
// the cavern shows the same feedback (Mac 2026-07-21: "1 TO 1").
//
// They are not decoration. A hit that produces a number is a hit you can read: how much, on
// whom, and whether it landed at all. Underground there was nothing -- the prototype walk view
// never had them, and Phase 0's job was to change nothing, so the silence came across with
// everything else.
//
// The model owns the motion and the fade; the DRAWING stays with each scene, because the two
// project differently (the surface has its own camera and the cavern has the march's). What
// is shared is the part that must not drift: how long one lives, how fast it rises, and how
// it fades out.

const FLOAT_LIFE = 0.7; // seconds a damage number lives
const FLOAT_RISE = 34; // world-u/s it climbs
const FLOAT_FADE = 1.6; // >1 holds full opacity, then drops away late

const DMG_COLOUR = '255,236,196'; // a hit you landed -- the default, internal to makeFloater
export const HURT_COLOUR = '255,120,90'; // a hit you took
export const CRIT_COLOUR = '247,179,77'; // the coup, and anything worth a bigger number

/**
 * A number off a body.
 * @param {number} x @param {number} y @param {number} z world position, z above the ground
 * @param {string|number} text what it says -- a number, usually
 * @param {string} [c] 'r,g,b'
 * @param {boolean} [big] the coup's own size
 */
export function makeFloater(x, y, z, text, c = DMG_COLOUR, big = false) {
  return { x, y, z, vy: FLOAT_RISE, age: 0, life: FLOAT_LIFE, text: String(text), c, big };
}

/** Step them; expired ones are removed. Returns the array, for chaining. */
export function updateFloaters(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i];
    f.age += dt;
    if (f.age >= f.life) {
      list.splice(i, 1);
      continue;
    }
    f.z += f.vy * dt; // rise
  }
  return list;
}

/** how opaque one is now: full for most of its life, then away quickly */
export function floaterAlpha(f) {
  return Math.min(1, (1 - f.age / f.life) * FLOAT_FADE);
}

/**
 * Draw one at a screen position the caller worked out. The style is the surface's: a heavy
 * dark stroke under the fill, so a number stays legible over any ground beneath it.
 */
export function drawFloater(ctx, f, sx, sy) {
  ctx.save();
  ctx.globalAlpha = floaterAlpha(f);
  ctx.font = (f.big ? 'bold 20px' : 'bold 14px') + ' monospace';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(6,10,16,0.9)';
  ctx.strokeText(f.text, sx, sy);
  ctx.fillStyle = 'rgb(' + f.c + ')';
  ctx.fillText(f.text, sx, sy);
  ctx.restore();
}
