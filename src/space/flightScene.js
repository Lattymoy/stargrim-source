// ─────────────────────────────────────────────────────────────
// FlightScene — the flight prototype ported to a runtime Scene
// (Shell Arc Phase 2a). The sim + render + input are the prototype's,
// operating on closure state initialized in enter(). ctx/W/H come from
// the runtime each frame (assigned at the top of render()).
//
// 2a scope: flies under the runtime with canvas input only. DOM controls
// (MAP/ORBIT/LAND/FIGHT buttons + touch thumbsticks + tune panel) are
// DEFERRED to 2b — their handler functions are kept but guard DOM access
// so they no-op safely until 2b creates the buttons.
//
// See src/game/Scene.js, src/game/Runtime.js, [[Shell Arc]].
// ─────────────────────────────────────────────────────────────

import { Scene } from '../game/Scene.js';
import { getSystem, getDefaultSeed } from './systemRegistry.js';
import { computeOrbits } from './orbitalMechanics.js';
import { gameClock } from './gameClock.js';
import { renderBody } from './celestial/index.js';
import { bodyRenderSeed } from './biomePalettes.js';
import { renderVesselInto, applyPaint as applyVesselPaint } from '../vessel/vessel.js';
import { renderPanorama, drawPanoramaSlice } from './celestial/backdrop.js';
import { generateGalaxy } from './map/galaxyGen.js';
import { childSeed } from './map/cosmosSeeds.js';
import {
  DEFAULT_UNIVERSE_SEED,
  universeLocation,
  withGalaxy,
  withSystem,
  locationFromParams,
} from './map/cosmosSpine.js';
import { queryUniverse } from './map/universeGen.js';
import { drawText } from '../ui/pixelText.js';
import {
  getSchematicBundle,
  drawSchematic,
  fitView,
  hitTest,
  focusPanX,
  clampPanX,
} from './map/schematicRender.js';
import { scaleFor, worldRadius } from './scale.js';
import { ROCK_TUNING } from './celestial/rocky.js';
import { ICE_TUNING } from './celestial/ice.js';
import { SCORCHED_TUNING } from './celestial/scorched.js';
import { TEMPERATE_TUNING } from './celestial/temperate.js';
import { GAS_TUNING } from './celestial/gasGiant.js';
import { STAR_TUNING } from './celestial/star.js';
import { STATION_TUNING } from './celestial/station.js';
import { STARGATE_TUNING } from './celestial/stargate.js';
import {
  generateShipGrids,
  sanitizeSpec,
  randomShipSpec,
  SHIP_ARCHETYPES,
  makeShipPalette,
  computeLayout,
} from '../sprite/ship/index.js';
import { HP_REACH, HP_POD } from '../sprite/ship/anatomy.js';
import { HP_BAY_Y } from '../sprite/ship/modules.js';

export class FlightScene extends Scene {
  constructor() {
    super('flight');
    this.fullRes = false; // uses the runtime's virtual buffer (VIRTUAL_H)
  }

  // All flight state + functions live inside _setup as closure vars/fns, exactly
  // as the prototype had them at module scope. ctx/W/H are closure vars refreshed
  // by render() via the exposed setCtx.
  _setup(ctx0, W0, H0) {
    const self = this;
    // ── runtime-provided draw context (refreshed each frame) ──
    let ctx = ctx0;
    let W = W0;
    let H = H0;

    // Flight constants — flight model is now 1:1 with the Ship Tuner (joystick
    // steering via turnRate; swipe only throttles). SWIPE fixed; the rest tunable.
    const SWIPE_THRESHOLD = 30;
    const TUNING = {
      CRUISE_SPEED: 0.6,
      PULSE_SPEED: 1.5,
      ROTATE_RATE: 0.001, // heading change per (stick_input * delta_ms)
      TURN_SMOOTH: 0.2, // turn-rate easing: lower = heavier, 1 = instant
      SPEED_LERP: 0.03, // speed easing toward target
      MOVE_SCALE: 0.0133, // world units per (speed*delta_ms) — tuned so PULSE (1.5) and CRUISE (0.6) match starfire's effective travel (its 1.0/0.4 × 0.02)
      SHIP_ACCEL: 0.009,
      SHIP_DRAG: 0.91,
      SHIP_MAX_VEL: 1.3,
      SHIP_RETURN: 0.006,
      // Procedural ship + plume (ported 1:1 from the Ship Tuner, baked values).
      SHIP_SCALE: 2, // ship sprite pixels per cell (chase-cam size)
      SHIP_Y_FRAC: 0.62, // ship vertical anchor (fraction of buffer height)
      SHIP_BANK: 0.25, // how far the ship banks when strafing/turning (radians)
      OFF_X: 0.35, // max lateral ship screen offset (fraction of W) - for the bank lean
      OFF_Y: 0.15, // max vertical ship screen offset (fraction of H)
      OFF_Y_LOW: 0.65, // lowest the ship may drift (fraction of H)
      TRAIL_RATE: 0, // ember-tail density (with speed)
      TRAIL_LEN: 30, // plume length in px (with speed)
      TRAIL_X: 0, // lateral nudge on the auto-placed emitters (px)
      TRAIL_Y: 0, // depth nudge on the auto-placed emitters (px)
      TRAIL_W: 1, // plume width multiplier (x the nozzle radius)
      TRAIL_BEND: 3.9, // how far the plume angles when strafing
      STREAK: 5, // dust motion-streak length (x per-frame screen motion)
      FIELD_Z: 15, // dust vertical thickness
      PULSE_SHAKE: 1.2, // camera rumble amplitude at full speed (px)
      SKY_PARALLAX: 0.22, // how much the distant sky pans with heading (0 = fixed)
      // ── Ship combat (ported 1:1 from the Ship Tuner COMBAT mode) ──
      TARGET_COUNT: 3, // how many enemy ships in play
      ENGAGE_RANGE: 40, // world units: closing inside this starts the ease-in
      ENGAGE_BLEND_MS: 600, // ease-in duration: approach -> framed duel
      DUEL_START_RANGE: 24, // duel opening / locked close range
      FIRE_RATE: 8, // player auto-fire shots/sec in a duel
      PULSE_TRAVEL_MS: 130, // time a pulse bolt takes to reach the enemy
      PULSE_LEN: 26, // length of a pulse bolt streak (px)
      ENEMY_FIRE_RATE: 1.5, // incoming bullets/sec (placeholder enemy fire)
      BULLET_SPEED: 90, // incoming bullet speed, screen px/sec
      HIT_RADIUS: 7, // screen px: how close a bullet must get to tag the ship
      FLANK_RATE: 1.3, // rad/sec around the enemy at full lean
      FLANK_DEADZONE: 0.12, // lean under this is pure dodge; beyond eases into flank
      FRONT_ARC: 0.9, // |flankAngle| under this shows the enemy FRONT
      REAR_ARC: 0.9, // |flankAngle| within this of PI shows the REAR (side between)
      ENEMY_Y_FRAC: 0.3, // framed-enemy vertical anchor (fraction of buffer H)
      ENEMY_SCALE_REF: 54, // enemy sprite scale = REF / range
      ENEMY_SCALE_MIN: 1.2,
      ENEMY_SCALE_MAX: 5,
      APPROACH_SCALE_MIN: 0.4, // smallest the enemy renders far off in the approach
      ENEMY_BLIP_CLIP: 28.8, // approach blips past this projected depth are dropped (FIELD_CLIP*2.4)
    };
    const clmp = (v, a, b) => Math.max(a, Math.min(b, v));

    // ── State (faithful to SpaceScene.init) ──
    let seed = getDefaultSeed();
    let system = null;

    // ── Cosmos location (Shell Arc spine) ──────────────────────────────────
    // The flight scene sits at a real place in the one cosmos:
    //   universeSeed -> galaxySeed (a real universe node) -> systemSeed -> body.
    // Entered from the galaxy map, the map hands us the full location via URL
    // params (u/g/s). Standalone, we synthesize a real one: pick a universe
    // galaxy near origin, then one of ITS system nodes as the system seed —
    // so even standalone flight is a genuine child of a real galaxy (no more
    // inverting `childSeed(systemSeed, 0x5a1)` to fake a parent).
    let location = null; // { universeSeed, galaxySeed, systemSeed, bodyId? }

    // Pick a real universe galaxy (nearest origin) for a default location.
    function defaultGalaxyNode(uSeed) {
      const CH = 3; // wider than galaxy spacing so we always find one
      const cands = queryUniverse(uSeed >>> 0, -CH, -CH, CH, CH, 1);
      let best = cands[0] || null;
      let bd = 1e9;
      for (const n of cands) {
        const d = n.x * n.x + n.y * n.y;
        if (d < bd) {
          bd = d;
          best = n;
        }
      }
      return best;
    }

    // Resolve the location for this page: URL params if present, else a real
    // synthesized one. Returns a location guaranteed to carry universe+galaxy,
    // and a systemSeed (the one to load) — a real node of that galaxy.
    function resolveLocation() {
      const q = typeof window !== 'undefined' ? window.location.search : '';
      const parsed = locationFromParams(q);
      // map handoff: carries g (real galaxy) + s (a node of it)
      if (parsed.galaxySeed != null && parsed.systemSeed != null) {
        return {
          location: {
            universeSeed: parsed.universeSeed >>> 0,
            galaxySeed: parsed.galaxySeed >>> 0,
            systemSeed: parsed.systemSeed >>> 0,
            bodyId: parsed.bodyId,
          },
          systemSeed: parsed.systemSeed >>> 0,
        };
      }
      // standalone: synthesize a real location from a universe galaxy + a node
      const uSeed = parsed.universeSeed != null ? parsed.universeSeed >>> 0 : DEFAULT_UNIVERSE_SEED;
      const node = defaultGalaxyNode(uSeed);
      if (node) {
        const gx = generateGalaxy(node.galaxySeed >>> 0);
        // a non-core node so the player isn't sitting in the central black hole
        const sysNode = gx.nodes.find((n) => !n['core']) || gx.nodes[0];
        const loc = withSystem(
          withGalaxy(universeLocation(uSeed), node.galaxySeed),
          sysNode.systemSeed,
        );
        return { location: loc, systemSeed: sysNode.systemSeed >>> 0 };
      }
      // last-resort fallback: keep the registry default, no real galaxy
      const loc = universeLocation(uSeed);
      return { location: loc, systemSeed: getDefaultSeed() >>> 0 };
    }

    let worldObjects = [];
    let nearbyTarget = null;
    // CAMERA ORBIT (Vessel Integration final): the camera looks from
    // S.angle + viewYaw — so dragging orbits the view AROUND the vessel while
    // the vessel keeps its own world heading (S.angle). viewZoom is a slight
    // in/out. Both ease toward their targets for smoothness.
    let viewYaw = 0,
      viewYawTarget = 0,
      viewZoom = 1,
      viewZoomTarget = 1;
    const camDrag = { active: false, pointerId: null, lastX: 0 };
    // the ship's heading in orbit — shows its side profile (broadside)
    let orbitHeading = 0; // ROTATE slider — fine trim on top of the starboard lock (0 = starboard exactly on body)
    // STARBOARD LOCK: while orbiting, the starboard flank (+X) is kept facing the body by
    // computing this offset every frame from the body's on-screen bearing (the
    // forward-perspective projection warps bearing non-linearly, so it must be
    // measured from the real projection, not a constant). Holds for every body,
    // every orbit position, and during camera drag. Seeded null until computed.
    let starboardLockHeading = null;
    // The camera's facing this frame (set in render). drawShip reads it so the
    // ship is drawn relative to the camera — during travel the camera faces the
    // target, so the ship stays nose-forward in view instead of looking sideways.
    let currentCamAngle = 0;
    let shipHeading = 3.14; // eased DISPLAY heading — follows the ship's actual travel direction
    let shipPrevX = 0,
      shipPrevY = 0; // last frame's world pos, to derive travel direction
    // Orbit body-size stabilization: in orbit, the orbited body's drawn size is
    // driven by true ship→body distance (stable as the view rotates) instead of
    // perspective depth vy (which swings wildly + culls). This factor eases 0→1
    // on orbit entry / 1→0 on exit so the size blends across the seam (entry is
    // head-on, vy≈dist, so the seam is small) rather than popping.
    let orbitSizeBlend = 0;
    let apPrevDist = null; // last frame's distance to the autopilot target (closest-approach arrival)
    // the ship's fixed on-screen orientation (a flattering 3/4). The world
    // camera rotates around it via viewYaw; the ship itself does not spin.
    // mothership render buffer (vessel.js rasterizes with its own z-buffer)
    let vbuf = null,
      vbctx = null,
      vid = null,
      vzbuf = null;
    let lockedTargetId = null; // body the player plotted on the system map (schematic)

    // ── In-flight system map (schematic overlay: open → plot → lock → close) ──
    const map = {
      open: false,
      bundle: null, // getSchematicBundle for the current system
      panPx: 0,
      panTarget: null, // ease panPx toward this when a body is focused
      zoom: 2.2,
      selectedId: null, // highlighted in the overlay (becomes lockedTargetId on close)
      view: null, // last fitView (for hit-testing taps)
      drag: { active: false, pointerId: null, lastX: 0, moved: false, downX: 0, downY: 0 },
    };

    // ── Galaxy sky: the procedural panorama backdrop, tinted by the galaxy this
    // system sits in, with the galaxy's other systems painted as real stars
    // (nearer = brighter). The galaxy is now the REAL one from the cosmos
    // location (a genuine universe node), not a stand-in derived from the
    // system seed. Rebuilt per system, blitted each frame.
    let skyPano = null;
    function buildSky() {
      // the real galaxy this system belongs to (location.galaxySeed is a node
      // of the universe field); fall back to the system seed only if unset.
      const galaxySeed =
        location && location.galaxySeed != null
          ? location.galaxySeed >>> 0
          : childSeed(seed >>> 0, 0x5a1);
      const galaxy = generateGalaxy(galaxySeed);
      // place the viewer at THIS system's node if we can find it (so neighbour
      // directions are truthful), else a deterministic node.
      let vi = -1;
      if (location && location.systemSeed != null) {
        vi = galaxy.nodes.findIndex((n) => n.systemSeed >>> 0 === location.systemSeed >>> 0);
      }
      if (vi < 0) {
        vi = galaxy.nodes.length
          ? Math.floor(((galaxySeed % 9973) / 9973) * galaxy.nodes.length) % galaxy.nodes.length
          : 0;
      }
      const viewerPos = galaxy.nodes.length ? galaxy.nodes[vi] : { x: 0, y: 0 };
      const neighbors = galaxy.nodes.filter((_, i) => i !== vi);
      // wider than the screen so the subtle heading parallax has room to pan
      // without the wrap seam showing; neighbours spread across the full 360.
      const PW = Math.max(720, W * 3);
      skyPano = renderPanorama(PW, H, seed >>> 0, { galaxy, neighbors, viewerPos });
    }
    const S = {
      worldX: 0,
      worldY: 0,
      angle: 0,
      turnRate: 0, // current heading-change rate (eased toward the stick target)
      angVel: 0,
      speedState: 0,
      speed: 0,
      shipOffX: 0,
      shipOffY: 0,
      shipVelX: 0,
      shipVelY: 0,
      tick: 0,
      shipRot: 0,
      combatLean: 0, // smoothed strafe lean for the duel bank
    };

    // ── Ship combat state (ported 1:1 from the Ship Tuner COMBAT mode) ──
    let mode = 'flight'; // 'flight' = free flight; 'combat' = enemies spawned, can engage

    // ── Orbit nav (ported 1:1 from project-starfire SpaceScene orbit mode) ──
    // When a body is nearby you can ORBIT it: the ship rides the body at the
    // offset captured on entry (worldX = body.x + orbitOffX), faces it, speed 0 —
    // so as the body orbits the star, the ship orbits along with it. Steering /
    // throttle / joystick are inert while orbiting. A contextual LAND/DOCK action
    // appears (inert placeholder for now — the ground/dock handoff is a later arc).
    let orbiting = false;
    let orbitTargetId = null;
    let orbitOffX = 0;
    let orbitOffY = 0;
    let orbitRadius = null; // captured ring radius while orbiting (null = not set)
    let orbitRadiusTarget = null; // ring radius orbitRadius eases toward on entry (seamless slide-in)
    let apApproachSpeed = null; // autopilot continuous-decel target speed on approach (null = not closing)
    let orbitAngle = 0; // current bearing around the body; advances to circle it
    const ORBIT_ANG_SPEED = 0.05; // rad/sec the ship circles the body (slow drift)
    // Autopilot (ported from project-starfire's locked-nav): when on, the ship
    // auto-steers toward the locked body, avoiding bodies in its path. Opt-in
    // (a button arms it on the current lockedTargetId); any manual swipe cancels
    // it; it disarms on arrival (when the body enters orbit range).
    let autopilot = false;

    let deploy = 0; // 0 stowed .. 1 hardpoints fully out (eases in step)
    let deployTarget = 0;
    let targets = [];
    let activeTarget = -1; // the enemy you auto-fire at (the duel opponent)
    let engaged = false; // in a stationary head-to-head duel (committed, no disengage)
    let combatMode = 'duel'; // 'duel' = flank/orbit (single/boss); 'lane' = fixed lane
    let fireTimer = 0;
    let shots = []; // outgoing pulse bolts { hp, p }
    let enemyShots = []; // incoming bullets to dodge { x, y, vx, vy, life } (screen space)
    let enemyFireTimer = 0;
    let hitFlash = 0;
    let hits = 0;
    let flankAngle = 0; // azimuth around the enemy: 0 = its front, +/-PI = its rear
    let range = 24; // duel range; scales the framed enemy + orbit radius
    let enemyShip = null; // { spec, front, side, rear } of the locked opponent
    let anchorX = 0; // the enemy's world point; the camera orbits this in a duel
    let anchorY = 0;
    let orbitBase = 0; // ship's starting angle around the anchor (flankAngle adds to it)
    let engaging = false; // mid ease-in
    let lastShake = 0; // last camera-shake amplitude (exposed for the playtest harness)
    let engageBlend = 0;
    let engageFromRange = 0;
    let engageFromAngle = 0;
    let engageFromSX = 0;
    let engageFromSY = 0;
    const enemyOff = document.createElement('canvas');
    const enemyOffCtx = enemyOff.getContext('2d');
    // Prev-frame camera, for dust motion-streaks (radial when cruising, lateral when
    // turning/flanking). Reset to null on heading snaps so the snap doesn't streak.
    let prevCamX = null,
      prevCamY = null,
      prevCamAngle = null;

    // ── Procedural ship sprite + plume (ported 1:1 from the Ship Tuner) ──
    const spec = sanitizeSpec(SHIP_ARCHETYPES[3].spec); // Striker (armed: 2 wing hardpoints)
    let plumeRamp = ['#173a86', '#2a5ad0', '#4f8dff', '#9fd8ff', '#ffffff'];
    let shipEmitters = []; // per-ship plume emitter offsets (grid cells)
    let shipHardpoints = []; // per-ship weapon pod-tip offsets (grid cells)
    const embers = [];
    const EMBER_MAX = 160;
    let plumeTick = 0;
    const frameDt = 16;

    // ── Stargate warp sequence (Shell Arc 2c). Phases:
    //   'rev'   ship sits at the gate, engine builds, camera shakes harder
    //   'enter' ship shrinks + pulls toward the gate centre, screen whites out
    // When 'enter' completes the scene fires the transition to the map; the
    // runtime then plays the galaxy-expand (beat 3). null = no warp in progress.
    const WARP = { REV_MS: 900, ENTER_MS: 750 };
    let warp = null; // { phase, t, gateId }

    const off = document.createElement('canvas');
    const offCtx = off.getContext('2d');
    function paintGridInto(cv, cx, g) {
      if (cv.width !== g.width || cv.height !== g.height) {
        cv.width = g.width;
        cv.height = g.height;
      }
      const img = cx.createImageData(g.width, g.height);
      const d = img.data;
      for (const p of g.toFlatPixels()) {
        const o = (p.row * g.width + p.col) * 4;
        const c = p.c;
        d[o] = parseInt(c.slice(1, 3), 16);
        d[o + 1] = parseInt(c.slice(3, 5), 16);
        d[o + 2] = parseInt(c.slice(5, 7), 16);
        d[o + 3] = 255;
      }
      cx.putImageData(img, 0, 0);
    }
    function paintGrid(g) {
      paintGridInto(off, offCtx, g);
    }
    function buildPlumeRamp(sp) {
      const glow = makeShipPalette({
        hull: sp.palette.hull,
        accent: sp.palette.accent,
        glass: sp.cockpit.tint,
        glow: sp.engines.glow,
      }).glow;
      return [glow[0], glow[1], glow[3], glow[4], glow[5]]; // cold edge -> hot core
    }
    // Compute the player ship's plume emitters + weapon pod tips (grid-cell offsets)
    // from the rear layout, exactly like the tuner's loadShip.
    function loadShipSprite() {
      plumeRamp = buildPlumeRamp(spec);
      const rg = generateShipGrids(spec, {
        phase: 0,
        thrust: 0,
        rcs: 'none',
        deploy: 0,
        damage: 0,
        dead: false,
      }).rear;
      const lay = computeLayout(spec);
      const GW = rg.width,
        GH = rg.height,
        ax = rg.anchorX;
      shipEmitters = (lay.rear.nozzles || []).map((e) => ({
        cgx: e.cx + ax + 0.5 - GW / 2,
        cgy: GH / 2 - 0.5 - e.cy,
        hw: e.r,
      }));
      shipHardpoints = [];
      const wpn = spec.weapons;
      if (wpn && wpn.style === 'hardpoint' && (wpn.count | 0) > 0) {
        const r = lay.rear;
        const yBay = Math.round(r.h * HP_BAY_Y);
        const edge = Math.round(r.edgeAt(yBay));
        for (const sgn of [-1, 1]) {
          const room = (sgn < 0 ? r.anchorX : r.w - 1 - r.anchorX) - edge - HP_POD - 1;
          const armLen = Math.max(1, Math.min(HP_REACH, room));
          const end = sgn * (edge + armLen);
          shipHardpoints.push({ cgx: end + ax + 0.5 - GW / 2, cgy: yBay + 0.5 - GH / 2 });
        }
      }
    }
    function currentRcs() {
      if (joy.active) {
        if (Math.abs(joy.inputX) >= Math.abs(joy.inputY)) {
          if (joy.inputX > 0.3) return 'left';
          if (joy.inputX < -0.3) return 'right';
        } else {
          if (joy.inputY < -0.3) return 'down';
          if (joy.inputY > 0.3) return 'up';
        }
      }
      return 'none';
    }
    function engineExits(sx, sy, rot) {
      const sc = TUNING.SHIP_SCALE;
      const c = Math.cos(rot),
        s = Math.sin(rot);
      const src = shipEmitters.length ? shipEmitters : [{ cgx: 0, cgy: 4, hw: 3 }];
      return src.map((e) => {
        const lx = e.cgx * sc + TUNING.TRAIL_X;
        const ly = e.cgy * sc + TUNING.TRAIL_Y;
        return {
          x: sx + lx * c - ly * s,
          y: sy + lx * s + ly * c,
          r: Math.max(1, e.hw * sc * TUNING.TRAIL_W),
        };
      });
    }
    function pn(a) {
      const s = Math.sin(a * 12.9898) * 43758.5453;
      return s - Math.floor(s);
    }
    function drawPlume(dt, exits, rot, ign, velX) {
      plumeTick += dt;
      const PX = Math.max(2, Math.round(TUNING.SHIP_SCALE));
      const dirX = -Math.sin(rot),
        dirY = Math.cos(rot);
      const perpX = dirY,
        perpY = -dirX;
      if (ign <= 0.02) return;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const tphase = plumeTick * 0.03;
      for (const e of exits) {
        const len = (8 + ign * TUNING.TRAIL_LEN) * (0.92 + 0.08 * Math.sin(tphase * 1.7));
        const steps = Math.max(1, Math.floor(len / PX));
        for (let i = 0; i <= steps; i++) {
          const d = i * PX;
          const f = d / len;
          const fl = 0.8 + 0.35 * pn(i * 1.7 + tphase);
          const bend =
            -velX * TUNING.TRAIL_BEND * f * f + (pn(i * 0.6 + tphase * 1.3) - 0.5) * PX * f;
          const halfW = Math.max(0, e.r * (1 - f * 0.92) * fl * (0.55 + 0.45 * ign));
          const diamond = Math.sin(f * Math.PI * 4 - tphase) > 0.55 ? 1.18 : 1;
          for (let wv = -halfW; wv <= halfW; wv += PX) {
            const rr = halfW > 0 ? Math.abs(wv) / halfW : 0;
            const heat = (1 - f * 0.85) * diamond * (1 - rr * 0.7);
            let tier;
            if (heat > 0.85) tier = 4;
            else if (heat > 0.62) tier = 3;
            else if (heat > 0.38) tier = 2;
            else if (heat > 0.18) tier = 1;
            else tier = 0;
            if (f > 0.8) tier = Math.max(0, tier - 1);
            const px = e.x + dirX * d + perpX * (bend + wv);
            const py = e.y + dirY * d + perpY * (bend + wv);
            ctx.fillStyle = plumeRamp[tier];
            ctx.fillRect(Math.floor(px / PX) * PX, Math.floor(py / PX) * PX, PX, PX);
          }
        }
        const tipX = e.x + dirX * len,
          tipY = e.y + dirY * len;
        const emit = ign * TUNING.TRAIL_RATE * dt;
        const n = Math.floor(emit) + (Math.random() < emit % 1 ? 1 : 0);
        for (let k = 0; k < n && embers.length < EMBER_MAX; k++) {
          const sp = 1.2 + Math.random() * 1.2;
          embers.push({
            x: tipX + perpX * (Math.random() - 0.5) * e.r,
            y: tipY + perpY * (Math.random() - 0.5) * e.r,
            vx: dirX * sp - velX * TUNING.TRAIL_BEND + perpX * (Math.random() - 0.5) * 0.8,
            vy: dirY * sp + perpY * (Math.random() - 0.5) * 0.8,
            life: 1,
            decay: 1 / (110 + ign * 220),
          });
        }
      }
      for (let i = embers.length - 1; i >= 0; i--) {
        const p = embers[i];
        p.x += p.vx * dt * 0.06;
        p.y += p.vy * dt * 0.06;
        p.life -= p.decay * dt;
        if (p.life <= 0) {
          embers.splice(i, 1);
          continue;
        }
        const tier = p.life > 0.6 ? 2 : p.life > 0.3 ? 1 : 0;
        ctx.fillStyle = plumeRamp[tier];
        ctx.fillRect(Math.floor(p.x / PX) * PX, Math.floor(p.y / PX) * PX, PX, PX);
      }
      ctx.restore();
    }

    function loadSystem(s, loc) {
      seed = s >>> 0;
      if (loc) location = loc;
      system = getSystem(seed);
      applyVesselPaint(seed); // the mothership's deterministic per-system livery
      gameClock.reset();
      S.angle = system.spawnAngle != null ? system.spawnAngle : -Math.PI / 2;
      S.turnRate = 0;
      S.angVel = 0;
      prevCamX = null; // heading snaps on spawn; skip the dust streak for one frame
      S.speedState = 0;
      S.speed = 0;
      S.shipOffX = 0;
      S.shipOffY = 0;
      S.shipVelX = 0;
      S.shipVelY = 0;
      bodyRot.clear(); // body ids repeat across systems; don't carry phases over
      bodyCache.clear(); // and drop cached renders from the previous system
      worldObjects = computeOrbits(system, 0).map((o) => ({ ...o, x: o.worldX, y: o.worldY }));
      // new system → drop any plotted target + cached map bundle + orbit
      lockedTargetId = null;
      orbiting = false;
      orbitRadius = null;
      orbitRadiusTarget = null;
      orbitTargetId = null;
      // ALWAYS IN ORBIT (Mac): the vessel is never in open space. On spawn it
      // sits in orbit of the STAR. If the schematic handed a destination body,
      // the autopilot then DEPARTS that orbit and flies to the target, locking
      // into its orbit on arrival — so every journey is orbit → orbit.
      const star = worldObjects.find((o) => o.type === 'star') || worldObjects[0];
      if (star) {
        const r = orbitBound(bodyWorldRadius(star)) * 0.92; // sit on the star's ring
        const a = S.angle;
        S.worldX = star.x + Math.cos(a) * r;
        S.worldY = star.y + Math.sin(a) * r;
        orbiting = true;
        orbitTargetId = star.id;
        orbitOffX = S.worldX - star.x;
        orbitOffY = S.worldY - star.y;
      } else {
        S.worldX = system.spawn ? system.spawn.x : 0;
        S.worldY = system.spawn ? system.spawn.y : system.bounds;
      }
      // AUTO-NAV: a handed-in destination body → leave orbit and fly to it.
      if (location && location.bodyId && worldObjects.some((o) => o.id === location.bodyId)) {
        lockedTargetId = location.bodyId;
        autopilot = true;
        orbiting = false; // depart the star's orbit toward the target
        orbitRadius = null;
        orbitRadiusTarget = null;
        orbitTargetId = null;
      }
      map.open = false;
      map.bundle = null;
      map.selectedId = null;
      map.panPx = 0;
      map.panTarget = null;
      if (typeof syncMapBtn === 'function') syncMapBtn();
      buildSky(); // galaxy-tinted panorama + neighbour stars for this system
    }

    // ── System map overlay control ──
    function openMap() {
      if (!system) return;
      // build (or reuse) the schematic bundle for this system, fit it vertically
      if (!map.bundle) map.bundle = getSchematicBundle(seed);
      const bh = Math.max(1, map.bundle.layout.bounds.h);
      map.zoom = Math.max(1.4, Math.min(3.0, (H - 12) / bh));
      map.selectedId = lockedTargetId; // re-open shows the current lock
      // centre on the locked body if there is one, else start at the spine left
      if (lockedTargetId) {
        const b = map.bundle.layout;
        const node =
          b.nodes.find((n) => n.id === lockedTargetId) ||
          (b.star && b.star.id === lockedTargetId ? b.star : null) ||
          (b.gate && b.gate.id === lockedTargetId ? b.gate : null);
        map.panPx = node ? focusPanX(b.bounds, node.x, W, map.zoom, { focusFrac: 0.5 }) : 0;
      } else {
        map.panPx = 0;
      }
      map.panTarget = null;
      map.panPx = clampPanX(map.panPx, map.bundle.layout.bounds, W, map.zoom);
      map.open = true;
      // drop any in-progress flight gesture so it can't resume stale on close
      joy.active = false;
      joy.pointerId = null;
      joy.inputX = 0;
      joy.inputY = 0;
      swipe.active = false;
      swipe.pointerId = null;
      syncMapBtn();
    }
    // Begin seamless travel to a body: leave orbit, arm autopilot, and point
    // the ship AT the target now so it doesn't carve a wide arc swinging from
    // its stale orbit heading (fast 5× travel + slow nav turn = a big curve if
    // the start heading is far off). Shared by closeMap (map select) and the
    // travel debug hook so both behave identically.
    function beginTravel(id) {
      if (id && id !== orbitTargetId) {
        lockedTargetId = id;
        orbiting = false;
        orbitRadius = null;
        orbitRadiusTarget = null;
        orbitTargetId = null;
        autopilot = true;
        apPrevDist = null;
        const t = worldObjects.find((o) => o.id === id);
        if (t) {
          const a = Math.atan2(t.y - S.worldY, t.x - S.worldX);
          S.angle = a;
          shipHeading = a; // flight heading derives from velocity; seed it aligned
          shipPrevX = S.worldX;
          shipPrevY = S.worldY;
        }
      } else {
        lockedTargetId = id;
      }
    }
    function closeMap() {
      // commit the highlighted body as the locked target (or clear if none)
      const newTarget = map.selectedId;
      map.open = false;
      // SEAMLESS TRAVEL: selecting a NEW body departs the current orbit and
      // flies there on autopilot (which locks into the new body's orbit on
      // arrival). No separate AUTO press — selection IS the command. (Always-
      // orbit otherwise blocked travel, since toggleAutopilot bails if orbiting.)
      beginTravel(newTarget);
      syncMapBtn();
    }
    function syncMapBtn() {
      const btn = ctrlEls && ctrlEls.map ? ctrlEls.map : null;
      if (!btn) return;
      btn.classList.toggle('on', map.open);
      btn.textContent = map.open ? 'CLOSE MAP' : lockedTargetId ? 'MAP ●' : 'MAP';
    }
    function drawMap() {
      if (!map.bundle) return;
      // ease pan toward a focus target (set when a body is tapped)
      if (map.panTarget !== null) {
        const d = map.panTarget - map.panPx;
        map.panPx += d * 0.18;
        if (Math.abs(d) < 0.4) {
          map.panPx = map.panTarget;
          map.panTarget = null;
        }
      }
      const view = fitView(map.bundle.layout.bounds, W, H, {
        zoom: map.zoom,
        align: 'left',
        pad: 8,
        panPxX: map.panPx,
      });
      map.view = view;
      drawSchematic(ctx, map.bundle, view, W, H, { selectedId: map.selectedId });
      // header strip (canvas pixel text — same font as flight HUD)
      const sc = W < 360 ? 1 : 2;
      drawText(ctx, `SYSTEM MAP  ${system.name}`, 4, 4, { scale: sc, color: '#7fd4ff' });
      const hint = map.selectedId ? 'TAP MAP TO CLOSE · TARGET LOCKED' : 'TAP A BODY TO PLOT';
      drawText(ctx, hint, 4, 4 + (7 * sc + 3), { scale: sc, color: '#cfe2f0' });
    }

    // ── Renderer (faithful forward-perspective projection) ──
    function cellHash(cx, cy, i) {
      let h = (cx * 374761 + cy * 668265 + i * 1013904223) >>> 0;
      h = ((h >> 16) ^ h) * 0x45d9f3b;
      h = ((h >> 16) ^ h) * 0x45d9f3b;
      h = (h >> 16) ^ h;
      return (h >>> 0) / 4294967296;
    }

    // Real celestial sprites, rendered LIVE every frame so they animate exactly
    // like the class editor — rotation advances by each class's ROT_SPEED and
    // `time` drives surface motion (gas bands, corona). renderBody defaults each
    // renderer's own _TUNING when none is passed, so the DETAIL is already 1:1
    // with the editor; we only add the per-frame rotation/time the editor uses.
    // renderLitBody returns a SHARED canvas reused across calls, so within one
    // frame each body must be drawn to the scene immediately after it renders
    // (we draw inline in the projection loop — no cross-frame caching).
    // Per-body rotation phase lives in bodyRot, advanced in step().
    const bodyRot = new Map();
    const bodyCache = new Map(); // PERF: per-body cached render canvas (id → {key,canvas,ctx,N})
    function bodySpec(obj, lightAngle) {
      const spec = {
        type: obj.type,
        seed: bodyRenderSeed(system.seed, obj.id || obj.type),
        rotation: bodyRot.get(obj.id) || 0,
      };
      spec.time = (spec.rotation || 0) * 30; // matches editor's rot*TIME_SCALE default
      // light the disc from the star's on-screen direction so the lit hemisphere
      // faces the star (emissive bodies ignore it). Omitted -> renderer default.
      if (lightAngle != null) spec.lightAngle = lightAngle;
      if (obj.type === 'planet') spec.planetType = obj.planetType;
      if (obj.type === 'star') spec.classId = obj.class;
      return spec;
    }
    // Physical scale: map a world object to its scale.js entry, so on-screen
    // size reflects TRUE relative size (a gas giant dwarfs a moon; the star
    // dwarfs all) instead of the old flat obj.size. See src/space/scale.js.
    const SCALE_KEY = {
      gas_giant: 'gas',
      barren: 'rock',
      ice: 'ice',
      scorched: 'scorched',
      temperate: 'temperate',
    };
    function bodyScaleEntry(obj) {
      if (obj.type === 'planet') return scaleFor(SCALE_KEY[obj.planetType] || 'rock');
      if (obj.type === 'moon') return scaleFor('moon');
      if (obj.type === 'star') return scaleFor('star', obj.class);
      if (obj.type === 'station') return scaleFor('station');
      if (obj.type === 'stargate') return scaleFor('stargate');
      return null;
    }

    // Body visual radius in WORLD units (sqrt-compressed scale.js radius; see the
    // projection note). SINGLE SOURCE OF TRUTH: both the renderer (draw size) and
    // the sim (collision / nearby) call this, so the body you SEE and the body
    // you HIT are the same size. Station/gate are tiny in real metres; floor them
    // so they stay visible & dockable. Fallback to obj.size for typeless bodies.
    function bodyWorldRadius(obj) {
      const entry = bodyScaleEntry(obj);
      let r = entry ? worldRadius(entry) : obj.size || 4;
      if (obj.type === 'station' || obj.type === 'stargate') r = Math.max(r, 8);
      return r;
    }

    // Orbit boundary in WORLD units, the SINGLE source of truth for "close enough
    // to orbit / arrived". Synced to the collision radius (bodyWorldRadius) so it
    // scales with the body at every size — a body 2× bigger has its orbit ring 2×
    // farther out. Floored so tiny station/gate stay comfortably catchable on
    // approach. Used by nearby-detection AND autopilot arrival.
    function orbitBound(cr) {
      // orbit ring radius = 1.2× the body visual radius (Mac wanted it closer). No additive
      // floor: station/gate are already floored to r=8 in bodyWorldRadius, so
      // a flat multiple gives a true 1.4× for every body (the old +5 pushed
      // small bodies out to ~1.6–1.7×, which read as orbiting too far away).
      return cr * 1.2;
    }
    // Autopilot steering — ported 1:1 from project-starfire's locked-nav: aim at
    // the target, but if a body sits in the look-ahead corridor, steer to the side
    // with more clearance. Returns the desired heading (radians). Uses flight's
    // visual bodyWorldRadius (so it dodges the body you SEE), and the caller feeds
    // this into flight's turnRate steering rather than starfire's raw angle-chase.
    const AP_AVOID_RANGE = 240; // look-ahead distance (world units) — see obstacles early
    const AP_AVOID_WIDTH = 8; // small clearance past the collision bound — skirt it, don't arc wide
    const AP_STEER_STRENGTH = 1.0; // swing only as hard as needed to clear the bound
    function autopilotSteerAngle(target) {
      const directAngle = Math.atan2(target.y - S.worldY, target.x - S.worldX);
      const distToTarget = Math.hypot(target.x - S.worldX, target.y - S.worldY);
      // Find the MOST blocking body in the path corridor (deepest intrusion into
      // our line, ahead of us, before the target) and steer around it. Checking
      // all bodies — not bailing on the first — lets the ship route past several.
      let worst = null;
      let worstIntrusion = 0;
      for (const o of worldObjects) {
        if (o.id === target.id) continue;
        if (o.type === 'asteroid' || o.type === 'bgstar') continue;
        const cr = bodyWorldRadius(o);
        if (cr <= 0) continue;
        const odx = o.x - S.worldX,
          ody = o.y - S.worldY;
        const oDist = Math.hypot(odx, ody);
        if (oDist > Math.min(AP_AVOID_RANGE, distToTarget)) continue; // not between us + target
        if (oDist < 1) continue;
        const oAngle = Math.atan2(ody, odx);
        const angleDiff = ((oAngle - directAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        if (Math.cos(angleDiff) * oDist <= 0) continue; // behind us
        const perpDist = Math.abs(Math.sin(angleDiff) * oDist); // distance from our line
        const avoidRadius = cr + AP_AVOID_WIDTH;
        if (perpDist >= avoidRadius) continue; // clear of this body
        const intrusion = (1 - perpDist / avoidRadius) / oDist; // deeper + nearer = worse
        if (intrusion > worstIntrusion) {
          worstIntrusion = intrusion;
          worst = { angleDiff, perpDist, avoidRadius };
        }
      }
      if (worst) {
        const steerDir = worst.angleDiff > 0 ? -1 : 1; // turn away from the obstacle
        const steerAmount = (1 - worst.perpDist / worst.avoidRadius) * AP_STEER_STRENGTH;
        return directAngle + steerDir * steerAmount;
      }
      return directAngle;
    }

    // Each class's ROT_SPEED (the editor advances rot by this * dt). Drives the
    // per-body rotation phase so surfaces spin at the class-authored rate.
    const PLANET_TUNING = {
      gas_giant: GAS_TUNING,
      barren: ROCK_TUNING,
      ice: ICE_TUNING,
      scorched: SCORCHED_TUNING,
      temperate: TEMPERATE_TUNING,
    };
    function bodyRotSpeed(obj) {
      let t = null;
      if (obj.type === 'planet') t = PLANET_TUNING[obj.planetType];
      else if (obj.type === 'moon') t = ROCK_TUNING;
      else if (obj.type === 'star') t = STAR_TUNING;
      else if (obj.type === 'station') t = STATION_TUNING;
      else if (obj.type === 'stargate') t = STARGATE_TUNING;
      return (t && t.ROT_SPEED) || 0;
    }

    // Compute the orbitHeading offset that points the STARBOARD flank (+X) at
    // the orbited body, from the body's actual on-screen bearing. Returns null
    // if there's no orbit body or it's behind the camera (caller holds last).
    // Math verified empirically: a flank's screen-dir = 180° - Hdeg (H = drawn
    // heading); aiming -X at bearing B gives oh = (180-B) + shipHeadingDeg -
    // viewYawDeg, so +X (the opposite flank, the one Mac wants on the body) is
    // that + 180°. + the orbitHeading slider as a fine trim on top.
    function computeStarboardLockHeading() {
      if (!orbiting || !orbitTargetId) return null;
      const o = worldObjects.find((x) => x.id === orbitTargetId);
      if (!o) return null;
      const cosA = Math.cos(viewYaw),
        sinA = Math.sin(viewYaw);
      const dx = o.x - S.worldX,
        dy = o.y - S.worldY;
      const vx = dx * sinA - dy * cosA;
      const vy = dx * cosA + dy * sinA;
      if (vy < 0.3) return null; // body behind camera — hold last lock
      const vpY = H * 0.28;
      const bodyScreenX = W / 2 + (vx / vy) * W * 0.45;
      const bodyScreenY = vpY + (H * 0.35) / vy;
      const B = Math.atan2(H * TUNING.SHIP_Y_FRAC - bodyScreenY, bodyScreenX - W / 2); // screen-up +
      // +X faces the body: the -X aim (π - B + shipHeading - viewYaw) plus π.
      return Math.PI - B + shipHeading - viewYaw + Math.PI;
    }

    function render() {
      // During traversal the camera faces the body being travelled to, so the
      // destination planet stays the focus. It keeps facing through the orbit-
      // entry blend (orbitSizeBlend easing in) so the view doesn't snap from
      // target-facing to absolute viewYaw the instant orbit engages. In settled
      // orbit / idle it uses viewYaw (orbit drag).
      let travelFocusAngle = null;
      const focusId = autopilot ? lockedTargetId : orbiting ? orbitTargetId : null;
      if (focusId && (!orbiting || orbitSizeBlend < 0.999)) {
        const t = worldObjects.find((o) => o.id === focusId);
        if (t) travelFocusAngle = Math.atan2(t.y - S.worldY, t.x - S.worldX);
      }
      const camX = S.worldX,
        camY = S.worldY,
        camAngle = travelFocusAngle != null ? travelFocusAngle : viewYaw;
      currentCamAngle = camAngle;
      const cosA = Math.cos(camAngle),
        sinA = Math.sin(camAngle);
      const vpY = H * 0.28; // vanishing point
      // STARBOARD LOCK: keep the starboard flank (+X) on the orbited body. Recompute each
      // frame (the projection warps the bearing, so it can't be a constant);
      // when the body is behind the camera computeStarboardLockHeading returns null
      // and we hold the last value (body off-screen anyway).
      if (orbiting) {
        const pl = computeStarboardLockHeading();
        if (pl != null) starboardLockHeading = pl;
      } else {
        starboardLockHeading = null;
      }
      if (prevCamX === null) {
        prevCamX = camX;
        prevCamY = camY;
        prevCamAngle = camAngle;
      }

      ctx.fillStyle = '#06080c';
      ctx.fillRect(0, 0, W, H);

      // Screen shake REMOVED (Mac). The warp 'enter' scale-down stays (it's the
      // gate transition, not a rumble).
      const wv = self._fns ? self._fns.warpVisual() : null;
      lastShake = 0;
      ctx.save();
      if (wv && wv.kind === 'enter') {
        // pull the whole scene toward screen centre as it shrinks away into the gate
        const s = 1 - wv.k * 0.85;
        ctx.translate(W / 2, H / 2);
        ctx.scale(s, s);
        ctx.translate(-W / 2, -H / 2);
      }

      // ── Galaxy sky: nebula reflecting this system's galaxy + its neighbouring
      // systems as stars. Pans only a SMALL fraction of heading (SKY_PARALLAX)
      // so the distant sky drifts subtly as you turn rather than whipping past. ──
      if (skyPano) {
        drawPanoramaSlice(ctx, skyPano, -camAngle, W, H);
      }

      // ── Near-field dust: parallax motes that streak along their real screen-motion
      // vector (radial cruising, lateral turning/flanking) so the WORLD carries the
      // speed + flank read; a near fraction are shaded debris chunks (hero detail). ──
      const CELL = 5,
        DUST_PER_CELL = 3,
        GRID_RANGE = 8;
      const time = Date.now() / 1000; // dust twinkle phase
      const cellX = Math.floor(camX / CELL),
        cellY = Math.floor(camY / CELL);
      const pCos = Math.cos(prevCamAngle),
        pSin = Math.sin(prevCamAngle);
      const projDust = (px, py, pz, cxw, cyw, cc, ss) => {
        const ddx = px - cxw,
          ddy = py - cyw;
        const vx = ddx * ss - ddy * cc;
        const vy = ddx * cc + ddy * ss;
        if (vy < 0.3) return null;
        return {
          x: W / 2 + (vx / vy) * W * 0.45,
          y: vpY + (H * 0.35) / vy + (pz / vy) * H * 0.25,
          vy,
        };
      };
      for (let cy = cellY - GRID_RANGE; cy <= cellY + GRID_RANGE; cy++) {
        for (let cx = cellX - GRID_RANGE; cx <= cellX + GRID_RANGE; cx++) {
          for (let i = 0; i < DUST_PER_CELL; i++) {
            const px = (cx + cellHash(cx, cy, i * 4)) * CELL;
            const py = (cy + cellHash(cx, cy, i * 4 + 1)) * CELL;
            const pz = (cellHash(cx, cy, i * 4 + 2) - 0.5) * TUNING.FIELD_Z;
            const now = projDust(px, py, pz, camX, camY, cosA, sinA);
            if (!now || now.vy > 10) continue;
            if (now.x < -4 || now.x > W + 4 || now.y < -4 || now.y > H * 0.8) continue;
            const vy = now.vy;
            const bBase = 100 + cellHash(cx, cy, i * 4 + 7) * 155;
            const tw = 0.78 + 0.22 * Math.sin(time * (1 + cellHash(cx, cy, i * 4 + 5) * 2) + px);
            const b = Math.min(255, Math.floor(bBase * Math.min(1, 1.5 / vy) * tw));
            if (b < 15) continue;
            const tint = cellHash(cx, cy, i * 4 + 9) < 0.12; // warm/ice fleck
            const col = (k) => {
              k = Math.max(0, Math.min(255, Math.floor(k)));
              return tint
                ? `rgb(${k},${Math.floor(k * 0.82)},${Math.floor(k * 0.55)})`
                : `rgb(${Math.floor(k * 0.8)},${Math.floor(k * 0.9)},${k})`;
            };
            const ix = Math.floor(now.x),
              iy = Math.floor(now.y);
            // Motion-blur streak along the screen-motion vector.
            const prev = projDust(px, py, pz, prevCamX, prevCamY, pCos, pSin);
            if (prev) {
              const mvx = now.x - prev.x,
                mvy = now.y - prev.y;
              const mlen = Math.hypot(mvx, mvy);
              const sl = Math.min(20, mlen * TUNING.STREAK);
              if (sl >= 1) {
                const ux = mvx / mlen,
                  uy = mvy / mlen;
                const steps = Math.round(sl);
                for (let ts = steps; ts >= 1; ts--) {
                  ctx.fillStyle = col(b * (1 - (ts / steps) * 0.7));
                  ctx.fillRect(Math.floor(now.x - ux * ts), Math.floor(now.y - uy * ts), 1, 1);
                }
              }
            }
            // Head: a crafted shaded debris chunk for a near fraction, else a speck.
            const chunk = vy < 4.5 && cellHash(cx, cy, i * 4 + 11) < 0.16;
            if (chunk) {
              ctx.fillStyle = col(b * 0.45); // shadow side
              ctx.fillRect(ix, iy + 1, 2, 1);
              ctx.fillRect(ix + 1, iy, 1, 1);
              ctx.fillStyle = col(b); // body
              ctx.fillRect(ix, iy, 1, 1);
              ctx.fillStyle = col(b + 50); // lit corner glint
              ctx.fillRect(ix, iy, 1, 1);
              if (vy < 2.2) {
                ctx.fillStyle = col(b * 0.7);
                ctx.fillRect(ix - 1, iy, 1, 1);
              }
            } else {
              const sz = vy < 3 ? 2 : 1;
              ctx.fillStyle = col(b);
              ctx.fillRect(ix, iy, sz, sz);
              if (vy < 3.5) {
                ctx.fillStyle = col(b * 0.5);
                ctx.fillRect(ix, iy - 1, 1, 1);
              }
            }
          }
        }
      }

      // ── Orbit lines (projected) ──
      const orbitLines = [];
      for (const p of system.planets) {
        orbitLines.push({ cx: system.center.x, cy: system.center.y, radius: p.orbitRadius });
        if (p.moon) {
          const pObj = worldObjects.find((o) => o.id === p.id);
          if (pObj) orbitLines.push({ cx: pObj.x, cy: pObj.y, radius: p.moon.orbitRadius });
        }
      }
      // stargate sits at a fixed point (doesn't orbit), but draw the ring it
      // rests on so it reads like the other bodies on the map.
      if (system.stargate) {
        const dx = system.stargate.x - system.center.x;
        const dy = system.stargate.y - system.center.y;
        orbitLines.push({
          cx: system.center.x,
          cy: system.center.y,
          radius: Math.hypot(dx, dy),
        });
      }
      ctx.strokeStyle = 'rgba(232, 228, 216, 0.04)';
      ctx.lineWidth = 1;
      for (const orbit of orbitLines) {
        const ocx = orbit.cx - camX,
          ocy = orbit.cy - camY;
        ctx.beginPath();
        let started = false;
        for (let a = 0; a < Math.PI * 2; a += 0.1) {
          const px = ocx + Math.cos(a) * orbit.radius;
          const py = ocy + Math.sin(a) * orbit.radius;
          const vx = px * sinA - py * cosA;
          const vy = px * cosA + py * sinA;
          if (vy < 0.5) {
            started = false;
            continue;
          }
          const sxp = W / 2 + (vx / vy) * W * 0.45;
          const syp = vpY + (H * 0.35) / vy;
          if (!started) {
            ctx.moveTo(sxp, syp);
            started = true;
          } else ctx.lineTo(sxp, syp);
        }
        ctx.stroke();
      }

      // ── World objects (projected, far-to-near). Real sprites, live-rendered ──
      // Size from scale.js TRUE radius (sqrt-compressed), not the old flat
      // obj.size, so a gas giant dwarfs a moon and the star dwarfs all — the
      // editor's physical ordering. Station/gate are tiny in real metres; floor
      // them so they stay visible & dockable.
      const projected = [];
      for (const obj of worldObjects) {
        const dx = obj.x - camX,
          dy = obj.y - camY;
        const vx = dx * sinA - dy * cosA;
        const vy = dx * cosA + dy * sinA;
        if (vy < 0.3) continue;
        const screenX = W / 2 + (vx / vy) * W * 0.45;
        const screenY = vpY + (H * 0.35) / vy;
        // visual radius from scale.js (shared with collision — see bodyWorldRadius)
        const worldR = bodyWorldRadius(obj);
        // SIZE DEPTH: position uses perspective vy (so bodies fan out across the
        // screen with the view), but the drawn SIZE uses the TRUE ship→body
        // distance — NOT vy — so a body does not shrink/grow/morph when you only
        // rotate the camera (vy swings with camAngle; distance is constant).
        // Approaching a body still grows it, because true distance shrinks as you
        // fly in. Applies to every body in flight and orbit alike.
        const sizeDepth = Math.max(0.3, Math.hypot(dx, dy));
        // perspective: world radius -> screen px (same 1/depth law as positions)
        const drawSize = Math.max(1, Math.round(((worldR * 2) / sizeDepth) * W * 0.45 * 0.5));
        // cull by the body's full EXTENT, not its centre — a big near body whose
        // centre sits low still fills the upper screen and must be drawn.
        if (screenX + drawSize < 0 || screenX - drawSize > W) continue;
        if (screenY + drawSize < 0 || screenY - drawSize > H) continue;
        projected.push({ obj, screenX, screenY, drawSize, vy });
      }
      projected.sort((a, b) => b.vy - a.vy);
      // Project the STAR's position independently of the cull, so bodies stay
      // lit from the star even when the star itself is off-screen/behind the
      // camera (otherwise lighting would snap to default as you fly past it).
      let starScreen = null;
      if (system.center) {
        const sdx = system.center.x - camX,
          sdy = system.center.y - camY;
        const svx = sdx * sinA - sdy * cosA;
        const svy = sdx * cosA + sdy * sinA;
        // use a small epsilon so a star directly behind still gives a stable dir
        const sv = Math.abs(svy) < 0.05 ? (svy < 0 ? -0.05 : 0.05) : svy;
        starScreen = { x: W / 2 + (svx / sv) * W * 0.45, y: vpY + (H * 0.35) / sv };
      }
      for (const p of projected) {
        const { obj, screenX, screenY, drawSize } = p;
        const [r, g, b] = obj.color || [200, 200, 200];

        // asteroids: tiny speck (renderer is overkill at this size)
        if (obj.type === 'asteroid') {
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(Math.floor(screenX), Math.floor(screenY), 1, 1);
          continue;
        }

        // light angle = on-screen direction from this body toward the star
        // (degrees, +x right / +y down — the disc convention in renderLitBody)
        let lightAngle = null;
        if (starScreen && obj.type !== 'star') {
          lightAngle = (Math.atan2(starScreen.y - screenY, starScreen.x - screenX) * 180) / Math.PI;
        }

        // PERF: renderBody procedurally re-renders a body's surface every call,
        // and the shared output canvas is overwritten on the next call. Bodies
        // spin slowly (ROT_SPEED 0.1–0.6), so re-rendering 60×/s is wasted work.
        // Cache each body's frame in its OWN canvas and only re-render when its
        // spec changes at a fine, visually-lossless quantum (rotation+light to
        // ~0.02 rad). Fast spinners (neutron star) still re-render often; slow
        // ones reuse their frame across many display frames. Output is identical.
        const spec = bodySpec(obj, lightAngle);
        const Q = 0.02;
        const cacheKey =
          `${spec.type}|${spec.planetType || spec.classId || ''}|${spec.seed}` +
          `|${Math.round((spec.rotation || 0) / Q)}` +
          `|${spec.lightAngle == null ? 'n' : Math.round(spec.lightAngle / 1.5)}`;
        let cached = bodyCache.get(obj.id);
        if (!cached || cached.key !== cacheKey) {
          const r0 = renderBody(spec);
          if (!r0 || !r0.canvas) {
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.beginPath();
            ctx.arc(screenX, screenY, Math.max(1, drawSize / 2), 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          // copy the shared render canvas into this body's own cache canvas
          const N = r0.canvas.width;
          if (!cached) {
            const cv = document.createElement('canvas');
            cached = { key: '', canvas: cv, ctx: cv.getContext('2d'), N: 0 };
            bodyCache.set(obj.id, cached);
          }
          if (cached.N !== N) {
            cached.canvas.width = N;
            cached.canvas.height = N;
            cached.N = N;
          }
          cached.ctx.clearRect(0, 0, N, N);
          cached.ctx.drawImage(r0.canvas, 0, 0);
          cached.key = cacheKey;
        }
        const res = { canvas: cached.canvas };

        if (obj.type === 'star') {
          const grad = ctx.createRadialGradient(
            screenX,
            screenY,
            drawSize * 0.3,
            screenX,
            screenY,
            drawSize * 1.1,
          );
          grad.addColorStop(0, `rgba(${r},${g},${b},0.5)`);
          grad.addColorStop(0.5, `rgba(${r},${g},${b},0.2)`);
          grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
          ctx.fillStyle = grad;
          ctx.fillRect(
            screenX - drawSize * 1.2,
            screenY - drawSize * 1.2,
            drawSize * 2.4,
            drawSize * 2.4,
          );
        }

        const d = Math.max(2, drawSize);
        ctx.drawImage(res.canvas, Math.round(screenX - d / 2), Math.round(screenY - d / 2), d, d);
      }

      drawTargetMarker(camX, camY, cosA, sinA, vpY);
      drawShip((Date.now() / 640) % 1);
      if (mode === 'combat') drawCombat();
      ctx.restore(); // end speed-rumble transform
      prevCamX = camX;
      prevCamY = camY;
      prevCamAngle = camAngle;
      drawHud();
      // Warp white-out: the screen blooms to white as the ship enters the gate; the
      // map transition fires at full white, so the galaxy-expand emerges from it.
      if (wv && wv.flash > 0) {
        ctx.save();
        ctx.globalAlpha = wv.flash;
        ctx.fillStyle = '#dff1ff';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    // ── Locked-target guidance (slice 2) ──
    // The body plotted on the system map (lockedTargetId) gets an on-screen
    // reticle when it's in view, or an edge chevron pointing toward it when it's
    // off-screen / behind. Distance + steer cue go in the HUD. The body orbits,
    // so it's looked up live in worldObjects each frame.
    function lockedTargetInfo() {
      if (!lockedTargetId) return null;
      const t = worldObjects.find((o) => o.id === lockedTargetId);
      if (!t) return null;
      return t;
    }
    function drawTargetMarker(camX, camY, cosA, sinA, vpY) {
      const t = lockedTargetInfo();
      if (!t) return;
      const dx = t.x - camX,
        dy = t.y - camY;
      const vx = dx * sinA - dy * cosA;
      const vy = dx * cosA + dy * sinA;
      const inFront = vy > 0.3;

      // true projected screen point when in front; for behind, fall to a bottom
      // edge position on the side the target lies (vx sign).
      let tx, ty;
      if (inFront) {
        tx = W / 2 + (vx / vy) * (W * 0.45);
        ty = vpY + (H * 0.35) / vy;
      } else {
        tx = vx >= 0 ? W : 0;
        ty = H * 0.8;
      }
      const margin = 16;
      const onScreen = inFront && tx >= margin && tx <= W - margin && ty >= margin && ty <= H * 0.8;
      const cx = Math.max(margin, Math.min(W - margin, tx));
      const cy = Math.max(margin, Math.min(H * 0.8, ty));
      const col = '#7df2c0'; // nav green

      if (onScreen) {
        // corner-bracket reticle around the target
        const r = 9;
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        const corner = (ox, oy, dxs, dys) => {
          ctx.beginPath();
          ctx.moveTo(cx + ox, cy + oy + dys);
          ctx.lineTo(cx + ox, cy + oy);
          ctx.lineTo(cx + ox + dxs, cy + oy);
          ctx.stroke();
        };
        corner(-r, -r, 4, 4);
        corner(r, -r, -4, 4);
        corner(-r, r, 4, -4);
        corner(r, r, -4, -4);
      } else {
        // chevron at the clamped edge, pointing toward the true target point
        const ang = Math.atan2(ty - H * 0.42, tx - W / 2);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-5, -5);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // ── Ship combat layer (ported 1:1 from the Ship Tuner) ──
    // Screen positions of the deployed weapon pods, in the ship's local frame.
    function playerHardpoints(sx, sy, rot) {
      const sc = TUNING.SHIP_SCALE;
      const c = Math.cos(rot),
        s = Math.sin(rot);
      return shipHardpoints.map((e) => {
        const lx = e.cgx * sc,
          ly = e.cgy * sc;
        return { x: sx + lx * c - ly * s, y: sy + lx * s + ly * c };
      });
    }
    function spawnTarget(i) {
      const ahead = 50 + Math.random() * 60;
      const lateral = (Math.random() - 0.5) * 26;
      const ca = Math.cos(S.angle),
        sa = Math.sin(S.angle);
      const eg = generateShipGrids(randomShipSpec((Math.random() * 1e9) | 0), {});
      targets[i] = {
        wx: S.worldX + ca * ahead - sa * lateral,
        wy: S.worldY + sa * ahead + ca * lateral,
        ship: { spec: eg.spec, front: eg.front, side: eg.side, rear: eg.rear },
      };
    }
    function initTargets() {
      targets = [];
      const n = Math.round(TUNING.TARGET_COUNT);
      for (let i = 0; i < n; i++) spawnTarget(i);
      activeTarget = -1;
      engaged = false;
      shots = [];
      enemyShots = [];
      hits = 0;
      hitFlash = 0;
      flankAngle = 0;
      range = TUNING.DUEL_START_RANGE;
      enemyShip = null;
      engaging = false;
      engageBlend = 0;
    }
    function targetMetric(t) {
      const ca = Math.cos(S.angle),
        sa = Math.sin(S.angle);
      const ddx = t.wx - S.worldX,
        ddy = t.wy - S.worldY;
      const vx = ddx * sa - ddy * ca;
      const vy = ddx * ca + ddy * sa;
      return { range: Math.hypot(ddx, ddy), bearing: Math.atan2(vx, vy), vy };
    }
    function pickNearestFront() {
      let best = -1,
        bestR = Infinity;
      for (let i = 0; i < targets.length; i++) {
        const m = targetMetric(targets[i]);
        if (m.vy > 0 && m.range < bestR) {
          bestR = m.range;
          best = i;
        }
      }
      return best;
    }
    function angleLerp(a, b, t) {
      const d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      return a + d * t;
    }
    // INSTANT engage (used when switching targets mid-duel).
    function startDuel() {
      const t = targets[activeTarget];
      if (!t) return;
      anchorX = t.wx;
      anchorY = t.wy;
      S.angle = Math.atan2(anchorY - S.worldY, anchorX - S.worldX);
      S.turnRate = 0;
      S.angVel = 0;
      prevCamX = null; // heading snaps on target switch; skip the streak one frame
      engaging = false;
      engaged = true;
      enemyShots = [];
      enemyFireTimer = 0;
      flankAngle = 0;
      range = TUNING.DUEL_START_RANGE;
      orbitBase = Math.atan2(S.worldY - anchorY, S.worldX - anchorX);
      enemyShip = t.ship;
      if (S.speedState < 1) S.speedState = 1;
    }
    // SMOOTH engage (the approach path).
    function beginEngage() {
      const t = targets[activeTarget];
      if (!t) return;
      anchorX = t.wx;
      anchorY = t.wy;
      orbitBase = Math.atan2(S.worldY - anchorY, S.worldX - anchorX);
      engageFromRange = Math.hypot(S.worldX - anchorX, S.worldY - anchorY);
      engageFromAngle = S.angle;
      const p = projTarget(t);
      engageFromSX = p ? p.x : W / 2;
      engageFromSY = p ? p.y : H * TUNING.ENEMY_Y_FRAC;
      if (S.speedState < 1) S.speedState = 1;
      flankAngle = 0;
      enemyShip = t.ship;
      engaging = true;
      engageBlend = 0;
    }
    function finishEngage() {
      engaging = false;
      engaged = true;
      engageBlend = 0;
      range = TUNING.DUEL_START_RANGE;
      flankAngle = 0;
      enemyShots = [];
      enemyFireTimer = 0;
    }
    function switchTarget() {
      if (!targets.length) return;
      for (let k = 1; k <= targets.length; k++) {
        const idx = (activeTarget + k + targets.length) % targets.length;
        if (idx === activeTarget) continue;
        if (engaged || engaging || targetMetric(targets[idx]).vy > 0) {
          activeTarget = idx;
          if (engaged) startDuel();
          else if (engaging) beginEngage();
          return;
        }
      }
    }
    function combatStep(dt) {
      if (!targets.length) initTargets();
      for (let i = 0; i < targets.length; i++) {
        if ((engaged || engaging) && i === activeTarget) continue;
        const m = targetMetric(targets[i]);
        if (m.vy < -8 || m.range > 180) spawnTarget(i);
      }
      if (!engaged && !engaging) {
        if (activeTarget < 0 || activeTarget >= targets.length) activeTarget = pickNearestFront();
        if (activeTarget >= 0 && targetMetric(targets[activeTarget]).range < TUNING.ENGAGE_RANGE) {
          beginEngage();
        }
      }
      if (activeTarget < 0) {
        engaged = false;
        engaging = false;
      }

      if (engaging && activeTarget >= 0) {
        // EASE-IN: dolly the camera in along the approach radial, ease the heading onto
        // the enemy. World streams toward the anchor so dust + plume keep flowing.
        S.speedState = 1;
        engageBlend = Math.min(1, engageBlend + dt / TUNING.ENGAGE_BLEND_MS);
        const e = engageBlend;
        const eased = e * e * (3 - 2 * e);
        range = engageFromRange + (TUNING.DUEL_START_RANGE - engageFromRange) * eased;
        S.worldX = anchorX + Math.cos(orbitBase) * range;
        S.worldY = anchorY + Math.sin(orbitBase) * range;
        const faceAngle = Math.atan2(anchorY - S.worldY, anchorX - S.worldX);
        S.angle = angleLerp(engageFromAngle, faceAngle, eased);
        S.turnRate = 0;
        S.angVel = 0;
        const leanTarget = joy.active ? joy.inputX : 0;
        S.combatLean += (leanTarget - S.combatLean) * 0.15;
        if (engageBlend >= 1) finishEngage();
      } else if (engaged && activeTarget >= 0) {
        S.speedState = 1;
        range = TUNING.DUEL_START_RANGE;
        if (combatMode === 'duel') {
          // FLANK DUEL: camera orbits the enemy's world anchor; flank sweeps it around
          // (stars + dust pan), enemy stays screen-anchored (facing front/side/rear).
          const lat = joy.active ? joy.inputX : 0;
          const flankInput = Math.abs(lat) < TUNING.FLANK_DEADZONE ? 0 : lat;
          S.combatLean += (lat - S.combatLean) * 0.15;
          flankAngle += (flankInput * TUNING.FLANK_RATE * dt) / 1000;
          flankAngle = ((flankAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          const orbitAngle = orbitBase + flankAngle;
          S.worldX = anchorX + Math.cos(orbitAngle) * range;
          S.worldY = anchorY + Math.sin(orbitAngle) * range;
          S.angle = Math.atan2(anchorY - S.worldY, anchorX - S.worldX);
        } else {
          // LANE: fixed lane, NO rotation. Camera parked; left/right is pure strafe in
          // the lane (ship slides via shipOffX), enemy framed dead ahead.
          flankAngle = 0;
        }
        S.turnRate = 0;
        S.angVel = 0;
        const ex = W / 2,
          ey = H * TUNING.ENEMY_Y_FRAC;
        const sx = W / 2 + S.shipOffX,
          sy = H * TUNING.SHIP_Y_FRAC + S.shipOffY;
        fireTimer += dt;
        const iv = 1000 / Math.max(1, TUNING.FIRE_RATE);
        while (fireTimer >= iv) {
          fireTimer -= iv;
          if (deploy > 0.5) {
            const n = shipHardpoints.length;
            if (n > 0) for (let hp = 0; hp < n; hp++) shots.push({ hp, p: 0 });
            else shots.push({ hp: -1, p: 0 });
          }
        }
        enemyFireTimer += dt;
        const eiv = 1000 / Math.max(0.5, TUNING.ENEMY_FIRE_RATE);
        while (enemyFireTimer >= eiv) {
          enemyFireTimer -= eiv;
          const bx = sx - ex,
            by = sy - ey,
            bd = Math.hypot(bx, by) || 1;
          enemyShots.push({
            x: ex,
            y: ey,
            vx: (bx / bd) * TUNING.BULLET_SPEED,
            vy: (by / bd) * TUNING.BULLET_SPEED,
            life: 4000,
          });
        }
        for (const eb of enemyShots) {
          eb.x += (eb.vx * dt) / 1000;
          eb.y += (eb.vy * dt) / 1000;
          eb.life -= dt;
          if (Math.hypot(eb.x - sx, eb.y - sy) < TUNING.HIT_RADIUS) {
            eb.life = 0;
            hits++;
            hitFlash = 180;
          }
        }
        enemyShots = enemyShots.filter((eb) => eb.life > 0);
      } else {
        fireTimer = 0;
        enemyFireTimer = 0;
        enemyShots = [];
        S.combatLean *= 0.85;
      }
      deployTarget = engaged || engaging ? 1 : 0;
      for (const sh of shots) sh.p += dt / Math.max(30, TUNING.PULSE_TRAVEL_MS);
      shots = shots.filter((sh) => sh.p < 1.25);
      if (hitFlash > 0) hitFlash -= dt;
    }
    // Project a world target to screen using the PROTOTYPE's camera (same vpY/depth/FOV
    // as the bodies + dust) so enemies share the horizon with the planets.
    function projTarget(t) {
      const ca = Math.cos(S.angle),
        sa = Math.sin(S.angle);
      const ddx = t.wx - S.worldX,
        ddy = t.wy - S.worldY;
      const vx = ddx * sa - ddy * ca,
        vy = ddx * ca + ddy * sa;
      if (vy < 0.3) return null;
      return {
        x: W / 2 + (vx / vy) * W * 0.45,
        y: H * 0.28 + (H * 0.35) / vy,
        vy,
      };
    }
    function drawBracket(x, y, r) {
      const a = Math.max(2, Math.round(r * 0.5));
      for (const [gx, gy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(x + gx * r, y + gy * r - gy * a);
        ctx.lineTo(x + gx * r, y + gy * r);
        ctx.lineTo(x + gx * r - gx * a, y + gy * r);
        ctx.stroke();
      }
    }
    function drawEnemyShip(grid, x, y, sc, mirror) {
      paintGridInto(enemyOff, enemyOffCtx, grid);
      const ew = grid.width * sc,
        eh = grid.height * sc;
      ctx.save();
      ctx.translate(x, y);
      if (mirror) ctx.scale(-1, 1);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(enemyOff, -ew / 2, -eh / 2, ew, eh);
      ctx.restore();
      return eh;
    }
    // A pulse bolt: a streak of pulsar energy travelling origin->target, coloured from
    // the ship's engine glow ramp (ramp[4] hot core -> ramp[1] glow).
    function drawPulseBolt(ox, oy, tx, ty, p, ramp) {
      const dx = tx - ox,
        dy = ty - oy;
      const dl = Math.hypot(dx, dy) || 1;
      const ux = dx / dl,
        uy = dy / dl;
      if (p < 1) {
        const pp = Math.min(1, p);
        const hx = ox + dx * pp,
          hy = oy + dy * pp;
        const len = Math.min(TUNING.PULSE_LEN, dl * pp + 2);
        const bx = hx - ux * len,
          by = hy - uy * len;
        const fl = 0.7 + 0.3 * Math.sin(Date.now() / 32 + p * 22);
        ctx.lineCap = 'round';
        const beam = (col, wpx, a) => {
          ctx.globalAlpha = a;
          ctx.strokeStyle = col;
          ctx.lineWidth = wpx;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(hx, hy);
          ctx.stroke();
        };
        beam(ramp[1], 5, 0.22 * fl);
        beam(ramp[2], 3, 0.55 * fl);
        beam(ramp[3], 2, 0.92);
        beam(ramp[4], 1, 1);
        ctx.fillStyle = ramp[4];
        for (let k = 1; k <= 3; k++) {
          const f = k / 4;
          ctx.fillRect(Math.round(hx - ux * len * f) - 1, Math.round(hy - uy * len * f) - 1, 2, 2);
        }
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = ramp[3];
        ctx.fillRect(Math.round(hx) - 2, Math.round(hy) - 2, 5, 5);
        ctx.globalAlpha = 1;
        ctx.fillStyle = ramp[4];
        ctx.fillRect(Math.round(hx) - 1, Math.round(hy) - 1, 3, 3);
        ctx.lineCap = 'butt';
      } else {
        const k = Math.max(0, 1 - (p - 1) / 0.25);
        const r = 3 + (1 - k) * 7;
        ctx.globalAlpha = 0.7 * k;
        ctx.strokeStyle = ramp[3];
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = k;
        ctx.fillStyle = ramp[4];
        ctx.fillRect(Math.round(tx) - 1, Math.round(ty) - 1, 3, 3);
      }
      ctx.globalAlpha = 1;
    }
    function drawCombat() {
      if (!targets.length) return;
      const sx = W / 2 + S.shipOffX,
        sy = H * TUNING.SHIP_Y_FRAC + S.shipOffY;
      if (hitFlash > 0) {
        ctx.fillStyle = `rgba(255,80,60,${Math.min(0.35, (hitFlash / 180) * 0.35)})`;
        ctx.fillRect(0, 0, W, H);
      }
      if ((engaged || engaging) && enemyShip) {
        const anchorSX = W / 2,
          anchorSY = H * TUNING.ENEMY_Y_FRAC;
        let ex,
          ey,
          grid,
          mirror = false,
          sc;
        if (engaging) {
          const e = engageBlend;
          const eased = e * e * (3 - 2 * e);
          ex = engageFromSX + (anchorSX - engageFromSX) * eased;
          ey = engageFromSY + (anchorSY - engageFromSY) * eased;
          grid = enemyShip.front;
          sc = clmp(
            TUNING.ENEMY_SCALE_REF / range,
            TUNING.APPROACH_SCALE_MIN,
            TUNING.ENEMY_SCALE_MAX,
          );
        } else {
          ex = anchorSX;
          ey = anchorSY;
          const fa = Math.abs(flankAngle);
          if (fa < TUNING.FRONT_ARC) grid = enemyShip.front;
          else if (fa > Math.PI - TUNING.REAR_ARC) grid = enemyShip.rear;
          else {
            grid = enemyShip.side;
            mirror = flankAngle < 0;
          }
          sc = clmp(TUNING.ENEMY_SCALE_REF / range, TUNING.ENEMY_SCALE_MIN, TUNING.ENEMY_SCALE_MAX);
        }
        const eh = drawEnemyShip(grid, ex, ey, sc, mirror);
        ctx.strokeStyle = '#ff5a4a';
        ctx.lineWidth = 1;
        drawBracket(ex, ey, Math.max(8, eh * 0.55));
        if (engaged) {
          const hps = playerHardpoints(sx, sy, S.shipRot || 0);
          const tx = ex,
            ty = ey + eh * 0.25;
          for (const sh of shots) {
            const o = sh.hp >= 0 && sh.hp < hps.length ? hps[sh.hp] : { x: sx, y: sy - 6 };
            drawPulseBolt(o.x, o.y, tx, ty, sh.p, plumeRamp);
          }
          ctx.fillStyle = '#fff';
          ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 2, 2);
          for (const eb of enemyShots) {
            ctx.fillStyle = '#ff7a4a';
            ctx.fillRect(Math.round(eb.x) - 1, Math.round(eb.y) - 1, 3, 3);
          }
        }
      } else {
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          const p = projTarget(t);
          if (!p) continue;
          if (i === activeTarget && t.ship) {
            const sc = clmp(
              TUNING.ENEMY_SCALE_REF / Math.max(1, targetMetric(t).range),
              TUNING.APPROACH_SCALE_MIN,
              TUNING.ENEMY_SCALE_MAX,
            );
            const eh = drawEnemyShip(t.ship.front, p.x, p.y, sc, false);
            ctx.strokeStyle = '#9fb6cc';
            ctx.lineWidth = 1;
            drawBracket(p.x, p.y, Math.max(6, eh * 0.55));
          } else {
            if (p.vy > TUNING.ENEMY_BLIP_CLIP) continue;
            const px = Math.round(p.x),
              py = Math.round(p.y);
            ctx.fillStyle = 'rgba(150,180,210,0.5)';
            ctx.fillRect(px - 1, py - 1, 3, 3);
          }
        }
      }
    }

    // The 3D MOTHERSHIP (src/vessel/vessel.js) replaces the 2D ship sprite.
    // It holds its own world heading (S.angle); the camera orbits around it
    // (viewYaw), so the ship's facing RELATIVE to the camera is -viewYaw — look
    // from behind and you see its stern, orbit the view and you see its flanks.
    // renderVesselInto's headingRad turns the real geometry (no smear). Anchor,
    // bank, thrust + plume are the original drawShip's.
    function ensureVesselBuf() {
      if (!vbuf || vbuf.width !== W || vbuf.height !== H) {
        vbuf = (typeof document !== 'undefined' && document.createElement('canvas')) || null;
        if (!vbuf) return false;
        vbuf.width = W;
        vbuf.height = H;
        vbctx = vbuf.getContext('2d');
        vbctx.imageSmoothingEnabled = false;
        vid = vbctx.createImageData(W, H);
        vzbuf = new Float32Array(W * H);
      }
      return !!vbuf;
    }
    function drawShip(phase) {
      void phase;
      const thrust = Math.max(0, Math.min(1, S.speed / TUNING.PULSE_SPEED));
      const sx = W / 2 + S.shipOffX;
      const sy = H * TUNING.SHIP_Y_FRAC + S.shipOffY;
      // bank from turn + lateral velocity (same inputs as the original)
      const inFlankDuel = mode === 'combat' && (engaged || engaging) && combatMode === 'duel';
      const offFrac = inFlankDuel ? S.combatLean : S.shipOffX / (W * TUNING.OFF_X);
      const turnLean = TUNING.ROTATE_RATE ? -S.turnRate / TUNING.ROTATE_RATE : 0;
      const tilt = Math.max(
        -1,
        Math.min(1, offFrac + turnLean * 0.35 + (S.shipVelX / TUNING.SHIP_MAX_VEL) * 0.3),
      );
      const rot = tilt * TUNING.SHIP_BANK;
      S.shipRot = rot;
      const exits = engineExits(sx, sy, rot);
      if (ensureVesselBuf()) {
        vid.data.fill(0);
        vzbuf.fill(0);
        renderVesselInto(
          { bctx: vbctx, id: vid, zbuf: vzbuf, BW: W, BH: H },
          {
            // The ship holds a FIXED hero orientation on screen — it is the
            // steady subject. Dragging rotates only the world camera (viewYaw)
            // BEHIND it, so you orbit the scene around a ship that doesn't spin
            // with the camera or with its own flight heading. (The Quasimorph
            // reference: the vessel is the fixed subject, the world turns.)
            // The ship turns with the CAMERA (viewYaw) so dragging shows its
            // different sides — the 3D turn-around — from a flattering hero
            // base. Its FLIGHT heading (S.angle) is deliberately excluded, so
            // it doesn't spin on its own while travelling/orbiting.
            // The hull faces its eased nav heading: the orbital tangent
            // (sideways) when orbiting, the travel direction (nose-forward)
            // when flying. S.angle eases in both, so transitions never snap.
            // + viewYaw so the ship rotates WITH the world when you drag the
            // camera (stays fixed relative to its surroundings — decoupled).
            // world atan2 increases clockwise (screen-Y down); the model's
            // headingRad rotates counter-clockwise — so negate shipHeading to
            // make the hull turn the SAME way as its travel. The +π in flight
            // points the NOSE (+Y) along the travel direction: at headingRad 0
            // the model's nose faces DOWN-screen, so without the offset the ship
            // flew stern/booster-first. Orbit uses the empirically-calibrated
            // starboard lock instead (no π — it's measured against the render).
            // In orbit, the starboard flank is locked on the body via
            // starboardLockHeading; the orbitHeading slider adds trim. In flight
            // the nose points forward IN THE VIEW: the camera faces the target
            // (camAngle), so the ship is drawn relative to camAngle, not the
            // absolute frame — otherwise, when the travel heading diverges from
            // the straight-line-to-target (skirting a bound, or at departure),
            // the ship looked sideways. shipHeading − camAngle is the bank.
            // Heading eases from the flight pose (nose forward in view) into the
            // orbit pose (starboard flank locked on the body) across entry, via
            // orbitSizeBlend (0 flight → 1 orbit, ~0.5s). Shortest-arc lerp so it
            // rotates the short way; no hard snap when orbit engages.
            headingRad: (() => {
              const flightH = -shipHeading + orbitHeading + currentCamAngle + Math.PI;
              if (starboardLockHeading == null || orbitSizeBlend < 0.001) return flightH;
              const orbitH = -shipHeading + starboardLockHeading + orbitHeading + viewYaw;
              const dd = ((orbitH - flightH + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
              return flightH + dd * orbitSizeBlend;
            })(),
            yawRad: 0,
            pitchRad: 0.26, // orbit camera pitch (hero 3/4)
            scale: TUNING.SHIP_SCALE * 0.5 * viewZoom,
            sunAngleDeg: 50,
            cx: sx,
            cy: sy,
          },
          Date.now() / 1000,
          thrust,
        );
        if (Math.abs(rot) < 0.001) {
          ctx.drawImage(vbuf, 0, 0);
        } else {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(rot);
          ctx.translate(-sx, -sy);
          ctx.drawImage(vbuf, 0, 0);
          ctx.restore();
        }
      }
      drawPlume(frameDt, exits, rot, thrust, S.shipVelX);
    }

    // the original procedural-ship draw, preserved (combat/reference; no longer
    // the player craft). eslint-disable for the now-unused phase shadow.
    // eslint-disable-next-line no-unused-vars
    function drawProceduralShip(phase) {
      const thrust = Math.max(0, Math.min(1, S.speed / TUNING.PULSE_SPEED));
      const grids = generateShipGrids(spec, {
        phase,
        thrust,
        rcs: currentRcs(),
        deploy, // hardpoints deploy on engage (eased in step), stow in free flight
        damage: 0,
        dead: false,
      });
      // In orbit the ship is presented side-on (banked alongside the body);
      // free flight uses the chase-cam rear view.
      const g = orbiting ? grids.side : grids.rear;
      paintGrid(g);
      const sx = W / 2 + S.shipOffX;
      const sy = H * TUNING.SHIP_Y_FRAC + S.shipOffY;
      // Bank: in a flank duel the lateral input flanks (ship banks from the smoothed
      // lean); in lane / free flight the ship slides, so bank from the screen offset.
      // Turn lean comes from the turn rate (1:1 with the tuner). Plus lateral velocity.
      const inFlankDuel = mode === 'combat' && (engaged || engaging) && combatMode === 'duel';
      const offFrac = inFlankDuel ? S.combatLean : S.shipOffX / (W * TUNING.OFF_X);
      const turnLean = TUNING.ROTATE_RATE ? -S.turnRate / TUNING.ROTATE_RATE : 0;
      const tilt = Math.max(
        -1,
        Math.min(1, offFrac + turnLean * 0.35 + (S.shipVelX / TUNING.SHIP_MAX_VEL) * 0.3),
      );
      const rot = tilt * TUNING.SHIP_BANK;
      S.shipRot = rot; // drawCombat places weapon fire on the rotated pods
      const w = g.width * TUNING.SHIP_SCALE,
        h = g.height * TUNING.SHIP_SCALE;
      const exits = engineExits(sx, sy, rot);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, -w / 2, -h / 2, w, h);
      ctx.restore();
      drawPlume(frameDt, exits, rot, thrust, S.shipVelX);
    }

    // ── Sim step (faithful to SpaceScene.update) ──
    function step(deltaMs) {
      gameClock.update(deltaMs);
      // ease the orbit camera toward its drag/zoom targets (smooth, no snap)
      const ve = Math.min(1, deltaMs / 16.6667 / 8);
      viewYaw += (viewYawTarget - viewYaw) * ve;
      viewZoom += (viewZoomTarget - viewZoom) * ve;
      // ease the orbit body-size blend: 1 while orbiting (stable distance-based
      // size), 0 in flight (perspective 1/vy growth). ~0.5s transition.
      {
        const bt = Math.min(1, deltaMs / 16.6667 / 30);
        orbitSizeBlend += ((orbiting ? 1 : 0) - orbitSizeBlend) * bt;
      }
      // (ship heading is derived from actual velocity at the END of step — the
      // nose always points the way it's moving, in flight AND orbit.)

      // frame-independence: the easings below are per-frame fractions tuned at
      // 60fps. Normalize by the frame ratio so turn/throttle/offset feel the
      // same at 120Hz, 60Hz, or a janky 30. lerp/drag use 1-(1-k)^f (correct
      // geometric form); small accel terms scale linearly by f.
      const f = Math.min(3, deltaMs / 16.6667);
      const lerpF = (k) => 1 - Math.pow(1 - k, f);

      const inEngagement = mode === 'combat' && (engaged || engaging);
      const navLocked = inEngagement || orbiting; // orbit + duel both own worldX/Y+angle
      // Steering: heading driven by the joystick (turnRate eased toward the stick
      // target — spin-up/down weight), 1:1 with the Ship Tuner. The screen offset
      // below is pure visual lean, not the turn source. Gated during engagement
      // (combatStep owns S.angle on the orbit). Frame-normalized so weight is stable.
      if (!navLocked) {
        // Autopilot owns steering when armed: turn toward the (obstacle-avoiding)
        // steer angle using flight's OWN turnRate easing, so an auto-turn feels
        // like a manual turn. Disarms on arrival (body in orbit range) or if the
        // target is gone. A manual swipe cancels it (handled in the swipe handler).
        // Autopilot (1:1 with project-starfire's locked nav): when armed, it ONLY
        // sets the steer angle (obstacle-avoiding) toward the locked target — it does
        // NOT touch throttle and does NOT auto-stop. The player throttles manually
        // (swipe), so there's no arrival "break"; you fly into orbit range yourself.
        // A manual swipe/stick cancels it (handled in pointerDownLogic).
        let apTarget = null;
        if (autopilot && lockedTargetId) {
          apTarget = worldObjects.find((o) => o.id === lockedTargetId) || null;
          if (!apTarget) autopilot = false;
        }
        if (apTarget) {
          // AUTO-NAV: the autopilot drives throttle toward the mark and, on
          // reaching the body's orbit ring, hands off into orbit — seamless.
          const adx = apTarget.x - S.worldX,
            ady = apTarget.y - S.worldY;
          const adist = Math.hypot(adx, ady);
          const arriveR = orbitBound(bodyWorldRadius(apTarget));
          // arrival: within the ring, OR a near-miss — close (<1.6× ring) but
          // now receding (the fast 5× approach can pass just outside the ring
          // without ever stepping inside it; catch the closest approach so it
          // doesn't sail by and loop). apPrevDist tracks last frame's distance.
          const receding = apPrevDist != null && adist > apPrevDist;
          apPrevDist = adist;
          if (adist <= arriveR || (adist < arriveR * 1.6 && receding)) {
            // Seamless entry: hand off into orbit at the ship's ACTUAL current
            // position + distance — no teleport onto the ring. orbitRadius starts
            // at the real arrival distance and EASES to the body-scaled target
            // ring over the next moment (orbitRadiusTarget), so the ship slides
            // into its orbit instead of snapping. Speed isn't hard-zeroed here;
            // the orbit motion takes over from where the ship is.
            autopilot = false;
            orbiting = true;
            orbitTargetId = apTarget.id;
            apApproachSpeed = null;
            const entryAngle = Math.atan2(S.worldY - apTarget.y, S.worldX - apTarget.x);
            orbitAngle = entryAngle;
            orbitRadius = adist; // start where we ARE
            orbitRadiusTarget = orbitBound(bodyWorldRadius(apTarget)); // ease to this
            orbitOffX = Math.cos(entryAngle) * orbitRadius;
            orbitOffY = Math.sin(entryAngle) * orbitRadius;
          } else {
            // CONTINUOUS DECELERATION: scale the approach speed down with the
            // distance remaining to the orbit ring, so the ship glides in and
            // eases to near-zero right at the orbit instead of stepping cruise->
            // stop. Full speed beyond ~6× the ring; tapers to a crawl at the ring.
            const slowBand = arriveR * 6;
            const closeFrac = Math.max(0, Math.min(1, (adist - arriveR) / (slowBand - arriveR)));
            // ease-in curve so most of the slowdown happens near the body, but a
            // floor (0.35×cruise) keeps it moving enough to actually reach the
            // ring instead of stalling just outside it.
            apApproachSpeed =
              TUNING.CRUISE_SPEED * 0.35 +
              (TUNING.PULSE_SPEED - TUNING.CRUISE_SPEED * 0.35) * (closeFrac * closeFrac);
            S.speedState = 2; // speed target now comes from apApproachSpeed (set below)
            const steer = autopilotSteerAngle(apTarget);
            const d = ((steer - S.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
            // gentle turn cap for auto-nav so the swing into the travel heading
            // eases (no abrupt arrival swing); a soft per-step clamp keeps it
            // graceful.
            const AP_RATE = TUNING.ROTATE_RATE * 0.4;
            const targetRate = Math.max(-1, Math.min(1, d / AP_RATE)) * AP_RATE;
            S.turnRate +=
              (targetRate - S.turnRate) * lerpF(Math.min(0.95, TUNING.TURN_SMOOTH * 0.5));
            S.angVel = S.turnRate * deltaMs;
            S.angle += S.angVel;
          }
        } else {
          apApproachSpeed = null;
          const turnInput = joy.active ? joy.inputX : 0;
          const targetRate = -turnInput * TUNING.ROTATE_RATE;
          S.turnRate += (targetRate - S.turnRate) * lerpF(Math.min(0.95, TUNING.TURN_SMOOTH));
          S.angVel = S.turnRate * deltaMs;
          S.angle += S.angVel;
        }
      }
      // speed
      const target =
        apApproachSpeed != null
          ? apApproachSpeed
          : S.speedState === 2
            ? TUNING.PULSE_SPEED
            : S.speedState === 1
              ? TUNING.CRUISE_SPEED
              : 0;
      S.speed += (target - S.speed) * lerpF(TUNING.SPEED_LERP);
      if (Math.abs(S.speed - target) < 0.005) S.speed = target;
      // move in facing direction — gated during engagement (combatStep orbits the anchor)
      if (S.speed > 0.01 && !navLocked) {
        // auto-nav cross-system trips would be a 60s+ crawl at the base
        // manual MOVE_SCALE; give the autopilot a travel multiplier so the
        // journey is brisk. Manual flight (no autopilot) keeps the base feel.
        const moveScale = TUNING.MOVE_SCALE * (autopilot ? 5 : 1);
        S.worldX += Math.cos(S.angle) * S.speed * deltaMs * moveScale;
        S.worldY += Math.sin(S.angle) * S.speed * deltaMs * moveScale;
      }

      // orbital positions
      S.tick++;
      worldObjects = computeOrbits(system, gameClock.getElapsed()).map((o) => ({
        ...o,
        x: o.worldX,
        y: o.worldY,
      }));

      // ── Orbit mode — follow the body; ease the hull to its orbital TANGENT
      // so it sits sideways (broadside) to the body, like a ship circling.
      // The 0.06 ease means the swing from nose-forward (arrival) to sideways
      // is gradual, never abrupt. ──
      if (orbiting && orbitTargetId) {
        const orbitObj = worldObjects.find((o) => o.id === orbitTargetId);
        if (orbitObj) {
          // A REAL ORBIT: the ship circles the body. Keep the captured orbit
          // radius, and advance the orbit ANGLE over time so the ship traces a
          // circle around the planet (not parked at a fixed offset). The offset
          // is recomputed each frame from radius + advancing angle.
          if (orbitRadius == null) {
            orbitRadius = Math.hypot(orbitOffX, orbitOffY) || orbitBound(bodyWorldRadius(orbitObj));
            orbitAngle = Math.atan2(orbitOffY, orbitOffX);
          }
          // Ease the radius toward the target ring (set on entry) so the ship
          // slides smoothly into its orbit instead of snapping to the radius.
          if (orbitRadiusTarget != null) {
            orbitRadius += (orbitRadiusTarget - orbitRadius) * lerpF(0.06);
            if (Math.abs(orbitRadius - orbitRadiusTarget) < 0.5) {
              orbitRadius = orbitRadiusTarget;
              orbitRadiusTarget = null;
            }
          }
          orbitAngle += ORBIT_ANG_SPEED * (deltaMs / 1000); // circle the body
          orbitOffX = Math.cos(orbitAngle) * orbitRadius;
          orbitOffY = Math.sin(orbitAngle) * orbitRadius;
          S.worldX = orbitObj.x + orbitOffX;
          S.worldY = orbitObj.y + orbitOffY;
          S.speed = 0;
          S.speedState = 0;
          S.turnRate = 0;
          S.angVel = 0;
          // ORIENTATION IN ORBIT: aim the vessel's side at the body. The ship
          // sits on the ring at bearing orbitAngle from the body, so the
          // direction TOWARD the body is orbitAngle+π. Set shipHeading to that
          // radial directly (not velocity-derived — slow orbit gives tiny
          // deltas that jitter/hitch). The ROTATE slider (orbitHeading) offsets
          // it to put the LEFT side (vs nose/right) on the body, by eye.
          shipHeading = orbitAngle + Math.PI;
          shipPrevX = S.worldX;
          shipPrevY = S.worldY;
        } else {
          // body gone (system changed) — drop orbit
          orbiting = false;
          orbitRadius = null;
          orbitRadiusTarget = null;
          orbitTargetId = null;
        }
      }

      // advance each body's surface rotation by its class ROT_SPEED (dt seconds)
      const dtSec = deltaMs / 1000;
      for (const o of worldObjects) {
        const rs = bodyRotSpeed(o);
        if (rs) bodyRot.set(o.id, (bodyRot.get(o.id) || 0) + rs * dtSec);
      }

      // collision — the ship cannot enter a body's bound. Instead of a hard
      // radial shove that kills speed (read as "ramming"), push the ship just
      // back to the surface AND deflect its motion TANGENTIALLY, so it slides
      // smoothly around the body keeping its speed. ALWAYS on (no departure
      // exemption needed — orbit radius clears the bound, and a slide can't ram).
      for (const o of worldObjects) {
        if (navLocked) break; // orbit/duel own position
        if (o.type === 'bgstar') continue;
        const cr = bodyWorldRadius(o);
        if (cr <= 0) continue;
        const dx = S.worldX - o.x,
          dy = S.worldY - o.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < cr && dist > 0) {
          const nx = dx / dist,
            ny = dy / dist; // outward normal
          // 1) place back on the surface (no penetration)
          S.worldX = o.x + nx * cr;
          S.worldY = o.y + ny * cr;
          // 2) deflect heading to the tangent on the side it's already going,
          //    so it slides around rather than stopping. Keep most of the speed.
          const tangentA = Math.atan2(ny, nx) + Math.PI / 2;
          const tangentB = Math.atan2(ny, nx) - Math.PI / 2;
          const da = ((tangentA - S.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          const db = ((tangentB - S.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          S.angle = Math.abs(da) < Math.abs(db) ? tangentA : tangentB;
          S.speed *= 0.85; // gentle scrub, not a stop
        }
      }

      // SHIP HEADING = direction of actual travel — computed AFTER collision so
      // it uses the final committed position (collision shoves earlier would
      // otherwise spin the hull erratically). Nose points the way it's moving,
      // flight and orbit alike. Ignore tiny jitter (hold heading) and large
      // single-frame jumps (a collision shove, not real travel).
      // Only in FLIGHT — orbit sets shipHeading directly (radial to the body).
      if (!orbiting) {
        const mvx = S.worldX - shipPrevX;
        const mvy = S.worldY - shipPrevY;
        const d2 = mvx * mvx + mvy * mvy;
        if (d2 > 0.01 && d2 < 10000) {
          const travel = Math.atan2(mvy, mvx);
          const dh = ((travel - shipHeading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          shipHeading += dh * Math.min(1, ve * 2);
        }
        shipPrevX = S.worldX;
        shipPrevY = S.worldY;
      }

      // nearby target (for orbit/land) — within the orbit boundary, which is a
      // consistent multiple of the body's collision radius (orbitBound), so the
      // orbit ring stays synced to collision across body sizes.
      nearbyTarget = null;
      let nearbyBest = Infinity;
      for (const o of worldObjects) {
        if (o.type === 'asteroid' || o.type === 'bgstar' || o.type === 'star') continue;
        const cr = bodyWorldRadius(o);
        if (cr <= 0) continue;
        const dx = S.worldX - o.x,
          dy = S.worldY - o.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < orbitBound(cr) && dist < nearbyBest) {
          nearbyBest = dist;
          nearbyTarget = o;
        }
      }

      // ship screen-offset physics (joystick nudge)
      const maxOffX = W * TUNING.OFF_X,
        maxOffY = H * TUNING.OFF_Y,
        shipBaseY = H * TUNING.SHIP_Y_FRAC; // must match drawShip's anchor or the floor clamp drifts
      if (joy.active) {
        // Ship tracks the stick (lateral juke + vertical dodge) in flight and in a duel;
        // only pinned to centre during the brief ease-in so that reads clean.
        const xTarget = (mode === 'combat' && engaging ? 0 : joy.inputX) * maxOffX;
        S.shipVelX += (xTarget - S.shipOffX) * TUNING.SHIP_ACCEL * f;
        S.shipVelY += (joy.inputY * maxOffY - S.shipOffY) * TUNING.SHIP_ACCEL * f;
      } else {
        S.shipVelX -= S.shipOffX * TUNING.SHIP_RETURN * f;
        S.shipVelY -= S.shipOffY * TUNING.SHIP_RETURN * f;
      }
      S.shipVelX *= Math.pow(TUNING.SHIP_DRAG, f);
      S.shipVelY *= Math.pow(TUNING.SHIP_DRAG, f);
      S.shipVelX = Math.max(-TUNING.SHIP_MAX_VEL, Math.min(TUNING.SHIP_MAX_VEL, S.shipVelX));
      S.shipVelY = Math.max(-TUNING.SHIP_MAX_VEL, Math.min(TUNING.SHIP_MAX_VEL, S.shipVelY));
      S.shipOffX += S.shipVelX * f;
      S.shipOffY += S.shipVelY * f;
      S.shipOffX = Math.max(-maxOffX, Math.min(maxOffX, S.shipOffX));
      S.shipOffY = Math.max(-maxOffY, Math.min(maxOffY, S.shipOffY));
      const lowY = H * TUNING.OFF_Y_LOW;
      if (shipBaseY + S.shipOffY > lowY) S.shipOffY = lowY - shipBaseY;

      // hardpoints ease out on engage / stow on disengage; combat sim runs last so it
      // owns the orbit camera (gated above) using the offsets resolved this frame.
      deploy += (deployTarget - deploy) * lerpF(0.12);
      if (Math.abs(deploy - deployTarget) < 0.01) deploy = deployTarget;
      if (mode === 'combat') combatStep(deltaMs);
    }

    // ── HUD (canvas-drawn pixel text — same font language as the schematic) ──
    const hud = { sys: '', stat: '', near: '', target: '' };
    function updateHud() {
      const st = S.speedState === 2 ? 'PULSE' : S.speedState === 1 ? 'CRUISE' : 'STOP';
      const hdg = Math.round(((((S.angle * 180) / Math.PI) % 360) + 360) % 360) % 360;
      hud.sys = system
        ? W < 340
          ? `${system.name}  ${system.center.class.replace('_', ' ')}`
          : `${system.name}  ${system.center.class.replace('_', ' ')}  #${seed}`
        : '';
      const orbitObjForHud =
        orbiting && orbitTargetId ? worldObjects.find((o) => o.id === orbitTargetId) : null;
      hud.stat = orbiting
        ? `ORBIT  ${orbitObjForHud ? orbitObjForHud.name || orbitTargetId : ''}`
        : `${st}  HDG ${hdg}  ${S.worldX.toFixed(0)},${S.worldY.toFixed(0)}`;
      if (mode === 'combat') {
        hud.near = engaged
          ? combatMode === 'duel'
            ? `DUEL  R${Math.round(range)}  hits ${hits}`
            : `LANE  hits ${hits}`
          : engaging
            ? `ENGAGING  R${Math.round(range)}`
            : `APPROACH  targets ${targets.length}`;
      } else {
        hud.near = nearbyTarget ? `NEAR ${nearbyTarget.name || nearbyTarget.id}` : '';
      }
      // locked-target readout: name, distance, and which way to steer
      const t = lockedTargetInfo();
      if (t) {
        const dx = t.x - S.worldX,
          dy = t.y - S.worldY;
        const dist = Math.round(Math.hypot(dx, dy));
        let rel = Math.atan2(dy, dx) - S.angle;
        rel = ((rel + Math.PI * 3) % (Math.PI * 2)) - Math.PI; // [-π,π]
        // +rel needs increasing angle = turn LEFT (matches the swipe/key convention)
        const cue = Math.abs(rel) < 0.12 ? 'AHEAD' : rel > 0 ? '< TURN L' : 'TURN R >';
        hud.target = `TGT ${t.name || t.id}  ${dist}  ${cue}`;
      } else {
        hud.target = '';
      }
      syncOrbitButtons();
    }
    // drawn at the end of render() so it sits over the scene
    function drawHud() {
      // Text scale tracks the buffer width so the longest HUD line fits on any
      // aspect (a tall phone makes the buffer narrow — ~260px — where scale-2 text
      // overflows). ~46 glyph-columns of headroom at 6px/char keeps the system line in.
      const sc = W < 300 ? 1 : 2;
      const lh = 7 * sc + 3;
      const pad = 4;
      let y = 4;
      drawText(ctx, hud.sys, pad, y, { scale: sc, color: '#7fd4ff' });
      y += lh;
      drawText(ctx, hud.stat, pad, y, { scale: sc, color: '#cfe2f0' });
      if (hud.near) {
        y += lh;
        drawText(ctx, hud.near, pad, y, { scale: sc, color: '#f0c050' });
      }
      if (hud.target) {
        y += lh;
        drawText(ctx, hud.target, pad, y, { scale: sc, color: '#7df2c0' });
      }
    }
    // ── Input: joystick (ship offset) + swipe (turn / throttle) ──
    const joy = {
      active: false,
      pointerId: null,
      inputX: 0,
      inputY: 0,
      cx: 0,
      cy: 0,
      radius: 50,
    };
    // eslint-disable-next-line no-unused-vars
    function inJoyZone(py) {
      return py > (window.innerHeight || 1) * 0.5; // whole bottom half is the strafe/steer stick
    }
    // eslint-disable-next-line no-unused-vars
    function joyUpdate(px, py) {
      let dx = px - joy.cx,
        dy = py - joy.cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > joy.radius) {
        dx = (dx / dist) * joy.radius;
        dy = (dy / dist) * joy.radius;
      }
      if (dist < 5) {
        joy.inputX = 0;
        joy.inputY = 0;
      } else {
        joy.inputX = dx / joy.radius;
        joy.inputY = dy / joy.radius;
      }
    }
    // ── Button-handler functions (DOM controls deferred to 2b) ──
    // These touch DOM buttons that don't exist in 2a; each access is guarded so
    // they no-op safely. updateHud() calls syncOrbitButtons() every frame.
    // DOM control element refs, bound by the scene's _buildControls via bindControls.
    // null until 2b builds the buttons; every access is guarded so the sim never
    // depends on the DOM existing.
    let ctrlEls = null;
    // Arm/disarm autopilot. Only arms if there's a locked target and we're not in
    // an engagement/orbit (which own steering). Manual input cancels it elsewhere.
    function toggleAutopilot() {
      if (autopilot) {
        autopilot = false;
        return;
      }
      if (!lockedTargetId || mode === 'combat' || orbiting) return;
      const t = worldObjects.find((o) => o.id === lockedTargetId);
      if (!t) return;
      autopilot = true;
      swipe.active = false;
      swipe.pointerId = null;
    }
    function toggleOrbit() {
      if (orbiting) {
        orbiting = false;
        orbitRadius = null;
        orbitRadiusTarget = null;
        orbitTargetId = null;
        return;
      }
      if (!nearbyTarget || mode === 'combat') return;
      orbiting = true;
      orbitTargetId = nearbyTarget.id;
      orbitOffX = S.worldX - nearbyTarget.x;
      orbitOffY = S.worldY - nearbyTarget.y;
      joy.active = false;
      joy.pointerId = null;
      joy.inputX = 0;
      joy.inputY = 0;
      swipe.active = false;
      swipe.pointerId = null;
    }
    function syncOrbitButtons() {
      if (!ctrlEls || !ctrlEls.orbit || !ctrlEls.land) return; // no-op until buttons built
      const orbitBtn = ctrlEls.orbit;
      const landBtn = ctrlEls.land;
      const canOrbit = !!nearbyTarget && mode !== 'combat';
      orbitBtn.classList.toggle('hidden', !(canOrbit || orbiting));
      orbitBtn.textContent = orbiting ? 'EXIT ORBIT' : 'ORBIT';
      orbitBtn.classList.toggle('on', orbiting);
      let landText = null;
      if (orbiting && orbitTargetId) {
        const o = worldObjects.find((b) => b.id === orbitTargetId);
        if (o && o.type === 'stargate') landText = 'ENTER';
        else if (o && o.type === 'station') landText = 'DOCK';
        else if (o && o.type === 'moon') landText = 'LAND';
        else if (o && o.type === 'planet' && o.planetType !== 'gas_giant') landText = 'LAND';
      }
      landBtn.classList.toggle('hidden', !landText);
      if (landText) landBtn.textContent = landText;
      // AUTO (autopilot): show when a target is locked and we're free-flying; hide
      // in orbit/combat. Reflect armed state. Also auto-hide if the autopilot just
      // disarmed itself on arrival.
      if (ctrlEls.auto) {
        const canAuto = !!lockedTargetId && mode !== 'combat' && !orbiting;
        ctrlEls.auto.classList.toggle('hidden', !canAuto);
        ctrlEls.auto.textContent = autopilot ? 'CANCEL AUTO' : 'AUTO';
        ctrlEls.auto.classList.toggle('on', autopilot);
      }
    }
    function setMode(m) {
      mode = m;
      if (ctrlEls && ctrlEls.fight) {
        ctrlEls.fight.textContent = m === 'combat' ? 'EXIT' : 'FIGHT';
        ctrlEls.fight.classList.toggle('on', m === 'combat');
      }
      if (ctrlEls && ctrlEls.combatMode)
        ctrlEls.combatMode.classList.toggle('hidden', m !== 'combat');
      if (ctrlEls && ctrlEls.switch) ctrlEls.switch.classList.toggle('hidden', m !== 'combat');
      if (m === 'combat') {
        orbiting = false;
        orbitRadius = null;
        orbitRadiusTarget = null;
        orbitTargetId = null;
        initTargets();
      } else {
        deployTarget = 0;
      }
    }

    // ── swipe state (was a module const; now closure) ──
    const swipe = { active: false, pointerId: null, sx: 0, sy: 0 };

    // ── Input: the prototype's gesture handlers, routed from the runtime. The
    // runtime passes CLIENT coords + a dpr (buffer px per client px); the runtime
    // canvas fills the viewport so client maps to buffer by dpr (rect.left/top≈0).
    function pointerDownLogic(pid, cx, cy) {
      if (map.open) {
        if (!map.drag.active) {
          map.drag.active = true;
          map.drag.pointerId = pid;
          map.drag.lastX = cx;
          map.drag.downX = cx;
          map.drag.downY = cy;
          map.drag.moved = false;
        }
        return;
      }
      if (orbiting) {
        // even while orbiting a body you can still drag to look around it
        camDrag.active = true;
        camDrag.pointerId = pid;
        camDrag.lastX = cx;
        return;
      }
      // drag = orbit the CAMERA around the vessel (not piloting — nav is auto).
      camDrag.active = true;
      camDrag.pointerId = pid;
      camDrag.lastX = cx;
    }
    function pointerMoveLogic(pid, cx, cy) {
      const dpr = self._dpr || 1;
      if (map.open) {
        if (map.drag.active && pid === map.drag.pointerId && map.bundle) {
          const sx = (cx - map.drag.lastX) * dpr; // client → buffer px
          map.drag.lastX = cx;
          if (Math.abs(cx - map.drag.downX) > 6 || Math.abs(cy - map.drag.downY) > 6)
            map.drag.moved = true;
          map.panTarget = null;
          map.panPx = clampPanX(map.panPx + sx, map.bundle.layout.bounds, W, map.zoom);
        }
        return;
      }
      if (camDrag.active && pid === camDrag.pointerId) {
        const dx = (cx - camDrag.lastX) * dpr;
        camDrag.lastX = cx;
        // Drag-to-rotate only in orbit. During traversal the camera rotation is
        // locked (it follows the flight naturally) — player drag is ignored, which
        // avoids the body shrink/grow + swing that manual rotation caused in flight.
        if (orbiting) viewYawTarget += dx * 0.005;
      }
    }
    function pointerUpLogic(pid, cx, cy, cancelled) {
      const dpr = self._dpr || 1;
      if (map.open) {
        if (map.drag.active && pid === map.drag.pointerId) {
          map.drag.active = false;
          map.drag.pointerId = null;
          if (cancelled) return;
          if (!map.drag.moved && map.view && map.bundle) {
            const px = cx * dpr; // client → buffer px (canvas fills viewport)
            const py = cy * dpr;
            const hit = hitTest(map.bundle.layout, map.view, px, py);
            const navigable = hit && worldObjects.some((o) => o.id === hit.id);
            if (navigable) {
              map.selectedId = hit.id;
              map.panTarget = focusPanX(map.bundle.layout.bounds, hit.x, W, map.zoom, {
                focusFrac: 0.5,
              });
            } else if (map.selectedId) {
              closeMap();
            }
          }
        }
        return;
      }
      if (camDrag.active && pid === camDrag.pointerId) {
        camDrag.active = false;
        camDrag.pointerId = null;
        return;
      }
      if (joy.active && pid === joy.pointerId) {
        joy.active = false;
        joy.pointerId = null;
        joy.inputX = 0;
        joy.inputY = 0;
        return;
      }
      if (swipe.active && pid === swipe.pointerId) {
        swipe.active = false;
        swipe.pointerId = null;
        if (cancelled) return;
        const dx = cx - swipe.sx,
          dy = cy - swipe.sy;
        const ax = Math.abs(dx),
          ay = Math.abs(dy);
        if (ay < SWIPE_THRESHOLD || ax > ay) return;
        if (dy < 0) {
          if (S.speedState < 2) S.speedState++;
        } else if (S.speedState > 0) {
          S.speedState--;
        }
      }
    }
    function keyLogic(code) {
      if (code === 'KeyM') {
        map.open ? closeMap() : openMap();
        return;
      }
      if (map.open) return;
      if (code === 'ArrowLeft' || code === 'KeyA') S.angle += 0.12;
      else if (code === 'ArrowRight' || code === 'KeyD') S.angle -= 0.12;
      else if (code === 'KeyW' || code === 'ArrowUp') {
        if (S.speedState < 2) S.speedState++;
      } else if (code === 'KeyS' || code === 'ArrowDown') {
        if (S.speedState > 0) S.speedState--;
      }
    }

    // ── expose to the Scene methods + boot ──
    // NEW SYSTEM action (jump to a fresh real galaxy + system) — extracted from the
    // 2a-dropped button wiring so 2b can bind it to the button.
    function newSystem() {
      const uSeed = location ? location.universeSeed >>> 0 : DEFAULT_UNIVERSE_SEED;
      const wx = (Math.random() * 2 - 1) * 200;
      const wy = (Math.random() * 2 - 1) * 200;
      const cands = queryUniverse(uSeed, wx - 3, wy - 3, wx + 3, wy + 3, 1);
      if (cands.length) {
        const node = cands[(Math.random() * cands.length) | 0];
        const gx = generateGalaxy(node.galaxySeed >>> 0);
        const sysNode = gx.nodes.find((n) => !n['core']) || gx.nodes[0];
        const loc = withSystem(
          withGalaxy(universeLocation(uSeed), node.galaxySeed),
          sysNode.systemSeed,
        );
        loadSystem(sysNode.systemSeed >>> 0, loc);
      } else {
        loadSystem((Math.random() * 0xffffffff) >>> 0);
      }
    }
    // LAND action (deferred handoff target becomes a scene swap in 2c; for 2b it
    // still navigates by URL like the standalone, so LAND works end to end now).
    function landAction() {
      if (!orbiting || !orbitTargetId) return;
      const o = worldObjects.find((b) => b.id === orbitTargetId);
      if (!o) return;
      // Stargate: begin the warp-out sequence (rev → enter → the scene fires the
      // transition to the map, which plays the galaxy-expand). No-op if already warping.
      if (o.type === 'stargate') {
        if (!warp) warp = { phase: 'rev', t: 0, gateId: o.id };
        return;
      }
      if (o.type === 'station') return; // DOCK still inert
      // Surface: hand off to the surface scene in-memory (no page reload). Carry the
      // landed body via game.location (systemSeed + bodyId); the surface scene reads it.
      const here = location
        ? { ...location, systemSeed: seed >>> 0, bodyId: orbitTargetId }
        : { universeSeed: DEFAULT_UNIVERSE_SEED, systemSeed: seed >>> 0, bodyId: orbitTargetId };
      self._requestSurfaceLand(here);
    }
    function toggleCombatMode() {
      combatMode = combatMode === 'duel' ? 'lane' : 'duel';
      if (mode === 'combat') initTargets();
      return combatMode;
    }

    // Advance the warp sequence. Returns 'done' the frame the enter phase completes
    // (the scene then fires the map transition). While warping, flight sim is frozen
    // (the scene skips step()), so the ship holds at the gate.
    function warpUpdate(dt) {
      if (!warp) return null;
      warp.t += dt;
      if (warp.phase === 'rev') {
        if (warp.t >= WARP.REV_MS) {
          warp.phase = 'enter';
          warp.t = 0;
        }
      } else if (warp.phase === 'enter') {
        if (warp.t >= WARP.ENTER_MS) {
          warp = null;
          return 'done';
        }
      }
      return null;
    }
    // Warp visual params for render(): { kind:'rev'|'enter', k:0..1, shake, flash, shipScale }.
    function warpVisual() {
      if (!warp) return null;
      if (warp.phase === 'rev') {
        const k = Math.min(1, warp.t / WARP.REV_MS);
        return { kind: 'rev', k, shake: 1 + k * 6, flash: 0, shipScale: 1 };
      }
      const k = Math.min(1, warp.t / WARP.ENTER_MS);
      const e = k * k; // ease-in: ship accelerates into the gate
      return { kind: 'enter', k, shake: 7 * (1 - k), flash: e, shipScale: 1 - e };
    }
    function isWarping() {
      return !!warp;
    }

    function wheelLogic(deltaY) {
      // slight in/out zoom around the vessel, clamped
      const z = viewZoomTarget * (1 - deltaY * 0.0012);
      viewZoomTarget = Math.max(0.7, Math.min(1.7, z));
    }

    self._fns = {
      setOrbitHeading: (v) => {
        orbitHeading = v;
      },
      getOrbitHeading: () => orbitHeading,
      pointerDownLogic,
      pointerMoveLogic,
      pointerUpLogic,
      wheelLogic,
      keyLogic,
      loadSystem,
      resolveLocation,
      loadShipSprite,
      buildSky,
      step,
      updateHud,
      render,
      drawMap,
      openMap,
      closeMap,
      toggleOrbit,
      toggleAutopilot,
      isAutopilot: () => autopilot,
      hasLockTarget: () => !!lockedTargetId,
      setMode,
      switchTarget,
      newSystem,
      landAction,
      toggleCombatMode,
      warpUpdate,
      warpVisual,
      isWarping,
      // test/debug hook: force-start the gate warp without orbiting a stargate
      // (used for warp-capture in eye-review; real entry is landAction on a gate).
      startWarp: () => {
        if (!warp) warp = { phase: 'rev', t: 0, gateId: null };
      },
      // test/debug hook: set the lock target by id (real lock is via the map
      // overlay; this lets eye-review/probes arm autopilot at a chosen body).
      _debugSetLock: (id) => {
        lockedTargetId = id;
      },
      // test hooks for the orbit/projection inspection: drive the view yaw and
      // read a body's current projected on-screen size + the ship's drawn angle.
      _debugSetViewYaw: (v) => {
        viewYaw = v;
        viewYawTarget = v;
      },
      _debugGetViewYaw: () => viewYaw,
      _debugBodyDrawSize: (id) => {
        const o = worldObjects.find((x) => x.id === id);
        if (!o) return null;
        const camX = S.worldX,
          camY = S.worldY;
        const cosA = Math.cos(viewYaw),
          sinA = Math.sin(viewYaw);
        const dx = o.x - camX,
          dy = o.y - camY;
        const vy = dx * cosA + dy * sinA;
        const worldR = bodyWorldRadius(o);
        // size now uses TRUE distance (camera-angle independent), matching render
        const sizeDepth = Math.max(0.3, Math.hypot(dx, dy));
        const drawSize = Math.max(1, Math.round(((worldR * 2) / sizeDepth) * W * 0.45 * 0.5));
        return {
          vy: +vy.toFixed(2),
          drawSize,
          worldR: +worldR.toFixed(1),
          culled: vy < 0.3,
        };
      },
      _debugDrawnShipAngle: () => ({
        shipHeading: +shipHeading.toFixed(3),
        orbitHeading: +orbitHeading.toFixed(3),
        viewYaw: +viewYaw.toFixed(3),
        drawn: +(-shipHeading + orbitHeading + viewYaw).toFixed(3),
      }),
      // STARBOARD-LOCK measurement: body's on-screen bearing B, the orbitHeading
      // that puts the starboard flank (+X) on it, and the RESIDUAL between where
      // +X actually points and the body — to verify the lock across orbit
      // positions + yaw. (-X screen-dir = 180-Hdeg; +X is that + 180.)
      _debugStarboardAim: () => {
        const o = worldObjects.find((x) => x.id === orbitTargetId);
        if (!o) return null;
        const cosA = Math.cos(viewYaw),
          sinA = Math.sin(viewYaw);
        const dx = o.x - S.worldX,
          dy = o.y - S.worldY;
        const vx = dx * sinA - dy * cosA;
        const vy = dx * cosA + dy * sinA;
        const vpY = H * 0.28;
        const bodyScreenX = W / 2 + (vx / Math.max(0.3, vy)) * W * 0.45;
        const bodyScreenY = vpY + (H * 0.35) / Math.max(0.3, vy);
        const shipCx = W / 2,
          shipCy = H * TUNING.SHIP_Y_FRAC;
        const B = (Math.atan2(shipCy - bodyScreenY, bodyScreenX - shipCx) * 180) / Math.PI;
        const effectiveOh =
          orbiting && starboardLockHeading != null
            ? starboardLockHeading + orbitHeading
            : orbitHeading;
        const Hdeg = ((-shipHeading + effectiveOh + viewYaw) * 180) / Math.PI;
        const starboardDir = (((180 - Hdeg + 180) % 360) + 360) % 360; // +X flank screen dir
        const Bn = ((B % 360) + 360) % 360;
        const residual = Math.round((((starboardDir - Bn + 540) % 360) - 180) * 10) / 10;
        return { bodyBearing: Math.round(B), currentStarboardResidualDeg: residual };
      },
      // test hook: issue the real seamless-travel command (same as selecting a
      // body on the map + closing it). Mirrors closeMap exactly so probes test
      // the genuine path, incl. re-targeting mid-flight (autopilot forced on).
      _debugTravelTo: (id) => {
        beginTravel(id);
      },
      _debugWorldObjects: () =>
        worldObjects.map((o) => ({ id: o.id, type: o.type, x: o.x, y: o.y })),
      _debugShip: () => ({ x: S.worldX, y: S.worldY, angle: S.angle, autopilot }),
      _debugSetSpeed: (n) => {
        S.speedState = Math.max(0, Math.min(2, n | 0));
      },
      _debugLockNearest: () => {
        // lock the nearest non-star body (mirrors a map plot, for playtesting)
        let best = Infinity,
          id = null;
        for (const o of worldObjects) {
          if (o.type === 'asteroid' || o.type === 'bgstar' || o.type === 'star') continue;
          const d = Math.hypot(S.worldX - o.x, S.worldY - o.y);
          if (d < best) {
            best = d;
            id = o.id;
          }
        }
        lockedTargetId = id;
        return id;
      },
      _debugState: () => ({
        x: S.worldX,
        y: S.worldY,
        speed: +S.speed.toFixed(3),
        speedState: S.speedState,
        shake: +lastShake.toFixed(3),
        orbiting,
        orbitTargetId,
        autopilot,
        engaged,
        engaging,
        locked: lockedTargetId,
        nearby: nearbyTarget
          ? {
              id: nearbyTarget.id,
              type: nearbyTarget.type,
              dist: +Math.hypot(S.worldX - nearbyTarget.x, S.worldY - nearbyTarget.y).toFixed(1),
            }
          : null,
      }),
      getMode: () => mode,
      getLocation: () => (location ? { ...location, systemSeed: seed >>> 0 } : null),
      isMapOpen: () => map.open,
      bindControls: (els) => {
        ctrlEls = els;
      },
      setCtx: (c, w, h) => {
        ctx = c;
        W = w;
        H = h;
      },
    };
  }

  // ── Scene lifecycle ──
  enter(game, ctx, W, H) {
    this._game = game;
    this._dpr = 1;
    this._lastX = 0;
    this._lastY = 0;
    this._dt = 16;
    this._setup(ctx, W, H);
    // Boot: drive the system from game.location (the map handoff). Falls back to
    // the scene's own resolver (URL params / synthesized real location) when game
    // carries no system yet (e.g. opened straight to flight).
    const f = this._fns;
    const loc = game && game.location;
    if (loc && loc.systemSeed != null) {
      f.loadSystem(loc.systemSeed >>> 0, { ...loc });
    } else {
      const resolved = f.resolveLocation();
      f.loadSystem(resolved.systemSeed, resolved.location);
    }
    f.loadShipSprite();
    this._buildControls();
    // reflect initial nav/combat button visibility
    if (f.setMode) f.setMode(f.getMode());
  }

  exit() {
    this._teardownControls();
  }

  // Stargate ENTER → warp out to the galaxy map. The map binds to THIS system's
  // galaxy via the location we carry, so you arrive in the galaxy you launched
  // from. (The warp animation is layered on next; this closes the round-trip.)
  _requestGateWarp() {
    const loc = this._fns ? this._fns.getLocation() : null;
    this.requestTransition({ to: 'map', location: loc || undefined, effect: 'warp' });
  }

  // LAND on a planet/moon → hand off to the ground scene in-memory (fade), carrying
  // the landed body in the location. Closes the flight→surface half of the loop.
  _requestSurfaceLand(location) {
    this.requestTransition({ to: 'surface', location: location || undefined, effect: 'fade' });
  }

  update(dt) {
    if (!this._fns) return;
    this._dt = dt > 50 ? 50 : dt;
    // Drive the stargate warp; when the enter phase completes, fire the map transition.
    if (this._fns.isWarping()) {
      const r = this._fns.warpUpdate(this._dt);
      if (r === 'done') this._requestGateWarp();
    }
  }

  render(ctx, W, H, game) {
    const f = this._fns;
    if (!f) return;
    f.setCtx(ctx, W, H);
    const dt = this._dt || 16;
    const warping = f.isWarping();
    if (f.isMapOpen() && !warping) {
      ctx.fillStyle = '#05070c';
      ctx.fillRect(0, 0, W, H);
      f.drawMap();
    } else {
      if (!warping) f.step(dt); // sim frozen during the warp (ship holds at the gate)
      f.updateHud();
      f.render();
    }
    void game;
  }

  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  pointerDown(id, x, y) {
    this._lastX = x;
    this._lastY = y;
    if (this._fns) this._fns.pointerDownLogic(id, x, y);
  }
  pointerMove(id, x, y) {
    this._lastX = x;
    this._lastY = y;
    if (this._fns) this._fns.pointerMoveLogic(id, x, y);
  }
  pointerUp(id) {
    if (this._fns) this._fns.pointerUpLogic(id, this._lastX || 0, this._lastY || 0, false);
  }
  wheel(deltaY) {
    if (this._fns) this._fns.wheelLogic(deltaY);
  }
  keyInput(type, code) {
    if (type === 'down' && this._fns) this._fns.keyLogic(code);
  }

  // ── DOM controls (2b): the flight scene owns its on-screen buttons. Built on
  // enter, removed on exit, so the runtime canvas + other scenes stay clean. The
  // floating joystick is drawn on-canvas (handled in pointer*), not a DOM element.
  _buildControls() {
    if (typeof document === 'undefined' || this._controls) return;
    // one-time scoped styles
    if (!document.getElementById('flight-scene-style')) {
      const st = document.createElement('style');
      st.id = 'flight-scene-style';
      st.textContent = `
        #flight-controls{position:absolute;top:34px;right:6px;z-index:6;display:flex;flex-direction:column;align-items:flex-end;gap:6px;}
        #flight-controls button{font:600 13px monospace;padding:8px 10px;min-height:40px;min-width:88px;background:#182234ee;color:#cfe3ff;border:1px solid #2a3a52;border-radius:5px;text-align:center;}
        #flight-controls button.on{background:#2a4a6e;border-color:#3a6ea5;}
        #flight-controls button.hidden{display:none;}
        #flight-pitch{display:flex;flex-direction:column;align-items:flex-end;gap:3px;margin-top:8px;background:#182234cc;border:1px solid #2a3a52;border-radius:5px;padding:6px 8px;}
        #flight-pitch-label{font:600 11px monospace;color:#cfe3ff;letter-spacing:1px;}
        #flight-pitch input[type=range]{width:120px;accent-color:#3a6ea5;}`;
      document.head.appendChild(st);
    }
    const wrap = document.createElement('div');
    wrap.id = 'flight-controls';
    const f = this._fns;
    const mk = (label, hidden, onClick) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (hidden) b.classList.add('hidden');
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick(b);
      });
      wrap.appendChild(b);
      return b;
    };
    // MAP toggles the in-flight schematic; ORBIT/LAND act on the nearby body;
    // NEW jumps systems; FIGHT toggles combat (with SWITCH + DUEL/LANE).
    this._btn = {};
    this._btn.map = mk('MAP', false, () => (f.isMapOpen() ? f.closeMap() : f.openMap()));
    this._btn.orbit = mk('ORBIT', true, () => f.toggleOrbit());
    this._btn.auto = mk('AUTO', true, () => f.toggleAutopilot());
    this._btn.land = mk('LAND', true, () => f.landAction());
    this._btn.neu = mk('NEW SYSTEM', false, () => f.newSystem());
    this._btn.fight = mk('FIGHT', false, () =>
      f.setMode(f.getMode() === 'combat' ? 'flight' : 'combat'),
    );
    this._btn.combatMode = mk('DUEL', true, (b) => {
      const m = f.toggleCombatMode();
      b.textContent = m === 'duel' ? 'DUEL' : 'LANE';
    });
    this._btn.switch = mk('SWITCH', true, () => f.switchTarget());
    // ROTATE slider — live-tune the ship's rotation in orbit. Mac dials the
    // orbit angle himself (full turn).
    const pitchWrap = document.createElement('div');
    pitchWrap.id = 'flight-pitch';
    const pitchLabel = document.createElement('span');
    pitchLabel.id = 'flight-pitch-label';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '6.28';
    slider.step = '0.02';
    slider.value = String(f.getOrbitHeading ? f.getOrbitHeading() : 0);
    const fmt = (v) => `ROTATE ${Number(v).toFixed(2)}`;
    pitchLabel.textContent = fmt(slider.value);
    slider.addEventListener('input', (e) => {
      e.stopPropagation();
      const v = parseFloat(slider.value);
      if (f.setOrbitHeading) f.setOrbitHeading(v);
      pitchLabel.textContent = fmt(v);
    });
    // stop drags on the slider from rotating the camera
    slider.addEventListener('pointerdown', (e) => e.stopPropagation());
    pitchWrap.appendChild(pitchLabel);
    pitchWrap.appendChild(slider);
    wrap.appendChild(pitchWrap);
    document.body.appendChild(wrap);
    this._controls = wrap;
    // give the scene's button-sync a handle to these (replaces getElementById)
    f.bindControls && f.bindControls(this._btn);
  }

  _teardownControls() {
    if (this._controls && this._controls.parentNode)
      this._controls.parentNode.removeChild(this._controls);
    this._controls = null;
    this._btn = null;
  }
}
