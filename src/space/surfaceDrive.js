// ── SURFACE DRIVE: the morph step, the flight API, and the camera compose ────
// [[SurfaceView Arc]] V4 (2026-07-23): the move the whole arc was priced
// against. updateMorph and the eleven flight/drive functions relocate
// byte-identical (the slice diff proves it; sanctioned deltas are export
// keywords only). Possible only because V1-V3.5 put every scalar the cluster
// writes or shares onto V -- this file's state writes are V.* end to end.
//
// THE SEAM (the extraction doctrine, at scale):
//   - V for all view / combat-presentation / weapon state
//   - initSurfaceDrive(deps): bind-once -- the tuning constants, the mutable
//     arrays and objects by stable ref (buggy, cam, enemies, the FX pools,
//     the zone runtime), and the world-sim FUNCTIONS that stay behind
//     (killEnemy, vacuumDrops, releaseArena, spawn*, stepExtractor,
//     extractionTarget*, projX/Y, driveFigure, terrain queries) -- the 4b
//     bankDrop precedent applied fifteen times
//   - module imports below: discovered by lint against the verbatim bodies,
//     never guessed
import {
  playMechLand,
  playMechStep,
  playMorph,
  playSfx,
  startMusic,
  stopMusic,
} from '../audio/ambience.js';
import {
  enemyAttack,
  enemyCharge,
  enemyFire,
  enemyHit,
  panFromScreenX,
  playerCoup,
  playerHit,
  setCombatActive,
  weaponSwing,
} from '../audio/combatAudio.js';
import { setCombatIntensity, startCombatMusic, stopCombatMusic } from '../audio/combatMusic.js';
import { WALKER_DRIVE } from '../morph/drive.js';
import { ROVER, roverRotate, walkerPose } from '../morph/rover.js';
import { setMouthDryTest } from './caveMouths.js';
import {
  BOLT_SPEED,
  ENEMY_R,
  MELEE_HIT_FLASH,
  STOP_SPEED,
  applyHit,
  bounceInArena,
  comboAnim,
  comboReach,
  hitstopFor,
  holdsString,
  inStrikeCone,
  spawnBolt,
  stepInAdvance,
  strikesInWindow,
  turnToward,
  updateBolts,
} from './combatCore.js';
import { clearZoneCaches, confineToArena, setDryTest, zonesNear } from './encounterZones.js';
import { GAS_CRUISE } from './surfaceAtmo.js';
import { morphSpeedMul } from '../grade/ladder.js';
import { drainPool, weaponDmgMulFor, regenShield } from '../morph/loadout.js';

// ── THE GRADED INTAKE (Grade Arc S3) ── every hit on the mounted machine
// drains the BARRIER first, then the pool. The barrier never refills here:
// it belongs to the machine mount (setPlayerMorph grants it, nothing else).
function hitPlayerMorph(dmg) {
  const r = drainPool(V.arenaPlayerShield, V.arenaPlayerHP, dmg);
  V.arenaPlayerShield = r.shield;
  V.arenaPlayerHP = r.hp;
}

import { gridEnsure } from './terrainCache.js';
import {
  WATER_DRAG,
  WATER_FLOOR,
  WATER_LVL,
  elevAt,
  hash,
  iceAmt,
  lavaAmt,
  lavaHeat,
  roverGroundH,
  tempAmt,
} from './terrainKernel.js';
import { planGapHop } from '../morph/drive.js';
import { V } from './surfaceView.js';
import { clearDynamicWrecks } from './wreckSites.js';

// bind-once seam (set by surfaceWorld at boot, below every bound declaration)
let GRAV,
  JUMP_V,
  DROOP,
  LOOK_K,
  PITCHG,
  ROLLG,
  SLAM_R,
  SLAM_REC,
  W_FOAM,
  ARRIVAL_ALT,
  ARRIVAL_ENTRY_BANK,
  ARRIVAL_GLIDE,
  ARRIVAL_SPEED,
  EXIT_DUR,
  GSLOPE,
  LANCER_BOLT,
  LANCER_CHARGE,
  MELEE_WALK,
  ROWS_PER_FRAME,
  SEED,
  SLAM_TOTAL,
  TILT_COMBAT,
  TILT_EXPLORE,
  YIELD_PER_WAVE,
  ZONE_CELL,
  _slamStep,
  _terrAux,
  aoeRings,
  bladeTrail,
  bolts,
  buggy,
  cam,
  claimedSites,
  departures,
  depositWorked,
  drops,
  dust,
  enemies,
  enemyBolts,
  eventMarkers,
  floaters,
  impactFlashes,
  lobShells,
  lootedSites,
  pendingLoot,
  ringState,
  ripples,
  slashes,
  sparks,
  tracks,
  zoneRt,
  zoneWalkCache,
  killEnemy,
  vacuumDrops,
  releaseArena,
  spawnArenaEnemy,
  spawnEventMarker,
  stepExtractor,
  extractionTargetX,
  extractionTargetY,
  projX,
  projY,
  driveFigure,
  inCaveHole,
  inDeepWater,
  isGroundedWalker,
  wheelOffsets,
  bakeWorkerTick;

// the gap-hop planner's impulse ceilings (tunable): the walker's booster hop and
// the rover's launch, the latter under the grounded vz clamp of 44
const HOP_CAP_WALKER = 34,
  HOP_CAP_ROVER = 40;
// the planner's landing-safety predicate: ground that would sink the machine
// (a lava band, molten pools, any water on temperate -- a hop must come down
// DRY; wading stays legal for the wheels, not for a landing chosen from 90u out)
function hopHazard(x, y) {
  if (lavaAmt > 0) {
    roverGroundH(x, y, _terrAux);
    if (_terrAux.riverLava > 0.25) return true;
    return lavaHeat(x, y) > 0.25;
  }
  if (tempAmt > 0) return roverGroundH(x, y) < WATER_LVL;
  return false;
}
// the surface the machine actually LANDS on: the bed clamped to the buoyant
// waterline on temperate, the same clamp the landing check applies. Marching
// the raw bed let a plan's parabola "clear" deep-water samples while
// descending below the SEA SURFACE.
function hopGround(x, y) {
  const g = roverGroundH(x, y);
  return tempAmt > 0 && g < WATER_FLOOR ? WATER_FLOOR : g;
}

export function initSurfaceDrive(deps) {
  ({
    GRAV,
    JUMP_V,
    DROOP,
    LOOK_K,
    PITCHG,
    ROLLG,
    SLAM_R,
    SLAM_REC,
    W_FOAM,
    ARRIVAL_ALT,
    ARRIVAL_ENTRY_BANK,
    ARRIVAL_GLIDE,
    ARRIVAL_SPEED,
    EXIT_DUR,
    GSLOPE,
    LANCER_BOLT,
    LANCER_CHARGE,
    MELEE_WALK,
    ROWS_PER_FRAME,
    SEED,
    SLAM_TOTAL,
    TILT_COMBAT,
    TILT_EXPLORE,
    YIELD_PER_WAVE,
    ZONE_CELL,
    _slamStep,
    _terrAux,
    aoeRings,
    bladeTrail,
    bolts,
    buggy,
    cam,
    claimedSites,
    departures,
    depositWorked,
    drops,
    dust,
    enemies,
    enemyBolts,
    eventMarkers,
    floaters,
    impactFlashes,
    lobShells,
    lootedSites,
    pendingLoot,
    ringState,
    ripples,
    slashes,
    sparks,
    tracks,
    zoneRt,
    zoneWalkCache,
    killEnemy,
    vacuumDrops,
    releaseArena,
    spawnArenaEnemy,
    spawnEventMarker,
    stepExtractor,
    extractionTargetX,
    extractionTargetY,
    projX,
    projY,
    driveFigure,
    inCaveHole,
    inDeepWater,
    isGroundedWalker,
    wheelOffsets,
    bakeWorkerTick,
  } = deps);
}

// ── DRIVE the rover: one physics + camera step. dt in seconds, joy = { x, y } in
//    [-1,1]. Faithful to the prototype's grounded + air rover-form loop; the
//    mech/ship/walker morphs are later slices.
export function updateMorph(dt, joy) {
  stepExtractor(dt);
  // decays HERE, not in stepExtractor: that returns early with no extractor, so an
  // encounter wall's strike flash would have stuck on full forever after one hit
  if (V.wallStrike > 0) V.wallStrike = Math.max(0, V.wallStrike - dt / 0.35);
  if (dt > 0.05) dt = 0.05; // clamp a long frame (tab-switch) so the step stays stable
  // Keep the field ring resident around the player, leading along the velocity vector so
  // ground arrives before it is looked at. buggy carries the position in BOTH modes --
  // driveFigure walks the same object when on foot -- so there is no second case here.
  if (V.fieldGrid !== null && !bakeWorkerTick(buggy.x, buggy.y, buggy.vx, buggy.vy))
    gridEnsure(V.fieldGrid, buggy.x, buggy.y, buggy.vx, buggy.vy, ROWS_PER_FRAME);
  if (V.onFoot) {
    driveFigure(dt, joy);
    return;
  }
  // HITSTOP: while the timer runs, WORLD time crawls to ~8% — a landed finisher/coup hangs the
  // frame for weight. Real time still decays the timer, the shake, and the kicks (proto 2067-2069).
  V.dtReal = dt;
  if (V.hitstopT > 0) V.hitstopT -= V.dtReal;
  dt = V.hitstopT > 0 ? V.dtReal * 0.08 : V.dtReal;
  V.dtScene = dt;
  // ── THE BARRIER CLIMBS OUT OF COMBAT (Mac, 2026-07-24) ── anytime no
  // fight is sealed, the shield refills steadily to max; inside a seal it
  // never does. Supersedes the S3 per-mount-only reading.
  if (!V.arena && V.arenaPlayerShield < V.arenaPlayerShieldMax) {
    V.arenaPlayerShield = regenShield(V.arenaPlayerShield, V.arenaPlayerShieldMax, dt);
  }
  if (V.arrivalT != null) joy = { x: 0, y: 0 }; // arrival descent is automated; ignore control
  const jx = (joy && joy.x) || 0,
    jy = (joy && joy.y) || 0;
  // ── transformation: ease the morph toward the target form; sparks at the seams, a burst at
  //    the crossover (proto 2076-2128). buildWalker stages the unfold from buggy.morph ──
  {
    const prevM = buggy.morph;
    const d = buggy.form - buggy.morph;
    const mT = d !== 0;
    if (mT && !buggy._morphSnd) playMorph(); // metallic transform spans this axis's ~0.95s ease
    buggy._morphSnd = mT;
    if (d !== 0) {
      const step = dt / 0.95; // a beat under a second: long enough to read the staged unfold
      buggy.morph += Math.abs(d) < step ? d : Math.sign(d) * step;
      // mechanical sparks pop at the shifting seams throughout the transformation
      if (Math.random() < 0.55)
        dust.push({
          x: buggy.x + (Math.random() - 0.5) * 12,
          y: buggy.y + (Math.random() - 0.5) * 8,
          z: 2 + Math.random() * 9 + Math.max(0, buggy.z - elevAt(buggy.x, buggy.y)),
          vx: (Math.random() - 0.5) * 30,
          vy: (Math.random() - 0.5) * 20,
          vz: 4 + Math.random() * 10,
          life: 0.25 + Math.random() * 0.3,
          age: 0,
          r: 1,
          col: [255, 226, 150],
          ember: true,
          glint: true,
          seed: Math.random() * 6.28,
        });
      if ((prevM - 0.5) * (buggy.morph - 0.5) <= 0 && prevM !== buggy.morph) {
        // the chassis reconfigures: squash pulse + a ring of kicked dust
        buggy.sq = -0.3;
        V.camBobV += 9;
        const vhX = Math.max(0, buggy.z - elevAt(buggy.x, buggy.y)); // ring at vehicle height
        for (let d2 = 0; d2 < 14; d2++) {
          const a = (d2 / 14) * 6.283;
          dust.push({
            x: buggy.x + Math.cos(a) * 7,
            y: buggy.y + Math.sin(a) * 5,
            z: 1 + vhX,
            vx: Math.cos(a) * 42,
            vy: Math.sin(a) * 30,
            vz: 10 + Math.random() * 12,
            life: 0.5 + Math.random() * 0.5,
            age: 0,
            r: 1 + (Math.random() < 0.5 ? 1 : 0),
            col: V.surf ? V.surf.dustCol : [200, 200, 200],
            ember: false,
            glint: false,
            seed: Math.random() * 6.28,
          });
        }
      }
    }
  }
  buggy.airAnim += ((buggy.air ? 1 : 0) - buggy.airAnim) * Math.min(1, dt * 9);
  // ── ship axis: eases like the bot axis (same beat, sparks, crossover burst), with a fold-OFF
  //    at altitude handing the machine to gravity, and the through-buggy routing (bot<->ship fold
  //    down to the buggy first, then the queued unfold fires) (proto 2129-2165) ──
  {
    const prevS = buggy.morphS;
    const dS = buggy.formS - buggy.morphS;
    const sT = dS !== 0;
    if (sT && !buggy._morphSndS) playMorph(); // a sequence's 2nd axis gets its own transform sound
    buggy._morphSndS = sT;
    if (dS !== 0) {
      const stepS = dt / 0.95;
      buggy.morphS += Math.abs(dS) < stepS ? dS : Math.sign(dS) * stepS;
      if (Math.random() < 0.55)
        dust.push({
          x: buggy.x + (Math.random() - 0.5) * 12,
          y: buggy.y + (Math.random() - 0.5) * 8,
          z: 2 + Math.random() * 9 + Math.max(0, buggy.z - elevAt(buggy.x, buggy.y)),
          vx: (Math.random() - 0.5) * 30,
          vy: (Math.random() - 0.5) * 20,
          vz: 4 + Math.random() * 10,
          life: 0.25 + Math.random() * 0.3,
          age: 0,
          r: 1,
          col: [255, 226, 150],
          ember: true,
          glint: true,
          seed: Math.random() * 6.28,
        });
      if ((prevS - 0.5) * (buggy.morphS - 0.5) <= 0 && prevS !== buggy.morphS) {
        buggy.sq = -0.3;
        V.camBobV += 9;
        // folding OFF the ship at altitude: gravity takes the machine from here
        if (buggy.morphS < 0.5 && buggy.z - elevAt(buggy.x, buggy.y) > 1.5 && !buggy.air) {
          buggy.air = true;
          buggy.vz = Math.max(buggy.vz, 0);
        }
      }
    }
    // through-the-buggy routing: when BOTH axes are folded, the queued form fires
    if (buggy.morphRoute != null && buggy.morph < 0.005 && buggy.morphS < 0.005) {
      if (buggy.morphRoute === 2) buggy.formS = 1;
      buggy.morphRoute = null;
    }
  }
  // form flags + per-form driving (proto 2166-2172). The walker drives ARCADE: sharp accel in,
  // quick stop out, low top speed. The ship FLIES once its axis locks (morphS > 0.5).
  const walker = buggy.morph > 0.5 && buggy.morphS <= 0.5;
  const shipLock = buggy.morphS > 0.5;
  // the WALKER's three come from src/morph/drive.js now -- the dungeon drives on the same
  // module, so the same machine cannot handle differently depending on the scene it stands in
  // The grade multiplies TOP SPEED per form (Grade Arc S3): drive/flight share
  // one curve (E 85% .. S+ 125%), the walker's climbs gentler. ACCEL and FRIC
  // stay the machine's own -- the grade buys ceiling, not handling.
  const speedMul = morphSpeedMul(V.morphGrade, shipLock ? 'flight' : walker ? 'foot' : 'drive');
  const ACCEL = shipLock ? 430 : walker ? WALKER_DRIVE.ACCEL : 280,
    MAX = (shipLock ? 235 : walker ? WALKER_DRIVE.MAX : 150) * speedMul,
    FRIC = shipLock ? 1.4 : walker ? WALKER_DRIVE.FRIC : 2.6;
  // liquid contact: lava (grounded only) + deep water drag the rover and cut its grip
  //    (proto 2175-2201). lavaUnder samples the molten field + river-lava at the rover;
  //    grounded-only so an airborne rover crossing a bed is unaffected.
  let lavaUnder = 0;
  if (lavaAmt > 0) {
    lavaUnder = lavaHeat(buggy.x, buggy.y);
    roverGroundH(buggy.x, buggy.y, _terrAux); // refresh riverLava at the rover
    if (_terrAux.riverLava > lavaUnder) lavaUnder = _terrAux.riverLava;
  }
  const inLava = lavaUnder > 0.25;
  const lavaContact = inLava && !buggy.air && !shipLock;
  const waterContact =
    tempAmt > 0 && !buggy.air && !shipLock && roverGroundH(buggy.x, buggy.y) < WATER_LVL;
  const trac = lavaContact ? 0.42 : waterContact ? 0.58 : 1; // reduced movement in lava/water
  // input acceleration (× traction: full on solid ground, reduced in liquid)
  buggy.vx += jx * ACCEL * trac * dt;
  buggy.vy += jy * ACCEL * trac * dt;
  // liquid drag: extra horizontal damping in lava/water (felt slowdown; can always crawl out)
  if (lavaContact) {
    const lavaDrag = Math.max(0, 1 - 2.6 * dt);
    buggy.vx *= lavaDrag;
    buggy.vy *= lavaDrag;
  } else if (waterContact) {
    const wd = Math.max(0, 1 - WATER_DRAG * dt);
    buggy.vx *= wd;
    buggy.vy *= wd;
  }
  // cap top speed by magnitude (so diagonals aren't faster than cardinals)
  const sp0 = Math.hypot(buggy.vx, buggy.vy);
  if (sp0 > MAX) {
    buggy.vx *= MAX / sp0;
    buggy.vy *= MAX / sp0;
  }
  // friction (lighter while commanded, so the rover holds its line under input)
  const fr = Math.max(0, 1 - FRIC * dt * (jx || jy ? 0.4 : 1));
  buggy.vx *= fr;
  buggy.vy *= fr;
  // deep ocean is a wall for GROUND traversal: move per-axis so the rover slides along the
  // shoreline instead of sticking, and zero the velocity INTO the wall so it does not keep
  // pressing. The ship flies (shipLock), so it passes over deep water freely.
  {
    const mnx = buggy.x + buggy.vx * dt;
    const mny = buggy.y + buggy.vy * dt;
    // A GROUNDED MORPH DOES NOT DRIVE OVER A SINKHOLE (Mac, 2026-07-21: "You shouldnt be
    // able to walk over it in the morph"). The on-foot path already blocks the hole, and
    // deep water is blocked here; the mouth was the one gap -- a machine could roll
    // straight across the opening it is supposed to descend into. Gated the same way as
    // water and lifted by the same shipLock, because the ship FLIES over both. Entry from
    // the morph is the interact button (enteredMouth), not driving in.
    // AIRBORNE machines pass over: the wall is for GROUND traversal. Ungated, a
    // hop over a water gap had its horizontal velocity zeroed at the shoreline
    // MID-FLIGHT and dropped straight in, at any impulse.
    const blockX =
      !shipLock && !buggy.air && (inDeepWater(mnx, buggy.y) || inCaveHole(mnx, buggy.y));
    const blockY =
      !shipLock && !buggy.air && (inDeepWater(buggy.x, mny) || inCaveHole(buggy.x, mny));
    if (blockX) buggy.vx = 0;
    else buggy.x = mnx;
    if (blockY) buggy.vy = 0;
    else buggy.y = mny;
  }
  const speed = Math.hypot(buggy.vx, buggy.vy);
  let hopSeen = false; // set by the gap-hop planner: suppresses blind crest/drop-off launches
  if (Math.abs(buggy.vx) > 6) buggy.facing = buggy.vx > 0 ? 1 : -1;
  // heading eases toward the commanded direction (vehicle arc); idle holds the travel heading
  const jmag = Math.hypot(jx, jy);
  if (jmag > 0.05) {
    const want = Math.atan2(jy, jx);
    let dh = want - buggy.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    const TURN = shipLock ? 6 : walker ? WALKER_DRIVE.TURN : 9; // ship widest, walker sharpest
    buggy.heading += dh * Math.min(1, dt * TURN);
  } else if (speed > 8) {
    buggy.heading = Math.atan2(buggy.vy, buggy.vx);
  }
  const chh = Math.cos(buggy.heading),
    shh = Math.sin(buggy.heading);
  // sample the ground under EVERY wheel this machine has (heading-rotated model offsets)
  const WOFF = wheelOffsets();
  const hs = [];
  for (let i = 0; i < WOFF.length; i++) {
    const mx = WOFF[i][0],
      my = WOFF[i][1];
    hs[i] = roverGroundH(buggy.x + (mx * chh - my * shh), buggy.y + (mx * shh + my * chh));
    if (tempAmt > 0 && hs[i] < WATER_FLOOR) hs[i] = WATER_FLOOR; // buoyant: wheels float, not sink
  }
  // Front/rear from the FIRST and LAST axle pair, sides from the odd/even tags, rather
  // than from hardcoded indices 0,1 / 4,5 / 0,2,4. On a four-wheeler the old indices
  // read wheels that do not exist; on an eight-wheeler they ignored half the machine.
  const meanFront = (hs[0] + hs[1]) / 2,
    meanRear = (hs[hs.length - 2] + hs[hs.length - 1]) / 2;
  let sumR = 0,
    sumL = 0;
  for (let i = 0; i < hs.length; i += 2) {
    sumR += hs[i];
    sumL += hs[i + 1];
  }
  const half = hs.length / 2;
  const meanRight = sumR / half,
    meanLeft = sumL / half;
  // slope-aware driving: gravity along the grade in the travel direction (uphill drags,
  // downhill assists), clamped so a steep grade is felt but never stalls (grounded only)
  let slopeA = (meanFront - meanRear) / 16;
  if (slopeA > 0.55) slopeA = 0.55;
  else if (slopeA < -0.55) slopeA = -0.55;
  if (!buggy.air && !shipLock) {
    const slopeAcc = -GSLOPE * (walker ? 0.35 : 1) * slopeA; // strides shrug off grades
    buggy.vx += chh * slopeAcc * dt;
    buggy.vy += shh * slopeAcc * dt;
    // ── auto-hop: moving toward a DEEP gap or hazard fires a booster hop SCALED
    //    TO CLEAR IT (planGapHop: the closed-loop replacement for the fixed-impulse
    //    probe, which measured depth to decide and then fired blind -- rivers
    //    crossed at an angle grazed into the lava by fractions of a unit). BOTH
    //    ground forms hop; a gap the plan cannot clear fires nothing.
    //    SUPPRESSED on ICE: the sheet is flat — its fracture network lives in elevAt as cosmetic
    //    seams the machine bridges, not chasms it hops (mirrors the crest/drop-off iceAmt gate). ──
    if ((walker ? speed > 22 : speed > 26) && iceAmt === 0) {
      const plan = planGapHop(buggy.x, buggy.y, buggy.vx, buggy.vy, buggy.z, hopGround, hopHazard, {
        grav: GRAV,
        cap: walker ? HOP_CAP_WALKER : HOP_CAP_ROVER,
      });
      if (plan && (plan.vz || plan.hazard)) {
        // planned launch, or hazard blocked: either way the blind launches yield.
        // A DRY unclearable ledge leaves them live -- flying off a big cliff is
        // play; open-loop into lava is the bug.
        hopSeen = true;
        if (plan.vz) doJump(plan.vz);
      }
    }
  }
  // ── vertical motion: grounded the rover sticks to the surface + launches off a crest
  //    or a steep drop-off; airborne it arcs under gravity and lands with a jolt + squash
  //    (proto 2281-2371, rover path) ──
  let gz = roverGroundH(buggy.x, buggy.y);
  if (tempAmt > 0 && gz < WATER_FLOOR) gz = WATER_FLOOR; // buoyant: rest at the waterline
  // partial sink: the rover settles into lava (visibly submerged mid-body) but never fully
  // disappears, and releases as it crawls back onto solid ground (proto 2278-2280)
  if (lavaContact) buggy.lavaSink = Math.min(buggy.lavaSink + 28 * dt, 18);
  else buggy.lavaSink = Math.max(buggy.lavaSink - 40 * dt, 0);
  if (buggy.air) {
    // ── landing-assist booster (buggy + bot): descending near the ground, fire a
    //    retro-burn that eases the fall so touchdown is cushioned, not a slam. The
    //    closer + faster the descent, the harder the counter-thrust (it scales with
    //    both proximity and downward speed, capped). Feeds boostHeat so the visual
    //    plume + afterglow fire. Form-agnostic — works for the fold and the walker. ──
    const HALT_H = 22; // start braking within this height of the ground (world u)
    const ground = gz;
    const above = buggy.z - ground;
    if (!shipLock && buggy.vz < -6 && above < HALT_H && above > 0) {
      // proximity 0..1 (1 right at the ground) × how much we're overspeeding a soft
      // touchdown — pushes vz up toward a gentle landing speed rather than a slam.
      const prox = 1 - above / HALT_H;
      const SOFT_VZ = -7; // the descent speed we ease toward (a feather landing)
      const need = Math.max(0, -buggy.vz + SOFT_VZ); // how much downward speed to shed
      const brake = need * prox * Math.min(1, dt * 9); // eased upward correction
      buggy.vz += brake + GRAV * dt * prox; // also cancel gravity as we near the deck
      buggy.boostHeat = 1; // fire the retro plume + afterglow
    }
    buggy.vz -= GRAV * dt;
    buggy.z += buggy.vz * dt;
    if (buggy.z <= gz) {
      buggy.air = false;
      buggy.z = gz;
      const impact = -buggy.vz; // downward speed at touchdown (0 feather .. 30+ hard)
      if (walker && impact > 2) playMechLand(impact); // mech foot-slam (the rover uses its tyre-plant)
      if (buggy.rollBoost) {
        buggy.rollBoost = false;
        if (buggy.morph < 0.5) {
          // the fold lands ON ITS WHEELS: carried momentum kicks the rollout
          buggy.vx *= 1.18;
          buggy.vy *= 1.18;
        }
      }
      V.camBobV += Math.min(45, impact) * 0.22; // landing jolts the camera, not the sprite
      buggy.vz = 0;
      buggy.sq = -Math.min(0.26, 0.05 + impact * 0.0052); // squash scales with the hit
      const nLand = Math.min(22, 5 + Math.round(impact * 0.42)); // more debris on harder hits
      for (let d = 0; d < nLand; d++)
        dust.push({
          x: buggy.x + (Math.random() - 0.5) * 16,
          y: buggy.y + (Math.random() - 0.5) * 6,
          z: 0.5,
          vx: (Math.random() - 0.5) * 44,
          vy: (Math.random() - 0.5) * 30,
          vz: 6 + Math.random() * 16,
          life: 0.5 + Math.random() * 0.6,
          age: 0,
          r: 1 + (Math.random() < 0.4 ? 1 : 0),
          col: V.surf ? V.surf.dustCol : [200, 200, 200],
          ember: V.surf && V.surf.ember && Math.random() < 0.4,
          glint: V.surf && V.surf.glint && Math.random() < 0.4,
          seed: Math.random() * 6.28,
        });
    }
  } else {
    let climb = (gz - buggy.prevGz) / (dt > 1e-4 ? dt : 1e-4); // ground rise rate
    if (climb > 55)
      climb = 55; // clamp near-vertical edges so they don't rocket the rover
    else if (climb < -140) climb = -140;
    buggy.vz += (climb - buggy.vz) * Math.min(1, dt * 8); // vertical momentum lags the ground
    if (buggy.vz > 44) buggy.vz = 44;
    if (shipLock) {
      // ── FLIGHT (proto 2330-2350): hover above terrain/water, climbing with speed, with an
      //    idle bob. The flight floor GLIDES — rising quickly toward approaching high ground,
      //    sinking slowly past it — so the ship doesn't ride every crater bowl below. ──
      const rawFloor = tempAmt > 0 ? Math.max(gz, WATER_LVL) : gz;
      if (buggy.flightFloor == null) buggy.flightFloor = rawFloor;
      buggy.flightFloor +=
        (rawFloor - buggy.flightFloor) *
        Math.min(1, dt * (rawFloor > buggy.flightFloor ? 2.6 : 0.8));
      const floorZ = buggy.flightFloor;
      if (V.arrivalT != null) {
        // ── ARRIVAL: one continuous descending glide. The ship enters from offscreen (camera held
        //    on the spawn), the camera picks it up as it reaches frame centre, then it KEEPS FLYING
        //    forward while it descends -- no stop, no vertical drop. camZ follows buggy.z down, so the
        //    ground rises into frame through the oblique projection. ──
        V.arrivalT += dt;
        const g = Math.min(1, V.arrivalT / ARRIVAL_GLIDE);
        const ge = g * g * g * (g * (g * 6 - 15) + 10); // smootherstep
        // forward glide: fast on the run-in, decaying to 0 by touchdown so it hands to flight clean
        const spd = ARRIVAL_SPEED * (1 - ge);
        buggy.vx = spd;
        buggy.vy = 0;
        buggy.heading = 0; // face the glide direction (+x, entering from the left)
        buggy.x += spd * dt;
        buggy.y = V.arrivalColY;
        // descent: ease the altitude down over the glide, leveling into the hover at the end
        buggy.hoverZ = ARRIVAL_ALT + ((V.gasGiantMode ? GAS_CRUISE : 30) - ARRIVAL_ALT) * ge;
        const zTgt = floorZ + buggy.hoverZ;
        buggy.vz = dt > 0 ? Math.max(-220, (zTgt - buggy.z) / dt) : 0; // real descent velocity (retro pose)
        buggy.climbS += (-14 * (1 - ge) - buggy.climbS) * Math.min(1, dt * 4); // nose-trim on the way down
        buggy.z = zTgt;
        buggy.gearS += ((g > 0.7 ? 1 : 0) - buggy.gearS) * Math.min(1, dt * 2.5); // gear drops late
        if (V.arrivalT >= ARRIVAL_GLIDE) V.arrivalT = null;
      } else if (V.exitT != null) {
        // ── EXIT: the inverse of the arrival. From hover the ship powers up, pitches up, climbs, and
        //    flies out to the upper-right. camZ follows the fast climb (it lags, so the ship rises up
        //    the frame, the ground falls away, and the deck reappears) while the camera holds X (gated
        //    below) so the ship exits the right edge. The scene watches isExiting() fall, then fires
        //    the transition back to orbit. ──
        V.exitT += dt;
        const g = Math.min(1, V.exitT / EXIT_DUR);
        const ge = g * g * g * (g * (g * 6 - 15) + 10); // smootherstep
        const spd = ARRIVAL_SPEED * ge; // 0 -> fast (mirror of the arrival's fast -> 0)
        buggy.vx = spd;
        buggy.vy = 0;
        let dh = 0 - buggy.heading; // ease the facing to the exit direction (+x): the ship pivots to launch
        while (dh > Math.PI) dh -= 2 * Math.PI;
        while (dh < -Math.PI) dh += 2 * Math.PI;
        buggy.heading += dh * Math.min(1, dt * 6);
        buggy.x += spd * dt;
        buggy.hoverZ =
          (V.gasGiantMode ? GAS_CRUISE : 30) +
          (ARRIVAL_ALT - (V.gasGiantMode ? GAS_CRUISE : 30)) * ge; // climb: hover -> drop-in altitude
        const zTgt = floorZ + buggy.hoverZ;
        buggy.vz = dt > 0 ? Math.min(260, (zTgt - buggy.z) / dt) : 0; // climbing (positive vz)
        buggy.climbS += (14 * ge - buggy.climbS) * Math.min(1, dt * 4); // nose UP on the climb-out
        buggy.z = zTgt;
        // hand off the moment the ship clears the right edge (it has climbed + flown out of frame),
        // with the full duration as a fallback -- avoids a dead beat of empty surface after it leaves
        if ((V.BW > 0 && (buggy.x - cam.x) * V.ZVR > V.BW / 2 + 70) || V.exitT >= EXIT_DUR)
          V.exitT = null;
      } else {
        const hovTgt = V.gasGiantMode
          ? GAS_CRUISE + Math.min(30, speed * 0.18) // gas: cruise inside the cloud band
          : 30 + Math.min(45, speed * 0.28); // real altitude: ~30 idle, ~75 at cruise
        buggy.hoverZ += (hovTgt - buggy.hoverZ) * Math.min(1, dt * 2.2);
        const hovBob = Math.sin(V.nowT / 476) * 0.22 * Math.min(1, buggy.hoverZ);
        const zTgt = floorZ + buggy.hoverZ + hovBob;
        buggy.climbS =
          buggy.climbS + ((zTgt - buggy.z) * 0.045 - buggy.climbS) * Math.min(1, dt * 4);
        buggy.z += (zTgt - buggy.z) * Math.min(1, dt * 3.2);
        buggy.vz = 0;
      }
    } else {
      buggy.hoverZ = 0;
      buggy.flightFloor = null; // next takeoff starts from fresh ground
      buggy.z = gz - buggy.lavaSink; // grounded rest, sunk into lava when in contact
    }
    if (iceAmt === 0 && !walker && !shipLock && !hopSeen) {
      // crest: carried upward momentum outruns the ground falling away
      if (buggy.vz > 16 && buggy.vz > climb + 12) buggy.air = true;
      // or a steep drop-off at speed: fly off the lip and let gravity arc it in
      else if (climb < -30 && speed > 38) {
        buggy.air = true;
        buggy.vz = Math.max(buggy.vz, 0);
      }
    }
  }
  buggy.prevGz = gz;
  // ── ship trims: gear deploys below taxi speed; banking leans into the turn (proto 2405-2434).
  //    Bank keys on the stick's DIRECTION relative to heading (the sine of the stick-vs-heading
  //    angle: 0..1 regardless of drag distance), with saturating gain + a deadband — any
  //    deliberate turn slams to full bank and holds, straight flight is dead level. ──
  buggy.gearS += ((shipLock && speed > 8 ? 0 : 1) - buggy.gearS) * Math.min(1, dt * 3);
  let bankTgt = 0;
  if (V.arrivalT != null) {
    // banked while sweeping in, levels off into the straight glide over the first part of the arrival
    const be = Math.min(1, V.arrivalT / (ARRIVAL_GLIDE * 0.4));
    bankTgt = ARRIVAL_ENTRY_BANK * (1 - be * be * (3 - 2 * be));
  } else if (V.exitT != null) {
    // level climb-out: the heading ease orients the ship; no joystick bank during the exit
  } else if (shipLock) {
    const jm = Math.hypot(jx, jy);
    if (jm > 0.12) {
      const latDir = (-Math.sin(buggy.heading) * jx + Math.cos(buggy.heading) * jy) / jm;
      // sign: the lean reads inverted on device, so it's negated at the source (proto 2429)
      if (Math.abs(latDir) > 0.06) bankTgt = -Math.max(-0.6, Math.min(0.6, latDir * 3.2));
    }
  }
  buggy.bankS += (bankTgt - buggy.bankS) * Math.min(1, dt * 6);
  // ── jump boosters: ember jets on the ascent, RETRO-BURN braking near the ground (proto 2436-2462).
  //    Emitters ride the live walker joints (walkerPose, populated by the last render's buildWalker).
  //    The retro now also covers the landing-assist band (descending within the assist window) so the
  //    bot fires its JOINT boosters while a fall is being cushioned — the walker's half of the
  //    landing-assist (the rover fires its blue flame). ──
  const retroFire =
    walker && buggy.air && buggy.vz < -6 && buggy.z - gz < 22
      ? Math.min(1, (-buggy.vz - 4) / 16)
      : 0;
  const boostFire = walker && buggy.air && (buggy.vz > -4 || retroFire > 0);
  // the rover fires its blue flame on a hard launch (vz>8 = the render's ascendFlame) as well as
  // the landing-assist (set above). feed boostHeat from the ascent too so the booster SOUND tracks
  // the whole arc -- without this the rover is silent going up and only fires coming down, which
  // reads as inconsistent against the visible flame. (the walker's boostFire already covers both.)
  const roverLaunch = !walker && !shipLock && buggy.air && buggy.vz > 8;
  buggy.boostHeat = boostFire || roverLaunch ? 1 : Math.max(0, buggy.boostHeat - dt * 2.0);
  if (boostFire) {
    for (let bi = 0; bi < 2; bi++) {
      const em =
        Math.random() < 0.6
          ? walkerPose.feet[(Math.random() * 2) | 0]
          : walkerPose.fists[(Math.random() * 2) | 0];
      const br = roverRotate({ heading: buggy.heading, pitch: 0, roll: 0 }, em[0], em[1], 0);
      dust.push({
        x: buggy.x + br[0],
        y: buggy.y + br[1],
        z: Math.max(0.5, buggy.z - gz + em[2] - 1),
        vx: -buggy.vx * 0.08 + (Math.random() - 0.5) * 12,
        vy: -buggy.vy * 0.08 + (Math.random() - 0.5) * 9,
        vz: -24 - Math.random() * 12, // hard downward jet
        life: 0.28 + Math.random() * 0.22,
        age: 0,
        r: 1,
        col: [255, 176, 92],
        ember: true,
        glint: false,
        seed: Math.random() * 6.28,
      });
    }
    if (dust.length > 170) dust.splice(0, dust.length - 170);
  }
  // pitch/roll ease toward the terrain slope under the wheels; airborne they hold + level
  // off (×0.9) instead of chasing the ground below (proto 2468-2472)
  const tPitch = buggy.air ? buggy.pitch * 0.9 : (meanFront - meanRear) * PITCHG;
  const tRoll = buggy.air ? buggy.roll * 0.9 : (meanLeft - meanRight) * ROLLG;
  buggy.pitch += ((shipLock ? 0 : tPitch) - buggy.pitch) * Math.min(1, dt * (shipLock ? 4 : 10));
  buggy.roll += ((shipLock ? 0 : tRoll) - buggy.roll) * Math.min(1, dt * (shipLock ? 4 : 10));
  // per-wheel suspension: compression vs the tilted plane grounded; the wheels droop in air
  // (proto 2473-2478)
  for (let i = 0; i < WOFF.length; i++) {
    const res = buggy.air
      ? -DROOP
      : hs[i] - gz - (WOFF[i][0] * Math.sin(buggy.pitch) + WOFF[i][1] * Math.sin(buggy.roll));
    if (buggy.susp[i] == null) buggy.susp[i] = 0; // a claimed machine may carry more wheels
    buggy.susp[i] += (res - buggy.susp[i]) * Math.min(1, dt * 14);
  }
  // pitchOut reads the PRIOR frame's accPitch (updated just below) + the idle bob (proto 2479-2482)
  buggy.pitchOut =
    buggy.pitch + buggy.accPitch + Math.sin(V.nowT * 0.022) * 0.018 * Math.min(1, speed / 55);
  buggy.sq += (0 - buggy.sq) * Math.min(1, dt * 9);
  buggy.wheelRot += (speed * dt) / 4;
  // camera height eases to the ground (proto 2485)
  V.camZ += ((shipLock ? buggy.z : gz) - V.camZ) * Math.min(1, dt * (shipLock ? 2.4 : 5));
  // weight transfer: smoothed accel -> accPitch, consumed by pitchOut next frame (proto 2487-2490)
  const dSp = (speed - buggy.prevSpeed) / (dt > 1e-4 ? dt : 1e-4);
  buggy.accSm += (dSp - buggy.accSm) * Math.min(1, dt * 6);
  const accPitchT = Math.max(-0.06, Math.min(0.06, buggy.accSm * 0.00035));
  buggy.accPitch += (accPitchT - buggy.accPitch) * Math.min(1, dt * 7);
  // lean into turns -> the roll the sprite reads (proto 2491-2498)
  let dH = buggy.heading - buggy.prevHeading;
  if (dH > Math.PI) dH -= 2 * Math.PI;
  else if (dH < -Math.PI) dH += 2 * Math.PI;
  buggy.prevHeading = buggy.heading;
  const turnRate = dH / (dt > 1e-4 ? dt : 1e-4);
  const leanT = Math.max(-0.07, Math.min(0.07, -turnRate * Math.min(1, speed / MAX) * 0.6));
  buggy.turnRoll += (leanT - buggy.turnRoll) * Math.min(1, dt * 7);
  buggy.rollOut = buggy.roll + buggy.turnRoll;
  // camera bob spring back to rest (kicked by the touchdown impact above; proto 2499-2500)
  V.camBobV += (-V.camBob * 55 - V.camBobV * 8) * dt;
  V.camBob += V.camBobV * dt;
  // ── ENCOUNTERS: only the grounded WALKER form fights (not the rover, not in flight). Driving
  //    the walker into an idle zone seals it into an arena (one fight at a time); walkable rejects
  //    water + cliff faces so a zone never centers off-map. The wave spawn + HP land with the next
  //    slice — here the arena seals, the camera reframes, and the wall contains you. (proto 2722-2742) ──
  // ONE truth of "the walker" (surfaceWorld's isGroundedWalker): the encounter
  // seal and the extraction prompt/begin read the same predicate, so the forms
  // that engage zones cannot drift apart (Mac, 2026-07-23).
  const canFight = isGroundedWalker();
  // the AIM RAISE: the heavy-bolt cannon levels from the low ready as a fight seals, drops back
  // after — the bench's aim dial, driven live (proto 2727)
  V.gunAim +=
    ((V.arena && V.playerWeapon === 'heavybolt' ? 1 : 0) - V.gunAim) * Math.min(1, dt * 6);
  if (canFight && !V.arena) {
    const walkable = (x, y) => {
      const z = elevAt(x, y);
      if (tempAmt > 0 && z < WATER_LVL + 2) return false;
      const gx = elevAt(x + 6, y) - elevAt(x - 6, y);
      const gy = elevAt(x, y + 6) - elevAt(x, y - 6);
      return Math.hypot(gx, gy) < 10;
    };
    const near = zonesNear(buggy.x, buggy.y, ZONE_CELL, SEED, walkable, 1);
    const sealed = zoneRt.tryEnter(buggy.x, buggy.y, near);
    if (sealed) {
      V.arena = {
        x: sealed.x,
        y: sealed.y,
        radius: sealed.radius,
        key: sealed.key,
        sealT: 0,
        wave: sealed.wave,
      };
      setCombatActive(true); // pre-warm the enemy audio bus as the fight seals
      startCombatMusic(); // the driving combat loop takes over...
      stopMusic(); // ...and the calm surface music yields to it
      V.arenaPlayerHP = V.arenaPlayerHPMax; // every encounter starts at full (the POOL only -- the barrier never refills)
      V.camShakeAmp = Math.min(4, V.camShakeAmp + 2.2); // the seal SLAMS in
      // spawn the wave on a ring inside the wall. The wave splits MELEE (slammers that walk
      // in, root, and crash a growing-circle SLAM at your spot) and RANGED Lancers (STATIONARY
      // turrets that root where they spawn and fire a charged 3-round volley down a locked aim-lane).
      // Roughly 1 in 3 is a Lancer. (proto 2821-2846)
      enemies.length = 0;
      for (let n = 0; n < sealed.wave; n++) {
        const a = (n / sealed.wave) * 6.283 + hash(sealed.ci, sealed.cj, n) * 0.6;
        const rr = sealed.radius * (0.45 + 0.4 * hash(sealed.cj, sealed.ci, n + 7));
        const ex = sealed.x + Math.cos(a) * rr;
        const ey = sealed.y + Math.sin(a) * rr;
        const ranged = hash(sealed.ci, sealed.cj, n + 13) < 0.34;
        spawnArenaEnemy(ex, ey, sealed.x, sealed.y, ranged);
      }
    }
  }
  if (V.arena) {
    V.arena.sealT += dt; // advance the seal-ring snap-in
    // ── DEFEAT: HP hit 0. The whole DOWNED beat freezes the fight (a slow, red-washed pause), then
    //    the encounter releases — the seal breaks, enemies disperse, HP refills, and the zone is
    //    marked done so the respawn can't instantly re-seal into a death loop. A sandbox knockout,
    //    not a run-end. (proto 2791-2812; render() / rAF tail → an early return from updateMorph —
    //    renderSurface still draws the frozen, washed frame.) ──
    if (V.defeatT > 0) {
      V.defeatT -= V.dtReal;
      if (V.defeatFlash > 0) V.defeatFlash -= V.dtReal;
      if (V.defeatT <= 0) {
        zoneRt.clearActive();
        // a knockout ABANDONS the extractor where it stands, keeping whatever it
        // already pulled: going down costs the seam and the machine, not the units
        // already earned
        V.extractor = null;
        drops.length = 0; // a knockout loses the unswept loot -- defeat banks nothing
        V.arena = null;
        setCombatActive(false); // fight lost -- cut any ringing enemy voices
        stopCombatMusic(); // the fight is over (a knockout, not a run-end)...
        startMusic(false); // ...so the calm surface music resumes (the same planet)
        enemies.length = 0;
        V.playerAtk = null;
        V.comboActive = false;
        V.arenaPlayerHP = V.arenaPlayerHPMax;
      }
      return;
    }
    // the HARD WALL: clamp the player inside every frame the seal holds, and on contact kill the
    // inward velocity component so they slide along the wall instead of jittering into it (proto 3448)
    const pcf = confineToArena(buggy.x, buggy.y, V.arena.x, V.arena.y, V.arena.radius, 2.5);
    if (pcf.hit) {
      buggy.x = pcf.x;
      buggy.y = pcf.y;
      // flash the wall at the contact arc -- it is what makes a boundary feel like
      // a surface rather than a drawing
      V.wallStrike = 1;
      V.wallStrikeAng = Math.atan2((buggy.y - V.arena.y) * V.T_CT, buggy.x - V.arena.x);
      const vn = buggy.vx * -pcf.nx + buggy.vy * -pcf.ny;
      if (vn > 0) {
        buggy.vx -= -pcf.nx * vn;
        buggy.vy -= -pcf.ny * vn;
      }
    }
    // ── ENEMY AI: grounded slime hoppers + telegraph attackers. The dead/launched pinball
    //    branches and the player STOP-TO-ATTACK both fire only off a hit, so they land with the
    //    player-attack slice; here the live wave chases, hops, telegraphs a lunge, and bites your
    //    HP. GRAV is the local hop/launch gravity (stronger than the rover's). (proto 2813-3050) ──
    const GRAV = 150; // hop / launch gravity (world u/s^2)
    const PINBALL_DRAG = 1.7; // launched-body air drag (the pinball bleeds speed each second)
    let alive = 0; // living enemies this frame — wave clears at 0
    for (const e of enemies) {
      if (e.hitT > 0) e.hitT -= dt;
      if (e.hitCd > 0) e.hitCd -= dt;
      if (e.dead) {
        e.deadT += dt;
        // a corpse still rides out its launch (bodies fly when killed mid-smash)
        if (e.launched > 0) {
          e.launched -= dt;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.z = Math.max(0, e.z + e.vz * dt);
          e.vz -= GRAV * dt;
          e.vx *= Math.exp(-dt * PINBALL_DRAG);
          e.vy *= Math.exp(-dt * PINBALL_DRAG);
          const bo = bounceInArena(
            e.x,
            e.y,
            e.vx,
            e.vy,
            V.arena.x,
            V.arena.y,
            V.arena.radius,
            0.55,
            ENEMY_R,
          );
          if (bo.hit) {
            e.x = bo.x;
            e.y = bo.y;
            e.vx = bo.vx;
            e.vy = bo.vy;
          }
          e.heading += dt * 11;
          if (e.z <= 0 && Math.hypot(e.vx, e.vy) < 9) e.launched = 0; // settled
        }
        // the fade only runs AFTER the body has landed, so a launched corpse stays fully
        // visible through its whole pinball arc
        if (e.launched <= 0) e.fadeT = (e.fadeT || 0) + dt;
        continue;
      }
      alive++;
      // ── WHAT THE WAVE IS AFTER ────────────────────────────────────────────
      // In an ENCOUNTER they come for you. In an EXTRACTION they come for the
      // MACHINE, and that inverts the whole beat: defending stops being a
      // survival problem and becomes a POSITION one. You are not staying alive,
      // you are keeping them off something that cannot move. Standing in the
      // wrong place is the mistake, not being slow.
      const tgtX = extractionTargetX(),
        tgtY = extractionTargetY();
      const dx = tgtX - e.x,
        dy = tgtY - e.y;
      const d = Math.hypot(dx, dy) || 1e-4;

      // PINBALL: while launched, physics owns the body. It arcs up, drags out, bounces off the
      // wall, and slams other enemies it crosses (the smash chain). (proto 2864-2932; the bounce
      // sparks land with the combat-FX slice.)
      if (e.launched > 0) {
        e.launched -= dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.z += e.vz * dt;
        e.vz -= GRAV * dt;
        if (e.z < 0) {
          e.z = 0;
          e.vz = 0;
        }
        e.vx *= Math.exp(-dt * PINBALL_DRAG);
        e.vy *= Math.exp(-dt * PINBALL_DRAG);
        const bo = bounceInArena(
          e.x,
          e.y,
          e.vx,
          e.vy,
          V.arena.x,
          V.arena.y,
          V.arena.radius,
          0.6,
          ENEMY_R,
        );
        if (bo.hit) {
          e.x = bo.x;
          e.y = bo.y;
          e.vx = bo.vx;
          e.vy = bo.vy;
          e.z = Math.max(e.z, 3);
          V.camShakeAmp = Math.min(4, V.camShakeAmp + 0.6);
          const wsx = projX(e.x),
            wsy = projY(e.y, elevAt(e.x, e.y));
          for (let k = 0; k < 4; k++)
            sparks.push({
              x: wsx,
              y: wsy - e.z * V.ZVR,
              vx: (Math.random() - 0.5) * 90,
              vy: -30 - Math.random() * 50,
              life: 0.2 + Math.random() * 0.15,
              c: '125,232,243',
              sz: 2,
            });
        }
        // momentum transfer: a flying body bowls into others (the pinball chain)
        for (const o of enemies) {
          if (o === e || o.dead || o.launched > 0) continue;
          const ox = o.x - e.x,
            oy = o.y - e.y;
          if (Math.hypot(ox, oy) < ENEMY_R * 2.2) {
            const on = Math.hypot(ox, oy) || 1;
            o.hp -= 8;
            o.hitT = 0.15;
            enemyHit(panFromScreenX(projX(o.x), V.BW), 0.8); // a flung body crunched another
            // ranged Lancers hold their ground: the chain damages but only LAUNCHES them on a
            // kill; melee bodies always join the pinball chain
            if (o.kind !== 'ranged' || o.hp <= 0) {
              o.vx += (ox / on) * 90 + e.vx * 0.4;
              o.vy += (oy / on) * 90 + e.vy * 0.4;
              o.launched = 0.7;
              o.vz = 28;
            }
            e.vx *= 0.6;
            e.vy *= 0.6;
            if (o.hp <= 0 && !o.dead) {
              killEnemy(o);
            }
          }
        }
        e.heading += dt * 11; // tumble through the air
        if (e.z <= 0 && Math.hypot(e.vx, e.vy) < 9) e.launched = 0; // settle -> AI resumes
        continue;
      }

      // ── grounded AI ──
      let mvx = 0,
        mvy = 0;
      if (e.kind === 'melee') {
        // MELEE morph: walk toward the player, then root and rear up the
        // greatsword booster-slam (seq 2) over a growing red circle at your spot.
        // Step off the circle before the crash. Hit = the slam's strike frame. (proto 3009)
        if (e.slamT > 0) {
          e.slamT -= dt; // WIND-UP: rooted (slow telegraph lead, then the rocket-up)
          if (e.slamT <= 0) {
            // CRASH: the seq-2 strike frame lands -- a heavy, weighty hit.
            // During an extraction the slam is aimed at the MACHINE, so it eats
            // the damage instead of the player. That is the whole trade: you can
            // stand clear and watch it get chewed, or get in the way.
            const exTgt = V.extractor && V.extractor.state !== 'falling' ? V.extractor : null;
            if (exTgt) {
              const md = Math.hypot(e.slamX - exTgt.x, e.slamY - exTgt.y);
              if (md < SLAM_R && V.smashFlash <= 0) {
                exTgt.hp = Math.max(0, exTgt.hp - 14);
                V.camShakeAmp = Math.min(4, V.camShakeAmp + 1.6);
                floaters.push({
                  x: exTgt.x,
                  y: exTgt.y,
                  z: 18,
                  vy: -34,
                  life: 0.7,
                  age: 0,
                  // `text`, not `txt` -- drawFloater reads f.text. Found by the
                  // seam scanner in [[Codebase Audit 2026-07-24h]], the SECOND
                  // instance of the same key mismatch: the extractor's damage
                  // number has been drawing "undefined" over the machine while
                  // the player's own slam number twenty lines below reads fine.
                  text: '14',
                  c: '247,179,77',
                });
                if (exTgt.hp <= 0) {
                  // the machine is destroyed: the seam is abandoned, but every unit
                  // already pulled is kept -- a survived wave is what pays
                  V.extractor = null;
                  releaseArena();
                }
              }
            }
            const sd = Math.hypot(e.slamX - buggy.x, e.slamY - buggy.y);
            if (sd < SLAM_R && V.smashFlash <= 0) {
              hitPlayerMorph(18); // a big bite -- it's a SLAM (barrier first)
              const kd = Math.max(5, sd);
              buggy.vx += ((buggy.x - e.slamX) / kd) * 175; // shoved back by the impact
              buggy.vy += ((buggy.y - e.slamY) / kd) * 175;
              floaters.push({
                x: buggy.x,
                y: buggy.y,
                z: 20,
                vy: 30,
                age: 0,
                life: 0.8,
                text: '18',
                c: '255,80,64',
                big: true,
              });
              V.playerHitFlash = 0.25; // a sharp red edge-pulse: you took the slam
              playerHit(); // the slam connected
              V.camShakeAmp = Math.min(8, V.camShakeAmp + 2.5); // a connect kicks harder
            }
            V.hitstopT = Math.max(V.hitstopT, hitstopFor(_slamStep)); // the impact FREEZE (weight)
            V.camShakeAmp = Math.min(7, V.camShakeAmp + 4.2); // a heavy jolt
            spawnEventMarker(e.slamX, e.slamY, '255,75,55', 1.0, SLAM_R + 3); // impact shock
            e.slamRec = SLAM_REC; // the crash-through + settle tail
            e.hitCd = 1.7;
          }
        } else if (e.slamRec > 0) {
          e.slamRec -= dt; // RECOVERY: the crash + settle plays out, still rooted
        } else if (e.z > 0 || e.vz > 0) {
          // airborne: a knockback / launch arc plays out (no longer a locomotion hop)
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.z += e.vz * dt;
          e.vz -= GRAV * dt;
          if (e.z <= 0) {
            e.z = 0;
            e.vz = 0;
            e.vx = 0;
            e.vy = 0;
          }
        } else if (d < 16 && e.hitCd <= 0) {
          // close in -> commit the slam centered on the player's spot (you must run clear)
          e.slamT = SLAM_TOTAL;
          enemyAttack(panFromScreenX(projX(e.x), V.BW)); // the slam wind-up
          e.slamX = buggy.x;
          e.slamY = buggy.y;
          e.hitCd = 1.7;
          spawnEventMarker(buggy.x, buggy.y, '255,70,60', 0.7, 30); // INCOMING beacon
        } else {
          // walk straight in on the ground until slam range (no more booster-hop)
          mvx = (dx / d) * MELEE_WALK;
          mvy = (dy / d) * MELEE_WALK;
        }
      } else if (e.kind === 'ranged') {
        // RANGED Lancer: STATIONARY turret. Roots where it spawned, charges the bore, fires a
        // 3-round volley down a LOCKED aim-lane at your spot, reloads in place, repeats. It never
        // repositions -- only the bore tracks you. (proto 3078)
        if (e.muzzleT > 0) e.muzzleT -= dt;
        if (e.chargeT > 0) {
          e.chargeT -= dt; // CHARGE: the bore winds up (telegraph)
          if (e.chargeT <= 0) {
            e.shotsLeft = 3; // volley begins
            e.fireT = 0;
          }
        } else if (e.shotsLeft > 0) {
          e.fireT -= dt; // FIRING: one round per gap, straight down the locked lane
          if (e.fireT <= 0) {
            const ox = e.x + e.aimX * 8, // leave the bore along the telegraphed lane
              oy = e.y + e.aimY * 8,
              oz = 9;
            enemyBolts.push({ ...spawnBolt(ox, oy, e.aimX, e.aimY, LANCER_BOLT), z: oz });
            e.muzzleT = 0.09; // muzzle flash hang
            enemyFire(panFromScreenX(projX(e.x), V.BW)); // the blaster report
            e.shotsLeft -= 1;
            e.fireT = 0.16; // gap between rounds
            if (e.shotsLeft <= 0) e.volleyCd = 1.7 + Math.random() * 0.6; // reload
          }
        } else if (e.volleyCd > 0) {
          e.volleyCd -= dt; // RELOADING in place -- the Lancer holds its ground, no kite
        } else {
          // reloaded: LOCK the aim lane onto your spot, then charge the next volley
          const ld = Math.hypot(dx, dy) || 1;
          e.aimX = dx / ld;
          e.aimY = dy / ld;
          e.chargeT = LANCER_CHARGE;
          enemyCharge(panFromScreenX(projX(e.x), V.BW)); // the bore spool-up telegraph
          spawnEventMarker(e.x, e.y, '255,150,60', 0.6, 12); // charge ignition at the bore
        }
      }
      // separation so a grounded pack fans out instead of stacking. Ranged Lancers are EXCLUDED
      // -- they hold their ground; other enemies still avoid them via their own separation.
      if (e.z <= 0.5 && e.kind !== 'ranged') {
        for (const o of enemies) {
          if (o === e || o.dead) continue;
          const ox = e.x - o.x,
            oy = e.y - o.y;
          const od = Math.hypot(ox, oy);
          if (od > 1e-4 && od < ENEMY_R * 2.4) {
            mvx += (ox / od) * (ENEMY_R * 2.4 - od) * 6;
            mvy += (oy / od) * (ENEMY_R * 2.4 - od) * 6;
          }
        }
        e.vx += (mvx - e.vx) * Math.min(1, dt * 8);
        e.vy += (mvy - e.vy) * Math.min(1, dt * 8);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      }
      const cf = confineToArena(e.x, e.y, V.arena.x, V.arena.y, V.arena.radius, ENEMY_R);
      e.x = cf.x;
      e.y = cf.y;
      const sp = Math.hypot(e.vx, e.vy);
      if (e.kind === 'ranged')
        e.heading = Math.atan2(dy, dx); // the Lancer keeps the bore on you
      else if (sp > 1) e.heading = Math.atan2(e.vy, e.vx);
      else e.heading = Math.atan2(dy, dx); // face the player when still
      e.walkPh += (Math.max(sp, e.z > 0 ? 30 : 0) / 30) * dt * 9;
    }
    // HP gone → go DOWN (the freeze + release is handled at the top of the arena block next frame)
    if (V.arenaPlayerHP <= 0 && V.defeatT <= 0) {
      V.defeatT = 1.4;
      V.defeatFlash = 0.6;
      V.hitstopT = 0.25;
      V.camShakeAmp = 4;
    }
    // ── STOP-TO-ATTACK: the player attacks only while STOPPED with an enemy in reach; the
    //    committed combo string runs off comboT (reset the instant you move). The string holds
    //    through a brief target gap (GRACE) so the finisher fires. (proto 3060-3280; the launch +
    //    pinball, the heavy-bolt gun, the coup-de-grace, and the hit FX land in the following
    //    sub-slices — so every fired step here is a greatsword blade strike) ──
    const pSpeed = Math.hypot(buggy.vx, buggy.vy);
    const commanding = joy.x !== 0 || joy.y !== 0;
    const stopped = pSpeed < STOP_SPEED && !commanding;
    let nearestE = null,
      nearD = 1e9;
    for (const e of enemies) {
      if (e.dead || e.launched > 0) continue;
      const dd = (e.x - buggy.x) ** 2 + (e.y - buggy.y) ** 2;
      if (dd < nearD) {
        nearD = dd;
        nearestE = e;
      }
    }
    const reachMax = comboReach(V.PLAYER_COMBO);
    const inReach = nearestE && Math.sqrt(nearD) < reachMax;
    const holdString = holdsString({
      stopped,
      blocked: V.smashFlash > 0, // the coup-de-grace flash blocks the string
      inReach: !!inReach,
      active: V.comboActive,
      graceT: V.comboGraceT,
      grace: V.PLAYER_COMBO.grace,
    });
    if (holdString) {
      if (!V.comboActive) {
        V.comboActive = true;
        V.comboT = 0;
        V.comboPrevT = 0;
        V.comboGraceT = 0;
      }
      V.comboGraceT = inReach ? 0 : V.comboGraceT + dt;
      V.comboPrevT = V.comboT;
      V.comboT += dt;
      const animNow = comboAnim(V.PLAYER_COMBO, V.comboT);
      if (nearestE) {
        // aim the string at the nearest enemy; turn the body that way
        V.combatFace = Math.atan2(nearestE.y - buggy.y, nearestE.x - buggy.x);
        // the CANNON tracks its mark fast (the bore must be ON target by the shot frame); the
        // sword keeps the weightier body turn
        buggy.heading = turnToward(
          buggy.heading,
          V.combatFace,
          V.playerWeapon === 'heavybolt' ? 30 : 12,
          dt,
        );
        // STEP-IN: a real stride toward the target through the wind-up (a position nudge, not
        // velocity, so the stop check stays true; the arena wall clamp still contains it)
        const w = animNow.step;
        if (!animNow.idle) {
          const adv = stepInAdvance(w, animNow.at, Math.sqrt(nearD), dt);
          if (adv > 0) {
            const lnx = buggy.x + Math.cos(V.combatFace) * adv;
            const lny = buggy.y + Math.sin(V.combatFace) * adv;
            if (!inDeepWater(lnx, buggy.y)) buggy.x = lnx; // do not lunge into deep ocean
            if (!inDeepWater(buggy.x, lny)) buggy.y = lny;
          }
        }
      }
      // resolve strikes whose contact instant crossed this frame (the instants sit on the
      // animation impact frames). every fired step is a blade strike (greatsword only here).
      const fired = strikesInWindow(V.PLAYER_COMBO, V.comboPrevT, V.comboT);
      const wpnMul = weaponDmgMulFor(
        { weapons: V.weaponGrades, weaponPlus: V.weaponPlus },
        V.playerWeapon,
      );
      for (const raw of fired) {
        // ONE wrap scales every consumer of the step -- the blade strike, the
        // slug bolt, the mortar shell, and the damage floater all read w.dmg
        // (Grade Arc S3: damage = base x (grade% + 2 x plus) / 100).
        const w = { ...raw, dmg: Math.round(raw.dmg * wpnMul) };
        if (w.gun) {
          // ── HEAVY BOLT shot frame (the damage instant IS the muzzle frame). The mortar LOBS a
          //    ballistic shell; the SLUG fires a flat bolt. ──
          V.muzzleFlashT = w.lob ? 0.13 : 0.09;
          weaponSwing('gun', w.lob); // the muzzle report + the duck
          // recoil: the cannon answers — the camera kicks BACK along the bore, harder on the mortar
          const rk = w.lob ? 4.2 : 2.6;
          V.camKickX -= Math.cos(V.combatFace) * rk;
          V.camKickY -= Math.sin(V.combatFace) * rk * 0.6 + (w.lob ? 1.2 : 0.5);
          V.camShakeAmp = Math.min(4, V.camShakeAmp + (w.lob ? 2.4 : 1.1));
          // shell eject off the receiver (screen-space brass)
          if (V.muzzleScreen) {
            sparks.push({
              x: V.muzzleScreen.recv[0],
              y: V.muzzleScreen.recv[1],
              vx: -Math.cos(V.combatFace) * 50 + (Math.random() - 0.5) * 40,
              vy: -55 - Math.random() * 45,
              life: 0.3 + Math.random() * 0.2,
              c: '255,214,130',
              sz: 2,
            });
          }
          if (w.lob) {
            // THE MORTAR LOBS: a ballistic shell solved to land on the nearest mark in ~0.9s —
            // the blast does the damage work
            let tx = buggy.x + Math.cos(V.combatFace) * 60,
              ty = buggy.y + Math.sin(V.combatFace) * 60;
            if (nearestE) {
              tx = nearestE.x;
              ty = nearestE.y;
            }
            const T = 0.9,
              GZ = 46;
            // the shell leaves the BORE MOUTH, not the chest
            const sx0 = V.hbMuzzleW ? V.hbMuzzleW[0] : buggy.x,
              sy0 = V.hbMuzzleW ? V.hbMuzzleW[1] : buggy.y,
              sz0 = V.hbMuzzleW ? V.hbMuzzleW[2] : 9;
            lobShells.push({
              x: sx0,
              y: sy0,
              z: sz0,
              vx: (tx - sx0) / T,
              vy: (ty - sy0) / T,
              vz: (0 - sz0 + 0.5 * GZ * T * T) / T,
              dmg: w.dmg,
            });
            V.hitstopT = 0.06; // the launch beat; the LANDING carries the big stop
            continue;
          }
          // THE SLUG fires a LONG BOLT from the bore mouth down the barrel line, with a simple
          // lead so a hopping mark meets it
          const ox = V.hbMuzzleW ? V.hbMuzzleW[0] : buggy.x,
            oy = V.hbMuzzleW ? V.hbMuzzleW[1] : buggy.y,
            oz = V.hbMuzzleW ? V.hbMuzzleW[2] : 9;
          let mark = null,
            md = 1e9;
          for (const e of enemies) {
            if (e.dead || e.launched > 0) continue;
            const ex = e.x - ox,
              ey = e.y - oy;
            if (!inStrikeCone(ex, ey, w.range, buggy.heading, w.arc)) continue;
            const dd = ex * ex + ey * ey;
            if (dd < md) {
              md = dd;
              mark = e;
            }
          }
          let dx = Math.cos(buggy.heading),
            dy = Math.sin(buggy.heading);
          if (mark) {
            const tof = Math.sqrt(md) / BOLT_SPEED;
            const ax = mark.x + mark.vx * tof - ox,
              ay = mark.y + mark.vy * tof - oy;
            const al = Math.hypot(ax, ay) || 1;
            dx = ax / al;
            dy = ay / al;
          }
          bolts.push({ ...spawnBolt(ox, oy, dx, dy, w), z: oz });
          continue;
        }
        let hitAny = false;
        weaponSwing('melee', w.heavy); // the swing whoosh + the duck
        // the SWING arc swipe (one per strike, in the aim direction)
        slashes.push({
          x: buggy.x,
          y: buggy.y,
          face: V.combatFace,
          arc: Math.min(Math.PI, w.arc),
          range: w.range + ENEMY_R,
          age: 0,
          life: w.heavy ? 0.26 : 0.16,
          heavy: w.heavy,
        });
        for (const e of enemies) {
          if (e.dead || e.launched > 0) continue;
          const ex = e.x - buggy.x,
            ey = e.y - buggy.y;
          // hit reach = w.range + ENEMY_R so the blade tip (w.range) contacts the enemy's near
          // edge -- matches the aim ring (~2086) + the swing visual (~4204) + comboReach engage;
          // the old bare-range-vs-center test left a 6u dead shell where an in-ring enemy was
          // slashed-at but never hit (the "in range but no hit" + non-registration whiffs).
          if (!inStrikeCone(ex, ey, w.range + ENEMY_R, V.combatFace, w.arc)) continue;
          hitAny = true;
          const dd = Math.hypot(ex, ey) || 1;
          const nx = ex / dd,
            ny = ey / dd;
          applyHit(e, w, nx, ny, MELEE_HIT_FLASH, true);
          enemyHit(panFromScreenX(projX(e.x), V.BW), w.heavy ? 1.4 : 1, 'plasma');
          // DAMAGE NUMBER: pops off the enemy, bigger + gold on the finisher
          floaters.push({
            x: e.x,
            y: e.y,
            z: e.z + 14,
            vy: 34,
            age: 0,
            life: 0.7,
            text: '' + w.dmg,
            c: w.heavy ? '255,214,90' : '244,255,255',
            big: w.heavy,
          });
          if (e.hp <= 0 && !e.dead) {
            killEnemy(e);
            // pinball launch on ANY kill; survivors -- including the finisher's -- hold position
            e.launched = 1.3;
            e.vz = 64;
          }
          // hit sparks fly along the cut — more + white-hot on the finisher
          const hsx = projX(e.x),
            hsy = projY(e.y, elevAt(e.x, e.y));
          for (let k = 0; k < (w.heavy ? 7 : 3); k++)
            sparks.push({
              x: hsx,
              y: hsy - e.z * V.ZVR,
              vx: nx * (60 + Math.random() * 80) + (Math.random() - 0.5) * 40,
              vy: ny * 40 - 40 - Math.random() * 50,
              life: 0.22 + Math.random() * 0.18,
              c: w.heavy ? '255,244,214' : '125,232,243',
              sz: w.heavy ? 3 : 2,
            });
        }
        if (hitAny) {
          // CONTACT FEEL: every hit stops the world (the blade BITES, scaled per beat) and kicks
          // the camera ALONG the cut
          V.hitstopT = hitstopFor(w);
          const kick = w.heavy ? 5 : 2.2;
          V.camKickX += Math.cos(V.combatFace) * kick;
          V.camKickY += Math.sin(V.combatFace) * kick * 0.6;
          V.camShakeAmp = Math.min(4, V.camShakeAmp + (w.heavy ? 1.6 : 0.4));
          if (w.heavy) V.slamFlash = 0.12;
        }
      }
    } else {
      V.comboActive = false;
      V.comboT = 0;
      V.comboPrevT = 0;
      V.comboGraceT = 0;
    }
    // ── BOLTS in flight: fast straight rounds at bore height. updateBolts is the one source of
    //    truth for the damage + knock; the kill and the BITE (hitstop) stay scene-side. (proto
    //    3289-3325; the impact flash + the fizzle pops are deferred to the gun-flourish sub-slice.) ──
    const boltRes = updateBolts(bolts, dt, enemies, (e) => e.launched > 0, true);
    for (const { bolt: bo, target: hit } of boltRes.impacts) {
      enemyHit(panFromScreenX(projX(hit.x), V.BW), 1, 'bolt'); // a slug connected
      // DAMAGE NUMBER off the struck enemy
      floaters.push({
        x: hit.x,
        y: hit.y,
        z: hit.z + 14,
        vy: 34,
        age: 0,
        life: 0.7,
        text: '' + bo.dmg,
        c: '255,176,84',
        big: false,
      });
      if (hit.hp <= 0 && !hit.dead) {
        killEnemy(hit);
        // pinball launch on a lethal round (the killing hit imparted the knock)
        hit.launched = 1.3;
        hit.vz = 64;
      }
      // impact sparks spray along the bolt's line
      const hsx = projX(hit.x),
        hsy = projY(hit.y, elevAt(hit.x, hit.y));
      for (let k = 0; k < 4; k++)
        sparks.push({
          x: hsx,
          y: hsy - hit.z * V.ZVR,
          vx: bo.dx * (70 + Math.random() * 70) + (Math.random() - 0.5) * 40,
          vy: bo.dy * 40 - 45 - Math.random() * 50,
          life: 0.22 + Math.random() * 0.16,
          c: '255,176,84',
          sz: 2,
        });
      impactFlashes.push({ x: hit.x, y: hit.y, z: hit.z + 9, age: 0, life: 0.12 });
      V.hitstopT = Math.max(V.hitstopT, 0.05);
    }
    for (const fz of boltRes.fizzles)
      impactFlashes.push({ x: fz.x, y: fz.y, z: 6, age: 0, life: 0.08 });
    // ── LANCER BOLTS in flight: the enemy's rounds, aimed at YOU. Same law, with a player-shaped
    //    target adapter (HP is a scalar here). Impact = damage + knock + the sharp get-hit pulse;
    //    rounds that leave the ring are dropped. (proto 3445) ──
    const pTarget = {
      x: buggy.x,
      y: buggy.y,
      // the adapter carries the COMBINED pool (barrier + hp) so a bolt's
      // subtraction inside updateBolts is re-routed shield-first below
      hp: V.arenaPlayerShield + V.arenaPlayerHP,
      vx: buggy.vx,
      vy: buggy.vy,
      hitT: 0,
      dead: V.arenaPlayerHP <= 0,
    };
    const eBoltRes = updateBolts(enemyBolts, dt, [pTarget], null);
    {
      const taken = V.arenaPlayerShield + V.arenaPlayerHP - Math.max(0, pTarget.hp);
      if (taken > 0) hitPlayerMorph(taken);
    }
    buggy.vx = pTarget.vx;
    buggy.vy = pTarget.vy;
    for (const { bolt: bo } of eBoltRes.impacts) {
      floaters.push({
        x: buggy.x,
        y: buggy.y,
        z: 20,
        vy: 30,
        age: 0,
        life: 0.7,
        text: '' + bo.dmg,
        c: '255,80,64',
        big: false,
      });
      V.playerHitFlash = 0.25; // the sharp red edge-pulse: a round bit
      playerHit(); // an enemy round connected
      V.camShakeAmp = Math.min(8, V.camShakeAmp + 2.2);
      impactFlashes.push({ x: buggy.x, y: buggy.y, z: 9, age: 0, life: 0.12 });
      V.hitstopT = Math.max(V.hitstopT, 0.04);
    }
    for (const fz of eBoltRes.fizzles)
      impactFlashes.push({ x: fz.x, y: fz.y, z: 6, age: 0, life: 0.08 });
    for (let i = enemyBolts.length - 1; i >= 0; i--) {
      const bo = enemyBolts[i];
      if (Math.hypot(bo.x - V.arena.x, bo.y - V.arena.y) > V.arena.radius + 8)
        enemyBolts.splice(i, 1);
    }
    // ── MORTAR SHELLS in flight: ballistic on world time; the landing is the cannon's pinball
    //    beat — a shock ring, radial falloff damage, the FULL LAUNCH, and the heaviest gun hitstop.
    //    (proto 3327-3399; the shell-trail / blast sparks, the floaters, and the slam flash are
    //    deferred to the combat-FX sub-slice.) ──
    for (let i = lobShells.length - 1; i >= 0; i--) {
      const L = lobShells[i];
      L.x += L.vx * dt;
      L.y += L.vy * dt;
      L.z += L.vz * dt;
      L.vz -= 46 * dt;
      if (Math.random() < 0.6) {
        // the shell burns over its arc
        const px2 = projX(L.x),
          py2 = projY(L.y, elevAt(L.x, L.y));
        sparks.push({
          x: px2,
          y: py2 - L.z * V.T_HS * V.ZVR,
          vx: (Math.random() - 0.5) * 26,
          vy: 8 + Math.random() * 14,
          life: 0.16 + Math.random() * 0.12,
          c: '255,176,84',
          sz: 2,
        });
      }
      if (L.z > 0) continue;
      lobShells.splice(i, 1);
      aoeRings.push({ x: L.x, y: L.y, age: 0 });
      const R = 28;
      let any = false;
      for (const e of enemies) {
        if (e.dead) continue;
        const dx = e.x - L.x,
          dy = e.y - L.y;
        const nd = Math.hypot(dx, dy);
        if (nd > R) continue;
        any = true;
        const fall = 1 - (nd / R) * 0.5; // centre bites hardest
        e.hp -= Math.round(L.dmg * fall);
        e.hitT = 0.22;
        enemyHit(panFromScreenX(projX(e.x), V.BW), 1, 'blast'); // caught in the lob blast
        floaters.push({
          x: e.x,
          y: e.y,
          z: e.z + 14,
          vy: 34,
          age: 0,
          life: 0.7,
          text: '' + Math.round(L.dmg * fall),
          c: '255,214,90',
          big: true,
        });
        if (e.hp <= 0 && !e.dead) {
          killEnemy(e);
          // pinball launch only on a killed enemy; survivors in the blast hold position
          const nm = nd || 1;
          e.vx += (dx / nm) * 240 * fall;
          e.vy += (dy / nm) * 240 * fall;
          e.launched = 1.3;
          e.vz = 58 * fall;
        }
      }
      // detonation burst: a spray of sparks at the impact point
      const ex2 = projX(L.x),
        ey2 = projY(L.y, elevAt(L.x, L.y));
      for (let k = 0; k < 16; k++) {
        const a2 = Math.random() * 6.283;
        sparks.push({
          x: ex2,
          y: ey2,
          vx: Math.cos(a2) * (90 + Math.random() * 130),
          vy: Math.sin(a2) * 50 - 50 - Math.random() * 60,
          life: 0.26 + Math.random() * 0.22,
          c: k < 5 ? '255,244,214' : '255,176,84',
          sz: k < 5 ? 3 : 2,
        });
      }
      V.slamFlash = Math.max(V.slamFlash, 0.1);
      V.hitstopT = Math.max(V.hitstopT, any ? 0.13 : 0.07);
      V.camShakeAmp = 4;
    }
    // expose the swing / aim for the player's render (drives buildWalker's atk or gun); the rest
    // beat reports idle, so the bot settles back into carry
    if (V.playerWeapon === 'heavybolt') {
      V.playerAtk = null;
      // the bot raises + holds the cannon; a slug step fires the bolt, a lob step raises the
      // mortar (the rest beat reports idle, so it settles back into carry)
      const a = V.comboActive ? comboAnim(V.PLAYER_COMBO, V.comboT) : null;
      V.playerGun =
        a && !a.idle
          ? { aim: V.gunAim, [a.step.lob ? 'lob' : 'fire']: { t: a.at } }
          : { aim: V.gunAim };
    } else {
      V.playerGun = null;
      V.playerAtk = V.comboActive
        ? (() => {
            const a = comboAnim(V.PLAYER_COMBO, V.comboT);
            return a.idle ? null : { seq: a.seq, t: a.at };
          })()
        : null;
    }
    // ── COUP DE GRACE: a full meter + the SMASH button → a screen-clearing radial launch.
    //    Everything flies (full pinball) under heavy damage. (proto 3422-3445) ──
    if (V.wantSmash && V.smashMeter >= 1 && V.smashFlash <= 0) {
      V.smashMeter = 0;
      V.smashFlash = 0.55;
      playerCoup(); // the screen-clearing finisher
      V.camShakeAmp = 4;
      V.hitstopT = 0.12;
      for (const e of enemies) {
        if (e.dead) continue;
        const ex = e.x - buggy.x,
          ey = e.y - buggy.y;
        const dd = Math.hypot(ex, ey) || 1;
        e.hp -= 130;
        e.hitT = 0.3;
        e.vx += (ex / dd) * 380;
        e.vy += (ey / dd) * 380;
        e.launched = 1.8;
        e.vz = 92;
        if (e.hp <= 0 && !e.dead) {
          killEnemy(e, false);
        }
      }
    }
    if (V.smashFlash > 0) V.smashFlash -= dt;
    V.wantSmash = false;
    // the combat music builds as the wave thins: intensity rides the cleared fraction
    if (V.arena.wave) setCombatIntensity(0.5 + 0.45 * (1 - alive / V.arena.wave));
    // wave down → lift the seal, release the combat state (proto 3459-3470)
    if (alive === 0 && enemies.every((e) => e.dead && (e.fadeT || 0) > 0.4)) {
      // ── EXTRACTION PAYOUT ────────────────────────────────────────────────
      // SURVIVING the wave is what pays, not time spent standing there. The seam
      // gives up whole waves, so the price of ore is waves fought.
      if (V.extractor && V.extractor.state === 'fighting') {
        const E = V.extractor;
        const got = Math.min(YIELD_PER_WAVE, V.depositNode ? V.depositNode.units : 0);
        if (got > 0 && V.depositNode) {
          V.depositNode.units -= got; // the grade field visibly thins
          depositWorked.set(V.depositNode.key, (depositWorked.get(V.depositNode.key) || 0) + got);
          E.mined += got;
          pendingLoot.material = (pendingLoot.material || 0) + got;
          pendingLoot.materialId = V.depositNode.material;
        }
        E.state = 'between'; // the wall drops; recall is possible only here
        E.t = 0;
        releaseArena();
      } else {
        zoneRt.clearActive();
      }
      vacuumDrops(); // pull all grounded loot to the player; it banks as it lands
      V.arena = null;
      setCombatActive(false); // wave cleared -- cut any ringing enemy voices
      stopCombatMusic(); // the fight is won...
      startMusic(false); // ...so the calm surface music resumes (the same planet)
      enemies.length = 0;
      V.playerAtk = null;
      V.playerGun = null;
      V.comboActive = false;
      bolts.length = 0;
      enemyBolts.length = 0;
      impactFlashes.length = 0;
      lobShells.length = 0;
      aoeRings.length = 0;
    }
  }
  // ── camera frame: per-form zoom + the combat tilt / push-in / relief-squeeze (eased on
  //    combatCamW, no cut — they release the instant the arena lifts), plus the footstep/seal
  //    shake and the directional strike kick (rides dtReal so it springs back through the
  //    hitstop freeze). At arena=null this reduces EXACTLY to the traversal camera. (proto 2506-2522) ──
  const combatCam = V.arena ? 1 : 0;
  V.combatCamW += (combatCam - V.combatCamW) * Math.min(1, dt * 3.2);
  let zTgtV = shipLock ? 1.0 : walker ? 1.45 : 1.25; // per-form lens (proto 2502-2509)
  zTgtV *= 1 + 0.12 * V.combatCamW; // a gentle combat push-in (the bigger arena stays roomy)
  // THE AUTHORED LENS eases in CANVAS units -- it is sim state and must not depend
  // on a graphics setting, or changing the resolution preset would jolt the camera.
  // The RENDER scale is derived from it here, so it can never go stale between the
  // sim's ease and the next draw.
  V.ZV += (zTgtV - V.ZV) * Math.min(1, dt * 2.5);
  V.ZVR = V.ZV / (V.RS || 1);
  V.camTilt += ((V.arena ? TILT_COMBAT : TILT_EXPLORE) - V.camTilt) * Math.min(1, dt * 3.2);
  V.T_CT = Math.cos(V.camTilt);
  V.T_HS = 1.25 - 0.18 * V.combatCamW; // relief compresses a touch at the steeper combat angle
  V.camShakeAmp *= Math.exp(-dt * 9); // footstep/seal shake amplitude decays fast
  V.camKickX *= Math.exp(-V.dtReal * 11); // directional strike punch springs back (through hitstop)
  V.camKickY *= Math.exp(-V.dtReal * 11);
  V.camShX = (Math.random() - 0.5) * 2 * V.camShakeAmp + V.camKickX;
  const rumble = Math.min(1, speed / MAX) * 0.45 * Math.sin(V.nowT * 0.05);
  V.camVert = V.camBob + rumble + V.camKickY;
  // brake signal, then commit prevSpeed after dSp + brake have read it (proto 2523-2525)
  buggy.brake += ((buggy.prevSpeed - speed > 0.4 ? 1 : 0) - buggy.brake) * Math.min(1, dt * 12);
  buggy.prevSpeed = speed;
  // ── walker gait: phase advances with distance travelled (proto 2528-2538). buildWalker reads
  //    buggy.walkPh for the leg cycle; the cadence is DERIVED from the stride (constants mirror
  //    buildWalker's Shalf/SFRAC) so the planted foot is stationary — no sliding. Footfall prints
  //    land with the deferred track system. ──
  if (walker) {
    const prevPh = buggy.walkPh;
    const runK = Math.max(0, Math.min(1, (speed - 38) / 26)); // sprint weight
    const movKc = Math.min(1, speed / 30);
    const halfStride = (5.3 + 1.0 * runK) * movKc; // mirrors buildWalker Shalf
    const cadD = Math.max(0.8, halfStride / ((0.52 - 0.14 * runK) * Math.PI)); // mirrors SFRAC
    if (!buggy.air && speed > 2) buggy.walkPh += (speed * dt) / cadD;
    // a foot strikes when sin(phase) crosses zero (alternating sides): plant a print + kick a puff.
    // (the prototype also bumps camShakeAmp here; surfaceWorld runs no camera shake — camShX is a
    // const 0 — so that one line is omitted, consistent with the grounded no-shake stance.)
    if (!buggy.air && Math.floor(prevPh / Math.PI) !== Math.floor(buggy.walkPh / Math.PI)) {
      const sideF = Math.floor(buggy.walkPh / Math.PI) % 2 === 0 ? 1 : -1;
      playMechStep(speed); // the mech footfall, synced to the gait foot-plant
      const fpx = buggy.x + chh * 2 - shh * 2.9 * sideF;
      const fpy = buggy.y + shh * 2 + chh * 2.9 * sideF;
      if (!waterContact && !lavaContact)
        tracks.push({ x: fpx, y: fpy, h: buggy.heading, fp: true, t: V.nowT });
      if (tracks.length > 1400) tracks.shift();
      V.camBobV += (2.6 + 1.6 * runK) * Math.min(1, speed / 40); // each stride PLANTS; sprint hits harder
      if (!waterContact && Math.random() < 0.8 + runK * 0.4)
        dust.push({
          x: fpx,
          y: fpy,
          z: 0.4,
          vx: (Math.random() - 0.5) * 16,
          vy: (Math.random() - 0.5) * 12,
          vz: 6 + Math.random() * 8,
          life: 0.4 + Math.random() * 0.4,
          age: 0,
          r: 1,
          col: V.surf ? V.surf.dustCol : [200, 200, 200],
          ember: V.surf && V.surf.ember && Math.random() < 0.3,
          glint: false,
          seed: Math.random() * 6.28,
        });
    }
  }
  // ── rover tire ribbon: lay a track node every few units of travel; wasAir breaks the ribbon at
  //    the seam (after a jump or a morph). Walker plants footprints instead; the ship lays nothing
  //    (gated by !walker + morphS < 0.05), and liquid leaves no track (proto 2567-2576). ──
  if (!buggy.air && !walker && buggy.morphS < 0.05 && !waterContact && !lavaContact) {
    const lastT = tracks[tracks.length - 1];
    if (!lastT || Math.hypot(buggy.x - lastT.x, buggy.y - lastT.y) > 3) {
      tracks.push({ x: buggy.x, y: buggy.y, h: buggy.heading, brk: buggy.wasAir, t: V.nowT });
      if (tracks.length > 1400) tracks.shift();
      buggy.wasAir = false;
    }
  } else {
    buggy.wasAir = true;
  }
  // ── driving dust: the wheels kick up debris on dry ground (gated by !waterContact;
  //    per-biome amount via surf.dustAmt). Spray over liquid is its own slice.
  //    (proto 2577-2644, rover path; walker/morphS guards dropped — rover-only) ──
  if (
    !buggy.air &&
    !walker &&
    !waterContact &&
    speed > 20 &&
    Math.random() < (speed / 210) * V.surf.dustAmt
  ) {
    const chh = Math.cos(buggy.heading),
      shh = Math.sin(buggy.heading);
    const side = Math.random() < 0.5 ? 1 : -1;
    const wx = buggy.x - chh * 8 - shh * ROVER.TY * side;
    const wy = buggy.y - shh * 8 + chh * ROVER.TY * side;
    const ember = V.surf.ember && Math.random() < 0.5;
    const back = 0.4 + Math.random() * 0.5;
    dust.push({
      x: wx,
      y: wy,
      z: 0.5,
      vx: -chh * speed * 0.12 * back + (Math.random() - 0.5) * 10,
      vy: -shh * speed * 0.12 * back + (Math.random() - 0.5) * 10,
      vz: (8 + Math.random() * 14) * (ember ? 1.5 : V.surf.dustRise),
      life: 0.6 + Math.random() * 0.7,
      age: 0,
      r: ember ? 1 : 1 + (Math.random() < 0.4 ? 1 : 0),
      col: ember ? V.surf.emberCol : V.surf.dustCol,
      ember,
      glint: V.surf.glint && Math.random() < 0.4,
      seed: Math.random() * 6.28,
    });
    if (dust.length > 170) dust.splice(0, dust.length - 170);
  }
  // wheel-spin kick: hard throttle from low speed throws extra dirt from the rear (proto 2609-2643)
  if (!buggy.air && !walker && !waterContact && (jx || jy) && speed < 70 && buggy.accSm > 55) {
    const chh2 = Math.cos(buggy.heading),
      shh2 = Math.sin(buggy.heading);
    const spin = Math.min(1, buggy.accSm / 180);
    for (const sd of [1, -1]) {
      if (Math.random() > 0.4 + spin * 0.5) continue;
      const wx = buggy.x - chh2 * 8 - shh2 * ROVER.TY * sd;
      const wy = buggy.y - shh2 * 8 + chh2 * ROVER.TY * sd;
      const ember = V.surf.ember && Math.random() < 0.4;
      dust.push({
        x: wx,
        y: wy,
        z: 0.4,
        vx: -chh2 * (30 + spin * 40) + (Math.random() - 0.5) * 14,
        vy: -shh2 * (30 + spin * 40) + (Math.random() - 0.5) * 14,
        vz: (10 + Math.random() * 16) * (ember ? 1.5 : V.surf.dustRise),
        life: 0.5 + Math.random() * 0.6,
        age: 0,
        r: ember ? 1 : 1 + (Math.random() < 0.4 ? 1 : 0),
        col: ember ? V.surf.emberCol : V.surf.dustCol,
        ember,
        glint: V.surf.glint && Math.random() < 0.4,
        seed: Math.random() * 6.28,
      });
    }
    if (dust.length > 170) dust.splice(0, dust.length - 170);
  }
  // ── liquid interaction: spray/splatter thrown up + wake rings spreading out (proto 2645-2694) ──
  // driving through water throws white spray off the bow and sides; lava throws glowing
  // splatter. Both also push expanding rings across the surface so the rover visibly
  // disturbs the liquid it moves through.
  if (!buggy.air && (waterContact || lavaContact) && speed > 12) {
    const chh = Math.cos(buggy.heading),
      shh = Math.sin(buggy.heading);
    const isLava = lavaContact;
    if (Math.random() < (speed / 120) * (isLava ? 0.6 : 0.9)) {
      const n = 1 + ((Math.random() * 2) | 0);
      for (let q = 0; q < n; q++) {
        const side = Math.random() < 0.5 ? 1 : -1;
        const fwd = 3 + Math.random() * 7; // thrown from around the bow
        const lat = ROVER.TY * side * (0.4 + Math.random() * 0.8);
        dust.push({
          x: buggy.x + chh * fwd - shh * lat,
          y: buggy.y + shh * fwd + chh * lat,
          z: 0.5,
          vx: side * shh * 42 + chh * speed * 0.1 + (Math.random() - 0.5) * 22,
          vy: -side * chh * 42 + shh * speed * 0.1 + (Math.random() - 0.5) * 22,
          vz: isLava ? 14 + Math.random() * 20 : 24 + Math.random() * 28,
          life: isLava ? 0.7 + Math.random() * 0.6 : 0.4 + Math.random() * 0.4,
          age: 0,
          r: 1 + (Math.random() < 0.4 ? 1 : 0),
          col: isLava ? V.surf.emberCol : W_FOAM,
          ember: isLava,
          glint: !isLava && Math.random() < 0.5, // foam droplets sparkle
          water: !isLava, // render at the water surface, not the seabed below
          seed: Math.random() * 6.28,
        });
      }
      if (dust.length > 230) dust.splice(0, dust.length - 230);
    }
    buggy.rippleT = (buggy.rippleT || 0) + dt;
    const interval = 0.13 - Math.min(0.07, speed / 2200);
    if (buggy.rippleT > interval) {
      buggy.rippleT = 0;
      ripples.push({
        x: buggy.x - chh * 4,
        y: buggy.y - shh * 4,
        age: 0,
        life: isLava ? 1.1 : 0.85,
        lava: isLava,
      });
      if (ripples.length > 64) ripples.shift();
    }
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    ripples[i].age += dt;
    if (ripples[i].age >= ripples[i].life) ripples.splice(i, 1);
  }
  for (const p of dust) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vz -= (p.ember ? V.surf.dustGrav * 0.3 : V.surf.dustGrav) * dt;
    p.vx *= 0.9;
    p.vy *= 0.9;
    if (p.z < 0) {
      p.z = 0;
      p.vz *= -0.2;
      p.vx *= 0.6;
      p.vy *= 0.6;
    }
  }
  for (let i = dust.length - 1; i >= 0; i--) if (dust[i].age >= dust[i].life) dust.splice(i, 1);
  // camera follows the buggy + a velocity look-ahead (proto 2716-2720)
  const lookX = buggy.vx * LOOK_K,
    lookY = buggy.vy * LOOK_K;
  if (!(V.arrivalT != null && buggy.x < V.arrivalColX) && V.exitT == null) {
    // the camera holds on the spawn until the ship glides in to frame centre, then follows it through
    // the rest of the descending glide. During the exit it holds X (frozen here) so the ship flies out
    // the right edge while camZ keeps following the climb.
    cam.x += (buggy.x + lookX - cam.x) * Math.min(1, dt * 5);
    cam.y += (buggy.y + lookY - cam.y) * Math.min(1, dt * 5);
  }
}

// seed the rover at the landing point (world origin), matching the prototype's boot:
// buggy.z = elevAt(0,0); camZ = buggy.z; everything else at rest. Called from createSurface.
export function resetMorphState() {
  V.onFoot = false; // always seed a fresh surface in the morph, never on foot
  V.parkX = V.parkY = V.parkHeading = 0;
  lootedSites.clear();
  claimedSites.clear();
  departures.length = 0; // a machine mid-climb does not follow you to the next surface
  clearDynamicWrecks(); // and a machine left behind stays on the surface it was left on
  V.figMov = V.figPhase = V.figRun = 0;
  buggy.x = 0;
  buggy.y = 0;
  buggy.vx = 0;
  buggy.vy = 0;
  buggy.vz = 0;
  buggy.air = false;
  buggy.lavaSink = 0;
  buggy.heading = 0;
  buggy.facing = 1;
  buggy.wheelRot = 0;
  buggy.pitch = 0;
  buggy.pitchOut = 0;
  buggy.roll = 0;
  buggy.rollOut = 0;
  buggy.sq = 0;
  buggy.susp = wheelOffsets().map(() => 0); // sized to the machine, not to six
  buggy.prevSpeed = 0;
  buggy.prevHeading = 0;
  buggy.accSm = 0;
  buggy.accPitch = 0;
  buggy.turnRoll = 0;
  buggy.brake = 0;
  // morph + ship axes reset to the grounded rover each landing (surface regenerates per entry)
  buggy.form = 0;
  buggy.morph = 0;
  buggy.walkPh = 0;
  buggy.airAnim = 0;
  buggy.rollBoost = false;
  buggy.boostHeat = 0;
  buggy.morphS = 0;
  buggy.formS = 0;
  buggy.morphRoute = null;
  buggy.flightFloor = null;
  buggy.hoverZ = 0;
  buggy.climbS = 0;
  buggy.bankS = 0;
  buggy.gearS = 1;
  buggy.z = elevAt(0, 0);
  buggy.prevGz = buggy.z;
  V.camZ = buggy.z;
  V.camBob = 0;
  V.camBobV = 0;
  V.camVert = 0;
  cam.x = 0;
  cam.y = 0;
  dust.length = 0;
  ripples.length = 0;
  tracks.length = 0;
  buggy.wasAir = false;
  // combat resets to traversal each landing (surfaceWorld regenerates the surface per entry):
  // drop any sealed arena, re-arm the zones, and snap the combat camera back to the explore frame.
  V.arena = null;
  setCombatActive(false); // landing reset -- ensure no combat audio carries over
  stopCombatMusic(); // and no combat music carries over from a prior surface visit
  enemies.length = 0;
  V.arenaPlayerHP = V.arenaPlayerHPMax;
  V.defeatT = 0;
  V.defeatFlash = 0;
  V.slamFlash = 0;
  V.playerAtk = null;
  V.playerGun = null;
  V.gunAim = 0;
  bolts.length = 0;
  enemyBolts.length = 0;
  lobShells.length = 0;
  aoeRings.length = 0;
  sparks.length = 0;
  floaters.length = 0;
  slashes.length = 0;
  drops.length = 0;
  pendingLoot.glint = 0;
  pendingLoot.material = 0;
  pendingLoot.materialId = null;
  pendingLoot.cores = 0;
  bladeTrail.length = 0;
  impactFlashes.length = 0;
  V.muzzleFlashT = 0;
  V.muzzleScreen = null;
  eventMarkers.length = 0;
  V.hbMuzzleW = null;
  V.comboActive = false;
  V.comboT = 0;
  V.comboPrevT = 0;
  V.comboGraceT = 0;
  V.smashMeter = 0;
  V.wantSmash = false;
  V.smashFlash = 0;
  ringState.r = 0; // the ring re-eases from nothing on the next fight
  ringState.arc = 0.35;
  ringState.step = -1;
  zoneRt.states.clear();
  zoneWalkCache.clear(); // terrain (hence fightable verdict) changes
  // NOTHING SPAWNS IN A LAKE (Mac, 2026-07-21). The placement modules are pure -- they
  // know a lattice and a hash, not a planet -- so the terrain test is handed to them here,
  // where tempAmt and WATER_LVL are both in scope. A dry world hands in null and every
  // cell passes. WATER_LVL + 2 rather than WATER_LVL: the shallows are still water to
  // stand a fight in, and it is the same margin the landmark pass was already using to
  // filter zones at DRAW time -- which is why a zone could advertise itself and then
  // refuse to seal. Testing it at placement makes those the same decision.
  const dry = tempAmt > 0 ? (x, y) => elevAt(x, y) >= WATER_LVL + 2 : null;
  setDryTest(dry);
  setMouthDryTest(dry);
  clearZoneCaches(); // zone + seam placement are cached per cell and never expire on their own with the surface
  zoneRt.active = null;
  V.hitstopT = 0;
  V.combatCamW = 0;
  V.camShakeAmp = 0;
  V.camKickX = 0;
  V.camKickY = 0;
  V.camTilt = TILT_EXPLORE;
  V.T_CT = Math.cos(TILT_EXPLORE);
  V.T_HS = 1.25;
  buggy.rippleT = 0;
}
// ── ship arrival: seed the morpher in SHIP form at the orbit drop-in altitude so it descends
//    into the surface under the existing flight + camera. Called by createSurface (arrival on). ──
export function startArrival() {
  const fl = tempAmt > 0 ? Math.max(elevAt(buggy.x, buggy.y), WATER_LVL) : elevAt(buggy.x, buggy.y);
  buggy.form = 0;
  buggy.morph = 0;
  buggy.morphRoute = null;
  buggy.formS = 1;
  buggy.morphS = 1; // already in ship form on entry
  buggy.flightFloor = fl;
  V.arrivalColX = buggy.x; // the spawn: the camera holds here, the ship glides in to it then it follows
  V.arrivalColY = buggy.y;
  buggy.hoverZ = ARRIVAL_ALT;
  buggy.z = fl + ARRIVAL_ALT;
  buggy.x = V.arrivalColX - (V.BW > 0 ? (V.BW / V.ZVR) * 1.1 : 700); // start offscreen-left; glides right into frame
  buggy.vz = 0;
  buggy.vx = ARRIVAL_SPEED; // already moving: the glide flies it in, it never stops
  buggy.vy = 0;
  buggy.heading = 0;
  buggy.air = false;
  buggy.gearS = 0; // gear stowed at altitude, drops near touchdown
  buggy.bankS = ARRIVAL_ENTRY_BANK; // already banked as it sweeps in
  buggy.climbS = 0;
  V.camZ = buggy.z;
  cam.x = V.arrivalColX; // hold the camera on the spawn so the ship enters from offscreen
  cam.y = V.arrivalColY;
  V.camVert = 0;
  V.arrivalT = 0;
  playSfx('descent'); // sustained glide roar across the ~5.5s descent, easing at touchdown (all bodies)
}
export function isArriving() {
  return V.arrivalT != null;
}
// read-only flight diagnostics for the surface-flight test harness (prototypes/surface-flight).
// no behaviour change; just surfaces the state that drives the cloud deck so the harness can
// trace sporadic motion frame-by-frame.
export function flightDebug() {
  return {
    x: buggy.x,
    y: buggy.y,
    z: buggy.z,
    vx: buggy.vx,
    vy: buggy.vy,
    vz: buggy.vz,
    cx: cam.x,
    cy: cam.y,
    cz: V.camZ,
    cvert: V.camVert,
    alt: V.camZ - elevAt(cam.x, cam.y),
    floor: buggy.flightFloor,
    morphS: buggy.morphS,
    arriving: V.arrivalT != null,
  };
}
export function isExiting() {
  return V.exitT != null;
}
// can the player arm a TAKE OFF right now? -- stable ship flight, not on foot, not mid-combat, not
// already arriving or exiting. The surface scene gates the up-swipe -> exit-confirm on this.
export function canTakeOff() {
  return buggy.morphS > 0.5 && !V.onFoot && !V.arena && V.arrivalT == null && V.exitT == null;
}
// begin the surface exit (the exit-confirm CONFIRM calls this): the inverse-arrival ascent runs in
// updateMorph; isExiting() gates input + holds the HUD until it completes, then the scene transitions.
export function startSurfaceExit() {
  if (!canTakeOff()) return;
  buggy.heading = 0;
  buggy.vy = 0;
  V.exitT = 0;
  playSfx('ascent'); // reversed glide roar -- the atmospheric exit (mirrors 'descent' on arrival), no pod pow
}
// morph trigger (the scene detects a swipe and calls this): swipe DOWN toggles the ground forms.
// The bot<->ship routing + swipe-up (the ship) land with slice 2. The easing + crossover burst
// live in updateMorph; here we only set the target form + the kinetic-morph leap. (proto 5287-5294)
// jump action (the walker auto-jump fires this; manual jump can wire to it later). Sets the
// launch velocity + squash, fires the walker's liftoff blast, and kicks a ring of dust. (proto)
function doJump(vz = JUMP_V) {
  if (!buggy.air) {
    buggy.air = true;
    buggy.vz = vz;
    buggy.sq = 0.12;
    if (buggy.morph > 0.5) walkerLaunchBlast(); // booster liftoff: blast ring + ember flash
    for (let d = 0; d < 12; d++)
      dust.push({
        x: buggy.x + (Math.random() - 0.5) * 12,
        y: buggy.y + 2 + (Math.random() - 0.5) * 4,
        z: 0.5,
        vx: (Math.random() - 0.5) * 34,
        vy: (Math.random() - 0.5) * 18 + 2,
        vz: 5 + Math.random() * 12,
        life: 0.4 + Math.random() * 0.4,
        age: 0,
        r: 1 + (Math.random() < 0.4 ? 1 : 0),
        col: V.surf ? V.surf.dustCol : [200, 200, 200],
        ember: V.surf && V.surf.ember && Math.random() < 0.4,
        glint: V.surf && V.surf.glint && Math.random() < 0.4,
        seed: Math.random() * 6.28,
      });
  }
}
// the walker's booster liftoff: a ring of kicked dust + a flash of embers under the feet (proto)
function walkerLaunchBlast() {
  for (let d2 = 0; d2 < 12; d2++) {
    const a = (d2 / 12) * 6.283;
    dust.push({
      x: buggy.x + Math.cos(a) * 4.5,
      y: buggy.y + Math.sin(a) * 3.2,
      z: 0.6,
      vx: Math.cos(a) * 52,
      vy: Math.sin(a) * 36,
      vz: 4 + Math.random() * 8,
      life: 0.4 + Math.random() * 0.4,
      age: 0,
      r: 1 + (Math.random() < 0.4 ? 1 : 0),
      col: V.surf ? V.surf.dustCol : [200, 200, 200],
      ember: d2 % 3 === 0,
      glint: false,
      seed: Math.random() * 6.28,
    });
  }
  V.camBobV += 3;
}
export function morphInput(dir) {
  if (V.gasGiantMode) return; // gas-giant flight is ship-locked: no morph to the ground forms
  if (V.onFoot) return; // no form change while on foot (you are out of the morph)
  if (V.arena) {
    // COMBAT LOCK: no transformation inside a sealed arena — you fight in the form you brought.
    // A red blip + a nudge says locked. (proto 5264-5269)
    spawnEventMarker(buggy.x, buggy.y, '255,70,60', 0.4, 16);
    V.camShakeAmp = Math.min(4, V.camShakeAmp + 0.8);
    return;
  }
  buggy.wasAir = true; // break the tire ribbon at the transformation seam (proto 5271)
  // swipe UP morphs into the SHIP; bot <-> ship routes THROUGH the buggy (fold down first, then
  // unfold — no part teleports). swipe DOWN toggles the ground forms or folds the ship back.
  if (dir === 'up') {
    if (buggy.formS === 1) return; // already the ship
    if (buggy.morph > 0.01 || buggy.form === 1) {
      buggy.form = 0; // bot folds to the buggy first...
      buggy.morphRoute = 2; // ...then the queued ship unfold fires (when both axes are folded)
    } else {
      buggy.formS = 1; // buggy -> ship directly
    }
    return;
  }
  buggy.morphRoute = null; // a down-swipe cancels any queued ascent
  if (buggy.morphS > 0.01 || buggy.formS === 1) {
    buggy.formS = 0; // the ship folds back to the buggy (mid-air: gravity takes it)
    return;
  }
  buggy.form = 1 - buggy.form; // ground toggle: rover <-> walker
  // kinetic morph: transforming at speed turns the change into a MOVE. Rising: the rolling buggy
  // LEAPS and assembles mid-air (hero landing). Folding: a low forward dive, hits the ground
  // rolling (momentum carried into the wheels).
  const spd = Math.hypot(buggy.vx, buggy.vy);
  if (spd > 24 && !buggy.air) {
    buggy.air = true;
    if (buggy.form === 1) {
      buggy.vz = Math.max(buggy.vz, 16); // leap up to assemble
    } else {
      buggy.vz = Math.max(buggy.vz, 9); // low forward dive
      buggy.rollBoost = true;
    }
  }
}
// The Morpher's starship-form flight motion, for the movement-audio layer:
// `flying` once the ship axis has locked (morphS > 0.5), `speed` its horizontal
// velocity. Read each frame by surfaceScene.shipMotion() -> ambience.setMovement.
export function shipFlightMotion() {
  const flying = buggy.morphS > 0.5;
  // the ground ROVER form (not the walker -- morph <= 0.5 -- and not on foot): its own drive
  const rover = !V.onFoot && !flying && buggy.morph <= 0.5;
  // grounded gates the terrain-contact layer -- no wheel/gravel sound while airborne (a jump,
  // a crest launch, the auto-hop over a drop).
  return {
    flying,
    rover,
    grounded: !buggy.air,
    boost: buggy.boostHeat,
    speed: Math.hypot(buggy.vx, buggy.vy),
  };
}
