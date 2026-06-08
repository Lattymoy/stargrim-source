// ─────────────────────────────────────────────────────────────
// SurfaceScene — the ground-combat prototype ported to a runtime Scene
// (Shell Arc Phase 3a). Sim + render + input are the prototype's, kept
// verbatim inside _setup(). ctx/W/H come from the runtime each frame
// (assigned via setCtx in render). The prototype swaps ctx to an offscreen
// actor-FX layer mid-frame and back — that swap logic is preserved; setCtx
// re-asserts the runtime canvas/ctx at the top of each frame.
//
// 3a scope: renders + the character walks/fights under the runtime, driven
// from game.location (systemSeed + bodyId). DOM controls + live HUD
// (HP/ammo/weapon/surface cycler/joystick/tune) are DEFERRED to 3b — their
// handler fns are kept but guard DOM access so they no-op until 3b builds
// the controls. TAKE OFF → flight transition is 3c.
//
// See src/game/Scene.js, src/game/Runtime.js, [[Shell Arc]].
// ─────────────────────────────────────────────────────────────

import { Scene } from '../game/Scene.js';
import {
  init,
  setState,
  createDefaultPose,
  drawPack,
  drawRiggedPart,
  drawHeadAssembled,
  drawWalkLegsHalf,
  resolveJoints,
  solveArm,
  packAnchor,
  PACK_TUNE,
  IDLE_PARTS,
  REST,
  userPalette,
} from '../crew-rig.mjs';
import { Sfx } from '../starfarer/synth.js';
import { drawOutfit } from '../starfarer/outfits.js';
import { getSystem, getDefaultSeed } from './systemRegistry.js';
import { computeOrbits } from './orbitalMechanics.js';
import { gameClock } from './gameClock.js';
import { renderBody } from './celestial/index.js';
import { generateShip, defaultShipSpec } from '../sprite/ship/index.js';
import {
  ROCK_RAMP_RGB,
  ICE_RAMP_RGB,
  SCORCHED_CRUST_RGB,
  TEMPERATE_LAND_RAMP_RGB,
  TEMPERATE_OCEAN_RGB,
  rampRgb,
} from './celestial/palette.js';

// A warm-grey regolith ramp, moon-only (kept local so it never leaks into the
// shared rock pool that asteroids/rocky planets draw from). Gives moons a third
// distinct rock tone alongside the cool 'lunar' and dark 'basalt'.
const MOON_REGOLITH_RGB = rampRgb([
  '#1c1a16',
  '#363029',
  '#565045',
  '#7c7466',
  '#a69c88',
  '#d0c6b0',
]);

export class SurfaceScene extends Scene {
  constructor() {
    super('surface');
    this.fullRes = false; // uses the runtime's virtual buffer (VIRTUAL_H)
  }

  _setup(ctx0, W0, H0) {
    const self = this;
    const outfitId =
      self._starfarer && self._starfarer.outfit && self._starfarer.outfit !== 'none'
        ? self._starfarer.outfit
        : null;
    const outfitHeadOn = self._starfarer ? self._starfarer.headOn !== false : true;
    // ── runtime-provided draw context (refreshed each frame via setCtx). The
    // prototype reassigns ctx to actorFX mid-frame and back, so these are let.
    let canvas = ctx0.canvas;
    let ctx = ctx0;
    let W = W0;
    let H = H0;
    // canvas/ctx are swapped to an offscreen actor layer during the tinted actor
    // pass (then restored). canvasMain/ctxMain hold the real targets.
    let canvasMain = canvas;
    let ctxMain = ctx;
    let actorFX = null,
      actorFXCtx = null;
    function ensureActorFX() {
      if (!actorFX) {
        actorFX = document.createElement('canvas');
        actorFXCtx = actorFX.getContext('2d');
      }
      if (actorFX.width !== canvasMain.width || actorFX.height !== canvasMain.height) {
        actorFX.width = canvasMain.width;
        actorFX.height = canvasMain.height;
        actorFXCtx.imageSmoothingEnabled = false;
      }
    }
    // ghost layer for the dodge afterimage (player rendered alone, then tinted)
    let ghostFX = null,
      ghostFXCtx = null;
    function ensureGhostFX() {
      if (!ghostFX) {
        ghostFX = document.createElement('canvas');
        ghostFXCtx = ghostFX.getContext('2d');
      }
      if (ghostFX.width !== canvasMain.width || ghostFX.height !== canvasMain.height) {
        ghostFX.width = canvasMain.width;
        ghostFX.height = canvasMain.height;
        ghostFXCtx.imageSmoothingEnabled = false;
      }
    }

    const TUNING = {
      // --- movement feel ---
      MAX_SPEED: 140, // world px/sec at full joystick
      ACCEL: 30, // velocity smoothing - higher = snappier
      DEAD_ZONE: 0.06,
      JOY_RADIUS: 60,
      FACING_LERP: 11,
      WALK_SPEED: 5,
      DIST_PER_CYCLE: 66,
      IDLE_THRESHOLD: 6, // hysteresis: drop to idle below this
      WALK_ENTER: 30, // ground speed above this -> mode='walk'
      FACING_FLIP: 30, // |vx| above this in the OPPOSITE direction flips facing
      VISUAL_SPEED_LERP: 4, // cadence-smoothing rate (higher = less jitter, more lag)
      // --- weapon ---
      AIM_LERP: 12, // how snappily the gun tracks the locked target (higher = tighter)
      SHAKE_FIRE: 0.5, // screen-shake trauma added per shot (0-1)
      SHAKE_MELEE: 0.7, // screen-shake trauma added on a melee impact (0-1)
      HITSTOP: 0.05, // freeze-frame duration on a melee impact (sec)
      SHAKE_MAX: 6, // max shake offset in canvas px at full trauma
      SHAKE_DECAY: 8, // trauma bleed-off per second (higher = snappier settle)
      // --- camera feel ---
      CAM_FOLLOW_LERP: 18, // how snappily the camera tracks the player (higher = tighter)
      LOOKAHEAD: 16, // world px the camera leans ahead in the facing direction
      LOOKAHEAD_LERP: 6, // how quickly the look-ahead transitions when you turn
      // --- juice ---
      SPEED_LINE_MIN: 80, // speed above which trail-wake dust spawns (legacy name)
      CAM_BOB: 1.5, // px - sinusoidal vertical player bob amplitude (speed-scaled)
      STEP_WEIGHT: 1.0, // px - impulse dip applied to the player on each foot-plant
      STEP_DECAY: 16, // 1/s exponential decay of the step impulse (higher = snappier)
      START_SQUASH: 0.08, // fraction Y compression on idle->walk (8% pulls body toward feet)
      STOP_STRETCH: 0.05, // fraction Y stretch on walk->idle
      SQUASH_DUR: 0.12, // seconds the squash / stretch eases in and back out
      SKID_THRESHOLD: 600, // px/s^2 deceleration that triggers a skid burst
      SKID_MIN_SPEED: 50, // px/s - don't skid from a creep, only from a real run
      // --- sprite ---
      ZOOM: 2.5,
      // --- corridor (screen Y band where feet stand) ---
      CORRIDOR_TOP: 170, // far edge of the walkable floor
      CORRIDOR_BOTTOM: 360, // near edge of the walkable floor
      // --- enemies ---
      ENEMY_HP: 30,
      ENEMY_SPEED: 42, // world px/sec approach
      ENEMY_CONTACT_RANGE: 18, // how close before it can hit the player
      ENEMY_DMG: 6, // damage per hit
      ENEMY_HIT_CD: 0.8, // seconds between an enemy's hits
      SPAWN_INTERVAL: 2.0, // seconds between spawns
      MAX_ENEMIES: 5,
      // --- pickups ---
      PICKUP_RADIUS: 16,
      HEAL_AMOUNT: 42,
      AMMO_AMOUNT: 8,
      // --- player ---
      PLAYER_HP: 100,
      // --- stamina + dodge-roll (souls-lite) ---
      STAMINA_MAX: 100,
      STAMINA_REGEN: 60, // per sec, once regen resumes
      STAMINA_REGEN_DELAY: 0.45, // sec pause after a spend before regen
      DODGE_COST: 34, // ~3 rolls before empty
      DODGE_DUR: 0.34, // total roll time (sec)
      DODGE_IFRAME: 0.16, // invulnerable from 0..this into the roll
      DODGE_PEAK: 360, // launch speed px/s, eases to 0 over DODGE_DUR
      DODGE_EASE: 1.7, // >1 front-loads the burst (snappier dash feel)
      DODGE_BACKSTEP: 1, // neutral dodge = backstep away from facing
      // --- attacks ---
      RANGED_CD: 0.34, // sec between shots (semi-auto cadence)
      ATTACK_BUFFER: 0.22, // sec a queued press survives into recovery
      // --- heal (estus) ---
      HEAL_CHARGES: 3,
      HEAL_DUR: 1.05, // committed heal time (sec); interrupted if hit
      HEAL_TICK_AT: 0.7, // fraction of HEAL_DUR when hp is granted
      // --- enemy telegraph FSM ---
      ENEMY_WINDUP: 0.55, // tell duration before a strike
      ENEMY_STRIKE: 0.16, // active hit frames
      ENEMY_RECOVER: 0.6, // open punish window after a strike
      ENEMY_AGGRO_RANGE: 150, // start approaching within this
      ENEMY_LUNGE: 30, // px the enemy lunges in on the strike
      ENEMY_POISE: 3, // light hits to stagger an enemy
      ENEMY_STAGGER_DUR: 0.7,
      ENEMY_KNOCKBACK: 26, // px shoved on a hit
      // --- player poise ---
      PLAYER_STAGGER_DUR: 0.45,
      // --- melee feel ---
      MELEE_REACH: 30, // px in front the blade arc reaches
      MELEE_DEPTH: 16, // +/- depth band the arc covers
      MELEE_KNOCK: 22, // base px knockback per hit
      MELEE_FINISH_MULT: 1.7, // combo finisher damage/knockback multiplier
      // --- ship & bounds (live via sliders) ---
      SHIP_SCALE: 10, // texel px per ship cell (ship size)
      SHIP_WORLD_X: 0, // ship's left edge in world x (slides it horizontally)
      SHIP_DEPTH: 92, // ship feet line as corridor depth (vertical position)
      PLAYER_LEFT_GAP: 14, // gap from the ship's right edge to the left walk wall
      // Walkable-band insets: shrink the area the player can navigate IN from
      // the far (top) and near (bottom) edges of the floor, without moving the
      // floor art. 0/0 = full corridor. Player Y clamps to this sub-band.
      WALK_TOP_INSET: 30, // depth inset from CORRIDOR_TOP (far edge)
      WALK_BOT_INSET: 0, // depth inset from CORRIDOR_BOTTOM (near edge)
    };
    // Derived from TUNING - recomputed each frame so the sliders
    // update them live without a restart.
    const afDistFactor = () => (Math.PI * 2) / TUNING.DIST_PER_CYCLE / (TUNING.WALK_SPEED * 2.2);
    const corridorDepth = () => TUNING.CORRIDOR_BOTTOM - TUNING.CORRIDOR_TOP;
    // Walkable depth band (the area the player can navigate), inset within the
    // corridor by WALK_TOP/BOT_INSET. Guard so overlapping insets collapse to a
    // thin line rather than inverting.
    const walkMinDepth = () => Math.min(TUNING.WALK_TOP_INSET, corridorDepth());
    const walkMaxDepth = () => Math.max(walkMinDepth(), corridorDepth() - TUNING.WALK_BOT_INSET);
    // Exponential smoothing factor - shared by velocity, facing, cadence,
    // and the two camera lerps so the formula isn't copy-pasted 5 times.
    const smoothK = (rate, dt) => 1 - Math.exp(-rate * dt);
    // Squash & stretch easing: returns the Y scale factor for the rig
    // given the current squash state. 1 = neutral; <1 compressed;
    // >1 stretched. The amount eases in and out over SQUASH_DUR via
    // sin(0..pi), so the peak deformation is halfway through.
    function squashYScale() {
      if (squash.t >= TUNING.SQUASH_DUR || squash.amount === 0) return 1;
      const phase = (squash.t / TUNING.SQUASH_DUR) * Math.PI;
      return 1 + squash.amount * Math.sin(phase);
    }

    // --- weapons ----------------------------------------------------
    // range/melee in world px; fireRate in shots/sec; ammo finite for
    // ranged, machete is melee (infinite, no ammo). `key` is the
    // lowercase id used to look up the sprite + holster data below.
    const WEAPONS = [
      {
        // The Mantis plasma sidearm (internal key 'pistol' = wired sprite/reload;
        // a dedicated mantis sprite is a later art pass). Plasma-cyan muzzle, 12/12
        // semi-auto (cadence gated by RANGED_CD).
        name: 'MANTIS',
        key: 'pistol',
        melee: false,
        range: 150,
        fireRate: 2.5,
        dmg: 16,
        ammo: 12,
        maxAmmo: 12,
        color: '#86e6f3',
      },
      {
        name: 'MACHETE',
        key: 'machete',
        melee: true,
        range: 34,
        fireRate: 2.2,
        dmg: 26,
        ammo: Infinity,
        maxAmmo: Infinity,
        color: '#d7dde6',
      },
    ];
    let weaponIdx = 0;
    const curWeapon = () => WEAPONS[weaponIdx];

    // ════════════════════════════════════════════════════════════
    // WEAPON STANCE SYSTEM - ported 1-to-1 from
    // weapon-stance-prototype.html. Procedural pixel weapons +
    // IK-posed arms holding them, recoil, shell casings, melee
    // swings + trail, and reload (support hand works the magwell).
    // All draw fns use module-level ORIGIN_X/ORIGIN_Y/FACING (set
    // each frame in drawPlayer) to match the rig's transform.
    // ════════════════════════════════════════════════════════════
    let ORIGIN_X = 0,
      ORIGIN_Y = 0,
      FACING = 1;

    // --- weapon sprite palettes ---
    const GUN = {
      EDGE: '#1c1f26',
      BODY: '#3a404b',
      LIT: '#5a6272',
      GRIP: '#282d36',
      GRIPD: '#1f232b',
      DET: '#131519',
      GUARD: '#30353f',
    };
    const BLADE = {
      STEEL: '#aeb7c4',
      EDGE: '#e9eef6',
      SPINE: '#69707d',
      GUARD: '#33373f',
      GRIP: '#5a3f2a',
      GRIPD: '#362517',
    };
    // PISTOL - short one-hand gun.
    // Plasma ramp for pl: runs (cyan cradle). Matches the editor COOL_PLASMA.
    const PLASMA = { core: '#ffffff', hot: '#bdf3ff', mid: '#86e6f3', glow: '#23607f' };
    // The Mantis plasma sidearm, ported verbatim from the editor weapons.js so the
    // weapon you build IS the weapon you fight with (same run format). Internal key
    // stays 'pistol' (wired to combat's defaults/reload/holster).
    const SPRITE_PISTOL = {
      grip: [0, 0],
      muzzle: [4, 0.5],
      gripAngle: 0,
      runs: [
        { y: 2, x: -1, w: 1, c: GUN.EDGE },
        { y: 2, x: 0, w: 1, c: GUN.LIT },
        { y: 1, x: -1, w: 1, c: GUN.EDGE },
        { y: 1, x: 0, w: 1, c: GUN.LIT },
        { y: 0, x: -1, w: 1, c: GUN.EDGE },
        { y: 0, x: 0, w: 1, c: GUN.GRIP },
        { y: -1, x: -1, w: 1, c: GUN.EDGE },
        { y: -1, x: 0, w: 1, c: GUN.GRIPD },
        { y: 2, x: 1, w: 5, c: GUN.BODY },
        { y: 2, x: 6, w: 1, c: GUN.LIT },
        { y: -1, x: 1, w: 5, c: GUN.BODY },
        { y: -1, x: 6, w: 1, c: GUN.LIT },
        { y: 1, x: 1, w: 1, c: GUN.BODY },
        { y: 0, x: 1, w: 1, c: GUN.BODY },
        { y: 1, x: 2, w: 1, pl: 'core' },
        { y: 1, x: 3, w: 1, pl: 'hot' },
        { y: 1, x: 4, w: 1, pl: 'mid' },
        { y: 1, x: 5, w: 1, pl: 'glow' },
        { y: 0, x: 2, w: 1, pl: 'hot' },
        { y: 0, x: 3, w: 1, pl: 'mid' },
        { y: 0, x: 4, w: 1, pl: 'glow' },
        { y: 0, x: 5, w: 1, pl: 'glow' },
        { y: 1, x: 6, w: 1, pl: 'mid' },
      ],
    };
    // RIFLE - long two-hand gun.
    const SPRITE_RIFLE = {
      grip: [-0.5, -1],
      foreGrip: [4.5, 0.5],
      muzzle: [10, 0],
      magwell: [1.5, -3],
      gripAngle: -90,
      runs: [
        { y: 1, x: -3, w: 14, c: GUN.EDGE },
        { y: 0, x: -3, w: 1, c: GUN.GRIP },
        { y: 0, x: -2, w: 1, c: GUN.LIT },
        { y: 0, x: -1, w: 4, c: GUN.BODY },
        { y: 0, x: 3, w: 4, c: GUN.BODY },
        { y: 0, x: 7, w: 3, c: GUN.BODY },
        { y: 0, x: 10, w: 1, c: GUN.DET },
        { y: 2, x: 7, w: 1, c: GUN.BODY },
        { y: -1, x: -1, w: 2, c: GUN.GRIP },
        { y: -2, x: -1, w: 2, c: GUN.GRIPD },
        { y: -1, x: 1, w: 2, c: GUN.BODY, mag: true },
        { y: -2, x: 1, w: 2, c: GUN.GRIP, mag: true },
        { y: -3, x: 1, w: 2, c: GUN.GRIPD, mag: true },
      ],
    };
    // MACHETE - one-hand blade.
    const SPRITE_MACHETE = {
      melee: true,
      grip: [0, 0],
      tip: [10, 0],
      gripAngle: 0,
      runs: [
        { y: 0, x: -3, w: 1, c: BLADE.GRIPD },
        { y: 0, x: -2, w: 2, c: BLADE.GRIP },
        { y: -1, x: -2, w: 2, c: BLADE.GRIPD },
        { y: 1, x: 0, w: 1, c: BLADE.GUARD },
        { y: 0, x: 0, w: 1, c: BLADE.GUARD },
        { y: -1, x: 0, w: 1, c: BLADE.GUARD },
        { y: 1, x: 1, w: 8, c: BLADE.SPINE },
        { y: 0, x: 1, w: 9, c: BLADE.STEEL },
        { y: -1, x: 1, w: 8, c: BLADE.EDGE },
        { y: 0, x: 10, w: 1, c: BLADE.EDGE },
        { y: 1, x: 9, w: 1, c: BLADE.STEEL },
      ],
    };
    const WEAPON_SPRITES = {
      pistol: SPRITE_PISTOL,
      rifle: SPRITE_RIFLE,
      machete: SPRITE_MACHETE,
    };

    // --- per-weapon stance tuning (gun/support hand targets, aim,
    //     recoil). Keyed by weapon key. ---
    const WEAPON_DEFAULTS = {
      pistol: {
        gunHandX: 10.25,
        gunHandY: 12.5,
        gunShoulderDX: -3.5,
        gunShoulderDY: -1,
        gunElbowDir: -1,
        armLen: 1.2,
        supHandX: 6,
        supHandY: 12.25,
        supShoulderDX: 0.75,
        supShoulderDY: 0,
        supElbowDir: -1,
        aimDeg: 0,
        gripOffX: 0,
        gripOffY: 0.5,
        weaponScale: 1,
        recoilBack: 2.75,
        recoilClimb: 24,
        recoilDur: 0.18,
      },
      rifle: {
        gunHandX: 2.25,
        gunHandY: 11.5,
        gunShoulderDX: -3.25,
        gunShoulderDY: -1,
        gunElbowDir: -1,
        armLen: 1,
        supHandX: 6.75,
        supHandY: 12.25,
        supShoulderDX: 3.75,
        supShoulderDY: -1.25,
        supElbowDir: -1,
        aimDeg: 0,
        gripOffX: 0,
        gripOffY: 0.25,
        weaponScale: 1,
        recoilBack: 2.5,
        recoilClimb: 8,
        recoilDur: 0.16,
      },
      machete: {
        gunHandX: 7,
        gunHandY: 9.25,
        gunShoulderDX: -3.25,
        gunShoulderDY: -2.25,
        gunElbowDir: -1,
        armLen: 1.25,
        supHandX: 4.75,
        supHandY: 9.25,
        supShoulderDX: -0.25,
        supShoulderDY: -2.25,
        supElbowDir: 1,
        readyAngle: 91,
        gripOffX: 0.5,
        gripOffY: 1.25,
        weaponScale: 0.8,
      },
    };

    // --- holster positions (the two non-active weapons ride on the
    //     body). anchor=hip rides hipMid; anchor=pack rides the pack. ---
    const HOLSTERS = {
      pistol: {
        slot: 'firearm',
        anchor: 'pack',
        dx: -5,
        dy: -0.5,
        angle: 80,
        scale: 0.65,
        side: 1,
      },
      rifle: { slot: 'back', anchor: 'pack', dx: -5.25, dy: -1.75, angle: 87, scale: 1, side: 1 },
      machete: {
        slot: 'back',
        anchor: 'pack',
        dx: -6.75,
        dy: 4.25,
        angle: 270,
        scale: 0.65,
        side: -1,
      },
    };

    // --- arm palette derived from the rig's procedural palette ---
    function shadeHex(hex, f) {
      const n = parseInt(hex.slice(1), 16);
      const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
      const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
      const b = Math.min(255, Math.round((n & 255) * f));
      return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    }
    let SKIN, SLEEVE;
    function refreshArmPalette() {
      const skin = userPalette.skin.base;
      SKIN = { TOP: shadeHex(skin, 1.1), MID: skin, BOT: shadeHex(skin, 0.82) };
      const shirt = userPalette.shirt.base;
      SLEEVE = { TOP: shadeHex(shirt, 1.35), MID: shirt, BOT: shadeHex(shirt, 0.75) };
    }
    refreshArmPalette();

    // --- low-level world pixel (matches the rig transform) ---
    function worldPx(wx, wy, color, z) {
      ctx.fillStyle = color;
      ctx.fillRect(Math.floor(wx * z), Math.floor(-(wy + 1) * z), Math.ceil(z), Math.ceil(z));
    }

    // --- thick pixel limb (lit top / mid / shadow bottom) ---
    function drawLimb(ax, ay, bx, by, halfW, colorFn, z) {
      const dx = bx - ax,
        dy = by - ay;
      const len = Math.hypot(dx, dy) || 1e-6;
      const nx = -dy / len,
        ny = dx / len;
      const steps = Math.max(1, Math.ceil(len * 2.2));
      const cells = new Map();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = ax + dx * t,
          cy = ay + dy * t;
        const pal = colorFn(t);
        for (let w = halfW; w >= -halfW; w--) {
          const wx = Math.round(cx + nx * w);
          const wy = Math.round(cy + ny * w);
          const key = wx + ',' + wy;
          if (cells.has(key)) continue;
          const col = w === halfW ? pal.TOP : w === -halfW ? pal.BOT : pal.MID;
          cells.set(key, col);
        }
      }
      for (const [key, col] of cells) {
        const [wx, wy] = key.split(',').map(Number);
        worldPx(wx, wy, col, z);
      }
    }

    // --- arm renderers (split so a gun hand can wrap the grip) ---
    function drawArmLimbs(shoulder, elbow, hand, z) {
      ctx.save();
      ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
      ctx.scale(FACING, 1);
      drawLimb(shoulder.x, shoulder.y, elbow.x, elbow.y, 1, (t) => (t < 0.45 ? SLEEVE : SKIN), z);
      drawLimb(elbow.x, elbow.y, hand.x, hand.y, 1, () => SKIN, z);
      ctx.restore();
    }
    function drawArmUpper(shoulder, elbow, z) {
      ctx.save();
      ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
      ctx.scale(FACING, 1);
      drawLimb(shoulder.x, shoulder.y, elbow.x, elbow.y, 1, (t) => (t < 0.45 ? SLEEVE : SKIN), z);
      ctx.restore();
    }
    function drawArmForearm(elbow, hand, z) {
      ctx.save();
      ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
      ctx.scale(FACING, 1);
      drawLimb(elbow.x, elbow.y, hand.x, hand.y, 1, () => SKIN, z);
      ctx.restore();
    }
    function drawHand(hand, z) {
      ctx.save();
      ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
      ctx.scale(FACING, 1);
      for (let hx = 0; hx <= 1; hx++)
        for (let hy = 0; hy <= 1; hy++)
          worldPx(
            Math.round(hand.x) - 1 + hx,
            Math.round(hand.y) - 1 + hy,
            hy === 1 ? SKIN.TOP : SKIN.MID,
            z,
          );
      ctx.restore();
    }
    function drawWeaponArm(shoulder, elbow, hand, z) {
      drawArmLimbs(shoulder, elbow, hand, z);
      drawHand(hand, z);
    }

    // --- weapon sprite at a grip world-pos, rotated by aimDeg ---
    function drawWeapon(weapon, gripWX, gripWY, aimDeg, scale, z, hideMag) {
      const a = (aimDeg * Math.PI) / 180;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const [gx, gy] = weapon.grip;
      ctx.save();
      ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
      ctx.scale(FACING, 1);
      for (const run of weapon.runs) {
        if (hideMag && run.mag) continue;
        for (let i = 0; i < run.w; i++) {
          const lx = (run.x + i - gx) * scale;
          const ly = (run.y - gy) * scale;
          const rx = lx * ca - ly * sa;
          const ry = lx * sa + ly * ca;
          const col = run.c || PLASMA[run.pl];
          worldPx(Math.round(gripWX + rx), Math.round(gripWY + ry), col, z);
        }
      }
      ctx.restore();
    }

    // --- holsters: phase-aware z-interleave (backFar/backNear) ---
    function holsterPhase(h) {
      return h.side * FACING > 0 ? 'backNear' : 'backFar';
    }
    function drawHolsters(j, z, phase) {
      const activeKey = curWeapon().key;
      for (const key in HOLSTERS) {
        if (key === activeKey) continue;
        const h = HOLSTERS[key];
        if (holsterPhase(h) !== phase) continue;
        let bx, by;
        if (h.anchor === 'hip') {
          bx = j.hipMid.x;
          by = j.hipMid.y;
        } else {
          const a = packAnchor(j);
          bx = a.x + PACK_TUNE.dx;
          by = a.y + PACK_TUNE.dy;
        }
        drawWeapon(WEAPON_SPRITES[key], bx + h.dx, by + h.dy, h.angle, h.scale, z, false);
      }
    }

    // --- shirt waist fill (torso left edge mirrored to pants width) ---
    const TORSO_LEFT = {};
    for (const r of IDLE_PARTS.torso.runs) if (r.x === -1.5) TORSO_LEFT[r.y] = r.c;
    function drawShirtWaistFill(j, z) {
      ctx.save();
      ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
      ctx.scale(FACING, 1);
      for (const ry in TORSO_LEFT) {
        worldPx(j.shoulderMid.x - 2.5, Math.round(j.shoulderMid.y + Number(ry)), TORSO_LEFT[ry], z);
      }
      ctx.restore();
    }

    // ════════════════════════════════════════════════════════════
    // FX: shell casings + dropped mags (physical sprites that arc,
    // fall, land and persist; flow back while walking).
    // ════════════════════════════════════════════════════════════
    const FLOOR_Y = 0;
    const CASING_G = -55;
    let fireTime = -999;
    let lastMuzzle = { x: 0, y: 0 }; // barrel-tip local rig-units (bullet spawn)
    const bullets = []; // {t,life,x0,d0,h0,x1,d1,h1} world-anchored
    let aimSmooth = 0; // smoothed gun aim angle (deg), tracks locked target
    let shakeTrauma = 0; // 0-1 screen-shake energy, bumped on fire, decays in tick
    let hitstopT = 0; // >0 = sim frozen this many secs (melee impact freeze-frame)
    let slashArc = null; // {pts:[{wx,depth,h}], spawnT, life} bright crescent on impact
    const smokePuffs = []; // {wx,depth,h,spawnT,life,shape} world-anchored
    const MAX_SMOKE = 48;
    // Smoke puff shapes: [dx, dy, tone] - tone 0 light core, 1 darker.
    const SMOKE_SHAPES = [
      [
        [0, 0, 0],
        [1, 0, 1],
        [-1, 0, 1],
        [0, -1, 1],
        [1, -1, 1],
      ],
      [
        [0, 0, 0],
        [-1, 0, 1],
        [0, 1, 1],
        [1, -1, 1],
        [-1, 1, 1],
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [-1, -1, 1],
        [0, 1, 1],
        [1, 0, 1],
      ],
    ];
    function fire() {
      fireTime = Date.now() / 1000;
      Sfx.bolt();
      shakeTrauma = Math.min(1, shakeTrauma + TUNING.SHAKE_FIRE); // recoil punch
    }
    function drawMuzzleFlash(mx, my, aimDeg, env, z) {
      const aR = (aimDeg * Math.PI) / 180,
        c = Math.cos(aR),
        s = Math.sin(aR);
      const core = '#ffffff',
        mid = '#bdf3ff',
        tip = '#86e6f3';
      ctx.save();
      ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
      ctx.scale(FACING, 1);
      const px = (fx, fy, col) => {
        const wx = mx + (fx * c - fy * s);
        const wy = my + (fx * s + fy * c);
        worldPx(Math.round(wx), Math.round(wy), col, z);
      };
      px(0, 0, core);
      px(1, 0, core);
      if (env > 0.25) {
        px(2, 0, mid);
        px(1, 1, mid);
        px(1, -1, mid);
      }
      if (env > 0.55) {
        px(3, 0, tip);
        px(2, 1, tip);
        px(2, -1, tip);
        px(0, 1, mid);
        px(0, -1, mid);
      }
      ctx.restore();
    }

    // ════════════════════════════════════════════════════════════
    // MELEE: 3 keyframed swings (hand offset + angle), smoothstep
    // interpolated, plus a fading blade-tip trail.
    // ════════════════════════════════════════════════════════════
    // ════════════════════════════════════════════════════════════
    // MELEE: 4 keyframed swings. Each key carries the lead-hand
    // offset (dx fwd, dy up), a blade angle flourish (ang), and a
    // body LUNGE (lx, rig-units the whole rig steps forward into the
    // strike). Timing is shaped for weight: a slow anticipation
    // windup, a fast snap on the strike, a short follow-through, then
    // an eased recovery. strikeT marks the contact moment (impact
    // spark + the snappiest part of the motion).
    // ════════════════════════════════════════════════════════════
    const MELEE_ATTACKS = [
      // Diagonal downward slash.
      {
        name: 'slash',
        dur: 0.46,
        strikeT: 0.44,
        keys: [
          { t: 0.0, dx: 0, dy: 0, ang: 0, lx: 0 },
          { t: 0.32, dx: -4, dy: 5, ang: 22, lx: -1.2 }, // windup: cock back + up, weight back
          { t: 0.44, dx: 5.5, dy: -2, ang: -22, lx: 3.2 }, // STRIKE: snap down-forward + lunge in
          { t: 0.56, dx: 5, dy: -4, ang: -32, lx: 2.8 }, // follow-through
          { t: 1.0, dx: 0, dy: 0, ang: 0, lx: 0 }, // recover
        ],
      },
      // Straight stab.
      {
        name: 'thrust',
        dur: 0.4,
        strikeT: 0.44,
        keys: [
          { t: 0.0, dx: 0, dy: 0, ang: 0, lx: 0 },
          { t: 0.3, dx: -3.5, dy: 1, ang: -38, lx: -1.8 }, // chamber: draw back, level blade
          { t: 0.44, dx: 6.5, dy: -0.5, ang: -58, lx: 4.2 }, // THRUST: explode forward, deep lunge
          { t: 0.56, dx: 6.5, dy: -0.5, ang: -58, lx: 4 }, // hold the extension
          { t: 1.0, dx: 0, dy: 0, ang: 0, lx: 0 }, // retract
        ],
      },
      // Vertical overhead chop.
      {
        name: 'overhead',
        dur: 0.52,
        strikeT: 0.5,
        keys: [
          { t: 0.0, dx: 0, dy: 0, ang: 0, lx: 0 },
          { t: 0.34, dx: -2.5, dy: 6.5, ang: 42, lx: -1.2 }, // raise overhead
          { t: 0.5, dx: 4.5, dy: -4, ang: -42, lx: 3.2 }, // CHOP down-forward
          { t: 0.62, dx: 4.5, dy: -5.5, ang: -58, lx: 2.6 }, // follow-through
          { t: 1.0, dx: 0, dy: 0, ang: 0, lx: 0 }, // recover
        ],
      },
      // Rising upward slash.
      {
        name: 'rising',
        dur: 0.46,
        strikeT: 0.46,
        keys: [
          { t: 0.0, dx: 0, dy: 0, ang: 0, lx: 0 },
          { t: 0.32, dx: -3.5, dy: -3, ang: -18, lx: -1.2 }, // low windup
          { t: 0.46, dx: 3.5, dy: 5.5, ang: 38, lx: 2.8 }, // RISE: up-forward
          { t: 0.58, dx: 4.5, dy: 7, ang: 50, lx: 2.2 }, // follow-through
          { t: 1.0, dx: 0, dy: 0, ang: 0, lx: 0 }, // recover
        ],
      },
    ];
    let meleeAttack = -1;
    let meleeStart = -999;
    let meleeStruck = false; // has this swing fired its impact spark yet?
    const meleeTrail = [];
    const TRAIL_LIFE = 0.16;
    const meleeSparks = []; // {wx, depth, h, spawnT, life, rays}
    function startAttack(i) {
      meleeAttack = i;
      meleeStart = Date.now() / 1000;
      meleeStruck = false;
    }
    function meleePose(t) {
      if (meleeAttack < 0) return { dx: 0, dy: 0, ang: 0, lx: 0 };
      const atk = MELEE_ATTACKS[meleeAttack];
      const p = (t - meleeStart) / atk.dur;
      if (p >= 1) {
        meleeAttack = -1;
        return { dx: 0, dy: 0, ang: 0, lx: 0 };
      }
      const k = atk.keys;
      let i = 0;
      while (i < k.length - 2 && p > k[i + 1].t) i++;
      const a = k[i],
        b = k[i + 1];
      const seg = b.t - a.t || 1;
      let f = (p - a.t) / seg;
      f = Math.max(0, Math.min(1, f));
      const e = f * f * (3 - 2 * f); // smoothstep
      return {
        dx: a.dx + (b.dx - a.dx) * e,
        dy: a.dy + (b.dy - a.dy) * e,
        ang: a.ang + (b.ang - a.ang) * e,
        lx: a.lx + (b.lx - a.lx) * e,
      };
    }
    // Impact spark - a small radial burst at the blade tip on contact.
    function spawnMeleeSpark(wx, depth, h) {
      const rays = [];
      const n = 6 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        rays.push({ ax: Math.cos(ang), ay: Math.sin(ang) * 0.8, spd: 7 + Math.random() * 11 });
      }
      meleeSparks.push({ wx, depth, h, spawnT: Date.now() / 1000, life: 0.17, rays });
    }
    function drawMeleeSparks(t, z) {
      for (const s of meleeSparks) {
        const age = t - s.spawnT;
        if (age > s.life) continue;
        const k = 1 - age / s.life;
        const baseX = sx(s.wx);
        const baseY = sy(s.depth) - s.h * z;
        const col = k > 0.6 ? '#fffbe6' : k > 0.3 ? '#ffe79a' : '#ff8a2a';
        const blk = Math.max(1, Math.round(z * 0.7));
        ctx.fillStyle = col;
        for (const r of s.rays) {
          const dist = r.spd * age * z; // screen px traveled
          ctx.fillRect(Math.round(baseX + r.ax * dist), Math.round(baseY + r.ay * dist), blk, blk);
        }
        if (k > 0.65) {
          // bright flash core on the first frames
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.round(baseX), Math.round(baseY), blk, blk);
        }
      }
    }
    // World-anchored blade-swing trail: a fading smear that's
    // brightest + leading at the newest points, projected through
    // the camera so it stays welded to where the blade swept.
    function drawMeleeTrail(t, z) {
      if (meleeTrail.length < 2) return;
      const blk = Math.ceil(z);
      for (let i = 0; i < meleeTrail.length; i++) {
        const pnt = meleeTrail[i];
        const age = t - pnt.t;
        if (age > TRAIL_LIFE) continue;
        const a = 1 - age / TRAIL_LIFE;
        const lead = meleeTrail.length > 1 ? i / (meleeTrail.length - 1) : 1; // 0 old .. 1 new
        const bright = Math.min(1, a * (0.35 + 0.65 * lead));
        const col =
          bright > 0.6
            ? `rgba(245,250,255,${bright.toFixed(3)})`
            : `rgba(200,225,245,${bright.toFixed(3)})`;
        const px = sx(pnt.wx);
        const py = Math.round(sy(pnt.depth) - pnt.h * z);
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(px), py, blk, blk);
        if (i < meleeTrail.length - 1) {
          const n = meleeTrail[i + 1];
          const mx = sx((pnt.wx + n.wx) / 2);
          const my = Math.round((sy(pnt.depth) - pnt.h * z + sy(n.depth) - n.h * z) / 2);
          ctx.fillRect(Math.round(mx), my, blk, blk);
        }
      }
    }

    // ════════════════════════════════════════════════════════════
    // RELOAD: support hand drops, grabs a mag, seats it, returns.
    // Old mag ejects from the magwell + falls to the floor.
    // ════════════════════════════════════════════════════════════
    const RELOAD = {
      pistol: {
        dur: 1.0,
        seatT: 0.72,
        keys: [
          { t: 0.0, dx: 0, dy: 0, mag: 0 },
          { t: 0.18, dx: -2, dy: -6, mag: 0 },
          { t: 0.3, dx: -2, dy: -6, mag: 1 },
          { t: 0.52, dx: 3.5, dy: -3, mag: 1 },
          { t: 0.64, dx: 3.5, dy: -1.25, mag: 1 },
          { t: 0.72, dx: 3.5, dy: -1.25, mag: 0 },
          { t: 1.0, dx: 0, dy: 0, mag: 0 },
        ],
      },
      rifle: {
        dur: 1.1,
        seatT: 0.74,
        keys: [
          { t: 0.0, dx: 0, dy: 0, mag: 0 },
          { t: 0.18, dx: -3, dy: -6, mag: 0 },
          { t: 0.32, dx: -3, dy: -6, mag: 1 },
          { t: 0.54, dx: -3, dy: -3, mag: 1 },
          { t: 0.66, dx: -3, dy: -1.6, mag: 1 },
          { t: 0.74, dx: -3, dy: -1.6, mag: 0 },
          { t: 1.0, dx: 0, dy: 0, mag: 0 },
        ],
      },
    };
    let reloading = false;
    let reloadStart = -999;
    let magDropped = false;
    const RELEASE_T = 0.08;
    function startReload() {
      if (reloading) return;
      const w = curWeapon();
      if (w.melee || !RELOAD[w.key]) return;
      if (w.ammo >= w.maxAmmo) return;
      reloading = true;
      reloadStart = Date.now() / 1000;
      magDropped = false;
      Sfx.reload();
    }
    function reloadPose(t) {
      const rl = RELOAD[curWeapon().key];
      if (!rl) return { dx: 0, dy: 0, mag: 0 };
      const p = (t - reloadStart) / rl.dur;
      if (p >= 1) {
        if (reloading) {
          curWeapon().ammo = curWeapon().maxAmmo;
          reloading = false;
        }
        return { dx: 0, dy: 0, mag: 0 };
      }
      const k = rl.keys;
      let i = 0;
      while (i < k.length - 2 && p > k[i + 1].t) i++;
      const a = k[i],
        b = k[i + 1];
      const seg = b.t - a.t || 1;
      let f = (p - a.t) / seg;
      f = Math.max(0, Math.min(1, f));
      const e = f * f * (3 - 2 * f);
      return {
        dx: a.dx + (b.dx - a.dx) * e,
        dy: a.dy + (b.dy - a.dy) * e,
        mag: f < 0.5 ? a.mag : b.mag,
      };
    }
    // energy charge cell (glowing) swapped in, drained cell ejected out
    const CELL_PX = [
      { dx: -0.5, dy: 1.5, c: '#9aa6b2' },
      { dx: 0.5, dy: 1.5, c: '#6b7480' },
      { dx: -0.5, dy: 0.5, c: '#bdf3ff' },
      { dx: 0.5, dy: 0.5, c: '#86e6f3' },
      { dx: -0.5, dy: -0.5, c: '#86e6f3' },
      { dx: 0.5, dy: -0.5, c: '#23607f' },
      { dx: -0.5, dy: -1.5, c: '#2b3039' },
      { dx: 0.5, dy: -1.5, c: '#1b1f26' },
    ];
    const SPENT_PX = [
      { dx: -0.5, dy: 1.5, c: '#6b7480' },
      { dx: 0.5, dy: 1.5, c: '#4a525c' },
      { dx: -0.5, dy: 0.5, c: '#3a4048' },
      { dx: 0.5, dy: 0.5, c: '#2b3039' },
      { dx: -0.5, dy: -0.5, c: '#2b3039' },
      { dx: 0.5, dy: -0.5, c: '#1b1f26' },
      { dx: -0.5, dy: -1.5, c: '#1b1f26' },
      { dx: 0.5, dy: -1.5, c: '#161a20' },
    ];
    function drawMagSprite(cx, cy, ang, z, spent = false) {
      const ca = Math.cos(ang),
        sa = Math.sin(ang);
      const pxset = spent ? SPENT_PX : CELL_PX;
      ctx.save();
      ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
      ctx.scale(FACING, 1);
      for (const px of pxset) {
        const rx = px.dx * ca - px.dy * sa;
        const ry = px.dx * sa + px.dy * ca;
        worldPx(Math.round(cx + rx), Math.round(cy + ry), px.c, z);
      }
      if (!spent) {
        worldPx(Math.round(cx), Math.round(cy + 2.5), 'rgba(134,230,243,0.45)', z);
        worldPx(Math.round(cx), Math.round(cy - 2.5), 'rgba(35,96,127,0.40)', z);
      }
      ctx.restore();
    }
    function drawVent(vx, vy, vp, z) {
      const rise = vp * 4.5;
      const a = Math.sin(Math.min(1, Math.max(0, vp)) * Math.PI);
      if (a <= 0.02) return;
      ctx.save();
      ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
      ctx.scale(FACING, 1);
      const puff = (dx, dy, al) =>
        worldPx(
          Math.round(vx + dx),
          Math.round(vy + dy + rise),
          `rgba(189,243,255,${Math.min(1, al * a).toFixed(3)})`,
          z,
        );
      puff(0, 0, 0.95);
      puff(-1, 0, 0.6);
      puff(1, 0, 0.6);
      puff(0, 1, 0.8);
      puff(-1, 1, 0.45);
      puff(1, 1, 0.45);
      puff(0, 2, 0.6);
      puff(-2, 2, 0.3 * vp);
      puff(2, 2, 0.3 * vp);
      puff(0, 3, 0.4 * vp);
      ctx.restore();
    }
    function drawMag(hx, hy, z) {
      drawMagSprite(hx, hy - 1.5, 0, z);
    }
    const droppedMags = [];
    const MAX_MAGS = 10;
    function spawnDroppedMag(ox, oy) {
      const z = pose.zoom;
      const vx = (Math.random() - 0.5) * 2;
      const vy = 0.5 + Math.random() * 1.5;
      const a = 0.5 * CASING_G,
        b = vy,
        cc = oy - FLOOR_Y;
      const tLand = (-b - Math.sqrt(b * b - 4 * a * cc)) / (2 * a);
      droppedMags.push({
        spawnT: Date.now() / 1000,
        px0: player.x + facing * ox * z,
        depth: player.y,
        ox,
        oy,
        vx,
        vy,
        tLand,
        xLand: ox + vx * tLand,
        facing,
        spinRate: (4 + Math.random() * 5) * (Math.random() < 0.5 ? -1 : 1),
        spinPhase: Math.random() * Math.PI * 2,
        restAng: Math.PI / 2 + (Math.random() - 0.5) * 0.5,
      });
      if (droppedMags.length > MAX_MAGS) droppedMags.shift();
    }
    function drawDroppedMags(t, z) {
      for (const m of droppedMags) {
        const tt = t - m.spawnT;
        if (tt < 0) continue;
        let cx, cy, ang;
        if (tt < m.tLand) {
          cx = m.ox + m.vx * tt;
          cy = m.oy + m.vy * tt + 0.5 * CASING_G * tt * tt;
          ang = m.spinPhase + m.spinRate * tt;
        } else {
          cx = m.xLand;
          cy = FLOOR_Y + 0.5;
          ang = m.restAng;
        }
        // World-anchored mag sprite, projected through the camera.
        const baseY = sy(m.depth);
        const ca = Math.cos(ang),
          sa = Math.sin(ang);
        for (const px of SPENT_PX) {
          const rx = px.dx * ca - px.dy * sa;
          const ry = px.dx * sa + px.dy * ca;
          const worldX = m.px0 + m.facing * (cx + rx - m.ox) * z;
          ctx.fillStyle = px.c;
          ctx.fillRect(
            sx(worldX),
            baseY - Math.floor((cy + ry + 1) * z),
            Math.ceil(z),
            Math.ceil(z),
          );
        }
      }
    }

    // --- player -----------------------------------------------------
    // x = world horizontal (scrolls), y = depth within corridor (0..DEPTH).
    // Level start: the player's landed ship sits at the far left — the "you came
    // from here" anchor. The player spawns just to its right, facing right, and
    // can't walk back past the ship, so the only way is forward. No wall.
    const WORLD_LEFT = 0; // world x of the level's left origin (the ship parks here)
    const landedShip = generateShip(defaultShipSpec()).side; // { w, h, anchorX, runs }
    // Ship size/position + the left walk wall are live (driven by TUNING via
    // the tuning sliders), so these are getters recomputed on read rather than
    // load-time consts. Only the hull cell-geometry stays fixed.
    const SHIP_CELL_W = landedShip.runs.reduce((m, r) => Math.max(m, r.x + r.w), 0); // hull width in cells
    const SHIP_Y_MIN = landedShip.runs.reduce((m, r) => Math.min(m, r.y), Infinity); // lowest hull row (seat it on the ground)
    const shipPxW = () => SHIP_CELL_W * TUNING.SHIP_SCALE; // visible hull width (px)
    const shipRight = () => TUNING.SHIP_WORLD_X + shipPxW(); // ship's right edge (world x)
    const playerStartX = () => shipRight() + 30; // spawn just right of the ship
    const playerLeftBound = () => shipRight() + TUNING.PLAYER_LEFT_GAP; // can't walk back into the ship
    const camLeftMin = () => (W >> 1) + (shipPxW() >> 1); // half the ship hangs off the left edge
    const player = {
      x: playerStartX(),
      y: corridorDepth() * 0.5,
      vx: 0,
      vy: 0,
      targetVx: 0,
      targetVy: 0,
      targetFacingDir: 1,
      renderFacing: 1,
      hp: TUNING.PLAYER_HP,
      attackCd: 0, // time until next attack allowed
      attackAnimT: -1, // >=0 while a melee/fire flash plays
      // --- combat FSM + stamina (souls-lite core) ---
      state: 'free', // 'free' | 'dodge' (more states added per increment)
      stamina: TUNING.STAMINA_MAX,
      staminaRegenT: 0, // regen pause countdown after a spend
      invuln: false, // true during the dodge i-frame window
      dodgeT: 0, // elapsed roll time
      dodgeX: 0, // committed roll direction (world)
      dodgeY: 0,
      stateT: 0, // generic timer for the current state (heal/hurt)
      healCharges: TUNING.HEAL_CHARGES,
      healed: false, // hp granted this heal yet
      attackBufT: 0, // >0 = a queued attack press is alive
      comboStep: 0, // melee combo index
      comboWindow: 0, // >0 = chain window open after a swing
    };
    // dodge afterimage trail (world positions during a roll, newest last)
    const dodgeTrail = [];

    const enemies = []; // {x, y, hp, hitCd, dead}
    const pickups = []; // {x, y, type:'hp'|'ammo'}
    // (ranged fire spawns world-anchored pixel bullets - see `bullets`)
    let spawnTimer = 1.0;

    // --- rig driver -------------------------------------------------
    let facing = 1,
      mode = 'idle',
      af = 0;
    const pose = createDefaultPose();
    // pose.zoom is synced from TUNING.ZOOM every tick (live slider).
    // The module-level init() below wires canvas/ctx; drawPlayer
    // overrides originX/Y each frame.
    init({ canvas, originX: W / 2, originY: TUNING.CORRIDOR_TOP });

    // world -> screen. camX follows the player so they stay centered
    // horizontally; depth maps straight onto the corridor band (no
    // vertical camera scroll - this keeps the narrow corridor framing).
    // Integer-snapped camera and smoothed cadence speed. camX is
    // recomputed each tick from player.x (rounded); the world scrolls
    // in whole pixels per frame so floor stripes + actors don't
    // shimmer between rounding boundaries. visualSpeed lags behind
    // the noisy instantaneous speed so the walk-cycle phase doesn't
    // twitch when the joystick + velocity smoothing wobble it.
    // camFollowX + lookAheadX are the FLOAT camera position; camX
    // is the rounded integer used for actor rendering. Floor stripes
    // use the float (sub-pixel) so the ground glides between steps.
    let camX = 0;
    let camFollowX = camLeftMin(); // start clamped left so the ship frames the start
    let lookAheadX = 0;
    let visualSpeed = 0;
    let lastWalkPhase = 0;
    let speedLineSpawnT = 0;
    const particles = []; // {x (world), y (depth), t, life, kind, ...}
    // Locomotion juice state - all driven by the tick loop and read
    // by drawPlayer. Only the PLAYER bobs (per-character
    // bob, not full camera bob) so enemies / pickups / floor stay
    // visually stable while the player visibly bounces with each step.
    let playerBobY = 0; // total integer Y offset on the player rig
    let camYBob = 0; // smooth sin component of bob (twice walk cycle)
    let stepImpulse = 0; // sharp foot-plant impulse, decays each frame
    let lastMode = 'idle'; // for detecting idle<->walk transitions (squash)
    const squash = { t: 999, amount: 0 }; // t>=DUR means inactive
    let lastSpeed = 0; // previous tick's speed (skid detection)
    let skidCooldown = 0; // prevents skid retriggering every frame

    const sx = (wx) => Math.round(wx) - camX + (W >> 1);
    const sy = (depth) => Math.round(TUNING.CORRIDOR_TOP + depth); // feet Y

    // =========================================================
    // Spawning + AI
    // =========================================================
    function spawnEnemy() {
      if (enemies.length >= TUNING.MAX_ENEMIES) return;
      // spawn just off either screen edge, at a random corridor depth
      const side = Math.random() < 0.5 ? -1 : 1;
      let ex = player.x + side * (W / 2 + 30);
      if (ex < playerLeftBound()) ex = player.x + (W / 2 + 30); // never spawn behind the ship
      const ey = Math.random() * corridorDepth();
      const hp = TUNING.ENEMY_HP;
      enemies.push({
        x: ex,
        y: ey,
        hp,
        maxHp: hp,
        dead: false,
        state: 'approach', // approach | windup | strike | recover | stagger
        stateT: 0,
        struck: false,
        poise: TUNING.ENEMY_POISE,
        kbx: 0,
        face: -1,
      });
    }

    function dropPickup(x, y) {
      const type = Math.random() < 0.5 ? 'hp' : 'ammo';
      pickups.push({ x, y, type });
    }

    // apply a hit to an enemy: damage, knockback, poise -> stagger, death + drop
    function damageEnemy(e, dmg, knock, poiseDmg) {
      if (e.dead) return;
      e.hp -= dmg;
      const away = e.x >= player.x ? 1 : -1;
      e.kbx = (e.kbx || 0) + away * knock;
      e.poise = (e.poise == null ? TUNING.ENEMY_POISE : e.poise) - (poiseDmg || 0);
      if (e.poise <= 0 && e.state !== 'stagger') {
        e.state = 'stagger';
        e.stateT = 0;
        e.poise = TUNING.ENEMY_POISE;
      }
      if (e.hp <= 0) {
        e.dead = true;
        dropPickup(e.x, e.y);
      }
    }
    // damage the player from an enemy strike (knockback + stagger, interrupts heal)
    function hurtPlayer(dmg, fromFace) {
      if (player.invuln || player.state === 'dead') return;
      player.hp = Math.max(0, player.hp - dmg);
      shakeTrauma = Math.min(1, shakeTrauma + 0.5);
      hitstopT = Math.max(hitstopT, 0.04);
      meleeAttack = -1; // a hit interrupts your swing
      if (player.state === 'heal' || player.state === 'free') {
        player.state = 'hurt';
        player.stateT = 0;
        player.vx = fromFace * 70;
        player.vy = 0;
      }
    }

    // =========================================================
    // Combat - auto target + attack
    // =========================================================
    function nearestEnemyInRange(range) {
      let best = null,
        bestD = Infinity;
      for (const e of enemies) {
        if (e.dead) continue;
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= range && d < bestD) {
          bestD = d;
          best = e;
        }
      }
      return best ? { e: best, d: bestD } : null;
    }

    function doAttack(target) {
      const w = curWeapon();
      if (target) player.targetFacingDir = target.e.x >= player.x ? 1 : -1;
      player.attackAnimT = 0;
      if (w.melee) {
        // Sequential combo: a press inside the chain window advances to the next
        // swing; otherwise it resets to the opener. Damage is hitbox-gated on the
        // strike frame (see drawPlayer), so windup + recovery are committal.
        const seq = player.comboWindow > 0 ? (player.comboStep + 1) % MELEE_ATTACKS.length : 0;
        player.comboStep = seq;
        player.comboWindow = 0;
        startAttack(seq);
        Sfx.melee(seq);
        player.attackCd = MELEE_ATTACKS[seq].dur * 0.6; // buffer the next before full recovery
      } else {
        w.ammo -= 1;
        fire(); // recoil envelope + muzzle flash + ejected casing
        const z = pose.zoom;
        const bx0 = player.x + facing * lastMuzzle.x * z;
        const tx = target ? target.e.x : player.x + facing * w.range;
        const ty = target ? target.e.y : player.y;
        bullets.push({
          t: 0,
          life: 0.07,
          x0: bx0,
          d0: player.y,
          h0: lastMuzzle.y,
          x1: tx,
          d1: ty,
          h1: 6,
        });
        spawnSmokeTrail(bx0, player.y, lastMuzzle.y, tx, ty, 6);
        if (target) damageEnemy(target.e, w.dmg, TUNING.MELEE_KNOCK * 0.4, 1);
        player.attackCd = TUNING.RANGED_CD;
      }
    }

    // =========================================================
    // Orbital sky background (parallax) — the star + nearby bodies as
    // seen from the surface you're standing on, with a TRUE time-of-day:
    // the surface body's own rotation sweeps the star across the sky, and
    // the body→star direction (which drifts as it orbits) sets noon. Real
    // orbital rate (gameClock advances at wall-clock speed).
    // =========================================================
    const SKY = {
      SPREAD: 0.62, // horizontal spread: |az|=PI/2 lands this fraction of W from centre
      SUN_PARALLAX: 0.02, // how much the (very distant) sun drifts as you walk
      BODY_PARALLAX: 0.12, // nearby-body horizontal parallax per walked px
      HORIZON_FRAC: 0.96, // sun-at-zenith height as a fraction of the sky band
    };
    const TAU = Math.PI * 2;
    // Ground + mid-distance "outskirts" layer, lit by the same sun as the sky.
    const SURF = {
      // near terrain (the bottom band in front of the walk line) — its own zone
      NEAR_CREST: 26, // max crest height (px) where it's a rock wall
      // foreground rock formations / canyon walls that rise ABOVE the walk
      // line and OCCLUDE the player (drawn after actors). Sparse.
      FORM_SPAN: 200, // world-px spacing between formation slots
      FORM_GAP: 50, // % of slots left empty (gaps between formations)
      FORM_SPAWN_CLEAR: 240, // world-px right of WORLD_LEFT kept free of formations (spawn area)
      FORM_W_MIN: 22,
      FORM_W_MAX: 66,
      FORM_PEAK_MIN: 30, // min px the peak rises ABOVE the near edge (bot)
      FORM_PEAK_MAX: 205, // tall ones reach up like canyon walls
    };
    // Sun lighting + base palette stashed by drawSky each frame so the ground +
    // outskirts share ONE consistent light (drawSky runs first in drawArena).
    const SURF_LIGHT = {
      day: 1,
      dusk: 0,
      night: 0,
      sunElev: 1,
      sunX: 0,
      base: [120, 120, 115],
      horiz: [120, 150, 175],
      kind: 'moon', // scorched | ice | temperate | barren | moon — drives surface features
      bodySeed: 1, // per-body hash (systemSeed|bodyId) — reshuffles terrain LAYOUT so two bodies of the same kind differ; set in drawSky
    };

    // =========================================================
    // Pixel-art environment toolkit — a unifying layer so the ground, near
    // terrain, formations + outskirts share ONE palette, light, pixel grid and
    // rock-shading language. Built for a chunky, deliberate pixel-art look that
    // sits with the ZOOM-2.5 actors, with heavy per-surface variation.
    // =========================================================
    const PX = 2; // environment texel — chunky on purpose (actors are ~2.5)
    const qz = (v) => Math.round(v / PX) * PX; // quantise to the texel grid
    const cl255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
    const mixC = (a, b, t) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    const rgbOf = (c) => `rgb(${cl255(c[0]) | 0},${cl255(c[1]) | 0},${cl255(c[2]) | 0})`;
    // fast integer hash + value noise (no string alloc in hot loops)
    function ihash(x, y) {
      let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) >>> 0;
      h = (h ^ (h >>> 13)) >>> 0;
      h = Math.imul(h, 1274126177) >>> 0;
      return (h ^ (h >>> 16)) >>> 0;
    }
    const ih01 = (x, y) => ihash(x, y) / 4294967296;
    function vnoise(x, layer) {
      const xi = Math.floor(x),
        f = x - xi,
        t = f * f * (3 - 2 * f);
      return ih01(xi, layer) * (1 - t) + ih01(xi + 1, layer) * t;
    }
    function fnoise(x, layer, oct) {
      let s = 0,
        amp = 0.5,
        fr = 1,
        norm = 0;
      for (let i = 0; i < oct; i++) {
        s += vnoise(x * fr, layer + i * 131) * amp;
        norm += amp;
        amp *= 0.5;
        fr *= 2;
      }
      return s / norm;
    }
    // 4x4 ordered (Bayer) dither — gives banded pixel-art gradients instead of
    // smooth canvas gradients. Returns true => use colour B at this texel.
    const BAYER4 = [
      [0, 8, 2, 10],
      [12, 4, 14, 6],
      [3, 11, 1, 9],
      [15, 7, 13, 5],
    ];
    const ditherB = (px, py, t) => t * 16 > BAYER4[(py / PX) & 3][(px / PX) & 3] + 0.5;

    // ----- per-frame palette: a hue-shifted ramp tied to the live skylight -----
    // RAMP[0..6]: deepShadow, dark, midDark, mid, light, hi, rim. Shadows pull
    // toward the sky's ambient (cohesion with the sky); highlights toward the
    // warm sun. ACCENT is the per-surface signature colour (lava/frost/moss),
    // EMISSIVE keeps it bright as the ramp darkens (glowing lava at night).
    let RAMP = [];
    let RAMP_S = []; // per-frame rgb() strings for RAMP — avoids per-texel alloc
    let ACCENT = [200, 200, 200];
    let ACCENT_S = 'rgb(200,200,200)';
    let EMBER_S = '',
      EMBER09_S = ''; // cached emissive-accent strings (scorched lava)
    let EMISSIVE = false;
    const RF = [0.3, 0.45, 0.62, 0.82, 1.02, 1.24, 1.5];
    // Foliage + bark material ramps (deep..rim) for temperate vegetation. Lit
    // live through the same lightStop pipeline as rock (built in buildPalette),
    // so trees read across day/dusk/night exactly like the rest of the scene.
    // Foliage + bark material ramps PER temperate ground variant, so vegetation
    // matches the world it grows on: verdant=green/brown, arid=dry olive/pale
    // wood, alien=violet flora/grey-purple wood. Selected by the SAME index that
    // picks the ground ramp (kindRamp6), then lit live by lightStop, so trees
    // read across day/dusk/night exactly like the rest of the scene.
    const FOLIAGE_VARIANTS = {
      verdant: [
        [19, 35, 13],
        [31, 58, 20],
        [49, 90, 32],
        [76, 128, 48],
        [111, 168, 72],
        [151, 200, 104],
      ],
      arid: [
        [34, 38, 15],
        [54, 63, 22],
        [86, 99, 36],
        [126, 140, 58],
        [168, 176, 88],
        [205, 203, 132],
      ],
      alien: [
        [30, 14, 42],
        [52, 24, 70],
        [84, 40, 110],
        [122, 58, 156],
        [168, 92, 198],
        [204, 132, 228],
      ],
    };
    const BARK_VARIANTS = {
      verdant: [
        [22, 15, 8],
        [39, 26, 14],
        [62, 42, 22],
        [90, 62, 34],
        [124, 88, 54],
        [160, 122, 76],
      ],
      arid: [
        [28, 22, 14],
        [47, 38, 26],
        [74, 60, 40],
        [106, 88, 60],
        [142, 122, 84],
        [184, 164, 120],
      ],
      alien: [
        [20, 16, 26],
        [36, 30, 46],
        [58, 50, 70],
        [86, 74, 100],
        [118, 106, 136],
        [154, 142, 176],
      ],
    };
    // Which tree forms grow on each variant — composition keyed to the world:
    // verdant lush + flowering/weeping/palm, arid dry/sparse + cactus/palm,
    // alien exotic + fungi/blooms. Weighted by repetition; verdant is fallback.
    const TREE_MIX = {
      verdant: [
        'conifer',
        'conifer',
        'broad',
        'broad',
        'columnar',
        'bush',
        'bare',
        'flowering',
        'weeping',
        'palm',
      ],
      arid: [
        'umbrella',
        'umbrella',
        'columnar',
        'bush',
        'bare',
        'snag',
        'cactus',
        'cactus',
        'palm',
      ],
      alien: [
        'broad',
        'columnar',
        'conifer',
        'bush',
        'umbrella',
        'bare',
        'mushroom',
        'mushroom',
        'flowering',
      ],
    };
    let FOLIAGE_S = []; // per-frame lit rgb() strings (temperate only)
    let BARK_S = [];
    let BLOSSOM_S = ''; // per-frame lit blossom/flower accent (temperate only)
    let TEMPERATE_VARIANT = 'verdant'; // resolved per body in buildPalette
    function shadeAt(base, f, ambient, sunWarm) {
      const lit = 0.26 + 0.74 * SURF_LIGHT.day;
      let c = [base[0] * f * lit, base[1] * f * lit, base[2] * f * lit];
      if (f < 1) c = mixC(c, ambient, (1 - f) * 0.5);
      else c = mixC(c, sunWarm, Math.min(0.55, (f - 1) * 0.75));
      const n = SURF_LIGHT.night;
      c = [
        c[0] * (1 - n) + (c[0] * 0.35 + 14) * n,
        c[1] * (1 - n) + (c[1] * 0.4 + 20) * n,
        c[2] * (1 - n) + (c[2] * 0.55 + 42) * n,
      ];
      const d = SURF_LIGHT.dusk * 0.5;
      c[0] += (255 - c[0]) * d * 0.4;
      c[2] -= c[2] * d * 0.3;
      return [cl255(c[0]), cl255(c[1]), cl255(c[2])];
    }
    // ----- per-type material ramps (cohesive with the sky body) -----
    // Each surface kind maps to the celestial 6-stop ramp(s) for that material
    // (deep..rim), so the ground reads as the same rock/ice/crust as the planet
    // overhead instead of a generic colour-derived grey. A variant is picked
    // deterministically from the instance colour and the ramp is tinted toward
    // that colour, so two worlds of one type still differ (moon stays neutral
    // grey, a rust world stays warm). barren is split warm/cool so it never
    // looks like the moon. Stops are lit live (day/dusk/night) by lightStop.
    const RAMP_VARIANTS = {
      scorched: [SCORCHED_CRUST_RGB],
      ice: Object.values(ICE_RAMP_RGB),
      temperate: Object.values(TEMPERATE_LAND_RAMP_RGB),
      moon: [ROCK_RAMP_RGB.lunar, MOON_REGOLITH_RGB, ROCK_RAMP_RGB.basalt],
      barren: [ROCK_RAMP_RGB.rust, ROCK_RAMP_RGB.basalt],
    };
    // Map the body you LANDED on to a surface ramp-kind. Planets carry
    // planetType (scorched/ice/temperate/barren); moons carry only type:'moon'
    // (computeOrbits doesn't tag moons with a planetType). Everything resolves
    // to a key present in RAMP_VARIANTS so the ground reads as that world's
    // own material — no silent fall-through to lunar. gas_giant isn't landable.
    function surfaceKindFor(B) {
      const t = (B && (B.planetType || B.type)) || 'moon';
      if (RAMP_VARIANTS[t]) return t;
      if (t === 'moon' || t === 'planet') return 'moon';
      return 'moon'; // unknown/future type → neutral rock until it has a ramp
    }
    function kindRamp6(kind, base) {
      const set = RAMP_VARIANTS[kind] || [ROCK_RAMP_RGB.lunar];
      // Pick the variant per BODY (not by base-colour sum): the generator gives
      // every moon one base, so a sum-keyed pick locks all moons to one ramp.
      // bodySeed gives each body a reliably different rock palette that survives
      // the lighting model (unlike a base tint, which it compresses away).
      const canon = set[(SURF_LIGHT.bodySeed >>> 3) % set.length];
      const w = kind === 'scorched' ? 0.14 : 0.22; // crust stays dark; others carry more hue
      return canon.map((c) => mixC(c, base, w));
    }
    // Day/dusk/night transform applied to an already-final ramp stop (same
    // light model as shadeAt, minus the base*f synthesis): global dimming by
    // day, shadow stops pull to skylight ambient + highlight stops to the warm
    // sun, night lifts the blues, dusk warms. f = the stop's RF brightness.
    function lightStop(col, f, ambient, sunWarm) {
      const lit = 0.26 + 0.74 * SURF_LIGHT.day;
      let c = [col[0] * lit, col[1] * lit, col[2] * lit];
      if (f < 1) c = mixC(c, ambient, (1 - f) * 0.5);
      else c = mixC(c, sunWarm, Math.min(0.5, (f - 1) * 0.6));
      const n = SURF_LIGHT.night;
      c = [
        c[0] * (1 - n) + (c[0] * 0.35 + 14) * n,
        c[1] * (1 - n) + (c[1] * 0.4 + 20) * n,
        c[2] * (1 - n) + (c[2] * 0.55 + 42) * n,
      ];
      const d = SURF_LIGHT.dusk * 0.5;
      c[0] += (255 - c[0]) * d * 0.26;
      c[2] -= c[2] * d * 0.2;
      return [cl255(c[0]), cl255(c[1]), cl255(c[2])];
    }
    function buildPalette() {
      const base = SURF_LIGHT.base;
      const h = SURF_LIGHT.horiz;
      // Skylight fill, partly desaturated toward its own luminance so a warm
      // dusk sky tints shadows warm-GREY rather than fully red — keeps the
      // moon/ice reading as themselves at sunset instead of going Mars-red.
      const aRaw = [h[0] * 0.5, h[1] * 0.55, h[2] * 0.66];
      const aLum = (aRaw[0] + aRaw[1] + aRaw[2]) / 3;
      const ambient = mixC(aRaw, [aLum, aLum, aLum], 0.48);
      const sunWarm = mixC([255, 246, 224], [255, 192, 140], SURF_LIGHT.dusk);
      const k = SURF_LIGHT.kind;
      // 6 canonical material stops (deep..rim) + a synthesized 7th rim, each lit
      const r6 = kindRamp6(k, base);
      const r7 = [...r6, mixC(r6[5], [255, 255, 255], 0.42)];
      RAMP = r7.map((c, i) => lightStop(c, RF[i], ambient, sunWarm));
      RAMP_S = RAMP.map(rgbOf);
      if (k === 'temperate') {
        // pick the foliage/bark variant that matches the chosen ground ramp
        // (same index kindRamp6 uses), then light it through the shared pipeline.
        TEMPERATE_VARIANT = ['verdant', 'arid', 'alien'][(SURF_LIGHT.bodySeed >>> 3) % 3];
        const fc = FOLIAGE_VARIANTS[TEMPERATE_VARIANT];
        const bc = BARK_VARIANTS[TEMPERATE_VARIANT];
        const fol7 = [...fc, mixC(fc[5], [230, 255, 200], 0.4)];
        FOLIAGE_S = fol7.map((c, i) => rgbOf(lightStop(c, RF[i], ambient, sunWarm)));
        const bk7 = [...bc, mixC(bc[5], [255, 236, 202], 0.4)];
        BARK_S = bk7.map((c, i) => rgbOf(lightStop(c, RF[i], ambient, sunWarm)));
        const blossom = { verdant: [240, 170, 205], arid: [238, 222, 150], alien: [140, 228, 240] }[
          TEMPERATE_VARIANT
        ];
        BLOSSOM_S = rgbOf(lightStop(blossom, 1.34, ambient, sunWarm));
      }
      EMISSIVE = false;
      if (k === 'scorched') {
        ACCENT = mixC([255, 120, 38], [255, 70, 20], SURF_LIGHT.dusk);
        EMISSIVE = true; // lava glows
      } else if (k === 'ice') {
        // frost/rime nods to the body's own tint instead of a fixed pale blue
        ACCENT = shadeAt(mixC([210, 236, 255], base, 0.2), 1.15, ambient, sunWarm);
      } else if (k === 'temperate') {
        // ground cover (grass/moss/flowers) tracks the variant's foliage so it
        // reads as the same world the trees grow on — green / dry-olive / alien.
        ACCENT = shadeAt(FOLIAGE_VARIANTS[TEMPERATE_VARIANT][3], 1.0, ambient, sunWarm);
      } else {
        ACCENT = shadeAt(mixC(base, [180, 168, 150], 0.5), 1.1, ambient, sunWarm); // dusty tan
      }
      ACCENT_S = rgbOf(ACCENT);
      EMBER_S = rgbOf(accentLit(1));
      EMBER09_S = rgbOf(accentLit(0.9));
    }
    // accent colour with optional emissive boost (lava stays lit at night/dusk)
    function accentLit(strength) {
      if (!EMISSIVE) return ACCENT;
      const glow = 0.45 + 0.55 * (1 - SURF_LIGHT.day); // brighter when dark
      return mixC(RAMP[1], ACCENT, Math.min(1, strength * glow + 0.2));
    }

    // ----- shared rock renderer: form + AO + rim-light + cracks + accents -----
    // Draws a rock column/boulder/spire from baseY (bottom) up to topY, with a
    // craggy seeded silhouette, sun-lit face, shadow face, base ambient-occlusion
    // and a rim-lit sun edge + cap. `taper` 0=column .. 1=spire. Pixel-snapped.
    function drawRockForm(cx, baseY, topY, halfW, seed, opts) {
      const o = opts || {};
      const sunLeft = o.sunLeft != null ? o.sunLeft : SURF_LIGHT.sunX < W / 2;
      const taper = o.taper != null ? o.taper : 0.5;
      const bulge = o.bulge != null ? o.bulge : 0; // >0 rounds out the middle (boulders)
      const dlt = o.lift || 0; // ramp index shift (nearer = darker)
      const idxS = (i) => RAMP_S[Math.max(0, Math.min(6, i + dlt))];
      // World-anchor all noise/detail so the silhouette + flecks scroll RIGIDLY
      // with the rock instead of boiling as the camera moves. X is the only
      // scrolling axis; Y is already screen-stable.
      const cf = camFollowX + lookAheadX;
      const wcx = cx + cf; // invariant for a given rock as it scrolls
      const wc = qz(cx + cf); // stable world key for per-row detail hashing
      const total = Math.max(PX, baseY - topY);
      const sharp = o.sharp || 0; // 0 craggy rock .. 1 clean straight edges (shards/seracs/columns)
      const lean = o.lean || 0; // sideways skew per height (tilted shards)
      const noiseAmp = halfW * 0.5 * (1 - sharp);
      for (let y = qz(baseY); y >= qz(topY); y -= PX) {
        const fr = (baseY - y) / total; // 0 base .. 1 peak
        // sharp forms taper LINEARLY to a point; round forms follow a dome
        // (wide base, smoothly rounded top); others use the noisy envelope.
        const widthEnv = o.round
          ? Math.pow(Math.max(0, 1 - fr * fr * (0.72 + 0.28 * taper)), 0.6)
          : (1 - taper * fr) * (1 + bulge * Math.sin(fr * Math.PI));
        const eL = (fnoise((wcx + seed * 13) * 0.05 + fr * 4, seed * 2 + 1, 3) - 0.5) * noiseAmp;
        const eR = (fnoise((wcx + seed * 29) * 0.05 + fr * 4, seed * 2 + 9, 3) - 0.5) * noiseAmp;
        const skew = lean * fr * halfW;
        const lx = qz(cx + skew - halfW * widthEnv + eL);
        const rx = qz(cx + skew + halfW * widthEnv + eR);
        if (rx - lx < PX) continue;
        const w = rx - lx;
        // vertical AO: darker at the base, lifting up the form
        const vshade = fr < 0.16 ? -1 : fr > 0.84 ? 1 : 0;
        const round = o.round || bulge > 0.3; // boulders/domes = smooth volume
        // body
        ctx.fillStyle = idxS(3 + vshade);
        ctx.fillRect(lx, y, w, PX);
        if (round) {
          // smooth tonal cross-section (volume): shadow side -> body -> lit -> rim
          const litW = Math.max(PX, qz(w * 0.36));
          const hotW = Math.max(PX, qz(w * 0.16));
          const shW = Math.max(PX, qz(w * 0.42));
          ctx.fillStyle = idxS(2 + vshade);
          ctx.fillRect(sunLeft ? rx - shW : lx, y, shW, PX);
          ctx.fillStyle = idxS(4 + vshade);
          ctx.fillRect(sunLeft ? lx : rx - litW, y, litW, PX);
          ctx.fillStyle = idxS(5);
          ctx.fillRect(sunLeft ? lx : rx - hotW, y, hotW, PX);
        } else {
          // planar faceting: a bright lit face, hard terminator, shadow face
          const litW = Math.max(PX, qz(w * 0.46));
          const shW = Math.max(PX, qz(w * 0.32));
          ctx.fillStyle = idxS(4 + vshade);
          ctx.fillRect(sunLeft ? lx : rx - litW, y, litW, PX);
          ctx.fillStyle = idxS(1);
          ctx.fillRect(sunLeft ? rx - shW : lx, y, shW, PX);
        }
        // rim: bright on the lit edge, dark on the shadow edge
        ctx.fillStyle = idxS(6);
        ctx.fillRect(sunLeft ? lx : rx - PX, y, PX, PX);
        ctx.fillStyle = idxS(0);
        ctx.fillRect(sunLeft ? rx - PX : lx, y, PX, PX);
        // internal facet break for angular forms (a plane edge catching shadow)
        if (!round && w > 8 && (ihash(wc + 3, qz(y / (PX * 4))) & 3) === 0) {
          const fxr = qz(lx + w * (0.4 + 0.2 * ((ihash(wc, y) & 3) / 3)));
          ctx.fillStyle = idxS(2);
          ctx.fillRect(fxr, y, PX, PX);
        }
        // craggy fleck / surface mottle
        const hh = ihash(wc, y);
        if ((hh & 31) < 4) {
          ctx.fillStyle = idxS(0);
          ctx.fillRect(qz(lx + (hh % w)), y, PX, PX);
        }
        // columnar jointing: vertical dark crack lines (basalt columns / strata)
        if (o.columnar && (y / PX) % 2 === 0) {
          ctx.fillStyle = idxS(1);
          ctx.fillRect(qz(lx + w * 0.36), y, PX, PX);
          if (w > 8) ctx.fillRect(qz(lx + w * 0.68), y, PX, PX);
        }
        // ---- material caps ----
        const ah = ihash(wc + 7, y);
        if (o.cap === 'ice' || o.cap === 'snow') {
          // crystalline ice: lighter translucent ice toward the top (dithered so
          // it reads layered, not a solid white block), bright rime on the lit
          // edge + sparkle, and cool internal fracture lines through the body.
          if (fr > 0.55) {
            const t = (fr - 0.55) / 0.45;
            if (ditherB(qz(lx + cf), y, 0.3 + 0.62 * t)) {
              ctx.fillStyle = idxS(5);
              ctx.fillRect(lx, y, w, PX);
            }
            ctx.fillStyle = RAMP_S[6];
            ctx.fillRect(sunLeft ? lx : rx - PX, y, PX, PX); // rime edge
            if ((ah & 7) < 2) ctx.fillRect(qz(lx + (ah % w)), y, PX, PX); // sparkle
          }
          if ((ah & 15) === 0) {
            ctx.fillStyle = rgbOf(mixC(RAMP[2], TEMPERATE_OCEAN_RGB[2], 0.45));
            ctx.fillRect(qz(lx + (ah % w)), y, PX, qz(PX * 2)); // ice fracture
          }
        } else if (o.cap === 'frost' && fr > 0.5 && (ah & 3) < 2) {
          ctx.fillStyle = ACCENT_S;
          ctx.fillRect(qz(lx + (ah % w)), y, PX, PX); // rime on rock
        } else if (o.cap === 'moss' && fr > 0.58 && (ah & 7) < 4) {
          ctx.fillStyle = ah & 1 ? ACCENT_S : rgbOf(mixC(ACCENT, RAMP[2], 0.5));
          ctx.fillRect(qz(lx + (ah % w)), y, PX, qz(PX * 2)); // moss / lichen
        } else if (o.cap === 'ember' && (ah & 31) < 3) {
          ctx.fillStyle = fr < 0.5 ? EMBER_S : EMBER09_S; // glowing fissure vein
          ctx.fillRect(qz(lx + (ah % w)), y, PX, qz(PX * 2));
        } else if (o.accent && (ah & 63) < 5) {
          ctx.fillStyle = idxS(5);
          ctx.fillRect(qz(lx + (ah % w)), y, PX, PX);
        }
      }
      // top cap by shape
      if (o.flatTop) {
        // hard flat lit mesa cap + a dark rim line just under it
        const capHalf = qz(halfW * (1 - taper) * 0.92);
        ctx.fillStyle = idxS(5);
        ctx.fillRect(qz(cx + lean * halfW - capHalf), qz(topY), Math.max(PX, capHalf * 2), PX);
        ctx.fillStyle = idxS(1);
        ctx.fillRect(qz(cx + lean * halfW - capHalf), qz(topY + PX), Math.max(PX, capHalf * 2), PX);
      } else if (sharp > 0.6) {
        ctx.fillStyle = idxS(6);
        ctx.fillRect(qz(cx + lean * halfW), qz(topY), PX, PX); // bright sharp tip
      } else {
        ctx.fillStyle = idxS(5);
        ctx.fillRect(qz(cx - halfW * 0.35), qz(topY), Math.max(PX, qz(halfW * 0.7)), PX);
      }
    }

    // Surface selection. Default: the seed-77777 system, cycled with SURFACE.
    // When the flight prototype hands off a landing it appends
    // ?seed=<systemSeed>&surface=<bodyId> — render that exact body, and the
    // SURFACE button is hidden (you're on one planet, not browsing).
    // Entry from the runtime: the system + landed body come from game.location
    // (set by enter() into self._entry), not URL params. skySeed = systemSeed,
    // surfaceParam = bodyId.
    const skySeed =
      self._entry && self._entry.systemSeed != null
        ? self._entry.systemSeed >>> 0
        : getDefaultSeed();
    const skySystem = getSystem(skySeed);
    const surfaces = [];
    for (const p of skySystem.planets) {
      surfaces.push({ id: p.id, name: p.name });
      if (p.moon) surfaces.push({ id: p.moon.id, name: p.moon.name });
    }
    let surfaceIdx = 0;
    const surfaceParam = self._entry ? self._entry.bodyId : null;
    const arrivedFromFlight = !!surfaceParam;
    if (surfaceParam) {
      const i = surfaces.findIndex((s) => s.id === surfaceParam);
      if (i >= 0) surfaceIdx = i;
    }
    function hashStr(s) {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    }
    // Per-body sprite cache (renderBody hands back a shared canvas, so copy it).
    const skySpriteCache = new Map();
    function skyBodySprite(obj, lightAngle) {
      const rotPhase = obj.rotationPeriod ? (gameClock.getElapsed() / obj.rotationPeriod) % 1 : 0;
      const laBucket = lightAngle == null ? 'x' : Math.round(lightAngle * 12);
      const key = `${obj.id}|${(rotPhase * 24) | 0}|${laBucket}`;
      const hit = skySpriteCache.get(key);
      if (hit !== undefined) return hit;
      const spec = {
        type: obj.type,
        seed: hashStr(`${skySeed >>> 0}|${obj.id || obj.type}`),
        rotation: rotPhase * TAU,
      };
      spec.time = spec.rotation * 30;
      if (lightAngle != null) spec.lightAngle = lightAngle;
      if (obj.type === 'planet') spec.planetType = obj.planetType;
      if (obj.type === 'star') spec.classId = obj.class;
      let out = null;
      const res = renderBody(spec);
      if (res && res.canvas) {
        const c = document.createElement('canvas');
        c.width = res.canvas.width;
        c.height = res.canvas.height;
        c.getContext('2d').drawImage(res.canvas, 0, 0);
        out = c;
      }
      if (skySpriteCache.size > 64) skySpriteCache.clear();
      skySpriteCache.set(key, out);
      return out;
    }
    const wrapPi = (a) => ((a + Math.PI * 3) % TAU) - Math.PI;
    // Project a celestial object to the sky band as seen from surface body B.
    // localAz: 0 = local "up"/zenith-facing, ±PI/2 = horizon L/R. elevation =
    // cos(localAz): 1 zenith, 0 horizon, <0 below (night / behind the planet).
    function skyProject(O, B, bodyRot, horizonY, camFloat, parallax) {
      const az = wrapPi(Math.atan2(O.worldY - B.worldY, O.worldX - B.worldX) - bodyRot);
      const elev = Math.cos(az);
      return {
        x: W / 2 + Math.sin(az) * (W * SKY.SPREAD) - camFloat * parallax,
        y: horizonY - elev * (horizonY * SKY.HORIZON_FRAC),
        elev,
        az,
      };
    }
    function drawSky(horizonY, camFloat) {
      const elapsed = gameClock.getElapsed();
      const objs = computeOrbits(skySystem, elapsed);
      const surf = surfaces[surfaceIdx];
      const B = surf && objs.find((o) => o.id === surf.id);
      const star = objs[0];
      if (!B || !star) {
        ctx.fillStyle = '#10131c';
        ctx.fillRect(0, 0, W, horizonY);
        return;
      }
      const bodyRot = B.rotationPeriod ? (elapsed / B.rotationPeriod) * TAU : 0;
      const sun = skyProject(star, B, bodyRot, horizonY, camFloat, SKY.SUN_PARALLAX);

      // Sky gradient by sun elevation: day -> dusk -> night.
      const day = Math.max(0, Math.min(1, (sun.elev + 0.15) / 0.5)); // 0 night .. 1 full day
      const dusk = Math.max(0, 1 - Math.abs(sun.elev) / 0.35); // peaks near the horizon
      const lerp = (a, b, t) => a + (b - a) * t;
      const topCol = [
        Math.round(lerp(6, 50, day) + dusk * 18),
        Math.round(lerp(8, 92, day) + dusk * 6),
        Math.round(lerp(16, 150, day)),
      ];
      const horizCol = [
        Math.round(lerp(10, 120, day) + dusk * 120),
        Math.round(lerp(12, 150, day) + dusk * 50),
        Math.round(lerp(22, 175, day) + dusk * 10),
      ];
      // share this frame's light + the surface body's palette with the ground/outskirts
      SURF_LIGHT.day = day;
      SURF_LIGHT.dusk = dusk;
      SURF_LIGHT.night = Math.max(0, Math.min(1, -sun.elev / 0.3));
      SURF_LIGHT.sunElev = sun.elev;
      SURF_LIGHT.sunX = sun.x;
      SURF_LIGHT.base = B.color || [120, 120, 115];
      SURF_LIGHT.horiz = horizCol;
      SURF_LIGHT.kind = surfaceKindFor(B);
      // Per-body terrain seed: same kind, different body -> different layout.
      // Stable for a given body (no shimmer); world-anchored detail still uses wx.
      SURF_LIGHT.bodySeed = hashStr('terr|' + (skySeed >>> 0) + '|' + (B.id || B.type)) >>> 0 || 1;
      const grad = ctx.createLinearGradient(0, 0, 0, horizonY);
      grad.addColorStop(0, `rgb(${topCol[0]},${topCol[1]},${topCol[2]})`);
      grad.addColorStop(1, `rgb(${horizCol[0]},${horizCol[1]},${horizCol[2]})`);
      ctx.fillStyle = grad;
      ctx.fillRect(-16, -16, W + 32, horizonY + 16); // overscan covers screen-shake edges

      // Night starfield — only once the sky is properly dark. Below this the
      // stars are faint and read as random grey specks on a lit sky, so ramp
      // them in from night 0.45 -> 1 and keep dusk/day skies clean.
      const starN = Math.max(0, (SURF_LIGHT.night - 0.45) / 0.55);
      if (starN > 0.01) {
        for (let i = 0; i < 90; i++) {
          const sxp = (hashStr('sx' + i) % 1000) / 1000;
          const syp = (hashStr('sy' + i) % 1000) / 1000;
          const tw = 0.6 + 0.4 * Math.sin(elapsed * 0.6 + i);
          const b = Math.floor(165 * starN * tw);
          if (b < 8) continue;
          ctx.fillStyle = `rgb(${b},${b},${Math.min(255, b + 20)})`;
          // slow parallax drift with the surface rotation
          const px = (((sxp - (bodyRot / TAU) * 0.15) % 1) + 1) % 1;
          ctx.fillRect(Math.floor(px * W), Math.floor(syp * horizonY * 0.85), 1, 1);
        }
      }

      // Nearby bodies (everything except the star + the surface itself), far -> near
      // so the closest (the parent/looming body) draws on top. Lit from the sun.
      const sunWorldAngle = Math.atan2(star.worldY - B.worldY, star.worldX - B.worldX);
      const neighbours = objs
        .filter((o) => (o.type === 'planet' || o.type === 'moon') && o.id !== B.id)
        .map((o) => ({ o, d: Math.hypot(o.worldX - B.worldX, o.worldY - B.worldY) }))
        .sort((a, b) => b.d - a.d)
        .slice(-16); // nearest few (most prominent)
      for (const { o, d } of neighbours) {
        const p = skyProject(o, B, bodyRot, horizonY, camFloat, SKY.BODY_PARALLAX);
        if (p.elev < -0.12) continue; // below horizon / behind the planet
        // apparent size: bigger when nearer (parent planet looms), clamped to the band
        const raw = (o.size || 20) * (1600 / Math.max(40, d));
        if (raw < 34) continue; // only show a body big enough to read as a disk
        // light the disc from the sun's local sky direction
        const lightAngle = wrapPi(sunWorldAngle - bodyRot) - p.az;
        const spr = skyBodySprite(o, lightAngle);
        if (!spr) continue;
        const size = Math.min(horizonY * 1.3, Math.max(34, raw));
        if (p.x < -size || p.x > W + size) continue;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(spr, Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size);
      }

      // The star (sun) — glow + core, only when above/near the horizon.
      if (sun.elev > -0.16) {
        const r = Math.max(6, W * 0.018);
        const g = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, r * 4);
        const warm = dusk; // redden near the horizon
        g.addColorStop(0, `rgba(255,${(250 - warm * 70) | 0},${(225 - warm * 120) | 0},0.9)`);
        g.addColorStop(0.4, `rgba(255,${(200 - warm * 60) | 0},${(120 - warm * 60) | 0},0.35)`);
        g.addColorStop(1, 'rgba(255,180,90,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sun.x, sun.y, r * 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff6e0';
        ctx.beginPath();
        ctx.arc(sun.x, sun.y, r, 0, TAU);
        ctx.fill();
      }
    }
    // Mid-distance terrain: the planetary outskirts receding to the horizon.
    // Two seeded ridgelines that parallax slower than the ground and haze into
    // the sky, bridging the sky band and the ground you stand on. Drawn after
    // the sky, before the floor (the floor fill covers anything below `top`).
    function drawOutskirts(top, camFloat) {
      const horiz = SURF_LIGHT.horiz;
      const sunLeft = SURF_LIGHT.sunX < W / 2;
      const kind = SURF_LIGHT.kind;
      const airless = kind === 'moon'; // no atmosphere -> crisp edge, no haze melt
      const SL = SURF_LIGHT.bodySeed % 251; // per-body shift so distant hills differ between bodies
      // three depth layers: far = hazier, higher baseline, gentler; near = crisper,
      // lower baseline, taller. The SILHOUETTE shape is per surface type.
      const layers = [
        { par: 0.08, haze: 0.82, amp: 11, baseY: top - 23, peak: 0.0, seed: 11 + SL },
        { par: 0.16, haze: 0.6, amp: 17, baseY: top - 13, peak: 0.6, seed: 31 + SL },
        { par: 0.3, haze: 0.34, amp: 26, baseY: top - 4, peak: 1.0, seed: 53 + SL },
      ];
      // per-type height profile (0..~2): rolling hills, sharp volcanic cones,
      // jagged glacial seracs, flat-topped mesas, or low crater-rim hills.
      // Peaks are squared so they read as narrow spikes, not broad humps.
      function profile(wx, L) {
        const base = fnoise(wx * 0.01 + L.seed, L.seed, 4);
        const pk = fnoise(wx * 0.004 + L.seed * 3, L.seed + 5, 2);
        if (kind === 'scorched') {
          const ridge = Math.abs(fnoise(wx * 0.025 + L.seed, L.seed + 7, 2) - 0.5) * 2; // jagged ridges
          const cone = Math.max(0, pk - 0.5);
          return base * 0.4 + ridge * 0.9 + L.peak * cone * cone * 26; // ridgeline + sparse tall cones
        }
        if (kind === 'ice') {
          const saw = Math.abs(fnoise(wx * 0.042 + L.seed, L.seed + 2, 2) - 0.5) * 2; // jagged
          const spire = Math.max(0, pk - 0.54);
          return base * 0.6 + saw * 1.1 + L.peak * spire * spire * 18; // seracs + spires
        }
        if (kind === 'barren') {
          return Math.floor(base * 4) / 4 + 0.25 + L.peak * Math.max(0, pk - 0.56) * 5; // stepped mesas
        }
        if (kind === 'moon') {
          return base * 0.5 + L.peak * Math.max(0, pk - 0.6) * 2.4; // low crater-rim hills
        }
        return base + L.peak * Math.max(0, pk - 0.58) * 2.8; // temperate / default rolling
      }
      for (const L of layers) {
        const body = mixC(RAMP[2], horiz, L.haze);
        const litEdge = mixC(RAMP[4], horiz, L.haze * 0.7); // sun-catching ridge top
        const bodyS = rgbOf(body);
        const meltS = rgbOf(mixC(body, horiz, 0.6)); // crest fades into sky
        const litEdgeS = rgbOf(litEdge);
        const litDimS = rgbOf(mixC(body, litEdge, 0.4));
        const near = L.par > 0.12; // skip accents on the farthest hazy layer
        const iceRimS = rgbOf(mixC(RAMP[6], horiz, L.haze * 0.5)); // bright glacial crest
        const treeS = rgbOf(mixC(ACCENT, body, 0.4)); // temperate treeline
        const smokeS = rgbOf(mixC(RAMP[1], horiz, 0.55)); // volcanic smoke wisp
        let pPrevY = top,
          pY = top,
          pX = qz(-16);
        for (let x = qz(-16); x < W + 16; x += PX) {
          const prevY = pY;
          const wx = x + camFloat * L.par;
          const y = qz(L.baseY - profile(wx, L) * L.amp);
          // column body down to the horizon line
          ctx.fillStyle = bodyS;
          ctx.fillRect(x, y, PX, top - y + PX);
          // dithered haze melt at the crest (skipped on airless bodies)
          if (!airless && ditherB(x, y - PX, 0.5)) {
            ctx.fillStyle = meltS;
            ctx.fillRect(x, y - PX, PX, PX);
          }
          // lit crest rim, brighter on the sun-facing slope
          const rising = y < prevY;
          ctx.fillStyle = rising === sunLeft ? litEdgeS : litDimS;
          ctx.fillRect(x, y, PX, PX);
          // per-type crest treatment
          if (near && kind === 'ice') {
            ctx.fillStyle = iceRimS; // glacial ice catches the light brightly
            ctx.fillRect(x, y, PX, PX);
          } else if (near && kind === 'temperate' && (ihash(qz(wx), L.seed) & 3) === 0) {
            ctx.fillStyle = treeS; // sparse treeline tufts
            ctx.fillRect(x, y - PX, PX, PX * 2);
          }
          // scorched volcanic vents: local-max summit on the nearest layer gets
          // an ember cap + a short rising smoke wisp.
          if (kind === 'scorched' && near && pY < pPrevY && y > pY && L.baseY - pY > L.amp * 0.75) {
            ctx.fillStyle = EMBER_S;
            ctx.fillRect(pX, qz(pY), PX, PX);
            ctx.fillStyle = EMBER09_S;
            ctx.fillRect(pX, qz(pY + PX), PX, PX);
            for (let s = 1; s <= 3; s++)
              if ((ihash(qz(pX), s) & 1) === 0) {
                ctx.fillStyle = smokeS;
                ctx.fillRect(pX + (ihash(qz(pX), s + 4) % 2) * PX, qz(pY - s * PX * 2), PX, PX);
              }
          }
          pPrevY = pY;
          pY = y;
          pX = x;
        }
      }
    }
    // Near terrain — the bottom band in front of the walk line. Its OWN zone
    // (future: caves, settlements); for now a matching rocky surface: a sunlit
    // crest with flat-land transitions, strata, and scattered boulders. Scrolls
    // 1:1 with the ground; seeded so it's deterministic in world space.
    function drawNearTerrain(bot, H, camFloat, M) {
      const kind = SURF_LIGHT.kind;
      const S = SURF_LIGHT.bodySeed; // per-body layout salt (hash placement)
      const SL = S % 251; // per-body noise-layer offset (strata/crest fields)
      const sunLeft = SURF_LIGHT.sunX < W / 2;
      const cw = Math.ceil(camFloat);
      const bandH = H - bot;
      // deep rock backing: one fill, then a wavy seam darkening the lower half
      // into shadow (no hard band lines). Strata + boulders add the detail.
      ctx.fillStyle = RAMP_S[1];
      ctx.fillRect(-M, bot, W + 2 * M, bandH + M);
      ctx.fillStyle = RAMP_S[0];
      ctx.fillRect(-M, qz(bot + bandH * 0.62) + PX * 3, W + 2 * M, bandH * 0.4 + M);
      seamBlend(bot + bandH * 0.62, 14, 137, RAMP[1], RAMP[0], camFloat, M);
      // wavy rock strata: a lit edge over a shadow underline, world-anchored
      for (let s = 0; s < 2; s++) {
        const baseY = bot + bandH * (0.34 + s * 0.3);
        for (let x = qz(-M); x < W + M; x += PX) {
          const wx = x + camFloat;
          const wob = (fnoise(wx * 0.011, 40 + s * 23 + SL, 2) - 0.5) * 11;
          const y = qz(baseY + wob);
          ctx.fillStyle = RAMP_S[2];
          ctx.fillRect(x, y, PX, PX);
          ctx.fillStyle = RAMP_S[0];
          ctx.fillRect(x, y + PX, PX, PX);
        }
      }
      // boulders strewn on the near rock (full pixel-art form + contact shadow)
      const span = 60;
      const fb = cw - span;
      for (let wx = fb - (((fb % span) + span) % span); wx < cw + W + span; wx += span) {
        const hsh = ihash(wx, 211 ^ S);
        if (hsh % 100 < 34) continue;
        const bx = wx - camFloat + (hsh % span);
        if (bx < -40 || bx > W + 40) continue;
        const bw = 10 + ((hsh >>> 6) % 20);
        const bh = 8 + ((hsh >>> 11) % 16);
        const baseY = qz(bot + 8 + ((hsh >>> 16) % Math.max(PX, bandH - bh - 12)));
        ctx.fillStyle = RAMP_S[0];
        ctx.fillRect(qz(bx - bw * 0.55), baseY, qz(bw * 1.1), PX); // contact shadow
        // boulders take the surface's character: angular basalt chunks on
        // scorched, blocky ice on ice, rounded cratered rock on the moon,
        // jagged rubble on barren, rounded mossy stones on temperate.
        let bo;
        if (kind === 'scorched') bo = { taper: 0.15, sharp: 0.55, columnar: hsh & 1, cap: 'ember' };
        else if (kind === 'ice') bo = { taper: 0.12, sharp: 0.5, cap: 'frost' };
        else if (kind === 'barren') bo = { taper: 0.18, sharp: 0.5, columnar: true };
        else if (kind === 'temperate') bo = { taper: 0.22, bulge: 0.62, cap: 'moss' };
        else bo = { taper: 0.2, bulge: 0.55 }; // moon / default: rounded
        drawRockForm(bx, baseY, baseY - bh, bw / 2, wx + 3, {
          sunLeft,
          taper: bo.taper,
          bulge: bo.bulge || 0,
          sharp: bo.sharp || 0,
          columnar: bo.columnar,
          cap: bo.cap,
          accent: !bo.cap,
          lift: -1,
        });
      }
      // sunlit rock crest under the walk line — craggy, with wall/flat stretches
      for (let x = qz(-M); x < W + M; x += PX) {
        const wx = x + camFloat;
        const env = Math.max(0, fnoise(wx * 0.006, 12 + SL, 2) * 1.5 - 0.35); // wall vs flat
        const jag = fnoise(wx * 0.05, 19 + SL, 3);
        const crest = qz(3 + env * SURF.NEAR_CREST * (0.4 + 0.7 * jag));
        ctx.fillStyle = RAMP_S[2];
        ctx.fillRect(x, qz(bot), PX, crest); // body
        ctx.fillStyle = RAMP_S[4];
        ctx.fillRect(x, qz(bot), PX, Math.max(PX, qz(crest * 0.35))); // sunlit top
        ctx.fillStyle = RAMP_S[5];
        ctx.fillRect(x, qz(bot), PX, PX); // rim cap at the walk edge
        // type accents on the crest (world-anchored so they don't crawl)
        const wxk = qz(x + camFloat);
        if (kind === 'ice') {
          if ((ihash(wxk, bot) & 7) < 2) {
            ctx.fillStyle = ACCENT_S;
            ctx.fillRect(x, qz(bot + PX), PX, PX); // frost
          }
          if ((ihash(wxk, bot + 4) & 31) < 2) {
            const il = qz(PX * (2 + (ihash(wxk, 9) % 4))); // icicle off the rim
            ctx.fillStyle = RAMP_S[6];
            ctx.fillRect(x, qz(bot), PX, il);
            ctx.fillStyle = ACCENT_S;
            ctx.fillRect(x, qz(bot + il - PX), PX, PX); // bright tip
          }
        } else if (kind === 'scorched') {
          if (crest > 8 && (ihash(wxk, bot + 1) & 15) < 2) {
            ctx.fillStyle = EMBER_S;
            ctx.fillRect(x, qz(bot + crest - PX), PX, PX); // ember seam
          }
          if (crest > 10 && (ihash(wxk, bot + 5) & 31) < 2) {
            ctx.fillStyle = EMBER09_S; // glowing fissure up the crest face
            ctx.fillRect(x, qz(bot + crest * 0.4), PX, qz(crest * 0.4));
          }
        } else if (kind === 'moon') {
          if ((ihash(wxk, bot + 2) & 7) < 2) {
            ctx.fillStyle = RAMP_S[5];
            ctx.fillRect(x, qz(bot + PX), PX, PX); // lit lip of a regolith pock
            ctx.fillStyle = RAMP_S[1];
            ctx.fillRect(x, qz(bot + PX * 2), PX, PX); // dark pock
          }
        } else if (kind === 'barren') {
          if (crest > 6 && (ihash(wxk, bot + 3) & 15) < 2) {
            ctx.fillStyle = ACCENT_S; // mineral-vein fleck in the rock face
            ctx.fillRect(x, qz(bot + crest * 0.5), PX, PX);
          }
        } else if (kind === 'temperate' && (ihash(wxk, bot) & 7) < 3) {
          ctx.fillStyle = ACCENT_S;
          ctx.fillRect(x, qz(bot - PX), PX, PX); // grass blade at the lip
          ctx.fillStyle = rgbOf(mixC(ACCENT, RAMP[2], 0.5));
          ctx.fillRect(x, qz(bot + PX * 2), PX, qz(PX * 2)); // moss on the face
        }
      }
    }
    // Per-type formation vocabulary: each surface kind builds its skyline from
    // its OWN rock shapes, not one shared blob. styl (hsh % 3) picks within the
    // type. scorched = basalt columns / obsidian shards / jagged spires; ice =
    // seracs / tilted slabs / glacial domes; moon = cratered mounds / boulder
    // piles / crater-rim humps; barren = mesas / buttes / layered stacks;
    // temperate = rounded boulders / grassy outcrops / mossy hills.
    function formParams(kind, styl) {
      if (kind === 'scorched') {
        if (styl === 0)
          return {
            taper: 0.1,
            sharp: 0.25,
            columnar: true,
            flatTop: true,
            cap: 'ember',
            peakScale: 1.0,
            clump: 3,
          }; // basalt colonnade
        if (styl === 1)
          return { taper: 0.8, sharp: 0.92, lean: 0.16, cap: 'ember', peakScale: 0.95, clump: 4 }; // obsidian shards
        return { taper: 0.5, sharp: 0.5, cap: 'ember', peakScale: 1.05, clump: 3 }; // jagged spires
      }
      if (kind === 'ice') {
        if (styl === 0)
          return { taper: 0.66, sharp: 0.86, lean: 0.12, cap: 'ice', peakScale: 1.05, clump: 3 }; // seracs
        if (styl === 1)
          return { taper: 0.2, sharp: 0.72, lean: 0.34, cap: 'ice', peakScale: 0.85, clump: 2 }; // tilted slabs
        return { taper: 0.32, bulge: 0.8, round: true, cap: 'ice', peakScale: 0.62, clump: 1 }; // glacial dome
      }
      if (kind === 'moon') {
        if (styl === 0)
          return {
            taper: 0.4,
            bulge: 0.72,
            round: true,
            peakScale: 0.46,
            crater: true,
            clump: 1,
          }; // wide cratered mound
        if (styl === 1) return { taper: 0.3, bulge: 0.55, round: true, peakScale: 0.4, clump: 3 }; // boulder field
        return { taper: 0.5, bulge: 0.42, round: true, peakScale: 0.34, clump: 2 }; // low crater-rim humps
      }
      if (kind === 'barren') {
        if (styl === 0)
          return {
            taper: 0.06,
            sharp: 0.25,
            flatTop: true,
            strata: true,
            peakScale: 0.85,
            clump: 1,
          }; // mesa
        if (styl === 1)
          return {
            taper: 0.14,
            sharp: 0.3,
            flatTop: true,
            strata: true,
            peakScale: 1.0,
            clump: 1,
          }; // butte
        return {
          taper: 0.3,
          sharp: 0.15,
          columnar: true,
          strata: true,
          peakScale: 0.9,
          clump: 2,
        }; // layered stacks
      }
      // temperate
      if (styl === 0)
        return { taper: 0.3, bulge: 0.78, round: true, cap: 'moss', peakScale: 0.55, clump: 2 }; // rounded boulders
      if (styl === 1)
        return { taper: 0.45, bulge: 0.42, round: true, cap: 'moss', peakScale: 0.7, clump: 1 }; // grassy outcrop
      return { taper: 0.55, bulge: 0.6, round: true, cap: 'moss', peakScale: 0.62, clump: 1 }; // mossy hill
    }
    // ---- temperate vegetation: hand-authored trees, procedurally lit ----
    // Bottom-anchored like the rock formations (they rise from the screen edge
    // and crest over the traversal), but built from a trunk + foliage kit on the
    // foliage/bark ramps. CF (= camFollowX + lookAheadX) world-anchors all
    // hashing so leaf speckle + bark streaks scroll RIGIDLY with the tree.
    function mulberry32(a) {
      return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    // lit cylinder trunk: taper + lean, sun/shadow zones, rim, bark streaks, flare
    function treeTrunk(cx, baseY, topY, w, lean, seed, sunLeft, CF) {
      const B = (i) => BARK_S[Math.max(0, Math.min(6, i))];
      const h = Math.max(PX, baseY - topY);
      for (let y = qz(baseY); y >= qz(topY); y -= PX) {
        const fr = (baseY - y) / h;
        const ww = Math.max(PX, w * (1 - 0.34 * fr));
        const skew = lean * fr * h * 0.12;
        const lx = qz(cx + skew - ww / 2),
          rx = qz(cx + skew + ww / 2),
          wd = Math.max(PX, rx - lx);
        ctx.fillStyle = B(3);
        ctx.fillRect(lx, y, wd, PX);
        const shW = Math.max(PX, qz(wd * 0.4)),
          litW = Math.max(PX, qz(wd * 0.34));
        ctx.fillStyle = B(2);
        ctx.fillRect(sunLeft ? rx - shW : lx, y, shW, PX);
        ctx.fillStyle = B(4);
        ctx.fillRect(sunLeft ? lx : rx - litW, y, litW, PX);
        ctx.fillStyle = B(5);
        ctx.fillRect(sunLeft ? lx : rx - PX, y, PX, PX);
        ctx.fillStyle = B(0);
        ctx.fillRect(sunLeft ? rx - PX : lx, y, PX, PX);
        if ((ihash(qz(cx + CF), y) & 7) < 2 && wd > PX * 2) {
          ctx.fillStyle = B(1);
          ctx.fillRect(qz(lx + wd * 0.5), y, PX, PX);
        }
      }
      ctx.fillStyle = B(1);
      ctx.fillRect(qz(cx - w * 0.9), qz(baseY - PX), qz(w * 1.8), PX); // root flare
      ctx.fillStyle = B(0);
      ctx.fillRect(qz(cx - w * 1.3), qz(baseY), qz(w * 2.6), PX); // contact shadow
    }
    // a shaded foliage mass: scanline zones (top + sun lit), stippled leaf edge,
    // clustered leaf speckle (dark gaps + sunlit highlights). bias shifts tone.
    function leafMass(cx, cy, rx, ry, seed, bias, sunLeft, CF) {
      const F = (i) => FOLIAGE_S[Math.max(0, Math.min(6, i))];
      for (let y = qz(cy - ry); y <= qz(cy + ry); y += PX) {
        const ty = (y - cy) / ry;
        let hw = rx * Math.sqrt(Math.max(0, 1 - ty * ty));
        hw *= 1 + 0.12 * Math.sin((y + seed) * 0.18);
        if (hw < PX) continue;
        const lx = qz(cx - hw),
          rxx = qz(cx + hw);
        const vlit = -ty; // top brighter
        for (let x = lx; x <= rxx; x += PX) {
          const tx = (x - cx) / Math.max(PX, hw);
          const edge = Math.abs(tx) > 0.78 || Math.abs(ty) > 0.8;
          if (edge && !ditherB(qz(x + CF), y, 0.55)) continue;
          const slit = sunLeft ? -tx : tx;
          let idx = 3 + bias + Math.round(vlit * 1.8 + slit * 1.4);
          const hh = ihash(qz(x + CF), y);
          if ((hh & 7) === 0) idx -= 2;
          else if ((hh & 7) === 1 && slit > 0.1) idx += 1;
          ctx.fillStyle = F(idx);
          ctx.fillRect(x, y, PX, PX);
        }
        if (vlit > 0.1) {
          ctx.fillStyle = F(6);
          ctx.fillRect(sunLeft ? lx : rxx - PX, y, PX, PX);
        }
      }
    }
    function treeConifer(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const F = (i) => FOLIAGE_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      const tf = 0.16 + rng() * 0.05;
      const lean = (rng() - 0.5) * 0.35;
      treeTrunk(
        cx,
        baseY,
        baseY - htot * (0.3 + tf),
        Math.max(PX * 2, fw * 0.13),
        lean,
        seed,
        sunLeft,
        CF,
      );
      const cTop = baseY - htot,
        cBot = baseY - htot * 0.2;
      const ch = cBot - cTop;
      const nT = 5 + ((seed >>> 4) % 2);
      const cHalf = fw * 0.74;
      for (let i = 0; i < nT; i++) {
        const ty = cBot - ch * ((i * 0.86) / nT);
        const tyTop = cBot - ch * ((i + 1.5) / nT);
        const hw = cHalf * (1 - 0.74 * (i / nT));
        for (let y = qz(tyTop); y <= qz(ty); y += PX) {
          const fr = (y - tyTop) / Math.max(PX, ty - tyTop);
          const ww = hw * Math.pow(fr, 0.62);
          if (ww < PX) continue;
          const lx = qz(cx - ww),
            rxx = qz(cx + ww);
          for (let x = lx; x <= rxx; x += PX) {
            const tx = (x - cx) / Math.max(PX, ww);
            const edge = Math.abs(tx) > 0.74 || fr < 0.1;
            if (edge && !ditherB(qz(x + CF), y, 0.5)) continue;
            const slit = -tx;
            let idx = 3 + Math.round((1 - fr) * 1.5 + slit * 1.3);
            const hh = ihash(qz(x + CF), y);
            if ((hh & 7) === 0) idx -= 2;
            else if ((hh & 7) === 1 && slit > 0) idx += 1;
            ctx.fillStyle = F(idx);
            ctx.fillRect(x, y, PX, PX);
          }
          if (fr < 0.45) {
            ctx.fillStyle = F(6);
            ctx.fillRect(qz(cx - ww), y, PX, PX);
          }
        }
        ctx.fillStyle = F(1);
        ctx.fillRect(qz(cx - hw * 0.96), qz(ty), qz(hw * 1.92), PX); // shadow gap under tier
      }
    }
    function treeBroad(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const rng = mulberry32(seed);
      const tf = 0.3 + rng() * 0.08;
      const lean = (rng() - 0.5) * 0.6;
      treeTrunk(
        cx,
        baseY,
        baseY - htot * (tf + 0.16),
        Math.max(PX * 2, fw * 0.26),
        lean,
        seed,
        sunLeft,
        CF,
      );
      const cCy = baseY - htot * 0.66;
      const cRx = fw * 1.0,
        cRy = htot * 0.34;
      const k = 6 + ((seed >>> 3) % 3);
      const arr = [];
      for (let i = 0; i < k; i++) {
        const a = rng() * 6.28,
          rr = Math.sqrt(rng());
        arr.push({
          x: cx + Math.cos(a) * cRx * 0.5 * rr + (rng() - 0.5) * 6,
          y: cCy + Math.sin(a) * cRy * 0.6 * rr,
          r: fw * (0.42 + rng() * 0.2),
          sd: seed * 7 + i * 53,
          b: Math.round(rng() - 0.45),
        });
      }
      leafMass(cx, cCy, cRx * 0.78, cRy * 0.92, seed * 3 + 1, 0, sunLeft, CF); // solid core
      arr.sort((p, q) => p.y - q.y); // back (higher) first
      for (const m of arr) leafMass(m.x, m.y, m.r, m.r * 0.94, m.sd, m.b, sunLeft, CF);
    }
    function treeBare(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const B = (i) => BARK_S[Math.max(0, Math.min(6, i))];
      const F = (i) => FOLIAGE_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      const lean = (rng() - 0.5) * 0.4;
      treeTrunk(
        cx,
        baseY,
        baseY - htot * 0.68,
        Math.max(PX * 2, fw * 0.22),
        lean,
        seed,
        sunLeft,
        CF,
      );
      const forkY = baseY - htot * 0.5;
      const nB = 3 + ((seed >>> 3) % 2);
      for (let i = 0; i < nB; i++) {
        const t = nB > 1 ? i / (nB - 1) : 0.5;
        const ang = (-0.45 + t * 0.9) * 1.4 + (rng() - 0.5) * 0.25;
        const len = htot * (0.3 + rng() * 0.2);
        let x = cx + lean * htot * 0.05,
          y = forkY - htot * 0.16 * t;
        const dx = Math.sin(ang),
          dy = -Math.cos(ang);
        const steps = (len / PX) | 0;
        const bw = Math.max(PX * 1.5, fw * 0.16);
        for (let s2 = 0; s2 < steps; s2++) {
          x += dx * PX;
          y += dy * PX;
          const ww = Math.max(PX, bw * (1 - s2 / steps));
          ctx.fillStyle = B(3);
          ctx.fillRect(qz(x - ww / 2), qz(y), Math.max(PX, qz(ww)), PX);
          ctx.fillStyle = B(4);
          ctx.fillRect(qz(x - ww / 2), qz(y), PX, PX);
          ctx.fillStyle = B(1);
          ctx.fillRect(qz(x + ww / 2 - PX), qz(y), PX, PX);
          if (s2 === ((steps * 0.6) | 0)) {
            let sx2 = x,
              sy = y;
            const sa = ang + (rng() < 0.5 ? -0.6 : 0.6);
            const sdx = Math.sin(sa),
              sdy = -Math.cos(sa);
            const ss = (steps * 0.4) | 0;
            for (let k2 = 0; k2 < ss; k2++) {
              sx2 += sdx * PX;
              sy += sdy * PX;
              const sw = Math.max(PX, bw * 0.6 * (1 - k2 / ss));
              ctx.fillStyle = B(2);
              ctx.fillRect(qz(sx2 - sw / 2), qz(sy), Math.max(PX, qz(sw)), PX);
            }
          }
        }
        if (((seed >> i) & 1) === 0) {
          ctx.fillStyle = F(2);
          for (let d = 0; d < 5; d++)
            ctx.fillRect(qz(x + (rng() - 0.5) * 10), qz(y + (rng() - 0.5) * 10), PX, PX);
        }
      }
    }
    // columnar (poplar / cypress): tall narrow stack of foliage, pointed top
    function treeColumnar(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const rng = mulberry32(seed);
      const lean = (rng() - 0.5) * 0.12;
      treeTrunk(
        cx,
        baseY,
        baseY - htot * 0.84,
        Math.max(PX * 2, fw * 0.12),
        lean,
        seed,
        sunLeft,
        CF,
      );
      const cBot = baseY - htot * 0.12,
        cTop = baseY - htot * 0.97;
      const n = 7;
      const rxBase = fw * 0.58;
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1);
        const cy = cBot + (cTop - cBot) * f;
        const rx = rxBase * (1 - 0.62 * f * f); // taper near the top -> point
        leafMass(
          cx + (rng() - 0.5) * 2,
          cy,
          Math.max(PX * 2, rx),
          htot * 0.15,
          seed * 7 + i * 31,
          Math.round(rng() - 0.5),
          sunLeft,
          CF,
        );
      }
    }
    // umbrella / spreading (acacia): tall trunk, wide shallow flat-bottomed canopy
    function treeUmbrella(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const F = (i) => FOLIAGE_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      const lean = (rng() - 0.5) * 0.3;
      treeTrunk(
        cx,
        baseY,
        baseY - htot * 0.66,
        Math.max(PX * 2, fw * 0.2),
        lean,
        seed,
        sunLeft,
        CF,
      );
      const cCy = baseY - htot * 0.74;
      const rx = fw * 1.3,
        ry = htot * 0.1;
      const k = 6;
      for (let i = 0; i < k; i++) {
        const f = (i / (k - 1)) * 2 - 1;
        const o = f * rx * 0.84;
        leafMass(
          cx + o,
          cCy - (1 - f * f) * ry * 1.5,
          fw * 0.42,
          ry * 1.5,
          seed * 7 + i * 23,
          Math.round(rng() - 0.4),
          sunLeft,
          CF,
        );
      }
      leafMass(cx, cCy - ry * 0.5, rx * 0.7, ry * 1.2, seed * 3 + 1, 0, sunLeft, CF);
      ctx.fillStyle = F(1);
      ctx.fillRect(qz(cx - rx * 0.82), qz(cCy + ry * 0.7), qz(rx * 1.64), PX); // flat underside
    }
    // bush / shrub: no real trunk, a low cluster of foliage masses
    function treeBush(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const B = (i) => BARK_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      ctx.fillStyle = B(1);
      ctx.fillRect(qz(cx - fw * 0.5), qz(baseY - PX), qz(fw), PX); // contact shadow
      const cCy = baseY - htot * 0.48;
      const k = 3 + ((seed >>> 3) % 2);
      const arr = [];
      for (let i = 0; i < k; i++)
        arr.push({
          o: (i - (k - 1) / 2) * fw * 0.5 + (rng() - 0.5) * 6,
          y: cCy + (rng() - 0.5) * 8,
          r: fw * (0.42 + rng() * 0.18),
          sd: seed * 7 + i * 53,
          b: Math.round(rng() - 0.4),
        });
      arr.sort((a, b) => a.y - b.y);
      for (const m of arr)
        leafMass(cx + m.o, m.y, m.r, htot * (0.32 + rng() * 0.1), m.sd, m.b, sunLeft, CF);
    }
    // snag: short broken dead trunk with a splintered top + one stub branch
    function treeSnag(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const B = (i) => BARK_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      const h = htot * (0.5 + rng() * 0.2);
      const topY = baseY - h;
      treeTrunk(
        cx,
        baseY,
        topY,
        Math.max(PX * 2, fw * 0.28),
        (rng() - 0.5) * 0.2,
        seed,
        sunLeft,
        CF,
      );
      for (let i = 0; i < 3; i++) {
        const o = (i - 1) * fw * 0.14;
        const sh = h * (0.08 + rng() * 0.12);
        for (let y = qz(topY - sh); y <= qz(topY); y += PX) {
          ctx.fillStyle = B(2 + (i & 1));
          ctx.fillRect(qz(cx + o), y, PX, PX); // splintered points
        }
      }
      const by = baseY - h * 0.55;
      let x = cx,
        y = by;
      const dx = rng() < 0.5 ? -1 : 1;
      const ss = ((fw * 0.55) / PX) | 0;
      for (let k = 0; k < ss; k++) {
        x += dx * PX;
        y -= PX * 0.5;
        const w = Math.max(PX, fw * 0.16 * (1 - k / ss));
        ctx.fillStyle = B(3);
        ctx.fillRect(qz(x - w / 2), qz(y), Math.max(PX, qz(w)), PX);
        ctx.fillStyle = B(1);
        ctx.fillRect(qz(x), qz(y), PX, PX);
      }
    }
    // palm: curved ringed trunk + a crown of feathery drooping fronds
    function treePalm(cx, baseY, htot, fw, seed, _sunLeft, _CF) {
      const F = (i) => FOLIAGE_S[Math.max(0, Math.min(6, i))];
      const B = (i) => BARK_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      const curve = (rng() < 0.5 ? -1 : 1) * (0.45 + rng() * 0.4);
      const topY = baseY - htot * 0.8;
      const tw = Math.max(PX * 2, fw * 0.16);
      let crownX = cx;
      for (let y = qz(baseY); y >= qz(topY); y -= PX) {
        const fr = (baseY - y) / (baseY - topY);
        const ww = Math.max(PX, tw * (1 - 0.32 * fr));
        const sxx = cx + curve * fr * fr * fw * 0.9;
        crownX = sxx;
        const lx = qz(sxx - ww / 2),
          wd = Math.max(PX, qz(ww));
        ctx.fillStyle = B(3);
        ctx.fillRect(lx, y, wd, PX);
        ctx.fillStyle = B(4);
        ctx.fillRect(lx, y, PX, PX);
        ctx.fillStyle = B(1);
        ctx.fillRect(lx + wd - PX, y, PX, PX);
        if (((y / PX) | 0) % 3 === 0) {
          ctx.fillStyle = B(2);
          ctx.fillRect(lx, y, wd, PX); // ring segment
        }
      }
      const crownY = topY;
      const nf = 9 + ((seed >>> 3) % 3);
      for (let i = 0; i < nf; i++) {
        const ang = Math.PI * (1.06 + 0.88 * (i / (nf - 1)));
        const fl = fw * (1.2 + rng() * 0.5);
        const steps = (fl / PX) | 0;
        const vx = Math.cos(ang);
        let x = crownX,
          y = crownY,
          vy = Math.sin(ang);
        for (let s = 0; s < steps; s++) {
          const f = s / steps;
          vy += 0.06; // droop
          const n = Math.hypot(vx, vy) || 1;
          const ux = vx / n,
            uy = vy / n;
          x += ux * PX;
          y += uy * PX;
          const halfw = Math.max(PX, fw * 0.17 * (1 - f));
          const pxn = -uy,
            pyn = ux;
          for (let w = -halfw; w <= halfw; w += PX) {
            const aw = Math.abs(w) / Math.max(PX, halfw);
            ctx.fillStyle = F(aw < 0.35 ? 5 : f < 0.5 ? 4 : 3);
            ctx.fillRect(qz(x + pxn * w), qz(y + pyn * w), PX, PX);
          }
          ctx.fillStyle = F(6);
          ctx.fillRect(qz(x), qz(y), PX, PX); // midrib
        }
      }
      ctx.fillStyle = B(2);
      for (let d = 0; d < 3; d++)
        ctx.fillRect(qz(crownX + (rng() - 0.5) * 8), qz(crownY + 2 + rng() * 5), PX, PX);
    }
    // cactus (saguaro): thick ribbed column + upturned arms + a crown bloom
    function treeCactus(cx, baseY, htot, fw, seed, sunLeft, _CF) {
      const F = (i) => FOLIAGE_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      const h = htot * 0.72;
      const w = Math.max(PX * 3, fw * 0.36);
      const colu = (bx, bottomY, hh, ww) => {
        const topY = bottomY - hh;
        for (let y = qz(bottomY); y >= qz(topY); y -= PX) {
          const fr = (bottomY - y) / hh;
          let half = ww / 2;
          if (fr > 0.9) half *= Math.sqrt(Math.max(0, 1 - ((fr - 0.9) / 0.1) ** 2)); // rounded top
          if (half < PX) continue;
          const lx = qz(bx - half),
            rxx = qz(bx + half),
            wd = Math.max(PX, rxx - lx);
          const shW = Math.max(PX, qz(wd * 0.34)),
            ltW = Math.max(PX, qz(wd * 0.3));
          ctx.fillStyle = F(3);
          ctx.fillRect(lx, y, wd, PX);
          ctx.fillStyle = F(2);
          ctx.fillRect(sunLeft ? rxx - shW : lx, y, shW, PX);
          ctx.fillStyle = F(4);
          ctx.fillRect(sunLeft ? lx : rxx - ltW, y, ltW, PX);
          ctx.fillStyle = F(5);
          ctx.fillRect(sunLeft ? lx : rxx - PX, y, PX, PX);
          ctx.fillStyle = F(1);
          ctx.fillRect(sunLeft ? rxx - PX : lx, y, PX, PX);
          if (wd > PX * 3) {
            ctx.fillStyle = F(1);
            ctx.fillRect(qz(bx), y, PX, PX); // central rib
          }
          if (((y / PX) | 0) % 6 < 1) {
            ctx.fillStyle = F(5);
            ctx.fillRect(qz(bx - half * 0.6), y, PX, PX);
            ctx.fillRect(qz(bx + half * 0.5), y, PX, PX); // areoles
          }
        }
      };
      colu(cx, baseY, h, w);
      const na = 1 + ((seed >>> 3) % 2);
      for (let i = 0; i < na; i++) {
        const side = i % 2 ? 1 : -1;
        const ay = baseY - h * (0.45 + rng() * 0.2);
        const aw = w * 0.6;
        const armLen = (fw * 0.4) / PX;
        for (let k = 0; k < armLen; k++) {
          const x = cx + side * (w * 0.4 + k * PX);
          ctx.fillStyle = F(3);
          ctx.fillRect(qz(x), qz(ay - aw / 2), PX, qz(aw));
          ctx.fillStyle = F(5);
          ctx.fillRect(qz(x), qz(ay - aw / 2), PX, PX);
        }
        colu(cx + side * (w * 0.4 + fw * 0.4), ay + aw * 0.2, h * 0.4, aw);
      }
      ctx.fillStyle = BLOSSOM_S;
      ctx.fillRect(qz(cx - PX), qz(baseY - h - PX), qz(PX * 3), qz(PX * 2));
    }
    // giant fungi: a cluster of stalk + domed cap forms (alien signature)
    function treeMushroom(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const F = (i) => FOLIAGE_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      const k = 2 + ((seed >>> 3) % 2);
      const arr = [];
      for (let i = 0; i < k; i++)
        arr.push({
          o: (i - (k - 1) / 2) * fw * 0.7 + (rng() - 0.5) * 6,
          s: 0.5 + rng() * 0.6,
          sd: seed * 7 + i * 53,
        });
      arr.sort((a, b) => a.s - b.s);
      for (const m of arr) {
        const mh = htot * 0.7 * m.s;
        const sw = Math.max(PX * 2, fw * 0.18 * m.s);
        const capR = fw * 0.5 * m.s;
        const capY = baseY - mh;
        for (let y = qz(baseY); y >= qz(capY); y -= PX) {
          const lx = qz(cx + m.o - sw / 2),
            wd = Math.max(PX, qz(sw));
          ctx.fillStyle = F(4);
          ctx.fillRect(lx, y, wd, PX);
          ctx.fillStyle = F(5);
          ctx.fillRect(sunLeft ? lx : lx + wd - PX, y, PX, PX);
          ctx.fillStyle = F(3);
          ctx.fillRect(sunLeft ? lx + wd - PX : lx, y, PX, PX);
        }
        ctx.fillStyle = F(1);
        ctx.fillRect(qz(cx + m.o - capR * 0.8), qz(capY), qz(capR * 1.6), PX); // gills
        for (let y = qz(capY - capR * 0.85); y <= qz(capY); y += PX) {
          const ty = (y - capY) / (capR * 0.85);
          const hw = capR * Math.sqrt(Math.max(0, 1 - ty * ty));
          if (hw < PX) continue;
          const lx = qz(cx + m.o - hw),
            rxx = qz(cx + m.o + hw),
            wd = Math.max(PX, rxx - lx);
          const shW = Math.max(PX, qz(wd * 0.34));
          ctx.fillStyle = F(3 + Math.round(-ty * 2));
          ctx.fillRect(lx, y, wd, PX);
          ctx.fillStyle = F(2);
          ctx.fillRect(sunLeft ? rxx - shW : lx, y, shW, PX);
          ctx.fillStyle = F(6);
          ctx.fillRect(sunLeft ? lx : rxx - PX, y, PX, PX);
          const hh = ihash(qz(cx + m.o + CF), y);
          if ((hh & 7) === 0) {
            ctx.fillStyle = F(6);
            ctx.fillRect(qz(lx + (hh % wd)), y, PX, PX); // cap spots
          }
        }
      }
    }
    // flowering broadleaf: a leafy canopy dusted with world-coloured blossoms
    function treeFlowering(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const F = (i) => FOLIAGE_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      const tf = 0.32 + rng() * 0.08;
      const lean = (rng() - 0.5) * 0.5;
      treeTrunk(
        cx,
        baseY,
        baseY - htot * (tf + 0.16),
        Math.max(PX * 2, fw * 0.24),
        lean,
        seed,
        sunLeft,
        CF,
      );
      const cCy = baseY - htot * 0.66;
      const cRx = fw * 0.95,
        cRy = htot * 0.32;
      const k = 6 + ((seed >>> 3) % 3);
      const arr = [];
      for (let i = 0; i < k; i++) {
        const a = rng() * 6.28,
          rr = Math.sqrt(rng());
        arr.push({
          x: cx + Math.cos(a) * cRx * 0.5 * rr,
          y: cCy + Math.sin(a) * cRy * 0.6 * rr,
          r: fw * (0.4 + rng() * 0.2),
          sd: seed * 7 + i * 53,
          b: Math.round(rng() - 0.45),
        });
      }
      leafMass(cx, cCy, cRx * 0.78, cRy * 0.92, seed * 3 + 1, 0, sunLeft, CF);
      arr.sort((p, q) => p.y - q.y);
      for (const m of arr) leafMass(m.x, m.y, m.r, m.r * 0.94, m.sd, m.b, sunLeft, CF);
      const bn = (fw * 1.6) | 0;
      for (let i = 0; i < bn; i++) {
        const a = rng() * 6.28,
          rr = rng();
        const x = cx + Math.cos(a) * cRx * rr,
          y = cCy - cRy * 0.3 + Math.sin(a) * cRy * 0.8 * rr;
        ctx.fillStyle = rng() < 0.45 ? F(6) : BLOSSOM_S;
        ctx.fillRect(qz(x), qz(y), PX, PX);
      }
    }
    // weeping (willow): a low domed crown with drooping foliage strands
    function treeWeeping(cx, baseY, htot, fw, seed, sunLeft, CF) {
      const F = (i) => FOLIAGE_S[Math.max(0, Math.min(6, i))];
      const rng = mulberry32(seed);
      const lean = (rng() - 0.5) * 0.4;
      treeTrunk(
        cx,
        baseY,
        baseY - htot * 0.5,
        Math.max(PX * 2, fw * 0.24),
        lean,
        seed,
        sunLeft,
        CF,
      );
      const cCy = baseY - htot * 0.66;
      const cRx = fw * 0.95,
        cRy = htot * 0.2;
      leafMass(cx, cCy, cRx, cRy, seed * 3 + 1, 0, sunLeft, CF);
      const ns = Math.max(5, ((cRx * 2) / (fw * 0.18)) | 0);
      for (let i = 0; i < ns; i++) {
        const t = i / (ns - 1);
        const sxx = cx - cRx * 0.95 + t * cRx * 1.9;
        const dropTop = cCy + cRy * 0.4 * (1 - Math.abs(t * 2 - 1));
        const dl = htot * (0.28 + rng() * 0.22) * (0.6 + 0.5 * (1 - Math.abs(t * 2 - 1)));
        let x = sxx,
          y = dropTop;
        const steps = (dl / PX) | 0;
        for (let s = 0; s < steps; s++) {
          x += Math.sin((y + i) * 0.2) * 0.3;
          y += PX;
          ctx.fillStyle = F(2 + (s % 3 === 0 ? 1 : 0));
          ctx.fillRect(qz(x), qz(y), PX, PX);
          if (s % 4 === 0) {
            ctx.fillStyle = F(4);
            ctx.fillRect(qz(x), qz(y), PX, PX);
          }
        }
      }
    }
    function drawTree(type, cx, baseY, htot, fw, seed, sunLeft, CF) {
      if (type === 'bush' || type === 'snag') htot *= 0.55; // low forms
      switch (type) {
        case 'conifer':
          return treeConifer(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'columnar':
          return treeColumnar(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'umbrella':
          return treeUmbrella(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'bush':
          return treeBush(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'bare':
          return treeBare(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'snag':
          return treeSnag(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'palm':
          return treePalm(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'cactus':
          return treeCactus(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'mushroom':
          return treeMushroom(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'flowering':
          return treeFlowering(cx, baseY, htot, fw, seed, sunLeft, CF);
        case 'weeping':
          return treeWeeping(cx, baseY, htot, fw, seed, sunLeft, CF);
        default:
          return treeBroad(cx, baseY, htot, fw, seed, sunLeft, CF);
      }
    }
    // Foreground rock formations / canyon walls that rise ABOVE the walk line.
    // Drawn AFTER the actors (front pass) so the player occludes behind them.
    // Anchored at the bottom, scroll 1:1 with the ground, seeded + sparse.
    function drawNearFormations() {
      const bot = TUNING.CORRIDOR_BOTTOM,
        top = TUNING.CORRIDOR_TOP;
      const camFloat = camFollowX + lookAheadX;
      const sunLeft = SURF_LIGHT.sunX < W / 2;
      const kind = SURF_LIGHT.kind;
      const S = SURF_LIGHT.bodySeed; // per-body layout salt
      const span = SURF.FORM_SPAN;
      const cw = Math.ceil(camFloat);
      const first = cw - span * 2;
      for (let wx = first - (((first % span) + span) % span); wx < cw + W + span; wx += span) {
        const hsh = ihash(wx, 307 ^ S);
        const gap = kind === 'temperate' ? 12 : SURF.FORM_GAP; // temperate = forested
        if (hsh % 100 < gap) continue; // gaps -> open stretches
        const fw = SURF.FORM_W_MIN + ((hsh >>> 5) % (SURF.FORM_W_MAX - SURF.FORM_W_MIN));
        const fwx = wx + (hsh % span); // formation world x (shared sx frame)
        if (fwx - fw < WORLD_LEFT + SURF.FORM_SPAWN_CLEAR) continue; // keep the spawn area clear
        const fx = sx(fwx);
        if (fx < -fw - 30 || fx > W + fw + 30) continue;
        const styl = hsh % 3; // which of the type's three forms
        const fp = formParams(kind, styl);
        const baseY = H + 4; // anchored below the screen edge
        const basePeak =
          (SURF.FORM_PEAK_MIN + ((hsh >>> 9) % (SURF.FORM_PEAK_MAX - SURF.FORM_PEAK_MIN))) *
          fp.peakScale;
        if (kind === 'temperate' && (hsh >>> 11) % 100 >= 22) {
          // most temperate slots are vegetation (rest fall through to rock for
          // variety); each slot is a GROVE of 1-4 trees clustered around it,
          // varied type/scale/depth, drawn back-to-front (set-back ones smaller).
          const mix = TREE_MIX[TEMPERATE_VARIANT] || TREE_MIX.verdant;
          const n = 2 + ((hsh >>> 17) % 3);
          const grove = [];
          for (let j = 0; j < n; j++) {
            const jh = ihash(fwx + j * 911, (S ^ (j * 131 + 7)) >>> 0);
            const off = n === 1 ? 0 : (j / (n - 1) - 0.5) * fw * 2.4 + (((jh >>> 5) % 17) - 8);
            // j===0 is the near hero; the rest skew set-back + smaller
            const depth = j === 0 ? (jh & 63) / 255 : 0.35 + ((jh & 255) / 255) * 0.6;
            const scale = 1 - depth * 0.5;
            grove.push({
              wx: fwx + off,
              depth,
              scale,
              type: mix[(jh >>> 13) % mix.length],
              seed: (jh ^ (j * 2654435761)) >>> 0,
            });
          }
          grove.sort((a, b) => b.depth - a.depth); // back trees first
          for (const g of grove) {
            drawTree(
              g.type,
              sx(g.wx),
              baseY,
              (200 + basePeak) * g.scale,
              fw * g.scale,
              g.seed,
              sunLeft,
              camFloat,
            );
          }
          continue;
        }
        const clump = fp.clump || 1;
        // talus / scree apron at the base — gives the formation visual mass
        // instead of a stick planted on the ground.
        const tw = qz(fw * (clump > 1 ? 1.7 : 1.15));
        ctx.fillStyle = RAMP_S[0];
        ctx.fillRect(qz(fx - tw * 0.5), qz(H - PX * 2), tw, PX * 2); // contact shadow
        for (let t = 0; t < (clump > 1 ? 11 : 6); t++) {
          const th = ihash(wx, (t + 41) ^ S);
          const txp = qz(fx + ((th % tw) - tw * 0.5));
          const ty = qz(bot - PX * (1 + (th % 6)));
          ctx.fillStyle = th & 1 ? RAMP_S[1] : RAMP_S[2];
          ctx.fillRect(txp, ty, PX * 2, PX);
          if ((th & 7) === 0) {
            ctx.fillStyle = RAMP_S[4];
            ctx.fillRect(txp, ty - PX, PX, PX); // lit rubble fleck
          }
        }
        // central form's peak (used for perch/crater on the single-form types)
        const centralPeakY = Math.max(top - 6, bot - basePeak);
        for (let c = 0; c < clump; c++) {
          const ch = ihash(wx, (c * 17 + 3) ^ S);
          const ch2 = ihash(wx, (c * 17 + 11) ^ S);
          const fromCentre = Math.abs(c - (clump - 1) / 2);
          const spreadStep = fw * (kind === 'scorched' || kind === 'ice' ? 0.5 : 0.72);
          const offX = clump === 1 ? 0 : qz((c - (clump - 1) / 2) * spreadStep + ((ch % 5) - 2));
          // varied width + height; central members taller (a real massif)
          const wScale = clump === 1 ? 1 : 0.55 + (ch % 45) / 100;
          let subHalf = Math.max(PX * 2, (fw / 2) * wScale);
          const hScale =
            clump === 1 ? 1 : Math.max(0.42, 0.95 + (ch2 % 40) / 100 - fromCentre * 0.16);
          let subPeakAbove = Math.max(14, basePeak * hScale);
          // round mounds/domes/boulders read as DOMES: wider than tall
          if (fp.round) {
            subHalf = Math.max(subHalf, fw * (clump > 1 ? 0.7 : 0.95));
            subPeakAbove = Math.min(subPeakAbove, subHalf * 1.15);
          }
          const subPeakY = Math.max(top - 6, bot - subPeakAbove);
          const lean = (fp.lean || 0) * (ch & 8 ? 1 : -1);
          drawRockForm(fx + offX, baseY, subPeakY, subHalf, wx + c * 131, {
            sunLeft,
            taper: fp.taper,
            bulge: fp.bulge || 0,
            sharp: fp.sharp || 0,
            round: fp.round,
            lean,
            columnar: fp.columnar,
            flatTop: fp.flatTop,
            cap: fp.cap,
            accent: !fp.cap,
            lift: -1,
          });
          // stratified ledge notches on each sub-form (mesas / buttes / stacks)
          if (fp.strata) {
            for (let n = 0; n < 2; n++) {
              const ly = qz(bot - subPeakAbove * (0.32 + 0.28 * n));
              if (ly > subPeakY + 8) {
                ctx.fillStyle = RAMP_S[0];
                ctx.fillRect(qz(fx + offX - subHalf * 0.8), ly, qz(subHalf * 1.6), PX);
                ctx.fillStyle = RAMP_S[4];
                ctx.fillRect(qz(fx + offX - subHalf * 0.8), ly - PX, qz(subHalf * 1.6), PX);
              }
            }
          }
        }
        // moon boulder-pile: a smaller boulder perched on top
        if (fp.perch) {
          drawRockForm(fx, centralPeakY + PX * 2, centralPeakY - fw * 0.5, fw * 0.42, wx + 99, {
            sunLeft,
            taper: 0.25,
            bulge: 0.6,
            round: true,
            accent: true,
            lift: -1,
          });
        }
        // moon cratered-mound: an impact crater on the dome top
        if (fp.crater)
          drawCrater(
            fx,
            qz(centralPeakY + (bot - centralPeakY) * 0.08 + PX * 2),
            fw * 0.32,
            sunLeft,
          );
      }
    }
    function cycleSurface() {
      if (!surfaces.length) return;
      surfaceIdx = (surfaceIdx + 1) % surfaces.length;
      const lbl = document.getElementById('surface-label');
      if (lbl) lbl.textContent = surfaces[surfaceIdx].name || '';
    }

    // ----- reusable surface features (pixel-art, lit by the shared sun) -----
    // Impact crater on a floor seen at a shallow angle (elliptical): shadowed
    // bowl, sun-lit far rim, shadowed near rim, ejecta fleck.
    function drawCrater(cx, cy, r, sunLeft) {
      const rx = r,
        ry = Math.max(PX, r * 0.55);
      const rimLit = sunLeft ? RAMP_S[5] : RAMP_S[1];
      const rimShd = sunLeft ? RAMP_S[1] : RAMP_S[5];
      for (let y = -qz(ry); y <= ry; y += PX) {
        const t = y / ry;
        const hw = rx * Math.sqrt(Math.max(0, 1 - t * t));
        if (hw < PX) continue;
        const lx = qz(cx - hw),
          w = qz(hw * 2);
        // bowl floor: darker, with a shadow crescent on the anti-sun lower side
        ctx.fillStyle = RAMP_S[2];
        ctx.fillRect(lx, qz(cy + y), w, PX);
        if (y > -ry * 0.2) {
          ctx.fillStyle = RAMP_S[1];
          ctx.fillRect(sunLeft ? qz(cx) : lx, qz(cy + y), qz(w * 0.5), PX);
        }
        // rim texels
        ctx.fillStyle = rimLit;
        ctx.fillRect(lx, qz(cy + y), PX, PX);
        ctx.fillStyle = rimShd;
        ctx.fillRect(lx + w - PX, qz(cy + y), PX, PX);
      }
      // bright far-rim arc (catches the sun)
      ctx.fillStyle = RAMP_S[5];
      ctx.fillRect(qz(cx - rx * 0.4), qz(cy - ry), qz(rx * 0.8), PX);
    }
    // a branching crack that scrolls with the ground; ember-lit on scorched.
    // emberCol is a precomputed rgb() string (or null) — the ember decision is
    // keyed to (seed,i) so it's world-stable, not screen-anchored.
    function crackLine(x0, y0, len, dir, seed, emberCol) {
      let x = x0,
        y = y0;
      const steps = Math.max(2, (len / PX) | 0);
      for (let i = 0; i < steps; i++) {
        x += Math.cos(dir) * PX;
        y += Math.sin(dir) * PX;
        dir += (ih01(seed + i, seed * 3) - 0.5) * 0.7;
        ctx.fillStyle = RAMP_S[0];
        ctx.fillRect(qz(x), qz(y), PX, PX);
        if (emberCol && (ihash(seed + i, 91) & 7) < 3) {
          ctx.fillStyle = emberCol;
          ctx.fillRect(qz(x), qz(y), PX, PX);
        }
        // occasional branch
        if ((ihash(seed, i) & 15) === 0 && i > 2) {
          crackLine(x, y, len * 0.4, dir + (ih01(i, seed) > 0.5 ? 1 : -1), seed * 7 + i, emberCol);
        }
      }
    }

    // Wavy, low-contrast, multi-row dithered transition between two colours —
    // replaces hard single-row seams (which read as straight dotted ruler-lines)
    // with an organic blend that disappears into the terrain. cUp sits above the
    // wavy baseline, cLo below; the ~6px zone is ordered-dithered across.
    function seamBlend(yBase, amp, seed, cUp, cLo, camFloat, M) {
      const zone = PX * 3;
      const cUpS = rgbOf(cUp),
        cLoS = rgbOf(cLo);
      for (let x = qz(-M); x < W + M; x += PX) {
        const wx = x + camFloat;
        const yc = qz(yBase + (fnoise(wx * 0.018, seed, 2) - 0.5) * amp);
        for (let y = yc - zone; y <= yc + zone; y += PX) {
          const t = (y - (yc - zone)) / (zone * 2);
          ctx.fillStyle = ditherB(x, y, t) ? cLoS : cUpS;
          ctx.fillRect(x, y, PX, PX);
        }
      }
    }

    // The walkable ground — banded depth + per-surface detail, all on the texel
    // grid, world-anchored so it scrolls under the player as real terrain.
    // dithered two-tone patch (organic blob fill), world-anchored so the
    // dither doesn't crawl with the camera. Used for lava pools, maria, ice
    // chaos, subsurface tint, puddles — one shared lightweight primitive.
    function ditherPatch(fx, fy, w, h, camFloat, colA, colB, t) {
      const aS = typeof colA === 'string' ? colA : rgbOf(colA);
      const bS = typeof colB === 'string' ? colB : rgbOf(colB);
      for (let x = qz(fx); x < fx + w; x += PX)
        for (let y = qz(fy); y < fy + h; y += PX) {
          ctx.fillStyle = ditherB(qz(x + camFloat), y, t) ? bS : aS;
          ctx.fillRect(x, y, PX, PX);
        }
    }
    function drawGround(top, bot, camFloat, M) {
      const kind = SURF_LIGHT.kind;
      const S = SURF_LIGHT.bodySeed; // per-body floor-feature salt (craters/maria/grass differ between bodies)
      const depth = bot - top;
      const sunLeft = SURF_LIGHT.sunX < W / 2;
      // base
      ctx.fillStyle = RAMP_S[3];
      ctx.fillRect(-M, top, W + 2 * M, depth);
      // far band recedes into the sky haze (atmospheric perspective)
      const farH = qz(depth * 0.16);
      const hazeC = mixC(RAMP[3], SURF_LIGHT.horiz, 0.32);
      ctx.fillStyle = rgbOf(hazeC);
      ctx.fillRect(-M, top, W + 2 * M, farH);
      seamBlend(top + farH, 7, 61, hazeC, RAMP[3], camFloat, M);
      // near band slightly richer toward the drop-off (low contrast, wavy)
      const nearH = qz(depth * 0.22);
      const nearC = mixC(RAMP[3], RAMP[2], 0.55);
      ctx.fillStyle = rgbOf(nearC);
      ctx.fillRect(-M, bot - nearH + PX * 4, W + 2 * M, nearH - PX * 4);
      seamBlend(bot - nearH, 9, 83, RAMP[3], nearC, camFloat, M);
      // organic tonal mottle (low-freq noise patches)
      const cw = Math.ceil(camFloat);
      for (let wx = cw - 40 - (((cw % 24) + 24) % 24); wx < cw + W + 24; wx += 12) {
        const n = fnoise(wx * 0.04, 71, 3);
        if (n > 0.62) {
          const sxp = wx - camFloat;
          const py = top + qz(8 + ((ihash(wx, 5) >>> 4) % (depth - 16)));
          ctx.fillStyle = rgbOf(n > 0.78 ? RAMP[2] : mixC(RAMP[3], RAMP[2], 0.5));
          const pw = qz(4 + ((ihash(wx, 6) >>> 3) % 8));
          ctx.fillRect(qz(sxp), py, pw, PX * 2);
        }
      }
      // all-over grain (salt + pepper), world-anchored
      for (let wx = cw - (((cw % 5) + 5) % 5); wx < cw + W; wx += 5) {
        const sxp = wx - camFloat;
        if (sxp < -2 || sxp > W) continue;
        const h = ihash(wx, 17);
        const ny = top + 4 + (h % (depth - 8));
        ctx.fillStyle = (h & 1) === 0 ? RAMP_S[2] : RAMP_S[4];
        ctx.fillRect(qz(sxp), qz(ny), PX, PX);
      }
      // ---- per-surface features (seeded slots, scrolling) ----
      const span = 46;
      const fb = cw - span;
      for (let wx = fb - (((fb % span) + span) % span); wx < cw + W + span; wx += span) {
        const hsh = ihash(wx, 101 ^ S);
        if (hsh % 100 < 42) continue; // empty slots
        const fx = wx - camFloat + (hsh % span);
        if (fx < -30 || fx > W + 30) continue;
        const fy = top + 14 + ((hsh >>> 7) % (depth - 26));
        const sub = (hsh >>> 11) & 3; // 4 feature variants per type
        if (kind === 'moon') {
          // airless cratered regolith: craters (big ones throw bright ejecta
          // rays), dark maria basalt patches, and gravel scatter.
          if (sub === 0 || sub === 1) {
            const cr = 5 + ((hsh >>> 13) % 9);
            drawCrater(fx, fy, cr, sunLeft);
            if (cr > 10) {
              ctx.fillStyle = RAMP_S[5]; // ejecta rays from fresh impacts
              for (let r = 0; r < 4; r++) {
                const a = (ihash(wx, r + 7) % 628) / 100;
                const rl = cr + 3 + (ihash(wx, r) % 7);
                ctx.fillRect(qz(fx + Math.cos(a) * rl), qz(fy + Math.sin(a) * rl * 0.55), PX, PX);
              }
            }
          } else if (sub === 2) {
            ditherPatch(
              fx - 6,
              fy - 2,
              qz(12 + (hsh % 14)),
              qz(5 + (hsh % 4)),
              camFloat,
              RAMP[2],
              RAMP[1],
              0.5,
            ); // mare
          } else {
            for (let g = 0; g < 3 + (hsh % 3); g++) {
              const gx = qz(fx + ((ihash(wx, g) % 22) - 11));
              const gy = qz(fy + ((ihash(wx, g + 30) % 14) - 7));
              ctx.fillStyle = RAMP_S[4];
              ctx.fillRect(gx, gy, PX, PX);
              ctx.fillStyle = RAMP_S[1];
              ctx.fillRect(gx, gy + PX, PX, PX);
            }
          }
        } else if (kind === 'barren') {
          // weathered rock: strata ledges, mineral-vein flecks, dust streaks.
          if (sub === 0) {
            const lw = qz(10 + (hsh % 18));
            ctx.fillStyle = RAMP_S[4];
            ctx.fillRect(qz(fx), qz(fy), lw, PX); // lit ledge
            ctx.fillStyle = RAMP_S[0];
            ctx.fillRect(qz(fx), qz(fy + PX), lw, PX); // shadow under
          } else if (sub === 1) {
            for (let g = 0; g < 4 + (hsh % 4); g++) {
              const gx = qz(fx + g * PX * 2 + ((ihash(wx, g) % 4) - 2));
              ctx.fillStyle = g % 2 ? ACCENT_S : RAMP_S[5]; // mineral vein
              ctx.fillRect(gx, qz(fy + ((ihash(wx, g) % 4) - 2)), PX, PX);
            }
          } else if (sub === 2) {
            ditherPatch(
              fx - 4,
              fy,
              qz(14 + (hsh % 16)),
              qz(4 + (hsh % 4)),
              camFloat,
              RAMP[3],
              RAMP[2],
              0.5,
            ); // dust streak
          } else {
            for (let g = 0; g < 3; g++) {
              const gx = qz(fx + ((ihash(wx, g) % 18) - 9));
              ctx.fillStyle = RAMP_S[1];
              ctx.fillRect(gx, qz(fy + PX), PX, PX);
              ctx.fillStyle = RAMP_S[4];
              ctx.fillRect(gx, qz(fy), PX, PX);
            }
          }
        } else if (kind === 'scorched') {
          // dark crust + lava: branching ember cracks, glowing lava pools
          // (emissive), and cooling-crust crackle with ash flecks.
          if (sub === 0 || sub === 1) {
            crackLine(fx, fy, 16 + (hsh % 24), (hsh % 6) - 3 + Math.PI / 2, wx, EMBER_S);
          } else if (sub === 2) {
            const pw = qz(8 + (hsh % 12)),
              ph = qz(4 + (hsh % 4));
            ditherPatch(fx, fy, pw, ph, camFloat, RAMP[1], EMBER09_S, 0.5); // pool
            ctx.fillStyle = EMBER_S; // hot core
            ctx.fillRect(qz(fx + pw * 0.4), qz(fy + ph * 0.4), PX, PX);
          } else {
            // cooling-crust crackle (fine dark hairlines) + an ash fleck
            ctx.fillStyle = RAMP_S[0];
            const bw = qz(6 + (hsh % 10));
            ctx.fillRect(qz(fx), qz(fy), bw, PX);
            ctx.fillRect(qz(fx + bw * 0.5), qz(fy - PX), PX, qz(3 + (hsh % 3)));
            ctx.fillStyle = rgbOf(mixC(RAMP[3], [200, 195, 185], 0.4));
            ctx.fillRect(qz(fx + bw), qz(fy - PX), PX, PX);
          }
        } else if (kind === 'ice') {
          // bright cold ice: fracture lineae (raised ridge + grooved centre),
          // fresh-ice sheen patches, jumbled chaos blocks, subsurface tint.
          if (sub === 0) {
            const len = 16 + (hsh % 22),
              dir = (hsh % 6) - 3;
            crackLine(fx, fy - PX, len, dir, wx, RAMP_S[6]); // lit ridge
            crackLine(fx, fy, len, dir, wx + 1, rgbOf(mixC(RAMP[1], TEMPERATE_OCEAN_RGB[1], 0.4))); // groove
          } else if (sub === 1) {
            const pw = qz(8 + (hsh % 16));
            for (let x = qz(fx); x < fx + pw; x += PX)
              for (let y = qz(fy); y < fy + qz(6); y += PX)
                if (ditherB(qz(x + camFloat), y, 0.5)) {
                  ctx.fillStyle = RAMP_S[5];
                  ctx.fillRect(x, y, PX, PX);
                }
            ctx.fillStyle = RAMP_S[6];
            ctx.fillRect(qz(fx + (hsh % pw)), qz(fy), PX, PX); // sparkle
          } else if (sub === 2) {
            for (let g = 0; g < 5 + (hsh % 4); g++) {
              // chaos terrain: jumbled lit/shadow blocks
              const gx = qz(fx + ((ihash(wx, g) % 20) - 10));
              const gy = qz(fy + ((ihash(wx, g + 9) % 8) - 4));
              ctx.fillStyle = g & 1 ? RAMP_S[5] : RAMP_S[1];
              ctx.fillRect(gx, gy, PX * 2, PX);
            }
          } else {
            ditherPatch(
              fx,
              fy,
              qz(10 + (hsh % 14)),
              qz(5 + (hsh % 4)),
              camFloat,
              RAMP[3],
              rgbOf(mixC(RAMP[2], TEMPERATE_OCEAN_RGB[2], 0.5)),
              0.5,
            ); // subsurface-ocean tint
          }
        } else {
          // temperate: grass tufts, moss patches, flowers, small puddles.
          if (sub === 3) {
            ditherPatch(
              fx,
              fy,
              qz(8 + (hsh % 12)),
              qz(4 + (hsh % 3)),
              camFloat,
              rgbOf(mixC(RAMP[3], TEMPERATE_OCEAN_RGB[3], 0.6)),
              rgbOf(TEMPERATE_OCEAN_RGB[4]),
              0.5,
            ); // puddle
          } else {
            for (let g = 0; g < 2 + (hsh % 3); g++) {
              const gx = qz(fx + ((ihash(wx, g) % 18) - 9));
              ctx.fillStyle = g % 2 ? ACCENT_S : rgbOf(mixC(ACCENT, RAMP[2], 0.5));
              ctx.fillRect(gx, qz(fy), PX, qz(3 + (ihash(wx, g) % 3)));
              if (sub === 2 && g === 1) {
                ctx.fillStyle = BLOSSOM_S; // flower — matches the world's bloom
                ctx.fillRect(gx, qz(fy - PX), PX, PX);
              }
            }
            if (sub === 1)
              ditherPatch(
                fx - 4,
                fy + PX,
                qz(10 + (hsh % 10)),
                qz(4),
                camFloat,
                RAMP[3],
                rgbOf(mixC(ACCENT, RAMP[1], 0.4)),
                0.5,
              ); // moss
            ctx.fillStyle = RAMP_S[2];
            ctx.fillRect(qz(fx + 6), qz(fy + 2), PX, PX);
          }
        }
      }
      // ---- edges ----
      // far horizon contact: a soft lit rim where ground meets the outskirts
      ctx.fillStyle = rgbOf(mixC(RAMP[4], SURF_LIGHT.horiz, 0.4));
      ctx.fillRect(-M, top, W + 2 * M, PX);
      // near drop-off: ambient-occlusion shadow line (the near terrain crest
      // draws just below, against this)
      ctx.fillStyle = RAMP_S[0];
      ctx.fillRect(-M, bot - PX, W + 2 * M, PX);
    }

    // --- landed ship: the side sprite the player arrived in, parked at the left
    // as the start anchor (consts live with the spawn/bounds block above). Lit +
    // hazed to the scene (dark at night), re-baked when the surface changes.
    let shipBakedFor = -2;
    let shipRuns = [];
    function parseHex(h) {
      const n = parseInt(h[0] === '#' ? h.slice(1) : h, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function bakeLandedShip() {
      const horiz = SURF_LIGHT.horiz,
        day = SURF_LIGHT.day,
        n = SURF_LIGHT.night;
      const lit = 0.34 + 0.66 * day;
      shipRuns = landedShip.runs.map((r) => {
        let c = parseHex(r.c);
        c = [c[0] * lit, c[1] * lit, c[2] * lit];
        c = [
          c[0] * (1 - n) + (c[0] * 0.4 + 12) * n,
          c[1] * (1 - n) + (c[1] * 0.45 + 16) * n,
          c[2] * (1 - n) + (c[2] * 0.6 + 34) * n,
        ];
        c = mixC(c, horiz, 0.18); // distance haze blends it into the scene
        return { x: r.x, y: r.y, w: r.w, c: rgbOf(c) };
      });
      shipBakedFor = surfaceIdx;
    }
    function drawLandedShip() {
      const S = TUNING.SHIP_SCALE,
        wpx = landedShip.w * S;
      const baseX = sx(TUNING.SHIP_WORLD_X);
      if (baseX < -wpx || baseX > W + wpx) return; // off-screen
      if (shipBakedFor !== surfaceIdx) bakeLandedShip();
      const groundY = sy(TUNING.SHIP_DEPTH);
      // contact shadow (matches the actor shadow style)
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.beginPath();
      ctx.ellipse(baseX + wpx / 2, groundY + 1, wpx * 0.42, S * 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const r of shipRuns) {
        ctx.fillStyle = r.c;
        ctx.fillRect(baseX + r.x * S, groundY - (r.y + 1 - SHIP_Y_MIN) * S, r.w * S, S);
      }
    }

    // =========================================================
    // Rendering
    // =========================================================
    // ---------------------------------------------------------------
    // Per-type atmosphere. Gated by surface kind so worlds feel different
    // air to air: scorched shimmers + drifts ash/embers, ice gets fog +
    // aurora, temperate drifts clouds/haze, and the AIRLESS moon gets
    // nothing (its dead-clear sky is itself a tell). All lightweight: a
    // few dithered bands + a handful of seeded, time-driven motes.
    // ---------------------------------------------------------------
    function drawSkyAtmo(top, camFloat, elapsed) {
      const k = SURF_LIGHT.kind;
      if (k === 'ice') {
        // aurora: wavy ribbons high in the sky — only after dusk (invisible by
        // day), brightest deep at night. Slow parallax so it isn't screen-locked.
        const str = Math.max(0, SURF_LIGHT.night - 0.06) * 1.1;
        if (str <= 0.01) return;
        const cols = [
          [90, 230, 180],
          [120, 170, 240],
        ];
        for (let r = 0; r < 2; r++) {
          const cy = top * (0.2 + r * 0.16);
          const colS = rgbOf(mixC(cols[r], SURF_LIGHT.horiz, 0.25));
          const par = camFloat * 0.03;
          for (let x = qz(-8); x < W + 8; x += PX) {
            const sxw = x + par;
            const wob = Math.sin(sxw * 0.018 + elapsed * 0.4 + r * 2) * 7 * top * 0.012;
            const band = 3 + 2 * Math.sin(sxw * 0.01 - elapsed * 0.3 + r);
            const y = qz(cy + wob);
            for (let dy = 0; dy < band; dy += PX)
              if (ditherB(x, y + dy, str * (1 - dy / band))) {
                ctx.fillStyle = colS;
                ctx.fillRect(x, y + dy, PX, PX);
              }
          }
        }
      } else if (k === 'temperate') {
        // drifting cloud bands (slow parallax) — soft, broad, low-contrast so
        // they read as cloud not dashes.
        const cloudS = rgbOf(mixC([232, 236, 244], SURF_LIGHT.horiz, 0.5));
        for (let r = 0; r < 3; r++) {
          const cy = top * (0.16 + r * 0.18);
          const drift = camFloat * 0.04 + elapsed * (2 + r);
          for (let x = qz(-8); x < W + 8; x += PX) {
            const n = fnoise((x + drift) * 0.009, 90 + r * 17, 3);
            if (n > 0.52) {
              const h = qz(3 + (n - 0.52) * 26);
              for (let dy = 0; dy < h; dy += PX)
                if (ditherB(x, qz(cy) + dy, 0.4 * (1 - dy / h) + 0.12)) {
                  ctx.fillStyle = cloudS;
                  ctx.fillRect(x, qz(cy) + dy, PX, PX);
                }
            }
          }
        }
      }
    }
    function drawLowHaze(top, camFloat, elapsed) {
      const k = SURF_LIGHT.kind;
      if (k === 'ice') {
        // low ground-fog bank hugging the horizon, slow drift
        const fogS = rgbOf(mixC(RAMP[5], SURF_LIGHT.horiz, 0.5));
        const drift = camFloat * 0.05 + elapsed * 3;
        for (let x = qz(-8); x < W + 8; x += PX) {
          const n = fnoise((x + drift) * 0.02, 200, 3);
          const h = qz(3 + n * 9);
          for (let dy = 0; dy < h; dy += PX)
            if (ditherB(x, top + dy, 0.55 * (1 - dy / h))) {
              ctx.fillStyle = fogS;
              ctx.fillRect(x, top + dy, PX, PX);
            }
        }
      }
    }
    function drawAirMotes(top, bot, camFloat, elapsed) {
      const k = SURF_LIGHT.kind;
      let n = 0,
        emberK = false,
        dust = false;
      if (k === 'scorched') {
        n = 16;
        emberK = true;
      } else if (k === 'temperate') {
        n = 10;
      } else if (k === 'barren') {
        n = 12;
        dust = true;
      } else return; // ice/moon: clear air
      // Motes live in the play band the player walks, so they must scroll
      // with the world (parallax 1.0) like the ground/terrain — subtract
      // camFloat. They're tiled across TILE so the field always fills the
      // screen, with a slow drift on top. (Bug was: screen-anchored, no
      // camFloat, so they slid against everything else as the camera moved.)
      const TILE = W + 80;
      for (let i = 0; i < n; i++) {
        const seedX = (hashStr('mote' + i) % 10000) / 10000;
        const speed = 6 + (i % 5) * 3;
        const driftX = dust ? elapsed * (10 + speed) : elapsed * speed * 0.4;
        const driftY = dust ? 0 : elapsed * (speed * 0.5); // rise (subtract) for embers/pollen
        const px = qz(((((seedX * TILE - driftX - camFloat) % TILE) + TILE) % TILE) - 40);
        const range = bot - top - 20;
        const baseY = top + 12 + ((hashStr('moteY' + i) % Math.max(1, range | 0)) | 0);
        const py = qz(((((baseY - driftY) % range) + range) % range) + top + 6);
        if (px < -2 || px > W) continue;
        if (emberK) {
          ctx.fillStyle = i % 3 === 0 ? EMBER_S : rgbOf(mixC(RAMP[1], [60, 56, 54], 0.5)); // ember or ash
        } else if (dust) {
          ctx.fillStyle = rgbOf(mixC(RAMP[3], RAMP[4], 0.5));
        } else {
          ctx.fillStyle = rgbOf(mixC(ACCENT, [235, 235, 210], 0.4)); // pollen
        }
        ctx.fillRect(px, py, PX, PX);
        if (emberK && i % 3 === 0) {
          // ember leaves a faint 1px trail
          ctx.fillStyle = EMBER09_S;
          ctx.fillRect(px, py + PX, PX, PX);
        }
      }
    }
    function drawArena() {
      const top = TUNING.CORRIDOR_TOP,
        bot = TUNING.CORRIDOR_BOTTOM;
      // Overscan margin so the screen-shake translate never reveals
      // unpainted canvas at the shifted edges.
      const M = Math.ceil(TUNING.SHAKE_MAX) + 1;
      const camFloat = camFollowX + lookAheadX;
      const elapsed = gameClock.getElapsed();
      // far wall (above the corridor) -> orbital sky (parallax + true time-of-day).
      drawSky(top, camFloat);
      // build this frame's surface palette (ramp/accent) from the stashed light
      buildPalette();
      // high-sky atmosphere (aurora / clouds) behind the mountains
      drawSkyAtmo(top, camFloat, elapsed);
      // mid-distance planetary outskirts bridging the sky and the ground
      drawOutskirts(top, camFloat);
      // low atmosphere hugging the horizon (ice fog / scorched heat shimmer)
      drawLowHaze(top, camFloat, elapsed);
      // the walkable ground you stand on — themed + detailed per surface
      drawGround(top, bot, camFloat, M);
      // the player's landed ship — the start anchor parked at the far left
      drawLandedShip();
      // near terrain (the bottom band) — its own zone (future caves/settlements)
      drawNearTerrain(bot, H, camFloat, M);
      // drifting air motes (scorched ash/embers, temperate pollen, barren dust)
      drawAirMotes(top, bot, camFloat, elapsed);
    }

    function drawShadow(scrX, scrY, r) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(scrX, scrY, r, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---------------------------------------------------------------
    // Particles - dust puffs (foot-plant + skid) and motion streaks.
    // Both render as integer-positioned fillRect clusters so they
    // match the pixel-art aesthetic of the rest of the canvas; no
    // anti-aliased arcs or lineWidth strokes. Position / size /
    // length come from the spawn-time params; the draw functions
    // disperse + fade them over their life.
    // ---------------------------------------------------------------
    function drawParticles() {
      for (const p of particles) {
        const k = 1 - p.t / p.life; // 1 (fresh) -> 0 (gone)
        if (k <= 0) continue;
        const px = sx(p.x),
          py = sy(p.y);
        if (p.kind === 'dust') drawDustPixels(px, py, k, p);
        else if (p.kind === 'scuff') drawScuffPixels(px, py, k, p);
      }
    }

    // Designed dust pixel patterns. Each entry is [dx, dy, core] -
    // core=1 pixels render in the warm "kicked dirt" tone (close to
    // the spawn, freshest debris), core=0 pixels in the cool
    // "dispersing dust" tone (the cloud edges that have settled into
    // the ambient light). Three variants per size tier + three for
    // skid give visual variety so consecutive puffs don't look
    // mechanically identical. All dy <= 0 so dust never renders
    // below the floor line where it was kicked up.
    const DUST_VARIANTS = {
      1: [
        [
          [0, 0, 1],
          [1, 0, 1],
          [0, -1, 0],
        ],
        [
          [0, 0, 1],
          [-1, 0, 1],
          [1, -1, 0],
        ],
        [
          [0, 0, 1],
          [1, 0, 1],
          [1, -1, 0],
        ],
      ],
      2: [
        [
          [0, 0, 1],
          [1, 0, 1],
          [-1, 0, 1],
          [0, -1, 1],
          [1, -1, 0],
          [-1, -2, 0],
        ],
        [
          [0, 0, 1],
          [1, 0, 1],
          [-1, 0, 1],
          [0, -1, 1],
          [0, -2, 0],
          [2, 0, 0],
        ],
        [
          [0, 0, 1],
          [-1, 0, 1],
          [1, 0, 1],
          [0, -1, 1],
          [-1, -1, 0],
          [1, -2, 0],
        ],
      ],
      3: [
        [
          [0, 0, 1],
          [1, 0, 1],
          [-1, 0, 1],
          [2, 0, 0],
          [0, -1, 1],
          [1, -1, 1],
          [-1, -1, 0],
          [0, -2, 0],
          [1, -2, 0],
        ],
        [
          [0, 0, 1],
          [1, 0, 1],
          [-1, 0, 1],
          [0, -1, 1],
          [-1, -1, 1],
          [1, -1, 0],
          [-2, 0, 0],
          [2, -1, 0],
          [0, -2, 0],
        ],
        [
          [0, 0, 1],
          [1, 0, 1],
          [2, 0, 0],
          [-1, 0, 1],
          [0, -1, 1],
          [1, -1, 1],
          [3, -1, 0],
          [1, -2, 0],
          [0, -2, 0],
        ],
      ],
      skid: [
        [
          [0, 0, 1],
          [1, 0, 1],
          [-1, 0, 1],
          [2, 0, 0],
          [-2, 0, 0],
          [3, 0, 0],
          [0, -1, 1],
          [1, -1, 1],
          [-1, -1, 0],
          [2, -1, 0],
          [0, -2, 0],
          [1, -2, 0],
        ],
        [
          [0, 0, 1],
          [-1, 0, 1],
          [1, 0, 1],
          [-2, 0, 0],
          [2, 0, 0],
          [0, -1, 1],
          [-1, -1, 1],
          [1, -1, 0],
          [-3, 0, 0],
          [-1, -2, 0],
          [0, -2, 0],
        ],
        [
          [0, 0, 1],
          [1, 0, 1],
          [-1, 0, 1],
          [2, 0, 0],
          [-2, 0, 0],
          [3, 0, 0],
          [0, -1, 1],
          [1, -1, 0],
          [-1, -1, 1],
          [2, -1, 0],
          [1, -2, 0],
        ],
      ],
    };

    function drawDustPixels(x, y, k, p) {
      // Pick the variant set + the specific pattern. p.variant is
      // chosen at spawn so the same puff renders the same pattern
      // every frame; consecutive spawns get different variants.
      const variants = DUST_VARIANTS[p.skid ? 'skid' : p.size || 2];
      const pattern = variants[(p.variant | 0) % variants.length];

      // Lateral dispersion - outer (non-core) pixels drift away
      // from the center as the puff ages. Smaller than before since
      // we're also doing vertical rise now.
      const sp = Math.round((1 - k) * (1 + (p.skid ? 1 : 0)));
      // Vertical rise - the whole cluster floats up as it ages,
      // mushroom-cloud style. Upper pixels rise a touch more than
      // base pixels (handled below) so the shape stretches.
      const rise = Math.round((1 - k) * ((p.size || 2) * 1.6 + (p.skid ? 1.5 : 0)));

      const x0 = Math.round(x);
      const y0 = Math.round(y) - 1 - rise;
      const baseAlpha = k * (p.skid ? 1.15 : 1);

      // Pass 1: outer (cool) pixels - the settled / dispersing dust.
      // Pushed further from center by sp, and upper pixels rise an
      // extra step so the cloud stretches into a mushroom over life.
      ctx.fillStyle = `rgba(195,205,220,${0.5 * baseAlpha})`;
      for (const [dx, dy, core] of pattern) {
        if (core) continue;
        const px = x0 + dx + Math.sign(dx) * sp;
        const py = y0 + dy - (dy < 0 ? sp : 0);
        ctx.fillRect(px, py, 1, 1);
      }
      // Pass 2: core (warm) pixels - the freshly-kicked dirt close
      // to the foot, brighter and warmer-toned.
      ctx.fillStyle = `rgba(235,222,200,${0.72 * baseAlpha})`;
      for (const [dx, dy, core] of pattern) {
        if (!core) continue;
        ctx.fillRect(x0 + dx, y0 + dy, 1, 1);
      }
      // Bright highlight spark - single pixel above the cluster,
      // only during the freshest 35% of life. Reads as the initial
      // bright flash of the kick before the cloud disperses.
      if (k > 0.65) {
        ctx.fillStyle = `rgba(255,248,225,${(k - 0.65) * 2.4})`;
        ctx.fillRect(x0, y0 - 1, 1, 1);
      }
    }

    // Designed scuff variants - each is a list of [dx, dy, alphaMul]
    // pixels forming a distinct footprint / scuff mark on the floor.
    // 5 variants total (indexed 0-4) for variety; variant 4 is the
    // longest "drag" pattern, biased to skids.
    const SCUFF_VARIANTS = [
      // 0: heel print - 3 across + a trailing dot
      [
        [-1, 0, 1.0],
        [0, 0, 1.0],
        [1, 0, 1.0],
        [2, 1, 0.6],
      ],
      // 1: scuff drag - 3 across with diagonal tail
      [
        [-1, 0, 1.0],
        [0, 0, 1.0],
        [1, 0, 1.0],
        [1, 1, 0.7],
        [2, 2, 0.4],
      ],
      // 2: double cluster - two separated stubs
      [
        [-2, 0, 0.85],
        [-1, 0, 1.0],
        [1, 0, 1.0],
        [2, 0, 0.7],
      ],
      // 3: angled smudge - 3 across + offset cluster below-left
      [
        [-1, 0, 1.0],
        [0, 0, 1.0],
        [1, 0, 1.0],
        [-2, 1, 0.7],
        [-1, 1, 0.85],
      ],
      // 4: long drag (skid bias) - 5 across + extended tail
      [
        [-2, 0, 1.0],
        [-1, 0, 1.0],
        [0, 0, 1.0],
        [1, 0, 1.0],
        [2, 0, 1.0],
        [0, 1, 0.7],
        [1, 1, 0.6],
        [1, 2, 0.4],
      ],
    ];

    function drawScuffPixels(x, y, k, p) {
      // Pick the variant pattern. p.variant is set at spawn so the
      // scuff mark stays stable as it fades. Alpha attenuates with
      // life; each pixel can also have its own intra-pattern alpha
      // multiplier for shape definition (heavier center, lighter
      // tail).
      const pattern = SCUFF_VARIANTS[(p.variant | 0) % SCUFF_VARIANTS.length];
      const baseAlpha = 0.34 * k;
      const xR = Math.round(x);
      const yR = Math.round(y);
      for (let i = 0; i < pattern.length; i++) {
        const cell = pattern[i];
        ctx.fillStyle = `rgba(0,0,0,${baseAlpha * cell[2]})`;
        ctx.fillRect(xR + cell[0], yR + cell[1], 1, 1);
      }
    }

    function drawEnemy(e) {
      const z = TUNING.ZOOM;
      const st = e.state || 'approach';
      // Telegraph tells: rear back + a filling warning bar through the windup,
      // a white flash + forward lunge on the strike, dim through recover/stagger
      // (your punish window). Without these the windup is invisible = unfair.
      let lean = 0,
        flash = 0,
        dim = false,
        windP = 0;
      if (st === 'windup') {
        windP = Math.min(1, e.stateT / TUNING.ENEMY_WINDUP);
        lean = -e.face * (2 + 4 * windP);
        flash = 0.2 + 0.5 * windP;
      } else if (st === 'strike') {
        lean = e.face * 3;
        flash = 1;
      } else if (st === 'recover') {
        dim = true;
      } else if (st === 'stagger') {
        dim = true;
        lean = -e.face * 2;
      }
      const x = sx(e.x + lean),
        feet = sy(e.y);
      const bw = 6 * z,
        bh = 13 * z;
      drawShadow(sx(e.x), feet, bw * 0.7);
      const bx = Math.round(x - bw / 2),
        by = Math.round(feet - bh);
      ctx.fillStyle = dim ? '#4a2023' : '#7a2f33';
      ctx.fillRect(bx, by, bw, bh - 5 * z);
      const hs = 5 * z;
      const hx = Math.round(x - hs / 2),
        hy = Math.round(feet - bh - hs + 2);
      ctx.fillStyle = dim ? '#5e272b' : '#9a3d42';
      ctx.fillRect(hx, hy, hs, hs);
      // eyes (face the player)
      ctx.fillStyle = st === 'stagger' ? '#7a6a55' : '#ffd2a0';
      const dir = e.face || (player.x >= e.x ? 1 : -1);
      ctx.fillRect(
        Math.round(x - hs / 2 + (dir > 0 ? hs - 4 : 1)),
        Math.round(feet - bh - hs + 4),
        3,
        3,
      );
      // telegraph flash overlay
      if (flash > 0) {
        ctx.save();
        ctx.globalAlpha = flash * 0.55;
        ctx.fillStyle = st === 'strike' ? '#ffffff' : '#ffd24a';
        ctx.fillRect(bx, by, bw, bh - 5 * z);
        ctx.fillRect(hx, hy, hs, hs);
        ctx.restore();
      }
      // windup warning bar — fills as the strike approaches
      if (st === 'windup') {
        const wbw = bw + 6;
        const wx = Math.round(x - wbw / 2),
          wy = Math.round(feet - bh - hs - 12);
        ctx.fillStyle = '#3a1414';
        ctx.fillRect(wx, wy, wbw, 3);
        ctx.fillStyle = windP > 0.7 ? '#ff5a4a' : '#ffd24a';
        ctx.fillRect(wx, wy, Math.round(wbw * windP), 3);
      }
      // hp bar
      const frac = Math.max(0, e.hp / e.maxHp);
      const hbw = bw + 4;
      ctx.fillStyle = '#000';
      ctx.fillRect(Math.round(x - hbw / 2), Math.round(feet - bh - hs - 6), hbw, 4);
      ctx.fillStyle = frac > 0.4 ? '#6fd66f' : '#e2a555';
      ctx.fillRect(
        Math.round(x - hbw / 2) + 1,
        Math.round(feet - bh - hs - 6) + 1,
        Math.round((hbw - 2) * frac),
        2,
      );
    }

    function drawPickup(p) {
      const x = sx(p.x),
        feet = sy(p.y);
      drawShadow(x, feet, 8);
      const s = 10,
        y = feet - 12;
      if (p.type === 'hp') {
        ctx.fillStyle = '#1c241c';
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
        ctx.fillStyle = '#6fd66f';
        ctx.fillRect(x - 1, y - 4, 2, 8);
        ctx.fillRect(x - 4, y - 1, 8, 2);
      } else {
        ctx.fillStyle = '#2a2412';
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
        ctx.fillStyle = '#ffd27a';
        ctx.fillRect(x - 3, y - 3, 6, 6);
        ctx.fillStyle = '#a8791f';
        ctx.fillRect(x - 3, y - 3, 6, 2);
      }
    }

    function drawPlayer() {
      const t = Date.now() / 1000;
      refreshArmPalette();
      const px = sx(player.x);
      const py = sy(player.y) + playerBobY;
      ORIGIN_X = px;
      ORIGIN_Y = py;
      FACING = facing;
      init({ canvas, originX: px, originY: py });

      const walking = mode === 'walk';

      setState({ facing, mode, af });
      const j = resolveJoints(pose);
      // In walk mode the shoulders bob with the hip; add that to the
      // hand targets so the whole arm + weapon rides the bob.
      const bob = walking ? j.shoulderMid.y - 13 : 0;
      const z = pose.zoom;
      const w = curWeapon();
      const weapon = WEAPON_SPRITES[w.key];
      const T = WEAPON_DEFAULTS[w.key];

      const gunSh = { x: j.fShoulder.x + T.gunShoulderDX, y: j.fShoulder.y + T.gunShoulderDY };
      const supSh = { x: j.bShoulder.x + T.supShoulderDX, y: j.bShoulder.y + T.supShoulderDY };

      // Squash & stretch wrapper (compress/stretch about the feet).
      const yScale = squashYScale();
      const applyScale = yScale !== 1;
      if (applyScale) {
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(1, yScale);
        ctx.translate(-px, -py);
      }

      if (weapon.melee) {
        // ── MELEE: lead hand swings the blade (or holds ready); the
        //    support hand counter-moves so the body winds through.
        const mp = meleePose(t);
        // Body lunge: step the whole rig forward into the strike.
        // Re-init the origin so body + weapon + holsters move as one;
        // world-anchored litter / sparks (drawn via sx/sy) don't.
        ORIGIN_X = px + facing * mp.lx * z;
        init({ canvas, originX: ORIGIN_X, originY: py });
        const handX = T.gunHandX + mp.dx;
        const handY = T.gunHandY + bob + mp.dy;
        const gunArm = solveArm(
          gunSh.x,
          gunSh.y,
          handX,
          handY,
          T.gunElbowDir,
          REST.upperArm * T.armLen,
          REST.forearm * T.armLen,
        );
        const supArm = solveArm(
          supSh.x,
          supSh.y,
          T.supHandX - mp.dx * 0.5,
          T.supHandY + bob - mp.dy * 0.4,
          T.supElbowDir,
          REST.upperArm * T.armLen,
          REST.forearm * T.armLen,
        );
        const gripWX = gunArm.hand.x + T.gripOffX;
        const gripWY = gunArm.hand.y + T.gripOffY;
        // Blade follows the forearm direction + readyAngle + flourish.
        const faAng =
          (Math.atan2(gunArm.hand.y - gunArm.elbow.y, gunArm.hand.x - gunArm.elbow.x) * 180) /
          Math.PI;
        const weaponAngle = faAng + T.readyAngle + mp.ang;

        if (meleeAttack >= 0) {
          const waR = (weaponAngle * Math.PI) / 180;
          const wc = Math.cos(waR),
            ws = Math.sin(waR);
          const tdx = weapon.tip[0] - weapon.grip[0];
          const tdy = weapon.tip[1] - weapon.grip[1];
          // Blade-tip local rig-units (relative to the player feet,
          // including the lunge), then world-anchored for the trail.
          const tipLX = mp.lx + gripWX + (tdx * wc - tdy * ws) * T.weaponScale;
          const tipLY = gripWY + (tdx * ws + tdy * wc) * T.weaponScale;
          const tipWX = player.x + facing * tipLX * z;
          meleeTrail.push({ wx: tipWX, depth: player.y, h: tipLY, t });
          // Impact spark at the blade tip the instant the swing
          // crosses its contact point.
          const atk = MELEE_ATTACKS[meleeAttack];
          const prog = (t - meleeStart) / atk.dur;
          if (!meleeStruck && prog >= atk.strikeT) {
            meleeStruck = true;
            // Hitbox: enemies in the frontal arc take the hit. Damage is gated to
            // the strike frame, so the windup is whiffable and recovery is open.
            const finisher = player.comboStep === MELEE_ATTACKS.length - 1;
            const dmgMult = finisher ? TUNING.MELEE_FINISH_MULT : 1;
            let landed = false;
            for (const e of enemies) {
              if (e.dead) continue;
              const ex = e.x - player.x;
              if (facing * ex < -6) continue; // must be in front
              if (Math.abs(ex) > TUNING.MELEE_REACH) continue;
              if (Math.abs(e.y - player.y) > TUNING.MELEE_DEPTH) continue;
              damageEnemy(e, w.dmg * dmgMult, TUNING.MELEE_KNOCK * dmgMult, finisher ? 3 : 1);
              landed = true;
            }
            if (landed) {
              spawnMeleeSpark(tipWX, player.y, tipLY);
              shakeTrauma = Math.min(1, shakeTrauma + TUNING.SHAKE_MELEE); // impact punch
              hitstopT = TUNING.HITSTOP; // freeze-frame on contact (hit only)
            }
            // open the chain window so the next ATTACK press combos
            player.comboWindow = atk.dur * 0.6;
            // Slash arc: a bold bright crescent flashing over the swing path.
            if (meleeTrail.length >= 2) {
              slashArc = {
                pts: meleeTrail.map((p) => ({ wx: p.wx, depth: p.depth, h: p.h })),
                spawnT: t,
                life: 0.13,
              };
            }
          }
        }
        while (meleeTrail.length && t - meleeTrail[0].t > TRAIL_LIFE) meleeTrail.shift();

        drawHolsters(j, z, 'backFar');
        drawPack(j, pose, 'body');
        if (walking) drawWalkLegsHalf(j, pose, 'front', true);
        else drawRiggedPart(IDLE_PARTS.legs, j.hipMid.x, j.hipMid.y, pose);
        drawHolsters(j, z, 'backNear');
        drawWeaponArm(supSh, supArm.elbow, supArm.hand, z);
        drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
        drawShirtWaistFill(j, z);
        if (outfitId) drawOutfit(outfitId, pose, outfitHeadOn, 'body');
        drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
        if (outfitId) drawOutfit(outfitId, pose, outfitHeadOn, 'head');
        drawPack(j, pose, 'strapBack');
        drawPack(j, pose, 'strap');
        drawMeleeTrail(t, z);
        drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
        drawWeapon(weapon, gripWX, gripWY, weaponAngle, T.weaponScale, z);
        drawHand(gunArm.hand, z);
        if (walking) drawWalkLegsHalf(j, pose, 'back', false);
        if (applyScale) ctx.restore();
        return;
      }

      // ── RANGED: recoil envelope from the last shot offsets the
      //    gun-hand target back + climbs the muzzle; arms absorb it.
      const since = t - fireTime;
      const RDUR = T.recoilDur || 0.18;
      let renv = 0;
      if (since >= 0 && since < RDUR) {
        const x = since / RDUR;
        renv = (1 - x) * (1 - x);
      }
      // Dynamic aim: the gun tracks the locked target (aimSmooth,
      // updated in the tick). Recoil kick + climb add on top, so the
      // kick rides back along the real barrel axis.
      const aimBaseR = (aimSmooth * Math.PI) / 180;
      const kick = T.recoilBack * renv;
      const kx = kick * Math.cos(aimBaseR),
        ky = kick * Math.sin(aimBaseR);
      const aimEff = aimSmooth + T.recoilClimb * renv;
      const leadUp = weapon.foreGrip ? 0 : T.recoilClimb * 0.06 * renv;
      const shK = weapon.foreGrip ? 0 : 0.7;
      gunSh.x -= kx * shK;
      gunSh.y += (leadUp - ky) * shK;
      supSh.x -= kx * shK;
      supSh.y += (leadUp - ky) * shK;

      const rp = reloading ? reloadPose(t) : null;

      // Arm raise: orbit the hand targets around the shoulders by the
      // aim angle so the whole arm lifts (up) / lowers (down) to
      // track the target, not just the wrist rotating the gun. At
      // aim 0 this reduces to the original rest pose. Support hand is
      // left at the magwell while reloading.
      const aimR = (aimSmooth * Math.PI) / 180;
      const aca = Math.cos(aimR),
        asa = Math.sin(aimR);
      const grhx = T.gunHandX - gunSh.x,
        grhy = T.gunHandY - gunSh.y;
      const gunHandX = gunSh.x + (grhx * aca - grhy * asa) - kx;
      const gunHandY = gunSh.y + (grhx * asa + grhy * aca) + bob - ky + leadUp;
      const gunArm = solveArm(
        gunSh.x,
        gunSh.y,
        gunHandX,
        gunHandY,
        T.gunElbowDir,
        REST.upperArm * T.armLen,
        REST.forearm * T.armLen,
      );
      let supHandX, supHandY;
      if (rp) {
        supHandX = T.supHandX + rp.dx;
        supHandY = T.supHandY + bob + rp.dy;
      } else {
        const srhx = T.supHandX - supSh.x,
          srhy = T.supHandY - supSh.y;
        supHandX = supSh.x + (srhx * aca - srhy * asa) - kx;
        supHandY = supSh.y + (srhx * asa + srhy * aca) + bob - ky + leadUp;
      }
      const supArm = solveArm(
        supSh.x,
        supSh.y,
        supHandX,
        supHandY,
        T.supElbowDir,
        REST.upperArm * T.armLen,
        REST.forearm * T.armLen,
      );

      const aR = (aimEff * Math.PI) / 180,
        ac = Math.cos(aR),
        as = Math.sin(aR);
      const gripWX = gunArm.hand.x + T.gripOffX;
      const gripWY = gunArm.hand.y + T.gripOffY;

      // Reload: eject the old mag once, early; hide the gun mag until seated.
      if (reloading && !magDropped && (t - reloadStart) / RELOAD[w.key].dur >= RELEASE_T) {
        const mw = weapon.magwell || weapon.grip;
        const mwx = mw[0] - weapon.grip[0],
          mwy = mw[1] - weapon.grip[1];
        spawnDroppedMag(gripWX + (mwx * ac - mwy * as), gripWY + (mwx * as + mwy * ac));
        magDropped = true;
      }
      const rlp = reloading ? (t - reloadStart) / RELOAD[w.key].dur : -1;
      const hideMag = reloading && rlp >= RELEASE_T && rlp < RELOAD[w.key].seatT;

      drawHolsters(j, z, 'backFar');
      drawPack(j, pose, 'body');
      if (walking) drawWalkLegsHalf(j, pose, 'front', true);
      else drawRiggedPart(IDLE_PARTS.legs, j.hipMid.x, j.hipMid.y, pose);
      drawHolsters(j, z, 'backNear');

      if (weapon.foreGrip) {
        // RIFLE: two-hand. Support hand auto-targets the foregrip.
        const fdx = weapon.foreGrip[0] - weapon.grip[0];
        const fdy = weapon.foreGrip[1] - weapon.grip[1];
        let foreWX = gripWX + (fdx * ac - fdy * as);
        let foreWY = gripWY + (fdx * as + fdy * ac);
        if (rp) {
          foreWX += rp.dx;
          foreWY += rp.dy;
        }
        const supF = solveArm(
          supSh.x,
          supSh.y,
          foreWX,
          foreWY,
          T.supElbowDir,
          REST.upperArm * T.armLen,
          REST.forearm * T.armLen,
        );
        drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
        drawShirtWaistFill(j, z);
        if (outfitId) drawOutfit(outfitId, pose, outfitHeadOn, 'body');
        drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
        if (outfitId) drawOutfit(outfitId, pose, outfitHeadOn, 'head');
        drawPack(j, pose, 'strapBack');
        drawPack(j, pose, 'strap');
        drawArmLimbs(supSh, supF.elbow, supF.hand, z);
        drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
        drawWeapon(weapon, gripWX, gripWY, aimEff, T.weaponScale, z, hideMag);
        drawHand(supF.hand, z);
        drawHand(gunArm.hand, z);
        if (rp && rp.mag) drawMag(supF.hand.x, supF.hand.y, z);
      } else {
        // PISTOL: support arm braced behind torso; gun arm on top.
        if (rp) drawArmUpper(supSh, supArm.elbow, z);
        else drawWeaponArm(supSh, supArm.elbow, supArm.hand, z);
        drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
        drawShirtWaistFill(j, z);
        if (outfitId) drawOutfit(outfitId, pose, outfitHeadOn, 'body');
        drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
        if (outfitId) drawOutfit(outfitId, pose, outfitHeadOn, 'head');
        drawPack(j, pose, 'strapBack');
        drawPack(j, pose, 'strap');
        drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
        drawWeapon(weapon, gripWX, gripWY, aimEff, T.weaponScale, z, hideMag);
        drawHand(gunArm.hand, z);
        if (rp) {
          drawArmForearm(supArm.elbow, supArm.hand, z);
          drawHand(supArm.hand, z);
          if (rp.mag) drawMag(supArm.hand.x, supArm.hand.y, z);
        }
      }

      // Muzzle flash nudged forward off the bore end.
      const mdx = weapon.muzzle[0] - weapon.grip[0];
      const mdy = weapon.muzzle[1] - weapon.grip[1];
      const FLASH_FWD = 1.0;
      const muzWX = gripWX + (mdx * ac - mdy * as) + FLASH_FWD * ac;
      const muzWY = gripWY + (mdx * as + mdy * ac) + FLASH_FWD * as;
      lastMuzzle = { x: muzWX, y: muzWY }; // barrel tip for bullet spawn
      const FLASH_DUR = 0.05;
      if (since >= 0 && since < FLASH_DUR) {
        drawMuzzleFlash(muzWX, muzWY, aimEff, 1 - since / FLASH_DUR, z);
      }
      if (reloading && rlp > RELEASE_T && rlp < RELOAD[w.key].seatT) {
        const mwv = weapon.magwell || weapon.grip;
        const mwvx = mwv[0] - weapon.grip[0],
          mwvy = mwv[1] - weapon.grip[1];
        const vntX = gripWX + (mwvx * ac - mwvy * as) + -as * 2;
        const vntY = gripWY + (mwvx * as + mwvy * ac) + ac * 2;
        const vp = (rlp - RELEASE_T) / (RELOAD[w.key].seatT - RELEASE_T);
        drawVent(vntX, vntY, vp, z);
      }

      if (walking) drawWalkLegsHalf(j, pose, 'back', false);
      if (applyScale) ctx.restore();
    }

    // Detailed smoke trail left by an expended round: a string of
    // world-anchored puffs along the muzzle->target line, densest and
    // longest-lived near the muzzle. Each puff blooms, drifts up, and
    // fades. Capped at MAX_SMOKE.
    function spawnSmokeTrail(x0, d0, h0, x1, d1, h1) {
      const n = 6;
      const now = Date.now() / 1000;
      for (let i = 0; i < n; i++) {
        const f = (i / n) * 0.55; // smoke hangs over the first half of the path
        const near = 1 - i / n; // 1 at the muzzle .. 0 down-range
        smokePuffs.push({
          wx: x0 + (x1 - x0) * f + (Math.random() - 0.5) * 3,
          depth: d0 + (d1 - d0) * f,
          h: h0 + (h1 - h0) * f + (Math.random() - 0.5) * 1.5,
          spawnT: now,
          life: 0.4 + near * 0.35 + Math.random() * 0.15, // longer near the muzzle
          grow: 7 + near * 5, // bigger bloom near the muzzle
          shape: SMOKE_SHAPES[Math.floor(Math.random() * SMOKE_SHAPES.length)],
        });
      }
      if (smokePuffs.length > MAX_SMOKE) smokePuffs.splice(0, smokePuffs.length - MAX_SMOKE);
    }
    function drawSmoke(t, z) {
      if (smokePuffs.length === 0) return;
      const blk = Math.max(1, Math.round(z * 0.8));
      for (const s of smokePuffs) {
        const age = t - s.spawnT;
        if (age > s.life) continue;
        const k = 1 - age / s.life; // 1 fresh .. 0 gone
        const exp = 1 + age * s.grow; // expanding bloom (screen px)
        const baseX = sx(s.wx);
        const baseY = Math.round(sy(s.depth) - (s.h + age * 7) * z); // drifts up
        const alpha = (k * 0.45).toFixed(3);
        const core = `rgba(210,210,216,${alpha})`;
        const outer = `rgba(150,150,162,${alpha})`;
        for (const o of s.shape) {
          ctx.fillStyle = o[2] === 0 ? core : outer;
          ctx.fillRect(Math.round(baseX + o[0] * exp), Math.round(baseY + o[1] * exp), blk, blk);
        }
      }
    }
    function drawSlashArc(t, z) {
      if (!slashArc) return;
      const age = t - slashArc.spawnT;
      if (age > slashArc.life) {
        slashArc = null;
        return;
      }
      const k = 1 - age / slashArc.life; // 1 fresh .. 0 gone
      const pts = slashArc.pts;
      const n = pts.length;
      const blk = Math.ceil(z);
      const halo = blk + 2;
      const off = (halo - blk) >> 1;
      // Bold bright crescent along the swing path: amber halo under a
      // white core, thicker + brighter toward the leading (newest)
      // end, fading fast.
      const stamp = (px, py, lead) => {
        const x = Math.round(px),
          y = Math.round(py);
        ctx.fillStyle = `rgba(255,178,86,${(k * 0.5 * (0.35 + 0.65 * lead)).toFixed(3)})`;
        ctx.fillRect(x - off, y - off, halo, halo);
        ctx.fillStyle = `rgba(255,255,255,${(k * (0.45 + 0.55 * lead)).toFixed(3)})`;
        ctx.fillRect(x, y, blk, blk);
      };
      for (let i = 0; i < n; i++) {
        const lead = n > 1 ? i / (n - 1) : 1;
        const p = pts[i];
        stamp(sx(p.wx), sy(p.depth) - p.h * z, lead);
        if (i < n - 1) {
          const q = pts[i + 1];
          stamp(sx((p.wx + q.wx) / 2), (sy(p.depth) - p.h * z + sy(q.depth) - q.h * z) / 2, lead);
        }
      }
    }
    function drawBullets() {
      if (bullets.length === 0) return;
      const z = pose.zoom;
      const blk = Math.ceil(z);
      for (const b of bullets) {
        const p = Math.min(1, b.t / b.life);
        // Current head position (lerp muzzle -> target), projected.
        const wx = b.x0 + (b.x1 - b.x0) * p;
        const depth = b.d0 + (b.d1 - b.d0) * p;
        const h = b.h0 + (b.h1 - b.h0) * p;
        const headX = Math.round(sx(wx));
        const headY = Math.round(sy(depth) - h * z);
        // Flight direction in screen space (muzzle -> target).
        const s0x = sx(b.x0),
          s0y = sy(b.d0) - b.h0 * z;
        const ex = sx(b.x1),
          ey = sy(b.d1) - b.h1 * z;
        let dx = ex - s0x,
          dy = ey - s0y;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;
        // Detailed pixel bullet: white-hot tip tapering to an orange
        // tail, blocks stepped backward by one pixel-unit along -dir.
        const body = ['#ffffff', '#bdf3ff', '#86e6f3', '#23607f'];
        for (let i = 0; i < body.length; i++) {
          ctx.fillStyle = body[i];
          ctx.fillRect(headX - Math.round(dx * i * z), headY - Math.round(dy * i * z), blk, blk);
        }
        // Bright muzzle-side spark on the first couple frames so the
        // round visibly leaves the barrel.
        if (p < 0.25) {
          ctx.fillStyle = '#bdf3ff';
          ctx.fillRect(Math.round(s0x), Math.round(s0y), blk, blk);
        }
      }
    }

    function render() {
      // Screen shake: a small random whole-frame offset that scales
      // with current trauma (bumped on each shot / melee impact,
      // decays fast). drawArena overscans by ceil(SHAKE_MAX)+1 so the
      // shifted edge never reveals unpainted canvas. Rounded to
      // integers to stay pixel-crisp.
      const sAmt = shakeTrauma * TUNING.SHAKE_MAX;
      const skx = Math.round((Math.random() * 2 - 1) * sAmt);
      const sky = Math.round((Math.random() * 2 - 1) * sAmt);
      ctx.save();
      ctx.translate(skx, sky);
      drawArena();
      // pickups sit on the floor, behind actors
      for (const p of pickups) drawPickup(p);
      drawParticles(); // dust + speed-lines on the floor, behind actors
      // World-anchored ground litter (shell casings, ejected mags)
      // on the floor BEHIND the actors, so the player + enemies walk
      // OVER it rather than it overlapping them.
      const litterT = Date.now() / 1000;
      drawDroppedMags(litterT, pose.zoom);
      // depth-sort actors (player + enemies) back-to-front by corridor Y
      const actors = enemies.filter((e) => !e.dead).map((e) => ({ kind: 'e', y: e.y, e }));
      actors.push({ kind: 'p', y: player.y, e: null });
      actors.sort((a, b) => a.y - b.y);
      // Draw the fighters onto an offscreen layer so the time-of-day tint is a
      // SINGLE filtered drawImage (dim + desaturate at night, warm at dusk),
      // instead of a per-draw-op filter (which is ~3500x slower).
      const _d = SURF_LIGHT.day,
        _k = SURF_LIGHT.dusk;
      ensureActorFX();
      actorFXCtx.clearRect(0, 0, canvasMain.width, canvasMain.height);
      // Dodge afterimage: render the player ALONE to the ghost layer first (one
      // draw, so melee/trail side effects don't double-fire), reuse that bitmap for
      // the solid actor pass, then tint it cyan + blit it along the roll path.
      const doGhost = player.state === 'dodge' && dodgeTrail.length > 1;
      if (doGhost) {
        ensureGhostFX();
        ghostFXCtx.clearRect(0, 0, canvasMain.width, canvasMain.height);
        canvas = ghostFX;
        ctx = ghostFXCtx;
        drawPlayer();
        canvas = canvasMain;
        ctx = ctxMain;
      }
      canvas = actorFX;
      ctx = actorFXCtx; // redirect the rig + direct draws to the offscreen layer
      for (const a of actors) {
        if (a.kind === 'e') drawEnemy(a.e);
        else if (doGhost)
          actorFXCtx.drawImage(ghostFX, 0, 0); // reuse the player render
        else drawPlayer();
      }
      canvas = canvasMain;
      ctx = ctxMain; // back to the on-screen canvas (still inside the shake translate)
      if (doGhost) {
        // tint the player silhouette cyan, then additively blit it at the recent
        // roll positions, oldest faintest — an energetic i-frame streak.
        ghostFXCtx.save();
        ghostFXCtx.globalCompositeOperation = 'source-atop';
        ghostFXCtx.fillStyle = 'rgba(125,232,243,0.92)';
        ghostFXCtx.fillRect(0, 0, ghostFX.width, ghostFX.height);
        ghostFXCtx.restore();
        const curSX = sx(player.x),
          curSY = sy(player.y);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < dodgeTrail.length - 1; i++) {
          const g = dodgeTrail[i];
          ctx.globalAlpha = ((i + 1) / dodgeTrail.length) * 0.5;
          ctx.drawImage(ghostFX, sx(g.x) - curSX, sy(g.y) - curSY);
        }
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      ctx.filter =
        _d > 0.985 && _k < 0.015
          ? 'none' // full daylight: no tint, no filter cost
          : `brightness(${(0.46 + 0.54 * _d).toFixed(3)}) saturate(${(0.78 + 0.22 * _d).toFixed(3)}) sepia(${(_k * 0.28).toFixed(3)})`;
      ctx.drawImage(actorFX, 0, 0);
      ctx.filter = 'none';
      const fxT = Date.now() / 1000;
      drawSmoke(fxT, pose.zoom);
      drawBullets();
      drawSlashArc(fxT, pose.zoom);
      drawMeleeSparks(fxT, pose.zoom);
      // foreground rock formations — front pass: occlude the player + enemies
      drawNearFormations();
      ctx.restore();
    }

    // =========================================================
    // Joystick (bottom 56% spawns a floating stick)
    // =========================================================
    const joy = {
      active: false,
      pointerId: null,
      baseX: 0,
      baseY: 0,
      knobX: 0,
      knobY: 0,
      nx: 0,
      ny: 0,
      mag: 0,
      prevX: 0,
      prevY: 0,
      prevT: 0,
      swipeArmed: true,
    };

    // ── Joystick input (the prototype's joyZone handlers, routed from the
    // runtime). Client coords + scene dpr; the runtime canvas fills the
    // viewport so client maps to buffer by dpr. joy state lives in the body.
    // ── combat input entry points (driven by dedicated buttons) ──
    let wantAttack = false; // ATTACK pressed this/last frame (buffered)
    function inputAttack() {
      wantAttack = true;
      player.attackBufT = TUNING.ATTACK_BUFFER;
    }
    function inputDodge() {
      // direction off the joystick if it's pushed, else backstep away from facing
      if (joy.active && Math.hypot(joy.nx, joy.ny) > 0.25) tryDodge(joy.nx, joy.ny);
      else tryDodge(-facing * TUNING.DODGE_BACKSTEP, 0);
    }
    function inputHeal() {
      if (player.state !== 'free') return;
      if (player.healCharges <= 0) return;
      if (player.hp >= TUNING.PLAYER_HP) return;
      player.state = 'heal';
      player.stateT = 0;
      player.healed = false;
      player.healCharges -= 1;
      Sfx.reload();
    }
    // ── dodge-roll ──
    function tryDodge(sdx, sdy) {
      if (player.state !== 'free') return; // already rolling / busy
      if (player.stamina < TUNING.DODGE_COST) return; // empty stamina = nothing happens
      const m = Math.sqrt(sdx * sdx + sdy * sdy) || 1;
      player.dodgeX = sdx / m; // screen +x -> world +x, screen +y -> +depth (matches the stick)
      player.dodgeY = sdy / m;
      player.state = 'dodge';
      player.dodgeT = 0;
      player.stamina -= TUNING.DODGE_COST;
      player.staminaRegenT = TUNING.STAMINA_REGEN_DELAY;
      player.comboStep = 0;
      player.comboWindow = 0;
      meleeAttack = -1; // a roll cancels a swing in progress
      dodgeTrail.length = 0;
      spawnDodgeDust();
      shakeTrauma = Math.min(1, shakeTrauma + 0.16);
    }
    function spawnDodgeDust() {
      const now = Date.now() / 1000;
      for (let i = 0; i < 4; i++) {
        smokePuffs.push({
          wx: player.x - player.dodgeX * 4 + (Math.random() - 0.5) * 6,
          depth: player.y - player.dodgeY * 3 + (Math.random() - 0.5) * 3,
          h: 1 + Math.random() * 2,
          spawnT: now,
          life: 0.28 + Math.random() * 0.16,
          grow: 5 + Math.random() * 4,
          shape: SMOKE_SHAPES[Math.floor(Math.random() * SMOKE_SHAPES.length)],
        });
      }
    }
    function joyDownLogic(pid, cx, cy) {
      if (joy.active) return;
      joy.active = true;
      joy.pointerId = pid;
      joy.startX = cx;
      joy.startY = cy;
      joy.curX = cx;
      joy.curY = cy;
      joy.prevX = cx;
      joy.prevY = cy;
      joy.prevT = Date.now();
      joy.swipeArmed = true;
      updateJoyOutput();
    }
    function joyMoveLogic(pid, cx, cy) {
      if (!joy.active || pid !== joy.pointerId) return;
      joy.curX = cx;
      joy.curY = cy;
      updateJoyOutput();
    }
    function joyUpLogic(pid) {
      if (!joy.active || pid !== joy.pointerId) return;
      joy.active = false;
      joy.pointerId = null;
      joy.nx = 0;
      joy.ny = 0;
    }
    // joystick output: stick vector from start->cur, clamped to JOY_RADIUS,
    // scaled by dpr (client px -> buffer px). Mirrors the prototype's math.
    function updateJoyOutput() {
      const dpr = self._dpr || 1;
      let dx = (joy.curX - joy.startX) * dpr;
      let dy = (joy.curY - joy.startY) * dpr;
      const r = TUNING.JOY_RADIUS;
      const mag = Math.sqrt(dx * dx + dy * dy);
      if (mag > r) {
        dx = (dx / mag) * r;
        dy = (dy / mag) * r;
      }
      const nx = dx / r;
      const ny = dy / r;
      const dz = TUNING.DEAD_ZONE;
      const nm = Math.sqrt(nx * nx + ny * ny);
      if (nm < dz) {
        joy.nx = 0;
        joy.ny = 0;
      } else {
        joy.nx = nx;
        joy.ny = ny;
      }
    }
    // weapon swap + HUD refresh kept callable for 3b (guarded; ctrlEls set then)
    function refreshWeaponHud() {
      if (!ctrlEls) return;
      const w = curWeapon();
      if (ctrlEls.wpnLine && ctrlEls.wpnLine.firstChild)
        ctrlEls.wpnLine.firstChild.textContent = w.name + ' ';
      if (ctrlEls.ammoTxt)
        ctrlEls.ammoTxt.textContent = w.melee ? '-- melee --' : `${w.ammo} / ${w.maxAmmo}`;
      if (ctrlEls.wpnLine) ctrlEls.wpnLine.style.color = w.color;
    }
    // DOM control element refs (bound by 3b's _buildControls); null in 3a.
    let ctrlEls = null;

    self._fns = {
      joyDownLogic,
      joyMoveLogic,
      joyUpLogic,
      updateJoyOutput,
      refreshWeaponHud,
      cycleSurface,
      swapWeapon: () => {
        weaponIdx = (weaponIdx + 1) % WEAPONS.length;
        refreshWeaponHud();
      },
      render,
      tickSim,
      getTuning: () => TUNING, // live tuning object for the combat playtest harness
      attack: inputAttack,
      dodge: inputDodge,
      heal: inputHeal,
      isArrivedFromFlight: () => arrivedFromFlight,
      bindControls: (els) => {
        ctrlEls = els;
      },
      getHud: () => ({
        hp: player.hp,
        maxHp: TUNING.PLAYER_HP,
        enemies: enemies.length,
        weapon: curWeapon(),
      }),
      setCtx: (c, w, h) => {
        canvas = c.canvas;
        ctx = c;
        canvasMain = canvas;
        ctxMain = ctx;
        W = w;
        H = h;
      },
    };

    // ── the prototype's tick body, as a callable: advances the sim by dt
    // SECONDS (the runtime passes ms; the scene converts). Renders via render().
    function tickSim(dt) {
      // The prototype's tick derived t (and 'now') from the rAF timestamp in
      // seconds; spawn/melee/reload clocks all use Date.now()/1000, so use that
      // here as the single consistent wall-clock the sim compares against.
      const t = Date.now() / 1000;
      gameClock.update(dt * 1000);
      if (hitstopT > 0) {
        hitstopT -= dt;
        meleeStart += dt;
        render();
        return;
      }
      // stamina regen — pauses briefly after a spend, then refills.
      if (player.staminaRegenT > 0) player.staminaRegenT -= dt;
      else if (player.stamina < TUNING.STAMINA_MAX)
        player.stamina = Math.min(TUNING.STAMINA_MAX, player.stamina + TUNING.STAMINA_REGEN * dt);

      // committed states: heal grants hp partway through; hurt is a brief stun.
      if (player.state === 'heal') {
        player.stateT += dt;
        if (!player.healed && player.stateT >= TUNING.HEAL_DUR * TUNING.HEAL_TICK_AT) {
          player.hp = Math.min(TUNING.PLAYER_HP, player.hp + TUNING.HEAL_AMOUNT);
          player.healed = true;
        }
        if (player.stateT >= TUNING.HEAL_DUR) player.state = 'free';
      } else if (player.state === 'hurt') {
        player.stateT += dt;
        if (player.stateT >= TUNING.PLAYER_STAGGER_DUR) player.state = 'free';
      }

      // movement — dodge overrides the joystick (committed dir, i-frames on the
      // launch); heal/hurt root you; otherwise the joystick drives velocity.
      player.invuln = false;
      const dodging = player.state === 'dodge';
      if (dodging) {
        player.dodgeT += dt;
        player.invuln = player.dodgeT < TUNING.DODGE_IFRAME;
        const tau = Math.min(1, player.dodgeT / TUNING.DODGE_DUR);
        const v = TUNING.DODGE_PEAK * Math.pow(1 - tau, TUNING.DODGE_EASE);
        player.vx = player.dodgeX * v;
        player.vy = player.dodgeY * v;
        player.x += player.vx * dt;
        player.y += player.vy * dt;
        dodgeTrail.push({ x: player.x, y: player.y });
        if (dodgeTrail.length > 9) dodgeTrail.shift();
        if (player.dodgeT >= TUNING.DODGE_DUR) {
          player.state = 'free';
          player.vx = 0;
          player.vy = 0;
        }
      } else if (player.state === 'free') {
        player.targetVx = joy.nx * TUNING.MAX_SPEED;
        player.targetVy = joy.ny * TUNING.MAX_SPEED;
        const a = smoothK(TUNING.ACCEL, dt);
        player.vx += (player.targetVx - player.vx) * a;
        player.vy += (player.targetVy - player.vy) * a;
        player.x += player.vx * dt;
        player.y += player.vy * dt;
      } else {
        // heal / hurt: rooted; bleed off any knockback momentum
        player.vx *= Math.pow(0.015, dt);
        player.vy *= Math.pow(0.015, dt);
        player.x += player.vx * dt;
        player.y += player.vy * dt;
      }
      player.x = Math.max(player.x, playerLeftBound()); // can't walk back into the ship
      player.y = Math.max(walkMinDepth(), Math.min(walkMaxDepth(), player.y)); // clamp to walkable band
      const speed = Math.sqrt(player.vx * player.vx + player.vy * player.vy);
      // Idle/walk hysteresis (frozen during dodge/heal/hurt so the legs hold).
      const freeMove = player.state === 'free';
      if (freeMove) {
        if (mode === 'idle' && speed > TUNING.WALK_ENTER) mode = 'walk';
        else if (mode === 'walk' && speed < TUNING.IDLE_THRESHOLD) mode = 'idle';
      }
      visualSpeed += ((freeMove ? speed : 0) - visualSpeed) * smoothK(TUNING.VISUAL_SPEED_LERP, dt);
      pose.walkSpeed = TUNING.WALK_SPEED;
      let afRate = 1.0;
      if (!freeMove) afRate = 0;
      else if (mode === 'walk') afRate = visualSpeed * afDistFactor();
      af += afRate * dt;

      // facing - follow movement, but combat override happens in doAttack
      // Facing hysteresis: only flip when |vx| clearly exceeds the
      // threshold in the OPPOSITE direction. Stops the sprite flipping
      // every frame on a direction reversal.
      if (player.state === 'free') {
        if (player.targetFacingDir > 0 && player.vx < -TUNING.FACING_FLIP)
          player.targetFacingDir = -1;
        else if (player.targetFacingDir < 0 && player.vx > TUNING.FACING_FLIP)
          player.targetFacingDir = 1;
      }
      const fl = smoothK(TUNING.FACING_LERP, dt);
      player.renderFacing += (player.targetFacingDir - player.renderFacing) * fl;
      facing = player.renderFacing > 0 ? 1 : -1;

      // spawning
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnEnemy();
        spawnTimer = TUNING.SPAWN_INTERVAL;
      }

      // enemy AI — approach, telegraph (windup), strike, recover. Damage lands
      // ONLY during the strike frames, so a timed dodge beats every hit and the
      // recovery is your punish window.
      for (const e of enemies) {
        if (e.dead) continue;
        if (e.kbx) {
          e.x += e.kbx * dt;
          e.kbx *= Math.pow(0.0015, dt);
          if (Math.abs(e.kbx) < 1) e.kbx = 0;
        }
        e.x = Math.max(e.x, playerLeftBound() - 40);
        const dx = player.x - e.x,
          dy = player.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.face = dx >= 0 ? 1 : -1;
        e.stateT += dt;
        if (e.state === 'stagger') {
          if (e.stateT >= TUNING.ENEMY_STAGGER_DUR) {
            e.state = 'approach';
            e.stateT = 0;
          }
        } else if (e.state === 'windup') {
          if (e.stateT >= TUNING.ENEMY_WINDUP) {
            e.state = 'strike';
            e.stateT = 0;
            e.struck = false;
          }
        } else if (e.state === 'strike') {
          e.x += (e.face * TUNING.ENEMY_LUNGE * dt) / Math.max(0.001, TUNING.ENEMY_STRIKE);
          if (!e.struck && d <= TUNING.ENEMY_CONTACT_RANGE + 8 && !player.invuln) {
            e.struck = true;
            hurtPlayer(TUNING.ENEMY_DMG, e.face);
          }
          if (e.stateT >= TUNING.ENEMY_STRIKE) {
            e.state = 'recover';
            e.stateT = 0;
          }
        } else if (e.state === 'recover') {
          if (e.stateT >= TUNING.ENEMY_RECOVER) {
            e.state = 'approach';
            e.stateT = 0;
          }
        } else if (d > TUNING.ENEMY_CONTACT_RANGE) {
          e.x += (dx / d) * TUNING.ENEMY_SPEED * dt;
          e.y += (dy / d) * TUNING.ENEMY_SPEED * dt;
        } else {
          e.state = 'windup';
          e.stateT = 0;
        }
      }

      // aim-assist + player-driven attacks. Aim always squares up to the nearest
      // threat; the player commits the shot/swing via the ATTACK button (buffered
      // into recovery so melee chains feel responsive).
      player.attackCd -= dt;
      if (player.attackBufT > 0) player.attackBufT -= dt;
      if (player.comboWindow > 0) player.comboWindow -= dt;
      const w = curWeapon();
      const tgt = nearestEnemyInRange(w.range);
      if (tgt && player.state === 'free') player.targetFacingDir = tgt.e.x >= player.x ? 1 : -1;
      if (
        (wantAttack || player.attackBufT > 0) &&
        player.state === 'free' &&
        player.attackCd <= 0
      ) {
        if (w.melee || w.ammo > 0) {
          doAttack(tgt);
          player.attackBufT = 0;
        }
      }
      wantAttack = false;
      // Dynamic aim: rotate the gun toward the locked target, smoothly
      // lerped so it tracks without twitching. The aim angle is the
      // grip->chest vector in screen space (camera + bob independent),
      // measured in the gun's local frame so it works for either
      // facing. Returns to neutral (0) when nothing is in range.
      // drawPlayer reads aimSmooth for the barrel + arm raise, so the
      // muzzle flash / casing / bullet all exit along it.
      if (!w.melee) {
        const z = pose.zoom;
        const at = WEAPON_DEFAULTS[w.key];
        let targetAim = 0;
        // Only track the target while actually facing it. With the
        // player's back to the enemy the arm holds neutral (forward
        // in the facing direction) instead of reaching backward, and
        // eases back onto the target as the turn completes.
        if (tgt && facing === (tgt.e.x >= player.x ? 1 : -1)) {
          const dxScreen = tgt.e.x - player.x - facing * at.gunHandX * z;
          const dyScreen = tgt.e.y - player.y + (at.gunHandY - 6) * z;
          targetAim = (Math.atan2(-dyScreen, facing * dxScreen) * 180) / Math.PI;
        }
        aimSmooth += (targetAim - aimSmooth) * smoothK(TUNING.AIM_LERP, dt);
      }
      // Auto-reload a ranged weapon once it runs dry (the support
      // hand works the magwell; reloadPose refills ammo when seated).
      if (!w.melee && w.ammo <= 0 && !reloading) startReload();
      if (player.attackAnimT >= 0) {
        player.attackAnimT += dt;
        if (player.attackAnimT > 0.14) player.attackAnimT = -1;
      }

      // pickups - collect when the player walks over them
      for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i];
        const dx = p.x - player.x,
          dy = p.y - player.y;
        if (Math.sqrt(dx * dx + dy * dy) <= TUNING.PICKUP_RADIUS) {
          if (p.type === 'hp')
            player.hp = Math.min(TUNING.PLAYER_HP, player.hp + TUNING.HEAL_AMOUNT);
          else {
            // ammo: refill all ranged weapons a bit
            for (const ww of WEAPONS)
              if (!ww.melee) ww.ammo = Math.min(ww.maxAmmo, ww.ammo + TUNING.AMMO_AMOUNT);
          }
          pickups.splice(i, 1);
          refreshWeaponHud();
        }
      }

      // cull dead enemies + advance bullets
      for (let i = enemies.length - 1; i >= 0; i--) if (enemies[i].dead) enemies.splice(i, 1);
      for (let i = bullets.length - 1; i >= 0; i--) {
        bullets[i].t += dt;
        if (bullets[i].t > bullets[i].life) bullets.splice(i, 1);
      }
      for (let i = meleeSparks.length - 1; i >= 0; i--) {
        if (t - meleeSparks[i].spawnT > meleeSparks[i].life) meleeSparks.splice(i, 1);
      }
      for (let i = smokePuffs.length - 1; i >= 0; i--) {
        if (t - smokePuffs[i].spawnT > smokePuffs[i].life) smokePuffs.splice(i, 1);
      }
      shakeTrauma = Math.max(0, shakeTrauma - TUNING.SHAKE_DECAY * dt);

      // respawn player if dead (prototype: just reset hp)
      if (player.hp <= 0) {
        player.hp = TUNING.PLAYER_HP;
        player.stamina = TUNING.STAMINA_MAX;
        player.healCharges = TUNING.HEAL_CHARGES;
        player.state = 'free';
        enemies.length = 0;
      }

      // Camera X: damped follow toward player, plus a look-ahead offset
      // that leans in the facing direction. Both are float; camX is
      // the integer the actors render against. Floor stripes use the
      // float (sub-pixel) so the ground glides smoothly even when
      // the integer camera step is uneven.
      camFollowX += (player.x - camFollowX) * smoothK(TUNING.CAM_FOLLOW_LERP, dt);
      camFollowX = Math.max(camFollowX, camLeftMin()); // keep the ship anchored at the left
      const lookTarget = player.renderFacing * TUNING.LOOKAHEAD;
      lookAheadX += (lookTarget - lookAheadX) * smoothK(TUNING.LOOKAHEAD_LERP, dt);
      camX = Math.round(camFollowX + lookAheadX);
      pose.zoom = TUNING.ZOOM; // live from slider

      // -----------------------------------------------------------
      // Locomotion juice: per-player bob, step impulse, squash &
      // stretch on mode transitions, hard-decel skid. All scale with
      // visualSpeed so a stationary character is fully still.
      // -----------------------------------------------------------
      const speedFrac = Math.min(1, visualSpeed / TUNING.MAX_SPEED);
      // Walk phase: two foot-plants per cycle. The rig plants every
      // PI of walkPhase; stepIdx increments each plant.
      const walkPhase = af * pose.walkSpeed * 2.2;
      const stepIdx = Math.floor(walkPhase / Math.PI);
      const lastStepIdx = Math.floor(lastWalkPhase / Math.PI);

      // Smooth bob: two oscillations per walk cycle (one per foot).
      // cos(walkPhase * 2) peaks at foot-plants (positive bob = rig
      // drawn LOWER on screen, body dips into the ground at impact)
      // and bottoms at mid-swing (negative = rig lifted up). Scaled
      // by speed so idle = no bob.
      camYBob = Math.cos(walkPhase * 2) * TUNING.CAM_BOB * speedFrac;
      // Step impulse: an additional sharp downward push the moment a
      // foot plants. Decays exponentially so each step is a discrete
      // thud on top of the smooth bob, not a constant offset.
      stepImpulse *= Math.exp(-TUNING.STEP_DECAY * dt);

      // Footstep effects (dust + scuff + step impulse) on each
      // phase-PI cross. Dust is the kicked-up cloud above the foot;
      // scuff is a long-lived dark mark on the floor that leaves a
      // trail of recent footsteps behind the walker.
      if (mode === 'walk' && stepIdx > lastStepIdx) {
        const side = stepIdx & 1 ? -1 : 1;
        // Dust size + life scale with speed so a slow walk gives a
        // small puff and a sprint kicks up a bigger cloud. variant
        // selects one of three pattern variants for visual variety
        // (consecutive puffs don't look mechanically identical).
        const size = 1 + Math.floor(speedFrac * 2); // 1, 2, or 3
        const footX = player.x + side * 1.5 * TUNING.ZOOM;
        particles.push({
          kind: 'dust',
          x: footX,
          y: player.y,
          t: 0,
          life: 0.4 + 0.2 * speedFrac, // 0.4-0.6s (visible rise)
          size,
          variant: Math.floor(Math.random() * 3),
        });
        // Scuff mark on the floor - long lifetime so a trail of
        // recent footsteps lingers. Designed variants 0-3 (heel
        // print, drag, double cluster, angled smudge) chosen at
        // random so consecutive footprints differ.
        particles.push({
          kind: 'scuff',
          x: footX,
          y: player.y,
          t: 0,
          life: 1.4,
          variant: Math.floor(Math.random() * 4),
        });
        // Step weight - bigger thud at higher speed (positive = rig
        // pushed DOWN on screen at the impact frame)
        stepImpulse += TUNING.STEP_WEIGHT * speedFrac;
      }
      lastWalkPhase = walkPhase;

      // Combined per-player Y offset, integer-snapped for pixel-art
      playerBobY = Math.round(camYBob + stepImpulse);

      // Squash & stretch on idle <-> walk transitions. amount<0 =
      // compress (start of walk - body absorbs into legs); amount>0
      // = stretch (stop of walk - body recoils up). squash.t advances
      // every frame; squashYScale() returns 1 once t exceeds DUR.
      if (mode !== lastMode) {
        if (lastMode === 'idle' && mode === 'walk') {
          squash.t = 0;
          squash.amount = -TUNING.START_SQUASH;
        } else if (lastMode === 'walk' && mode === 'idle') {
          squash.t = 0;
          squash.amount = TUNING.STOP_STRETCH;
        }
      }
      lastMode = mode;
      squash.t += dt;

      // Wake dust during fast movement. Small dust particles drift
      // behind the player at a speed-scaled spawn rate, world-
      // anchored so each one scrolls past the camera. Replaces
      // the speed-line streaks - the trail is now built entirely
      // from dust + scuff, no line elements.
      speedLineSpawnT -= dt;
      if (speed > TUNING.SPEED_LINE_MIN && speedLineSpawnT <= 0) {
        particles.push({
          kind: 'dust',
          // Wake spawn point: behind the feet, in the opposite of
          // the facing direction. Random Y jitter so the trail
          // isn't a perfect line.
          x: player.x - player.renderFacing * (4 + Math.random() * 3) * TUNING.ZOOM,
          y: player.y + (Math.random() - 0.5) * 6,
          t: 0,
          life: 0.22 + 0.16 * speedFrac, // 0.22-0.38s
          size: 1, // small wake puff
          variant: Math.floor(Math.random() * 3),
        });
        // Spawn cadence: 0.18s -> 0.10s as speed scales 0 -> max
        speedLineSpawnT = 0.18 - speedFrac * 0.08;
      }

      // Skid: hard deceleration spawns a burst of spread-out dust
      // along the path the player just slid across (behind the
      // current position, where the feet dragged) + a heavy scuff
      // mark on the floor. No streak - the dust trail IS the skid
      // visual.
      const decelRate = (lastSpeed - speed) / Math.max(0.001, dt);
      if (
        decelRate > TUNING.SKID_THRESHOLD &&
        lastSpeed > TUNING.SKID_MIN_SPEED &&
        skidCooldown <= 0
      ) {
        // Direction the player WAS going (before decel). dust
        // spreads BEHIND the current position (opposite of this).
        const skidFacing = Math.sign(player.vx) || player.renderFacing;
        // 12 dust puffs spread along the skid path behind the
        // player. distBehind goes 0 (current feet) to skidPath
        // (where the brake started). Sizes mixed 2-3 + skid flag
        // so drawDustPixels uses the wide skid variant patterns.
        const skidPath = 7 * TUNING.ZOOM;
        for (let i = 0; i < 12; i++) {
          const distBehind = Math.random() * skidPath;
          particles.push({
            kind: 'dust',
            x: player.x - skidFacing * distBehind,
            y: player.y + (Math.random() - 0.5) * 6,
            t: 0,
            life: 0.5 + Math.random() * 0.3,
            size: 2 + Math.floor(Math.random() * 2), // 2 or 3
            skid: true,
            variant: Math.floor(Math.random() * 3),
          });
        }
        // Heavy scuff at the brake origin - variant 4 is the long
        // 8-pixel drag pattern, the most explicit "skid mark" of
        // the five.
        particles.push({
          kind: 'scuff',
          x: player.x,
          y: player.y,
          t: 0,
          life: 2.0,
          variant: 4,
        });
        skidCooldown = 0.3;
      }
      skidCooldown -= dt;
      lastSpeed = speed;

      // Advance + cull particles.
      for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].t += dt;
        if (particles[i].t >= particles[i].life) particles.splice(i, 1);
      }
      render();
      // live HUD (3b routes these through ctrlEls; no-op in 3a)
      if (ctrlEls) {
        if (ctrlEls.hpFill) ctrlEls.hpFill.style.width = (player.hp / TUNING.PLAYER_HP) * 100 + '%';
        if (ctrlEls.stamFill)
          ctrlEls.stamFill.style.width = (player.stamina / TUNING.STAMINA_MAX) * 100 + '%';
        if (ctrlEls.enemyCnt) ctrlEls.enemyCnt.textContent = enemies.length;
        if (ctrlEls.estus)
          ctrlEls.estus.textContent =
            '\u25cf'.repeat(player.healCharges) +
            '\u25cb'.repeat(Math.max(0, TUNING.HEAL_CHARGES - player.healCharges));
        const w = curWeapon();
        if (ctrlEls.ammoTxt)
          ctrlEls.ammoTxt.textContent = w.melee ? '-- melee --' : `${w.ammo} / ${w.maxAmmo}`;
      }
    }
  }

  // ── Scene lifecycle ──
  enter(game, ctx, W, H) {
    this._game = game;
    this._dpr = 1;
    this._dt = 16;
    // entry: the system + landed body come from game.location (read by _setup)
    this._entry = game && game.location ? { ...game.location } : null;
    // editor combat-test spec (appearance carries via shared crew-rig palette; the
    // outfit overlay is applied from here so the built character fights as built).
    this._starfarer = game && game.starfarer ? game.starfarer : null;
    this._setup(ctx, W, H);
    this._buildControls();
    // initial HUD paint
    if (this._fns) this._fns.refreshWeaponHud();
  }

  exit() {
    this._teardownControls();
  }

  update(dt) {
    if (!this._fns) return;
    this._dt = dt > 50 ? 50 : dt;
  }

  render(ctx, W, H, game) {
    const f = this._fns;
    if (!f) return;
    f.setCtx(ctx, W, H);
    // combat's tick is sim+render together; it expects dt in SECONDS.
    f.tickSim((this._dt || 16) / 1000);
    void game;
  }

  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  pointerDown(id, x, y) {
    this._lastX = x;
    this._lastY = y;
    if (this._fns) this._fns.joyDownLogic(id, x, y);
  }
  pointerMove(id, x, y) {
    this._lastX = x;
    this._lastY = y;
    if (this._fns) this._fns.joyMoveLogic(id, x, y);
  }
  pointerUp(id) {
    if (this._fns) this._fns.joyUpLogic(id);
  }

  // ── DOM controls + live HUD (3b). Built on enter, removed on exit. The HUD
  // (HP bar / weapon+ammo / enemy count) updates each frame through ctrlEls refs
  // the sim already targets; the buttons (WEAPON swap, SURFACE cycle, TAKE OFF)
  // wire to the kept fns. Joystick input is handled in pointer*; the floating
  // DOM joystick visual is omitted for now (the stick still works).
  _buildControls() {
    if (typeof document === 'undefined' || this._controls) return;
    if (!document.getElementById('surface-scene-style')) {
      const st = document.createElement('style');
      st.id = 'surface-scene-style';
      st.textContent = `
        #surface-hud{position:absolute;top:0;left:0;right:0;padding:8px 10px;font:12px monospace;line-height:1.5;pointer-events:none;z-index:5;display:flex;flex-direction:column;gap:4px;}
        #surface-hud .bar-wrap{display:flex;align-items:center;gap:6px;}
        #surface-hud .bar-label{width:34px;color:#8b93a5;}
        #surface-hud .bar{flex:1;height:10px;max-width:160px;border:1px solid #2a3040;border-radius:2px;overflow:hidden;background:#161a24;}
        #surface-hud .bar>span{display:block;height:100%;}
        #surface-hp-fill{background:#e25555;}
        #surface-stam-fill{background:#5ad6c8;}
        #surface-estus{color:#86e6f3;font-weight:bold;}
        #surface-controls button.act{min-height:66px;min-width:66px;font-size:13px;}
        #surface-wpn-line{color:#7fd4ff;font-weight:bold;}
        #surface-wpn-line .ammo{color:#cfe3ff;font-weight:normal;}
        #surface-wave-line{color:#8b93a5;}
        #surface-controls{position:absolute;right:12px;bottom:24px;z-index:6;display:flex;flex-direction:column;gap:10px;align-items:flex-end;}
        #surface-controls button{min-height:56px;min-width:56px;padding:0 16px;border:1px solid #3a4255;border-radius:12px;background:rgba(35,39,52,0.92);color:#cfe3ff;font:bold 14px monospace;}
        #surface-controls button.hidden{display:none;}
        #surface-controls .surface-label{color:#8b93a5;font:12px monospace;text-align:right;}`;
      document.head.appendChild(st);
    }
    // HUD
    const hud = document.createElement('div');
    hud.id = 'surface-hud';
    hud.innerHTML =
      '<div class="bar-wrap"><span class="bar-label">HP</span>' +
      '<div class="bar"><span id="surface-hp-fill" style="width:100%"></span></div></div>' +
      '<div class="bar-wrap"><span class="bar-label">STA</span>' +
      '<div class="bar"><span id="surface-stam-fill" style="width:100%"></span></div></div>' +
      '<div id="surface-wpn-line">MANTIS <span class="ammo" id="surface-ammo-txt">12 / 12</span></div>' +
      '<div id="surface-estus">ESTUS <span id="surface-estus-dots">\u25cf\u25cf\u25cf</span></div>' +
      '<div id="surface-wave-line">enemies: <span id="surface-enemy-cnt">0</span></div>';
    document.body.appendChild(hud);
    // controls
    const wrap = document.createElement('div');
    wrap.id = 'surface-controls';
    const f = this._fns;
    const mk = (label, hidden, onClick) => {
      const btn = document.createElement('button');
      btn.textContent = label;
      if (hidden) btn.classList.add('hidden');
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick(btn);
      });
      wrap.appendChild(btn);
      return btn;
    };
    const arrived = f && f.isArrivedFromFlight();
    this._btn = {};
    this._btn.weapon = mk('WEAPON', false, () => f.swapWeapon());
    // SURFACE cycler only when free-roaming; landed-from-flight shows TAKE OFF instead
    this._btn.surface = mk('SURFACE', arrived, () => f.cycleSurface());
    this._btn.takeoff = mk('TAKE OFF', !arrived, () => this._requestTakeoff());
    const mkAct = (label, onDown) => {
      const btn = document.createElement('button');
      btn.textContent = label;
      btn.className = 'act';
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onDown();
      });
      wrap.appendChild(btn);
      return btn;
    };
    this._btn.heal = mkAct('HEAL', () => f.heal && f.heal());
    this._btn.dodge = mkAct('DODGE', () => f.dodge && f.dodge());
    this._btn.attack = mkAct('ATTACK', () => f.attack && f.attack());
    const lbl = document.createElement('div');
    lbl.className = 'surface-label';
    lbl.id = 'surface-label';
    wrap.appendChild(lbl);
    document.body.appendChild(wrap);
    this._controls = wrap;
    this._hud = hud;
    // hand the sim its live-HUD refs (replaces the prototype's getElementById)
    if (f && f.bindControls) {
      f.bindControls({
        hpFill: document.getElementById('surface-hp-fill'),
        stamFill: document.getElementById('surface-stam-fill'),
        ammoTxt: document.getElementById('surface-ammo-txt'),
        wpnLine: document.getElementById('surface-wpn-line'),
        enemyCnt: document.getElementById('surface-enemy-cnt'),
        estus: document.getElementById('surface-estus-dots'),
        surfaceLabel: lbl,
      });
    }
  }

  _teardownControls() {
    if (this._controls && this._controls.parentNode)
      this._controls.parentNode.removeChild(this._controls);
    if (this._hud && this._hud.parentNode) this._hud.parentNode.removeChild(this._hud);
    this._controls = null;
    this._hud = null;
    this._btn = null;
  }

  // TAKE OFF → flight (in-memory). Wired in 3c; stub here so the button exists.
  _requestTakeoff() {
    this.requestTransition({ to: 'flight', location: this._entry || undefined, effect: 'fade' });
  }
}
