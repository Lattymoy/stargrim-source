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
import { drawFloater } from './combatFloaters.js';
import { VAC_DUR, VAC_EASE, VAC_ZPEAK } from './combatDrops.js';
import { shipPose } from '../morph/rover.js';
import { RENDER_FEATURES } from './renderFeatures.js';
import { V } from './surfaceView.js';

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
  ENEMY_HP,
  bolts,
  enemyBolts,
  lobShells,
  aoeRings,
  sparks,
  floaters,
  impactFlashes,
  eventMarkers,
  slashes,
  drops,
  bankDrop;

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
    bolts,
    enemyBolts,
    lobShells,
    aoeRings,
    sparks,
    floaters,
    impactFlashes,
    eventMarkers,
    slashes,
    drops,
    bankDrop,
  } = deps);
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
  const rx = radius * V.ZVR;
  const ry = rx * V.T_CT;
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
  const liftZ = e.z * V.T_HS * V.ZVR; // hop / launch height -> screen px
  if (esx < -60 || esx > V.BW + 60 || esy < -60 || esy > V.BH + 60) return;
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
  const eFaces = buildWalker(V.ENEMY_PAL, {
    phase: e.walkPh,
    mov: Math.min(1, espd / 26),
    m: 1,
    t: V.nowT / 1000,
    air: e.z > 1 ? Math.min(1, e.z / 14) : 0, // airborne pose while hopping/launched
    fall: 0,
    run: 0,
    weapon: e.kind === 'ranged' ? 'heavybolt' : 'greatsword', // Lancer = gun, melee = blade
    ...(slamAtk ? { atk: slamAtk } : {}),
  });
  // the seq-2 booster-slam rockets the body up (atkLift), exactly like the player's slam
  const eLift = slamAtk ? (walkerPose.atkLift || 0) * V.T_HS * V.ZVR : 0;
  // snapshot the morph's live muzzle joint NOW -- walkerPose is shared and the body render
  // (and the next enemy) will clobber it before the Lancer bore FX draws below
  const eMuzzle = walkerPose.muzzle
    ? [walkerPose.muzzle[0], walkerPose.muzzle[1], walkerPose.muzzle[2]]
    : null; // the bore joint (Lancer only) for the charge orb + muzzle flash
  // shadow stays on the GROUND; it shrinks + fades as the body rises
  const hk = Math.max(0, 1 - e.z / 30);
  const esbw = V.enemyShadowBuf.width,
    esbh = V.enemyShadowBuf.height;
  V.enShCtx.clearRect(0, 0, esbw, esbh);
  renderRoverShadow(V.enShCtx, eFaces, {
    heading: e.heading,
    pitch: 0,
    roll: 0,
    susp: null,
    scale: ROVER_SCALE * V.ZVR * (0.6 + 0.4 * hk),
    ox: esbw * 0.5,
    oy: esbh * 0.62,
    sunDir: SUN.dir,
    color: '#04060c',
  });
  V.gctx.globalAlpha = (e.dead ? Math.max(0, 1 - (e.fadeT || 0) / 0.4) : 1) * 0.4 * hk;
  V.gctx.drawImage(V.enemyShadowBuf, Math.round(esx - esbw * 0.5), Math.round(esy - esbh * 0.62));
  V.gctx.globalAlpha = 1;
  // body (lifted by height; tele attacker rears back while winding, recoils on a hit)
  renderRoverSprite(V.enemyBuf, eFaces, V.ENEMY_PAL, {
    heading: e.heading,
    pitch: e.dead ? 0.5 : (winding ? -0.22 : 0) - (e.hitT > 0 ? 0.5 * (e.hitT / 0.18) : 0),
    roll: 0,
    susp: null,
    scale: ROVER_SCALE,
    sun: (SUN.az * 180) / Math.PI,
    bands: 4,
    anchorY: V.ROVER_ANCHOR,
  });
  const ew = V.enemyBuf.width * V.ZVR,
    ehh = V.enemyBuf.height * V.ZVR;
  const bodyY = Math.round(esy - V.ROVER_ANCHOR * V.ZVR - liftZ - eLift);
  V.gctx.globalAlpha = e.dead ? Math.max(0, 1 - (e.fadeT || 0) / 0.4) : 1;
  V.gctx.drawImage(V.enemyBuf, Math.round(esx - ew / 2), bodyY, ew, ehh);
  // ── EMITTER FX (the Lancer's bore), pose-projected onto the live joints so
  //    they sit on the rig exactly like the player's. (proto 4439) ──
  if (!e.dead) {
    const eSC = ROVER_SCALE * V.ZVR,
      eSTl = Math.sin(0.92);
    const ePose = {
      heading: e.heading,
      pitch: (winding ? -0.22 : 0) - (e.hitT > 0 ? 0.5 * (e.hitT / 0.18) : 0),
      roll: 0,
    };
    const eLampPos = (m) => {
      const r = roverRotate(ePose, m[0], m[1], m[2]);
      return [esx + r[0] * eSC, esy - liftZ - eLift + (r[1] * V.T_CT - r[2] * eSTl) * eSC];
    };
    const eGlow = (x, y, rad, rgb, a) => {
      if (a <= 0.012) return;
      const g = V.gctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      V.gctx.fillStyle = g;
      V.gctx.beginPath();
      V.gctx.arc(x, y, rad, 0, 6.283);
      V.gctx.fill();
    };
    // LANCER BORE: a swelling charge orb + the growing aim-lane while the bore winds up, then a
    // hard muzzle flash on each round -- the player's heavy-bolt flash, in hostile red. All ride
    // the projected bore, so they sit on the gun.
    if (e.kind === 'ranged' && eMuzzle) {
      const [mx, my] = eLampPos(eMuzzle);
      V.gctx.save();
      V.gctx.globalCompositeOperation = 'lighter';
      if (e.chargeT > 0) {
        const ck = Math.max(0, Math.min(1, 1 - e.chargeT / LANCER_CHARGE));
        // LONG AIM-LANE telegraph: a fixed faint beam marks the full LOCKED firing line (bore ->
        // wall), and a bright charge FILL grows along it from the bore to the far end as the
        // wind-up completes -- the SAME charge-up as the slam circle (a fixed boundary that a
        // growing fill races to meet), but a line. It fires the instant the fill lands.
        const rmx = e.x + e.aimX * 8 - V.arena.x, // ray from the bore along the locked aim
          rmy = e.y + e.aimY * 8 - V.arena.y;
        const rb = rmx * e.aimX + rmy * e.aimY;
        const rc = rmx * rmx + rmy * rmy - V.arena.radius * V.arena.radius;
        const rt = -rb + Math.sqrt(Math.max(0, rb * rb - rc)); // forward wall hit
        const boreZ = 9 * V.T_HS * V.ZVR;
        const [lsx, lsy0] = w2sG(e.x + e.aimX * 8, e.y + e.aimY * 8); // bore
        const [lex, ley0] = w2sG(e.x + e.aimX * (8 + rt), e.y + e.aimY * (8 + rt)); // wall
        const lsy = lsy0 - boreZ,
          ley = ley0 - boreZ;
        const fex = lsx + (lex - lsx) * ck, // the growing fill's leading edge
          fey = lsy + (ley - lsy) * ck;
        V.gctx.lineCap = 'round';
        // 1) FIXED full lane -- faint, marks where the rounds will travel (the boundary)
        V.gctx.strokeStyle = 'rgba(255,70,55,0.16)';
        V.gctx.lineWidth = 7 * (V.ZVR / 2.2);
        V.gctx.beginPath();
        V.gctx.moveTo(lsx, lsy);
        V.gctx.lineTo(lex, ley);
        V.gctx.stroke();
        // 2) GROWING charge fill -- a bright beam racing down the lane to the wall
        V.gctx.strokeStyle = 'rgba(255,95,62,' + (0.32 + 0.4 * ck).toFixed(3) + ')';
        V.gctx.lineWidth = 7 * (V.ZVR / 2.2);
        V.gctx.beginPath();
        V.gctx.moveTo(lsx, lsy);
        V.gctx.lineTo(fex, fey);
        V.gctx.stroke();
        // 3) hot core + a bright cap at the fill's leading edge (the charge front)
        V.gctx.strokeStyle = 'rgba(255,215,195,' + (0.4 + 0.5 * ck).toFixed(3) + ')';
        V.gctx.lineWidth = 1.8 * (V.ZVR / 2.2);
        V.gctx.beginPath();
        V.gctx.moveTo(lsx, lsy);
        V.gctx.lineTo(fex, fey);
        V.gctx.stroke();
        eGlow(fex, fey, (2.5 + 2 * ck) * (V.ZVR / 2.2), '255,210,180', 0.5 + 0.4 * ck);
        // the swelling charge orb at the bore
        const rad = (3 + 8 * ck) * (V.ZVR / 2.2);
        eGlow(mx, my, rad, '255,110,70', 0.3 + 0.5 * ck); // swelling red charge
        eGlow(mx, my, rad * 0.45, '255,230,200', 0.45 + 0.5 * ck); // hot core
      }
      if (e.muzzleT > 0) {
        const k = Math.min(1, e.muzzleT / 0.08);
        const rad = 20 * (V.ZVR / 2.2) * (0.7 + 0.5 * k);
        const g2 = V.gctx.createRadialGradient(mx, my, 0, mx, my, rad);
        g2.addColorStop(0, 'rgba(255,242,228,' + (0.95 * k).toFixed(2) + ')');
        g2.addColorStop(0.35, 'rgba(255,120,80,' + (0.72 * k).toFixed(2) + ')');
        g2.addColorStop(1, 'rgba(255,70,50,0)');
        V.gctx.fillStyle = g2;
        V.gctx.beginPath();
        V.gctx.arc(mx, my, rad, 0, 6.283);
        V.gctx.fill();
      }
      V.gctx.restore();
    }
  }
  // hit flash + a winding-up red glow (telegraph tell on the body too)
  if ((e.hitT > 0 || winding) && !e.dead) {
    V.gctx.save();
    V.gctx.globalAlpha = winding ? 0.25 + 0.3 * Math.sin(V.nowT / 50) : Math.min(0.8, e.hitT * 6);
    V.gctx.globalCompositeOperation = 'lighter';
    V.gctx.drawImage(V.enemyBuf, Math.round(esx - ew / 2), bodyY, ew, ehh);
    V.gctx.restore();
  }
  // HOSTILE MARKER: a small chevron above each living enemy (red, or amber for a winding tele
  // attacker) + a slim HP bar that appears once it takes damage — readable at any zoom.
  if (!e.dead) {
    const mkY = bodyY - 5 + Math.sin(V.nowT / 200 + e.walkPh) * 1.5;
    V.gctx.fillStyle = e.hitT > 0 ? '#fff1c0' : winding ? '#ffb028' : '#ff5a4a';
    V.gctx.beginPath();
    V.gctx.moveTo(esx - 4, mkY);
    V.gctx.lineTo(esx + 4, mkY);
    V.gctx.lineTo(esx, mkY + 4);
    V.gctx.closePath();
    V.gctx.fill();
    const hw = 22,
      hpk = Math.max(0, Math.min(1, e.hp / ENEMY_HP));
    if (hpk < 1) {
      const hbx = esx - hw / 2,
        hby = mkY + 6;
      V.gctx.fillStyle = 'rgba(6,10,16,0.8)';
      V.gctx.fillRect(hbx - 1, hby - 1, hw + 2, 4);
      V.gctx.fillStyle = '#3a1416';
      V.gctx.fillRect(hbx, hby, hw, 2);
      V.gctx.fillStyle = e.hitT > 0 ? '#fff1c0' : '#ff5a4a';
      V.gctx.fillRect(hbx, hby, hw * hpk, 2);
    }
  }
  V.gctx.globalAlpha = 1;
}
export function drawCombatEnemies(back) {
  for (const e of enemies.slice().sort((a, b) => a.y - b.y))
    if (back ? e.y < buggy.y : e.y >= buggy.y) drawEnemyActor(e);
}

// ── the projectile/FX overlay braid: slice 4b (2026-07-22) ──────────────────
// Eight banner-bounded blocks lifted VERBATIM from inside renderMorph. They
// read a handful of the render's own frame-locals (the ship pose, posture,
// ground row), so the wrapper takes ONE pose bag and destructures it first --
// the sanctioned wrapper-line class -- and every body below is byte-identical.
export function drawCombatOverlays(P) {
  // roverBuf rides the BAG, not the push: it is built lazily MID-FRAME, so a
  // head-push mirror is null on a capture's first (and only) render
  const { groundSY, postureK, shipPitch, shipRoll, shipTilt, isShip, morphPitch, sgx, roverBuf } =
    P;
  // ── HEAVY BOLT slugs in flight: a white-hot core in an amber shell with a fading tail, stretched
  //    along the travel line, lifted by the round's bore height. (proto 4653-4693) ──
  if (V.arena) {
    for (const bo of bolts) {
      const bx2 = projX(bo.x),
        by2 = projY(bo.y, elevAt(bo.x, bo.y));
      const byz = by2 - bo.z * V.T_HS * V.ZVR;
      const LEN = 9 * V.ZVR; // the bolt's drawn length (screen px)
      const tx2 = bx2 - bo.dx * LEN,
        ty2 = byz - bo.dy * LEN * V.T_CT;
      V.gctx.save();
      // the fading tail (two short segments behind the round)
      for (let t2 = 1; t2 <= 2; t2++) {
        V.gctx.globalAlpha = 0.28 / t2;
        V.gctx.strokeStyle = '#ff9c40';
        V.gctx.lineWidth = 3.2 - t2 * 0.8;
        V.gctx.beginPath();
        V.gctx.moveTo(bx2 - bo.dx * LEN * t2, byz - bo.dy * LEN * t2 * V.T_CT);
        V.gctx.lineTo(bx2 - bo.dx * LEN * (t2 + 0.7), byz - bo.dy * LEN * (t2 + 0.7) * V.T_CT);
        V.gctx.stroke();
      }
      // the bolt body: amber shell over a white-hot core
      V.gctx.globalAlpha = 0.95;
      V.gctx.strokeStyle = '#ffb054';
      V.gctx.lineWidth = 3.6;
      V.gctx.lineCap = 'round';
      V.gctx.beginPath();
      V.gctx.moveTo(bx2, byz);
      V.gctx.lineTo(tx2, ty2);
      V.gctx.stroke();
      V.gctx.strokeStyle = '#fff6e0';
      V.gctx.lineWidth = 1.4;
      V.gctx.beginPath();
      V.gctx.moveTo(bx2, byz);
      V.gctx.lineTo(tx2, ty2);
      V.gctx.stroke();
      // the leading glow
      const lg = V.gctx.createRadialGradient(bx2, byz, 0, bx2, byz, 5.5);
      lg.addColorStop(0, 'rgba(255,248,224,0.9)');
      lg.addColorStop(1, 'rgba(255,156,64,0)');
      V.gctx.fillStyle = lg;
      V.gctx.beginPath();
      V.gctx.arc(bx2, byz, 5.5, 0, 6.283);
      V.gctx.fill();
      V.gctx.restore();
    }
    // LANCER ROUNDS: the same slug draw in hostile RED, so incoming fire reads instantly (proto 5001)
    for (const bo of enemyBolts) {
      const [bx2, by2] = w2sG(bo.x, bo.y);
      const byz = by2 - bo.z * V.T_HS * V.ZVR;
      const LEN = 9 * V.ZVR;
      const tx2 = bx2 - bo.dx * LEN,
        ty2 = byz - bo.dy * LEN * V.T_CT;
      V.gctx.save();
      for (let t2 = 1; t2 <= 2; t2++) {
        V.gctx.globalAlpha = 0.28 / t2;
        V.gctx.strokeStyle = '#ff5038';
        V.gctx.lineWidth = 3.2 - t2 * 0.8;
        V.gctx.beginPath();
        V.gctx.moveTo(bx2 - bo.dx * LEN * t2, byz - bo.dy * LEN * t2 * V.T_CT);
        V.gctx.lineTo(bx2 - bo.dx * LEN * (t2 + 0.7), byz - bo.dy * LEN * (t2 + 0.7) * V.T_CT);
        V.gctx.stroke();
      }
      V.gctx.globalAlpha = 0.95;
      V.gctx.strokeStyle = '#ff6a4a';
      V.gctx.lineWidth = 3.6;
      V.gctx.lineCap = 'round';
      V.gctx.beginPath();
      V.gctx.moveTo(bx2, byz);
      V.gctx.lineTo(tx2, ty2);
      V.gctx.stroke();
      V.gctx.strokeStyle = '#ffe0d0';
      V.gctx.lineWidth = 1.4;
      V.gctx.beginPath();
      V.gctx.moveTo(bx2, byz);
      V.gctx.lineTo(tx2, ty2);
      V.gctx.stroke();
      const lg = V.gctx.createRadialGradient(bx2, byz, 0, bx2, byz, 5.5);
      lg.addColorStop(0, 'rgba(255,230,216,0.9)');
      lg.addColorStop(1, 'rgba(255,80,56,0)');
      V.gctx.fillStyle = lg;
      V.gctx.beginPath();
      V.gctx.arc(bx2, byz, 5.5, 0, 6.283);
      V.gctx.fill();
      V.gctx.restore();
    }
  }
  // ── IMPACT POPS: a hot radial flash where each round lands (or fizzles out). (proto 4695-4714) ──
  if (V.arena || impactFlashes.length) {
    for (let i = impactFlashes.length - 1; i >= 0; i--) {
      const fl = impactFlashes[i];
      fl.age += V.dtReal;
      if (fl.age >= fl.life) {
        impactFlashes.splice(i, 1);
        continue;
      }
      const k = 1 - fl.age / fl.life;
      const x1 = projX(fl.x),
        y1 = projY(fl.y, elevAt(fl.x, fl.y));
      const fy = y1 - fl.z * V.ZVR;
      const fr = 9 * V.ZVR * 0.45 * (0.6 + 0.6 * k);
      const fg = V.gctx.createRadialGradient(x1, fy, 0, x1, fy, fr);
      fg.addColorStop(0, 'rgba(255,244,214,' + (0.85 * k).toFixed(2) + ')');
      fg.addColorStop(0.5, 'rgba(255,176,84,' + (0.5 * k).toFixed(2) + ')');
      fg.addColorStop(1, 'rgba(255,140,40,0)');
      V.gctx.fillStyle = fg;
      V.gctx.beginPath();
      V.gctx.arc(x1, fy, fr, 0, 6.283);
      V.gctx.fill();
    }
  }
  // ── MORTAR SHELLS arcing + the blast SHOCK RINGS: the shell is a small amber box at its bore
  //    height; the ring expands + fades on the ground at the impact. (proto 4715-4741) ──
  if (V.arena) {
    for (const L of lobShells) {
      const sx = projX(L.x),
        sy = projY(L.y, elevAt(L.x, L.y)) - L.z * V.T_HS * V.ZVR;
      V.gctx.fillStyle = '#ffd9a0';
      V.gctx.fillRect(sx - 2, sy - 2, 4, 4);
      V.gctx.fillStyle = 'rgba(255,156,64,0.55)';
      V.gctx.fillRect(sx - 4, sy - 4, 8, 8);
    }
    for (let i = aoeRings.length - 1; i >= 0; i--) {
      const r = aoeRings[i];
      r.age += V.dtReal;
      const k = r.age / 0.36;
      if (k >= 1) {
        aoeRings.splice(i, 1);
        continue;
      }
      const cxp = projX(r.x),
        cyp = projY(r.y, elevAt(r.x, r.y));
      const rad = (4 + 30 * k) * V.ZVR;
      V.gctx.save();
      V.gctx.globalAlpha = 0.7 * (1 - k);
      V.gctx.strokeStyle = '#ffe9c4';
      V.gctx.lineWidth = 3 * (1 - k) + 1;
      V.gctx.beginPath();
      V.gctx.ellipse(cxp, cyp, rad, rad * V.T_CT, 0, 0, 6.283);
      V.gctx.stroke();
      V.gctx.restore();
    }
  }
  // ── ship BLUE BOOSTER: a blue flame plume off the main bell, fired under thrust in the rover's
  //    blue-flame style (blue glow + warm body + white-hot core), aimed aft. Replaces the old orange
  //    ember exhaust + jet-ribbon contrail. Ship form only; positioned on the rendered bell exactly
  //    like the old ribbon spawn (pose-matched + the whole-sprite tilt rotation). ──
  if (isShip && buggy.morphS > 0.7) {
    const tt = Math.min(1, Math.hypot(buggy.vx, buggy.vy) / 70);
    if (tt > 0.08) {
      const SCl = ROVER_SCALE * V.ZVR,
        STl = Math.sin(0.92);
      const pose = {
        heading: buggy.heading,
        pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
        roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
      };
      const lampPos = (m) => {
        const r = roverRotate(pose, m[0], m[1], m[2]);
        return [sgx + r[0] * SCl, groundSY + (r[1] * V.T_CT - r[2] * STl) * SCl];
      };
      const nz = shipPose.nozzles[1] || [-18, 0, 3.2];
      let pN = lampPos(nz); // bell mouth (plume base)
      let pA = lampPos([nz[0] - 15, nz[1], nz[2]]); // a point further aft -> the plume axis
      if (Math.abs(shipTilt) > 0.015) {
        const cxR = sgx,
          cyR = groundSY + (roverBuf.height / 2 - V.ROVER_ANCHOR) * (1 + buggy.sq) * V.ZVR;
        const ca = Math.cos(shipTilt),
          sa = Math.sin(shipTilt);
        const rot = (p) => [
          cxR + (p[0] - cxR) * ca - (p[1] - cyR) * sa,
          cyR + (p[0] - cxR) * sa + (p[1] - cyR) * ca,
        ];
        pN = rot(pN);
        pA = rot(pA);
      }
      let dx = pA[0] - pN[0],
        dy = pA[1] - pN[1];
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl;
      dy /= dl; // aft unit (screen)
      const px = -dy,
        py = dx; // perpendicular (plume width)
      const flick = 0.82 + Math.random() * 0.36;
      const len = (17 * tt + 7) * flick * V.ZVR;
      const wid = (1.2 * tt + 1.2) * V.ZVR;
      const tipX = pN[0] + dx * len,
        tipY = pN[1] + dy * len;
      V.gctx.save();
      V.gctx.globalCompositeOperation = 'lighter';
      // blue glow haze around the plume
      const gx = pN[0] + dx * len * 0.42,
        gy = pN[1] + dy * len * 0.42;
      const gr = Math.max(wid * 2.0, len * 0.5);
      const gg = V.gctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      gg.addColorStop(0, 'rgba(90,150,255,' + (0.42 * tt).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(90,150,255,0)');
      V.gctx.fillStyle = gg;
      V.gctx.beginPath();
      V.gctx.arc(gx, gy, gr, 0, 6.283);
      V.gctx.fill();
      // warm flame body (tapered)
      V.gctx.fillStyle = 'rgba(255,236,200,' + (0.85 * tt).toFixed(3) + ')';
      V.gctx.beginPath();
      V.gctx.moveTo(pN[0] + px * wid, pN[1] + py * wid);
      V.gctx.lineTo(pN[0] - px * wid, pN[1] - py * wid);
      V.gctx.lineTo(
        pN[0] + dx * len * 0.7 + px * wid * 0.32,
        pN[1] + dy * len * 0.7 + py * wid * 0.32,
      );
      V.gctx.lineTo(tipX, tipY);
      V.gctx.lineTo(
        pN[0] + dx * len * 0.7 - px * wid * 0.32,
        pN[1] + dy * len * 0.7 - py * wid * 0.32,
      );
      V.gctx.closePath();
      V.gctx.fill();
      // white-hot core
      V.gctx.fillStyle = 'rgba(255,255,255,' + (0.9 * tt).toFixed(3) + ')';
      V.gctx.beginPath();
      V.gctx.moveTo(pN[0] + px * wid * 0.5, pN[1] + py * wid * 0.5);
      V.gctx.lineTo(pN[0] - px * wid * 0.5, pN[1] - py * wid * 0.5);
      V.gctx.lineTo(pN[0] + dx * len * 0.6, pN[1] + dy * len * 0.6);
      V.gctx.closePath();
      V.gctx.fill();
      V.gctx.restore();
    }
  }
  // ── TELEGRAPH BEACONS: a tapered beam springs up from the ground with a pulsing glowing tip —
  //    signals a combat event at a location (an incoming telegraph attack). Rises in, holds, fades.
  //    (proto 4743-4785) ──
  if (V.arena || eventMarkers.length) {
    for (let i = eventMarkers.length - 1; i >= 0; i--) {
      const mk = eventMarkers[i];
      mk.age += V.dtReal;
      if (mk.age >= mk.life) {
        eventMarkers.splice(i, 1);
        continue;
      }
      const t = mk.age / mk.life;
      const riseK = Math.min(1, mk.age / 0.16); // springs up
      const fade = t > 0.78 ? (1 - t) / 0.22 : 1; // fades the last beat
      const h = mk.peakH * riseK * (1 + 0.04 * Math.sin(V.nowT / 90)); // a slight bob
      const bx = projX(mk.x),
        by = projY(mk.y, elevAt(mk.x, mk.y));
      const tipX = bx,
        tipY = by - h * V.T_HS * V.ZVR;
      V.gctx.save();
      // the stem: a tapered beam, transparent at the ground → colour at the tip
      const grad = V.gctx.createLinearGradient(bx, by, tipX, tipY);
      grad.addColorStop(0, 'rgba(' + mk.color + ',0)');
      grad.addColorStop(1, 'rgba(' + mk.color + ',' + (0.85 * fade).toFixed(2) + ')');
      V.gctx.strokeStyle = grad;
      V.gctx.lineWidth = 2.5;
      V.gctx.beginPath();
      V.gctx.moveTo(bx, by);
      V.gctx.lineTo(tipX, tipY);
      V.gctx.stroke();
      // the GLOWING TIP: a pulsing radial orb + a white-hot core
      const pulse = 0.7 + 0.3 * Math.sin(V.nowT / 70);
      const r = (5 + 2.5 * pulse) * Math.min(1, riseK * 1.4);
      const og = V.gctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, r * 2.4);
      og.addColorStop(0, 'rgba(' + mk.color + ',' + (0.95 * fade * pulse).toFixed(2) + ')');
      og.addColorStop(0.45, 'rgba(' + mk.color + ',' + (0.45 * fade).toFixed(2) + ')');
      og.addColorStop(1, 'rgba(' + mk.color + ',0)');
      V.gctx.fillStyle = og;
      V.gctx.beginPath();
      V.gctx.arc(tipX, tipY, r * 2.4, 0, 6.283);
      V.gctx.fill();
      V.gctx.fillStyle = 'rgba(255,255,255,' + (0.9 * fade * pulse).toFixed(2) + ')';
      V.gctx.beginPath();
      V.gctx.arc(tipX, tipY, 1.7, 0, 6.283);
      V.gctx.fill();
      V.gctx.restore();
    }
  }
  // ── combat sparks (screen-space, over the bodies) + floating DAMAGE NUMBERS (world-space, rising
  //    + fading). Both ride dtReal so they animate through the hitstop freeze. (proto 4787-4858) ──
  if (V.arena || sparks.length || floaters.length || slashes.length || drops.length) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= V.dtReal;
      if (p.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      p.x += p.vx * V.dtReal;
      p.y += p.vy * V.dtReal;
      p.vy += 220 * V.dtReal;
      V.gctx.fillStyle = 'rgba(' + p.c + ',' + Math.min(1, p.life * 4).toFixed(2) + ')';
      V.gctx.fillRect(p.x, p.y, p.sz, p.sz);
    }
    // SLASH crescents: a filled tapered wedge swept through the strike cone — a ground-level
    // shockwave under the blade, with a bright leading edge
    for (let i = slashes.length - 1; i >= 0; i--) {
      const sl = slashes[i];
      sl.age += V.dtReal;
      if (sl.age >= sl.life) {
        slashes.splice(i, 1);
        continue;
      }
      const k = sl.age / sl.life;
      const cxp = projX(sl.x),
        cyp = projY(sl.y, elevAt(sl.x, sl.y));
      const rOut = sl.range * V.ZVR * (0.8 + 0.45 * k); // sweeps outward
      const rIn = rOut * 0.52;
      const a0 = sl.face - sl.arc,
        a1 = sl.face + sl.arc;
      V.gctx.save();
      V.gctx.globalAlpha = (1 - k) * (sl.heavy ? 0.5 : 0.32);
      V.gctx.fillStyle = sl.heavy ? '#fff1c0' : '#a8e8fb';
      V.gctx.beginPath();
      V.gctx.ellipse(cxp, cyp, rOut, rOut * V.T_CT, 0, a0, a1);
      V.gctx.ellipse(cxp, cyp, rIn, rIn * V.T_CT, 0, a1, a0, true);
      V.gctx.closePath();
      V.gctx.fill();
      V.gctx.globalAlpha = (1 - k) * (sl.heavy ? 0.9 : 0.65);
      V.gctx.strokeStyle = sl.heavy ? '#ffffff' : '#dffaff';
      V.gctx.lineWidth = sl.heavy ? 3 : 2;
      V.gctx.beginPath();
      V.gctx.ellipse(cxp, cyp, rOut, rOut * V.T_CT, 0, a0, a1);
      V.gctx.stroke();
      V.gctx.restore();
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.age += V.dtReal;
      if (f.age >= f.life) {
        floaters.splice(i, 1);
        continue;
      }
      f.z += f.vy * V.dtReal; // rise (the fade fraction now lives in floaterAlpha)
      const fx = projX(f.x),
        fy = projY(f.y, elevAt(f.x, f.y)) - f.z * V.ZVR;
      // the style is shared with the cavern (src/space/combatFloaters.js): a heavy dark
      // stroke under the fill, so a number stays legible over any ground beneath it
      drawFloater(V.gctx, f, fx, fy);
    }
    // LOOT DROPS: pop off the body + settle on the ground, then (after the wave clears) vacuum
    //   toward the player. Glint = amber fleck, Core = cyan singularity orb. Placeholder art --
    //   the real Core sprite comes later. Vacuum + bank are added in the clear hook (updateMorph).
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.age += V.dtReal;
      if (d.vac) {
        // VACUUM: a curved bezier to the live player, ease-in + a floaty z-arc; bank on arrival
        d.vt += V.dtReal;
        const t = Math.min(1, d.vt / VAC_DUR),
          te = Math.pow(t, VAC_EASE),
          u = 1 - te;
        const tx = buggy.x,
          ty = buggy.y;
        d.x = u * u * d.sx + 2 * u * te * d.cx + te * te * tx;
        d.y = u * u * d.sy + 2 * u * te * d.cy + te * te * ty;
        d.z = d.sz * (1 - te) + VAC_ZPEAK * Math.sin(Math.PI * te);
        if (t >= 1) {
          bankDrop(d);
          drops.splice(i, 1);
          continue;
        }
      } else if (d.z > 0 || d.vz !== 0) {
        d.x += d.vx * V.dtReal;
        d.y += d.vy * V.dtReal;
        d.z += d.vz * V.dtReal;
        d.vz -= 150 * V.dtReal;
        if (d.z <= 0) {
          d.z = 0;
          d.vz = 0;
          d.vx = 0;
          d.vy = 0;
        }
      }
      const bob = d.z === 0 && !d.vac ? Math.sin((d.age + d.x) * 3) * 1.5 : 0;
      const ddx = projX(d.x),
        ddy = projY(d.y, elevAt(d.x, d.y)) - d.z * V.ZVR - bob;
      V.gctx.save();
      if (d.kind === 'core') {
        V.gctx.globalAlpha = 0.95;
        V.gctx.fillStyle = '#7ad0ff';
        V.gctx.beginPath();
        V.gctx.arc(ddx, ddy, 4, 0, Math.PI * 2);
        V.gctx.fill();
        V.gctx.fillStyle = '#ffffff';
        V.gctx.beginPath();
        V.gctx.arc(ddx, ddy, 1.6, 0, Math.PI * 2);
        V.gctx.fill();
        V.gctx.globalAlpha = 0.5;
        V.gctx.strokeStyle = '#7ad0ff';
        V.gctx.lineWidth = 1;
        V.gctx.beginPath();
        V.gctx.arc(ddx, ddy, 6, 0, Math.PI * 2);
        V.gctx.stroke();
      } else {
        V.gctx.globalAlpha = 0.92;
        V.gctx.fillStyle = '#ffd24a';
        V.gctx.beginPath();
        V.gctx.moveTo(ddx, ddy - 4);
        V.gctx.lineTo(ddx + 3, ddy);
        V.gctx.lineTo(ddx, ddy + 4);
        V.gctx.lineTo(ddx - 3, ddy);
        V.gctx.closePath();
        V.gctx.fill();
        V.gctx.fillStyle = '#fff6d8';
        V.gctx.fillRect(ddx - 1, ddy - 1, 2, 2);
      }
      V.gctx.restore();
    }
    V.gctx.textAlign = 'left';
  }
  // ── arena wall: a world-anchored energy ring around the sealed arena — a projected ellipse
  //    (the tilt squashes y) with a pulsing double line + a faint containment fill, so the
  //    boundary reads solid. Snaps in over ~0.4s on seal. (proto 4860-4886) ──
  if (V.arena) {
    // THE SHARED EVENT RING, sealed. An EXTRACTION wall is amber and RISES over
    // 0.6s; an encounter wall is cyan and SNAPS over 0.4s. Same construction, and
    // the difference is authorship: you were not ambushed, you raised it.
    const mine = !!V.extractor;
    const pulse = 0.6 + 0.4 * Math.sin(V.nowT / (mine ? 180 : 120));
    const raw = Math.min(1, V.arena.sealT / (mine ? 0.6 : 0.4));
    const seal = mine ? raw * raw * (3 - 2 * raw) : raw; // amber eases up, cyan snaps
    drawEventRing(V.gctx, V.arena.x, V.arena.y, V.arena.radius, {
      rgb: mine ? '247,179,77' : '120,232,243',
      state: 'sealed',
      pulse,
      seal,
      strike: V.wallStrike,
      strikeAng: V.wallStrikeAng,
    });
  }
  // ── coup-de-grace screen flash + the SMASH meter readout. The HP bar, the enemies-left count,
  //    and the on-canvas button glow land with the win/lose HUD. (proto 4895-4960) ──
  if (V.arena || V.smashFlash > 0 || V.defeatFlash > 0 || V.playerHitFlash > 0) {
    const W = V.BW,
      H = V.BH;
    // GET-HIT vignette: a SHARP red edge-pulse the instant a hit lands -- distinct from the white
    // finisher pop; front-loaded so it punches then fades fast. Decays on REAL time right here so it
    // can never persist. (proto 5244)
    if (V.playerHitFlash > 0) {
      const hk2 = Math.pow(Math.min(1, V.playerHitFlash / 0.25), 1.6);
      const vg = V.gctx.createRadialGradient(W / 2, H / 2, H * 0.22, W / 2, H / 2, H * 0.72);
      vg.addColorStop(0, 'rgba(170,20,16,0)');
      vg.addColorStop(1, 'rgba(170,20,16,' + (0.62 * hk2).toFixed(3) + ')');
      V.gctx.fillStyle = vg;
      V.gctx.fillRect(0, 0, W, H);
      V.playerHitFlash -= V.dtReal;
    }
    // SLAM CONTACT FLASH: a frame-wide white pop the instant the finisher lands — it decays on REAL
    // time so it burns through the hitstop freeze and releases with it.
    if (V.slamFlash > 0) {
      V.gctx.fillStyle = `rgba(255,252,240,${((V.slamFlash / 0.12) * 0.22).toFixed(3)})`;
      V.gctx.fillRect(0, 0, W, H);
      V.slamFlash -= V.dtReal;
    }
    // DEFEAT wash + DOWNED banner (the knockout beat)
    if (V.defeatFlash > 0 || V.defeatT > 0) {
      const k = V.defeatT > 0 ? Math.min(1, V.defeatT / 1.4) : Math.min(1, V.defeatFlash / 0.6);
      V.gctx.fillStyle = `rgba(120,16,16,${(0.45 * k).toFixed(2)})`;
      V.gctx.fillRect(0, 0, W, H);
      V.gctx.fillStyle = `rgba(255,90,74,${k.toFixed(2)})`;
      V.gctx.font = 'bold 34px monospace';
      V.gctx.textAlign = 'center';
      V.gctx.fillText('DOWNED', W / 2, H / 2);
      V.gctx.textAlign = 'left';
    }
    // the coup's screen flash: a white bloom that fades
    if (V.smashFlash > 0) {
      V.gctx.fillStyle = `rgba(255,250,235,${(Math.min(1, V.smashFlash / 0.55) * 0.5).toFixed(2)})`;
      V.gctx.fillRect(0, 0, W, H);
    }
    if (V.arena) {
      // PLAYER HP (top-left, below the coord pill)
      const pad = 16,
        barW = Math.min(260, W * 0.42),
        barH = 12,
        barTop = 54;
      V.gctx.fillStyle = 'rgba(6,10,16,0.7)';
      V.gctx.fillRect(pad - 3, barTop - 3, barW + 6, barH + 6);
      V.gctx.fillStyle = '#23303c';
      V.gctx.fillRect(pad, barTop, barW, barH);
      const hpK = Math.max(0, V.arenaPlayerHP / Math.max(1, V.arenaPlayerHPMax));
      V.gctx.fillStyle = hpK > 0.3 ? '#5ad27a' : '#ff5a4a';
      V.gctx.fillRect(pad, barTop, barW * hpK, barH);
      // ── THE BARRIER (Grade Arc S3) ── a thin cyan sliver riding the pool
      // bar's top edge: drains first, never refills on this machine, absent
      // entirely on an E roll -- so its very presence reads as grade.
      if (V.arenaPlayerShieldMax > 0) {
        const shK = Math.max(0, V.arenaPlayerShield / V.arenaPlayerShieldMax);
        V.gctx.fillStyle = '#1c3340';
        V.gctx.fillRect(pad, barTop - 4, barW, 3);
        V.gctx.fillStyle = '#5ac8d2';
        V.gctx.fillRect(pad, barTop - 4, barW * shK, 3);
      }
      V.gctx.fillStyle = '#cfe3ee';
      V.gctx.font = '11px monospace';
      V.gctx.fillText('HP', pad, barTop + barH + 14);

      // ── THE EXTRACTOR'S OWN BAR ──────────────────────────────────────────
      // A second bar directly under the player's, because during an extraction
      // there are TWO things that can die and only one of them was legible. The
      // waist band on the model shows it too, but that is 8 hard steps read at
      // sprite size across a battlefield -- fine for a glance, useless for a
      // decision. This is the one you actually watch.
      //
      // FRIENDLY, and it has to look it: same geometry and position as the player
      // bar so it reads as ours, AMBER so it never reads as an enemy's. The colour
      // contract holds -- amber is what you put into the world.
      if (V.extractor && V.extractor.state !== 'falling') {
        const eTop = barTop + barH + 20;
        V.gctx.fillStyle = 'rgba(6,10,16,0.7)';
        V.gctx.fillRect(pad - 3, eTop - 3, barW + 6, barH + 6);
        V.gctx.fillStyle = '#3a2c18';
        V.gctx.fillRect(pad, eTop, barW, barH);
        const eK = Math.max(0, V.extractor.hp / 100);
        // it goes RED at the same threshold the player's does, so "about to lose
        // this" is one colour everywhere rather than two conventions
        V.gctx.fillStyle = eK > 0.3 ? '#f7b34d' : '#ff5a4a';
        V.gctx.fillRect(pad, eTop, barW * eK, barH);
        // the wave marks: how much of this bar one more wave might cost
        V.gctx.fillStyle = 'rgba(10,14,20,0.55)';
        for (let i = 1; i < 4; i++) V.gctx.fillRect(pad + (barW * i) / 4, eTop, 1, barH);
        V.gctx.fillStyle = '#e8c98a';
        V.gctx.font = '11px monospace';
        V.gctx.fillText('EXTRACTOR', pad, eTop + barH + 14);
      }
      // enemies remaining
      const left = enemies.filter((e) => !e.dead).length;
      V.gctx.textAlign = 'right';
      V.gctx.fillStyle = '#ff8a7a';
      V.gctx.fillText(left + ' LEFT', W - pad, pad + 11);
      V.gctx.textAlign = 'left';
      // (the SMASH meter is now the surface HUD action button's charge ring, see
      // [[Surface HUD]]; HP + enemies-left stay here pending an amber re-skin.)
    }
  }
}
