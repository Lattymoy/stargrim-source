// ─────────────────────────────────────────────────────────────
// surfaceWorld — the procedural surface ported from prototypes/surface-view.html
// for the Surface Integration Arc.
//
// LAYER 1 (height): the elevation field. The surface is a heightmap — elevAt(wx, wy)
// composites baseElev + the active biome feature (craters / peaks / ice / lava /
// temperate), gated by feature flags set from the landed body's biome. The field
// functions are FAITHFUL transcriptions of the prototype (identical algorithm =>
// identical terrain); pure + deterministic. The voxel-column renderer that draws
// this (sun lighting, occlusion, water, lava, the landed morph) layers on next and
// reads elevAt + the shade side-channels (river lava/spill, continental elevation)
// this layer sets.
//
// State is module-scope (one active surface at a time, as in the prototype);
// createSurface(biome, variant) configures it. See [[Surface Integration Arc]].
// ─────────────────────────────────────────────────────────────

import {
  makePalette,
  buildRover,
  buildWalker,
  walkerPose,
  buildShip,
  shipPose,
  renderRoverSprite,
  renderRoverShadow,
  roverRotate,
  ROVER,
} from '../morph/rover.js';
import { WALKER_DRIVE, driveFoot } from '../morph/drive.js';
import { MATERIAL_BY_TYPE, DEPOSIT_BAND } from '../inventory/materials.js';
import { depositsNear, DEPOSIT_CELL, clearZoneCaches, setDryTest } from './encounterZones.js';
import { drawText } from '../ui/pixelText.js';
import { bakeMorph, cellFor } from '../morph/morphBake.js';
import { figurePalette, buildFigure } from '../ui/figure.js';
import { GAS_RAMPS } from './celestial/palette.js';
import {
  playSfx,
  playMechLand,
  playMechStep,
  playMorph,
  startMusic,
  stopMusic,
} from '../audio/ambience.js';
import {
  enemyHit,
  enemyAttack,
  enemyDeath,
  enemyCharge,
  enemyFire,
  weaponSwing,
  playerHit,
  playerCoup,
  setCombatActive,
  panFromScreenX,
} from '../audio/combatAudio.js';
import { startCombatMusic, stopCombatMusic, setCombatIntensity } from '../audio/combatMusic.js';
import { playLootGlint, playLootCore } from '../audio/lootAudio.js';
let onFoot = false; // true while piloting the starfarer on foot (out of the morph)
let parkX = 0, // where the morph is parked while on foot, so it stays put + visible
  parkY = 0,
  parkHeading = 0; // the morph's facing when parked, so re-entry does not snap-rotate it
const MOUNT_RANGE = 18; // how close the figure must be to the parked morph to climb back in
let figureBuf = null,
  FIG_PAL = null;
const FIG_PX = 20; // on-foot figure blit height (locked with Mac)
let figMov = 0, // eased gait intensity 0..1 (on foot)
  figPhase = 0, // gait cycle phase
  figRun = 0; // eased run blend 0..1
// the on-foot pace comes from src/morph/drive.js now: the cavern moves at it too, and two
// copies of a pace is a pace that drifts
// (FIG_RUN_SPEED and FIG_GAIT_RATE went into src/morph/drive.js with the motion they
// described -- FOOT_SPEED and FOOT_GAIT_RATE -- so the cavern moves on the same numbers.)
import { zonesNear, ZoneRuntime, confineToArena } from './encounterZones.js';
import { wrecksNear, isBurning, WRECK_CELL } from './wreckSites.js';
import {
  mouthsNear,
  nearMouth,
  inMouthHole,
  mouthDistScale,
  cavernFor,
  MOUTH_CELL,
  HOLE_FRAC,
  setMouthDryTest,
} from './caveMouths.js';
import { prepareWreck } from '../morph/wreck.js';
import { generateMorphSpec } from '../morph/morphgen.js';
import { wreckYield } from './wreckYield.js';
import { buildProcBuggy } from '../morph/morphbody.js';
import {
  SUN,
  computeSun,
  hash,
  vnoise,
  ss,
  mixc,
  WATER_LVL,
  DRAFT,
  WATER_FLOOR,
  WATER_DRAG,
  BOB_AMP,
  BOB_SPD,
  lavaHeat,
  elevAt,
  roverGroundH,
  rasterTerrain,
  configure,
  craterAmt,
  barrenAmt,
  iceAmt,
  lavaAmt,
  tempAmt,
  riverField,
} from './terrainKernel.js';
import {
  createGrid,
  gridEnsure,
  setCellStep,
  setFieldGrid,
  gridWant,
  gridPublish,
  attachBaked,
} from './terrainCache.js';
import {
  tick as workerTick,
  needsSyncFrame as workerNeedsSync,
  notePrimed as workerNotePrimed,
  invalidate as workerInvalidate,
  dispose as workerDispose,
} from './terrainWorkerHost.js';
import {
  GREATSWORD_COMBO,
  HEAVYBOLT_COMBO,
  comboReach,
  comboAnim,
  strikesInWindow,
  inStrikeCone,
  applyHit,
  spawnBolt,
  updateBolts,
  holdsString,
  turnToward,
  stepInAdvance,
  hitstopFor,
  addSmash,
  bounceInArena,
  ENEMY_R,
  STOP_SPEED,
  MELEE_HIT_FLASH,
  BOLT_SPEED,
  SMASH_PER_KILL,
} from './combatCore.js';
import { dropsForKill } from './combatDrops.js';
import { drawFloater } from './combatFloaters.js';
import { VAC_DUR, VAC_EASE, VAC_ZPEAK, VAC_ARC } from './combatDrops.js';
import { stepRing, drawRing, makeRing } from './combatRing.js';
import {
  getGraphicsSettings,
  subscribeGraphicsSettings,
  surfaceResolutionScale,
} from '../game/graphicsSettings.js';

// biome -> active terrain feature (the surface-view PLANETS mapping)
const BIOME_FEATURE = {
  LUNAR: 'craters',
  BARREN: 'peaks',
  ICE: 'ice',
  SCORCHED: 'lava',
  VERDANT: 'temperate',
};

// terrain constants now live in terrainKernel.js (imported above) -- single source so the
// off-thread worker and the main thread share identical values.

// feature flags (biome amounts) + elevAt/roverGroundH now in terrainKernel.js; amounts are set
// per-surface via the kernel's configure() (called in createSurface below) and imported above.
// reusable elevation aux: the explicit out-param the field fns (riverField/temperateField/
// lavaHeat) write into, replacing the old module-global scratch side-channels. callers that
// need the extra outputs pass this and read it; z-only callers pass nothing (writes skipped).
const _terrAux = { riverLava: 0, riverSpill: 0, lavaSpill: 0, contElev: 0 };

// ── noise + helpers (faithful) ──
// extra-octave fbm for the arrival cloud billow (terrain fbm stays 3-octave)
function fbmC(x, y, s, oct) {
  let v = 0,
    amp = 0.55,
    f = 1,
    norm = 0;
  for (let i = 0; i < oct; i++) {
    v += vnoise(x * f, y * f, s + i * 7) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.07;
  }
  return v / norm;
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// tileable value noise: the integer lattice wraps modulo P, so the field repeats seamlessly every P cells
function vnoiseT(x, y, s, P) {
  const x0 = Math.floor(x),
    y0 = Math.floor(y);
  const fx = x - x0,
    fy = y - y0;
  const xa = ((x0 % P) + P) % P,
    xb = (((x0 + 1) % P) + P) % P;
  const ya = ((y0 % P) + P) % P,
    yb = (((y0 + 1) % P) + P) % P;
  const a = hash(xa, ya, s),
    b = hash(xb, ya, s),
    c = hash(xa, yb, s),
    d = hash(xb, yb, s);
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}
// tileable fbm over a texture W cells wide: integer frequency doubling keeps every octave periodic
function fbmT(x, y, s, oct, W) {
  let v = 0,
    amp = 0.6,
    freq = 0.5,
    norm = 0;
  for (let i = 0; i < oct; i++) {
    const P = Math.max(1, Math.round(W * freq));
    v += vnoiseT(x * freq, y * freq, s + i * 7, P) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return v / norm;
}

// elevation fields (baseElev, crater/volcano/river/barren/ice/temperate) now in terrainKernel.js (imported above)

// ── composite height ──

// Configure the surface for a landed body's biome and return its height API.
// (Module state is a singleton — one active surface, matching the prototype.)

// ════════════════════════ LAYER 2: voxel renderer ════════════════════════
// Faithful port of surface-view.html's renderTerrain + its lighting / camera /
// palette. Draws the configured surface (the height layer above) as a 3/4-tilted
// voxel-column heightmap into an offscreen RS-scaled buffer, then upscales to the
// scene canvas. Scatter is cut. Buffers are
// created lazily (browser-only) so the pure height layer still imports under node.

// hex + colour ramp cache (set by applyVariant from the body's variant)
const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

let W_SHALLOW = [76, 138, 138], // muted teal shallows (recede vs land)
  W_DEEP = [20, 54, 92], // deep blue
  W_FOAM = [202, 226, 228], // shoreline foam
  SAND = [194, 176, 134]; // ocean beach / shallow seabed
let GRASS = [58, 110, 40], // temperate grass base
  DIRT = [106, 80, 52], // temperate dirtland base
  LAVA_BASE = [40, 12, 8], // lava crust (coolest)
  LAVA_HOT = [255, 162, 53]; // lava peak (hottest)
let pRamp = null; // active albedo ramp ([r,g,b] x6)

// pull the active variant's palette into the render cache (adapted: takes the
// resolved variant object directly instead of the dev PLANETS[idx] picker;
// accent + flora go unused by the terrain render — scatter, their consumer, is cut).
function applyVariant(v) {
  pRamp = v.ramp.map(hex);
  if (v.grass) GRASS = hex(v.grass);
  if (v.dirt) DIRT = hex(v.dirt);
  if (v.water) {
    W_SHALLOW = hex(v.water.shallow);
    W_DEEP = hex(v.water.deep);
    W_FOAM = hex(v.water.foam);
    SAND = hex(v.water.sand);
  }
  if (v.lavaBase) LAVA_BASE = hex(v.lavaBase);
  if (v.lavaHot) LAVA_HOT = hex(v.lavaHot);
}

// ── camera / view state (static establishing view; values match the prototype) ──
const cam = { x: 0, y: 0 };

// Optional far-band interpolation. This is a PLAYER setting, not a hidden
// quality response: crisp is the default, smooth softens only the distant band.
const HORIZON_SOFT_FRAC = 0.34;
let camZ = 0; // eased to the rover's ground height by updateMorph
let camVert = 0; // camera vertical: landing bob + speed rumble, set by updateMorph
let arrivalT = null; // ship-arrival descent timer (s); null when not arriving (spawn-from-orbit)
let exitT = null; // surface-exit ascent timer (s); null when not taking off (inverse of arrivalT)
let arrivalAtmo = true; // false on airless bodies (moons): no cloud/haze deck during the descent
// gas-giant atmosphere flight: no terrain. renderGasSky paints the gas-gradient backdrop + core glow,
// and the existing arrival cloud deck (renderArrivalAtmo) is reused -- gas-tinted, all decks persistent,
// fade-out off -- as the atmosphere you fly inside. The morph is locked to the ship; there is no surface
// to land on. gasRamp is the active gas-giant colour ramp (6 tones, dark -> light). Set by
// createSurface('GAS', <rampKey>).
let gasGiantMode = false;
let gasRamp = null;
const ARRIVAL_GLIDE = 5.5; // total arrival (s): one continuous descending glide -- fly in, then keep flying forward while descending
const ARRIVAL_ALT = 620; // starting altitude above the flight floor (orbit drop-in)
const ARRIVAL_SPEED = 240; // forward glide velocity (world u/s) at the start; decays to 0 by touchdown so it hands to flight without a stop
const ARRIVAL_ENTRY_BANK = 0.72; // banked while sweeping in (matches the weave bank-into-motion sign), levels into the straight glide
const EXIT_DUR = 2.6; // surface-exit ascent (s): power up from hover, climb + fly out to the right (reuses ARRIVAL_ALT + ARRIVAL_SPEED)
let arrivalColX = 0,
  arrivalColY = 0; // the spawn: the camera holds here until the ship glides in to it, then follows
// ── arrival atmosphere: layered noise-cloud planes (tuned in prototypes/cloud-lab) ──
// One shape recipe for every world; only the palette changes per biome, and the planet
// seed varies the actual field. Each plane is a horizontal noise-cloud sheet warped
// through the affine projection, so descending slides it past eye level: lit tops above,
// whiteout passing through, shaded undersides below.
// gas-giant flight: cruise altitude (inside the cloud band 70..560 so the ship flies among the decks,
// not below them) + how many cloud decks to stack (more than the 2-deck surface deck so the atmosphere
// reads as layered cloud to fly through). Tuned on deploy.
const GAS_CRUISE = 280;
const GAS_CLOUD_LAYERS = 5;

const CLOUD = {
  layers: 2,
  topAlt: 560,
  botAlt: 70,
  span: 1600,
  noiseScale: 120,
  coverage: 0.5,
  softness: 0.04,
  posterize: 5,
  octaves: 6,
  windX: 7,
  windY: 2,
  band: 64,
  fade: 600,
  light: 0.55,
  underShade: 0,
  haze: 0.8,
  res: 220,
};
const CLOUD_PAL = {
  temperate: { skyTop: [10, 14, 28], skyBot: [150, 174, 208], cloud: [240, 246, 252] },
  ice: { skyTop: [14, 22, 36], skyBot: [184, 204, 224], cloud: [234, 242, 250] },
  lava: { skyTop: [22, 10, 8], skyBot: [128, 60, 38], cloud: [214, 150, 120] },
  barren: { skyTop: [16, 14, 16], skyBot: [120, 104, 96], cloud: [214, 200, 188] },
};
let cloudLayers = null; // built lazily on the first arrival frame (needs a fresh SUN)
let cloudSeed = 1;
let camBob = 0, // landing-bob spring (kicked by touchdown impact in updateMorph)
  camBobV = 0;
let camShX = 0; // horizontal shake: 0 in traversal; combat footstep/strike shake + kick drive it
let nowT = 0; // animation phase (lava crust / foam drift); set per frame
let ZV = 1.25; // vertical projection scale; eased per form (rover 1.25 / walker 1.45, proto 2502-2509)
let HORIZON = 0;
const TILT_EXPLORE = 0.92; // the traversal viewing angle
const TILT_COMBAT = 1.14; // steeper: a sealed fight is framed from higher up (proto 1156)
let camTilt = TILT_EXPLORE; // eases toward TILT_COMBAT while an arena is sealed
let T_CT = Math.cos(camTilt), // terrain tilt (from camTilt; re-derived per frame under combat)
  T_HS = 1.25; // elevation -> screen px (relief; compresses a touch at the steeper combat angle)
// ── combat substrate (the encounter wiring lands over combatCore + encounterZones across the
//    coming slices). For now: the camera-frame + impact-freeze foundation. ──
let arena = null; // the live sealed arena { x, y, radius, key, sealT } while a fight is on
let combatCamW = 0; // 0 traversal .. 1 combat: eases the steeper tilt + push-in + relief squeeze
let hitstopT = 0; // impact freeze: world time crawls to ~8% while > 0 (a finisher/coup lands)
let dtReal = 0; // real frame dt (never crawls) — decays the timer, the shake, and muzzle work
let dtScene = 0; // world dt (crawls under hitstop) — for render-side FX that should HANG (blade smear)
let camShakeAmp = 0; // footstep/seal shake amplitude; decays fast, resampled per frame
let camKickX = 0, // directional strike punch ALONG the cut (springs back); rides dtReal
  camKickY = 0;
const SEED = 1; // zone-placement seed (surfaceWorld's terrain is deterministic; fixed for now)
const ZONE_CELL = 480; // world units per zone cell (was 320; see ZONE_CHANCE in encounterZones.js)
// biome -> celestial type, the inverse of CELESTIAL_TO_BIOME, so the surface can
// ask what material it is standing on without a new argument through its callers.
const BIOME_TO_CELESTIAL = {
  BARREN: 'barren',
  LUNAR: 'moon',
  ICE: 'ice',
  SCORCHED: 'scorched',
  VERDANT: 'temperate',
  GAS: 'gas_giant',
};

const zoneRt = new ZoneRuntime(); // tracks zones idle/sealed/cleared — one fight sealed at a time
// The material THIS BODY carries, or null where its type carries none.
let depositMaterial = null;
// Units already taken out of each deposit cell, keyed by cell key. Deposits are
// NOT finite per planet -- the danger meter is what ends a stay, and a second
// limiter would fight it -- so a world always has another seam. The INDIVIDUAL
// seam is finite and this is what remembers that.
const depositWorked = new Map();
// The seam the player is currently standing in or working, resolved per frame.
let depositNode = null;
// The extractor, once placed. null until the player arms a node.
//   state: 'falling' -> 'countdown' -> 'fighting' <-> 'between' -> 'rising'
//   ('latched' is not a state -- the descent hands straight to the first wave; 'rising'
//   is the recall launch, and the machine is only removed when it reaches the top)
//   t: seconds in the current state; z: 1 at the drop, 0 once down, 1 again on the way out
let extractor = null;
const YIELD_PER_WAVE = 3; // units a survived wave pulls out of the seam
// Countdown timings are the WARP's own (warpTransition TUNE: labelHold 760, tick
// 640, digits 3..1, pulseDepth 0.26, pulseRate 11). A wave spooling up reads as
// the same machine as a warp spooling up -- same grammar, different verb -- so the
// beat is already familiar the first time it appears.
const CD_LABEL = 0.76,
  CD_TICK = 0.64;
const CD_TOTAL = CD_LABEL + CD_TICK * 3;
const cdDigit = (t) => (t < CD_LABEL ? 4 : Math.max(0, 3 - Math.floor((t - CD_LABEL) / CD_TICK)));
let cdRing = -1; // seconds since the last countdown tick, <0 = none
let wallStrike = 0; // decaying flash where the player last hit the wall
let wallStrikeAng = 0;

// ── THE BAKED EXTRACTOR ────────────────────────────────────────────────────
// The machine ships as a pre-rendered atlas (tools/extractor-spritebake.mjs), so
// the runtime does nothing but drawImage -- no voxel maths in the browser. The
// canvas-primitive version stays as the FALLBACK: on a cold load, or if the atlas
// is missing, the extractor must still be visible rather than absent.
const EXA = { img: null, m: null, ready: false, tried: false };

function loadExtractorAtlas() {
  if (EXA.tried || typeof window === 'undefined') return;
  EXA.tried = true;
  const bases = ['./foes', '/foes', '../public/foes'];
  (async () => {
    for (const base of bases) {
      try {
        const r = await fetch(base + '/stargrim-sprites.json');
        if (!r.ok) continue;
        const man = await r.json();
        const f = man.factions && man.factions.extractor;
        if (!f) continue;
        await new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => {
            EXA.img = im;
            res();
          };
          im.onerror = rej;
          im.src = base + '/' + f.atlas;
        });
        EXA.m = f;
        EXA.ready = true;
        return;
      } catch {
        /* try the next base */
      }
    }
  })();
}

/**
 * The atlas cell for the machine's current state. Loops ride the wall clock;
 * one-shots ride progress through the state, so a descent that takes 1.6s plays
 * its reach frames across exactly that.
 */
function extractorCell(E) {
  const A = EXA.m && EXA.m.actions;
  if (!A) return null;
  let name = 'idle',
    u = 0;
  if (E.state === 'falling') {
    // folded most of the way down, reaching for the last third
    const k = Math.min(1, E.t / 1.6);
    if (k < 0.62) {
      name = 'descend';
      u = 0;
    } else {
      name = 'reach';
      u = (k - 0.62) / 0.38;
    }
  } else if (E.state === 'rising') {
    // the code calls this 'rising'; the prototype called it 'launching' and I
    // reached for the prototype's word, so the launch animation would never have
    // played. The gate caught it.
    name = 'launch';
    u = Math.min(1, E.t / 1.4);
  } else if (E.hp <= 20) {
    name = 'dying';
    u = (nowT / 700) % 1;
  } else if (E.hp < 100) {
    name = 'hurt';
    u = 1 - Math.max(0, (E.hp - 20) / 80); // deeper into the action as it is chewed
  } else if (E.state === 'fighting' || E.state === 'between') {
    name = 'work';
    u = (nowT / 1100) % 1; // the mast stroke, on the wall clock
  }
  const frames = A[name] || A.idle;
  if (!frames || !frames.length) return null;
  const fi = Math.max(0, Math.min(frames.length - 1, Math.floor(u * frames.length)));
  return frames[fi];
}

// What a wave walks toward. The extractor once it is DOWN (falling does not
// count -- nothing to defend until it lands), otherwise the player.
function extractionTargetX() {
  return extractor && extractor.state !== 'falling' ? extractor.x : buggy.x;
}
function extractionTargetY() {
  return extractor && extractor.state !== 'falling' ? extractor.y : buggy.y;
}

/** Units left in a deposit cell, given its roll and the body's material. */
function depositUnits(d) {
  if (!depositMaterial) return 0;
  const band = DEPOSIT_BAND[depositMaterial] || [4, 12];
  const total = band[0] + Math.round((band[1] - band[0]) * d.roll);
  return Math.max(0, total - (depositWorked.get(d.key) || 0));
}

/** The deposit the player is standing in, or null. Resolved per call. */
function depositUnderPlayer() {
  if (!depositMaterial || gasGiantMode) return null;
  for (const d of depositsNear(buggy.x, buggy.y, DEPOSIT_CELL, SEED, 1, ZONE_CELL)) {
    if (Math.hypot(buggy.x - d.x, buggy.y - d.y) <= d.radius && depositUnits(d) > 0) return d;
  }
  return null;
}

/** Is the player standing in an armed-able deposit ring? */
export function inDepositZone() {
  if (extractor) return false;
  return !!depositUnderPlayer();
}

/** Drop the extractor onto the seam. Called by the surface action button. */
export function placeExtractor() {
  if (extractor) return false;
  const d = depositUnderPlayer();
  if (!d) return false;
  depositNode = { ...d, units: depositUnits(d), material: depositMaterial };
  loadExtractorAtlas(); // first moment the machine can be needed
  // Wave count scales 1..5 with the seam at YIELD_PER_WAVE a wave. Measured
  // against the real deposit bands: at a higher yield the whole range collapses
  // and nearly every seam becomes a single wave.
  extractor = {
    x: depositNode.x,
    y: depositNode.y,
    // FIXED FACING, set once here and never touched again. Derived from the seam's
    // own key rather than the player's heading, so the same seam always lands the
    // machine the same way round and revisiting a half-worked deposit does not
    // show it mysteriously turned.
    bodyYaw: (((depositNode.key % 8) + 8) % 8) * (Math.PI / 4),
    state: 'falling',
    t: 0,
    z: 1,
    hp: 100,
    mined: 0,
    wave: 0,
    waves: Math.max(1, Math.min(5, Math.ceil(depositNode.units / YIELD_PER_WAVE))),
  };
  return true;
}

/** Send it back to orbit. Only legal between waves; during one the wall is up. */
/**
 * Send it back to orbit. Only legal between waves; during one the wall is up.
 * This starts the LAUNCH -- it does not remove the machine. [[Extraction & Materials]]
 * beat 7: "recall LAUNCHES the extractor back to orbit, a mirror of the descent. The
 * arrival read as taking on a commitment, so the departure has to read as putting one
 * down." Deleting it on the frame the finger lifts gave the arrival a weight the
 * departure never had. The arena is released here rather than at the end, so the wall
 * drops the moment the decision is taken and the player can walk while it climbs.
 */
export function recallExtractor() {
  if (!extractor || extractor.state === 'fighting' || extractor.state === 'countdown') return false;
  if (extractor.state === 'rising') return false; // already going
  extractor.state = 'rising';
  extractor.t = 0;
  releaseArena();
  return true;
}

/** Push on into the next wave. */
export function nextExtractionWave() {
  if (!extractor || extractor.state !== 'between') return false;
  if (extractor.wave >= extractor.waves) return false;
  startExtractionWave();
  return true;
}

/** Read-only view for the scene's button logic. */
export function extractorState() {
  return extractor
    ? {
        state: extractor.state,
        wave: extractor.wave,
        waves: extractor.waves,
        mined: extractor.mined,
      }
    : null;
}

/** Drop the wall and return the world to traversal. */
function releaseArena() {
  arena = null;
  setCombatActive(false);
  stopCombatMusic();
  startMusic(false);
  enemies.length = 0;
}

/** Advance the descent. Called once per frame from the surface step. */
function stepExtractor(dt) {
  if (!extractor) return;
  const E = extractor;
  E.t += dt;
  // HEAD TRACKING lives in the step, not the renderer. The flat version computed
  // it while drawing, which was fine for primitives and useless for a sprite: the
  // baked yaw has to be a piece of STATE the frame can read, or the machine faces
  // one direction forever.
  // NO HEAD TRACKING. I had the head sweep onto the nearest enemy, which was the
  // wrong thing driven by the right idea: the baked yaw index selects one of 8
  // WHOLE-BODY views, so tracking a target span the entire machine -- legs, feet,
  // chassis -- around on the spot. A latched extractor is bolted to the ground.
  //
  // Its facing is fixed at placement and never changes again. Animating the head
  // alone would need the head as its own bake axis (8 body yaws x 8 head yaws),
  // and that is not worth 64 rows for a detail read at sprite size.
  if (E.state === 'countdown') {
    const was = cdDigit(E.cd);
    E.cd += dt;
    if (cdDigit(E.cd) !== was) cdRing = 0; // each tick throws a ring
    if (E.cd >= CD_TOTAL) commitExtractionWave();
    return;
  }
  if (cdRing >= 0) cdRing = cdRing < 1 ? cdRing + dt : -1;
  // WALK-OUT AUTO-RECALL (Mac, 2026-07-22): between waves the wall is down and you are free
  // to leave -- and leaving IS the recall. Rather than making you walk back to the seam and
  // press the button, stepping clear of the deposit radius sends the machine back to orbit on
  // its own, and the seam ring goes with it (recall -> rising -> the extractor is nulled at
  // the top of the climb, and a spent seam stops drawing its ring). Only in 'between': during
  // a wave the wall holds you in, and the other states are transitions that own the machine.
  if (E.state === 'between' && depositNode) {
    const dx = buggy.x - E.x,
      dy = buggy.y - E.y;
    if (dx * dx + dy * dy > depositNode.radius * depositNode.radius) {
      recallExtractor();
      return;
    }
  }
  if (E.state === 'rising') {
    // THE MIRROR OF THE DESCENT: the same 1.6s and the same smoothstep, read backwards,
    // so leaving weighs what arriving weighed. The machine is only removed at the top --
    // until then it is still drawn climbing, which is the whole point of the beat.
    const k = Math.min(1, E.t / 1.6);
    E.z = k * k * (3 - 2 * k);
    if (k >= 1) extractor = null;
    return;
  }
  if (E.state === 'falling') {
    // eases as it slows onto the deposit — 1.6s, matching the prototype
    const k = Math.min(1, E.t / 1.6);
    E.z = 1 - k * k * (3 - 2 * k);
    if (k >= 1) {
      E.z = 0;
      E.t = 0;
      startExtractionWave(); // latched -> the first wave spools straight up
    }
  }
}

/**
 * One enemy, on the ring inside a sealed wall. Extracted so the encounter seal and
 * the extraction seal build the SAME shape -- two constructors would drift the
 * moment either gained a field.
 */
function spawnArenaEnemy(ex, ey, towardX, towardY, ranged) {
  enemies.push({
    x: ex,
    y: ey,
    vx: 0,
    vy: 0,
    z: 0, // height: launched enemies arc up (pinball)
    vz: 0,
    heading: Math.atan2(towardY - ey, towardX - ex),
    walkPh: Math.random() * 6.283,
    hp: ENEMY_HP,
    hitT: 0,
    dead: false,
    deadT: 0,
    kind: ranged ? 'ranged' : 'melee',
    slamT: 0, // slam wind-up timer (0 = not winding)
    slamX: 0,
    slamY: 0,
    slamRec: 0, // slam recovery timer (the crash + settle tail)
    launched: 0, // > 0 while flying from a hit (pinball state)
    hitCd: 0,
    chargeT: 0, // ranged: bore wind-up timer (0 = idle)
    shotsLeft: 0, // ranged: rounds left in the current volley
    fireT: 0, // ranged: gap between rounds
    muzzleT: 0, // ranged: muzzle-flash hang
    aimX: 0, // ranged: locked lane direction (set at charge start)
    aimY: 0,
    volleyCd: ranged ? 0.8 + Math.random() * 0.8 : 0, // ranged: reload before charging
  });
  spawnEventMarker(ex, ey, '255,70,60', 0.85, 30); // wave-spawn beacon
}

/**
 * Seal the deposit and send a wave. Reuses the ARENA the encounter zones use --
 * a fight is a fight and should be framed the same -- but the authorship differs:
 * an encounter seals because you blundered in, this seals because you chose to.
 */
function startExtractionWave() {
  const E = extractor;
  if (!E) return;
  E.wave += 1;
  E.state = 'countdown';
  E.cd = 0;
  cdRing = -1;
}

/** The countdown has run out: seal the deposit and send the wave in. */
function commitExtractionWave() {
  const E = extractor;
  if (!E) return;
  E.state = 'fighting';
  // the wave grows with how deep into the seam you are. COMPUTED BEFORE THE ARENA,
  // because arena.wave is the wave's SIZE -- the encounter path spawns sealed.wave
  // enemies and divides the combat-music intensity by it. Extraction spelled it as a
  // literal 3 while spawning 3 + wave*1.2, so from the second wave on the denominator
  // was smaller than the count and the intensity ran backwards (0.2 at wave 2, against
  // 0.5 at rest). One value, read twice, is the only version of this that cannot drift.
  const n = 3 + Math.floor(E.wave * 1.2);
  arena = {
    x: E.x,
    y: E.y,
    radius: depositNode ? depositNode.radius : 150,
    key: -1,
    sealT: 0,
    wave: n,
  };
  setCombatActive(true);
  startCombatMusic();
  stopMusic();
  arenaPlayerHP = arenaPlayerHP > 0 ? arenaPlayerHP : 100;
  camShakeAmp = Math.min(4, camShakeAmp + 2.2);
  enemies.length = 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + hash(i, E.wave, 3) * 0.6;
    const rr = arena.radius * (0.5 + 0.38 * hash(E.wave, i, 11));
    const ex = E.x + Math.cos(a) * rr;
    const ey = E.y + Math.sin(a) * rr;
    spawnArenaEnemy(ex, ey, E.x, E.y, hash(i, E.wave, 13) < 0.34);
  }
}
const zoneWalkCache = new Map(); // zone key -> fightable-terrain verdict; terrain is static within a surface, cleared on surface change
const enemies = []; // the live wave { x,y,vx,vy,z,vz,heading,walkPh,hp,hitT,dead,deadT,kind,... }
const ENEMY_HP = 60; // proto 488
// ── MELEE SLAM (booster-slam = greatsword seq 2): timing pulled from the combo so the enemy's
//    rocket-up-and-crash plays at the weapon's natural speed (proto 625-632) ──
const _slamStep = GREATSWORD_COMBO.steps[2];
const SLAM_DUR = _slamStep.dur,
  SLAM_STRIKE = _slamStep.strikeAt,
  SLAM_LEAD = 1.0, // slow telegraph (rooted, circle growing) before the rocket-up
  SLAM_R = 30; // circle / hit radius in world units
const SLAM_ROCKET = SLAM_STRIKE * SLAM_DUR,
  SLAM_TOTAL = SLAM_LEAD + SLAM_ROCKET, // wind-up total: slamT starts here, crash at 0
  SLAM_REC = (1 - SLAM_STRIKE) * SLAM_DUR; // crash-through + settle
const MELEE_WALK = 36; // ground walk-in speed toward the player (replaced the booster-hop)
const LANCER_CHARGE = 1.0; // ranged charge wind-up: rooted bore wind-up + aim-lane fill before the volley (set + render read this one value)
let arenaPlayerHP = 100; // player survivability inside a sealed fight (drained by enemy bites)
let defeatT = 0; // > 0 while DOWNED (HP hit 0): counts down, freezes the fight, then releases
let defeatFlash = 0; // the red knockout screen wash
let playerHitFlash = 0; // get-hit: a sharp red edge-vignette pulse the moment a hit lands
// ── player STOP-TO-ATTACK state: the greatsword combo string runs only while stopped with an
//    enemy in reach (the heavy-bolt weapon + the coup-de-grace land in the next sub-slices). ──
let playerWeapon = 'greatsword'; // 'greatsword' | 'heavybolt' -- equipped combat weapon; setPlayerWeapon seeds it from gameState.ship.weapon (the cockpit CARGO panel) on landing
let PLAYER_COMBO = GREATSWORD_COMBO; // the live combo string (tracks playerWeapon)
let playerAtk = null; // { seq, t } fed to the player's buildWalker while a melee combo swings
let playerGun = null; // { aim, fire? } — the heavy-bolt pose payload (the mortar lob lands next)
let gunAim = 0; // the aim raise 0..1: low ready out of combat, leveled in a fight
const bolts = []; // heavy-bolt SLUGS in flight: { x, y, z, dx, dy, sp, traveled, range, dmg, knock }
const enemyBolts = []; // LANCER rounds in flight, aimed at the player (same shape as bolts)
const LANCER_BOLT = { dmg: 9, range: 260, knock: 70 }; // the Lancer's basic round
const lobShells = []; // mortar SHELLS in flight: { x, y, z, vx, vy, vz, dmg } (ballistic on world time)
const aoeRings = []; // blast shock rings: { x, y, age }
const sparks = []; // combat hit / bounce particles (screen-space): { x, y, vx, vy, life, c, sz }
const floaters = []; // floating damage numbers (world-space): { x, y, z, vy, age, life, text, c, big }
const slashes = []; // swing-arc crescents (world-space): { x, y, face, arc, range, age, life, heavy }
const drops = []; // combat loot on the ground (world-space): { x, y, z, kind:'glint'|'core', amt, age, vx, vy, vz, vac, vt, sx, sy, sz, cx, cy }
// (GLINT_PER_KILL and CORE_DROP_CHANCE moved with the drop model into combatDrops.js)
// the sweep's constants come from combatDrops now -- the same numbers the cavern sweeps at,
// so the two cannot drift (they had, until the 2026-07-21 audit: 0.6/1.6 here, 0.55/1.7 there)
// loot swept by the vacuum, drained into gameState by surfaceScene. `material` /
// `materialId` carry an extraction payout, which does NOT come off an enemy -- it
// comes out of the ground, so a worked-out seam yields nothing however many waves
// are cleared on it.
// `stacks` carries item drops that are not the glint/core/material channels -- wreck
// salvage, which arrives as whole stacks rather than as a running count.
const pendingLoot = { glint: 0, cores: 0, material: 0, materialId: null, stacks: [] };
const bladeTrail = []; // greatsword blade-smear ribbon (screen-space): { tx, ty, bx, by, g, age }
const impactFlashes = []; // hot pops where a round lands (world-space): { x, y, z, age, life }
const eventMarkers = []; // glowing-tip telegraph beacons (world-space): { x, y, color, age, life, peakH }
// spawn a glowing-tip beacon at a world point — signals a combat event (an incoming telegraph attack)
/**
 * Draw a world event's ring. See the EVENT RING note in the render pass.
 * @param {CanvasRenderingContext2D} g
 * @param {number} wx world x  @param {number} wy world y
 * @param {number} radius world units
 * @param {{ rgb: string, state?: 'idle'|'sealed', pulse?: number, dash?: number[],
 *           dashOffset?: number, seal?: number, strikeAng?: number, strike?: number }} o
 */
function drawEventRing(g, wx, wy, radius, o) {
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

// The airborne beacon every node shows from ship altitude: a tapered column with a round
// glowing tip, at the node's centre. Shared so a fight, a seam and a cavern are the same
// silhouette from the air and differ only in colour -- the flight counterpart to the shared
// drawEventRing on the ground. (Mac, 2026-07-21: one format for every node.) The ground ring
// is invisible from altitude, so without this the amber and green nodes would vanish in
// flight while the cyan one showed a column; this makes all three read the same.
function drawNodeBeacon(cx, cy, rgb, pulse) {
  const h = 84 * T_HS * ZV * (1 + 0.05 * pulse);
  const tipY = cy - h;
  const grad = gctx.createLinearGradient(cx, cy, cx, tipY);
  grad.addColorStop(0, `rgba(${rgb},0)`);
  grad.addColorStop(1, `rgba(${rgb},${(0.75 + 0.25 * pulse).toFixed(2)})`);
  gctx.strokeStyle = grad;
  gctx.lineWidth = 2;
  gctx.beginPath();
  gctx.moveTo(cx, cy);
  gctx.lineTo(cx, tipY);
  gctx.stroke();
  const r = 5.5 + 2.5 * pulse;
  const og = gctx.createRadialGradient(cx, tipY, 0, cx, tipY, r * 2.6);
  og.addColorStop(0, `rgba(${rgb},${(0.85 + 0.15 * pulse).toFixed(2)})`);
  og.addColorStop(0.5, `rgba(${rgb},0.3)`);
  og.addColorStop(1, `rgba(${rgb},0)`);
  gctx.fillStyle = og;
  gctx.beginPath();
  gctx.arc(cx, tipY, r * 2.6, 0, 6.283);
  gctx.fill();
  gctx.fillStyle = `rgba(255,255,255,${(0.55 + 0.35 * pulse).toFixed(2)})`;
  gctx.beginPath();
  gctx.arc(cx, tipY, 1.6, 0, 6.283);
  gctx.fill();
}

function spawnEventMarker(x, y, color, life = 0.75, peakH = 30) {
  eventMarkers.push({ x, y, color, age: 0, life, peakH });
}
let hbMuzzleW = null; // the bore mouth in WORLD coords this frame (the slug / shell spawn point)
let muzzleFlashT = 0; // muzzle-flash hang after a shot (real time)
let muzzleScreen = null; // the bore's SCREEN point this frame (flash / shell-eject / charge-orb anchor)
let comboActive = false; // true while a held-position combo is running
let comboT = 0, // stop-to-attack combo clock: advances ONLY while stopped in reach
  comboPrevT = 0, // last frame's comboT (to detect strike-instant crossings)
  comboGraceT = 0; // brief grace so the string holds through a target gap instead of hard-resetting
let combatFace = 0; // the aim angle at the nearest enemy (the combo + step-in face this)
let smashMeter = 0; // 0..1, charged by kills (spent on the coup-de-grace)
let wantSmash = false; // set when the SMASH button is tapped, consumed in the update
let smashFlash = 0; // the coup's screen-flash timer (also blocks the string + enemy bites)
let slamFlash = 0; // white frame-wide contact flash on the heavy melee finisher + the mortar blast
const ringState = makeRing(); // the attack-indicator ring, eased (src/space/combatRing.js)
// ── SUN: one source of truth (now in terrainKernel.js). time-of-day drives the lighting ──
const tod = 0.32; // 0 = dawn, 0.5 = noon, 1 = dusk; passed to computeSun(tod)
// SUN + computeSun moved to ./terrainKernel.js (shared with the off-thread terrain worker).

// ── project a world point (wx,wy,wz) to frame space ──

// render-support fields (lavaHeat) now in terrainKernel.js (imported above)

// deep ocean is impassable to the rover AND the figure: the seabed sits below WATER_FLOOR (where a
// floating hull would rest), so only shallow water wades in and lava sinks. Lava biomes carry
// tempAmt = 0, so this never gates them. MAX_WADE is the shallow band's depth (tunable).
const MAX_WADE = DRAFT; // shallow water this deep is passable; deeper seabed walls off
function inDeepWater(x, y) {
  return tempAmt > 0 && roverGroundH(x, y) < WATER_LVL - MAX_WADE;
}

// ── offscreen terrain buffers (lazy; browser-only) ──
let BW = 0,
  BH = 0;
let _terrainFarBuf = null;
function terrainFarPresentationBuffer(w, h) {
  if (typeof document === 'undefined') return null;
  if (_terrainFarBuf === null) _terrainFarBuf = document.createElement('canvas');
  if (_terrainFarBuf.width !== w || _terrainFarBuf.height !== h) {
    _terrainFarBuf.width = w;
    _terrainFarBuf.height = h;
  }
  return _terrainFarBuf;
}
// Surface resolution is PLAYER-OWNED. RS 1 is native and is the default. No
// movement, combat load, frame-time spike or device heuristic may rewrite it.
// Query overrides remain developer tools and deliberately do not persist.
const RS_OVERRIDE = (() => {
  if (typeof window === 'undefined' || !window.location) return 0;
  const n = parseInt(new URLSearchParams(window.location.search).get('rs') || '', 10);
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : 0;
})();
const DISTANT_OVERRIDE = (() => {
  if (typeof window === 'undefined' || !window.location) return null;
  const v = new URLSearchParams(window.location.search).get('smoothterrain');
  return v === '1' ? true : v === '0' ? false : null;
})();
let _surfaceGraphics = getGraphicsSettings();
let RS = RS_OVERRIDE || surfaceResolutionScale(_surfaceGraphics.surfaceResolution);
let SMOOTH_DISTANT_TERRAIN =
  DISTANT_OVERRIDE !== null ? DISTANT_OVERRIDE : _surfaceGraphics.distantTerrain === 'smooth';
let dtEMA = 16.7, // diagnostics only; never writes visual quality
  renderEMA = 10; // diagnostics only; never writes visual quality
let _lastRenderTime = 0; // wall-clock of the previous renderSurface call (for the dt EMA)
subscribeGraphicsSettings((next) => {
  _surfaceGraphics = next;
  const nextRS = RS_OVERRIDE || surfaceResolutionScale(next.surfaceResolution);
  const nextSmooth =
    DISTANT_OVERRIDE !== null ? DISTANT_OVERRIDE : next.distantTerrain === 'smooth';
  if (nextRS !== RS) {
    RS = nextRS;
    workerInvalidate();
    if (terBuf && BW > 0 && BH > 0) sizeBuffers(BW, BH);
  }
  SMOOTH_DISTANT_TERRAIN = nextSmooth;
});

// gated per-pass render profiler. off by default -> zero production cost (a single branch
// check per pass). flip window.__perf.on = true in a console to start sampling, then read
// window.__perf for smoothed per-pass ms. lossless: pure measurement, never alters output.
const __perf = {
  on: false,
  terrain: 0, // computeSun + renderTerrain (the per-pixel software raster)
  blit: 0, // upscale drawImage from the 1/RS buffer to the display canvas
  atmo: 0, // renderArrivalAtmo cloud deck
  morph: 0, // renderMorph (rover/enemy sprites + all FX glows)
  total: 0, // whole render() cost (tracks renderEMA)
  rs: 1, // current render scale at sample time
  fps: 0, // smoothed wall-clock fps (from dtEMA)
  n: 0, // frames sampled since .on flipped true
};
if (typeof window !== 'undefined') window['__perf'] = __perf;
// gated terrain-parity gate. when on, terrain is rendered a SECOND time into throwaway buffers
// (SAME frame inputs) and diffed byte-for-byte against the live render -- proving the terrain
// raster is deterministic per input, and (once the kernel/worker land) that they stay
// pixel-identical. off by default -> zero cost (one branch check). A saved golden is not
// reproducible for a RUNNING frame because camera drift and the nowT lava/foam clock move its
// inputs. Resolution is player-owned and fixed; this differential remains the live gate.
// lossless: the second render targets throwaway buffers and the visible frame is untouched.
const __terrainParity = {
  on: false,
  perturb: false, // debug: flip one alt pixel to confirm the gate actually detects a diff
  frames: 0, // frames checked since .on flipped true
  diffFrames: 0, // frames where ANY of the three buffers differed (must stay 0)
  pixDiff: 0, // worst-frame differing-pixel count
  depthDiff: 0, // worst-frame differing depth-sample count
  heightDiff: 0, // worst-frame differing height-sample count
  sample: -1, // first differing pixel index across the run (-1 = none)
};
if (typeof window !== 'undefined') window['__terrainParity'] = __terrainParity;
let __altPix = null,
  __altDepth = null,
  __altHeight = null,
  __altN = 0;
let terBuf = null,
  terCtx = null,
  depthBuf = null,
  heightBuf = null;
// terrain is rasterised straight into this ImageData (one putImageData/frame) instead of a
// per-column-segment fillStyle-string + fillRect: same opaque pixels, no string allocs, no CSS parse.
let terImg = null,
  terData32 = null;
function sizeBuffers(w, h) {
  BW = w;
  BH = h;
  HORIZON = Math.round(BH * 0.62);
  if (!terBuf) {
    terBuf = document.createElement('canvas');
    terCtx = terBuf.getContext('2d');
    terCtx.imageSmoothingEnabled = false;
  }
  terBuf.width = Math.ceil(BW / RS);
  terBuf.height = Math.ceil(BH / RS);
  depthBuf = new Float32Array(terBuf.width * terBuf.height);
  heightBuf = new Float32Array(terBuf.width * terBuf.height);
  terImg = terCtx.createImageData(terBuf.width, terBuf.height);
  terData32 = new Uint32Array(terImg.data.buffer);
  // dev/test seam: expose the raw terrain buffer (pre-upscale, pre-sprite) so the parity
  // gate can fingerprint terrain in isolation. Re-pointed here because terData32 is rebuilt
  // on every resize / render-scale change. Read-only use; no effect on rendering.
  if (typeof window !== 'undefined')
    window['__terrain'] = { buf: terData32, w: terBuf.width, h: terBuf.height };
}

// ── the terrain draw (faithful; the final composite is split out into renderSurface) ──
// Step D: off-thread terrain raster, ON by default (Mac approved 2026-06-19 after feel-testing).
// Falls back to the sync path where Worker is unavailable; disable per-load via `?worker=0`, or at
// runtime via window.__terrainWorker(false).
// OFF by default 2026-07-19 (Mac). The worker kept the main thread smooth by blitting the
// most-recent COMPLETED terrain, which means the ground always trails the foreground by one
// worker render -- the land lag. Rendering inline removes the trailing entirely. That is
// only affordable because the field cache took terrain from 200-400ms to 46-93ms, and the
// player-selected resolution remains fixed while the inline raster runs. Re-enable per load with `?worker=1`.
let USE_WORKER =
  typeof window !== 'undefined' &&
  typeof Worker !== 'undefined' &&
  new URLSearchParams(window.location.search).get('worker') === '1';
// ── THE FIELD CACHE ────────────────────────────────────────────────────────────────────
// The terrain field is static, so the raster re-deriving it from ~25 noise functions every
// frame is the same answer recomputed each time the camera moves a pixel. A baked residency
// ring replaces that: measured 199ms -> 46ms on ROCKY and 374ms -> 93ms on SCORCHED.
//
// ON by default, and now load-bearing rather than an optimisation: with the raster worker
// off, terrain rasters INSIDE the frame, and without the cache that is 200-400ms a frame.
// `?fieldcache=0` disables it, which only makes sense together with `?worker=1`.
//
// THE SUSPECT is CPU contention, not the cache. There are now two workers: the raster
// worker, which must finish a terrain frame promptly or the ground visibly trails the
// foreground, and the bake worker, which is a long CPU-bound job. On a machine with cores
// to spare they coexist; on one without, the bake steals the raster's core, terrain frames
// slow down, and the ground starts trailing again -- which is precisely "how it worked
// before". The widened prefetch fan made it worse by asking for more chunks sooner.
//
// The fix is a throttle, not a smaller ring: bake only when the frame has headroom, using
// a dedicated frame-budget signal. Not built yet -- the default is off
// until it is, because a feature that helps a fast device and hurts a slow one is worse
// than no feature.
//
// It shipped as an opt-in switch first because bilinear sampling differs from live
// evaluation on ~2% of pixels, concentrated on the near ground rather than in the fog --
// a call for Mac's eye, not a tolerance to argue from a harness. His verdict was that the
// result reads BETTER, and the reason is not fidelity at all: the raster worker blits the
// most-recent COMPLETED terrain, so terrain trails the foreground by one worker render.
// At 200-400ms that was terrain at 2-5fps under a 60fps foreground -- the ground sliding
// under everything standing on it. At 46-93ms it is 10-20fps. The win is TEMPORAL, and
// every measurement taken while building this was a static frame, so none could see it.
//
// ROWS_PER_FRAME is the bake budget. A chunk is far too big to bake atomically, so the ring
// fills over a few seconds of play while the terrain renders LIVE from any ground not yet
// covered -- degradation, never a hitch.
// ON by default: with the raster inline, the cache is what makes it affordable at all.
let USE_FIELD_CACHE =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('fieldcache') !== '0';
// CELL SIZE, for the on-device A/B. 0.5u was chosen to minimise a STATIC pixel diff, and
// static turned out to be the wrong judge -- what the player reads is the ground keeping up
// with the camera. 1u halves the bake and QUADRUPLES the ground a chunk covers (span is
// cells x step, so the ring reaches 512u instead of 256u per chunk), at roughly 4x the
// pixel error the eye already passed at 0.5u. `?fieldcell=1` / window.__fieldCell(1).
if (typeof window !== 'undefined') {
  const fc = parseFloat(new URLSearchParams(window.location.search).get('fieldcell'));
  if (fc > 0) setCellStep(fc);
  window['__fieldCell'] = (u) => {
    setCellStep(u);
    return u;
  };
}
let fieldGrid = null;
const ROWS_PER_FRAME = 8; // main-thread fallback budget, used only where Worker is absent

// The bake worker. One chunk in flight at a time -- more would not finish sooner and would
// hold several chunks' memory at once. Where Worker is unavailable the ring falls back to
// main-thread row slices, which is slower to fill but never wrong.
let bakeWorker = null;
let bakeInFlight = false;
function bakeWorkerTick(px, py, vx, vy) {
  if (fieldGrid === null) return false;
  if (bakeWorker === null) {
    if (typeof Worker === 'undefined') return false;
    try {
      bakeWorker = new Worker(new URL('./terrainBakeWorker.js', import.meta.url), {
        type: 'module',
      });
      bakeWorker.onmessage = (e) => {
        bakeInFlight = false;
        bakeDone++;
        bakeLastMs = performance.now() - bakeStartedAt;
        // a surface change while a bake was in flight makes its chunk meaningless: the
        // amounts it baked under no longer describe this world, so drop it.
        if (fieldGrid !== null && e.data.step === fieldGrid.step) {
          gridPublish(fieldGrid, attachBaked(e.data));
        }
      };
      bakeWorker.onerror = () => {
        bakeWorker = null; // fall back to the main-thread path for the rest of the session
        bakeInFlight = false;
        bakeFailed++;
      };
    } catch {
      bakeWorker = null;
      return false;
    }
  }
  if (bakeInFlight) {
    // WATCHDOG. If a bake never answers -- a worker that constructed fine but whose module
    // failed to run, say -- bakeInFlight would latch forever, the ring would stay empty,
    // and the terrain would render live exactly as if the cache were off. That failure is
    // invisible from outside, so it gets a timeout rather than trust.
    if (performance.now() - bakeStartedAt > 8000) {
      bakeInFlight = false;
      bakeFailed++;
      bakeWorker = null; // fall back to main-thread slices for the rest of the session
    }
    return true;
  }
  const want = gridWant(fieldGrid, px, py, vx, vy);
  if (want === null) return true; // neighbourhood already resident
  bakeInFlight = true;
  bakeStartedAt = performance.now();
  bakeWorker.postMessage({ ...want, id: ++bakeSeq, amounts: currentAmounts() });
  return true;
}
let bakeSeq = 0;
let bakeDone = 0,
  bakeFailed = 0,
  bakeLastMs = 0,
  bakeStartedAt = 0;
// A window into whether the ring is actually working, because "it still lags" and "the
// cache is not engaging" look identical from outside and are different bugs. Read it in
// the console after flying around a surface for a few seconds: __fieldStats().
if (typeof window !== 'undefined')
  window['__fieldStats'] = () => ({
    enabled: USE_FIELD_CACHE,
    gridInstalled: fieldGrid !== null,
    worker: bakeWorker === null ? 'none (main-thread fallback)' : 'alive',
    chunksResident: fieldGrid === null ? 0 : fieldGrid.slots.filter((c) => c !== null).length,
    chunksBaked: bakeDone,
    bakesFailed: bakeFailed,
    inFlight: bakeInFlight,
    stuckMs: bakeInFlight ? Math.round(performance.now() - bakeStartedAt) : 0,
    lastBakeMs: Math.round(bakeLastMs),
    cellStep: fieldGrid === null ? 0 : fieldGrid.step,
    chunkSpan: fieldGrid === null ? 0 : fieldGrid.span,
  });
function currentAmounts() {
  return { craterAmt, barrenAmt, iceAmt, lavaAmt, tempAmt };
}
if (typeof window !== 'undefined')
  window['__fieldCache'] = (on) => {
    USE_FIELD_CACHE = on !== false;
    if (!USE_FIELD_CACHE) {
      fieldGrid = null;
      setFieldGrid(null);
    }
    return USE_FIELD_CACHE;
  };
if (typeof window !== 'undefined')
  window['__terrainWorker'] = (on) => {
    USE_WORKER = on !== false;
    if (!USE_WORKER) workerDispose();
    return USE_WORKER;
  };

function renderTerrain() {
  if (USE_WORKER) {
    renderTerrainWorker();
    return;
  }
  rasterTerrain({
    cam,
    camZ,
    camVert,
    camShX,
    nowT,
    RS,
    ZV,
    HORIZON,
    T_CT,
    T_HS,
    BH,
    pRamp,
    W_SHALLOW,
    W_DEEP,
    W_FOAM,
    SAND,
    GRASS,
    DIRT,
    LAVA_BASE,
    LAVA_HOT,
    terBuf,
    terData32,
    depthBuf,
    heightBuf,
  });
  terCtx.putImageData(terImg, 0, 0);
}

// Off-thread path: the worker fills the terrain buffers; the main thread blits the most-recent
// completed set (so terrain trails the foreground by the worker's render time). A render-scale
// change reallocates the pool, so that frame renders synchronously to avoid a blank flash.
function renderTerrainWorker() {
  const w = terBuf.width,
    h = terBuf.height;
  const ctxData = {
    cam,
    camZ,
    camVert,
    camShX,
    nowT,
    RS,
    ZV,
    HORIZON,
    T_CT,
    T_HS,
    BH,
    pRamp,
    W_SHALLOW,
    W_DEEP,
    W_FOAM,
    SAND,
    GRASS,
    DIRT,
    LAVA_BASE,
    LAVA_HOT,
  };
  if (workerNeedsSync(w, h)) {
    rasterTerrain({ ...ctxData, terBuf, terData32, depthBuf, heightBuf });
    terCtx.putImageData(terImg, 0, 0);
    workerNotePrimed(w, h);
    return;
  }
  const ready = workerTick({
    ctx: ctxData,
    amounts: { craterAmt, barrenAmt, iceAmt, lavaAmt, tempAmt },
    tod,
    w,
    h,
  });
  if (ready) {
    terCtx.putImageData(new ImageData(new Uint8ClampedArray(ready.pixels), ready.w, ready.h), 0, 0);
    depthBuf = new Float32Array(ready.depth);
    heightBuf = new Float32Array(ready.height);
  }
  // else: the worker is still rendering -> terBuf holds the last terrain (valid, same size)
}

// Render the configured surface into the scene context. opts.time drives the
// lava/foam animation phase (defaults to a still frame). The camera (cam / camZ /
// camVert) is driven by updateMorph; this just renders the current state.
// ── arrival atmosphere: a biome-tinted cloud + haze layer over the scene, keyed to how high the
//    camera is above the ground. Socked-in at drop altitude, parts as the ship descends to land.
//    (The terrain itself has no sky/horizon; this is a screen-space deck on top of it.) ──
// Scratch buffer for the cruise deck's 1:1 tiling pass. Grown, never shrunk, and reused
// across frames and layers -- allocating one of these per frame would trade a resample for
// a GC churn.
let _cloudBuf = null;
function cloudTileBuf(bw, bh) {
  if (typeof document === 'undefined') return null;
  if (_cloudBuf === null) _cloudBuf = document.createElement('canvas');
  if (_cloudBuf.width < bw || _cloudBuf.height < bh) {
    _cloudBuf.width = Math.max(_cloudBuf.width, bw);
    _cloudBuf.height = Math.max(_cloudBuf.height, bh);
  }
  return _cloudBuf;
}

// ── arrival cloud textures: cel-shaded noise mass, sun-lit from the noise gradient ──
function buildCloudTex(seed, tiled) {
  const res = CLOUD.res;
  const buf = document.createElement('canvas');
  buf.width = res;
  buf.height = res;
  const bx = buf.getContext('2d');
  const img = bx.createImageData(res, res);
  const dat = img.data;
  const W = 14; // texture width in noise cells (integer -> tileable)
  const cell = tiled ? res / W : res / (CLOUD.span / CLOUD.noiseScale);
  const cov = CLOUD.coverage,
    soft = CLOUD.softness;
  const steps = Math.max(2, CLOUD.posterize || 4);
  const dn = new Float32Array(res * res);
  for (let py = 0; py < res; py++)
    for (let px = 0; px < res; px++) {
      const nx = px / cell,
        ny = py / cell;
      let v;
      if (tiled) {
        v = fbmT(nx, ny, seed, CLOUD.octaves, W) * 1.25 - 0.25;
      } else {
        const d = fbmC(nx, ny, seed, CLOUD.octaves);
        const macro = fbmC(nx * 0.45, ny * 0.45, seed + 51, 3);
        v = d * 0.7 + macro * 0.55 - 0.12;
      }
      dn[py * res + px] = v;
    }
  // light direction from the star's real azimuth, biased to come from above
  let lx = Math.cos(SUN.az),
    ly = -Math.abs(Math.sin(SUN.az)) - 0.35;
  const ll = Math.hypot(lx, ly) || 1;
  lx /= ll;
  ly /= ll;
  for (let py = 0; py < res; py++)
    for (let px = 0; px < res; px++) {
      const i = py * res + px;
      const d = dn[i];
      let mass = ss(cov - soft, cov + soft, d);
      if (!tiled) {
        // soft border fade for the finite arrival patch; the tiled cruise field must repeat, so no fade
        const ex = Math.min(px, res - px) / (res * 0.14);
        const ey = Math.min(py, res - py) / (res * 0.14);
        mass *= clamp01(ex) * clamp01(ey);
      }
      const pxm = tiled ? (px - 1 + res) % res : Math.max(0, px - 1);
      const pxp = tiled ? (px + 1) % res : Math.min(res - 1, px + 1);
      const pym = tiled ? (py - 1 + res) % res : Math.max(0, py - 1);
      const pyp = tiled ? (py + 1) % res : Math.min(res - 1, py + 1);
      const xm = dn[py * res + pxm],
        xp = dn[py * res + pxp];
      const ym = dn[pym * res + px],
        yp = dn[pyp * res + px];
      let shade = 0.6 - ((xp - xm) * lx + (yp - ym) * ly) * 5.5 + (d - cov) * 0.5;
      shade = clamp01(shade);
      shade = Math.round(shade * steps) / steps;
      const o = i * 4;
      dat[o] = (150 + 105 * shade) | 0;
      dat[o + 1] = (158 + 97 * shade) | 0;
      dat[o + 2] = (172 + 83 * shade) | 0;
      dat[o + 3] = (clamp01(mass) * 255) | 0;
    }
  bx.putImageData(img, 0, 0);
  return buf;
}
// pre-bake the atmospheric + top/underside tint into the texture (keeps per-frame cheap)
function tintCloudTex(base, alt, pal, above) {
  const res = base.width;
  const c = document.createElement('canvas');
  c.width = res;
  c.height = res;
  const x = c.getContext('2d');
  x.drawImage(base, 0, 0);
  const hi = ss(40, 540, alt);
  const sky = mixc(pal.skyBot, pal.skyTop, hi * 0.55);
  const atmo = clamp01(0.1 + hi * 0.38 + CLOUD.haze * 0.25);
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = `rgba(${sky[0]},${sky[1]},${sky[2]},${atmo.toFixed(3)})`;
  x.fillRect(0, 0, res, res);
  if (above) {
    x.fillStyle = `rgba(255,238,210,${(CLOUD.light * 0.28).toFixed(3)})`;
  } else {
    const us = mixc(pal.skyTop, [22, 28, 46], 0.4);
    x.fillStyle = `rgba(${us[0]},${us[1]},${us[2]},${(CLOUD.underShade * 0.72).toFixed(3)})`;
  }
  x.fillRect(0, 0, res, res);
  x.globalCompositeOperation = 'source-over';
  return c;
}
function gasCloudPalette() {
  const R = gasRamp || GAS_RAMPS.jovian;
  const rgb = (hx) => {
    const n = parseInt(hx.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  // deep tone up high -> mid tone low for the sky behind the decks; clouds tinted to a bright band tone
  return { skyTop: rgb(R[0]), skyBot: rgb(R[3]), cloud: rgb(R[4]) };
}
function cloudPalette() {
  if (gasGiantMode) return gasCloudPalette();
  return lavaAmt > 0
    ? CLOUD_PAL.lava
    : iceAmt > 0
      ? CLOUD_PAL.ice
      : barrenAmt > 0 || craterAmt > 0
        ? CLOUD_PAL.barren
        : CLOUD_PAL.temperate;
}
// The cloud textures are six-octave fbm at 220x220, and a normal world builds THREE of them
// (two decks plus a tileable cruise field), a gas giant ten. That was happening lazily on the
// FIRST arrival frame -- i.e. a synchronous stall at the exact moment the descent starts, which
// is the one moment of the game that is pure authored animation and cannot absorb one.
//
// It is now built during createSurface instead, where the surface is being assembled anyway and
// a stall is already masked. That needs the SUN, which normally is not computed until the first
// render; tod is a module constant, so computing it early is deterministic and gives the same
// result the first frame would have.
let _cloudsPending = false;
export function primeArrivalClouds() {
  if (!_cloudsPending) return false;
  _cloudsPending = false;
  computeSun(tod);
  buildArrivalClouds();
  return true;
}
function buildArrivalClouds() {
  const pal = cloudPalette();
  const n = gasGiantMode ? GAS_CLOUD_LAYERS : CLOUD.layers;
  cloudLayers = [];
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0.5 : i / (n - 1);
    const alt = CLOUD.botAlt + (CLOUD.topAlt - CLOUD.botAlt) * k;
    const base = buildCloudTex(cloudSeed + i * 13, false);
    const layer = {
      alt,
      par: 1.3 + (0.55 - 1.3) * k, // lower planes scroll a touch faster (parallax)
      texTop: tintCloudTex(base, alt, pal, true),
      texUnder: tintCloudTex(base, alt, pal, false),
    };
    if (i === 0 || gasGiantMode) {
      // the persistent cruise deck is an infinite tiled field -> seamless (tileable) texture. Gas
      // giants make EVERY deck persistent (you cruise among them all), so all of them get the field.
      const baseT = buildCloudTex(cloudSeed + i * 13, true);
      layer.texTiledTop = tintCloudTex(baseT, alt, pal, true);
      layer.texTiledUnder = tintCloudTex(baseT, alt, pal, false);
    }
    cloudLayers.push(layer);
  }
}
/** Cruise cloud-field placement. Splits the field's continuous screen origin into
 *  an integer TEXEL anchor for the pattern fill and an integer SCREEN origin for
 *  the blit. The anchor keeps nearest-neighbour sampling on a stable texel grid
 *  (no shimmer); the screen origin carries the sub-texel remainder, so the field
 *  advances in whole screen pixels (no texel-sized lurch). Pure, gated by
 *  cloud-motion.test.mjs: max error against the continuous position is half a
 *  screen pixel, everywhere. */
export function cloudFieldPlacement(e, f, sa, sd, w, h) {
  const tx = -e / sa, // texel offset of screen x=0 into the field
    ty = -f / sd;
  const ti = Math.floor(tx), // whole-texel anchor: the pattern fill translate
    tj = Math.floor(ty);
  const bw = Math.ceil(w / sa) + 4, // +4: two spare texels each side of the view
    bh = Math.ceil(h / sd) + 4;
  // buf pixel 0 holds field texel (ti-2, tj-2); its screen position keeps the
  // sub-texel remainder, rounded to a whole screen pixel
  const sx0 = Math.round(e + sa * (ti - 2)),
    sy0 = Math.round(f + sd * (tj - 2));
  return { ti, tj, bw, bh, sx0, sy0 };
}

// the arrival atmosphere: cloud planes warped through the projection + altitude haze
function renderArrivalAtmo(ctx, w, h) {
  if (!RENDER_FEATURES.atmo) return;
  // cloud deck on cloud-bearing biomes whenever the ship is airborne: the lowest layer is the
  // persistent surface-flight deck, the high layer + whiteout only show during the arrival drop.
  if (!arrivalAtmo || onFoot || buggy.morphS <= 0.5) return;
  if (!cloudLayers) buildArrivalClouds();
  const pal = cloudPalette();
  // anchor the deck to the EASED flight floor, not the raw terrain under the camera: elevAt jumps
  // as you fly over ridges/cliffs, which lurched the deck (the terrain render uses smooth camZ, so
  // only the clouds jumped). flightFloor glides, so the deck holds a steady altitude. During the
  // arrival flightFloor == the landing-column floor, so the descent is unchanged.
  const camAlt = camZ - buggy.flightFloor;
  // fade the deck to clear by idle/hover altitude so settling drops below it onto the surface
  // and rising lifts back into it. During the arrival, camZ eases down behind the descent timer
  // and can lag, so the progress term also forces the deck to 0 exactly when arrivalT nulls.
  let gFade = clamp01((camAlt - 30) / 40);
  if (arrivalT != null) {
    // force the deck to 0 as the glide completes (camZ can lag the descent timer)
    const dprog = arrivalT / ARRIVAL_GLIDE;
    gFade = Math.min(gFade, clamp01((1 - dprog) / 0.15));
  }
  gFade *= clamp01((buggy.morphS - 0.5) / 0.4); // ease with the morph so the deck doesn't snap out/in
  if (gasGiantMode) gFade = 1; // gas giant: the cloud deck IS the environment -- never fade it out
  if (gFade <= 0) return;
  const t = nowT / 1000;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  // planes far -> near so nearer decks read on top
  const order = cloudLayers
    .map((L) => ({ L, d: Math.abs(L.alt - camAlt) }))
    .sort((a, b) => b.d - a.d);
  for (let oi = 0; oi < order.length; oi++) {
    const L = order[oi].L;
    if (!gasGiantMode && arrivalT == null && L.alt > CLOUD.botAlt + 1) continue; // high decks: arrival drop only (gas keeps all)
    const dZ = L.alt - camAlt; // + = plane above the camera
    const above = camAlt > L.alt;
    const dist = Math.abs(dZ);
    let op = 1;
    if (!above) op *= clamp01(1 - (dist - CLOUD.band) / CLOUD.fade);
    op *= clamp01(1.18 - dist / (CLOUD.fade * 1.7));
    op *= gFade;
    const inside = clamp01(1 - dist / CLOUD.band) * gFade;
    if (op <= 0.004 && inside <= 0.004) continue;
    const cruise = arrivalT == null; // persistent deck -> infinite tiled field (seamless, no runout)
    const tex = cruise ? (above ? L.texTiledTop : L.texTiledUnder) : above ? L.texTop : L.texUnder;
    const span = CLOUD.span;
    const texelW = span / tex.width;
    const sa = ZV * texelW;
    const sd = T_CT * ZV * texelW;
    // wind + camera parallax as one world-space scroll. The cruise field tiles, so its offset
    // wraps over one texture span: same image (the field is periodic) but the fill coords stay
    // bounded when flying far. The arrival patch keeps the raw offset (its travel is tiny).
    let scrollX = CLOUD.windX * t * L.par - cam.x * L.par;
    let scrollY = CLOUD.windY * t * L.par - cam.y * L.par;
    if (cruise) {
      scrollX %= span;
      scrollY %= span;
    }
    const e = BW / 2 + ZV * (scrollX - span / 2 - camShX);
    // the deck is distant atmosphere: it ignores camVert (the speed rumble / landing bob) so it
    // stays steady instead of bobbing with the ship. camVert is ~0 during the arrival anyway.
    const f = HORIZON - dZ * T_HS * ZV + T_CT * ZV * (scrollY - span / 2);
    if (op > 0.004) {
      ctx.save();
      ctx.globalAlpha = clamp01(op);
      if (cruise) {
        // ANCHOR AND ORIGIN ARE SPLIT (cloudFieldPlacement). The field's continuous
        // screen offset becomes an integer texel anchor for the pattern fill plus an
        // integer screen origin for the blit. History: the field was first snapped to
        // whole SCREEN pixels to kill the sub-pixel scroll shimmer (nearest-neighbour
        // resampling flickered under fractional origins), and the 1:1-tiling rework
        // below then cancelled the fractional screen offset entirely -- all motion
        // moved into the pattern translate, which nearest-neighbour quantises to
        // whole TEXELS, so the deck stalled and lurched ~a texel (~4-9 px) at a time
        // in flight. Anchoring the fill at a whole texel keeps sampling stable
        // between frames (no shimmer), and rounding the blit origin to a whole
        // screen pixel keeps the motion quantum at 1 px (no lurch). Measured by
        // test-harness/cloud-motion-probe.mjs.
        const { ti, tj, bw, bh, sx0, sy0 } = cloudFieldPlacement(e, f, sa, sd, w, h);
        // TILE AT 1:1, THEN SCALE ONCE. This used to fillRect the pattern with the ~9x scale
        // already on the transform, so the browser resampled the pattern per DESTINATION pixel
        // -- a full-viewport per-pixel resample every frame, with imageSmoothingEnabled false
        // keeping it off the fast path. Tiling into a texel-sized buffer first makes the repeat
        // work ~7k pixels instead of the whole viewport, and the magnification becomes a single
        // drawImage. Nearest-neighbour either way.
        const buf = cloudTileBuf(bw, bh);
        if (buf) {
          const bx = buf.getContext('2d');
          bx.setTransform(1, 0, 0, 1, 0, 0);
          bx.clearRect(0, 0, buf.width, buf.height);
          let pat = above ? L.patTop : L.patUnder;
          if (!pat) {
            pat = bx.createPattern(tex, 'repeat');
            if (above) L.patTop = pat;
            else L.patUnder = pat;
          }
          if (pat) {
            bx.imageSmoothingEnabled = false;
            bx.save();
            // integer translate: the pattern lands exactly on buffer pixels, so the
            // fill is byte-stable however the sub-texel remainder moves
            bx.translate(-(ti - 2), -(tj - 2));
            bx.fillStyle = pat;
            bx.fillRect(ti - 2, tj - 2, bw, bh);
            bx.restore();
            ctx.transform(1, 0, 0, 1, sx0, sy0); // whole-screen-pixel placement
            ctx.drawImage(buf, 0, 0, bw, bh, 0, 0, bw * sa, bh * sd);
          }
        }
      } else {
        ctx.transform(sa, 0, 0, sd, e, f); // compose the affine onto the scene transform
        if (f + sd * tex.height > -30 && f < h + 30) ctx.drawImage(tex, 0, 0);
      }
      ctx.restore();
    }
    if (inside > 0.01 && arrivalT != null) {
      const wc = mixc([246, 249, 252], pal.cloud, 0.18);
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(${wc[0]},${wc[1]},${wc[2]},${(inside * 0.92).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
  // atmospheric haze, densest high (sits over the planes, clears as you drop)
  const hk = ss(30, 560, camAlt);
  if (hk > 0.01) {
    const hz = mixc(pal.skyBot, pal.cloud, 0.4);
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(${hz[0]},${hz[1]},${hz[2]},${(CLOUD.haze * hk * gFade).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}
// ── gas-giant sky: the terrain-free BACKDROP behind the (reused) cloud deck. A vertical gas-gradient
//    sky and a luminous core glow rising from below (no floor). renderArrivalAtmo paints the real cloud
//    planes on top, then renderMorph the ship. ──
function renderGasSky(ctx, w, h) {
  const R = gasRamp || GAS_RAMPS.jovian; // R[0] darkest .. R[5] lightest
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  // sky: light up high, deepening toward the core far below
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, R[5]);
  sky.addColorStop(0.18, R[4]);
  sky.addColorStop(0.42, R[3]);
  sky.addColorStop(0.66, R[2]);
  sky.addColorStop(0.86, R[1]);
  sky.addColorStop(1, R[0]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // core glow: the gas giant's luminous interior, rising from below the frame (no floor to cut it)
  const glow = ctx.createRadialGradient(w * 0.5, h * 1.04, h * 0.06, w * 0.5, h * 1.04, h * 0.62);
  glow.addColorStop(0, R[5] + 'e6');
  glow.addColorStop(0.45, R[5] + '55');
  glow.addColorStop(1, R[5] + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, h * 0.5, w, h * 0.5);
  ctx.restore();
}

function renderSurface(ctx, w, h, opts) {
  if (BW !== w || BH !== h || !terBuf) sizeBuffers(w, h);
  nowT = (opts && opts.time) || 0;

  // Frame timing remains observable for the profiler, but it is diagnostic only.
  // Resolution is changed exclusively by the player settings store.
  const _t0 = window.performance ? window.performance.now() : Date.now();
  if (_lastRenderTime) {
    const frameMs = Math.min(50, _t0 - _lastRenderTime);
    dtEMA += (frameMs - dtEMA) * 0.1;
  }
  _lastRenderTime = _t0;

  if (gasGiantMode) {
    // gas giant: no terrain. Paint the banded atmosphere, then the ship on top. Fixed-cost render,
    // so no terrain buffer is presented; the selected resolution remains untouched.
    HORIZON = Math.round(BH * 0.62);
    computeSun(tod);
    renderGasSky(ctx, w, h); // gas-gradient sky + core glow backdrop (no terrain)
    renderArrivalAtmo(ctx, w, h); // the reused cloud deck IS the atmosphere -- all decks, no fade
    gctx = ctx;
    renderMorph();
    const _gms = (window.performance ? window.performance.now() : Date.now()) - _t0;
    renderEMA += (_gms - renderEMA) * 0.1;
    return;
  }

  const _pp = __perf.on; // gate: when false every _now below is skipped (zero cost)
  const _now = () => (window.performance ? window.performance.now() : Date.now());
  const _tp0 = _pp ? _now() : 0;
  computeSun(tod);
  renderTerrain();
  const _ptTer = _pp ? _now() : 0;
  // ── THE TERRAIN PRESENT ───────────────────────────────────────────────
  // Native resolution (RS 1) is the default and the whole terrain frame is
  // presented 1:1. Lower resolutions are explicit player presets.
  //
  // Distant smoothing is a separate presentation choice. CRISP keeps nearest
  // sampling everywhere. SMOOTH routes only the far band through a fixed
  // half-display-resolution presentation buffer, then interpolates it back to
  // the frame. That makes the choice visible even at Native RS 1 instead of
  // relying on an upscale that does not exist. Terrain sampling itself is
  // unchanged, and the play area remains crisp.
  const splitY = SMOOTH_DISTANT_TERRAIN
    ? Math.min(h, Math.max(0, Math.round(HORIZON + (h - HORIZON) * HORIZON_SOFT_FRAC)))
    : 0;
  const srcSplit = splitY > 0 ? Math.round((splitY / h) * terBuf.height) : 0;
  if (srcSplit > 0) {
    const farW = Math.max(1, Math.ceil(w / 2));
    const farH = Math.max(1, Math.ceil(splitY / 2));
    const farBuf = terrainFarPresentationBuffer(farW, farH);
    if (farBuf) {
      const farCtx = farBuf.getContext('2d');
      farCtx.setTransform(1, 0, 0, 1, 0, 0);
      farCtx.clearRect(0, 0, farW, farH);
      farCtx.imageSmoothingEnabled = true;
      farCtx.imageSmoothingQuality = 'high';
      farCtx.drawImage(terBuf, 0, 0, terBuf.width, srcSplit, 0, 0, farW, farH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(farBuf, 0, 0, farW, farH, 0, 0, w, splitY);
    } else {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(terBuf, 0, 0, terBuf.width, srcSplit, 0, 0, w, splitY);
    }
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    terBuf,
    0,
    srcSplit,
    terBuf.width,
    terBuf.height - srcSplit,
    0,
    splitY,
    w,
    h - splitY,
  );
  ctx.imageSmoothingEnabled = false;
  const _ptBlit = _pp ? _now() : 0;
  gctx = ctx;
  renderArrivalAtmo(ctx, w, h); // cloud deck (under the ship so the ship reads through it)
  const _ptAtmo = _pp ? _now() : 0;
  // nowT / 1000, not tod. Two faults in one line: `tod` is the time-of-day CONSTANT
  // (0.32), so the phase bucket never advanced and a burning wreck was painted once and
  // held that frame forever -- the fire and smoke simply did not move. And nowT is in
  // MILLISECONDS (the scene passes `time: this._t * 1000`, and the lava/foam clock below
  // reads `nowT / 1000`), so handing it over raw would run the bucket at 8000 steps a
  // second: every burning wreck repainting every frame, with the flame cycling 350 times
  // a second. Seconds is the unit this renderer wants.
  renderCaveMouths(); // the ground opens before anything standing on it is drawn
  renderWreckSites(nowT / 1000); // world props before the player's machine
  renderMorph();
  const _ptMorph = _pp ? _now() : 0;

  // measure render cost (EMA), then step RS under the prototype's thresholds.
  const _renderMs = (window.performance ? window.performance.now() : Date.now()) - _t0;
  renderEMA += (_renderMs - renderEMA) * 0.1;
  if (_pp) {
    const _k = 0.1; // same smoothing as renderEMA so the splits track the total
    __perf.terrain += (_ptTer - _tp0 - __perf.terrain) * _k;
    __perf.blit += (_ptBlit - _ptTer - __perf.blit) * _k;
    __perf.atmo += (_ptAtmo - _ptBlit - __perf.atmo) * _k;
    __perf.morph += (_ptMorph - _ptAtmo - __perf.morph) * _k;
    __perf.total += (_renderMs - __perf.total) * _k;
    __perf.rs = RS;
    __perf.fps = dtEMA > 0 ? 1000 / dtEMA : 0;
    __perf.n++;
  }
  if (__terrainParity.on) {
    // render terrain AGAIN into throwaway buffers with this frame's exact inputs; deterministic
    // -> byte-identical to the live render. (the live terData32 is intact: renderMorph reads but
    // never writes it, and the second render's putImageData re-blits the untouched terImg.)
    const _tn = terBuf.width * terBuf.height;
    if (__altN !== _tn) {
      __altPix = new Uint32Array(_tn);
      __altDepth = new Float32Array(_tn);
      __altHeight = new Float32Array(_tn);
      __altN = _tn;
    }
    const _rp = terData32,
      _rd = depthBuf,
      _rh = heightBuf;
    terData32 = __altPix;
    depthBuf = __altDepth;
    heightBuf = __altHeight;
    renderTerrain();
    terData32 = _rp;
    depthBuf = _rd;
    heightBuf = _rh;
    if (__terrainParity.perturb && __altPix.length) __altPix[0] ^= 0xffffff; // sensitivity probe
    let pd = 0,
      dd = 0,
      hd = 0,
      first = -1;
    for (let i = 0; i < _tn; i++) {
      if (terData32[i] !== __altPix[i]) {
        pd++;
        if (first < 0) first = i;
      }
      if (depthBuf[i] !== __altDepth[i]) dd++;
      if (heightBuf[i] !== __altHeight[i]) hd++;
    }
    __terrainParity.frames++;
    if (pd || dd || hd) {
      __terrainParity.diffFrames++;
      if (pd > __terrainParity.pixDiff) __terrainParity.pixDiff = pd;
      if (dd > __terrainParity.depthDiff) __terrainParity.depthDiff = dd;
      if (hd > __terrainParity.heightDiff) __terrainParity.heightDiff = hd;
      if (__terrainParity.sample < 0) __terrainParity.sample = first;
    }
  }
  // Quality is static until the player changes it. Frame timing never writes RS.
}

// ════════════════════════ MORPH layer: the landed rover ════════════════════════
// Places the morph (buggy form) on the terrain where you set down. The voxel
// renderer, palette, and shadow are the shared src/morph/rover.js — this is the
// integration: build palette + faces once, render shadow + sprite into buffers,
// composite onto the terrain at the rover's screen spot with depth-occlusion.
// Renders the driving + airborne rover (squash + lift in) and its liquid interaction
// (water float + lava sink); the mech/ship/walker morphs remain out of scope. Buffers
// are lazy (browser-only).

// project a world point to frame space (re-added — the rover placement needs it)
function projX(wx) {
  return BW / 2 + (wx - cam.x - camShX) * ZV;
}
function projY(wy, wz) {
  return HORIZON + (wy - cam.y) * T_CT * ZV - (wz - camZ - camVert) * T_HS * ZV;
}
function w2sG(wx, wy) {
  return [projX(wx), projY(wy, elevAt(wx, wy))]; // world ground point -> screen
}
// ── voxel-column heightmap terrain: real relief + occlusion at the rover's tilt ──

// ── blit a rover-attached buffer, clearing each column from the crest of any
//    nearer + higher terrain down (terrain depth-occlusion; faithful) ──
function depthClipDraw(buf, destX, destY, dW, dH, relY, baseH, clipY) {
  if (gasGiantMode) {
    // gas giant: no terrain, so no crest occlusion. The depth/height buffers aren't refreshed on this
    // path (renderTerrain is skipped), and clipping the sprite against their stale contents is exactly
    // what made the ship flicker as it banked through a turn. Draw it whole.
    gctx.drawImage(buf, 0, 0, buf.width, buf.height, destX, destY, dW, dH);
    return;
  }
  const bw = buf.width,
    bh = buf.height;
  const TBWp = terBuf.width,
    TBHp = terBuf.height;
  const bottom = destY + dH;
  const scanRows = Math.min(TBHp, ((bottom / RS) | 0) + 1);
  const bctx = buf.getContext('2d');
  const dThresh = relY + 1.5;
  // Occlusion ramps in smoothly over a height band above the element's base instead of a
  // hard on/off at +HOCC -- that hard gate was the residual pop at the rim/ground edge.
  // The band is wide so even a steep inner wall ramps over several frames, not one.
  const hLo = baseH + 1.5,
    hHi = baseH + 11,
    hSpan = hHi - hLo;
  const txLo = Math.max(0, (destX / RS) | 0),
    txHi = Math.min(TBWp - 1, ((destX + dW) / RS) | 0);
  const crestByTx = [];
  for (let tx = txLo; tx <= txHi; tx++) {
    let crest = bottom;
    let prevD = -1e9;
    for (let ty = 0; ty < scanRows; ty++) {
      const i = ty * TBWp + tx;
      const d = depthBuf[i];
      if (d > dThresh) {
        // first (topmost) nearer pixel: in this projection the highest terrain projects
        // highest, so its height is the rim crest -> the occlusion weight.
        const denom = d - prevD;
        const frac = denom > 1e-6 && prevD < dThresh ? (dThresh - prevD) / denom : 0;
        let crestRow = (ty - 1 + frac) * RS;
        if (crestRow < 0) crestRow = 0;
        let w = (heightBuf[i] - hLo) / hSpan;
        if (w < 0) w = 0;
        else if (w > 1) w = 1;
        w = w * w * (3 - 2 * w); // smoothstep: continuous onset, no threshold pop
        crest = bottom - w * (bottom - crestRow);
        break;
      }
      prevD = d;
    }
    crestByTx[tx - txLo] = crest;
  }
  for (let rx = 0; rx < bw; rx++) {
    const fxf = destX + (rx * dW) / bw;
    if (fxf < 0 || fxf >= BW) continue;
    const txf = fxf / RS;
    let tlo = txf | 0;
    if (tlo < txLo) tlo = txLo;
    if (tlo > txHi) tlo = txHi;
    const c0 = crestByTx[tlo - txLo];
    const c1 = tlo + 1 <= txHi ? crestByTx[tlo + 1 - txLo] : c0;
    const crest = c0 + (c1 - c0) * (txf - tlo); // horizontal lerp
    const cl = clipY !== undefined && clipY < crest ? clipY : crest; // hide below the lava line
    if (cl < bottom) {
      const lc = Math.max(0, (((cl - destY) * bh) / dH) | 0);
      if (lc < bh) bctx.clearRect(rx, lc, 1, bh - lc);
    }
  }
  gctx.drawImage(buf, 0, 0, bw, bh, destX, destY, dW, dH);
}

// ── rover render state + buffers (lazy; browser-only) ──
const ROVER_SCALE = 1.15; // slight zoom on the machine (Mac's call)
let ROVER_ANCHOR = 0; // wheel-contact row in roverBuf (derived from its height)
let roverBuf = null,
  shadowBuf = null,
  flameBuf = null,
  tiltBuf = null,
  enemyBuf = null, // enemy body blit target — shares roverBuf geometry (proto 490-496)
  enemyShadowBuf = null,
  enShCtx = null,
  ENEMY_PAL = null, // crimson hostile palette (ALLIANCE with the blue channels swapped, proto 501-519)
  shCtx = null,
  flCtx = null,
  RC = null,
  roverFaces = null;
let gctx = null; // the frame ctx the rover composites onto (set by renderSurface)
// the buggy: position + the full grounded-driving physics state (faithful to the
// prototype's rover form, now incl. air/launch). Morph/ship/walker fields land with those.
const buggy = {
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0, // vertical velocity (launch / fall)
  air: false, // airborne (launched off a crest or drop-off)
  lavaSink: 0, // depth settled into lava (0..18 world-u; drives render submersion)
  heading: 0,
  facing: 1,
  wheelRot: 0,
  pitch: 0, // terrain-slope pitch (eased)
  pitchOut: 0, // pitch + accel weight-transfer + idle bob (fed to the sprite)
  roll: 0, // terrain-slope roll (eased)
  rollOut: 0, // roll + turn lean (fed to the sprite)
  sq: 0, // suspension squash (landings; decays to 0)
  susp: [0, 0, 0, 0, 0, 0], // per-wheel compression
  prevGz: 0,
  prevSpeed: 0,
  prevHeading: 0,
  accSm: 0, // smoothed acceleration (weight transfer)
  accPitch: 0,
  turnRoll: 0,
  brake: 0,
  form: 0, // 0 = rover, 1 = walker (target the morph eases toward)
  morph: 0, // eased 0..1 toward form (the transformation; staged inside buildWalker)
  walkPh: 0, // walk-cycle phase, advances with distance travelled
  wasAir: false, // true while airborne / just morphed — breaks the tire ribbon at that seam (proto 440)
  airAnim: 0, // eased airborne weight for the bot's jump pose
  rollBoost: false, // bot -> vehicle dive: hit the ground rolling (kinetic morph)
  boostHeat: 0, // sole/gauntlet afterglow: 1 while firing, decays after cutoff
  morphS: 0, // eased ship-axis morph (0 ground forms .. 1 ship)
  bankS: 0, // smoothed banking roll (ship turns); 0 for rover/walker
  formS: 0, // ship axis target (0 ground forms, 1 ship)
  morphRoute: null, // bot <-> ship routes THROUGH the buggy (no part teleports); queued form
  flightFloor: null, // ship flight: eased terrain floor the hover altitude rides above
  hoverZ: 0, // ship flight: eased hover altitude above the floor
  climbS: 0, // ship flight: eased climb rate (feeds the nose-trim pitch)
  gearS: 1, // landing gear 0 up .. 1 down (eases by taxi speed)
};
// ── RENDER FEATURE REGISTRY (Gate Housekeeping Arc S5) ──────────────────────
// One flag per world-feature render path, consulted at each path's single choke
// point. Two jobs: (1) the golden-coverage law -- every flag here must MOVE at
// least one parity scenario when turned off, proven by
// test-harness/golden-coverage.mjs -- and (2) the extraction seam map: each
// surfaceWorld slice takes its flag with it when it moves out. Gameplay never
// touches these; they exist for the harness (window.__renderFeatures).
export const RENDER_FEATURES = {
  wrecks: true,
  caveMouths: true,
  atmo: true,
  eventRings: true,
  extractor: true,
};
if (typeof window !== 'undefined') window['__renderFeatures'] = RENDER_FEATURES;

// dev/test: teleport the player onto the nearest encounter zone so the normal seal path fires
// next update (forces a combat wave for in-combat perf/parity measurement). no-op if no walkable
// zone is in range. side-effect only -- the real seal + spawn run through the live update path.
if (typeof window !== 'undefined')
  window['__forceWave'] = () => {
    // the seal only fires in the grounded, fully-morphed WALKER form -> force it (shared
    // with the extraction begin path via forceWalker, so the recipe lives in one place)
    forceWalker();
    const walk = (x, y) => {
      const z = elevAt(x, y);
      if (tempAmt > 0 && z < WATER_LVL + 2) return false;
      const gx = elevAt(x + 6, y) - elevAt(x - 6, y);
      const gy = elevAt(x, y + 6) - elevAt(x, y - 6);
      return Math.hypot(gx, gy) < 10;
    };
    const near = zonesNear(buggy.x, buggy.y, ZONE_CELL, SEED, walk, 8);
    if (near && near.length) {
      buggy.x = near[0].x;
      buggy.y = near[0].y;
      buggy.z = elevAt(buggy.x, buggy.y);
      buggy.vz = 0;
      return true;
    }
    return false;
  };
// dev/test: stand the player at the nearest cave mouth, so a capture can look at one
// without hunting for it. Sibling of __gotoWreck and __forceWave.
if (typeof window !== 'undefined')
  window['__gotoMouth'] = (back = 0) => {
    const near = mouthsNear(buggy.x, buggy.y, MOUTH_CELL, SEED, null, 6)
      .filter((m) => mouthSpotOk(m))
      .map((m) => ({ m, d: Math.hypot(m.x - buggy.x, m.y - buggy.y) }))
      .sort((a, b) => a.d - b.d);
    if (!near.length) return null;
    const { m } = near[0];
    const px = m.x;
    const py = m.y - Math.max(1, back);
    buggy.x = px;
    buggy.y = py;
    buggy.z = elevAt(px, py);
    buggy.vz = 0;
    cam.x = px;
    cam.y = py;
    return { dist: Math.hypot(m.x - px, m.y - py), w: m.w };
  };
// dev/test: put the player a chosen distance from the nearest wreck of a given state, so
// a capture can show the same site at several LODs without driving to it. `back` is how
// far short of the site to stop, along the approach line. Side-effect only; the render
// path is untouched. Returns the real distance achieved, or null if no such site is near.
if (typeof window !== 'undefined')
  window['__gotoWreck'] = (state, back = 0) => {
    const all = wrecksNear(buggy.x, buggy.y, WRECK_CELL, SEED, null, 6)
      .filter((w) => !state || w.state === state)
      .map((w) => ({ w, d: Math.hypot(w.x - buggy.x, w.y - buggy.y) }))
      .sort((a, b) => a.d - b.d);
    if (!all.length) return null;
    const { w } = all[0];
    // approach from the south so the site sits up-screen and the plume has room
    const px = w.x;
    const py = w.y - Math.max(1, back);
    buggy.x = px;
    buggy.y = py;
    buggy.z = elevAt(px, py);
    buggy.vz = 0;
    cam.x = px;
    cam.y = py;
    return { dist: Math.hypot(w.x - px, w.y - py), form: w.form, state: w.state };
  };
// dev/test: read live combat state (arena sealed? how many enemies alive?) for in-combat
// perf/parity measurement.
if (typeof window !== 'undefined')
  window['__combat'] = () => ({
    arena: !!arena,
    enemies: enemies.filter((e) => !e.dead).length,
  });
// dev/test: read the active terrain biome (which feature is driving the raster) so a parity
// sweep can confirm it covers each branch.
if (typeof window !== 'undefined')
  window['__biome'] = () => ({
    lava: lavaAmt,
    temp: tempAmt,
    barren: barrenAmt,
    ice: iceAmt,
    crater: craterAmt,
  });
// ── driving constants. ACCEL/MAX/FRIC are now per-form (set in updateMorph: the walker drives
//    ARCADE — sharp in, quick stop, low top speed); the slope/camera/air constants are shared. ──
const GSLOPE = 130, // gravity along the grade (base gravity; body-gravity scaling is later)
  PITCHG = 0.05, // slope -> pitch gain
  ROLLG = 0.05, // slope -> roll gain
  LOOK_K = 0.35, // camera look-ahead factor
  GRAV = 42, // air gravity (world u/s^2; the Normal-gravity default, matching GSLOPE)
  DROOP = 1.3, // suspension droop when airborne (wheels hang)
  JUMP_V = 30; // reference launch velocity — normalizes the booster-flame intensity (proto 597)
const WHO = []; // the ISSUED machine's 6 wheel offsets (model space): ROVER.WX x ±ROVER.TY
for (const _wx of ROVER.WX) {
  WHO.push([_wx, -ROVER.TY]);
  WHO.push([_wx, ROVER.TY]);
}

// The wheel offsets of the machine currently being driven.
//
// This was the constant above, six entries, and wiring a claimed morph exposed why that
// could not stay: procedural buggies run 4, 6, 8 or 10 wheels, and 14% of them tag a
// wheel past index 5. The renderer reads `susp[f.w]`, so a wheel the suspension array
// did not cover resolved to `undefined` and put NaN straight into a vertex -- measured,
// not inferred.
//
// The ordering here has to match how buildProcBuggy emits its tags, which is axle by
// axle, -ty then +ty. That is the same pattern the issued machine's WHO uses, so the two
// agree by construction rather than by coincidence.
function wheelOffsets() {
  if (!playerSpec) return WHO;
  const b = playerSpec.body.buggy;
  const W = b.wheels;
  const pairs = W.count / 2;
  const span = b.len * 0.62;
  const out = [];
  for (let i = 0; i < pairs; i++) {
    const wx = pairs === 1 ? 0 : span - (2 * span * i) / (pairs - 1);
    out.push([wx, -W.ty]);
    out.push([wx, W.ty]);
  }
  return out;
}
function sizeMorphBuffers() {
  roverBuf = document.createElement('canvas');
  roverBuf.width = 96;
  roverBuf.height = 84;
  shadowBuf = document.createElement('canvas');
  shadowBuf.width = 168;
  shadowBuf.height = 126;
  shCtx = shadowBuf.getContext('2d');
  flameBuf = document.createElement('canvas'); // booster-flame plume buffer (proto 475-477)
  flameBuf.width = 28;
  flameBuf.height = 34;
  flCtx = flameBuf.getContext('2d');
  tiltBuf = document.createElement('canvas'); // rotated-ship compositing buffer (proto 468-470)
  tiltBuf.width = 120;
  tiltBuf.height = 120;
  ROVER_ANCHOR = Math.round(roverBuf.height * (27 / 42));
  RC = makePalette('ALLIANCE');
  // the issued hero unless a morph has been claimed, in which case the same procedural
  // path every wreck buggy now uses
  roverFaces = playerSpec ? buildProcBuggy(RC, playerSpec) : buildRover(RC);
  // Bake the morph atlas for THIS spec. ~475ms once, against 0.85-1.23 ms every
  // frame for the rest of the run.
  morphAtlas = null;
  if (playerSpec && typeof document !== 'undefined') {
    try {
      morphAtlas = bakeMorph(
        { buildWalker, buildShip, makePalette, renderRoverSprite },
        playerSpec,
        (w, h) => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          return c;
        },
        {
          cellW: roverBuf.width,
          cellH: roverBuf.height,
          scale: ROVER_SCALE,
          sunDeg: (SUN.az * 180) / Math.PI,
          anchorY: ROVER_ANCHOR,
        },
      );
    } catch {
      morphAtlas = null; // a failed bake must not cost the frame; the live path stands
    }
  }
  // enemy bodies are rover-class: they SHARE the player buffer geometry (deriving from roverBuf
  // kills the anchor-desync class). ENEMY_PAL = ALLIANCE with the blue identity channels swapped
  // for a hostile crimson, so enemies light + shade correctly like any build. (proto 490-519)
  enemyBuf = document.createElement('canvas');
  enemyBuf.width = roverBuf.width;
  enemyBuf.height = roverBuf.height;
  enemyShadowBuf = document.createElement('canvas');
  enemyShadowBuf.width = shadowBuf.width;
  enemyShadowBuf.height = shadowBuf.height;
  enShCtx = enemyShadowBuf.getContext('2d');
  ENEMY_PAL = (() => {
    const p = makePalette('ALLIANCE');
    const e = {};
    for (const k in p) e[k] = p[k].slice();
    const red = {
      hullB: [168, 44, 46],
      hullD: [96, 24, 28],
      bodyS: [168, 44, 46],
      bodyD: [96, 24, 28],
      deck: [168, 44, 46],
      glass: [212, 150, 120],
      light: [255, 180, 150],
    };
    for (const k in red) if (e[k]) e[k] = red[k];
    return e;
  })();
}

// render the landed rover (planar shadow + voxel sprite) onto the frame, occluded by terrain
function surfaceProfile(feature, v) {
  const r = v.ramp.map(hex);
  const acc = hex(v.accent);
  const s = {
    trackCol: mixc(r[1], r[0], 0.35),
    trackAlpha: 0.5,
    treadCol: r[0],
    treadAlpha: 0.4,
    dustCol: r[4],
    dustAmt: 1.0,
    dustRise: 1.0,
    dustGrav: 30,
    ember: false,
    emberCol: acc,
    glint: false,
  };
  switch (feature) {
    case 'craters': // fine low-gravity regolith: deep prints, floaty pale dust
      s.dustCol = r[4];
      s.dustRise = 1.6;
      s.dustGrav = 18;
      s.dustAmt = 1.15;
      break;
    case 'dunes': // loose sand: clear ruts, lots of kickup
      s.dustCol = r[4];
      s.dustAmt = 1.5;
      s.dustRise = 1.15;
      s.trackAlpha = 0.55;
      break;
    case 'ice': // hard ice: faint scrape, sparse chips that fall fast
      s.trackCol = mixc(r[2], acc, 0.35);
      s.trackAlpha = 0.3;
      s.treadAlpha = 0.22;
      s.dustCol = r[5];
      s.dustAmt = 0.5;
      s.dustRise = 0.4;
      s.dustGrav = 55;
      s.glint = true; // icy chips catch the light
      break;
    case 'lava': // basalt/ash: dark prints + glowing embers
      s.trackCol = r[0];
      s.trackAlpha = 0.55;
      s.dustCol = r[2];
      s.dustAmt = 0.85;
      s.ember = true;
      break;
    case 'flora': // soil/turf: scuffed dark prints, accent-tinted scuff
      s.trackCol = mixc(r[1], r[0], 0.45);
      s.dustCol = mixc(r[3], acc, 0.25);
      s.dustAmt = 0.95;
      break;
  }
  return s;
}
let surf = null; // active surface FX palette (set in createSurface)
const dust = []; // kicked-up debris particles
const ripples = []; // expanding surface rings where the rover disturbs water/lava (proto 1138)
const tracks = []; // ground tracks: rover tire ribbons + walker footprints, age-faded (proto 1135)
let beamReach = 30; // headlight throw, eased toward the beam's terrain-raycast hit (read by litGlow + the cone)
const HOCC = 4; // height a rim must exceed the element's base by, to occlude (world units)
function occluded(sx, sy, relY, baseH) {
  const tx = (sx / RS) | 0,
    ty = (sy / RS) | 0;
  if (tx < 0 || ty < 0 || tx >= terBuf.width || ty >= terBuf.height) return false;
  const i = ty * terBuf.width + tx;
  return depthBuf[i] > relY + 1.5 && heightBuf[i] > baseH + HOCC;
}
// ── on-foot drive: the joystick walks / runs the figure (no morph physics);
//    it faces its travel and the gait turns over with speed.
function driveFigure(dt, joy) {
  // THE MOTION IS SHARED (src/morph/drive.js). It lived here, and the cavern drove with the
  // MORPH's driveWalker instead -- so the two agreed on a top speed and on nothing else. One
  // function now, so a person moves the same underground as above.
  // shallow water wades and deep ocean walls off, and a sinkhole is a HOLE: you walk to its
  // rim and stop. Entry is the interact button, so nothing needs to walk in.
  const st = {
    x: buggy.x,
    y: buggy.y,
    heading: buggy.heading,
    mov: figMov,
    run: figRun,
    phase: figPhase,
  };
  driveFoot(
    st,
    (joy && joy.x) || 0,
    (joy && joy.y) || 0,
    dt,
    (x, y) => !inDeepWater(x, y) && !inCaveHole(x, y),
  );
  buggy.x = st.x;
  buggy.y = st.y;
  buggy.heading = st.heading;
  figMov = st.mov;
  figRun = st.run;
  figPhase = st.phase;
  // camera tracks the figure (the morph's own follow is skipped on foot)
  cam.x += (buggy.x - cam.x) * Math.min(1, dt * 8);
  cam.y += (buggy.y - cam.y) * Math.min(1, dt * 8);
  camZ += (elevAt(buggy.x, buggy.y) - camZ) * Math.min(1, dt * 5); // track ground height so the figure does not drift vertically over relief
}

// ── on-foot: paint the piloted starfarer (the npc-editor figure) at the morph's
//    ground spot, at the locked height, through the same voxel renderer the morph uses.
function renderFigure() {
  if (!figureBuf) {
    figureBuf = document.createElement('canvas');
    figureBuf.width = 64;
    figureBuf.height = 64;
    FIG_PAL = figurePalette();
  }
  const e = elevAt(buggy.x, buggy.y);
  const sx = projX(buggy.x),
    sy = projY(buggy.y, e);
  const N = figureBuf.width;
  const fc = figureBuf.getContext('2d');
  fc.clearRect(0, 0, N, N);
  const faces = buildFigure(FIG_PAL, { mov: figMov, phase: figPhase, run: figRun });
  renderRoverSprite(figureBuf, faces, FIG_PAL, {
    heading: buggy.heading - Math.PI / 2, // the figure model faces a quarter-turn off the rover's; align it to travel
    scale: FIG_PX / 16,
    sun: (SUN.az * 180) / Math.PI,
    bands: 4,
    anchorY: N * 0.92,
  });
  // soft contact shadow UNDER the figure: destination-over fills it in behind the
  // figure (renderRoverSprite's putImageData would erase a pre-drawn shadow), so the
  // single depthClipDraw below occludes the shadow together with the figure's feet.
  const shR = FIG_PX * 0.42;
  const fx = N / 2,
    fy = N * 0.92; // feet anchor in buffer space (maps to sx, sy on screen)
  const sg = fc.createRadialGradient(fx, fy, 0, fx, fy, shR);
  sg.addColorStop(0, 'rgba(5,7,14,0.42)');
  sg.addColorStop(1, 'rgba(5,7,14,0)');
  fc.globalCompositeOperation = 'destination-over';
  fc.fillStyle = sg;
  fc.beginPath();
  fc.ellipse(fx, fy, shR, shR * 0.45, 0, 0, Math.PI * 2);
  fc.fill();
  fc.globalCompositeOperation = 'source-over';
  gctx.imageSmoothingEnabled = false;
  const relY = buggy.y - cam.y;
  depthClipDraw(
    figureBuf,
    Math.round(sx - N / 2),
    Math.round(sy - N * 0.92),
    N,
    N,
    relY,
    e,
    undefined,
  );
}

// ── on-foot: the morph stays parked + visible where you stepped out. Re-blit the
//    rover's last-rendered sprite + cast shadow (frozen in roverBuf / shadowBuf) at the
//    snapshotted spot, projected through the live camera so it recedes and occludes with
//    terrain as the figure walks off. A static pose is right for a parked machine.
function renderParkedMorph() {
  if (!roverBuf || !shadowBuf) return;
  if (Math.abs(parkY - cam.y) > BH * 1.5 || Math.abs(parkX - cam.x) > BW * 1.5) return;
  let gzr = roverGroundH(parkX, parkY);
  if (tempAmt > 0 && gzr < WATER_FLOOR) gzr = WATER_FLOOR;
  const sgx = projX(parkX);
  const groundSY = projY(parkY, gzr);
  const relY = parkY - cam.y;
  // cast shadow (shadowBuf already carries the ROVER_SCALE * ZV scale)
  const sbw = shadowBuf.width,
    sbh = shadowBuf.height;
  const sox = sbw * 0.5,
    soy = sbh * 0.62;
  const hz = Math.hypot(SUN.dir[0], SUN.dir[1]) || 1e-4;
  const tEl = Math.max(0.32, SUN.dir[2] / hz);
  const shA = 0.46 * Math.max(0.3, Math.min(1, tEl * 1.6));
  if (shA > 0.012) {
    gctx.globalAlpha = shA;
    depthClipDraw(
      shadowBuf,
      Math.round(sgx - sox),
      Math.round(groundSY + 1 - soy),
      sbw,
      sbh,
      relY,
      gzr,
    );
    gctx.globalAlpha = 1;
  }
  // body sprite at the rest blit the live render uses (sq = 0, no tilt / lift)
  const baseW = roverBuf.width;
  depthClipDraw(
    roverBuf,
    Math.round(sgx - (baseW * ZV) / 2),
    Math.round(groundSY - ROVER_ANCHOR * ZV),
    Math.round(baseW * ZV),
    Math.round(roverBuf.height * ZV),
    relY,
    gzr,
    undefined,
  );
  // in-range cue: a soft amber ground ring pulses under the parked morph when the figure is
  // close enough to climb in, so the enter action is legible (tapping out of range is a no-op)
  if (Math.hypot(buggy.x - parkX, buggy.y - parkY) <= MOUNT_RANGE) {
    const pulse = 0.5 + 0.5 * Math.sin(nowT * 0.005);
    const rx = baseW * ZV * 0.46 * (0.93 + 0.07 * pulse);
    gctx.save();
    gctx.globalAlpha = 0.22 + 0.32 * pulse;
    gctx.strokeStyle = 'rgba(255, 198, 116, 1)';
    gctx.lineWidth = 2;
    gctx.beginPath();
    gctx.ellipse(sgx, groundSY, rx, rx * 0.4, 0, 0, Math.PI * 2);
    gctx.stroke();
    gctx.restore();
  }
}

// ── morph <-> on-foot toggle (the action button's out-of-combat job). No mode
//    change during a sealed fight.
function exitMorph() {
  if (gasGiantMode) return false; // no surface to step out onto inside a gas giant
  if (arena || onFoot) return false;
  // only step out of a grounded, settled morph: not mid-jump (#1), and not mid rover<->walker
  // transform or mid ground<->ship morph (#5), so the frozen parked sprite is a clean rest pose
  if (buggy.air || buggy.morphS > 0.05 || Math.abs(buggy.morph - buggy.form) > 0.02) return false;
  onFoot = true;
  parkX = buggy.x; // snapshot the morph's spot; it stays parked + visible while on foot
  parkY = buggy.y;
  parkHeading = buggy.heading;
  buggy.vx = buggy.vy = buggy.vz = 0; // park at rest so it does not lurch on re-entry
  // neutralize the morph-driven camera offsets: updateMorph (which recomputes them
  // each frame) is skipped on foot, so without this an exit while moving freezes a
  // small bob/shake offset on the figure view. resetMorphState zeros the same set.
  camVert = camShX = camBob = camShakeAmp = camKickX = camKickY = 0;
  return true;
}
function enterMorph() {
  if (arena || !onFoot) return false;
  // climb back into the parked morph: the figure has to be standing at it (it stays put;
  // no teleport-to-you). Out of range, the tap is a no-op and you walk back to it.
  if (Math.hypot(buggy.x - parkX, buggy.y - parkY) > MOUNT_RANGE) return false;
  onFoot = false;
  // re-take the morph exactly where + how it was parked, matching the frozen parked sprite
  buggy.x = parkX;
  buggy.y = parkY;
  buggy.heading = parkHeading;
  buggy.z = elevAt(buggy.x, buggy.y);
  buggy.vz = 0;
  buggy.air = false;
  return true;
}
function isOnFoot() {
  return onFoot;
}
// FLIGHT is the ship axis being past halfway (morphS > 0.5): a ground form (rover or walker,
// morphS <= 0.5) or on foot is NOT flying. The extraction prompt and the begin action gate on
// this -- you cannot arm a seam from the air, only over it.
function isFlying() {
  return !onFoot && buggy.morphS > 0.5;
}
// Force the grounded WALKER (bot) form from wherever you are -- on foot, in the rover, or in
// flight. The extraction seal only fires in the fully-morphed walker on the ground (the drive
// spells this out where it forces a wave), so beginning an extraction has to put you there or
// the encounter cannot seal. This is the recipe the __forceWave debug hook used, lifted out so
// the begin path and the hook share ONE definition instead of drifting: pin both morph axes to
// the walker and clear the ship axis and the air flag, so updateMorph holds the bot pose rather
// than easing back toward whatever you were. If you were on foot, climb back into the machine
// first (it is parked where you left it), because the walker is a form of the machine.
function forceWalker() {
  if (onFoot) onFoot = false; // re-take the parked machine; the walker is the machine's form
  buggy.form = 1; // walker target
  buggy.morph = 1; // transformation complete
  buggy.morphS = 0; // ground axis, not ship
  buggy.formS = 0; // ship-axis target cleared, so it does not ease back toward flight
  buggy.air = false;
  buggy.vx = buggy.vy = buggy.vz = 0;
}
// Unconditional dismount for the cavern descent (Mac 2026-07-22: "you can't take your morph
// into a cavern ... entering forces you out of the morph automatically"). exitMorph refuses
// mid-jump / mid-transform because those make an ugly parked sprite; the descent does not
// care, because the machine is parked and then the whole scene changes to the cavern, so
// nothing renders the awkward frame. This parks the morph where it stands and puts the
// pilot on foot no matter the current morph state, so the surface you return to has the
// machine waiting at the mouth and you standing beside it.
function forceDismount() {
  if (onFoot) return false;
  onFoot = true;
  parkX = buggy.x;
  parkY = buggy.y;
  parkHeading = buggy.heading;
  buggy.vx = buggy.vy = buggy.vz = 0;
  buggy.air = false;
  camVert = camShX = camBob = camShakeAmp = camKickX = camKickY = 0;
  return true;
}

// ── WRECK SITES: derelict morphs found out on the surface ────────────────────
//
// Placement comes from wreckSites (pure, hash-gated, nothing stored). This owns
// only the drawing, and the drawing is dominated by one problem: a critical wreck
// is around 740 faces against the player's 400, and several can be in view at
// once. Rebuilding and re-rendering all of them every frame is not affordable.
//
// Three things keep it cheap:
//
//   BUILD ONCE. The machine behind a site never changes, so its spec and base
//   geometry are built the first time it comes into view and cached against the
//   site key forever. This is the expensive half and it happens once.
//
//   REPAINT ON A BUCKET. Only the fire moves, so the sprite is re-rendered when
//   the phase bucket changes rather than every frame -- eight steps a second,
//   which is more than a distant flame needs.
//
//   LOD BY DISTANCE. Past WRECK_FULL_DIST the hull is a handful of pixels and not
//   worth 740 faces, so a distant site draws its smoke column only, straight to
//   canvas with no geometry at all. That is also the right READ: smoke on the
//   horizon resolving into a hull as you close on it is exactly how a wreck
//   should announce itself, and only fresh wrecks burn, so the lead expires.
const wreckCache = new Map(); // key -> { faces, buf, bucket }
const wreckWalkCache = new Map(); // key -> boolean (terrain is static, as with zones)
const WRECK_FULL_DIST = 620; // inside this, draw the machine; outside, plume only
// In FLIGHT the ground is surveyed from altitude, so the 620 ground cutoff would hide most
// wrecks (see renderWreckSites). The on-screen bounds cull is the real limiter there, so this
// is set well past the widest on-screen ground extent at cruise: any wreck that is visible at
// all draws its full hull rather than degrading to plume-or-nothing. The sprite is cached, so
// the extra draws are blits, not rebuilds.
const WRECK_FLIGHT_DIST = 6000;
const WRECK_PX = 46; // buffer half-size for a wreck sprite
// Ground-contact row as a FRACTION of the buffer, so the render and the blit read one
// number. Low, because the smoke column needs headroom above the hull.
const WRECK_ANCHOR = 0.72;

// ── THE PLAYER'S MACHINE ─────────────────────────────────────────────────────
//
// null means the ISSUED machine: `buildRover`'s hand-built hero, which is what every
// run starts in. Mac's call, 2026-07-20 -- fixed on starting, not rolled.
//
// The reason is that finding has to be the event. Q6 calls a found morph "a
// read-on-approach gamble" and makes ownership mean surviving the extraction; none of
// that reads without a baseline to compare against. Start on a rolled machine and a
// found one is just a different roll. Start on the issued one and EVERY variation the
// player ever sees is something they went and got, which is also what makes "function
// must be legible in form" work -- legibility needs a reference silhouette.
//
// It is also not a downgrade dodge: the hand-built hero is 698 faces against a
// procedural mean of 376 and a procedural MAX of 681, so putting the starter on a
// generated spec would visibly lose detail.
//
// Once a spec is set, the same three forms build from it exactly as a wreck does. So
// this one branch carries the whole decision: issued until you claim something.
let playerSpec = null;
// ── THE BAKED MORPH ────────────────────────────────────────────────────────
// Baked once when the spec is known (the body is procedural, so there is nothing
// to bake earlier), then blitted instead of rebuilt. See src/morph/morphBake.js.
//
// IT CANNOT SERVE EVERY FRAME, and pretending otherwise would be the bug. The
// live path passes pitch, roll and per-wheel suspension -- continuous terrain
// response that is not an axis of the atlas. So the blit is used only when the
// machine is close to neutral, and the live build runs otherwise. On flat ground
// that is most frames; on broken ground it is few, which is correct: the rebuild
// is what makes the machine respond to terrain at all.
let morphAtlas = null;
const MORPH_FLAT = 0.06; // radians of pitch/roll still served by the atlas
let morphBlits = 0,
  morphBuilds = 0; // hit-rate counters, read by flightDebug

// Set the machine the player is piloting. null restores the issued one. The caller owns
// what this means -- claiming a found morph, or reverting on death -- this only decides
// what gets built.
function setPlayerMorph(spec) {
  playerSpec = spec || null;
  // Identity, geometry, atlas and suspension are one machine. Invalidating only the
  // geometry left the old parked morph's runtime paired with the newly claimed spec,
  // then renderMorph consumed `roverFaces = null` on re-entry.
  roverFaces = null;
  morphAtlas = null;
  buggy.susp = wheelOffsets().map(() => 0);
  return playerSpec;
}

function getPlayerMorph() {
  return playerSpec;
}
let WRECK_PAL = null;

// ── CAVE MOUTHS: the surface end of a cavern (Cavern Integration Arc, Phase A) ───────────
// Placement is caveMouths' (pure, hash-gated, nothing stored); this owns only the drawing.
// The treatment is Mac's pick of four on the tuner: a SINKHOLE -- a ring of broken rock
// around a hole falling inward, which is the one that reads from directly above, and the
// surface camera often is.
//
// Cheap by construction. There is no geometry to build and nothing to cache: a mouth is an
// ellipse of banded fill and a scatter of rock blocks, both derived from its own cell so they
// never crawl. That is the whole reason the wreck renderer's three-part cache is not repeated
// here -- there is nothing expensive to keep.
const mouthWalkCache = new Map();
// A LAVA RIVER IS NOT GROUND. riverField only exists where lavaAmt > 0, and it is a
// separate field from the water level the checks above test -- a lava surface sits at
// RV_LVL = -5, above WATER_LVL, so nothing was rejecting it. Measured on a lava world,
// 20.1% of mouths fell inside the river corridor and 9.2% opened directly on the glowing
// surface.
//
// The levee is excluded too, not just the lava. RV_OUT is the outer foot of the bank, and
// a hole punched through the raised wall holding a lava river back reads as a mistake
// even when the ground is technically solid.
const _spotAux = { riverLava: 0, riverSpill: 0, riverDist: 0 };
function inRiverCorridor(x, y) {
  if (lavaAmt <= 0) return false;
  _spotAux.riverDist = Infinity;
  riverField(x, y, _spotAux);
  return _spotAux.riverDist < RIVER_CLEAR;
}
const RIVER_CLEAR = 52; // RV_OUT: lava surface plus the full levee

function mouthSpotOk(m) {
  const key = m.ci + ':' + m.cj;
  let ok = mouthWalkCache.get(key);
  if (ok === undefined) {
    const zc = elevAt(m.x, m.y);
    const gx = elevAt(m.x + 6, m.y) - elevAt(m.x - 6, m.y);
    const gy = elevAt(m.x, m.y + 6) - elevAt(m.x, m.y - 6);
    // the same verdict a wreck gets: no water, no cliff face, and no lava river. A cave
    // mouth under the sea is not a place you walk into, and neither is one in a lava flow.
    ok =
      !(tempAmt > 0 && zc < WATER_LVL + 2) && Math.hypot(gx, gy) < 10 && !inRiverCorridor(m.x, m.y);
    mouthWalkCache.set(key, ok);
  }
  return ok;
}

// ── WALKING INTO A MOUTH ─────────────────────────────────────────────────────────────────
// The scene polls this the way it polls isExiting(): the world knows where the player is and
// where the openings are, and answers whether those coincide. It does not act -- deciding to
// change scene belongs to the scene, and a world that transitions itself is a world you
// cannot test without a runtime.
//
// ON FOOT ONLY. You walk into a cave, you do not drive into one: the machine is the wrong
// shape for a hole in the ground, and the cavern's own player is the WALKER (m: 1, pinned).
// Requiring the player to be out of the rover also means the entry radius can stay small
// without a vehicle skidding through it at 150 units a second.
// Is this point inside a cave mouth's hole? The rover is blocked too: a machine does not
// drive over a sinkhole any more than a person walks over one.
function inCaveHole(x, y) {
  const near = mouthsNear(x, y, MOUTH_CELL, SEED, null, 1);
  for (const m of near) {
    if (!mouthSpotOk(m)) continue; // a mouth the ground rejected was never drawn
    if (inMouthHole(m, x, y)) return true;
  }
  return false;
}

// Where a mouth sits ON SCREEN, for the cave transition to open from. The surface drew that
// sinkhole, so it is the only thing that knows -- and a transition that recomputes a
// projection is one that can disagree with the picture it is leaving.
/**
 * Put the player back on the ground at a cave mouth, climbing out. Mirrors the wreck
 * approach helper: stand SOUTH of it so the mouth sits up-screen, which is the direction this
 * camera looks -- come out facing the hole you just left rather than with your back to it.
 * Called by SurfaceScene when it is entered with a cavern return address.
 */
export function placeAtMouth(x, y, back = 40) {
  const px = x,
    py = y + Math.max(1, back);
  buggy.x = px;
  buggy.y = py;
  buggy.z = elevAt(px, py);
  buggy.vz = 0;
  buggy.heading = -Math.PI / 2; // facing the mouth, which is north of here
  cam.x = px;
  cam.y = py;
  onFoot = true; // you climbed out on foot; the machine is where you left it
  return { x: px, y: py };
}

/**
 * The cavern a mouth opens, and the mouth you come out of (Cavern Integration Arc, Phase C).
 * Asked HERE rather than in the scene because the pairing needs two things only this module
 * has: the planet's placement SEED, and mouthSpotOk -- a partner that failed its siting was
 * never drawn, and surfacing inside a cliff is worse than a dead end.
 */
export function cavernForMouth(m) {
  return cavernFor(m, MOUTH_CELL, SEED, (x, y) => mouthSpotOk({ x, y, ci: 0, cj: 0 }));
}

export function mouthScreenPos(m) {
  const gz = elevAt(m.x, m.y);
  return { x: projX(m.x), y: projY(m.y, gz), r: Math.max(12, m.w * 0.5 * HOLE_FRAC * ZV) };
}

export function enteredMouth() {
  // ANY FORM (Mac, 2026-07-21: "the interact button should be used for entering"). This
  // used to return null unless on foot, which is why the descend handler could never fire
  // from the morph and the machine appeared to drive straight over a mouth it should not
  // cross. Entry is a BUTTON, not a mode: standing a machine at the rim and pressing the
  // interact control walks the pilot down, the same as on foot. The morph is still blocked
  // from driving INTO the hole -- inCaveHole gates movement -- so the only way across is
  // the button, which is the point.
  const px = buggy.x,
    py = buggy.y;
  const near = mouthsNear(px, py, MOUTH_CELL, SEED, null, 1);
  for (const m of near) {
    if (!mouthSpotOk(m)) continue; // a mouth the ground rejected was never drawn
    if (nearMouth(m, px, py)) return m; // at the RIM: you cannot stand in the hole itself
  }
  return null;
}

// ── STANDING AT A WRECK ──────────────────────────────────────────────────────
//
// Mirrors enteredMouth: the WORLD answers what is in reach and the SCENE decides what to
// do about it. Same reasoning as the cave mouth -- entry is a button press, not something
// that fires by walking, because a rule nobody can see is a rule that silently does
// nothing in the wrong mode.
//
// ON FOOT ONLY, and that is Q6's design rather than a convenience: a swap means climbing
// out of your machine and crossing open ground on foot, "extremely fragile, one hit".
// Looting is held to the same rule so a wreck is never something you hoover up in
// passing.
export const WRECK_REACH = 26; // world units from the site's centre

export function wreckInReach() {
  if (!isOnFoot()) return null;
  const px = buggy.x,
    py = buggy.y;
  const near = wrecksNear(px, py, WRECK_CELL, SEED, null, 1);
  let best = null;
  let bestD = WRECK_REACH * WRECK_REACH;
  for (const w of near) {
    if (!wreckSpotOk(w)) continue; // a site the ground rejected was never drawn
    if (lootedSites.has(w.key) || claimedSites.has(w.key)) continue; // already resolved
    const d = (w.x - px) * (w.x - px) + (w.y - py) * (w.y - py);
    // NEAREST, not first. Two sites can overlap in reach, and acting on whichever the
    // cell walk happened to yield first would make the button unpredictable exactly
    // where the player is being asked to make a choice.
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  return best;
}

// Sites stripped this excursion. Kept in memory only: placement stays pure in (cell,
// seed), so nothing about a site is stored -- this is the one fact that cannot be
// derived, and it lives exactly as long as the visit does.
const lootedSites = new Set();
// Functional finds are resolved too. Keeping this separate from lootedSites preserves
// the design distinction (machine vs contents) while giving both one disappearance law.
const claimedSites = new Set();

// Validate the whole transaction BEFORE the roster mutates. The scene calls this
// immediately before claim(), synchronously, so a successful roster claim cannot be
// stranded on foot beside a machine the runtime never mounted.
function canEnterFoundMorph(site) {
  if (!site || site.state !== 'FUNCTIONAL' || arena || !onFoot) return false;
  if (claimedSites.has(site.key) || lootedSites.has(site.key)) return false;
  return Math.hypot(buggy.x - site.x, buggy.y - site.y) <= WRECK_REACH;
}

// Claiming a functional find is one world-state transaction: abandon the parked
// machine, install the new identity, consume the site, and put the pilot into the
// found machine in the form it was discovered. No frame may observe a new spec with
// the old parked morph still acting as the mount target.
function enterFoundMorph(site, spec) {
  if (!spec || !canEnterFoundMorph(site)) return false;

  setPlayerMorph(spec);
  claimedSites.add(site.key);
  onFoot = false;

  const heading = Number.isFinite(site.heading) ? site.heading : 0;
  const z = elevAt(site.x, site.y);
  parkX = site.x;
  parkY = site.y;
  parkHeading = heading;
  buggy.x = site.x;
  buggy.y = site.y;
  buggy.z = z;
  buggy.prevGz = z;
  buggy.vx = 0;
  buggy.vy = 0;
  buggy.vz = 0;
  buggy.air = false;
  buggy.lavaSink = 0;
  buggy.heading = heading;
  buggy.facing = Math.cos(heading) >= 0 ? 1 : -1;
  buggy.wheelRot = 0;
  buggy.pitch = 0;
  buggy.pitchOut = 0;
  buggy.roll = 0;
  buggy.rollOut = 0;
  buggy.sq = 0;
  buggy.prevSpeed = 0;
  buggy.prevHeading = heading;
  buggy.accSm = 0;
  buggy.accPitch = 0;
  buggy.turnRoll = 0;
  buggy.brake = 0;
  buggy.walkPh = 0;
  buggy.airAnim = 0;
  buggy.rollBoost = false;
  buggy.boostHeat = 0;
  buggy.morphRoute = null;

  const ship = site.form === 'ship';
  const bot = site.form === 'bot';
  buggy.form = bot ? 1 : 0;
  buggy.morph = bot ? 1 : 0;
  buggy.formS = ship ? 1 : 0;
  buggy.morphS = ship ? 1 : 0;
  buggy.flightFloor = ship ? z : null;
  buggy.hoverZ = 0;
  buggy.climbS = 0;
  buggy.bankS = 0;
  buggy.gearS = 1;
  buggy.susp = wheelOffsets().map(() => 0);
  buggy.wasAir = true;

  arrivalT = null;
  exitT = null;
  cam.x = site.x;
  cam.y = site.y;
  camZ = z;
  camVert = 0;
  camShX = 0;
  camBob = 0;
  camBobV = 0;
  camShakeAmp = 0;
  camKickX = 0;
  camKickY = 0;
  return true;
}

// A world-space text pop, so the world can say what just happened where it happened
// rather than the scene guessing. Wreck loot needs this: "you recovered its cargo" and
// "you found some scrap" are different events and should not read the same.
export function wreckFloater(site, txt, colour) {
  floaters.push({
    x: site.x,
    y: site.y,
    z: 20,
    vy: -30,
    life: 1.1,
    age: 0,
    txt,
    c: colour || '247,179,77',
  });
}

/** Take a site's contents into the pending-loot buffer. Returns what was taken. */
export function lootWreck(site, spec, bodyType) {
  if (!site || lootedSites.has(site.key)) return null;
  const y = wreckYield(site, spec, bodyType);
  if (!y.stacks.length && !y.spill) return null;
  lootedSites.add(site.key);
  for (const st of y.stacks) pendingLoot.stacks.push({ id: st.id, qty: st.qty });
  if (y.spill > 0 && y.materialId) {
    pendingLoot.material = (pendingLoot.material || 0) + y.spill;
    pendingLoot.materialId = y.materialId;
  }
  return y;
}

function renderCaveMouths() {
  if (!RENDER_FEATURES.caveMouths) return;
  const near = mouthsNear(cam.x, cam.y, MOUTH_CELL, SEED, null, 2);
  if (!near.length) return;
  near.sort((a, b) => a.y - b.y); // back to front, like every other world prop
  const lit = SUN.day; // the daylight fraction the surface is already lit by -- one source
  for (const m of near) {
    if (!mouthSpotOk(m)) continue;
    const gz = elevAt(m.x, m.y);
    const sx = projX(m.x),
      sy = projY(m.y, gz);
    // SCALED BY DISTANCE. The surface's projection is orthographic, so nothing on it shrinks
    // with range -- fine for terrain, wrong for a hole in the ground. 1 at the camera's own
    // position, so what you can USE is what you can SEE at the moment you stand there.
    const ds = mouthDistScale(m, cam.x, cam.y);
    const rx = (m.w / 2) * ZV * ds;
    if (sx < -rx - 60 || sx > BW + rx + 60 || sy < -80 || sy > BH + 80) continue;
    const ry = rx * T_CT;

    // THE RING: broken rock thrown up around the hole. Twenty-odd blocks whose size and
    // wander come from the mouth's own cell, so the same sinkhole is the same rubble on
    // every visit and on every device.
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const j = ((m.ci * 31 + m.cj * 17 + i * 7) % 5) * 0.04;
      const px = sx + Math.cos(a) * rx * (0.88 + j),
        py = sy + Math.sin(a) * ry * (0.88 + j);
      // the far lip catches the light, the near lip is in its own shadow
      const v = 0.5 + Math.max(0, -Math.sin(a)) * 0.5;
      const k = 0.35 + 0.65 * lit;
      // THE RUBBLE IS LOCAL ROCK. This was a hardcoded (78,70,60) -- effectively BARREN's
      // own mid tone -- so an ice sinkhole had a warm brown lip and a lunar one had a
      // brown lip on grey ground. It is the same stone the hole was torn through, so it
      // comes off the active albedo ramp: index 2 is the mid-dark rock on every biome
      // (BARREN 84,68,47 / ICE 84,112,127 / LUNAR 82,82,90), which lands at the same
      // brightness the constant did while carrying the world's hue.
      const rub = pRamp ? pRamp[2] : [78, 70, 60];
      gctx.fillStyle = `rgb(${(rub[0] * v * k) | 0},${(rub[1] * v * k) | 0},${(rub[2] * v * k) | 0})`;
      const sz = (4 + ((m.ci * 13 + i * 5) % 6)) * ZV * 0.5;
      gctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
    }

    // THE HOLE: falling inward in flat bands, so it posterises with the ground rather than
    // being a smooth vignette laid over it.
    // THE HOLE KEEPS THE WORLD'S HUE. This was a fixed (26,30,38) blue-black, which read
    // as a blue hole punched in red rock on SCORCHED and as a cold pit on a warm world.
    // Derived instead from the ramp's DARKEST stop: the lip still catches a little light
    // at 1.25x it, and the bands fall to 0.25x, so the hole goes black through the local
    // stone rather than through someone else's.
    const hb = pRamp ? pRamp[0] : [26, 30, 38];
    for (let b = 0; b < 5; b++) {
      const t = b / 5;
      const f = 1.25 - t * 1.25;
      gctx.fillStyle = `rgb(${(hb[0] * f) | 0},${(hb[1] * f) | 0},${(hb[2] * f) | 0})`;
      gctx.beginPath();
      gctx.ellipse(
        sx,
        sy + t * 2 * ZV,
        // HOLE_FRAC is shared with atMouth: the hole drawn here IS the hole you walk into
        rx * HOLE_FRAC * (1 - t * 0.6),
        ry * HOLE_FRAC * (1 - t * 0.6),
        0,
        0,
        Math.PI * 2,
      );
      gctx.fill();
    }
  }
}

function wreckSpotOk(w) {
  let ok = wreckWalkCache.get(w.key);
  if (ok === undefined) {
    const zc = elevAt(w.x, w.y);
    const gx = elevAt(w.x + 6, w.y) - elevAt(w.x - 6, w.y);
    const gy = elevAt(w.x, w.y + 6) - elevAt(w.x, w.y - 6);
    // same verdict the zone advertiser uses: no water, no cliff face
    // the same verdict the mouth gets, including the lava river: a derelict half-sunk in
    // a lava flow is not somewhere you walk up to and loot
    ok =
      !(tempAmt > 0 && zc < WATER_LVL + 2) && Math.hypot(gx, gy) < 10 && !inRiverCorridor(w.x, w.y);
    wreckWalkCache.set(w.key, ok);
  }
  return ok;
}

// the machine behind a site, built once and kept
function wreckFaces(w) {
  let rec = wreckCache.get(w.key);
  if (rec) return rec;
  if (!WRECK_PAL) WRECK_PAL = makePalette('DESERT');
  const spec = generateMorphSpec(w.morphSeed);
  let base;
  if (w.form === 'bot')
    base = buildWalker(
      WRECK_PAL,
      { phase: 0, mov: 0, m: 1, t: 0 },
      spec.body.bot.dims,
      spec.body.bot.topo,
    );
  else if (w.form === 'ship')
    base = buildShip(
      WRECK_PAL,
      { s: 1, t: 0, gear: 1, thrust: 0 },
      spec.body.ship.dims,
      spec.body.ship.topo,
    );
  // buildProcBuggy, not buildRover. buildRover(C) takes ONLY a palette -- no dims, no
  // topo -- so passing the rolled spec was impossible and every buggy wreck on the map
  // came out the byte-identical machine. Measured before this change: 1 distinct
  // geometry across 400 sites, against bot 119 and ship 84, on the form that is HALF of
  // all sites. The nine buggy families the generator produces had never reached the
  // game. (Recorded in the Buggy Audit as "two buggies, the game renders the fixed
  // one"; this wires the other one for wrecks. The PLAYER's buggy is still fixed.)
  else base = buildProcBuggy(WRECK_PAL, spec);
  // prepare ONCE: breaches, scorch, lights, buckling and settling are fixed for
  // this site forever, and only the fire reads phase. Repainting through the full
  // pass spent 90% of every repaint recomputing a hull that could not change --
  // measured 1.84 ms against 0.18 ms for the fire alone.
  rec = { base, prep: null, buf: null, bucket: -1, shadow: null };
  wreckCache.set(w.key, rec);
  return rec;
}

// a distant site: the plume alone, drawn straight to canvas. No geometry, so a
// horizon full of smoke costs almost nothing.
function drawWreckPlume(w, sx, sy, t) {
  const puffs = 7;
  gctx.save();
  for (let i = 0; i < puffs; i++) {
    const k = i / puffs;
    const drift = Math.sin(t * 0.6 + i * 1.7 + w.key * 0.001) * 5 * (0.3 + k);
    const px = sx + drift;
    const py = sy - 8 - k * 52 * ZV;
    const r = (2.5 + k * 11) * ZV;
    // cools from the flame's smoke stop toward the sky as it climbs, matching
    // the geometry path's own ramp so near and far read as one effect
    const a = 0.3 * (1 - k) + 0.05;
    gctx.globalAlpha = a;
    gctx.fillStyle = `rgb(${54 - k * 18},${59 - k * 20},${68 - k * 22})`;
    gctx.beginPath();
    gctx.ellipse(px, py, r, r * 0.72, 0, 0, Math.PI * 2);
    gctx.fill();
  }
  gctx.globalAlpha = 1;
  gctx.restore();
}

function renderWreckSites(t) {
  if (!RENDER_FEATURES.wrecks) return;
  // dev/test: what this call actually drew, so a probe can count sightings during real
  // driving instead of inferring them from density arithmetic
  const _sight =
    typeof window !== 'undefined'
      ? (window['__wreckSightings'] = { drawn: 0, burning: 0, keys: [], hits: [] })
      : null;
  if (gasGiantMode) return; // nothing has come down on a gas giant
  if (typeof window !== 'undefined' && window['__noWrecks']) return; // dev/test A-B
  const near = wrecksNear(cam.x, cam.y, WRECK_CELL, SEED, null, 2);
  if (!near.length) return;
  // back to front, so nearer wrecks paint over further ones
  near.sort((a, b) => a.y - b.y);
  const bucket = Math.floor(t * 8);
  for (const w of near) {
    if (claimedSites.has(w.key)) continue; // its machine is now the player, not a wreck beneath them
    if (!wreckSpotOk(w)) continue;
    let gz = roverGroundH(w.x, w.y);
    if (tempAmt > 0 && gz < WATER_FLOOR) gz = WATER_FLOOR;
    const sx = projX(w.x);
    const sy = projY(w.y, gz);
    if (sx < -80 || sx > BW + 80 || sy < -120 || sy > BH + 120) continue;
    const dx = w.x - buggy.x;
    const dy = w.y - buggy.y;
    const dist = Math.hypot(dx, dy);

    // LOD BY DISTANCE, but only ON THE GROUND. Past WRECK_FULL_DIST a driven-up wreck is a
    // few pixels and degrades to its smoke plume (and a cold one to nothing) -- the right
    // read when you close on it over the surface. IN FLIGHT that read inverts into a bug (Mac,
    // 2026-07-22: "morph wreckage disappears when in flight"): you survey the ground from
    // altitude, so a wreck sitting below you is routinely past 620 units of the ship, and
    // since only fresh wrecks burn, most are cold and vanish entirely -- no hull, no plume.
    // The off-screen bounds cull above already dropped anything not on screen, and the sprite
    // is cached (a cold hull is built once, then blitted), so a visible wreck costs a blit.
    // In flight we therefore keep drawing the hull for anything that survived the bounds cull:
    // the flight LOD distance is large enough that on-screen == full sprite.
    const fullDist = isFlying() ? WRECK_FLIGHT_DIST : WRECK_FULL_DIST;
    if (dist > fullDist) {
      if (isBurning(w)) {
        drawWreckPlume(w, sx, sy, t);
        if (_sight) {
          _sight.drawn++;
          _sight.burning++;
          _sight.keys.push(w.key);
          _sight.hits.push({ d: dist, lod: 'plume', px: 0 });
        }
      }
      continue;
    }
    if (_sight) {
      _sight.drawn++;
      if (isBurning(w)) _sight.burning++;
      _sight.keys.push(w.key);
      _sight.hits.push({ d: dist, lod: 'full', px: Math.round(WRECK_PX * 2 * ZV) });
    }

    const rec = wreckFaces(w);
    if (!rec.buf) {
      rec.buf = document.createElement('canvas');
      rec.buf.width = rec.buf.height = WRECK_PX * 2;
    }
    // The shadow is cast by the HULL only, and it never changes, so it is built once
    // and kept -- unlike the sprite, which repaints while the fire burns. Flame and
    // smoke are excluded on purpose: they are not solid, and a hard silhouette of a
    // smoke column on the ground would read as a second wreck lying beside the first.
    if (!rec.shadow) {
      rec.shadow = document.createElement('canvas');
      rec.shadow.width = rec.shadow.height = WRECK_PX * 2;
      if (!rec.prep) rec.prep = prepareWreck(rec.base, { state: w.state, seed: w.wreckSeed });
      const shc = rec.shadow.getContext('2d');
      renderRoverShadow(shc, rec.prep.hull, {
        heading: w.heading,
        pitch: 0,
        roll: 0,
        susp: null,
        scale: ROVER_SCALE,
        ox: rec.shadow.width * 0.5,
        oy: rec.shadow.height * WRECK_ANCHOR,
        sunDir: SUN.dir,
        color: '#05070e',
      });
    }
    // only a burning wreck needs repainting; a cold one is drawn once and kept
    const needsPaint = rec.bucket < 0 || (isBurning(w) && rec.bucket !== bucket);
    if (needsPaint) {
      rec.bucket = bucket;
      const N = rec.buf.width;
      const bc = rec.buf.getContext('2d');
      bc.clearRect(0, 0, N, N);
      if (!rec.prep) rec.prep = prepareWreck(rec.base, { state: w.state, seed: w.wreckSeed });
      const faces = rec.prep.all((t * 0.35) % 1);
      renderRoverSprite(rec.buf, faces, WRECK_PAL, {
        heading: w.heading,
        // ROVER_SCALE, the same value the player's own machine renders at. This was
        // N / 46 = 2.0, which drew every wreck 1.74x the size of the identical machine
        // under the player -- a found buggy read bigger than the one being driven.
        scale: ROVER_SCALE,
        sun: (SUN.az * 180) / Math.PI,
        bands: 4,
        anchorY: N * WRECK_ANCHOR, // low anchor: the plume needs headroom in the buffer
      });
    }
    const N = rec.buf.width;
    // ── GROUND SHADOW ────────────────────────────────────────────────────────
    // The player's machine casts one (renderParkedMorph does the same thing with
    // shadowBuf) and a wreck did not, so a derelict sat on the terrain without touching
    // it -- the one cue that says an object is ON the ground rather than pasted over it.
    //
    // Same recipe as the player's, deliberately: renderRoverShadow projecting the HULL
    // onto the ground plane, alpha from the sun's elevation so a low sun throws a
    // fainter, longer-reading shadow. Only the hull casts -- flame and smoke are not
    // solid and a hard silhouette of a smoke column would read as a second wreck.
    if (rec.shadow) {
      const sbw = rec.shadow.width,
        sbh = rec.shadow.height;
      const sox = sbw * 0.5,
        soy = sbh * WRECK_ANCHOR;
      const hz = Math.hypot(SUN.dir[0], SUN.dir[1]) || 1e-4;
      const tEl = Math.max(0.32, SUN.dir[2] / hz);
      const shA = 0.46 * Math.max(0.3, Math.min(1, tEl * 1.6));
      if (shA > 0.012) {
        gctx.globalAlpha = shA;
        depthClipDraw(
          rec.shadow,
          Math.round(sx - sox * ZV),
          Math.round(sy + 1 - soy * ZV),
          sbw * ZV,
          sbh * ZV,
          w.y - cam.y,
          gz,
          undefined,
        );
        gctx.globalAlpha = 1;
      }
    }
    // The blit scales with ZV, exactly as the player's does (`w2 = blitBuf.width * ZV`).
    // It was drawn at a fixed N x N, so a wreck held one screen size no matter where the
    // camera was -- it did not grow as you descended toward it, and it did not shrink
    // when the walker's wider zoom kicked in. ZV eases per form (rover 1.25 / walker
    // 1.45), so reading it here keeps a wreck locked to the same world scale the player
    // is drawn at.
    const dw = N * ZV;
    const dh = N * ZV;
    gctx.imageSmoothingEnabled = false;
    depthClipDraw(
      rec.buf,
      Math.round(sx - dw / 2),
      Math.round(sy - WRECK_ANCHOR * dh),
      dw,
      dh,
      w.y - cam.y,
      gz,
      undefined,
    );
  }
}

function renderMorph() {
  // A claimed morph changes identity at runtime. Rebuild when either the buffers do
  // not exist OR setPlayerMorph invalidated the geometry; a null face list is not a
  // drawable fallback.
  if (!roverBuf || !roverFaces) sizeMorphBuffers();
  if (onFoot) {
    // the parked morph stays visible; draw it and the figure back-to-front by depth
    if (parkY >= buggy.y) {
      renderParkedMorph();
      renderFigure();
    } else {
      renderFigure();
      renderParkedMorph();
    }
    return;
  }
  const chhB = Math.cos(buggy.heading),
    shhB = Math.sin(buggy.heading);
  const hlOnB = Math.max(0, Math.min(1, (0.58 - SUN.day) / 0.58));
  // ── ground tracks: the rover's two tire gauge ribbons + perpendicular tread ticks, and the
  //    walker's heel-toe footprints — all per-biome coloured (trackCol/treadCol), age-faded
  //    (fresh 22s, then erode over 20s) and occlusion-culled. Drawn first, under the wake rings,
  //    dust, and sprite. brk nodes break the ribbon at jump/morph seams (proto 3500-3589). ──
  {
    const TY = ROVER.TY,
      HW = 1.35;
    gctx.lineCap = 'round';
    gctx.lineJoin = 'round';
    const visible = (x, y) => Math.abs(x - cam.x) < BW * 0.75 && Math.abs(y - cam.y) < BH * 1.05;
    // tire ribbons — per segment so very old tracks erode out
    gctx.lineWidth = 2.6;
    const trkRGB = `rgb(${surf.trackCol[0]},${surf.trackCol[1]},${surf.trackCol[2]})`;
    gctx.strokeStyle = trkRGB;
    for (const side of [1, -1]) {
      let prev = null;
      for (let i = 0; i < tracks.length; i++) {
        const tk = tracks[i];
        if (tk.brk || tk.fp || !visible(tk.x, tk.y)) {
          prev = null;
          continue;
        }
        const px = -Math.sin(tk.h),
          py = Math.cos(tk.h);
        const gx = tk.x + px * TY * side,
          gy = tk.y + py * TY * side;
        const eh = elevAt(gx, gy);
        const sx = projX(gx),
          sy = projY(gy, eh);
        if (occluded(sx, sy, gy - cam.y, eh)) {
          prev = null;
          continue;
        }
        if (prev) {
          const age = nowT - (tk.t || 0);
          const f = age < 22000 ? 1 : Math.max(0, 1 - (age - 22000) / 20000);
          if (f > 0.03) {
            gctx.globalAlpha = surf.trackAlpha * f;
            gctx.beginPath();
            gctx.moveTo(prev[0], prev[1]);
            gctx.lineTo(sx, sy);
            gctx.stroke();
          }
        }
        prev = [sx, sy];
      }
    }
    gctx.globalAlpha = 1;
    // walker footprints: small heel-toe dabs where each stride landed
    gctx.fillStyle = trkRGB;
    for (let i = 0; i < tracks.length; i++) {
      const tk = tracks[i];
      if (!tk.fp || !visible(tk.x, tk.y)) continue;
      const eh = elevAt(tk.x, tk.y);
      const sx = projX(tk.x),
        sy = projY(tk.y, eh);
      if (occluded(sx, sy, tk.y - cam.y, eh)) continue;
      const age = nowT - (tk.t || 0);
      const f = age < 22000 ? 1 : Math.max(0, 1 - (age - 22000) / 20000);
      if (f <= 0.03) continue;
      gctx.globalAlpha = surf.trackAlpha * f;
      const px = Math.cos(tk.h) * 1.6,
        py = Math.sin(tk.h) * 1.0;
      gctx.fillRect(sx - 1, sy - 1, 2, 2); // heel
      gctx.fillRect(sx + px - 1, sy + py * T_CT - 1, 2, 1); // toe
    }
    gctx.globalAlpha = 1;
    // tread ticks (perpendicular grooves across each tire)
    gctx.lineWidth = 1;
    gctx.strokeStyle = `rgba(${surf.treadCol[0]},${surf.treadCol[1]},${surf.treadCol[2]},${surf.treadAlpha})`;
    gctx.beginPath();
    for (let i = 0; i < tracks.length; i += 2) {
      const t = tracks[i];
      if (t.brk || t.fp || !visible(t.x, t.y)) continue;
      const teh = elevAt(t.x, t.y);
      if (occluded(projX(t.x), projY(t.y, teh), t.y - cam.y, teh)) continue;
      const px = -Math.sin(t.h),
        py = Math.cos(t.h);
      for (const side of [1, -1]) {
        const gx = t.x + px * TY * side,
          gy = t.y + py * TY * side;
        const ax = gx + px * HW,
          ay = gy + py * HW;
        const bx = gx - px * HW,
          by = gy - py * HW;
        gctx.moveTo(projX(ax), projY(ay, elevAt(ax, ay)));
        gctx.lineTo(projX(bx), projY(by, elevAt(bx, by)));
      }
    }
    gctx.stroke();
  }
  // wake rings on the liquid surface, drawn under the dust + rover (proto 3591-3613)
  for (const rp of ripples) {
    const k = rp.age / rp.life;
    if (k >= 1) continue;
    const sZ = rp.lava ? elevAt(rp.x, rp.y) : WATER_LVL;
    const cx = Math.round(projX(rp.x)),
      cy = Math.round(projY(rp.y, sZ));
    if (occluded(cx, cy, rp.y - cam.y, sZ)) continue;
    const rad = 4 + k * (rp.lava ? 15 : 22);
    gctx.globalAlpha = (1 - k) * (rp.lava ? 0.5 : 0.45);
    if (rp.lava) {
      gctx.globalCompositeOperation = 'lighter';
      gctx.strokeStyle = 'rgb(255,150,60)';
    } else {
      gctx.strokeStyle = `rgb(${W_FOAM[0]},${W_FOAM[1]},${W_FOAM[2]})`;
    }
    gctx.lineWidth = 1;
    gctx.beginPath();
    gctx.ellipse(cx, cy, rad, Math.max(1, rad * T_CT), 0, 0, 6.283);
    gctx.stroke();
    gctx.globalCompositeOperation = 'source-over';
  }
  gctx.globalAlpha = 1;
  for (const pd of dust) {
    const k = 1 - pd.age / pd.life;
    if (k <= 0) continue;
    const eg = pd.water ? WATER_LVL : elevAt(pd.x, pd.y); // spray sits on the surface, not the bed
    const sx = Math.round(projX(pd.x)),
      sy = Math.round(projY(pd.y, eg + pd.z));
    if (occluded(sx, sy, pd.y - cam.y, eg + pd.z)) continue; // hidden behind a nearer rim
    let litGlow = 0;
    if (hlOnB > 0.02) {
      const rdx = pd.x - buggy.x,
        rdy = pd.y - buggy.y;
      const fwd = rdx * chhB + rdy * shhB;
      if (fwd > 2 && fwd < beamReach) {
        const al = Math.abs(-rdx * shhB + rdy * chhB);
        const halfW = 4 + fwd * 0.42;
        if (al < halfW) {
          const cen = 1 - al / halfW; // bright at the cone centre
          const near = 1 - (fwd / beamReach) * 0.55; // brighter close in
          const low = Math.max(0, 1 - pd.z / 26); // ground-hugging motes catch most
          litGlow = hlOnB * cen * near * (0.5 + 0.5 * low);
        }
      }
    }
    const c = pd.col;
    const ph = pd.seed || 0;
    if (pd.ember) {
      // flicker + cool from the ember colour toward dark red as it ages
      const fl = 0.62 + 0.38 * Math.sin(pd.age * 32 + ph);
      const cl = 1 - k;
      const er = (c[0] + (96 - c[0]) * cl) | 0,
        eg = (c[1] + (22 - c[1]) * cl) | 0,
        eb = (c[2] + (10 - c[2]) * cl) | 0;
      gctx.globalCompositeOperation = 'lighter';
      gctx.globalAlpha = k * fl;
      gctx.fillStyle = `rgb(${er},${eg},${eb})`;
      gctx.fillRect(sx, sy, 1, 1);
      if (fl > 0.93) {
        // brief twinkle pop
        gctx.fillRect(sx - 1, sy, 3, 1);
        gctx.fillRect(sx, sy - 1, 1, 3);
      }
      gctx.globalCompositeOperation = 'source-over';
    } else if (pd.glint) {
      // icy chip: bright specular twinkle
      const tw = Math.sin(pd.age * 38 + ph);
      gctx.globalCompositeOperation = 'lighter';
      gctx.globalAlpha = k * (0.35 + 0.65 * Math.max(0, tw));
      gctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      gctx.fillRect(sx, sy, 1, 1);
      gctx.globalCompositeOperation = 'source-over';
    } else {
      const psp = Math.hypot(pd.vx, pd.vy);
      gctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      if (psp > 75) {
        // fast particle: a short motion streak along its travel
        const len = Math.min(5, psp * 0.035);
        gctx.globalAlpha = k * 0.4;
        gctx.lineWidth = 1;
        gctx.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        gctx.beginPath();
        gctx.moveTo(sx, sy);
        gctx.lineTo(sx - (pd.vx / psp) * len, sy - (pd.vy / psp) * len * T_CT);
        gctx.stroke();
      } else {
        const r = Math.max(1, Math.round(pd.r * ZV * (0.45 + k * 0.55))); // shrink as it fades
        gctx.globalAlpha = k * 0.6;
        gctx.fillRect(sx, sy, r, r);
        if (r >= 2) {
          // soft 1px surround
          gctx.globalAlpha = k * 0.18;
          gctx.fillRect(sx - 1, sy - 1, r + 2, r + 2);
        }
      }
    }
    if (litGlow > 0.02) {
      // warm light caught on the mote, additive over its base colour
      gctx.globalCompositeOperation = 'lighter';
      gctx.globalAlpha = Math.min(0.6, k * litGlow * 0.7);
      gctx.fillStyle = 'rgb(255,240,200)';
      gctx.fillRect(sx, sy, 1, 1);
      if (litGlow > 0.4) {
        gctx.globalAlpha = Math.min(0.35, k * litGlow * 0.4);
        gctx.fillRect(sx - 1, sy - 1, 3, 3);
      }
      gctx.globalCompositeOperation = 'source-over';
    }
  }
  gctx.globalAlpha = 1;
  // ── ENCOUNTER-ZONE LANDMARKS: every undiscovered (idle) zone shows a holo ground RING at its arena
  //    bounds + a tall pulsing BEACON at its centre, split by where you are. The RING shows only when
  //    down on the surface (a grounded form or on foot) -- it is a ground ellipse that would sit over
  //    the cloud deck in flight. The BEACON shows only during free flight (ship form, NOT arriving or
  //    taking off) so fights stay spottable from the air without cluttering the scripted descent/ascent.
  //    Neither shows on gas giants (no ground combat there). Sealed/cleared zones drop theirs (the live
  //    fight has the energy wall; a cleared site goes dark). (proto 3707-3768) ──
  const lmGround = !gasGiantMode && (onFoot || buggy.morphS <= 0.5);
  const lmFlight = !gasGiantMode && buggy.morphS > 0.5 && arrivalT == null && exitT == null;
  if (lmGround || lmFlight) {
    const zNear = zonesNear(cam.x, cam.y, ZONE_CELL, SEED, null, 3);
    for (const z of zNear) {
      if (zoneRt.stateOf(z.key) !== 'idle') continue;
      // a zone the seal would reject (water / cliff centre) never fights, so it never advertises.
      // Terrain is static: cache the verdict per zone key (matches the seal's own walkable filter).
      let wOk = zoneWalkCache.get(z.key);
      if (wOk === undefined) {
        const zc = elevAt(z.x, z.y);
        const gx = elevAt(z.x + 6, z.y) - elevAt(z.x - 6, z.y);
        const gy = elevAt(z.x, z.y + 6) - elevAt(z.x, z.y - 6);
        wOk = !(tempAmt > 0 && zc < WATER_LVL + 2) && Math.hypot(gx, gy) < 10;
        zoneWalkCache.set(z.key, wOk);
      }
      if (!wOk) continue;
      const zx = projX(z.x),
        zy = projY(z.y, elevAt(z.x, z.y));
      const rx = z.radius * ZV,
        ry = z.radius * ZV * T_CT;
      if (zx < -rx - 40 || zx > BW + rx + 40 || zy < -ry - 60 || zy > BH + ry + 60) continue;
      const pulse = 0.5 + 0.5 * Math.sin(nowT / 600 + (z.key % 7));
      gctx.save();
      if (lmGround) {
        // the holo bounds ring — the SHARED event ring. Solid where a deposit's is
        // dashed: an encounter boundary is watched, a deposit boundary is open.
        gctx.globalAlpha = 1;
        drawEventRing(gctx, z.x, z.y, z.radius, {
          rgb: '125,232,243',
          state: 'idle',
          pulse,
        });
      }
      if (lmFlight) {
        // the BEACON, now the shared drawNodeBeacon so every node reads the same from the air
        drawNodeBeacon(zx, zy, '125,232,243', pulse);
      }
      gctx.restore();
    }
  }
  // ── DEPOSIT NODES: the amber counterpart to the cyan encounter landmarks above.
  //    CYAN IS WHAT THE WORLD DOES TO YOU, AMBER IS WHAT YOU DO TO THE WORLD -- an
  //    encounter ring is solid and breathing because something took an interest in
  //    you; a deposit ring is DASHED and slowly TURNING because you may cross it
  //    freely and it is not holding you. See [[Extraction Visual Design]].
  //
  //    Drawn as a POLYLINE OF PROJECTED WORLD POINTS, not an ellipse: the ring has
  //    to ride the terrain the way the ground does, or it floats over relief and
  //    reads as an overlay instead of a place. Same reason the grade ticks and the
  //    stake each sample elevAt at their own footing.
  // ── CAVE-MOUTH LANDMARKS: the GREEN node (Mac, 2026-07-21). Now the SAME solid ring as a
  //    fight and a seam, differing only in colour -- green. The earlier marker was a
  //    downward chevron on a column, chosen to read as a destination; Mac's call is that
  //    every node uses one format and is told apart by hue alone, so the cavern joins the
  //    shared drawEventRing like the other two. Cyan fight, amber seam, green cavern.
  //
  //    Still filtered on mouthSpotOk so the ring is 1:1 with the drawn hole -- a green ring
  //    over ground with no opening under it would be a marker with nothing to mark.
  if ((lmGround || lmFlight) && !gasGiantMode) {
    for (const M of mouthsNear(cam.x, cam.y, MOUTH_CELL, SEED, null, 2)) {
      if (!mouthSpotOk(M)) continue; // a mouth the ground rejected was never drawn
      const mdx = M.x - cam.x,
        mdy = M.y - cam.y;
      if (Math.hypot(mdx, mdy) > 1600) continue;
      const breathe = 0.5 + 0.5 * Math.sin(nowT / 1100 + ((M.ci * 3 + M.cj) % 5));
      // MARKER radius, not hole radius. mouthRadius(M) is the physical opening -- about
      // 39u, a fifth of a fight's ring -- so drawing the waypoint at it made the green ring
      // a tiny dot next to the cyan and amber ones, which reads as a different marker, not
      // the same format at a different colour (Mac: "same circle"). A waypoint is a
      // legibility object; it takes DEPOSIT_R like the seam so all three read at one scale.
      // The hole itself is still drawn at its true size by renderCaveMouths; this is only
      // the marker ring around it.
      const markR = 150; // = DEPOSIT_R, the seam's ring
      gctx.save();
      gctx.globalAlpha = 1;
      if (lmGround) {
        drawEventRing(gctx, M.x, M.y, markR, {
          rgb: '120,240,150', // green
          state: 'idle',
          pulse: breathe,
        });
      }
      if (lmFlight) {
        const [bx, by] = w2sG(M.x, M.y);
        drawNodeBeacon(bx, by, '120,240,150', breathe);
      }
      gctx.restore();
    }
  }

  if ((lmGround || lmFlight) && !gasGiantMode && depositMaterial) {
    // ONE FORMAT FOR EVERY NODE (Mac, 2026-07-21). A seam now draws the SAME solid ring an
    // encounter does -- same shape, same weight, no dashes, no grade field, no survey
    // stake, no segmented flight beacon -- and differs only in colour: amber against the
    // encounter's cyan. The earlier design told the three apart by silhouette; Mac's call
    // is that they read as one system of markers distinguished by hue, which is simpler to
    // learn and consistent across all node types. drawEventRing is shared, so a fight, a
    // seam and a cavern are literally the same primitive with a different rgb.
    for (const D of depositsNear(cam.x, cam.y, DEPOSIT_CELL, SEED, 2, ZONE_CELL)) {
      // While an extractor is working THIS seam, its ring is the extractor itself (plus the
      // sealed wall during a wave), so the idle deposit ring underneath would be a second ring
      // saying the same thing -- suppress it. The moment the event completes (recall/rising ->
      // the extractor is nulled) the seam falls back to the normal ring, and a worked-out seam
      // simply has no units left to offer. Keyed on the seam key, so only the occupied seam is
      // hidden and neighbouring seams still show.
      if (extractor && depositNode && D.key === depositNode.key) continue;
      const dx0 = D.x - cam.x,
        dy0 = D.y - cam.y;
      if (Math.hypot(dx0, dy0) < 1600) {
        const breathe = 0.5 + 0.5 * Math.sin(nowT / 900); // slower than the encounter's /600
        gctx.save();
        gctx.globalAlpha = 1;
        if (lmGround) {
          drawEventRing(gctx, D.x, D.y, D.radius, {
            rgb: '247,179,77', // amber
            state: 'idle',
            pulse: breathe,
          });
        }
        if (lmFlight) {
          const [bx, by] = w2sG(D.x, D.y);
          drawNodeBeacon(bx, by, '247,179,77', breathe);
        }
        gctx.restore();
      }
    }
  }

  // ── THE EVENT RING ─────────────────────────────────────────────────────────
  //    ONE ring for every world event, so a new event type never invents its own
  //    circle. An encounter, a deposit, and anything added later all call this and
  //    differ only in COLOUR and STATE -- which is the point: the player learns one
  //    shape and reads the colour to know what it is.
  //
  //    A perfect projected ellipse, not a terrain-following polyline. The polyline
  //    rode relief accurately and read WRONG next to the encounter rings, which are
  //    ellipses; matching the established shape matters more than the extra
  //    accuracy, and two circle conventions on one screen is worse than either.
  //
  //    `state`: 'idle' (a boundary you may cross) | 'sealed' (a wall).
  // ─────────────────────────────────────────────────────────────────────────────

  // ── THE WAVE COUNTDOWN ─────────────────────────────────────────────────────
  //    The warp countdown's grammar, moved onto the world: label flickers in and
  //    holds, then 3-2-1 with a scale pop per tick and a ring leaving the machine.
  //    Anchored OVER THE EXTRACTOR rather than centred on screen, so the count
  //    belongs to the machine instead of to the frame -- and each ring reaches
  //    further than the last, so the THIRD arrives at the boundary as the wall
  //    goes up. The countdown physically builds the thing that traps you.
  if (RENDER_FEATURES.extractor && extractor && extractor.state === 'countdown' && !gasGiantMode) {
    const E = extractor;
    const [cx0, cy0] = w2sG(E.x, E.y);
    const cy0h = cy0 - 46 * T_HS * ZV;
    const t = E.cd;
    gctx.save();
    gctx.textAlign = 'center';
    if (t < CD_LABEL) {
      const k = Math.min(1, t / 0.2);
      const flick = t < 0.12 ? (Math.random() > 0.3 ? 1 : 0.35) : 1;
      gctx.globalAlpha = k * flick * 0.9;
      drawText(gctx, `WAVE ${E.wave} INBOUND`, cx0, cy0h, {
        scale: Math.max(1, Math.round(ZV)),
        color: 'rgba(247,179,77,1)',
        align: 'center',
        baseline: 'bottom',
        tracking: 2,
      });
    } else {
      const d = cdDigit(t);
      if (d >= 1) {
        const local = ((t - CD_LABEL) % CD_TICK) / CD_TICK;
        const pop = 1 + 0.26 * Math.exp(-local * 6) * Math.cos(local * 11); // pulseDepth / pulseRate
        const fade = local < 0.85 ? 1 : 1 - (local - 0.85) / 0.15;
        gctx.globalAlpha = 0.85;
        drawText(gctx, `WAVE ${E.wave} / ${E.waves}`, cx0, cy0h - 12 * ZV, {
          scale: Math.max(1, Math.round(ZV)),
          color: 'rgba(247,179,77,0.85)',
          align: 'center',
          baseline: 'bottom',
          tracking: 2,
        });
        gctx.globalAlpha = 0.9 * fade;
        drawText(gctx, String(d), cx0, cy0h, {
          scale: Math.max(2, Math.round(ZV * 3.4 * pop)),
          color: 'rgba(255,214,150,1)',
          align: 'center',
          baseline: 'bottom',
          tracking: 0,
        });
      }
    }
    gctx.globalAlpha = 1;
    gctx.restore();
  }
  // each tick's ring reaches further; the third lands on the boundary
  if (RENDER_FEATURES.extractor && extractor && cdRing >= 0 && cdRing < 0.9 && !gasGiantMode) {
    const E = extractor;
    const [rx0, ry0] = w2sG(E.x, E.y);
    const k = cdRing / 0.9;
    const step = 3 - cdDigit(E.cd || 0);
    const reach = (depositNode ? depositNode.radius : 150) * ZV * (0.45 + 0.28 * Math.max(0, step));
    const rad = 10 * ZV + reach * k;
    gctx.save();
    gctx.globalCompositeOperation = 'lighter';
    gctx.globalAlpha = (1 - k) * 0.5;
    gctx.strokeStyle = 'rgba(247,179,77,1)';
    gctx.lineWidth = 3;
    gctx.beginPath();
    gctx.ellipse(rx0, ry0, rad, rad * T_CT, 0, 0, 6.283);
    gctx.stroke();
    gctx.restore();
  }

  // ── THE EXTRACTOR ──────────────────────────────────────────────────────────
  //    Built from the VESSEL's own material ramps, so it reads as the same
  //    industry as the mothership: the chassis is grey steel and amber is a
  //    LIGHTING colour on it, never paint. Three legs, not four -- three reads as
  //    landed, four reads as furniture. See [[Extraction Visual Design]].
  if (RENDER_FEATURES.extractor && extractor && !gasGiantMode && EXA.ready) {
    // ── BAKED SPRITE PATH ──
    // 8 yaws; the heading is the machine's facing relative to the camera, which
    // for a fixed-yaw surface camera is just its head angle.
    const E = extractor;
    const cell = extractorCell(E);
    if (cell) {
      const [ebx, eby] = w2sG(E.x, E.y);
      const lift = 150 * T_HS * ZV * E.z;
      // the machine's FIXED facing, chosen once at placement. It does not rotate.
      const yawI = ((Math.round((E.bodyYaw || 0) / (Math.PI / 4)) % 8) + 8) % 8;
      const c = cell[yawI] || cell[0];
      // worldHeight maps model units to world units, so the machine is the size it
      // was authored at rather than a pixel guess
      const sc =
        ((EXA.m.worldHeight || 44) * T_HS * ZV) / (EXA.m.cellH - 2 * (EXA.m.originY || 0) || c.h);
      const dw = c.w * Math.max(0.5, sc * 0.55);
      const dh = c.h * Math.max(0.5, sc * 0.55);
      const ox = (EXA.m.originX || c.w / 2) / c.w;
      const oy = (EXA.m.originY || c.h) / c.h;
      gctx.drawImage(EXA.img, c.x, c.y, c.w, c.h, ebx - dw * ox, eby - lift - dh * oy, dw, dh);
      // the ground shadow is NOT baked -- it belongs to the terrain, not the model
      gctx.fillStyle = `rgba(0,0,0,${(0.45 * (1 - E.z * 0.55)).toFixed(2)})`;
      gctx.globalCompositeOperation = 'multiply';
      gctx.beginPath();
      gctx.ellipse(ebx, eby, dw * 0.3 * (1 - E.z * 0.5), dw * 0.12 * (1 - E.z * 0.5), 0, 0, 6.283);
      gctx.fill();
      gctx.globalCompositeOperation = 'source-over';
    }
  } else if (RENDER_FEATURES.extractor && extractor && !gasGiantMode) {
    // ── FALLBACK: the canvas-primitive machine, drawn when the atlas has not
    //    loaded. Absent is worse than plain, and a cold load must still show it.
    const E = extractor;
    const [ebx, eby] = w2sG(E.x, E.y);
    const U = 5.5 * ZV; // one machine unit, in screen px at this zoom
    const lift = 150 * T_HS * ZV * E.z;
    const ey = eby - lift;
    const hp = Math.max(0, E.hp / 100);
    const dying = hp < 0.2;

    // ground shadow — this is what sells altitude; without it the thing is a
    // sprite sliding down the screen
    gctx.fillStyle = `rgba(0,0,0,${(0.45 * (1 - E.z * 0.55)).toFixed(2)})`;
    gctx.beginPath();
    gctx.ellipse(
      ebx,
      eby,
      U * 3.4 * (1 - E.z * 0.5),
      U * 1.35 * (1 - E.z * 0.5) * T_CT,
      0,
      0,
      6.283,
    );
    gctx.fill();

    // retro burn — the fall visibly BREAKS partway down rather than easing all
    // the way in, so the descent has a beat in it
    if (E.state === 'falling' && E.t > 0.55) {
      const bk = Math.min(1, (E.t - 0.55) / 0.4);
      const bg = gctx.createRadialGradient(ebx, ey + U * 1.2, 0, ebx, ey + U * 1.2, U * 3.4);
      bg.addColorStop(0, `rgba(255,214,150,${(0.85 * (1 - bk * 0.45)).toFixed(2)})`);
      bg.addColorStop(1, 'rgba(247,179,77,0)');
      gctx.fillStyle = bg;
      gctx.beginPath();
      gctx.arc(ebx, ey + U * 1.2, U * 3.4, 0, 6.283);
      gctx.fill();
    }

    // LEGS — folded in flight, reaching on approach, planted once down
    const reach = E.z > 0.01 ? Math.max(0, 1 - E.z / 0.35) : 1;
    gctx.strokeStyle = '#46484e';
    gctx.lineWidth = Math.max(1.5, U * 0.32);
    gctx.lineCap = 'round';
    for (const a of [-2.36, -0.79, 1.57]) {
      const fx = ebx + Math.cos(a) * U * 2.6 * reach;
      const fy = ey + U * 1.4 + Math.sin(a) * U * 1.0 * reach * T_CT;
      gctx.beginPath();
      gctx.moveTo(ebx + Math.cos(a) * U * 0.8, ey + U * 0.85);
      gctx.lineTo(fx, fy);
      gctx.stroke();
    }

    // BODY — a low hexagon, wider than tall, with a lit top facet
    const hw = U * 2.0,
      hh = U * 0.9;
    gctx.beginPath();
    gctx.moveTo(ebx - hw, ey);
    gctx.lineTo(ebx - hw * 0.55, ey - hh);
    gctx.lineTo(ebx + hw * 0.55, ey - hh);
    gctx.lineTo(ebx + hw, ey);
    gctx.lineTo(ebx + hw * 0.55, ey + hh);
    gctx.lineTo(ebx - hw * 0.55, ey + hh);
    gctx.closePath();
    gctx.fillStyle = '#2c2d32';
    gctx.fill();
    gctx.strokeStyle = '#0c0c0f';
    gctx.lineWidth = 1;
    gctx.stroke();
    gctx.beginPath();
    gctx.moveTo(ebx - hw * 0.55, ey - hh);
    gctx.lineTo(ebx + hw * 0.55, ey - hh);
    gctx.lineTo(ebx + hw, ey);
    gctx.lineTo(ebx - hw, ey);
    gctx.closePath();
    gctx.fillStyle = '#696c72';
    gctx.fill();

    // WAIST BAND = the health bar, in four HARD steps. Steps read at distance;
    // a smooth gradient does not.
    if (E.state !== 'falling') {
      const step = Math.max(0, Math.ceil(hp * 4) - 1);
      const band = ['#e05a5a', '#e08a4a', '#e0b44a', '#f7b34d'][step];
      const gutter = hp < 0.4 && Math.sin(nowT / 70) > 0.2 ? 0.35 : 1;
      gctx.globalAlpha = gutter;
      gctx.fillStyle = band;
      gctx.fillRect(ebx - hw * 0.9, ey - U * 0.1, hw * 1.8 * hp, Math.max(1.5, U * 0.24));
      gctx.globalAlpha = 1;
    }

    // MAST — offset so the silhouette reads engineered, pistoning while it works.
    // GATED ON 'falling', not on a state name. It used to test `=== 'latched'`, which
    // nothing assigns -- the descent hands straight to the first wave -- so the mast
    // never moved and the machine read as inert the whole time it was working. The
    // health band directly above asks the same question the same way.
    const mx = ebx + U * 0.5;
    const piston = E.state !== 'falling' ? Math.sin(nowT / 175) * U * 0.16 : 0;
    gctx.strokeStyle = '#46484e';
    gctx.lineWidth = Math.max(1.5, U * 0.28);
    gctx.beginPath();
    gctx.moveTo(mx, ey - hh);
    gctx.lineTo(mx, ey - hh - U * 1.5 + piston);
    gctx.stroke();

    // HEAD — a flat wedge that hangs when the machine is dying. One animated
    // detail, and it does more for aliveness than any amount of surface texture.
    const hy = ey - hh - U * 1.6 + piston;
    gctx.save();
    gctx.translate(mx, hy);
    gctx.rotate(dying ? 1.2 : -0.35);
    gctx.fillStyle = '#696c72';
    gctx.beginPath();
    gctx.moveTo(U * 1.05, 0);
    gctx.lineTo(-U * 0.35, -U * 0.42);
    gctx.lineTo(-U * 0.35, U * 0.42);
    gctx.closePath();
    gctx.fill();
    gctx.fillStyle = dying ? '#7a4a2a' : 'rgba(247,179,77,0.95)';
    gctx.beginPath();
    gctx.arc(U * 0.7, 0, Math.max(1, U * 0.17), 0, 6.283);
    gctx.fill();
    gctx.restore();
  }

  const sgx = projX(buggy.x);
  const relY = buggy.y - cam.y;
  // ── morph render: render priority MIRRORS the editor — ship axis > bot axis > rover. Each
  //    parametric model renders its whole staged transformation from 0.03 on; at rest as the
  //    rover liveFaces IS roverFaces, so the rover path stays byte-identical. (proto 3791-3823) ──
  const spdR = Math.hypot(buggy.vx, buggy.vy);
  const isWalker = buggy.morph > 0.5 && buggy.morphS <= 0.5;
  const isShip = buggy.morphS > 0.5;
  const shipP = {
    s: buggy.morphS,
    t: nowT / 1000,
    gear: buggy.gearS,
    thrust: Math.min(1, spdR / 70), // mirror the editor's bench
    bank: buggy.bankS, // elevons deflect with the banking roll
  };
  const liveFaces =
    buggy.morphS > 0.03
      ? buildShip(
          RC,
          shipP,
          playerSpec ? playerSpec.body.ship.dims : undefined,
          playerSpec ? playerSpec.body.ship.topo : undefined,
        )
      : buggy.morph > 0.03
        ? buildWalker(
            RC,
            {
              phase: buggy.walkPh,
              mov: Math.min(1, spdR / 30),
              m: buggy.morph,
              t: nowT / 1000,
              air: buggy.airAnim,
              fall: Math.max(0, Math.min(1, -buggy.vz / 18)),
              run: Math.max(0, Math.min(1, (spdR - 38) / 26)),
              // the weapon is EQUIPPED whenever the walker is up (carry stance / low ready); the
              // combo swing or the gun aim only layers on top (proto 3818-3822)
              ...(buggy.morph > 0.5 ? { weapon: playerWeapon } : {}),
              ...(playerWeapon === 'greatsword' && playerAtk ? { atk: playerAtk } : {}),
              ...(playerWeapon === 'heavybolt' && buggy.morph > 0.5
                ? { gun: playerGun || { aim: gunAim } }
                : {}),
            },
            playerSpec ? playerSpec.body.bot.dims : undefined,
            playerSpec ? playerSpec.body.bot.topo : undefined,
          )
        : roverFaces;
  // snapshot the player's bore-mouth NOW, before any enemy buildWalker (in drawCombatEnemies)
  // overwrites the shared walkerPose — the slug's muzzle anchor must stay the player's, not an
  // enemy's pose for a frame an enemy stands behind the player (proto 3831-3842)
  const pSnap = isWalker
    ? {
        feet: walkerPose.feet.map((f) => [f[0], f[1], f[2]]),
        fists: walkerPose.fists.map((f) => [f[0], f[1], f[2]]),
        muzzle: [...walkerPose.muzzle],
        gunRear: [...walkerPose.gunRear],
        gunGlow: walkerPose.gunGlow || 0,
        bladeTip: [...walkerPose.bladeTip],
        bladeBase: [...walkerPose.bladeBase],
        bladeGlow: walkerPose.bladeGlow,
        atkLift: walkerPose.atkLift,
        atkBoost: walkerPose.atkBoost,
      }
    : null;
  // the surface the shadow is cast on: the rover's REST ground (buoyancy-clamped), so a
  // grounded rover's shadow sits right under it and an airborne rover's stays on the ground
  let gzr = roverGroundH(buggy.x, buggy.y);
  if (tempAmt > 0 && gzr < WATER_FLOOR) gzr = WATER_FLOOR;
  // over deep water the rover floats partially submerged: its hull rides DRAFT below the
  // animated surface and is hard-clipped at the waterline, so it bobs with the swell instead
  // of perching on top (proto 3776-3787).
  const overWater = tempAmt > 0 && gzr < WATER_LVL;
  const bob = overWater ? BOB_AMP * Math.sin(nowT * BOB_SPD + buggy.x * 0.05) : 0;
  const surfZ = WATER_LVL + bob; // local water surface the rover bobs on
  // sprite base z: the rover's height on land/air; over water the bobbing hull line
  // (surfZ - DRAFT), lifting only when it jumps clear — the projY fold of the prototype's
  // groundSY - liftPx, exact since projY is linear in z
  const groundH = overWater ? surfZ - DRAFT + Math.max(0, buggy.z - surfZ) : buggy.z;
  const groundSY = projY(buggy.y, groundH); // sprite base
  const shadowSY = projY(buggy.y, gzr);
  // height above the surface the shadow is cast on — the ground (gzr) on land/lava, the water
  // plane (WATER_LVL) over water, so a rover jumping over a lake throws its shadow on the
  // surface rather than its submerged rest line (proto 3876-3878)
  const shSurf = overWater ? WATER_LVL : gzr;
  const airH = Math.max(0, buggy.z - shSurf); // height above that surface (world u)
  const liftPx = airH * T_HS * ZV; // that height in screen px
  // BOOSTER LEAP: a live greatsword swing can rocket the whole rig up (atkLift). Only the sprite
  // rises — the shadow stays on the ground below — so the leap reads as height, not a teleport.
  // groundSY already carries the jump lift, so this is the ONLY term to fold (proto 4331-4335). ──
  const atkLiftPx = playerAtk && pSnap ? pSnap.atkLift * T_HS * ZV : 0;
  const shK = 1 / (1 + (liftPx / T_HS) * 0.12); // shadow fades as the rover rises
  // ── body attitude (proto 3845-3856): the walker stands more upright (postureK scales the
  //    terrain pitch/roll down), the transform adds a kinetic chest-up/dive (morphPitch). The
  //    ship trim (shipPitch) + bank roll (shipRoll) are 0 until the ship form lands. ──
  const postureK = (1 - 0.6 * buggy.morph) * (1 - 0.8 * buggy.morphS);
  const morphPitch =
    Math.sin(buggy.morph * Math.PI) * (buggy.form === 1 ? -0.11 : 0.15) * Math.min(1, spdR / 30);
  const shipPitch = isShip
    ? -0.05 * shipP.thrust + Math.max(-0.1, Math.min(0.14, buggy.climbS))
    : 0;
  const shipRoll = buggy.bankS;
  // ── planar cast shadow ──
  const sbw = shadowBuf.width,
    sbh = shadowBuf.height;
  const sox = sbw * 0.5,
    soy = sbh * 0.62; // wheel-contact origin in the shadow buffer
  shCtx.clearRect(0, 0, sbw, sbh);
  renderRoverShadow(shCtx, liveFaces, {
    heading: buggy.heading,
    pitch: buggy.pitchOut * postureK + morphPitch,
    roll: buggy.rollOut * postureK,
    susp: isWalker ? null : buggy.susp,
    scale: ROVER_SCALE * ZV,
    ox: sox,
    oy: soy,
    sunDir: SUN.dir,
    color: '#05070e',
  });
  const hz = Math.hypot(SUN.dir[0], SUN.dir[1]) || 1e-4;
  const tEl = Math.max(0.32, SUN.dir[2] / hz);
  // airborne: the shadow detaches toward anti-sun by the rover's height above the ground
  const offx = (-SUN.dir[0] / tEl) * airH * ROVER_SCALE;
  const offy = (-SUN.dir[1] / tEl) * airH * ROVER_SCALE * T_CT;
  // a submerged rover casts no shadow over water; over lava the shadow fades as it sinks in
  // (proto 3883-3886). Airborne over a liquid it still casts on the surface.
  let subM = 1;
  if (!buggy.air) {
    if (overWater) subM = 0;
    else if (buggy.lavaSink > 0.5) subM = Math.max(0, 1 - buggy.lavaSink / 9);
  }
  if (gasGiantMode) subM = 0; // gas giant: no ground/surface to cast a shadow onto
  const shA = 0.46 * Math.max(0.3, Math.min(1, tEl * 1.6)) * shK * subM;
  if (shA > 0.012) {
    // over water the shadow sits on the sea surface (WATER_LVL), not the submerged hull line;
    // on land/lava it is the ground footprint (proto 3890, 3899)
    const shGY = overWater ? projY(buggy.y, WATER_LVL) : shadowSY;
    gctx.globalAlpha = shA;
    depthClipDraw(
      shadowBuf,
      Math.round(sgx - sox + offx),
      Math.round(shGY + 1 - soy + offy),
      sbw,
      sbh,
      relY,
      shSurf,
    );
    gctx.globalAlpha = 1;
  }
  // ── booster flame: a downward jet plume on the launch ascent, occluded like the rover
  //    (proto 3904-3951). baseY uses groundSY directly — the projY fold already absorbs the
  //    prototype's groundSY - liftPx (exact since projY is linear in z). Also fires on the
  //    landing-assist DESCENT (the rover's blue booster cushioning a fall) — rover form only;
  //    the walker uses its joint boosters, the ship never. ──
  const ascendFlame = buggy.air && buggy.vz > 8;
  const assistFlame =
    buggy.air &&
    !isWalker &&
    !isShip &&
    buggy.vz < -6 &&
    buggy.z - roverGroundH(buggy.x, buggy.y) < 22;
  if (ascendFlame || assistFlame) {
    // ascent: normalize to JUMP_V. descent (assist): scale with how hard we're braking.
    const fi = ascendFlame
      ? Math.max(0, Math.min(1, (buggy.vz + 6) / (JUMP_V + 6)))
      : Math.max(0.25, Math.min(1, (-buggy.vz - 4) / 18));
    const baseY = groundSY + 1;
    const flick = 0.82 + Math.random() * 0.36;
    const len = (12 * fi + 5) * flick;
    const wid = 3.4 * fi + 1.6;
    // render the booster into a buffer at a local origin, then clip it per-column against
    // nearer + higher terrain (same occlusion as the rover) so it never shows through a rim
    const fW = flameBuf.width,
      fH = flameBuf.height;
    const fox = fW / 2,
      foy = 2; // local origin = flame top-centre
    flCtx.clearRect(0, 0, fW, fH);
    flCtx.save();
    flCtx.translate(fox - sgx, foy - baseY); // (sgx, baseY) -> (fox, foy)
    flCtx.globalCompositeOperation = 'lighter';
    flCtx.fillStyle = 'rgba(90,150,255,' + (0.4 * fi).toFixed(3) + ')';
    flCtx.beginPath();
    flCtx.ellipse(sgx, baseY + len * 0.4, wid * 1.8, len * 0.6, 0, 0, 6.283);
    flCtx.fill();
    flCtx.fillStyle = 'rgba(255,236,200,' + (0.85 * fi).toFixed(3) + ')';
    flCtx.beginPath();
    flCtx.moveTo(sgx - wid, baseY);
    flCtx.lineTo(sgx + wid, baseY);
    flCtx.lineTo(sgx + wid * 0.3, baseY + len * 0.7);
    flCtx.lineTo(sgx, baseY + len);
    flCtx.lineTo(sgx - wid * 0.3, baseY + len * 0.7);
    flCtx.closePath();
    flCtx.fill();
    flCtx.fillStyle = 'rgba(255,255,255,' + (0.9 * fi).toFixed(3) + ')';
    flCtx.beginPath();
    flCtx.moveTo(sgx - wid * 0.5, baseY);
    flCtx.lineTo(sgx + wid * 0.5, baseY);
    flCtx.lineTo(sgx, baseY + len * 0.6);
    flCtx.closePath();
    flCtx.fill();
    flCtx.restore();
    gctx.save();
    gctx.globalCompositeOperation = 'lighter';
    depthClipDraw(flameBuf, Math.round(sgx - fox), Math.round(baseY - foy), fW, fH, relY, buggy.z);
    gctx.restore();
  }
  // ── ship jet ribbon: the solid luminous streak hanging in the sky where it was burned, drawn
  //    before the sprite so the ship occludes its own bell. On the single canvas buffer both the
  //    fill (source-over) and the sparse additive bloom land on gctx (proto 4057-4096). ──
  // ── headlights: a soft fanning cone + a hot warm pool on the ground ahead, at night. The beam
  //    is RAYCAST against the heightfield (a wall/uphill ahead stops it short, downhill/nose-up
  //    lets it run far, a jump throws it from height), easing beamReach toward the hit. Drawn
  //    additive on the ground, under the sprite. lampScr folds groundSY-liftPx like every emitter;
  //    dust in the beam already brightens via litGlow — this is the beam itself. (proto 3954-4053) ──
  {
    const chh = Math.cos(buggy.heading),
      shh = Math.sin(buggy.heading);
    const hlOn = Math.max(0, Math.min(1, (0.58 - SUN.day) / 0.58));
    if (hlOn > 0.02) {
      const SCb = ROVER_SCALE * ZV,
        STb = Math.sin(0.92);
      const poseB = { heading: buggy.heading, pitch: buggy.pitchOut, roll: buggy.rollOut };
      const lampScr = (m) => {
        const r = roverRotate(poseB, m[0], m[1], m[2]);
        return [sgx + r[0] * SCb, groundSY + (r[1] * T_CT - r[2] * STb) * SCb];
      };
      const nL = lampScr([11.8, 1.85, 3.25]),
        nR = lampScr([11.8, -1.85, 3.25]);
      const px = -shh,
        py = chh;
      const grnd = (d, lat) => {
        const wx = buggy.x + chh * d + px * lat,
          wy = buggy.y + shh * d + py * lat;
        return [projX(wx), projY(wy, elevAt(wx, wy))];
      };
      const nMidX = (nL[0] + nR[0]) / 2,
        nMidY = (nL[1] + nR[1]) / 2;
      if (!occluded(nMidX, nMidY, buggy.y - cam.y, gzr)) {
        const I = hlOn;
        const blo = 1 + Math.max(0, 0.72 - SUN.day) * 0.7;
        // raycast the beam down its forward+down direction (pitch tilts it, clamped + damped so
        // rough ground does not whipsaw it) until it meets the terrain
        const beamDown = 0.12; // base downward tilt -> ~27u throw on the level
        const pitchTilt = Math.max(-0.12, Math.min(0.12, buggy.pitchOut)) * 0.4;
        const dzSlope = Math.max(0.06, beamDown - pitchTilt);
        const lampWorldH = buggy.z + 3.2; // lamp height above the rover base (rises midair)
        const MAXR = 56 * blo;
        let target = MAXR;
        for (let d = 6; d <= MAXR; d += 3) {
          if (lampWorldH - dzSlope * d <= elevAt(buggy.x + chh * d, buggy.y + shh * d)) {
            target = d;
            break;
          }
        }
        beamReach += (target - beamReach) * 0.18; // ease so the throw sweeps smoothly
        const reach = beamReach;
        const hitX = buggy.x + chh * reach,
          hitY = buggy.y + shh * reach;
        const fMid = grnd(reach, 0);
        const hitScr = [projX(hitX), projY(hitY, elevAt(hitX, hitY))];
        const conc = Math.max(0.45, Math.min(1.5, 38 / reach)); // close hit -> concentrated
        const wF = Math.max(6, reach * 0.42);
        gctx.save();
        gctx.globalCompositeOperation = 'lighter';
        // 1) wide soft penumbra cone
        const fL = grnd(reach, wF),
          fR = grnd(reach, -wF);
        let g = gctx.createLinearGradient(nMidX, nMidY, fMid[0], fMid[1]);
        g.addColorStop(0, 'rgba(255,238,196,' + (0.14 * I).toFixed(3) + ')');
        g.addColorStop(0.6, 'rgba(255,232,178,' + (0.07 * I).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,232,178,0)');
        gctx.fillStyle = g;
        gctx.beginPath();
        gctx.moveTo(nL[0], nL[1]);
        gctx.lineTo(fL[0], fL[1]);
        gctx.lineTo(fR[0], fR[1]);
        gctx.lineTo(nR[0], nR[1]);
        gctx.closePath();
        gctx.fill();
        // 2) brighter inner cone
        const iL = grnd(reach * 0.92, wF * 0.45),
          iR = grnd(reach * 0.92, -wF * 0.45);
        g = gctx.createLinearGradient(nMidX, nMidY, fMid[0], fMid[1]);
        g.addColorStop(0, 'rgba(255,244,206,' + (0.27 * I).toFixed(3) + ')');
        g.addColorStop(0.7, 'rgba(255,238,190,' + (0.09 * I).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,238,190,0)');
        gctx.fillStyle = g;
        gctx.beginPath();
        gctx.moveTo(nL[0], nL[1]);
        gctx.lineTo(iL[0], iL[1]);
        gctx.lineTo(iR[0], iR[1]);
        gctx.lineTo(nR[0], nR[1]);
        gctx.closePath();
        gctx.fill();
        // 3) hot pool where the beam actually lands (climbs walls, shrinks when blocked)
        const hr = Math.max(7, Math.min(22, reach * 0.34)) * blo;
        gctx.translate(hitScr[0], hitScr[1]);
        gctx.scale(1, T_CT);
        const hg = gctx.createRadialGradient(0, 0, 0, 0, 0, hr);
        hg.addColorStop(0, 'rgba(255,248,216,' + Math.min(0.75, 0.5 * I * conc).toFixed(3) + ')');
        hg.addColorStop(0.5, 'rgba(255,238,190,' + (0.16 * I * conc).toFixed(3) + ')');
        hg.addColorStop(1, 'rgba(255,238,190,0)');
        gctx.fillStyle = hg;
        gctx.beginPath();
        gctx.arc(0, 0, hr, 0, 6.283);
        gctx.fill();
        gctx.restore();
      }
    }
  }
  // ── voxel sprite ──
  // ── BLIT OR BUILD ───────────────────────────────────────────────────────
  // Serve from the atlas when the machine is near neutral; fall back to the live
  // render when terrain is actually deforming it. The counters make the hit rate
  // observable rather than assumed -- a bake that never hits is 5.7 MB of nothing.
  const mPitch = buggy.pitchOut * postureK + morphPitch + shipPitch;
  const mRoll = buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll;
  const flat = Math.abs(mPitch) < MORPH_FLAT && Math.abs(mRoll) < MORPH_FLAT;
  const suspFlat = isWalker || !buggy.susp || buggy.susp.every((v) => Math.abs(v) < 0.35);
  let blitted = false;
  if (morphAtlas && flat && suspFlat && !buggy.air) {
    const yaw = Math.round(buggy.heading / (Math.PI / 4));
    let form = null,
      u = 0;
    if (isShip) {
      form = 'ship';
    } else if (isWalker && buggy.morph > 0.97) {
      form = 'walk';
      u = (buggy.walkPh / (Math.PI * 2)) % 1; // the gait, straight off the phase
    } else if (buggy.morph > 0.03) {
      form = 'morph';
      u = buggy.morph; // mid-transform
    }
    if (form) {
      const c = cellFor(morphAtlas.plan, form, u, yaw, morphAtlas.cellW, morphAtlas.cellH);
      if (c) {
        const g = roverBuf.getContext('2d');
        g.clearRect(0, 0, roverBuf.width, roverBuf.height);
        g.drawImage(morphAtlas.canvas, c.x, c.y, c.w, c.h, 0, 0, roverBuf.width, roverBuf.height);
        blitted = true;
        morphBlits++;
      }
    }
  }
  if (!blitted) morphBuilds++;
  if (!blitted) {
    renderRoverSprite(roverBuf, liveFaces, RC, {
      heading: buggy.heading,
      pitch: mPitch,
      roll: mRoll,
      susp: isWalker ? null : buggy.susp,
      scale: ROVER_SCALE,
      sun: (SUN.az * 180) / Math.PI,
      bands: 4,
      anchorY: ROVER_ANCHOR,
    });
  }
  // ── ATTACK-REACH ring: the indicator tracks the LIVE combo step's reach (not the max, so an
  //    enemy 'inside the ring' won't whiff). The sword draws the full DQ ground ring; the cannon
  //    draws its firing LANE — a wedge down the barrel line (slugs only hit the narrow lane). Bright
  //    while firing, dim while moving; the 3 string pips sit at the south point. (proto 4122-4180) ──
  if (arena) {
    // the ring's model is shared with the cavern (src/space/combatRing.js): it tracks the
    // LIVE step's reach rather than the maximum, so an enemy "inside the ring" is never
    // whiffed at, and the bolt draws its firing LANE because a slug only hits what is ahead.
    const animI = comboActive ? comboAnim(PLAYER_COMBO, comboT) : null;
    stepRing(ringState, PLAYER_COMBO, animI, ENEMY_R, dtReal);
    drawRing(gctx, ringState, {
      cx: projX(buggy.x),
      cy: projY(buggy.y, elevAt(buggy.x, buggy.y)),
      zv: ZV,
      tct: T_CT,
      heading: buggy.heading,
      weapon: playerWeapon,
      firing: comboActive,
    });
  }
  if (arena) {
    for (const e of enemies) {
      if (e.dead || e.kind !== 'melee' || e.slamT <= 0) continue;
      const grow = Math.max(0, Math.min(1, 1 - e.slamT / SLAM_TOTAL));
      const [mx, my] = w2sG(e.slamX, e.slamY);
      const wR = SLAM_R; // SLAM radius -- the larger telegraph (matches the hit check)
      const rx = wR * ZV,
        ry = wR * ZV * T_CT;
      gctx.save();
      gctx.globalAlpha = 0.2 + 0.4 * grow;
      gctx.fillStyle = '#ff3b30';
      gctx.beginPath();
      gctx.ellipse(mx, my, rx * grow, ry * grow, 0, 0, 6.283);
      gctx.fill();
      gctx.globalAlpha = 0.5 + 0.5 * grow;
      gctx.lineWidth = 2;
      gctx.strokeStyle = '#ff6a5a';
      gctx.beginPath();
      gctx.ellipse(mx, my, rx, ry, 0, 0, 6.283);
      gctx.stroke();
      gctx.restore();
    }
  }
  // enemies behind the player draw first (depth); the wall + front enemies come after (proto 4296-4298)
  if (arena) drawCombatEnemies(true);
  // ── whole-ship tilt: banking rotates the ENTIRE sprite into the turn (screen-space); the 3D
  //    roll dips the wings, this leans the whole machine (proto 4302-4321) ──
  const shipTilt = isShip ? buggy.bankS * 0.22 : 0; // subtle lean
  const baseW = roverBuf.width,
    baseH = roverBuf.height;
  let blitBuf = roverBuf,
    padX = 0,
    padY = 0;
  if (Math.abs(shipTilt) > 0.015) {
    const rb = tiltBuf;
    rb.width = rb.width; // clear
    const rc2 = rb.getContext('2d');
    rc2.imageSmoothingEnabled = false;
    rc2.save();
    rc2.translate(rb.width / 2, rb.height / 2);
    rc2.rotate(shipTilt);
    rc2.drawImage(roverBuf, -baseW / 2, -baseH / 2);
    rc2.restore();
    blitBuf = rb;
    padX = (rb.width - baseW) / 2; // pure margins: the ship's own pixels do not move
    padY = (rb.height - baseH) / 2;
  }
  // landing squash: on touchdown buggy.sq goes negative, compressing the sprite
  // (wider + shorter) and easing back to 0 — the base stays planted via the anchor
  const sq = buggy.sq;
  const sx2 = (1 - sq * 0.5) * ZV,
    sy2 = (1 + sq) * ZV;
  const w2 = blitBuf.width * sx2,
    h2 = blitBuf.height * sy2;
  // anchor from the ORIGINAL sprite dims; the pads are margins scaled the same way, so the hull
  // holds an identical screen position whether the tilt buffer is in use or not
  const destX = Math.round(sgx - (baseW * sx2) / 2 - padX * sx2);
  const destY = Math.round(groundSY - ROVER_ANCHOR * sy2 - padY * sy2 - atkLiftPx);
  // occlude against the ground footprint (gzr); over a liquid occlude against the surface and
  // hard-clip at it so the submerged part is hidden — the bobbing sea line over water, the lava
  // surface line (gzr) when sunk into lava (proto 4337-4344)
  const occRef = overWater ? surfZ : gzr;
  const clipY = overWater
    ? Math.round(projY(buggy.y, surfZ))
    : buggy.lavaSink > 0.5
      ? Math.round(projY(buggy.y, gzr))
      : undefined;
  depthClipDraw(blitBuf, destX, destY, Math.round(w2), Math.round(h2), relY, occRef, clipY);
  // ── BLADE SMEAR: a fading ribbon through the greatsword's recent screen path (base → tip),
  //    captured only while a swing is live and the edge is hot. The age rides dtScene (the frozen
  //    world time), so the streak HANGS through the hitstop freeze on a finisher. The blade nodes
  //    are projected with the same pose/lampPos as any emitter; groundSY already carries the lift,
  //    so atkLiftPx folds out (the booster-leap is deferred). (proto 4355-4426) ──
  if (isWalker && pSnap) {
    const SCl = ROVER_SCALE * ZV,
      STl = Math.sin(0.92);
    const pose = {
      heading: buggy.heading,
      pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
      roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
    };
    const lampPos = (m) => {
      const r = roverRotate(pose, m[0], m[1], m[2]);
      return [sgx + r[0] * SCl, groundSY - atkLiftPx + (r[1] * T_CT - r[2] * STl) * SCl];
    };
    const hot = playerAtk && pSnap.bladeGlow > 0.3;
    if (hot) {
      const [tx, ty] = lampPos(pSnap.bladeTip);
      const [bx2, by2] = lampPos(pSnap.bladeBase);
      const lastS = bladeTrail[bladeTrail.length - 1];
      if (!lastS || Math.hypot(tx - lastS.tx, ty - lastS.ty) > 2.5)
        bladeTrail.push({ tx, ty, bx: bx2, by: by2, g: pSnap.bladeGlow, age: 0 });
      if (bladeTrail.length > 26) bladeTrail.shift();
    }
    const FADE = 0.2;
    for (let i = bladeTrail.length - 1; i >= 0; i--) {
      bladeTrail[i].age += dtScene; // crawls under hitstop → the smear hangs
      if (bladeTrail[i].age > FADE) bladeTrail.splice(i, 1);
    }
    if (bladeTrail.length > 1) {
      gctx.save();
      for (let i = 0; i < bladeTrail.length - 1; i++) {
        const a = bladeTrail[i],
          b2 = bladeTrail[i + 1];
        const k = (1 - a.age / FADE) * Math.min(1, (a.g + b2.g) * 0.5);
        if (k <= 0.02) continue;
        gctx.globalAlpha = k * 0.34;
        gctx.fillStyle = '#7de8f3';
        gctx.beginPath();
        gctx.moveTo(a.bx, a.by);
        gctx.lineTo(a.tx, a.ty);
        gctx.lineTo(b2.tx, b2.ty);
        gctx.lineTo(b2.bx, b2.by);
        gctx.closePath();
        gctx.fill();
        if ((a.g + b2.g) * 0.5 > 0.95) {
          gctx.globalAlpha = k * 0.7;
          gctx.strokeStyle = '#f4ffff';
          gctx.lineWidth = 1.5;
          gctx.beginPath();
          gctx.moveTo(a.tx, a.ty);
          gctx.lineTo(b2.tx, b2.ty);
          gctx.stroke();
        }
      }
      gctx.restore();
    } else if (!hot && bladeTrail.length) bladeTrail.length = 0;
  }
  // ── HEAVY BOLT muzzle work: the projected bore anchors the muzzle flash + the lob's charge orb;
  //    the receiver anchors the shell eject; the bore mouth in WORLD (hbMuzzleW) is the slug / shell
  //    spawn. Snapshot-projected (pSnap) so an enemy build can't steal the anchor. (proto 4427-4471) ──
  if (playerWeapon === 'heavybolt' && isWalker && buggy.morph > 0.9 && pSnap) {
    const SCl = ROVER_SCALE * ZV,
      STl = Math.sin(0.92);
    const pose = {
      heading: buggy.heading,
      pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
      roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
    };
    const lampPos = (m) => {
      const r = roverRotate(pose, m[0], m[1], m[2]);
      return [sgx + r[0] * SCl, groundSY - atkLiftPx + (r[1] * T_CT - r[2] * STl) * SCl];
    };
    const mz = lampPos(pSnap.muzzle);
    muzzleScreen = { mz, recv: lampPos(pSnap.gunRear) };
    const rM = roverRotate(pose, pSnap.muzzle[0], pSnap.muzzle[1], pSnap.muzzle[2]);
    hbMuzzleW = [
      buggy.x + rM[0] * ROVER_SCALE,
      buggy.y + rM[1] * ROVER_SCALE,
      Math.max(4, rM[2] * ROVER_SCALE),
    ];
    // muzzle flash: a hard white core in an amber bloom, hanging through its own short timer
    if (muzzleFlashT > 0) {
      const k = Math.min(1, muzzleFlashT / 0.08);
      const rad = 22 * (ZV / 2.2) * (0.7 + 0.5 * k);
      const g2 = gctx.createRadialGradient(mz[0], mz[1], 0, mz[0], mz[1], rad);
      g2.addColorStop(0, 'rgba(255,248,224,' + (0.95 * k).toFixed(2) + ')');
      g2.addColorStop(0.35, 'rgba(255,186,96,' + (0.7 * k).toFixed(2) + ')');
      g2.addColorStop(1, 'rgba(255,140,40,0)');
      gctx.fillStyle = g2;
      gctx.beginPath();
      gctx.arc(mz[0], mz[1], rad, 0, 6.283);
      gctx.fill();
      muzzleFlashT -= dtReal;
    }
    // the lob's charge: an orb swelling at the bore through the raise
    if (playerGun && playerGun.lob && pSnap.gunGlow > 0.5) {
      const ck = Math.min(1, (pSnap.gunGlow - 0.5) / 1.0);
      const rad = 12 * (ZV / 2.2) * (0.4 + ck);
      const g3 = gctx.createRadialGradient(mz[0], mz[1], 0, mz[0], mz[1], rad);
      g3.addColorStop(0, 'rgba(255,244,214,' + (0.85 * ck).toFixed(2) + ')');
      g3.addColorStop(1, 'rgba(255,156,64,0)');
      gctx.fillStyle = g3;
      gctx.beginPath();
      gctx.arc(mz[0], mz[1], rad, 0, 6.283);
      gctx.fill();
    }
  } else {
    muzzleScreen = null;
    hbMuzzleW = null;
  }
  // ── WALKER BOOSTER PLUMES: directional flame columns under the feet (primary lift) + the
  //    gauntlets, riding the live joints. Ascent thrust tapers with vz; a RETRO-BURN re-fires to
  //    brake hard landings; a swing's boost channel fires them too (the aerial cut); after cutoff
  //    the soles hold a fading heat glow. Same pose/lampPos as every emitter — folds atkLiftPx in.
  //    (proto 4478-4525) ──
  if (isWalker && pSnap) {
    const SCl = ROVER_SCALE * ZV,
      STl = Math.sin(0.92);
    const pose = {
      heading: buggy.heading,
      pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
      roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
    };
    const lampPos = (m) => {
      const r = roverRotate(pose, m[0], m[1], m[2]);
      return [sgx + r[0] * SCl, groundSY - atkLiftPx + (r[1] * T_CT - r[2] * STl) * SCl];
    };
    const lampRelY = buggy.y - cam.y;
    const glow = (x, y, rad, rgb, a) => {
      if (a <= 0.012) return;
      if (occluded(x, y, lampRelY, gzr)) return; // hidden behind a nearer rim
      const g = gctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      gctx.fillStyle = g;
      gctx.beginPath();
      gctx.arc(x, y, rad, 0, 6.283);
      gctx.fill();
    };
    gctx.save();
    gctx.globalCompositeOperation = 'lighter';
    // ascent thrust tapers with vz; a RETRO-BURN re-fires to brake hard landings; a swing fires
    // them too (the aerial cut + the launched slam ride their own boosters, not a jump). The
    // landing-assist (physics) also fires the retro while easing a descent near the ground, so
    // the plume shows whenever the boosters are cushioning a landing (buggy + bot).
    const boost = buggy.air && buggy.vz > -4 ? Math.min(1, (buggy.vz + 6) / 18) : 0;
    const nearGround = liftPx < 22 * T_HS; // within the landing-assist height window
    const retroR = buggy.air && buggy.vz < -6 && nearGround ? Math.min(1, (-buggy.vz - 4) / 16) : 0;
    const atkFire = playerAtk ? Math.min(1.4, pSnap.atkBoost) : 0;
    const fire = Math.max(boost, retroR * 0.95, atkFire);
    const plume = (bx, by, len, w, a) => {
      // a stacked falloff column: white-hot core → orange → deep orange tail
      const flick = 0.85 + Math.random() * 0.3; // living flame flicker
      glow(bx, by + 1, w * 0.55, '255,244,210', a * 0.95);
      glow(bx, by + 2 + 2.6 * len * flick, w, '255,168,70', a * 0.8);
      glow(bx, by + 2 + 5.4 * len * flick, w * 0.8, '255,120,40', a * 0.6);
      glow(bx, by + 2 + 8.4 * len * flick, w * 0.55, '230,80,30', a * 0.38);
    };
    if (fire > 0.03) {
      for (const ft of pSnap.feet) {
        const [bx, by] = lampPos([ft[0], ft[1], ft[2] - 0.9]);
        plume(bx, by, 1, 4.6, fire); // sole columns: the lift
      }
      for (const fs of pSnap.fists) {
        const [bx, by] = lampPos([fs[0], fs[1], fs[2] - 1.6]);
        plume(bx, by, 0.55, 3.0, fire * 0.8); // gauntlet jets: shorter, sharper
      }
    } else if (buggy.boostHeat > 0.05) {
      // heat afterglow: the soles cool down after cutoff
      for (const ft of pSnap.feet) {
        const [bx, by] = lampPos([ft[0], ft[1], ft[2] - 0.7]);
        glow(bx, by, 2.4, '255,110,45', 0.35 * buggy.boostHeat);
      }
    }
    gctx.restore();
  }
  // ── VEHICLE LAMPS: ship pilot light + wingtip navs, then the headlight halos + tail/brake glows,
  //    all on the same pose/lampPos/glow as every emitter. The ship jet-ribbon spawn already lives
  //    with the ribbon render above, so it's not repeated here. (proto 4530-4625) ──
  {
    const SCl = ROVER_SCALE * ZV,
      STl = Math.sin(0.92);
    const pose = {
      heading: buggy.heading,
      pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
      roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
    };
    const lampPos = (m) => {
      const r = roverRotate(pose, m[0], m[1], m[2]);
      return [sgx + r[0] * SCl, groundSY - atkLiftPx + (r[1] * T_CT - r[2] * STl) * SCl];
    };
    const lampRelY = buggy.y - cam.y;
    const glow = (x, y, rad, rgb, a) => {
      if (a <= 0.012) return;
      if (occluded(x, y, lampRelY, gzr)) return; // hidden behind a nearer rim
      const g = gctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      gctx.fillStyle = g;
      gctx.beginPath();
      gctx.arc(x, y, rad, 0, 6.283);
      gctx.fill();
    };
    const faceVis = (n) => {
      const r = roverRotate(pose, n[0], n[1], n[2]);
      return Math.max(0, Math.min(1, (r[1] * T_CT + r[2] * STl) * 1.5 + 0.18));
    };
    const hlOn = Math.max(0, Math.min(1, (0.58 - SUN.day) / 0.58));
    gctx.save();
    gctx.globalCompositeOperation = 'lighter';
    // SHIP: the idle pilot light + wingtip navs (the burn is the world-anchored ribbon above)
    if (buggy.morphS > 0.7) {
      const tt = Math.min(1, Math.hypot(buggy.vx, buggy.vy) / 70);
      if (tt <= 0.04) {
        // idle pilot light: the main bell glows softly at hover (the engine reads ALIVE)
        const [pbx, pby] = lampPos(shipPose.nozzles[1]);
        glow(pbx, pby, 2.6, '255,160,75', 0.4 + 0.12 * Math.sin(nowT / 180));
      }
      if (hlOn > 0.05)
        for (let wi = 0; wi < 2; wi++) {
          const [bx, by] = lampPos(shipPose.wingtips[wi]);
          glow(bx, by, 1.6, wi === 0 ? '255,90,90' : '120,255,140', 0.8 * hlOn);
        }
    }
    // headlights (glacis pair) + front light bar — gated by forward-facing visibility
    const bloom = 1 + Math.max(0, 0.72 - SUN.day) * 0.9; // halos swell at true night
    const lampLock =
      buggy.morphS > 0.08
        ? 0 // ship axis up: the ground-form lamp rigs are folded away
        : buggy.morph < 0.08
          ? 1
          : buggy.morph > 0.92
            ? 1
            : 0; // lights off mid-transformation
    const hF = hlOn * faceVis([0.95, 0, 0.32]) * lampLock;
    if (hF > 0.02) {
      for (const m of isWalker
        ? [
            [2.2, -1.1, 20.5],
            [2.2, 1.1, 20.5],
          ]
        : [
            [11.8, -1.85, 3.25],
            [11.8, 1.85, 3.25],
          ]) {
        const [lx, ly] = lampPos(m);
        glow(lx, ly, 5.5 * bloom, '255,236,190', 0.85 * hF);
        glow(lx, ly, 1.8, '255,253,242', 1.0 * hF);
      }
      for (const m of isWalker
        ? [
            [3.9, -1.75, 15.5],
            [3.9, 1.75, 15.5],
          ]
        : [
            [8, -1.7, 4.5],
            [8, 0, 4.5],
            [8, 1.7, 4.5],
          ]) {
        const [lx, ly] = lampPos(m);
        glow(lx, ly, 3, '255,240,200', 0.4 * hF);
        glow(lx, ly, 1.2, '255,252,236', 0.65 * hF);
      }
    }
    // tail / brake lights (rear corners) — dim running glow + bright on braking
    const bk = (0.16 + 0.84 * buggy.brake) * faceVis([-0.95, 0, 0.32]) * lampLock;
    if (bk > 0.02 && buggy.morph < 0.08) {
      const rr = 4 + 2.4 * buggy.brake;
      for (const m of [
        [-13.2, -1.85, 3.2],
        [-13.2, 1.85, 3.2],
      ]) {
        const [lx, ly] = lampPos(m);
        glow(lx, ly, rr * bloom, '255,54,34', 0.9 * bk);
        glow(lx, ly, 1.7, '255,175,150', 0.95 * bk);
      }
    }
    gctx.restore();
  }
  // night vignette: gently darken the edges as the sun goes down (proto 4632-4645)
  const nightVig = Math.max(0, 0.72 - SUN.day);
  if (nightVig > 0.01) {
    const vg = gctx.createRadialGradient(BW / 2, BH * 0.5, BH * 0.22, BW / 2, BH * 0.5, BH * 0.92);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(2,3,8,${(nightVig * 0.6).toFixed(3)})`);
    gctx.fillStyle = vg;
    gctx.fillRect(0, 0, BW, BH);
  }
  // enemies in front of the player draw over the body (depth) (proto 4649)
  if (arena) drawCombatEnemies(false);
  // ── HEAVY BOLT slugs in flight: a white-hot core in an amber shell with a fading tail, stretched
  //    along the travel line, lifted by the round's bore height. (proto 4653-4693) ──
  if (arena) {
    for (const bo of bolts) {
      const bx2 = projX(bo.x),
        by2 = projY(bo.y, elevAt(bo.x, bo.y));
      const byz = by2 - bo.z * T_HS * ZV;
      const LEN = 9 * ZV; // the bolt's drawn length (screen px)
      const tx2 = bx2 - bo.dx * LEN,
        ty2 = byz - bo.dy * LEN * T_CT;
      gctx.save();
      // the fading tail (two short segments behind the round)
      for (let t2 = 1; t2 <= 2; t2++) {
        gctx.globalAlpha = 0.28 / t2;
        gctx.strokeStyle = '#ff9c40';
        gctx.lineWidth = 3.2 - t2 * 0.8;
        gctx.beginPath();
        gctx.moveTo(bx2 - bo.dx * LEN * t2, byz - bo.dy * LEN * t2 * T_CT);
        gctx.lineTo(bx2 - bo.dx * LEN * (t2 + 0.7), byz - bo.dy * LEN * (t2 + 0.7) * T_CT);
        gctx.stroke();
      }
      // the bolt body: amber shell over a white-hot core
      gctx.globalAlpha = 0.95;
      gctx.strokeStyle = '#ffb054';
      gctx.lineWidth = 3.6;
      gctx.lineCap = 'round';
      gctx.beginPath();
      gctx.moveTo(bx2, byz);
      gctx.lineTo(tx2, ty2);
      gctx.stroke();
      gctx.strokeStyle = '#fff6e0';
      gctx.lineWidth = 1.4;
      gctx.beginPath();
      gctx.moveTo(bx2, byz);
      gctx.lineTo(tx2, ty2);
      gctx.stroke();
      // the leading glow
      const lg = gctx.createRadialGradient(bx2, byz, 0, bx2, byz, 5.5);
      lg.addColorStop(0, 'rgba(255,248,224,0.9)');
      lg.addColorStop(1, 'rgba(255,156,64,0)');
      gctx.fillStyle = lg;
      gctx.beginPath();
      gctx.arc(bx2, byz, 5.5, 0, 6.283);
      gctx.fill();
      gctx.restore();
    }
    // LANCER ROUNDS: the same slug draw in hostile RED, so incoming fire reads instantly (proto 5001)
    for (const bo of enemyBolts) {
      const [bx2, by2] = w2sG(bo.x, bo.y);
      const byz = by2 - bo.z * T_HS * ZV;
      const LEN = 9 * ZV;
      const tx2 = bx2 - bo.dx * LEN,
        ty2 = byz - bo.dy * LEN * T_CT;
      gctx.save();
      for (let t2 = 1; t2 <= 2; t2++) {
        gctx.globalAlpha = 0.28 / t2;
        gctx.strokeStyle = '#ff5038';
        gctx.lineWidth = 3.2 - t2 * 0.8;
        gctx.beginPath();
        gctx.moveTo(bx2 - bo.dx * LEN * t2, byz - bo.dy * LEN * t2 * T_CT);
        gctx.lineTo(bx2 - bo.dx * LEN * (t2 + 0.7), byz - bo.dy * LEN * (t2 + 0.7) * T_CT);
        gctx.stroke();
      }
      gctx.globalAlpha = 0.95;
      gctx.strokeStyle = '#ff6a4a';
      gctx.lineWidth = 3.6;
      gctx.lineCap = 'round';
      gctx.beginPath();
      gctx.moveTo(bx2, byz);
      gctx.lineTo(tx2, ty2);
      gctx.stroke();
      gctx.strokeStyle = '#ffe0d0';
      gctx.lineWidth = 1.4;
      gctx.beginPath();
      gctx.moveTo(bx2, byz);
      gctx.lineTo(tx2, ty2);
      gctx.stroke();
      const lg = gctx.createRadialGradient(bx2, byz, 0, bx2, byz, 5.5);
      lg.addColorStop(0, 'rgba(255,230,216,0.9)');
      lg.addColorStop(1, 'rgba(255,80,56,0)');
      gctx.fillStyle = lg;
      gctx.beginPath();
      gctx.arc(bx2, byz, 5.5, 0, 6.283);
      gctx.fill();
      gctx.restore();
    }
  }
  // ── IMPACT POPS: a hot radial flash where each round lands (or fizzles out). (proto 4695-4714) ──
  if (arena || impactFlashes.length) {
    for (let i = impactFlashes.length - 1; i >= 0; i--) {
      const fl = impactFlashes[i];
      fl.age += dtReal;
      if (fl.age >= fl.life) {
        impactFlashes.splice(i, 1);
        continue;
      }
      const k = 1 - fl.age / fl.life;
      const x1 = projX(fl.x),
        y1 = projY(fl.y, elevAt(fl.x, fl.y));
      const fy = y1 - fl.z * ZV;
      const fr = 9 * ZV * 0.45 * (0.6 + 0.6 * k);
      const fg = gctx.createRadialGradient(x1, fy, 0, x1, fy, fr);
      fg.addColorStop(0, 'rgba(255,244,214,' + (0.85 * k).toFixed(2) + ')');
      fg.addColorStop(0.5, 'rgba(255,176,84,' + (0.5 * k).toFixed(2) + ')');
      fg.addColorStop(1, 'rgba(255,140,40,0)');
      gctx.fillStyle = fg;
      gctx.beginPath();
      gctx.arc(x1, fy, fr, 0, 6.283);
      gctx.fill();
    }
  }
  // ── MORTAR SHELLS arcing + the blast SHOCK RINGS: the shell is a small amber box at its bore
  //    height; the ring expands + fades on the ground at the impact. (proto 4715-4741) ──
  if (arena) {
    for (const L of lobShells) {
      const sx = projX(L.x),
        sy = projY(L.y, elevAt(L.x, L.y)) - L.z * T_HS * ZV;
      gctx.fillStyle = '#ffd9a0';
      gctx.fillRect(sx - 2, sy - 2, 4, 4);
      gctx.fillStyle = 'rgba(255,156,64,0.55)';
      gctx.fillRect(sx - 4, sy - 4, 8, 8);
    }
    for (let i = aoeRings.length - 1; i >= 0; i--) {
      const r = aoeRings[i];
      r.age += dtReal;
      const k = r.age / 0.36;
      if (k >= 1) {
        aoeRings.splice(i, 1);
        continue;
      }
      const cxp = projX(r.x),
        cyp = projY(r.y, elevAt(r.x, r.y));
      const rad = (4 + 30 * k) * ZV;
      gctx.save();
      gctx.globalAlpha = 0.7 * (1 - k);
      gctx.strokeStyle = '#ffe9c4';
      gctx.lineWidth = 3 * (1 - k) + 1;
      gctx.beginPath();
      gctx.ellipse(cxp, cyp, rad, rad * T_CT, 0, 0, 6.283);
      gctx.stroke();
      gctx.restore();
    }
  }
  // ── ship BLUE BOOSTER: a blue flame plume off the main bell, fired under thrust in the rover's
  //    blue-flame style (blue glow + warm body + white-hot core), aimed aft. Replaces the old orange
  //    ember exhaust + jet-ribbon contrail. Ship form only; positioned on the rendered bell exactly
  //    like the old ribbon spawn (pose-matched + the whole-sprite tilt rotation). ──
  if (isShip && buggy.morphS > 0.7) {
    const tt = Math.min(1, Math.hypot(buggy.vx, buggy.vy) / 70);
    if (tt > 0.08) {
      const SCl = ROVER_SCALE * ZV,
        STl = Math.sin(0.92);
      const pose = {
        heading: buggy.heading,
        pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
        roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
      };
      const lampPos = (m) => {
        const r = roverRotate(pose, m[0], m[1], m[2]);
        return [sgx + r[0] * SCl, groundSY + (r[1] * T_CT - r[2] * STl) * SCl];
      };
      const nz = shipPose.nozzles[1] || [-18, 0, 3.2];
      let pN = lampPos(nz); // bell mouth (plume base)
      let pA = lampPos([nz[0] - 15, nz[1], nz[2]]); // a point further aft -> the plume axis
      if (Math.abs(shipTilt) > 0.015) {
        const cxR = sgx,
          cyR = groundSY + (roverBuf.height / 2 - ROVER_ANCHOR) * (1 + buggy.sq) * ZV;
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
      const len = (17 * tt + 7) * flick * ZV;
      const wid = (1.2 * tt + 1.2) * ZV;
      const tipX = pN[0] + dx * len,
        tipY = pN[1] + dy * len;
      gctx.save();
      gctx.globalCompositeOperation = 'lighter';
      // blue glow haze around the plume
      const gx = pN[0] + dx * len * 0.42,
        gy = pN[1] + dy * len * 0.42;
      const gr = Math.max(wid * 2.0, len * 0.5);
      const gg = gctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      gg.addColorStop(0, 'rgba(90,150,255,' + (0.42 * tt).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(90,150,255,0)');
      gctx.fillStyle = gg;
      gctx.beginPath();
      gctx.arc(gx, gy, gr, 0, 6.283);
      gctx.fill();
      // warm flame body (tapered)
      gctx.fillStyle = 'rgba(255,236,200,' + (0.85 * tt).toFixed(3) + ')';
      gctx.beginPath();
      gctx.moveTo(pN[0] + px * wid, pN[1] + py * wid);
      gctx.lineTo(pN[0] - px * wid, pN[1] - py * wid);
      gctx.lineTo(
        pN[0] + dx * len * 0.7 + px * wid * 0.32,
        pN[1] + dy * len * 0.7 + py * wid * 0.32,
      );
      gctx.lineTo(tipX, tipY);
      gctx.lineTo(
        pN[0] + dx * len * 0.7 - px * wid * 0.32,
        pN[1] + dy * len * 0.7 - py * wid * 0.32,
      );
      gctx.closePath();
      gctx.fill();
      // white-hot core
      gctx.fillStyle = 'rgba(255,255,255,' + (0.9 * tt).toFixed(3) + ')';
      gctx.beginPath();
      gctx.moveTo(pN[0] + px * wid * 0.5, pN[1] + py * wid * 0.5);
      gctx.lineTo(pN[0] - px * wid * 0.5, pN[1] - py * wid * 0.5);
      gctx.lineTo(pN[0] + dx * len * 0.6, pN[1] + dy * len * 0.6);
      gctx.closePath();
      gctx.fill();
      gctx.restore();
    }
  }
  // ── TELEGRAPH BEACONS: a tapered beam springs up from the ground with a pulsing glowing tip —
  //    signals a combat event at a location (an incoming telegraph attack). Rises in, holds, fades.
  //    (proto 4743-4785) ──
  if (arena || eventMarkers.length) {
    for (let i = eventMarkers.length - 1; i >= 0; i--) {
      const mk = eventMarkers[i];
      mk.age += dtReal;
      if (mk.age >= mk.life) {
        eventMarkers.splice(i, 1);
        continue;
      }
      const t = mk.age / mk.life;
      const riseK = Math.min(1, mk.age / 0.16); // springs up
      const fade = t > 0.78 ? (1 - t) / 0.22 : 1; // fades the last beat
      const h = mk.peakH * riseK * (1 + 0.04 * Math.sin(nowT / 90)); // a slight bob
      const bx = projX(mk.x),
        by = projY(mk.y, elevAt(mk.x, mk.y));
      const tipX = bx,
        tipY = by - h * T_HS * ZV;
      gctx.save();
      // the stem: a tapered beam, transparent at the ground → colour at the tip
      const grad = gctx.createLinearGradient(bx, by, tipX, tipY);
      grad.addColorStop(0, 'rgba(' + mk.color + ',0)');
      grad.addColorStop(1, 'rgba(' + mk.color + ',' + (0.85 * fade).toFixed(2) + ')');
      gctx.strokeStyle = grad;
      gctx.lineWidth = 2.5;
      gctx.beginPath();
      gctx.moveTo(bx, by);
      gctx.lineTo(tipX, tipY);
      gctx.stroke();
      // the GLOWING TIP: a pulsing radial orb + a white-hot core
      const pulse = 0.7 + 0.3 * Math.sin(nowT / 70);
      const r = (5 + 2.5 * pulse) * Math.min(1, riseK * 1.4);
      const og = gctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, r * 2.4);
      og.addColorStop(0, 'rgba(' + mk.color + ',' + (0.95 * fade * pulse).toFixed(2) + ')');
      og.addColorStop(0.45, 'rgba(' + mk.color + ',' + (0.45 * fade).toFixed(2) + ')');
      og.addColorStop(1, 'rgba(' + mk.color + ',0)');
      gctx.fillStyle = og;
      gctx.beginPath();
      gctx.arc(tipX, tipY, r * 2.4, 0, 6.283);
      gctx.fill();
      gctx.fillStyle = 'rgba(255,255,255,' + (0.9 * fade * pulse).toFixed(2) + ')';
      gctx.beginPath();
      gctx.arc(tipX, tipY, 1.7, 0, 6.283);
      gctx.fill();
      gctx.restore();
    }
  }
  // ── combat sparks (screen-space, over the bodies) + floating DAMAGE NUMBERS (world-space, rising
  //    + fading). Both ride dtReal so they animate through the hitstop freeze. (proto 4787-4858) ──
  if (arena || sparks.length || floaters.length || slashes.length || drops.length) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= dtReal;
      if (p.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      p.x += p.vx * dtReal;
      p.y += p.vy * dtReal;
      p.vy += 220 * dtReal;
      gctx.fillStyle = 'rgba(' + p.c + ',' + Math.min(1, p.life * 4).toFixed(2) + ')';
      gctx.fillRect(p.x, p.y, p.sz, p.sz);
    }
    // SLASH crescents: a filled tapered wedge swept through the strike cone — a ground-level
    // shockwave under the blade, with a bright leading edge
    for (let i = slashes.length - 1; i >= 0; i--) {
      const sl = slashes[i];
      sl.age += dtReal;
      if (sl.age >= sl.life) {
        slashes.splice(i, 1);
        continue;
      }
      const k = sl.age / sl.life;
      const cxp = projX(sl.x),
        cyp = projY(sl.y, elevAt(sl.x, sl.y));
      const rOut = sl.range * ZV * (0.8 + 0.45 * k); // sweeps outward
      const rIn = rOut * 0.52;
      const a0 = sl.face - sl.arc,
        a1 = sl.face + sl.arc;
      gctx.save();
      gctx.globalAlpha = (1 - k) * (sl.heavy ? 0.5 : 0.32);
      gctx.fillStyle = sl.heavy ? '#fff1c0' : '#a8e8fb';
      gctx.beginPath();
      gctx.ellipse(cxp, cyp, rOut, rOut * T_CT, 0, a0, a1);
      gctx.ellipse(cxp, cyp, rIn, rIn * T_CT, 0, a1, a0, true);
      gctx.closePath();
      gctx.fill();
      gctx.globalAlpha = (1 - k) * (sl.heavy ? 0.9 : 0.65);
      gctx.strokeStyle = sl.heavy ? '#ffffff' : '#dffaff';
      gctx.lineWidth = sl.heavy ? 3 : 2;
      gctx.beginPath();
      gctx.ellipse(cxp, cyp, rOut, rOut * T_CT, 0, a0, a1);
      gctx.stroke();
      gctx.restore();
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.age += dtReal;
      if (f.age >= f.life) {
        floaters.splice(i, 1);
        continue;
      }
      f.z += f.vy * dtReal; // rise (the fade fraction now lives in floaterAlpha)
      const fx = projX(f.x),
        fy = projY(f.y, elevAt(f.x, f.y)) - f.z * ZV;
      // the style is shared with the cavern (src/space/combatFloaters.js): a heavy dark
      // stroke under the fill, so a number stays legible over any ground beneath it
      drawFloater(gctx, f, fx, fy);
    }
    // LOOT DROPS: pop off the body + settle on the ground, then (after the wave clears) vacuum
    //   toward the player. Glint = amber fleck, Core = cyan singularity orb. Placeholder art --
    //   the real Core sprite comes later. Vacuum + bank are added in the clear hook (updateMorph).
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.age += dtReal;
      if (d.vac) {
        // VACUUM: a curved bezier to the live player, ease-in + a floaty z-arc; bank on arrival
        d.vt += dtReal;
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
        d.x += d.vx * dtReal;
        d.y += d.vy * dtReal;
        d.z += d.vz * dtReal;
        d.vz -= 150 * dtReal;
        if (d.z <= 0) {
          d.z = 0;
          d.vz = 0;
          d.vx = 0;
          d.vy = 0;
        }
      }
      const bob = d.z === 0 && !d.vac ? Math.sin((d.age + d.x) * 3) * 1.5 : 0;
      const ddx = projX(d.x),
        ddy = projY(d.y, elevAt(d.x, d.y)) - d.z * ZV - bob;
      gctx.save();
      if (d.kind === 'core') {
        gctx.globalAlpha = 0.95;
        gctx.fillStyle = '#7ad0ff';
        gctx.beginPath();
        gctx.arc(ddx, ddy, 4, 0, Math.PI * 2);
        gctx.fill();
        gctx.fillStyle = '#ffffff';
        gctx.beginPath();
        gctx.arc(ddx, ddy, 1.6, 0, Math.PI * 2);
        gctx.fill();
        gctx.globalAlpha = 0.5;
        gctx.strokeStyle = '#7ad0ff';
        gctx.lineWidth = 1;
        gctx.beginPath();
        gctx.arc(ddx, ddy, 6, 0, Math.PI * 2);
        gctx.stroke();
      } else {
        gctx.globalAlpha = 0.92;
        gctx.fillStyle = '#ffd24a';
        gctx.beginPath();
        gctx.moveTo(ddx, ddy - 4);
        gctx.lineTo(ddx + 3, ddy);
        gctx.lineTo(ddx, ddy + 4);
        gctx.lineTo(ddx - 3, ddy);
        gctx.closePath();
        gctx.fill();
        gctx.fillStyle = '#fff6d8';
        gctx.fillRect(ddx - 1, ddy - 1, 2, 2);
      }
      gctx.restore();
    }
    gctx.textAlign = 'left';
  }
  // ── arena wall: a world-anchored energy ring around the sealed arena — a projected ellipse
  //    (the tilt squashes y) with a pulsing double line + a faint containment fill, so the
  //    boundary reads solid. Snaps in over ~0.4s on seal. (proto 4860-4886) ──
  if (arena) {
    // THE SHARED EVENT RING, sealed. An EXTRACTION wall is amber and RISES over
    // 0.6s; an encounter wall is cyan and SNAPS over 0.4s. Same construction, and
    // the difference is authorship: you were not ambushed, you raised it.
    const mine = !!extractor;
    const pulse = 0.6 + 0.4 * Math.sin(nowT / (mine ? 180 : 120));
    const raw = Math.min(1, arena.sealT / (mine ? 0.6 : 0.4));
    const seal = mine ? raw * raw * (3 - 2 * raw) : raw; // amber eases up, cyan snaps
    drawEventRing(gctx, arena.x, arena.y, arena.radius, {
      rgb: mine ? '247,179,77' : '120,232,243',
      state: 'sealed',
      pulse,
      seal,
      strike: wallStrike,
      strikeAng: wallStrikeAng,
    });
  }
  // ── coup-de-grace screen flash + the SMASH meter readout. The HP bar, the enemies-left count,
  //    and the on-canvas button glow land with the win/lose HUD. (proto 4895-4960) ──
  if (arena || smashFlash > 0 || defeatFlash > 0 || playerHitFlash > 0) {
    const W = BW,
      H = BH;
    // GET-HIT vignette: a SHARP red edge-pulse the instant a hit lands -- distinct from the white
    // finisher pop; front-loaded so it punches then fades fast. Decays on REAL time right here so it
    // can never persist. (proto 5244)
    if (playerHitFlash > 0) {
      const hk2 = Math.pow(Math.min(1, playerHitFlash / 0.25), 1.6);
      const vg = gctx.createRadialGradient(W / 2, H / 2, H * 0.22, W / 2, H / 2, H * 0.72);
      vg.addColorStop(0, 'rgba(170,20,16,0)');
      vg.addColorStop(1, 'rgba(170,20,16,' + (0.62 * hk2).toFixed(3) + ')');
      gctx.fillStyle = vg;
      gctx.fillRect(0, 0, W, H);
      playerHitFlash -= dtReal;
    }
    // SLAM CONTACT FLASH: a frame-wide white pop the instant the finisher lands — it decays on REAL
    // time so it burns through the hitstop freeze and releases with it.
    if (slamFlash > 0) {
      gctx.fillStyle = `rgba(255,252,240,${((slamFlash / 0.12) * 0.22).toFixed(3)})`;
      gctx.fillRect(0, 0, W, H);
      slamFlash -= dtReal;
    }
    // DEFEAT wash + DOWNED banner (the knockout beat)
    if (defeatFlash > 0 || defeatT > 0) {
      const k = defeatT > 0 ? Math.min(1, defeatT / 1.4) : Math.min(1, defeatFlash / 0.6);
      gctx.fillStyle = `rgba(120,16,16,${(0.45 * k).toFixed(2)})`;
      gctx.fillRect(0, 0, W, H);
      gctx.fillStyle = `rgba(255,90,74,${k.toFixed(2)})`;
      gctx.font = 'bold 34px monospace';
      gctx.textAlign = 'center';
      gctx.fillText('DOWNED', W / 2, H / 2);
      gctx.textAlign = 'left';
    }
    // the coup's screen flash: a white bloom that fades
    if (smashFlash > 0) {
      gctx.fillStyle = `rgba(255,250,235,${(Math.min(1, smashFlash / 0.55) * 0.5).toFixed(2)})`;
      gctx.fillRect(0, 0, W, H);
    }
    if (arena) {
      // PLAYER HP (top-left, below the coord pill)
      const pad = 16,
        barW = Math.min(260, W * 0.42),
        barH = 12,
        barTop = 54;
      gctx.fillStyle = 'rgba(6,10,16,0.7)';
      gctx.fillRect(pad - 3, barTop - 3, barW + 6, barH + 6);
      gctx.fillStyle = '#23303c';
      gctx.fillRect(pad, barTop, barW, barH);
      const hpK = Math.max(0, arenaPlayerHP / 100);
      gctx.fillStyle = hpK > 0.3 ? '#5ad27a' : '#ff5a4a';
      gctx.fillRect(pad, barTop, barW * hpK, barH);
      gctx.fillStyle = '#cfe3ee';
      gctx.font = '11px monospace';
      gctx.fillText('HP', pad, barTop + barH + 14);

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
      if (extractor && extractor.state !== 'falling') {
        const eTop = barTop + barH + 20;
        gctx.fillStyle = 'rgba(6,10,16,0.7)';
        gctx.fillRect(pad - 3, eTop - 3, barW + 6, barH + 6);
        gctx.fillStyle = '#3a2c18';
        gctx.fillRect(pad, eTop, barW, barH);
        const eK = Math.max(0, extractor.hp / 100);
        // it goes RED at the same threshold the player's does, so "about to lose
        // this" is one colour everywhere rather than two conventions
        gctx.fillStyle = eK > 0.3 ? '#f7b34d' : '#ff5a4a';
        gctx.fillRect(pad, eTop, barW * eK, barH);
        // the wave marks: how much of this bar one more wave might cost
        gctx.fillStyle = 'rgba(10,14,20,0.55)';
        for (let i = 1; i < 4; i++) gctx.fillRect(pad + (barW * i) / 4, eTop, 1, barH);
        gctx.fillStyle = '#e8c98a';
        gctx.font = '11px monospace';
        gctx.fillText('EXTRACTOR', pad, eTop + barH + 14);
      }
      // enemies remaining
      const left = enemies.filter((e) => !e.dead).length;
      gctx.textAlign = 'right';
      gctx.fillStyle = '#ff8a7a';
      gctx.fillText(left + ' LEFT', W - pad, pad + 11);
      gctx.textAlign = 'left';
      // (the SMASH meter is now the surface HUD action button's charge ring, see
      // [[Surface HUD]]; HP + enemies-left stay here pending an amber re-skin.)
    }
  }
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
function drawCombatEnemies(back) {
  for (const e of enemies.slice().sort((a, b) => a.y - b.y))
    if (back ? e.y < buggy.y : e.y >= buggy.y) drawEnemyActor(e);
}

// ── DRIVE the rover: one physics + camera step. dt in seconds, joy = { x, y } in
//    [-1,1]. Faithful to the prototype's grounded + air rover-form loop; the
//    mech/ship/walker morphs are later slices.
function updateMorph(dt, joy) {
  stepExtractor(dt);
  // decays HERE, not in stepExtractor: that returns early with no extractor, so an
  // encounter wall's strike flash would have stuck on full forever after one hit
  if (wallStrike > 0) wallStrike = Math.max(0, wallStrike - dt / 0.35);
  if (dt > 0.05) dt = 0.05; // clamp a long frame (tab-switch) so the step stays stable
  // Keep the field ring resident around the player, leading along the velocity vector so
  // ground arrives before it is looked at. buggy carries the position in BOTH modes --
  // driveFigure walks the same object when on foot -- so there is no second case here.
  if (fieldGrid !== null && !bakeWorkerTick(buggy.x, buggy.y, buggy.vx, buggy.vy))
    gridEnsure(fieldGrid, buggy.x, buggy.y, buggy.vx, buggy.vy, ROWS_PER_FRAME);
  if (onFoot) {
    driveFigure(dt, joy);
    return;
  }
  // HITSTOP: while the timer runs, WORLD time crawls to ~8% — a landed finisher/coup hangs the
  // frame for weight. Real time still decays the timer, the shake, and the kicks (proto 2067-2069).
  dtReal = dt;
  if (hitstopT > 0) hitstopT -= dtReal;
  dt = hitstopT > 0 ? dtReal * 0.08 : dtReal;
  dtScene = dt;
  if (arrivalT != null) joy = { x: 0, y: 0 }; // arrival descent is automated; ignore control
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
        camBobV += 9;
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
            col: surf ? surf.dustCol : [200, 200, 200],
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
        camBobV += 9;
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
  const ACCEL = shipLock ? 430 : walker ? WALKER_DRIVE.ACCEL : 280,
    MAX = shipLock ? 235 : walker ? WALKER_DRIVE.MAX : 150,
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
    const blockX = !shipLock && (inDeepWater(mnx, buggy.y) || inCaveHole(mnx, buggy.y));
    const blockY = !shipLock && (inDeepWater(buggy.x, mny) || inCaveHole(buggy.x, mny));
    if (blockX) buggy.vx = 0;
    else buggy.x = mnx;
    if (blockY) buggy.vy = 0;
    else buggy.y = mny;
  }
  const speed = Math.hypot(buggy.vx, buggy.vy);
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
    // ── auto-jump: striding toward a DEEP drop fires the booster hop across it (proto 2255-2269).
    //    Probe along the actual velocity (not the eased heading) at three speed-scaled distances —
    //    narrow chasms, off-angle and fast approaches all trigger; the deepest sample decides.
    //    SUPPRESSED on ICE: the sheet is flat — its fracture network lives in elevAt as cosmetic
    //    seams the walker bridges, not chasms it hops (mirrors the rover's iceAmt===0 launch gate). ──
    if (walker && speed > 22 && iceAmt === 0) {
      const ivx = buggy.vx / speed,
        ivy = buggy.vy / speed;
      const look = 8 + speed * 0.1;
      let deep = 0;
      for (const ds of [0.6, 1.0, 1.45]) {
        const drop = buggy.z - elevAt(buggy.x + ivx * look * ds, buggy.y + ivy * look * ds);
        if (drop > deep) deep = drop;
      }
      if (deep > 7) doJump();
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
      camBobV += Math.min(45, impact) * 0.22; // landing jolts the camera, not the sprite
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
          col: surf ? surf.dustCol : [200, 200, 200],
          ember: surf && surf.ember && Math.random() < 0.4,
          glint: surf && surf.glint && Math.random() < 0.4,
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
      if (arrivalT != null) {
        // ── ARRIVAL: one continuous descending glide. The ship enters from offscreen (camera held
        //    on the spawn), the camera picks it up as it reaches frame centre, then it KEEPS FLYING
        //    forward while it descends -- no stop, no vertical drop. camZ follows buggy.z down, so the
        //    ground rises into frame through the oblique projection. ──
        arrivalT += dt;
        const g = Math.min(1, arrivalT / ARRIVAL_GLIDE);
        const ge = g * g * g * (g * (g * 6 - 15) + 10); // smootherstep
        // forward glide: fast on the run-in, decaying to 0 by touchdown so it hands to flight clean
        const spd = ARRIVAL_SPEED * (1 - ge);
        buggy.vx = spd;
        buggy.vy = 0;
        buggy.heading = 0; // face the glide direction (+x, entering from the left)
        buggy.x += spd * dt;
        buggy.y = arrivalColY;
        // descent: ease the altitude down over the glide, leveling into the hover at the end
        buggy.hoverZ = ARRIVAL_ALT + ((gasGiantMode ? GAS_CRUISE : 30) - ARRIVAL_ALT) * ge;
        const zTgt = floorZ + buggy.hoverZ;
        buggy.vz = dt > 0 ? Math.max(-220, (zTgt - buggy.z) / dt) : 0; // real descent velocity (retro pose)
        buggy.climbS += (-14 * (1 - ge) - buggy.climbS) * Math.min(1, dt * 4); // nose-trim on the way down
        buggy.z = zTgt;
        buggy.gearS += ((g > 0.7 ? 1 : 0) - buggy.gearS) * Math.min(1, dt * 2.5); // gear drops late
        if (arrivalT >= ARRIVAL_GLIDE) arrivalT = null;
      } else if (exitT != null) {
        // ── EXIT: the inverse of the arrival. From hover the ship powers up, pitches up, climbs, and
        //    flies out to the upper-right. camZ follows the fast climb (it lags, so the ship rises up
        //    the frame, the ground falls away, and the deck reappears) while the camera holds X (gated
        //    below) so the ship exits the right edge. The scene watches isExiting() fall, then fires
        //    the transition back to orbit. ──
        exitT += dt;
        const g = Math.min(1, exitT / EXIT_DUR);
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
          (gasGiantMode ? GAS_CRUISE : 30) + (ARRIVAL_ALT - (gasGiantMode ? GAS_CRUISE : 30)) * ge; // climb: hover -> drop-in altitude
        const zTgt = floorZ + buggy.hoverZ;
        buggy.vz = dt > 0 ? Math.min(260, (zTgt - buggy.z) / dt) : 0; // climbing (positive vz)
        buggy.climbS += (14 * ge - buggy.climbS) * Math.min(1, dt * 4); // nose UP on the climb-out
        buggy.z = zTgt;
        // hand off the moment the ship clears the right edge (it has climbed + flown out of frame),
        // with the full duration as a fallback -- avoids a dead beat of empty surface after it leaves
        if ((BW > 0 && (buggy.x - cam.x) * ZV > BW / 2 + 70) || exitT >= EXIT_DUR) exitT = null;
      } else {
        const hovTgt = gasGiantMode
          ? GAS_CRUISE + Math.min(30, speed * 0.18) // gas: cruise inside the cloud band
          : 30 + Math.min(45, speed * 0.28); // real altitude: ~30 idle, ~75 at cruise
        buggy.hoverZ += (hovTgt - buggy.hoverZ) * Math.min(1, dt * 2.2);
        const hovBob = Math.sin(nowT / 476) * 0.22 * Math.min(1, buggy.hoverZ);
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
    if (iceAmt === 0 && !walker && !shipLock) {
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
  if (arrivalT != null) {
    // banked while sweeping in, levels off into the straight glide over the first part of the arrival
    const be = Math.min(1, arrivalT / (ARRIVAL_GLIDE * 0.4));
    bankTgt = ARRIVAL_ENTRY_BANK * (1 - be * be * (3 - 2 * be));
  } else if (exitT != null) {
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
    buggy.pitch + buggy.accPitch + Math.sin(nowT * 0.022) * 0.018 * Math.min(1, speed / 55);
  buggy.sq += (0 - buggy.sq) * Math.min(1, dt * 9);
  buggy.wheelRot += (speed * dt) / 4;
  // camera height eases to the ground (proto 2485)
  camZ += ((shipLock ? buggy.z : gz) - camZ) * Math.min(1, dt * (shipLock ? 2.4 : 5));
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
  camBobV += (-camBob * 55 - camBobV * 8) * dt;
  camBob += camBobV * dt;
  // ── ENCOUNTERS: only the grounded WALKER form fights (not the rover, not in flight). Driving
  //    the walker into an idle zone seals it into an arena (one fight at a time); walkable rejects
  //    water + cliff faces so a zone never centers off-map. The wave spawn + HP land with the next
  //    slice — here the arena seals, the camera reframes, and the wall contains you. (proto 2722-2742) ──
  const canFight = buggy.form === 1 && buggy.morph > 0.9 && buggy.morphS < 0.1 && !buggy.air;
  // the AIM RAISE: the heavy-bolt cannon levels from the low ready as a fight seals, drops back
  // after — the bench's aim dial, driven live (proto 2727)
  gunAim += ((arena && playerWeapon === 'heavybolt' ? 1 : 0) - gunAim) * Math.min(1, dt * 6);
  if (canFight && !arena) {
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
      arena = {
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
      arenaPlayerHP = 100; // every encounter starts at full
      camShakeAmp = Math.min(4, camShakeAmp + 2.2); // the seal SLAMS in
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
  if (arena) {
    arena.sealT += dt; // advance the seal-ring snap-in
    // ── DEFEAT: HP hit 0. The whole DOWNED beat freezes the fight (a slow, red-washed pause), then
    //    the encounter releases — the seal breaks, enemies disperse, HP refills, and the zone is
    //    marked done so the respawn can't instantly re-seal into a death loop. A sandbox knockout,
    //    not a run-end. (proto 2791-2812; render() / rAF tail → an early return from updateMorph —
    //    renderSurface still draws the frozen, washed frame.) ──
    if (defeatT > 0) {
      defeatT -= dtReal;
      if (defeatFlash > 0) defeatFlash -= dtReal;
      if (defeatT <= 0) {
        zoneRt.clearActive();
        // a knockout ABANDONS the extractor where it stands, keeping whatever it
        // already pulled: going down costs the seam and the machine, not the units
        // already earned
        extractor = null;
        drops.length = 0; // a knockout loses the unswept loot -- defeat banks nothing
        arena = null;
        setCombatActive(false); // fight lost -- cut any ringing enemy voices
        stopCombatMusic(); // the fight is over (a knockout, not a run-end)...
        startMusic(false); // ...so the calm surface music resumes (the same planet)
        enemies.length = 0;
        playerAtk = null;
        comboActive = false;
        arenaPlayerHP = 100;
      }
      return;
    }
    // the HARD WALL: clamp the player inside every frame the seal holds, and on contact kill the
    // inward velocity component so they slide along the wall instead of jittering into it (proto 3448)
    const pcf = confineToArena(buggy.x, buggy.y, arena.x, arena.y, arena.radius, 2.5);
    if (pcf.hit) {
      buggy.x = pcf.x;
      buggy.y = pcf.y;
      // flash the wall at the contact arc -- it is what makes a boundary feel like
      // a surface rather than a drawing
      wallStrike = 1;
      wallStrikeAng = Math.atan2((buggy.y - arena.y) * T_CT, buggy.x - arena.x);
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
            arena.x,
            arena.y,
            arena.radius,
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
          arena.x,
          arena.y,
          arena.radius,
          0.6,
          ENEMY_R,
        );
        if (bo.hit) {
          e.x = bo.x;
          e.y = bo.y;
          e.vx = bo.vx;
          e.vy = bo.vy;
          e.z = Math.max(e.z, 3);
          camShakeAmp = Math.min(4, camShakeAmp + 0.6);
          const wsx = projX(e.x),
            wsy = projY(e.y, elevAt(e.x, e.y));
          for (let k = 0; k < 4; k++)
            sparks.push({
              x: wsx,
              y: wsy - e.z * ZV,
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
            enemyHit(panFromScreenX(projX(o.x), BW), 0.8); // a flung body crunched another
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
            const exTgt = extractor && extractor.state !== 'falling' ? extractor : null;
            if (exTgt) {
              const md = Math.hypot(e.slamX - exTgt.x, e.slamY - exTgt.y);
              if (md < SLAM_R && smashFlash <= 0) {
                exTgt.hp = Math.max(0, exTgt.hp - 14);
                camShakeAmp = Math.min(4, camShakeAmp + 1.6);
                floaters.push({
                  x: exTgt.x,
                  y: exTgt.y,
                  z: 18,
                  vy: -34,
                  life: 0.7,
                  age: 0,
                  txt: '14',
                  c: '247,179,77',
                });
                if (exTgt.hp <= 0) {
                  // the machine is destroyed: the seam is abandoned, but every unit
                  // already pulled is kept -- a survived wave is what pays
                  extractor = null;
                  releaseArena();
                }
              }
            }
            const sd = Math.hypot(e.slamX - buggy.x, e.slamY - buggy.y);
            if (sd < SLAM_R && smashFlash <= 0) {
              arenaPlayerHP = Math.max(0, arenaPlayerHP - 18); // a big bite -- it's a SLAM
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
              playerHitFlash = 0.25; // a sharp red edge-pulse: you took the slam
              playerHit(); // the slam connected
              camShakeAmp = Math.min(8, camShakeAmp + 2.5); // a connect kicks harder
            }
            hitstopT = Math.max(hitstopT, hitstopFor(_slamStep)); // the impact FREEZE (weight)
            camShakeAmp = Math.min(7, camShakeAmp + 4.2); // a heavy jolt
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
          enemyAttack(panFromScreenX(projX(e.x), BW)); // the slam wind-up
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
            enemyFire(panFromScreenX(projX(e.x), BW)); // the blaster report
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
          enemyCharge(panFromScreenX(projX(e.x), BW)); // the bore spool-up telegraph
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
      const cf = confineToArena(e.x, e.y, arena.x, arena.y, arena.radius, ENEMY_R);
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
    if (arenaPlayerHP <= 0 && defeatT <= 0) {
      defeatT = 1.4;
      defeatFlash = 0.6;
      hitstopT = 0.25;
      camShakeAmp = 4;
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
    const reachMax = comboReach(PLAYER_COMBO);
    const inReach = nearestE && Math.sqrt(nearD) < reachMax;
    const holdString = holdsString({
      stopped,
      blocked: smashFlash > 0, // the coup-de-grace flash blocks the string
      inReach: !!inReach,
      active: comboActive,
      graceT: comboGraceT,
      grace: PLAYER_COMBO.grace,
    });
    if (holdString) {
      if (!comboActive) {
        comboActive = true;
        comboT = 0;
        comboPrevT = 0;
        comboGraceT = 0;
      }
      comboGraceT = inReach ? 0 : comboGraceT + dt;
      comboPrevT = comboT;
      comboT += dt;
      const animNow = comboAnim(PLAYER_COMBO, comboT);
      if (nearestE) {
        // aim the string at the nearest enemy; turn the body that way
        combatFace = Math.atan2(nearestE.y - buggy.y, nearestE.x - buggy.x);
        // the CANNON tracks its mark fast (the bore must be ON target by the shot frame); the
        // sword keeps the weightier body turn
        buggy.heading = turnToward(
          buggy.heading,
          combatFace,
          playerWeapon === 'heavybolt' ? 30 : 12,
          dt,
        );
        // STEP-IN: a real stride toward the target through the wind-up (a position nudge, not
        // velocity, so the stop check stays true; the arena wall clamp still contains it)
        const w = animNow.step;
        if (!animNow.idle) {
          const adv = stepInAdvance(w, animNow.at, Math.sqrt(nearD), dt);
          if (adv > 0) {
            const lnx = buggy.x + Math.cos(combatFace) * adv;
            const lny = buggy.y + Math.sin(combatFace) * adv;
            if (!inDeepWater(lnx, buggy.y)) buggy.x = lnx; // do not lunge into deep ocean
            if (!inDeepWater(buggy.x, lny)) buggy.y = lny;
          }
        }
      }
      // resolve strikes whose contact instant crossed this frame (the instants sit on the
      // animation impact frames). every fired step is a blade strike (greatsword only here).
      const fired = strikesInWindow(PLAYER_COMBO, comboPrevT, comboT);
      for (const w of fired) {
        if (w.gun) {
          // ── HEAVY BOLT shot frame (the damage instant IS the muzzle frame). The mortar LOBS a
          //    ballistic shell; the SLUG fires a flat bolt. ──
          muzzleFlashT = w.lob ? 0.13 : 0.09;
          weaponSwing('gun', w.lob); // the muzzle report + the duck
          // recoil: the cannon answers — the camera kicks BACK along the bore, harder on the mortar
          const rk = w.lob ? 4.2 : 2.6;
          camKickX -= Math.cos(combatFace) * rk;
          camKickY -= Math.sin(combatFace) * rk * 0.6 + (w.lob ? 1.2 : 0.5);
          camShakeAmp = Math.min(4, camShakeAmp + (w.lob ? 2.4 : 1.1));
          // shell eject off the receiver (screen-space brass)
          if (muzzleScreen) {
            sparks.push({
              x: muzzleScreen.recv[0],
              y: muzzleScreen.recv[1],
              vx: -Math.cos(combatFace) * 50 + (Math.random() - 0.5) * 40,
              vy: -55 - Math.random() * 45,
              life: 0.3 + Math.random() * 0.2,
              c: '255,214,130',
              sz: 2,
            });
          }
          if (w.lob) {
            // THE MORTAR LOBS: a ballistic shell solved to land on the nearest mark in ~0.9s —
            // the blast does the damage work
            let tx = buggy.x + Math.cos(combatFace) * 60,
              ty = buggy.y + Math.sin(combatFace) * 60;
            if (nearestE) {
              tx = nearestE.x;
              ty = nearestE.y;
            }
            const T = 0.9,
              GZ = 46;
            // the shell leaves the BORE MOUTH, not the chest
            const sx0 = hbMuzzleW ? hbMuzzleW[0] : buggy.x,
              sy0 = hbMuzzleW ? hbMuzzleW[1] : buggy.y,
              sz0 = hbMuzzleW ? hbMuzzleW[2] : 9;
            lobShells.push({
              x: sx0,
              y: sy0,
              z: sz0,
              vx: (tx - sx0) / T,
              vy: (ty - sy0) / T,
              vz: (0 - sz0 + 0.5 * GZ * T * T) / T,
              dmg: w.dmg,
            });
            hitstopT = 0.06; // the launch beat; the LANDING carries the big stop
            continue;
          }
          // THE SLUG fires a LONG BOLT from the bore mouth down the barrel line, with a simple
          // lead so a hopping mark meets it
          const ox = hbMuzzleW ? hbMuzzleW[0] : buggy.x,
            oy = hbMuzzleW ? hbMuzzleW[1] : buggy.y,
            oz = hbMuzzleW ? hbMuzzleW[2] : 9;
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
          face: combatFace,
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
          if (!inStrikeCone(ex, ey, w.range + ENEMY_R, combatFace, w.arc)) continue;
          hitAny = true;
          const dd = Math.hypot(ex, ey) || 1;
          const nx = ex / dd,
            ny = ey / dd;
          applyHit(e, w, nx, ny, MELEE_HIT_FLASH, true);
          enemyHit(panFromScreenX(projX(e.x), BW), w.heavy ? 1.4 : 1, 'plasma');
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
              y: hsy - e.z * ZV,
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
          hitstopT = hitstopFor(w);
          const kick = w.heavy ? 5 : 2.2;
          camKickX += Math.cos(combatFace) * kick;
          camKickY += Math.sin(combatFace) * kick * 0.6;
          camShakeAmp = Math.min(4, camShakeAmp + (w.heavy ? 1.6 : 0.4));
          if (w.heavy) slamFlash = 0.12;
        }
      }
    } else {
      comboActive = false;
      comboT = 0;
      comboPrevT = 0;
      comboGraceT = 0;
    }
    // ── BOLTS in flight: fast straight rounds at bore height. updateBolts is the one source of
    //    truth for the damage + knock; the kill and the BITE (hitstop) stay scene-side. (proto
    //    3289-3325; the impact flash + the fizzle pops are deferred to the gun-flourish sub-slice.) ──
    const boltRes = updateBolts(bolts, dt, enemies, (e) => e.launched > 0, true);
    for (const { bolt: bo, target: hit } of boltRes.impacts) {
      enemyHit(panFromScreenX(projX(hit.x), BW), 1, 'bolt'); // a slug connected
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
          y: hsy - hit.z * ZV,
          vx: bo.dx * (70 + Math.random() * 70) + (Math.random() - 0.5) * 40,
          vy: bo.dy * 40 - 45 - Math.random() * 50,
          life: 0.22 + Math.random() * 0.16,
          c: '255,176,84',
          sz: 2,
        });
      impactFlashes.push({ x: hit.x, y: hit.y, z: hit.z + 9, age: 0, life: 0.12 });
      hitstopT = Math.max(hitstopT, 0.05);
    }
    for (const fz of boltRes.fizzles)
      impactFlashes.push({ x: fz.x, y: fz.y, z: 6, age: 0, life: 0.08 });
    // ── LANCER BOLTS in flight: the enemy's rounds, aimed at YOU. Same law, with a player-shaped
    //    target adapter (HP is a scalar here). Impact = damage + knock + the sharp get-hit pulse;
    //    rounds that leave the ring are dropped. (proto 3445) ──
    const pTarget = {
      x: buggy.x,
      y: buggy.y,
      hp: arenaPlayerHP,
      vx: buggy.vx,
      vy: buggy.vy,
      hitT: 0,
      dead: arenaPlayerHP <= 0,
    };
    const eBoltRes = updateBolts(enemyBolts, dt, [pTarget], null);
    arenaPlayerHP = Math.max(0, pTarget.hp);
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
      playerHitFlash = 0.25; // the sharp red edge-pulse: a round bit
      playerHit(); // an enemy round connected
      camShakeAmp = Math.min(8, camShakeAmp + 2.2);
      impactFlashes.push({ x: buggy.x, y: buggy.y, z: 9, age: 0, life: 0.12 });
      hitstopT = Math.max(hitstopT, 0.04);
    }
    for (const fz of eBoltRes.fizzles)
      impactFlashes.push({ x: fz.x, y: fz.y, z: 6, age: 0, life: 0.08 });
    for (let i = enemyBolts.length - 1; i >= 0; i--) {
      const bo = enemyBolts[i];
      if (Math.hypot(bo.x - arena.x, bo.y - arena.y) > arena.radius + 8) enemyBolts.splice(i, 1);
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
          y: py2 - L.z * T_HS * ZV,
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
        enemyHit(panFromScreenX(projX(e.x), BW), 1, 'blast'); // caught in the lob blast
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
      slamFlash = Math.max(slamFlash, 0.1);
      hitstopT = Math.max(hitstopT, any ? 0.13 : 0.07);
      camShakeAmp = 4;
    }
    // expose the swing / aim for the player's render (drives buildWalker's atk or gun); the rest
    // beat reports idle, so the bot settles back into carry
    if (playerWeapon === 'heavybolt') {
      playerAtk = null;
      // the bot raises + holds the cannon; a slug step fires the bolt, a lob step raises the
      // mortar (the rest beat reports idle, so it settles back into carry)
      const a = comboActive ? comboAnim(PLAYER_COMBO, comboT) : null;
      playerGun =
        a && !a.idle
          ? { aim: gunAim, [a.step.lob ? 'lob' : 'fire']: { t: a.at } }
          : { aim: gunAim };
    } else {
      playerGun = null;
      playerAtk = comboActive
        ? (() => {
            const a = comboAnim(PLAYER_COMBO, comboT);
            return a.idle ? null : { seq: a.seq, t: a.at };
          })()
        : null;
    }
    // ── COUP DE GRACE: a full meter + the SMASH button → a screen-clearing radial launch.
    //    Everything flies (full pinball) under heavy damage. (proto 3422-3445) ──
    if (wantSmash && smashMeter >= 1 && smashFlash <= 0) {
      smashMeter = 0;
      smashFlash = 0.55;
      playerCoup(); // the screen-clearing finisher
      camShakeAmp = 4;
      hitstopT = 0.12;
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
    if (smashFlash > 0) smashFlash -= dt;
    wantSmash = false;
    // the combat music builds as the wave thins: intensity rides the cleared fraction
    if (arena.wave) setCombatIntensity(0.5 + 0.45 * (1 - alive / arena.wave));
    // wave down → lift the seal, release the combat state (proto 3459-3470)
    if (alive === 0 && enemies.every((e) => e.dead && (e.fadeT || 0) > 0.4)) {
      // ── EXTRACTION PAYOUT ────────────────────────────────────────────────
      // SURVIVING the wave is what pays, not time spent standing there. The seam
      // gives up whole waves, so the price of ore is waves fought.
      if (extractor && extractor.state === 'fighting') {
        const E = extractor;
        const got = Math.min(YIELD_PER_WAVE, depositNode ? depositNode.units : 0);
        if (got > 0 && depositNode) {
          depositNode.units -= got; // the grade field visibly thins
          depositWorked.set(depositNode.key, (depositWorked.get(depositNode.key) || 0) + got);
          E.mined += got;
          pendingLoot.material = (pendingLoot.material || 0) + got;
          pendingLoot.materialId = depositNode.material;
        }
        E.state = 'between'; // the wall drops; recall is possible only here
        E.t = 0;
        releaseArena();
      } else {
        zoneRt.clearActive();
      }
      vacuumDrops(); // pull all grounded loot to the player; it banks as it lands
      arena = null;
      setCombatActive(false); // wave cleared -- cut any ringing enemy voices
      stopCombatMusic(); // the fight is won...
      startMusic(false); // ...so the calm surface music resumes (the same planet)
      enemies.length = 0;
      playerAtk = null;
      playerGun = null;
      comboActive = false;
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
  const combatCam = arena ? 1 : 0;
  combatCamW += (combatCam - combatCamW) * Math.min(1, dt * 3.2);
  let zTgtV = shipLock ? 1.0 : walker ? 1.45 : 1.25; // per-form lens (proto 2502-2509)
  zTgtV *= 1 + 0.12 * combatCamW; // a gentle combat push-in (the bigger arena stays roomy)
  ZV += (zTgtV - ZV) * Math.min(1, dt * 2.5);
  camTilt += ((arena ? TILT_COMBAT : TILT_EXPLORE) - camTilt) * Math.min(1, dt * 3.2);
  T_CT = Math.cos(camTilt);
  T_HS = 1.25 - 0.18 * combatCamW; // relief compresses a touch at the steeper combat angle
  camShakeAmp *= Math.exp(-dt * 9); // footstep/seal shake amplitude decays fast
  camKickX *= Math.exp(-dtReal * 11); // directional strike punch springs back (through hitstop)
  camKickY *= Math.exp(-dtReal * 11);
  camShX = (Math.random() - 0.5) * 2 * camShakeAmp + camKickX;
  const rumble = Math.min(1, speed / MAX) * 0.45 * Math.sin(nowT * 0.05);
  camVert = camBob + rumble + camKickY;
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
        tracks.push({ x: fpx, y: fpy, h: buggy.heading, fp: true, t: nowT });
      if (tracks.length > 1400) tracks.shift();
      camBobV += (2.6 + 1.6 * runK) * Math.min(1, speed / 40); // each stride PLANTS; sprint hits harder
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
          col: surf ? surf.dustCol : [200, 200, 200],
          ember: surf && surf.ember && Math.random() < 0.3,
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
      tracks.push({ x: buggy.x, y: buggy.y, h: buggy.heading, brk: buggy.wasAir, t: nowT });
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
    Math.random() < (speed / 210) * surf.dustAmt
  ) {
    const chh = Math.cos(buggy.heading),
      shh = Math.sin(buggy.heading);
    const side = Math.random() < 0.5 ? 1 : -1;
    const wx = buggy.x - chh * 8 - shh * ROVER.TY * side;
    const wy = buggy.y - shh * 8 + chh * ROVER.TY * side;
    const ember = surf.ember && Math.random() < 0.5;
    const back = 0.4 + Math.random() * 0.5;
    dust.push({
      x: wx,
      y: wy,
      z: 0.5,
      vx: -chh * speed * 0.12 * back + (Math.random() - 0.5) * 10,
      vy: -shh * speed * 0.12 * back + (Math.random() - 0.5) * 10,
      vz: (8 + Math.random() * 14) * (ember ? 1.5 : surf.dustRise),
      life: 0.6 + Math.random() * 0.7,
      age: 0,
      r: ember ? 1 : 1 + (Math.random() < 0.4 ? 1 : 0),
      col: ember ? surf.emberCol : surf.dustCol,
      ember,
      glint: surf.glint && Math.random() < 0.4,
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
      const ember = surf.ember && Math.random() < 0.4;
      dust.push({
        x: wx,
        y: wy,
        z: 0.4,
        vx: -chh2 * (30 + spin * 40) + (Math.random() - 0.5) * 14,
        vy: -shh2 * (30 + spin * 40) + (Math.random() - 0.5) * 14,
        vz: (10 + Math.random() * 16) * (ember ? 1.5 : surf.dustRise),
        life: 0.5 + Math.random() * 0.6,
        age: 0,
        r: ember ? 1 : 1 + (Math.random() < 0.4 ? 1 : 0),
        col: ember ? surf.emberCol : surf.dustCol,
        ember,
        glint: surf.glint && Math.random() < 0.4,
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
          col: isLava ? surf.emberCol : W_FOAM,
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
    p.vz -= (p.ember ? surf.dustGrav * 0.3 : surf.dustGrav) * dt;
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
  if (!(arrivalT != null && buggy.x < arrivalColX) && exitT == null) {
    // the camera holds on the spawn until the ship glides in to frame centre, then follows it through
    // the rest of the descending glide. During the exit it holds X (frozen here) so the ship flies out
    // the right edge while camZ keeps following the climb.
    cam.x += (buggy.x + lookX - cam.x) * Math.min(1, dt * 5);
    cam.y += (buggy.y + lookY - cam.y) * Math.min(1, dt * 5);
  }
}

// seed the rover at the landing point (world origin), matching the prototype's boot:
// buggy.z = elevAt(0,0); camZ = buggy.z; everything else at rest. Called from createSurface.
function resetMorphState() {
  onFoot = false; // always seed a fresh surface in the morph, never on foot
  parkX = parkY = parkHeading = 0;
  lootedSites.clear();
  claimedSites.clear();
  figMov = figPhase = figRun = 0;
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
  camZ = buggy.z;
  camBob = 0;
  camBobV = 0;
  camVert = 0;
  cam.x = 0;
  cam.y = 0;
  dust.length = 0;
  ripples.length = 0;
  tracks.length = 0;
  buggy.wasAir = false;
  // combat resets to traversal each landing (surfaceWorld regenerates the surface per entry):
  // drop any sealed arena, re-arm the zones, and snap the combat camera back to the explore frame.
  arena = null;
  setCombatActive(false); // landing reset -- ensure no combat audio carries over
  stopCombatMusic(); // and no combat music carries over from a prior surface visit
  enemies.length = 0;
  arenaPlayerHP = 100;
  defeatT = 0;
  defeatFlash = 0;
  slamFlash = 0;
  playerAtk = null;
  playerGun = null;
  gunAim = 0;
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
  muzzleFlashT = 0;
  muzzleScreen = null;
  eventMarkers.length = 0;
  hbMuzzleW = null;
  comboActive = false;
  comboT = 0;
  comboPrevT = 0;
  comboGraceT = 0;
  smashMeter = 0;
  wantSmash = false;
  smashFlash = 0;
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
  hitstopT = 0;
  combatCamW = 0;
  camShakeAmp = 0;
  camKickX = 0;
  camKickY = 0;
  camTilt = TILT_EXPLORE;
  T_CT = Math.cos(TILT_EXPLORE);
  T_HS = 1.25;
  buggy.rippleT = 0;
}
// ── ship arrival: seed the morpher in SHIP form at the orbit drop-in altitude so it descends
//    into the surface under the existing flight + camera. Called by createSurface (arrival on). ──
function startArrival() {
  const fl = tempAmt > 0 ? Math.max(elevAt(buggy.x, buggy.y), WATER_LVL) : elevAt(buggy.x, buggy.y);
  buggy.form = 0;
  buggy.morph = 0;
  buggy.morphRoute = null;
  buggy.formS = 1;
  buggy.morphS = 1; // already in ship form on entry
  buggy.flightFloor = fl;
  arrivalColX = buggy.x; // the spawn: the camera holds here, the ship glides in to it then it follows
  arrivalColY = buggy.y;
  buggy.hoverZ = ARRIVAL_ALT;
  buggy.z = fl + ARRIVAL_ALT;
  buggy.x = arrivalColX - (BW > 0 ? (BW / ZV) * 1.1 : 700); // start offscreen-left; glides right into frame
  buggy.vz = 0;
  buggy.vx = ARRIVAL_SPEED; // already moving: the glide flies it in, it never stops
  buggy.vy = 0;
  buggy.heading = 0;
  buggy.air = false;
  buggy.gearS = 0; // gear stowed at altitude, drops near touchdown
  buggy.bankS = ARRIVAL_ENTRY_BANK; // already banked as it sweeps in
  buggy.climbS = 0;
  camZ = buggy.z;
  cam.x = arrivalColX; // hold the camera on the spawn so the ship enters from offscreen
  cam.y = arrivalColY;
  camVert = 0;
  arrivalT = 0;
  playSfx('descent'); // sustained glide roar across the ~5.5s descent, easing at touchdown (all bodies)
}
function isArriving() {
  return arrivalT != null;
}
// read-only flight diagnostics for the surface-flight test harness (prototypes/surface-flight).
// no behaviour change; just surfaces the state that drives the cloud deck so the harness can
// trace sporadic motion frame-by-frame.
function flightDebug() {
  return {
    // morph bake hit rate. A bake that never hits is 5.7 MB of nothing, so the
    // ratio is reported rather than assumed.
    morphBlits,
    morphBuilds,
    morphHitPct:
      morphBlits + morphBuilds > 0
        ? Math.round((100 * morphBlits) / (morphBlits + morphBuilds))
        : 0,
    x: buggy.x,
    y: buggy.y,
    z: buggy.z,
    vx: buggy.vx,
    vy: buggy.vy,
    vz: buggy.vz,
    cx: cam.x,
    cy: cam.y,
    cz: camZ,
    cvert: camVert,
    alt: camZ - elevAt(cam.x, cam.y),
    floor: buggy.flightFloor,
    morphS: buggy.morphS,
    arriving: arrivalT != null,
  };
}
function isExiting() {
  return exitT != null;
}
// can the player arm a TAKE OFF right now? -- stable ship flight, not on foot, not mid-combat, not
// already arriving or exiting. The surface scene gates the up-swipe -> exit-confirm on this.
function canTakeOff() {
  return buggy.morphS > 0.5 && !onFoot && !arena && arrivalT == null && exitT == null;
}
// begin the surface exit (the exit-confirm CONFIRM calls this): the inverse-arrival ascent runs in
// updateMorph; isExiting() gates input + holds the HUD until it completes, then the scene transitions.
function startSurfaceExit() {
  if (!canTakeOff()) return;
  buggy.heading = 0;
  buggy.vy = 0;
  exitT = 0;
  playSfx('ascent'); // reversed glide roar -- the atmospheric exit (mirrors 'descent' on arrival), no pod pow
}
// morph trigger (the scene detects a swipe and calls this): swipe DOWN toggles the ground forms.
// The bot<->ship routing + swipe-up (the ship) land with slice 2. The easing + crossover burst
// live in updateMorph; here we only set the target form + the kinetic-morph leap. (proto 5287-5294)
// jump action (the walker auto-jump fires this; manual jump can wire to it later). Sets the
// launch velocity + squash, fires the walker's liftoff blast, and kicks a ring of dust. (proto)
function doJump() {
  if (!buggy.air) {
    buggy.air = true;
    buggy.vz = JUMP_V;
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
        col: surf ? surf.dustCol : [200, 200, 200],
        ember: surf && surf.ember && Math.random() < 0.4,
        glint: surf && surf.glint && Math.random() < 0.4,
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
      col: surf ? surf.dustCol : [200, 200, 200],
      ember: d2 % 3 === 0,
      glint: false,
      seed: Math.random() * 6.28,
    });
  }
  camBobV += 3;
}
function morphInput(dir) {
  if (gasGiantMode) return; // gas-giant flight is ship-locked: no morph to the ground forms
  if (onFoot) return; // no form change while on foot (you are out of the morph)
  if (arena) {
    // COMBAT LOCK: no transformation inside a sealed arena — you fight in the form you brought.
    // A red blip + a nudge says locked. (proto 5264-5269)
    spawnEventMarker(buggy.x, buggy.y, '255,70,60', 0.4, 16);
    camShakeAmp = Math.min(4, camShakeAmp + 0.8);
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
// the toolbar weapon swap: greatsword <-> heavybolt. A mid-fight swap re-arms the string from the
// top so the new weapon's cycle starts clean. (proto 3543-3547)
function setPlayerWeapon(w) {
  if (playerWeapon === w) return;
  playerWeapon = w;
  PLAYER_COMBO = w === 'heavybolt' ? HEAVYBOLT_COMBO : GREATSWORD_COMBO;
  comboActive = false;
  comboT = 0;
}
// the SMASH button: requests the coup-de-grace, consumed next update if the meter is full
function requestSmash() {
  wantSmash = true;
}
// loot: an enemy kill drops a Glint blob (always) + a Warp Core (rare roll). Drops pop off the
// body and settle on the ground; the arena clear vacuums them to the player (see updateMorph).
// (makeDrop moved to src/space/combatDrops.js so the cavern drops the same loot the same
// way -- see that module for why it was missing underground at all.)
function spawnDrop(x, y) {
  for (const d of dropsForKill(x, y)) drops.push(d);
}
// the shared kill consequence: mark dead, charge the smash meter, drop loot. The site-specific
// pinball launch stays at each call site (it differs per kill type).
function killEnemy(e, charge = true) {
  e.dead = true;
  e.deadT = 0;
  enemyDeath(panFromScreenX(projX(e.x), BW)); // every kill funnels here -> the death sound
  // the smash coup-de-grace passes charge=false -- it must not recharge the meter off its own kills
  if (charge) smashMeter = addSmash(smashMeter, SMASH_PER_KILL);
  spawnDrop(e.x, e.y);
}
// VACUUM: at the wave clear, every grounded drop arcs to the player and banks on arrival. Each
// drop snapshots its start + a perpendicular bezier control point (bowed by VAC_ARC); the drops
// loop in renderSurface eases it along the curve to the live player over VAC_DUR. Idempotent --
// a drop already vacuuming is skipped.
function vacuumDrops() {
  const tx = buggy.x,
    ty = buggy.y;
  for (const d of drops) {
    if (d.vac) continue;
    d.vac = true;
    d.vt = 0;
    d.sx = d.x;
    d.sy = d.y;
    d.sz = d.z;
    const mx = (d.sx + tx) / 2,
      my = (d.sy + ty) / 2,
      dx = tx - d.sx,
      dy = ty - d.sy,
      L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L,
      ny = dx / L,
      side = Math.random() < 0.5 ? -1 : 1;
    d.cx = mx + nx * L * 0.35 * VAC_ARC * side;
    d.cy = my + ny * L * 0.35 * VAC_ARC * side;
  }
}
// an arrived drop banks into the pending buffer (surfaceScene drains it) + pops a tally floater
function bankDrop(d) {
  if (d.kind === 'core') {
    pendingLoot.cores += d.amt;
    playLootCore(); // the rare warp-core flourish
    floaters.push({
      x: buggy.x,
      y: buggy.y,
      z: 16,
      vy: 30,
      age: 0,
      life: 0.9,
      text: '+' + d.amt + ' CORE',
      c: '122,208,255',
      big: true,
    });
  } else {
    pendingLoot.glint += d.amt;
    playLootGlint(); // the glint pickup -- its combo climbs as the vacuum banks the pile
    floaters.push({
      x: buggy.x,
      y: buggy.y,
      z: 14,
      vy: 34,
      age: 0,
      life: 0.7,
      text: '+' + d.amt,
      c: '255,210,74',
      big: false,
    });
  }
}
// surfaceScene drains this each frame into gameState (surfaceWorld owns no gameState). Returns
// null when empty so the caller can skip; otherwise the swept { glint, cores } and resets.
function takePendingLoot() {
  // MATERIAL HAS TO BE IN BOTH HALVES OF THIS. It was in neither: the early return
  // asked only about glint and cores, so a material-only payout returned null, and the
  // returned object omitted material even when something else came with it. The scene's
  // `if (loot.material > 0 && loot.materialId)` could therefore never be true.
  //
  // That silently voided the whole extraction loop. surfaceWorld already decremented
  // depositNode.units, recorded depositWorked and advanced E.mined, so the ore left the
  // ground and the seam thinned -- it simply never reached the player, and raiseDanger
  // never fired either because it sits inside the same block.
  if (
    !pendingLoot.glint &&
    !pendingLoot.cores &&
    !pendingLoot.material &&
    !pendingLoot.stacks.length
  )
    return null;
  const out = {
    glint: pendingLoot.glint,
    cores: pendingLoot.cores,
    material: pendingLoot.material || 0,
    materialId: pendingLoot.materialId || null,
    stacks: pendingLoot.stacks.slice(),
  };
  pendingLoot.glint = 0;
  pendingLoot.cores = 0;
  pendingLoot.material = 0;
  pendingLoot.materialId = null;
  pendingLoot.stacks.length = 0;
  return out;
}
export function createSurface(biome, variant, arrival = true) {
  const gas = biome === 'GAS';
  gasGiantMode = gas;
  // variant is a ramp-key string (harness) or a { key } variant object (the scene's BIOME_VARIANTS)
  const gasKey = typeof variant === 'string' ? variant : variant && variant.key;
  gasRamp = gas ? GAS_RAMPS[gasKey] || GAS_RAMPS.jovian : null;
  const feature = gas ? 'flat' : BIOME_FEATURE[biome] || 'craters';
  configure({
    craterAmt: !gas && feature === 'craters' ? 1 : 0,
    barrenAmt: !gas && feature === 'peaks' ? 1 : 0,
    iceAmt: !gas && feature === 'ice' ? 1 : 0,
    lavaAmt: !gas && feature === 'lava' ? 1 : 0,
    tempAmt: !gas && feature === 'temperate' ? 1 : 0,
  });
  // The ring is rebuilt per surface: which channels exist and how fine the cells are both
  // depend on the biome amounts configure() just set, so this cannot be hoisted above it.
  if (USE_FIELD_CACHE && !gas) {
    fieldGrid = createGrid();
    setFieldGrid(fieldGrid);
  } else {
    fieldGrid = null;
    setFieldGrid(null);
  }
  bakeInFlight = false; // any in-flight bake belongs to the previous surface
  arrivalAtmo = biome !== 'LUNAR'; // moons (LUNAR) airless; gas giants reuse the deck as their atmosphere
  cloudLayers = null;
  {
    const s = String(biome) + ':' + String(variant);
    let hh = 2166136261;
    for (let i = 0; i < s.length; i++) hh = Math.imul(hh ^ s.charCodeAt(i), 16777619);
    cloudSeed = (hh >>> 0) % 100000 || 1;
  }
  _cloudsPending = arrivalAtmo; // built during the descent, not on its first frame -- see below
  if (!gas && variant) {
    applyVariant(variant);
    surf = surfaceProfile(feature, variant);
  }
  // ── what this body CARRIES ──
  // createSurface receives the BIOME, not the planetType, so the material map is
  // reversed here rather than plumbing a new argument through every caller.
  // The body records only its MATERIAL; the seams themselves live on a lattice
  // (depositsNear) exactly as encounter zones do, so a planet is never mined out.
  // The danger meter is what ends a stay -- a second limiter would fight it.
  {
    const key = BIOME_TO_CELESTIAL[String(biome)];
    const mat = key ? MATERIAL_BY_TYPE[key] : null;
    depositMaterial = gas ? null : mat || null;
    depositWorked.clear();
    depositNode = null;
  }
  resetMorphState(); // seed the rover at the landing point (boot state) for this surface
  if (gas) {
    buggy.formS = 1;
    buggy.morphS = 1; // gas-giant flight is always the ship (arrival or not)
    // benign FX profile: no terrain means no dust/tracks/embers (amounts 0), but updateMorph still
    // reads surf each frame, so it must be a well-formed object (not the terrain-only null).
    surf = {
      trackCol: '#000000',
      trackAlpha: 0,
      treadCol: '#000000',
      treadAlpha: 0,
      dustCol: gasRamp[4],
      dustAmt: 0,
      dustRise: 0,
      dustGrav: 30,
      ember: false,
      emberCol: gasRamp[5],
      glint: false,
    };
  }
  // water-safe spawn: the surface origin can land in the ocean (impassable / floating). If so,
  // spiral out to the nearest dry land and re-seat the rover, ground height, and camera there.
  if (tempAmt > 0 && roverGroundH(buggy.x, buggy.y) < WATER_LVL) {
    let sx = buggy.x,
      sy = buggy.y,
      found = false;
    for (let r = 10; r <= 600 && !found; r += 10) {
      for (let a = 0; a < 360; a += 20) {
        const rad = (a * Math.PI) / 180;
        const x = Math.cos(rad) * r,
          y = Math.sin(rad) * r;
        if (roverGroundH(x, y) >= WATER_LVL) {
          sx = x;
          sy = y;
          found = true;
          break;
        }
      }
    }
    buggy.x = sx;
    buggy.y = sy;
    buggy.z = elevAt(sx, sy);
    buggy.prevGz = buggy.z;
    camZ = buggy.z;
    cam.x = sx;
    cam.y = sy;
  }
  // Re-read the persistent player choice on every landing. This is a reset of
  // diagnostics and buffers, not a quality decision.
  _surfaceGraphics = getGraphicsSettings();
  RS = RS_OVERRIDE || surfaceResolutionScale(_surfaceGraphics.surfaceResolution);
  SMOOTH_DISTANT_TERRAIN =
    DISTANT_OVERRIDE !== null ? DISTANT_OVERRIDE : _surfaceGraphics.distantTerrain === 'smooth';
  dtEMA = 16.7;
  renderEMA = 10;
  _lastRenderTime = 0;
  if (terBuf && BW && BH) sizeBuffers(BW, BH);
  workerInvalidate(); // drop any persisted worker terrain so the first frame renders this surface
  if (arrival) startArrival(); // spawn descending in the ship from orbit altitude
  return {
    biome,
    variant,
    feature,
    elevAt,
  };
}

// HUD snapshot for the surface UI: in-combat flag + smash charge + equipped weapon.
function getCombatHud() {
  return { inCombat: !!arena, hp: arenaPlayerHP, smash: smashMeter, weapon: playerWeapon };
}

// The Morpher's starship-form flight motion, for the movement-audio layer:
// `flying` once the ship axis has locked (morphS > 0.5), `speed` its horizontal
// velocity. Read each frame by surfaceScene.shipMotion() -> ambience.setMovement.
function shipFlightMotion() {
  const flying = buggy.morphS > 0.5;
  // the ground ROVER form (not the walker -- morph <= 0.5 -- and not on foot): its own drive
  const rover = !onFoot && !flying && buggy.morph <= 0.5;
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

// ── CAPTURE PLACEMENT (test/visual harness only) ─────────────────────────────
// Every visual-capture session so far has bolted a throwaway teleport onto this module,
// and got it subtly wrong the same way: setting buggy.morphS or the position but not
// buggy.formS (which updateMorph eases toward, undoing the pose over the next frames) or
// not snapping cam, so the camera eases at dt*8 and never reaches a distant node in the
// handful of frames a headless probe runs -- which is why grounded rings kept reading
// zero pixels while their gates passed. This is the ONE correct placement, committed so it
// stops being reinvented: it sets both the instantaneous and the target morph state, puts
// the player on foot or in the ship as asked, and SNAPS the camera onto the spot so the
// very next renderSurface sees it. Named with the __ prefix and excluded from the shipped
// bundle by the build's dead-code path; it does nothing a player can reach.
function __placeForCapture(x, y, opts = {}) {
  const flight = !!opts.flight;
  buggy.x = x;
  buggy.y = y;
  buggy.z = elevAt(x, y);
  buggy.vx = 0;
  buggy.vy = 0;
  buggy.vz = 0;
  buggy.air = flight;
  // both axes AND their targets, so updateMorph holds the pose instead of easing out of it
  buggy.form = flight ? 0 : 1;
  buggy.morph = flight ? 0 : 1;
  buggy.formS = flight ? 1 : 0;
  buggy.morphS = flight ? 1 : 0;
  onFoot = !flight && !!opts.onFoot;
  parkX = x;
  parkY = y;
  // the camera SNAP -- the whole point. Without it the follow easing needs ~30 frames to
  // arrive and the probe has already shot the frame.
  cam.x = x;
  cam.y = y;
}

export { __placeForCapture };

export {
  elevAt,
  BIOME_FEATURE,
  renderSurface,
  updateMorph,
  resetMorphState,
  morphInput,
  setPlayerWeapon,
  requestSmash,
  getCombatHud,
  takePendingLoot,
  isOnFoot,
  isFlying,
  forceWalker,
  forceDismount,
  isArriving,
  flightDebug,
  isExiting,
  canTakeOff,
  startSurfaceExit,
  exitMorph,
  enterMorph,
  canEnterFoundMorph,
  enterFoundMorph,
  shipFlightMotion,
  setPlayerMorph,
  getPlayerMorph,
};
