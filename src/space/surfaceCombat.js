// ── SURFACE COMBAT DRAW: the wave's bodies and the world's event rings ───────
// Extraction arc, slice 4a (2026-07-22): the CLEAN half of the combat render,
// lifted byte-identical -- drawEventRing (the flag consult moving with it),
// drawEnemyActor, drawCombatEnemies. The combat SIM stays whole in
// surfaceWorld: the wave state machine, slam timings, projectiles, damage --
// the 1:1 law with the dungeon is untouched. The projectile/FX draw braid
// (bolts, shells, sparks, floaters -- interleaved with the player morph
// render) is slice 4b, cut only after this seam proves itself.
//
// THE SEAM (doctrine as of slice 2):
//   - direct imports below
//   - initSurfaceCombat(deps): bind-once -- projection, the buggy and the
//     ENEMIES array itself (a const ref), the slam/charge constants the sim
//     also reads (bound, not forked)
//   - the ONE head push: arena, heading, ROVER_ANCHOR join the view
import {
  buildWalker,
  renderRoverSprite,
  renderRoverShadow,
  roverRotate,
  walkerPose,
} from '../morph/rover.js';
import { SUN, elevAt } from './terrainKernel.js';
import { RENDER_FEATURES } from './renderFeatures.js';

// bind-once seam (set by surfaceWorld at boot)
let w2sG,
  projX,
  projY,
  buggy,
  enemies,
  ROVER_SCALE,
  SLAM_ROCKET,
  SLAM_STRIKE,
  SLAM_REC,
  LANCER_CHARGE,
  ENEMY_HP;
// live-sync seam (the head push, once per frame)
let gctx,
  ZV = 1.25,
  T_CT = 1,
  BW = 0,
  nowT = 0,
  arena = null,
  ROVER_ANCHOR = 0,
  T_HS = 0,
  BH = 0,
  enemyBuf = null,
  enemyShadowBuf = null,
  enShCtx = null,
  ENEMY_PAL = null;

export function initSurfaceCombat(deps) {
  ({
    w2sG,
    projX,
    projY,
    buggy,
    enemies,
    ROVER_SCALE,
    SLAM_ROCKET,
    SLAM_STRIKE,
    SLAM_REC,
    LANCER_CHARGE,
    ENEMY_HP,
  } = deps);
}
export function syncCombatView(v) {
  if ('gctx' in v) gctx = v.gctx;
  if ('ZV' in v) ZV = v.ZV;
  if ('T_CT' in v) T_CT = v.T_CT;
  if ('BW' in v) BW = v.BW;
  if ('nowT' in v) nowT = v.nowT;
  if ('arena' in v) arena = v.arena;
  if ('ROVER_ANCHOR' in v) ROVER_ANCHOR = v.ROVER_ANCHOR;
  if ('T_HS' in v) T_HS = v.T_HS;
  if ('BH' in v) BH = v.BH;
  if ('enemyBuf' in v) enemyBuf = v.enemyBuf;
  if ('enemyShadowBuf' in v) enemyShadowBuf = v.enemyShadowBuf;
  if ('enShCtx' in v) enShCtx = v.enShCtx;
  if ('ENEMY_PAL' in v) ENEMY_PAL = v.ENEMY_PAL;
}

/**
 * Draw a world event's ring. See the EVENT RING note in the render pass.
 * @param {CanvasRenderingContext2D} g
 * @param {number} wx world x  @param {number} wy world y
 * @param {number} radius world units
 * @param {{ rgb: string, state?: 'idle'|'sealed', pulse?: number, dash?: number[],
 *           dashOffset?: number, seal?: number, strikeAng?: number, strike?: number }} o
 */
export function drawEventRing(g, wx, wy, radius, o) {
  if (!RENDER_FEATURES.eventRings) return;
  const cx = projX(wx);
  const cy = projY(wy, elevAt(wx, wy));
  const rx = radius * ZV;
  const ry = rx * T_CT;
  const pulse = o.pulse != null ? o.pulse : 1;
  const rgb = o.rgb;

  if (o.state === 'sealed') {
    // a WALL: three layers, additive, exactly as the encounter wall is built --
    // outer stroke, an inner at 0.97, and a faint containment fill
    const k = o.seal != null ? o.seal : 1;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = `rgba(${rgb},${(0.5 * pulse * k).toFixed(3)})`;
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(cx, cy, rx * k, ry * k, 0, 0, 6.283);
    g.stroke();
    g.strokeStyle = `rgba(255,255,255,${(0.22 * pulse * k).toFixed(3)})`;
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(cx, cy, rx * 0.97 * k, ry * 0.97 * k, 0, 0, 6.283);
    g.stroke();
    g.globalAlpha = 0.06 * pulse * k;
    g.fillStyle = `rgb(${rgb})`;
    g.beginPath();
    g.ellipse(cx, cy, rx * k, ry * k, 0, 0, 6.283);
    g.fill();
    g.globalAlpha = 1;
    // the strike flash: what makes a wall feel like a surface rather than a drawing
    if (o.strike > 0) {
      g.globalAlpha = o.strike * 0.9;
      g.strokeStyle = `rgba(${rgb},1)`;
      g.lineWidth = 7;
      g.beginPath();
      g.ellipse(cx, cy, rx, ry, 0, o.strikeAng - 0.35, o.strikeAng + 0.35);
      g.stroke();
      g.globalAlpha = 1;
    }
    g.restore();
    return { cx, cy, rx, ry };
  }

  // a BOUNDARY: one quiet stroke. Dashed reads permeable; solid reads watched.
  g.strokeStyle = `rgba(${rgb},${(0.3 + 0.18 * pulse).toFixed(3)})`;
  g.lineWidth = 1.5;
  if (o.dash) {
    g.setLineDash(o.dash);
    g.lineDashOffset = o.dashOffset || 0;
  }
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, 6.283);
  g.stroke();
  g.setLineDash([]);
  return { cx, cy, rx, ry };
}

// ── COMBAT ENEMIES: the wave is rendered as rover-class crimson walker bodies (the shared
//    buildWalker sprite + ENEMY_PAL), each with a depth-aware shadow, a hit/winding glow, a threat
//    chevron, and a draining HP bar. drawCombatEnemies painter-sorts by world-y and splits the wave
//    front/back of the player so the depth reads. Movement + the telegraph ground-ring land with the
//    enemy-AI slice; here the wave spawns and renders in place. (proto 4197-4295) ──
function drawEnemyActor(e) {
  const eh = elevAt(e.x, e.y);
  const esx = projX(e.x);
  const esy = projY(e.y, eh); // the GROUND point under the enemy
  const liftZ = e.z * T_HS * ZV; // hop / launch height -> screen px
  if (esx < -60 || esx > BW + 60 || esy < -60 || esy > BH + 60) return;
  const espd = Math.hypot(e.vx, e.vy);
  // the slam plays the greatsword booster-slam (seq 2) at NATURAL speed (1-to-1 with the
  // player): a slow LEAD (rooted, the circle grows) telegraphs, then the rocket-up (t 0..strike),
  // the crash, and the settle (t strike..1). (proto 4368)
  const leading = e.kind === 'melee' && e.slamT > SLAM_ROCKET; // the telegraph lead
  let slamAtk = null;
  if (e.kind === 'melee' && e.slamT > 0 && e.slamT <= SLAM_ROCKET) {
    slamAtk = { seq: 2, t: SLAM_STRIKE * (1 - e.slamT / SLAM_ROCKET) }; // rocket up, natural speed
  } else if (e.kind === 'melee' && e.slamRec > 0) {
    slamAtk = { seq: 2, t: SLAM_STRIKE + (1 - SLAM_STRIKE) * (1 - e.slamRec / SLAM_REC) }; // crash + settle
  }
  const winding = leading; // the red glow + rear-back tell during the lead
  const eFaces = buildWalker(ENEMY_PAL, {
    phase: e.walkPh,
    mov: Math.min(1, espd / 26),
    m: 1,
    t: nowT / 1000,
    air: e.z > 1 ? Math.min(1, e.z / 14) : 0, // airborne pose while hopping/launched
    fall: 0,
    run: 0,
    weapon: e.kind === 'ranged' ? 'heavybolt' : 'greatsword', // Lancer = gun, melee = blade
    ...(slamAtk ? { atk: slamAtk } : {}),
  });
  // the seq-2 booster-slam rockets the body up (atkLift), exactly like the player's slam
  const eLift = slamAtk ? (walkerPose.atkLift || 0) * T_HS * ZV : 0;
  // snapshot the morph's live muzzle joint NOW -- walkerPose is shared and the body render
  // (and the next enemy) will clobber it before the Lancer bore FX draws below
  const eMuzzle = walkerPose.muzzle
    ? [walkerPose.muzzle[0], walkerPose.muzzle[1], walkerPose.muzzle[2]]
    : null; // the bore joint (Lancer only) for the charge orb + muzzle flash
  // shadow stays on the GROUND; it shrinks + fades as the body rises
  const hk = Math.max(0, 1 - e.z / 30);
  const esbw = enemyShadowBuf.width,
    esbh = enemyShadowBuf.height;
  enShCtx.clearRect(0, 0, esbw, esbh);
  renderRoverShadow(enShCtx, eFaces, {
    heading: e.heading,
    pitch: 0,
    roll: 0,
    susp: null,
    scale: ROVER_SCALE * ZV * (0.6 + 0.4 * hk),
    ox: esbw * 0.5,
    oy: esbh * 0.62,
    sunDir: SUN.dir,
    color: '#04060c',
  });
  gctx.globalAlpha = (e.dead ? Math.max(0, 1 - (e.fadeT || 0) / 0.4) : 1) * 0.4 * hk;
  gctx.drawImage(enemyShadowBuf, Math.round(esx - esbw * 0.5), Math.round(esy - esbh * 0.62));
  gctx.globalAlpha = 1;
  // body (lifted by height; tele attacker rears back while winding, recoils on a hit)
  renderRoverSprite(enemyBuf, eFaces, ENEMY_PAL, {
    heading: e.heading,
    pitch: e.dead ? 0.5 : (winding ? -0.22 : 0) - (e.hitT > 0 ? 0.5 * (e.hitT / 0.18) : 0),
    roll: 0,
    susp: null,
    scale: ROVER_SCALE,
    sun: (SUN.az * 180) / Math.PI,
    bands: 4,
    anchorY: ROVER_ANCHOR,
  });
  const ew = enemyBuf.width * ZV,
    ehh = enemyBuf.height * ZV;
  const bodyY = Math.round(esy - ROVER_ANCHOR * ZV - liftZ - eLift);
  gctx.globalAlpha = e.dead ? Math.max(0, 1 - (e.fadeT || 0) / 0.4) : 1;
  gctx.drawImage(enemyBuf, Math.round(esx - ew / 2), bodyY, ew, ehh);
  // ── EMITTER FX (the Lancer's bore), pose-projected onto the live joints so
  //    they sit on the rig exactly like the player's. (proto 4439) ──
  if (!e.dead) {
    const eSC = ROVER_SCALE * ZV,
      eSTl = Math.sin(0.92);
    const ePose = {
      heading: e.heading,
      pitch: (winding ? -0.22 : 0) - (e.hitT > 0 ? 0.5 * (e.hitT / 0.18) : 0),
      roll: 0,
    };
    const eLampPos = (m) => {
      const r = roverRotate(ePose, m[0], m[1], m[2]);
      return [esx + r[0] * eSC, esy - liftZ - eLift + (r[1] * T_CT - r[2] * eSTl) * eSC];
    };
    const eGlow = (x, y, rad, rgb, a) => {
      if (a <= 0.012) return;
      const g = gctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      gctx.fillStyle = g;
      gctx.beginPath();
      gctx.arc(x, y, rad, 0, 6.283);
      gctx.fill();
    };
    // LANCER BORE: a swelling charge orb + the growing aim-lane while the bore winds up, then a
    // hard muzzle flash on each round -- the player's heavy-bolt flash, in hostile red. All ride
    // the projected bore, so they sit on the gun.
    if (e.kind === 'ranged' && eMuzzle) {
      const [mx, my] = eLampPos(eMuzzle);
      gctx.save();
      gctx.globalCompositeOperation = 'lighter';
      if (e.chargeT > 0) {
        const ck = Math.max(0, Math.min(1, 1 - e.chargeT / LANCER_CHARGE));
        // LONG AIM-LANE telegraph: a fixed faint beam marks the full LOCKED firing line (bore ->
        // wall), and a bright charge FILL grows along it from the bore to the far end as the
        // wind-up completes -- the SAME charge-up as the slam circle (a fixed boundary that a
        // growing fill races to meet), but a line. It fires the instant the fill lands.
        const rmx = e.x + e.aimX * 8 - arena.x, // ray from the bore along the locked aim
          rmy = e.y + e.aimY * 8 - arena.y;
        const rb = rmx * e.aimX + rmy * e.aimY;
        const rc = rmx * rmx + rmy * rmy - arena.radius * arena.radius;
        const rt = -rb + Math.sqrt(Math.max(0, rb * rb - rc)); // forward wall hit
        const boreZ = 9 * T_HS * ZV;
        const [lsx, lsy0] = w2sG(e.x + e.aimX * 8, e.y + e.aimY * 8); // bore
        const [lex, ley0] = w2sG(e.x + e.aimX * (8 + rt), e.y + e.aimY * (8 + rt)); // wall
        const lsy = lsy0 - boreZ,
          ley = ley0 - boreZ;
        const fex = lsx + (lex - lsx) * ck, // the growing fill's leading edge
          fey = lsy + (ley - lsy) * ck;
        gctx.lineCap = 'round';
        // 1) FIXED full lane -- faint, marks where the rounds will travel (the boundary)
        gctx.strokeStyle = 'rgba(255,70,55,0.16)';
        gctx.lineWidth = 7 * (ZV / 2.2);
        gctx.beginPath();
        gctx.moveTo(lsx, lsy);
        gctx.lineTo(lex, ley);
        gctx.stroke();
        // 2) GROWING charge fill -- a bright beam racing down the lane to the wall
        gctx.strokeStyle = 'rgba(255,95,62,' + (0.32 + 0.4 * ck).toFixed(3) + ')';
        gctx.lineWidth = 7 * (ZV / 2.2);
        gctx.beginPath();
        gctx.moveTo(lsx, lsy);
        gctx.lineTo(fex, fey);
        gctx.stroke();
        // 3) hot core + a bright cap at the fill's leading edge (the charge front)
        gctx.strokeStyle = 'rgba(255,215,195,' + (0.4 + 0.5 * ck).toFixed(3) + ')';
        gctx.lineWidth = 1.8 * (ZV / 2.2);
        gctx.beginPath();
        gctx.moveTo(lsx, lsy);
        gctx.lineTo(fex, fey);
        gctx.stroke();
        eGlow(fex, fey, (2.5 + 2 * ck) * (ZV / 2.2), '255,210,180', 0.5 + 0.4 * ck);
        // the swelling charge orb at the bore
        const rad = (3 + 8 * ck) * (ZV / 2.2);
        eGlow(mx, my, rad, '255,110,70', 0.3 + 0.5 * ck); // swelling red charge
        eGlow(mx, my, rad * 0.45, '255,230,200', 0.45 + 0.5 * ck); // hot core
      }
      if (e.muzzleT > 0) {
        const k = Math.min(1, e.muzzleT / 0.08);
        const rad = 20 * (ZV / 2.2) * (0.7 + 0.5 * k);
        const g2 = gctx.createRadialGradient(mx, my, 0, mx, my, rad);
        g2.addColorStop(0, 'rgba(255,242,228,' + (0.95 * k).toFixed(2) + ')');
        g2.addColorStop(0.35, 'rgba(255,120,80,' + (0.72 * k).toFixed(2) + ')');
        g2.addColorStop(1, 'rgba(255,70,50,0)');
        gctx.fillStyle = g2;
        gctx.beginPath();
        gctx.arc(mx, my, rad, 0, 6.283);
        gctx.fill();
      }
      gctx.restore();
    }
  }
  // hit flash + a winding-up red glow (telegraph tell on the body too)
  if ((e.hitT > 0 || winding) && !e.dead) {
    gctx.save();
    gctx.globalAlpha = winding ? 0.25 + 0.3 * Math.sin(nowT / 50) : Math.min(0.8, e.hitT * 6);
    gctx.globalCompositeOperation = 'lighter';
    gctx.drawImage(enemyBuf, Math.round(esx - ew / 2), bodyY, ew, ehh);
    gctx.restore();
  }
  // HOSTILE MARKER: a small chevron above each living enemy (red, or amber for a winding tele
  // attacker) + a slim HP bar that appears once it takes damage — readable at any zoom.
  if (!e.dead) {
    const mkY = bodyY - 5 + Math.sin(nowT / 200 + e.walkPh) * 1.5;
    gctx.fillStyle = e.hitT > 0 ? '#fff1c0' : winding ? '#ffb028' : '#ff5a4a';
    gctx.beginPath();
    gctx.moveTo(esx - 4, mkY);
    gctx.lineTo(esx + 4, mkY);
    gctx.lineTo(esx, mkY + 4);
    gctx.closePath();
    gctx.fill();
    const hw = 22,
      hpk = Math.max(0, Math.min(1, e.hp / ENEMY_HP));
    if (hpk < 1) {
      const hbx = esx - hw / 2,
        hby = mkY + 6;
      gctx.fillStyle = 'rgba(6,10,16,0.8)';
      gctx.fillRect(hbx - 1, hby - 1, hw + 2, 4);
      gctx.fillStyle = '#3a1416';
      gctx.fillRect(hbx, hby, hw, 2);
      gctx.fillStyle = e.hitT > 0 ? '#fff1c0' : '#ff5a4a';
      gctx.fillRect(hbx, hby, hw * hpk, 2);
    }
  }
  gctx.globalAlpha = 1;
}
export function drawCombatEnemies(back) {
  for (const e of enemies.slice().sort((a, b) => a.y - b.y))
    if (back ? e.y < buggy.y : e.y >= buggy.y) drawEnemyActor(e);
}
