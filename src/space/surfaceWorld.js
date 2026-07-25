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
  liveryFor,
} from '../morph/rover.js';

import { driveFoot } from '../morph/drive.js';
import { MATERIAL_BY_TYPE, DEPOSIT_BAND } from '../inventory/materials.js';

import { depositsNear, DEPOSIT_CELL } from './encounterZones.js';
import { figurePalette, buildFigure } from '../ui/figure.js';

import { equippedSpec } from '../game/morphRoster.js';
import { morphLoadout } from '../morph/loadout.js';

import { GAS_RAMPS } from './celestial/palette.js';

import { startMusic, stopMusic } from '../audio/ambience.js';
import { enemyDeath, setCombatActive, panFromScreenX } from '../audio/combatAudio.js';
import { startCombatMusic, stopCombatMusic } from '../audio/combatMusic.js';
import { playLootGlint, playLootCore } from '../audio/lootAudio.js';

const MOUNT_RANGE = 18; // how close the figure must be to the parked morph to climb back in
// THE PARKED MACHINE'S OWN SPRITE ([[Morph Resolution Coherence Arc]] S2a).
// It used to re-blit the LIVE roverBuf/shadowBuf -- the machine you see while on foot
// was literally the player's last raster, frozen in a shared buffer and rescaled at
// blit time. That only works while the raster sits at a FIXED scale; the moment S2c
// rasterises at ROVER_SCALE * ZVR it would double-scale, and the error would DRIFT as
// the lens eased. Freezing into its own buffer removes the coupling now, byte-identically.
let ROVER_ANCHOR_FLOOR = 54; // the authored origin depth; the buffer grows above it, never below
let parkBuf = null,
  parkShadowBuf = null,
  parkFrozen = false;
let figureBuf = null,
  FIG_PAL = null;
const FIG_PX = 20; // on-foot figure blit height (locked with Mac)
// the on-foot pace comes from src/morph/drive.js now: the cavern moves at it too, and two
// copies of a pace is a pace that drifts
// (FIG_RUN_SPEED and FIG_GAIT_RATE went into src/morph/drive.js with the motion they
// described -- FOOT_SPEED and FOOT_GAIT_RATE -- so the cavern moves on the same numbers.)
import { zonesNear, ZoneRuntime } from './encounterZones.js';
import {
  wrecksNear,
  addDynamicWreck,
  snapshotDynamicWrecks,
  loadDynamicWrecks,
  WRECK_CELL,
} from './wreckSites.js';

import { RENDER_FEATURES } from './renderFeatures.js';

import { V } from './surfaceView.js';

import {
  updateMorph,
  resetMorphState,
  morphInput,
  isArriving,
  flightDebug,
  isExiting,
  canTakeOff,
  startSurfaceExit,
  shipFlightMotion,
  startArrival,
  initSurfaceDrive,
} from './surfaceDrive.js';

import { renderArrivalAtmo, configureAtmo, initAtmo } from './surfaceAtmo.js';
export { primeArrivalClouds, cloudFieldPlacement } from './surfaceAtmo.js';
import {
  drawEventRing,
  drawCombatEnemies,
  drawCombatOverlays,
  initSurfaceCombat,
} from './surfaceCombat.js';

import {
  loadExtractorAtlas,
  drawExtractorCountdown,
  drawExtractorRing,
  drawExtractorSprite,
  initExtractorRig,
} from './extractorRig.js';

export { RENDER_FEATURES } from './renderFeatures.js';
import {
  mouthsNear,
  nearMouth,
  inMouthHole,
  mouthDistScale,
  cavernFor,
  MOUTH_CELL,
  HOLE_FRAC,
} from './caveMouths.js';
import { paletteForVariant, resolveAtlas } from './formationPalette.js';
import { renderWreckSites, wreckSpotOk, initWreckRender } from './wreckRender.js';

import { wreckYield } from './wreckYield.js';

import { buildProcBuggy } from '../morph/morphbody.js';

import {
  SUN,
  computeSun,
  hash,
  vnoise,
  mixc,
  WATER_LVL,
  DRAFT,
  WATER_FLOOR,
  BOB_AMP,
  BOB_SPD,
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
  comboAnim,
  addSmash,
  ENEMY_R,
  SMASH_PER_KILL,
} from './combatCore.js';
import { dropsForKill } from './combatDrops.js';

import { VAC_ARC } from './combatDrops.js';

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
let cavVariant = null; // the resolved variant object, stashed for the mouth's palette

// ── THE CAVERN ATLAS ([[Cavern Prop Arc]] S1) ────────────────────────────────
// public/foes/cavern.png is INDEXED (R = slot, G = step); the mouth resolves
// against the surface variant it sits on via formationPalette -- the same
// repaint the S0 gallery showed Mac. Loader mirrors the extractor's: absent
// is worse than plain, so the old procedural sinkhole stays on as the
// cold-load fallback below.
const CAVA = { img: null, m: null, ready: false, tried: false };
let cavDrawn = 0; // instrumentation: sprite-path draws this session (__cavDrawnCount)
let cavDay = null,
  cavNight = null,
  cavFor = null, // the variant the two resolves were built against
  cavVoidPx = 27, // measured hole-void width in the mouth cell (re-measured at load)
  cavRimPx = 55; // measured rim outer width (re-measured at load)

// parity's honesty hook: the harness awaits this before hashing, otherwise
// every atlas sprite is captured mid-fetch as its fallback -- the blind spot
// this arc found and closed.
export function __cavDrawnCount() {
  return cavDrawn;
}
export function cavernAtlasStatus() {
  return CAVA.tried ? CAVA.ready || CAVA.failed === true : false;
}

function loadCavernAtlas() {
  if (CAVA.tried || typeof window === 'undefined') return;
  CAVA.tried = true;
  // '/stargrim-source/public/foes' serves the dev/parity server, whose page URL
  // sits where the relative bases miss -- without it the golden only ever saw
  // the fallback draw ([[Cavern Prop Arc]] S1's finding).
  const bases = ['./foes', '/foes', '../public/foes', '/stargrim-source/public/foes'];
  (async () => {
    for (const base of bases) {
      try {
        const r = await fetch(base + '/stargrim-sprites.json');
        if (!r.ok) continue;
        const man = await r.json();
        const f = man.factions && man.factions.cavern;
        if (!f) continue;
        await new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => {
            CAVA.img = im;
            res();
          };
          im.onerror = rej;
          im.src = base + '/' + f.atlas;
        });
        CAVA.m = f;
        measureMouthCell();
        CAVA.ready = true;
        return;
      } catch {
        /* try the next base */
      }
    }
    CAVA.failed = true; // terminal: every base missed; the fallback is the render
  })();
}

// The sculpt's proportions are the sculptor's business, not this file's: the
// void and rim widths are MEASURED from the indexed cell at load, so a
// re-sculpt + re-bake re-tunes the scale mapping with no code change.
function measureMouthCell() {
  const cw = CAVA.m.cellW,
    ch = CAVA.m.cellH;
  const kindRow = CAVA.m.kinds.indexOf('mouth') * CAVA.m.variants;
  const cv = document.createElement('canvas');
  cv.width = cw;
  cv.height = ch;
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(CAVA.img, 0, kindRow * ch, cw, ch, 0, 0, cw, ch);
  const d = g.getImageData(0, 0, cw, ch).data;
  let bestVoid = 0,
    minX = cw,
    maxX = 0;
  for (let y = 0; y < ch; y++) {
    let run = 0;
    for (let x = 0; x < cw; x++) {
      const i = (y * cw + x) * 4;
      const on = d[i + 3] > 8;
      if (on) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
      const dark = on && d[i] === 0 && d[i + 1] <= 1;
      run = dark ? run + 1 : 0;
      if (run > bestVoid) bestVoid = run;
    }
  }
  if (bestVoid > 4) cavVoidPx = bestVoid;
  if (maxX > minX) cavRimPx = maxX - minX + 1;
}

// day + night resolves for the active variant, built once per arrival. Night
// is the same palette scaled hard toward black; the blit crossfades by the
// sun, matching the k = 0.35 + 0.65*lit curve the procedural rubble used.
function cavResolveFor(v) {
  if (!CAVA.ready || !v) return false;
  if (cavFor === v && cavDay) return true;
  const day = paletteForVariant(v);
  const night = day.map((row) =>
    row.map((c) => [(c[0] * 0.35) | 0, (c[1] * 0.35) | 0, (c[2] * 0.35) | 0]),
  );
  const mk = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  cavDay = resolveAtlas(CAVA.img, day, mk);
  cavNight = resolveAtlas(CAVA.img, night, mk);
  cavFor = v;
  return !!cavDay;
}

// pull the active variant's palette into the render cache (adapted: takes the
// resolved variant object directly instead of the dev PLANETS[idx] picker;
// accent + flora go unused by the terrain render — scatter, their consumer, is cut).
function applyVariant(v) {
  pRamp = v.ramp.map(hex);
  cavVariant = v; // the mouth resolves against the world it is torn through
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

// gas-giant atmosphere flight: no terrain. renderGasSky paints the gas-gradient backdrop + core glow,
// and the existing arrival cloud deck (renderArrivalAtmo) is reused -- gas-tinted, all decks persistent,
// fade-out off -- as the atmosphere you fly inside. The morph is locked to the ship; there is no surface
// to land on. gasRamp is the active gas-giant colour ramp (6 tones, dark -> light). Set by
// createSurface('GAS', <rampKey>).
let gasRamp = null;
const ARRIVAL_GLIDE = 5.5; // total arrival (s): one continuous descending glide -- fly in, then keep flying forward while descending
const ARRIVAL_ALT = 620; // starting altitude above the flight floor (orbit drop-in)
const ARRIVAL_SPEED = 240; // forward glide velocity (world u/s) at the start; decays to 0 by touchdown so it hands to flight without a stop
const ARRIVAL_ENTRY_BANK = 0.72; // banked while sweeping in (matches the weave bank-into-motion sign), levels into the straight glide
const EXIT_DUR = 2.6; // surface-exit ascent (s): power up from hover, climb + fly out to the right (reuses ARRIVAL_ALT + ARRIVAL_SPEED)
// (the arrival-atmosphere deck -- cloud planes, palettes, haze, renderArrivalAtmo,
// GAS_CRUISE with it -- moved to surfaceAtmo.js: extraction slice 2.)
const TILT_EXPLORE = 0.92; // the traversal viewing angle
const TILT_COMBAT = 1.14; // steeper: a sealed fight is framed from higher up (proto 1156)
V.camTilt = TILT_EXPLORE; // eases toward TILT_COMBAT while an arena is sealed
V.T_CT = Math.cos(V.camTilt); // terrain tilt (from camTilt; re-derived per frame under combat)
// (T_HS boot value lives in surfaceView.js with the object)
// ── combat substrate (the encounter wiring lands over combatCore + encounterZones across the
//    coming slices). For now: the camera-frame + impact-freeze foundation. ──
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
// The extractor, once placed. null until the player arms a node.
//   state: 'falling' -> 'countdown' -> 'fighting' <-> 'between' -> 'rising'
//   ('latched' is not a state -- the descent hands straight to the first wave; 'rising'
//   is the recall launch, and the machine is only removed when it reaches the top)
//   t: seconds in the current state; z: 1 at the drop, 0 once down, 1 again on the way out
const YIELD_PER_WAVE = 3; // units a survived wave pulls out of the seam
// Countdown timings are the WARP's own (warpTransition TUNE: labelHold 760, tick
// 640, digits 3..1, pulseDepth 0.26, pulseRate 11). A wave spooling up reads as
// the same machine as a warp spooling up -- same grammar, different verb -- so the
// beat is already familiar the first time it appears.
const CD_LABEL = 0.76,
  CD_TICK = 0.64;
const CD_TOTAL = CD_LABEL + CD_TICK * 3;
const cdDigit = (t) => (t < CD_LABEL ? 4 : Math.max(0, 3 - Math.floor((t - CD_LABEL) / CD_TICK)));

// (THE BAKED EXTRACTOR atlas + cell math moved to extractorRig.js: slice 3.)
function extractionTargetX() {
  return V.extractor && V.extractor.state !== 'falling' ? V.extractor.x : buggy.x;
}
function extractionTargetY() {
  return V.extractor && V.extractor.state !== 'falling' ? V.extractor.y : buggy.y;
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
  if (!depositMaterial || V.gasGiantMode) return null;
  for (const d of depositsNear(buggy.x, buggy.y, DEPOSIT_CELL, SEED, 1, ZONE_CELL)) {
    if (Math.hypot(buggy.x - d.x, buggy.y - d.y) <= d.radius && depositUnits(d) > 0) return d;
  }
  return null;
}

/** Is the player standing in an armed-able deposit ring? */
export function inDepositZone() {
  if (V.extractor) return false;
  return !!depositUnderPlayer();
}

/** Drop the V.extractor onto the seam. Called by the surface action button. */
export function placeExtractor() {
  if (V.extractor) return false;
  const d = depositUnderPlayer();
  if (!d) return false;
  V.depositNode = { ...d, units: depositUnits(d), material: depositMaterial };
  loadExtractorAtlas(); // idempotent; the real load now rides createSurface
  // Wave count scales 1..5 with the seam at YIELD_PER_WAVE a wave. Measured
  // against the real deposit bands: at a higher yield the whole range collapses
  // and nearly every seam becomes a single wave.
  V.extractor = {
    x: V.depositNode.x,
    y: V.depositNode.y,
    // FIXED FACING, set once here and never touched again. Derived from the seam's
    // own key rather than the player's heading, so the same seam always lands the
    // machine the same way round and revisiting a half-worked deposit does not
    // show it mysteriously turned.
    bodyYaw: (((V.depositNode.key % 8) + 8) % 8) * (Math.PI / 4),
    state: 'falling',
    t: 0,
    z: 1,
    hp: 100,
    mined: 0,
    wave: 0,
    waves: Math.max(1, Math.min(5, Math.ceil(V.depositNode.units / YIELD_PER_WAVE))),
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
  if (!V.extractor || V.extractor.state === 'fighting' || V.extractor.state === 'countdown')
    return false;
  if (V.extractor.state === 'rising') return false; // already going
  V.extractor.state = 'rising';
  V.extractor.t = 0;
  releaseArena();
  return true;
}

/** Push on into the next wave. */
export function nextExtractionWave() {
  if (!V.extractor || V.extractor.state !== 'between') return false;
  if (V.extractor.wave >= V.extractor.waves) return false;
  startExtractionWave();
  return true;
}

/** Read-only view for the scene's button logic. */
export function extractorState() {
  return V.extractor
    ? {
        state: V.extractor.state,
        wave: V.extractor.wave,
        waves: V.extractor.waves,
        mined: V.extractor.mined,
      }
    : null;
}

/** Drop the wall and return the world to traversal. */
function releaseArena() {
  V.arena = null;
  setCombatActive(false);
  stopCombatMusic();
  startMusic(false);
  enemies.length = 0;
}

/** Advance the descent. Called once per frame from the surface step. */
function stepExtractor(dt) {
  if (!V.extractor) return;
  const E = V.extractor;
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
    if (cdDigit(E.cd) !== was) V.cdRing = 0; // each tick throws a ring
    if (E.cd >= CD_TOTAL) commitExtractionWave();
    return;
  }
  if (V.cdRing >= 0) V.cdRing = V.cdRing < 1 ? V.cdRing + dt : -1;
  // WALK-OUT AUTO-RECALL (Mac, 2026-07-22): between waves the wall is down and you are free
  // to leave -- and leaving IS the recall. Rather than making you walk back to the seam and
  // press the button, stepping clear of the deposit radius sends the machine back to orbit on
  // its own, and the seam ring goes with it (recall -> rising -> the extractor is nulled at
  // the top of the climb, and a spent seam stops drawing its ring). Only in 'between': during
  // a wave the wall holds you in, and the other states are transitions that own the machine.
  if (E.state === 'between' && V.depositNode) {
    const dx = buggy.x - E.x,
      dy = buggy.y - E.y;
    if (dx * dx + dy * dy > V.depositNode.radius * V.depositNode.radius) {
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
    if (k >= 1) V.extractor = null;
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
  const E = V.extractor;
  if (!E) return;
  E.wave += 1;
  E.state = 'countdown';
  E.cd = 0;
  V.cdRing = -1;
}

/** The countdown has run out: seal the deposit and send the wave in. */
function commitExtractionWave() {
  const E = V.extractor;
  if (!E) return;
  E.state = 'fighting';
  // the wave grows with how deep into the seam you are. COMPUTED BEFORE THE ARENA,
  // because arena.wave is the wave's SIZE -- the encounter path spawns sealed.wave
  // enemies and divides the combat-music intensity by it. Extraction spelled it as a
  // literal 3 while spawning 3 + wave*1.2, so from the second wave on the denominator
  // was smaller than the count and the intensity ran backwards (0.2 at wave 2, against
  // 0.5 at rest). One value, read twice, is the only version of this that cannot drift.
  const n = 3 + Math.floor(E.wave * 1.2);
  V.arena = {
    x: E.x,
    y: E.y,
    radius: V.depositNode ? V.depositNode.radius : 150,
    key: -1,
    sealT: 0,
    wave: n,
  };
  setCombatActive(true);
  startCombatMusic();
  stopMusic();
  V.arenaPlayerHP = V.arenaPlayerHP > 0 ? V.arenaPlayerHP : V.arenaPlayerHPMax;
  V.camShakeAmp = Math.min(4, V.camShakeAmp + 2.2);
  enemies.length = 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + hash(i, E.wave, 3) * 0.6;
    const rr = V.arena.radius * (0.5 + 0.38 * hash(E.wave, i, 11));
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
// ── player STOP-TO-ATTACK state: the greatsword combo string runs only while stopped with an
//    enemy in reach (the heavy-bolt weapon + the coup-de-grace land in the next sub-slices). ──
V.PLAYER_COMBO = GREATSWORD_COMBO; // the live combo string (tracks playerWeapon)
const bolts = []; // heavy-bolt SLUGS in flight: { x, y, z, dx, dy, sp, traveled, range, dmg, knock }
const enemyBolts = []; // LANCER rounds in flight, aimed at the player (same shape as bolts)
const LANCER_BOLT = { dmg: 9, range: 260, knock: 70 }; // the Lancer's basic round
const lobShells = []; // mortar SHELLS in flight: { x, y, z, vx, vy, vz, dmg } (ballistic on world time)
const aoeRings = []; // blast shock rings: { x, y, age }
const sparks = []; // combat hit / bounce particles (screen-space): { x, y, vx, vy, life, c, sz }
// MORPHS FLYING THEMSELVES OFF THE SURFACE (Mac 2026-07-23: with a free hangar slot, "the
// other morph should switch to flight and fly off the planet surface by itself"). Each entry
// is the machine the player just stepped OUT of: { spec, x, y, z, heading, t }. surfaceDrive
// steps the motion (it owns dt); the draw below builds the SHIP form from the spec each frame
// while the climb lasts -- the bake-removal precedent: live build is the correctness path,
// and a departure lives 2.6 seconds.
const departures = [];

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
// (drawEventRing moved to surfaceCombat.js: extraction slice 4a.)

// The airborne beacon every node shows from ship altitude: a tapered column with a round
// glowing tip, at the node's centre. Shared so a fight, a seam and a cavern are the same
// silhouette from the air and differ only in colour -- the flight counterpart to the shared
// drawEventRing on the ground. (Mac, 2026-07-21: one format for every node.) The ground ring
// is invisible from altitude, so without this the amber and green nodes would vanish in
// flight while the cyan one showed a column; this makes all three read the same.
function drawNodeBeacon(cx, cy, rgb, pulse) {
  const h = 84 * V.T_HS * V.ZVR * (1 + 0.05 * pulse);
  const tipY = cy - h;
  const grad = V.gctx.createLinearGradient(cx, cy, cx, tipY);
  grad.addColorStop(0, `rgba(${rgb},0)`);
  grad.addColorStop(1, `rgba(${rgb},${(0.75 + 0.25 * pulse).toFixed(2)})`);
  V.gctx.strokeStyle = grad;
  V.gctx.lineWidth = 2;
  V.gctx.beginPath();
  V.gctx.moveTo(cx, cy);
  V.gctx.lineTo(cx, tipY);
  V.gctx.stroke();
  const r = 5.5 + 2.5 * pulse;
  const og = V.gctx.createRadialGradient(cx, tipY, 0, cx, tipY, r * 2.6);
  og.addColorStop(0, `rgba(${rgb},${(0.85 + 0.15 * pulse).toFixed(2)})`);
  og.addColorStop(0.5, `rgba(${rgb},0.3)`);
  og.addColorStop(1, `rgba(${rgb},0)`);
  V.gctx.fillStyle = og;
  V.gctx.beginPath();
  V.gctx.arc(cx, tipY, r * 2.6, 0, 6.283);
  V.gctx.fill();
  V.gctx.fillStyle = `rgba(255,255,255,${(0.55 + 0.35 * pulse).toFixed(2)})`;
  V.gctx.beginPath();
  V.gctx.arc(cx, tipY, 1.6, 0, 6.283);
  V.gctx.fill();
}

function spawnEventMarker(x, y, color, life = 0.75, peakH = 30) {
  eventMarkers.push({ x, y, color, age: 0, life, peakH });
}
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

// Surface resolution is PLAYER-OWNED. RS 1 is native and is the default. No
// movement, combat load, frame-time spike or device heuristic may rewrite it.
// Query overrides remain developer tools and deliberately do not persist.
const RS_OVERRIDE = (() => {
  if (typeof window === 'undefined' || !window.location) return 0;
  const n = parseInt(new URLSearchParams(window.location.search).get('rs') || '', 10);
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : 0;
})();
let _surfaceGraphics = getGraphicsSettings();
let RS = RS_OVERRIDE || surfaceResolutionScale(_surfaceGraphics.surfaceResolution);
let dtEMA = 16.7, // diagnostics only; never writes visual quality
  renderEMA = 10; // diagnostics only; never writes visual quality
let _lastRenderTime = 0; // wall-clock of the previous renderSurface call (for the dt EMA)
subscribeGraphicsSettings((next) => {
  _surfaceGraphics = next;
  const nextRS = RS_OVERRIDE || surfaceResolutionScale(next.surfaceResolution);
  if (nextRS !== RS) {
    RS = nextRS;
    workerInvalidate();
    // V.BW/V.BH are WORLD-buffer dims now, so resizing them to themselves would
    // rebuild at the OLD resolution. The new dims derive from the canvas, which
    // only renderSurface knows -- so drop the buffer and let its own size check
    // rebuild on the next frame. Explicit rather than relying on bw/bh happening
    // to differ.
    terBuf = null;
  }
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
// THE COMPOSITE FRAME BUFFER ([[Morph Resolution Coherence Arc]] S1). Every
// world-anchored draw lands here at WORLD resolution -- terrain, atmosphere,
// cave mouths, wrecks, the machine, combat, FX -- and the whole thing is
// presented with ONE nearest upscale. That is what makes a sprite pixel the same
// size as a world pixel BY CONSTRUCTION, rather than by per-sprite snapping.
// The HUD and the modals are deliberately NOT in here (Mac): they draw on the
// canvas after the present, at canvas resolution, so text stays legible.
let frameBuf = null,
  frameCtx = null;
// terrain is rasterised straight into this ImageData (one putImageData/frame) instead of a
// per-column-segment fillStyle-string + fillRect: same opaque pixels, no string allocs, no CSS parse.
let terImg = null,
  terData32 = null;
// w/h here are WORLD-BUFFER dimensions, not canvas dimensions. RS is applied by
// renderSurface before this is called, so V.BW/V.BH -- and therefore every
// projection, sprite scale and hit test that reads them -- speak in world pixels.
function sizeBuffers(w, h) {
  V.BW = w;
  V.BH = h;
  V.HORIZON = Math.round(V.BH * 0.62);
  if (!terBuf) {
    terBuf = document.createElement('canvas');
    terCtx = terBuf.getContext('2d');
    terCtx.imageSmoothingEnabled = false;
  }
  if (!frameBuf) {
    frameBuf = document.createElement('canvas');
    frameCtx = frameBuf.getContext('2d');
  }
  frameBuf.width = V.BW;
  frameBuf.height = V.BH;
  frameCtx.imageSmoothingEnabled = false;
  // RS is already folded into V.BW/V.BH, so the terrain rasters at world
  // resolution 1:1 with the composite. It used to divide by RS here, which is
  // precisely what made the terrain a low-res layer UNDER full-res sprites.
  terBuf.width = V.BW;
  terBuf.height = V.BH;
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
const ROWS_PER_FRAME = 8; // main-thread fallback budget, used only where Worker is absent

// The bake worker. One chunk in flight at a time -- more would not finish sooner and would
// hold several chunks' memory at once. Where Worker is unavailable the ring falls back to
// main-thread row slices, which is slower to fill but never wrong.
let bakeWorker = null;
let bakeInFlight = false;
function bakeWorkerTick(px, py, vx, vy) {
  if (V.fieldGrid === null) return false;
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
        if (V.fieldGrid !== null && e.data.step === V.fieldGrid.step) {
          gridPublish(V.fieldGrid, attachBaked(e.data));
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
  const want = gridWant(V.fieldGrid, px, py, vx, vy);
  if (want === null) return true; // neighbourhood already resident
  bakeInFlight = true;
  bakeStartedAt = performance.now();
  bakeWorker.postMessage({
    ...want,
    id: ++bakeSeq,
    amounts: currentAmounts(),
  });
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
    gridInstalled: V.fieldGrid !== null,
    worker: bakeWorker === null ? 'none (main-thread fallback)' : 'alive',
    chunksResident: V.fieldGrid === null ? 0 : V.fieldGrid.slots.filter((c) => c !== null).length,
    chunksBaked: bakeDone,
    bakesFailed: bakeFailed,
    inFlight: bakeInFlight,
    stuckMs: bakeInFlight ? Math.round(performance.now() - bakeStartedAt) : 0,
    lastBakeMs: Math.round(bakeLastMs),
    cellStep: V.fieldGrid === null ? 0 : V.fieldGrid.step,
    chunkSpan: V.fieldGrid === null ? 0 : V.fieldGrid.span,
  });
function currentAmounts() {
  return { craterAmt, barrenAmt, iceAmt, lavaAmt, tempAmt };
}
if (typeof window !== 'undefined')
  window['__fieldCache'] = (on) => {
    USE_FIELD_CACHE = on !== false;
    if (!USE_FIELD_CACHE) {
      V.fieldGrid = null;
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
    camZ: V.camZ,
    camVert: V.camVert,
    camShX: V.camShX,
    nowT: V.nowT,
    RS,
    ZV: V.ZVR,
    ZVC: V.ZV,
    HORIZON: V.HORIZON,
    T_CT: V.T_CT,
    T_HS: V.T_HS,
    BH: V.BH,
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
    camZ: V.camZ,
    camVert: V.camVert,
    camShX: V.camShX,
    nowT: V.nowT,
    RS,
    ZV: V.ZVR,
    ZVC: V.ZV,
    HORIZON: V.HORIZON,
    T_CT: V.T_CT,
    T_HS: V.T_HS,
    BH: V.BH,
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
  // THE ONE PLACE RS IS APPLIED. The canvas is w x h; the WORLD is w/RS x h/RS,
  // and everything downstream reads V.BW/V.BH, so the whole renderer moves onto
  // the world grid from this single division. ceil, not floor: bw*RS then covers
  // the canvas with at most RS-1 px running off the right/bottom edge, which is
  // invisible, where floor would leave an undrawn gap. Measured across the ten
  // device profiles the presentation gate uses, the overflow is at most ONE
  // canvas pixel and only on three of them.
  const bw = Math.max(1, Math.ceil(w / RS));
  const bh = Math.max(1, Math.ceil(h / RS));
  if (V.BW !== bw || V.BH !== bh || !terBuf) sizeBuffers(bw, bh);
  // THE RENDER SCALE. V.ZV is the authored lens in canvas px per world unit, eased by
  // the sim and independent of any graphics setting; V.ZVR is what every draw and
  // projection uses, in BUFFER px per world unit. Derived here as well as at the sim's
  // ease so a frame drawn before the first tick is never scaled by a stale value.
  V.RS = RS;
  V.ZVR = V.ZV / RS;
  V.nowT = (opts && opts.time) || 0;
  // the slices' per-frame view push, ONCE, at the head -- before either branch
  // draws. Slice 2's first cut pushed at the two gctx sites and the gas branch
  // drew the deck one line before its push: single-shot captures then read the
  // PREVIOUS scenario's view and GAS/jovian moved. The head is the only spot
  // that is early on both paths.
  V.gctx = frameCtx;
  // The composite is rebuilt every frame. The terrain (or the gas sky) fills it
  // opaquely, so this clear only matters for the one frame after a resize.
  frameCtx.clearRect(0, 0, V.BW, V.BH);
  // ONE NEAREST UPSCALE, the only place the world buffer meets the canvas.
  const present = () => {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frameBuf, 0, 0, V.BW * RS, V.BH * RS);
  };

  // Frame timing remains observable for the profiler, but it is diagnostic only.
  // Resolution is changed exclusively by the player settings store.
  const _t0 = window.performance ? window.performance.now() : Date.now();
  if (_lastRenderTime) {
    const frameMs = Math.min(50, _t0 - _lastRenderTime);
    dtEMA += (frameMs - dtEMA) * 0.1;
  }
  _lastRenderTime = _t0;

  if (V.gasGiantMode) {
    // gas giant: no terrain. Paint the banded atmosphere, then the ship on top. Fixed-cost render,
    // so no terrain buffer is presented; the selected resolution remains untouched.
    // INSTRUMENTED. This branch used to return before _pp was even read, so
    // GAS/jovian reported 0.00 on every perf column and passed its budget by
    // MEASURING NOTHING -- the failure class this repo has been bitten by twice
    // before. The sky stands in for terrain (it is what this branch spends its
    // time on) and the present is the blit, so the columns keep their meaning.
    const _gp = __perf.on;
    const _gnow = () => (window.performance ? window.performance.now() : Date.now());
    const _gt0 = _gp ? _gnow() : 0;
    V.HORIZON = Math.round(V.BH * 0.62);
    computeSun(tod);
    renderGasSky(frameCtx, V.BW, V.BH); // gas-gradient sky + core glow backdrop (no terrain)
    const _gtSky = _gp ? _gnow() : 0;
    renderArrivalAtmo(frameCtx, V.BW, V.BH); // the reused cloud deck IS the atmosphere -- all decks, no fade
    const _gtAtmo = _gp ? _gnow() : 0;
    renderMorph();
    const _gtMorph = _gp ? _gnow() : 0;
    present();
    const _gtPresent = _gp ? _gnow() : 0;
    const _gms = (window.performance ? window.performance.now() : Date.now()) - _t0;
    renderEMA += (_gms - renderEMA) * 0.1;
    if (_gp) {
      const _k = 0.1;
      __perf.terrain += (_gtSky - _gt0 - __perf.terrain) * _k; // the sky IS this branch's terrain
      // _gms is a DURATION from _t0; _gtMorph is an absolute stamp. Subtracting one
      // from the other read -2035ms. Both ends of a span must be the same kind.
      __perf.blit += (_gtPresent - _gtMorph - __perf.blit) * _k; // the present
      __perf.atmo += (_gtAtmo - _gtSky - __perf.atmo) * _k;
      __perf.morph += (_gtMorph - _gtAtmo - __perf.morph) * _k;
      __perf.total += (_gms - __perf.total) * _k;
      __perf.rs = RS;
      __perf.fps = dtEMA > 0 ? 1000 / dtEMA : 0;
      __perf.n++;
    }
    return;
  }

  const _pp = __perf.on; // gate: when false every _now below is skipped (zero cost)
  const _now = () => (window.performance ? window.performance.now() : Date.now());
  const _tp0 = _pp ? _now() : 0;
  computeSun(tod);
  renderTerrain();
  const _ptTer = _pp ? _now() : 0;
  // ── THE TERRAIN INTO THE COMPOSITE ────────────────────────────────────
  // 1:1, because terBuf and frameBuf are both V.BW x V.BH now. The upscale
  // happens ONCE, at present(), with every sprite already in the buffer.
  // ONE PRESENT, NEAREST, WHOLE FRAME. The SMOOTH far-band split was retired with
  // the distantTerrain setting ([[Morph Resolution Coherence Arc]], 2026-07-24):
  // it routed the far band through a half-resolution buffer and interpolated it
  // back, which exists to soften a band at RS 1 and manufactures off-grid,
  // off-palette pixels the moment the frame sits on a world pixel grid. It was
  // also the only standing perf red (QUALITY/smooth).
  frameCtx.imageSmoothingEnabled = false;
  frameCtx.drawImage(terBuf, 0, 0, terBuf.width, terBuf.height, 0, 0, V.BW, V.BH);
  const _ptBlit = _pp ? _now() : 0;
  renderArrivalAtmo(frameCtx, V.BW, V.BH); // cloud deck (under the ship so the ship reads through it)
  const _ptAtmo = _pp ? _now() : 0;
  // nowT / 1000, not tod. Two faults in one line: `tod` is the time-of-day CONSTANT
  // (0.32), so the phase bucket never advanced and a burning wreck was painted once and
  // held that frame forever -- the fire and smoke simply did not move. And nowT is in
  // MILLISECONDS (the scene passes `time: this._t * 1000`, and the lava/foam clock below
  // reads `nowT / 1000`), so handing it over raw would run the bucket at 8000 steps a
  // second: every burning wreck repainting every frame, with the flame cycling 350 times
  // a second. Seconds is the unit this renderer wants.
  renderCaveMouths(); // the ground opens before anything standing on it is drawn
  renderWreckSites(V.nowT / 1000); // world props before the player's machine
  renderMorphDepartures(); // a machine flying itself off draws with the world props too
  renderMorph();
  const _ptMorph = _pp ? _now() : 0;
  present(); // the world is complete; the HUD and modals draw on the canvas after this
  // THE PRESENT IS A BLIT AND MUST BE COUNTED AS ONE. It used to sit INSIDE the morph
  // bucket, so S1's reported "composite blit costs 0.03-0.07ms" was measuring the
  // terBuf -> frameBuf copy only, and the upscale to canvas was being charged to the
  // machine. Instrumenting the gas branch is what exposed it: there the present stood
  // alone and read 4.70ms.
  const _ptPresent = _pp ? _now() : 0;

  // measure render cost (EMA), then step RS under the prototype's thresholds.
  const _renderMs = (window.performance ? window.performance.now() : Date.now()) - _t0;
  renderEMA += (_renderMs - renderEMA) * 0.1;
  if (_pp) {
    const _k = 0.1; // same smoothing as renderEMA so the splits track the total
    __perf.terrain += (_ptTer - _tp0 - __perf.terrain) * _k;
    __perf.blit += (_ptBlit - _ptTer + (_ptPresent - _ptMorph) - __perf.blit) * _k; // copy + present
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
  return V.BW / 2 + (wx - cam.x - V.camShX) * V.ZVR;
}
function projY(wy, wz) {
  return V.HORIZON + (wy - cam.y) * V.T_CT * V.ZVR - (wz - V.camZ - V.camVert) * V.T_HS * V.ZVR;
}
function w2sG(wx, wy) {
  return [projX(wx), projY(wy, elevAt(wx, wy))]; // world ground point -> screen
}
// ── voxel-column heightmap terrain: real relief + occlusion at the rover's tilt ──

// ── blit a rover-attached buffer, clearing each column from the crest of any
//    nearer + higher terrain down (terrain depth-occlusion; faithful) ──
function depthClipDraw(buf, destX, destY, dW, dH, relY, baseH, clipY) {
  if (V.gasGiantMode) {
    // gas giant: no terrain, so no crest occlusion. The depth/height buffers aren't refreshed on this
    // path (renderTerrain is skipped), and clipping the sprite against their stale contents is exactly
    // what made the ship flicker as it banked through a turn. Draw it whole.
    V.gctx.drawImage(buf, 0, 0, buf.width, buf.height, destX, destY, dW, dH);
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
    if (fxf < 0 || fxf >= V.BW) continue;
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
  V.gctx.drawImage(buf, 0, 0, bw, bh, destX, destY, dW, dH);
}

// ── rover render state + buffers (lazy; browser-only) ──
const ROVER_SCALE = 1.15; // slight zoom on the machine (Mac's call)
let roverBuf = null,
  shadowBuf = null,
  flameBuf = null,
  shCtx = null,
  flCtx = null,
  RC = null,
  roverFaces = null;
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
// (the RENDER_FEATURES registry moved to renderFeatures.js with slice 1 of the
// extraction arc: each slice imports its own flag, no slice imports back.)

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
    arena: !!V.arena,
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
  // A spec with no BUGGY DIMS is the authored machine, and WHO is the authored machine's
  // offsets -- so it is the right answer here, not a fallback.
  //
  // This read `if (!playerSpec) return WHO` and then took `.wheels.count` on faith. That held
  // only while playerSpec was exclusively a ROLLED wreck spec, which always carries full dims.
  // starterSpec() does not: it is deliberately dims-less (paint MONO, shape identity, no
  // geometry) because that is HOW it reproduces the authored builds byte-for-byte through the
  // proc pipeline -- the null-A path in [[Critical Rules]]. The moment the starter became a
  // real equipped spec rather than an absence, this threw on the first hydrate.
  if (!playerSpec || !playerSpec.body || !playerSpec.body.buggy || !playerSpec.body.buggy.wheels)
    return WHO;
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
// THE AUTHORED FLOOR. 96 x 84 with the origin 54 down is what every frame in the
// golden was built against, so the buffer GROWS from here and never shrinks: a
// smaller buffer would change `baseW / 2` inside the blit's Math.round and shift the
// sprite a sub-pixel for no reason at all. Growth is symmetric in x (the rasteriser
// centres on bw/2) and downward-from-the-anchor in y, so the model origin lands on
// exactly the same screen point at any size.
const ROVER_BUF_W = 96,
  ROVER_BUF_H = 84;

// A conservative bound on the sprite's projected extent, in model units. rasterTerrain
// aside, renderRoverSprite projects sx = rx * SC and sy = (ry*ct - rz*st) * SC with a
// FIXED tilt, and heading only rotates x/y -- so the horizontal radius bounds |rx| and
// |ry| at every heading, and no pose can exceed this. Cheap, and computed once per
// faces rebuild rather than per frame.
const MORPH_TILT_C = Math.cos(0.92),
  MORPH_TILT_S = Math.sin(0.92);
function morphBound(faces) {
  let rh = 0,
    zTop = 0,
    zBot = 0;
  for (const f of faces)
    for (const p of f.p) {
      const r = Math.hypot(p[0], p[1]);
      if (r > rh) rh = r;
      if (p[2] > zTop) zTop = p[2];
      if (p[2] < zBot) zBot = p[2];
    }
  return {
    halfW: rh,
    above: rh * MORPH_TILT_C + zTop * MORPH_TILT_S,
    below: rh * MORPH_TILT_C - zBot * MORPH_TILT_S,
  };
}

// Grow-only sizing. PURE, and exported, so the containment property can be gated
// headlessly across rolled specs in all three forms instead of hoping the one machine
// in the golden is representative -- which is exactly the assumption that let the
// on-foot figure ship broken.
function morphBufferSize(bound, sc) {
  const halfW = bound.halfW * sc,
    above = bound.above * sc,
    below = bound.below * sc;
  // +2 for the contour ink the post-pass writes OUTSIDE the silhouette
  const anchor = Math.max(ROVER_ANCHOR_FLOOR, Math.ceil(above) + 2);
  return {
    w: Math.max(ROVER_BUF_W, 2 * (Math.ceil(halfW) + 2)),
    h: Math.max(ROVER_BUF_H, anchor + Math.ceil(below) + 2),
    anchor,
  };
}

// Resize the live buffer if the sprite has outgrown it. A resize CLEARS the canvas,
// which is harmless: renderRoverSprite writes every pixel of its target, alpha 0
// included. Quantised so an eased scale does not reallocate every frame.
function ensureMorphBuffer(faces, sc) {
  if (!roverBuf || !faces || !faces.length) return;
  const want = morphBufferSize(morphBound(faces), sc);
  // COMPARE UNQUANTISED, ALLOCATE QUANTISED. Quantising the comparison instead grew an
  // 84-tall buffer to ceil(84/8)*8 = 88 on the very first frame, every frame, for no
  // reason -- and the blit scales by the buffer's height, so every scenario at RS 2 and
  // all three COMBAT frames moved. The buffer must be left ALONE unless the sprite
  // genuinely does not fit.
  if (want.w > roverBuf.width || want.h > roverBuf.height) {
    roverBuf.width = Math.max(roverBuf.width, Math.ceil(want.w / 8) * 8);
    roverBuf.height = Math.max(roverBuf.height, Math.ceil(want.h / 8) * 8);
    // THE ANCHOR ONLY MOVES WHEN GROWTH FORCES IT. It is a SEMANTIC point -- where the
    // machine meets the ground -- not a property of the bounding box, and the blit
    // rounds `groundSY - anchor * sy2`, so recomputing it every frame shifts the sprite
    // a sub-pixel whenever the silhouette changes. Raising a greatsword is a silhouette
    // change. Measured: reassigning it unconditionally moved all three COMBAT scenarios
    // and every scenario above RS 1, for no visible reason whatsoever.
    V.ROVER_ANCHOR = want.anchor;
  }
}

function sizeMorphBuffers() {
  roverBuf = document.createElement('canvas');
  roverBuf.width = ROVER_BUF_W;
  roverBuf.height = ROVER_BUF_H;
  shadowBuf = document.createElement('canvas');
  shadowBuf.width = 168;
  shadowBuf.height = 126;
  shCtx = shadowBuf.getContext('2d');
  flameBuf = document.createElement('canvas'); // booster-flame plume buffer (proto 475-477)
  flameBuf.width = 28;
  flameBuf.height = 34;
  flCtx = flameBuf.getContext('2d');
  V.ROVER_ANCHOR = Math.round(roverBuf.height * (27 / 42));
  ROVER_ANCHOR_FLOOR = V.ROVER_ANCHOR;
  RC = makePalette('ALLIANCE');
  // the issued hero unless a morph has been claimed, in which case the same procedural
  // path every wreck buggy now uses
  // THE AUTHORED MACHINE IS BUILT BY THE AUTHORED BUILDER.
  //
  // A spec carries geometry only if it was ROLLED. starterSpec() carries none by design --
  // that dims-less shape is precisely how it reproduces Mac's authored builds byte-for-byte
  // through the proc pipeline (the null-A path, [[Critical Rules]]), and morphgen's own §30
  // proves exactly that for the BOT and the SHIP by passing its undefined dims/topo straight
  // into buildWalker and buildShip.
  //
  // The BUGGY has no such null path: buildProcBuggy dereferences the section table and throws
  // in sectionRing on a spec with no dims. §30 never covered it, so nothing caught this until
  // the starter became a real equipped spec instead of an absence. So the test is not "is
  // there a spec" but "does the spec carry a body to build" -- and for the starter the honest
  // answer is buildRover, which is the machine that spec describes.
  const procBuggy = !!(playerSpec && playerSpec.body && playerSpec.body.buggy.family);
  // A claimed machine wears ITS OWN livery (Mac: never the default scheme on a
  // switch); the issued authored machine is the one whose own colour is ALLIANCE.
  roverFaces = procBuggy ? buildProcBuggy(liveryFor(playerSpec), playerSpec) : buildRover(RC);
  // enemy bodies are rover-class: they SHARE the player buffer geometry (deriving from roverBuf
  // kills the anchor-desync class). ENEMY_PAL = ALLIANCE with the blue identity channels swapped
  // for a hostile crimson, so enemies light + shade correctly like any build. (proto 490-519)
  V.enemyBuf = document.createElement('canvas');
  V.enemyBuf.width = roverBuf.width;
  V.enemyBuf.height = roverBuf.height;
  V.enemyShadowBuf = document.createElement('canvas');
  V.enemyShadowBuf.width = shadowBuf.width;
  V.enemyShadowBuf.height = shadowBuf.height;
  V.enShCtx = V.enemyShadowBuf.getContext('2d');
  V.ENEMY_PAL = (() => {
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
    mov: V.figMov,
    run: V.figRun,
    phase: V.figPhase,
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
  V.figMov = st.mov;
  V.figRun = st.run;
  V.figPhase = st.phase;
  // camera tracks the figure (the morph's own follow is skipped on foot)
  cam.x += (buggy.x - cam.x) * Math.min(1, dt * 8);
  cam.y += (buggy.y - cam.y) * Math.min(1, dt * 8);
  V.camZ += (elevAt(buggy.x, buggy.y) - V.camZ) * Math.min(1, dt * 5); // track ground height so the figure does not drift vertically over relief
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
  // FIG_PX IS A CANVAS-PX HEIGHT, deliberately fixed and locked with Mac -- unlike the
  // machine it does NOT ride the camera lens. Since S1 the figure rasterises into the
  // WORLD buffer, so holding the same on-screen size means dividing by RS. Without
  // this the figure kept its buffer-space height while the world halved, and the crew
  // member rendered at TWICE his size on every preset above native. Nothing caught it:
  // no golden scenario has ever put the player on foot, at any resolution.
  const figPx = FIG_PX / RS;
  const fc = figureBuf.getContext('2d');
  fc.clearRect(0, 0, N, N);
  const faces = buildFigure(FIG_PAL, { mov: V.figMov, phase: V.figPhase, run: V.figRun });
  renderRoverSprite(figureBuf, faces, FIG_PAL, {
    heading: buggy.heading - Math.PI / 2, // the figure model faces a quarter-turn off the rover's; align it to travel
    scale: figPx / 16,
    sun: (SUN.az * 180) / Math.PI,
    bands: 4,
    anchorY: N * 0.92,
  });
  // soft contact shadow UNDER the figure: destination-over fills it in behind the
  // figure (renderRoverSprite's putImageData would erase a pre-drawn shadow), so the
  // single depthClipDraw below occludes the shadow together with the figure's feet.
  const shR = figPx * 0.42;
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
  V.gctx.imageSmoothingEnabled = false;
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
// The departing machine's own buffers, lazily created inside the draw so headless imports
// (every gate that touches this module) never ask for a document. One pair serves every
// concurrent departure -- each is blitted before the next builds, the per-KIND foe-buffer
// precedent.
let depBuf = null,
  depShadowBuf = null;

function renderMorphDepartures() {
  if (!departures.length) return;
  // ── STEP FIRST, DRAW SECOND -- and step EVERY entry, cull only the draw. ──
  //
  // The step lived in updateMorph, below its on-foot early-return, and updateMorph is the
  // wrong organ for it: the player is ALWAYS on foot when a claim launches a departure, and
  // stepping out of the new machine a second later would FREEZE the old one mid-air. Found by
  // the playtest -- four frames after launch, the diff centre had not moved a pixel. The
  // combat overlays already solved this exact problem for floaters: transient world FX ride
  // V.dtReal in the RENDER pass, which runs whatever the player's state, and animate through
  // the hitstop freeze for free. Same organ, same clock, deliberately.
  //
  // The motion itself is the exit ascent's own curve (EXIT_DUR / ARRIVAL_SPEED / smootherstep
  // / the climb to ARRIVAL_ALT), so a machine extracting itself flies exactly like the player
  // taking off. Despawn once clear of the right edge, full duration as the fallback -- the
  // exit's own rule, so an off-camera launch still ends rather than leaking.
  const dtD = V.dtReal || 0;
  for (let i = departures.length - 1; i >= 0; i--) {
    const d = departures[i];
    d.t += dtD;
    const g = Math.min(1, d.t / EXIT_DUR);
    const ge = g * g * g * (g * (g * 6 - 15) + 10);
    let dh = 0 - d.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    d.heading += dh * Math.min(1, dtD * 6);
    d.x += ARRIVAL_SPEED * ge * dtD;
    d.z = elevAt(d.x, d.y) + 30 + (ARRIVAL_ALT - 30) * ge;
    if ((V.BW > 0 && (d.x - cam.x) * V.ZVR > V.BW / 2 + 70) || d.t >= EXIT_DUR)
      departures.splice(i, 1);
  }
  if (!departures.length) return;
  if (!depBuf) {
    depBuf = document.createElement('canvas');
    depBuf.width = depBuf.height = 96;
    depShadowBuf = document.createElement('canvas');
    depShadowBuf.width = depShadowBuf.height = 168;
  }
  for (const d of departures) {
    if (Math.abs(d.x - cam.x) > V.BW * 1.6 || Math.abs(d.y - cam.y) > V.BH * 1.6) continue;
    const g = Math.min(1, d.t / EXIT_DUR);
    const ge = g * g * g * (g * (g * 6 - 15) + 10); // the exit ascent's own smootherstep
    const faces = buildShip(
      // a departing machine is a MACHINE: it leaves in its own colours
      liveryFor(d.spec),
      // s:1 -- already fully the ship. Gear tucks and thrust builds with the climb, the same
      // read the player's own exit gives.
      { s: 1, t: V.nowT / 1000, gear: 1 - ge, thrust: ge, bank: 0 },
      d.spec.body && d.spec.body.ship ? d.spec.body.ship.dims : undefined,
      d.spec.body && d.spec.body.ship ? d.spec.body.ship.topo : undefined,
    );
    const gz = roverGroundH(d.x, d.y);
    const airH = Math.max(0, d.z - gz);
    // ── the detached shadow, the player-block recipe: anti-sun offset by height, fading out ──
    const sw = depShadowBuf.width;
    const sc2 = depShadowBuf.getContext('2d');
    sc2.clearRect(0, 0, sw, sw);
    renderRoverShadow(sc2, faces, {
      heading: d.heading,
      pitch: 0,
      roll: 0,
      susp: null,
      scale: ROVER_SCALE * V.ZVR,
      ox: sw * 0.5,
      oy: sw * 0.62,
      sunDir: SUN.dir,
      color: '#05070e',
    });
    const hz2 = Math.hypot(SUN.dir[0], SUN.dir[1]) || 1e-4;
    const tEl = Math.max(0.32, SUN.dir[2] / hz2);
    const offx = (-SUN.dir[0] / tEl) * airH * ROVER_SCALE;
    const offy = (-SUN.dir[1] / tEl) * airH * ROVER_SCALE * V.T_CT;
    const shK = 1 / (1 + ((airH * V.T_HS * V.ZVR) / V.T_HS) * 0.12);
    const shSY = projY(d.y, gz);
    V.gctx.save();
    V.gctx.globalAlpha = 0.5 * shK * Math.max(0.25, tEl);
    V.gctx.drawImage(depShadowBuf, projX(d.x) - sw * 0.5 + offx, shSY - sw * 0.62 + offy);
    V.gctx.restore();
    // ── the machine itself ──
    const bc = depBuf.getContext('2d');
    bc.clearRect(0, 0, depBuf.width, depBuf.height);
    renderRoverSprite(depBuf, faces, RC, {
      heading: d.heading,
      scale: ROVER_SCALE * V.ZVR,
      sun: (SUN.az * 180) / Math.PI,
      bands: 4,
      anchorY: depBuf.height * 0.62,
    });
    V.gctx.drawImage(depBuf, projX(d.x) - depBuf.width / 2, projY(d.y, d.z) - depBuf.height * 0.62);
  }
}

// Copy the live sprite + its cast shadow into the parked machine's own buffers. A
// COPY, deliberately: re-rasterising here would re-light the machine with the CURRENT
// sun, and a parked machine's shading is frozen at the moment you stepped out.
function freezeParkedSprite() {
  if (!roverBuf || !shadowBuf) return false;
  if (!parkBuf) {
    parkBuf = document.createElement('canvas');
    parkShadowBuf = document.createElement('canvas');
  }
  if (parkBuf.width !== roverBuf.width || parkBuf.height !== roverBuf.height) {
    parkBuf.width = roverBuf.width;
    parkBuf.height = roverBuf.height;
  }
  if (parkShadowBuf.width !== shadowBuf.width || parkShadowBuf.height !== shadowBuf.height) {
    parkShadowBuf.width = shadowBuf.width;
    parkShadowBuf.height = shadowBuf.height;
  }
  const pc = parkBuf.getContext('2d');
  pc.clearRect(0, 0, parkBuf.width, parkBuf.height);
  pc.drawImage(roverBuf, 0, 0);
  const sc = parkShadowBuf.getContext('2d');
  sc.clearRect(0, 0, parkShadowBuf.width, parkShadowBuf.height);
  sc.drawImage(shadowBuf, 0, 0);
  parkFrozen = true;
  return true;
}

function renderParkedMorph() {
  // FOUR paths put the pilot on foot -- exitMorph, forceDismount, the cavern exit and
  // the capture hook -- and only the first two are dismounts that can freeze eagerly.
  // The lazy freeze covers the other two: the first parked frame still has the machine
  // in roverBuf, which is exactly what the old shared-buffer read relied on.
  if (!parkFrozen && !freezeParkedSprite()) return;
  if (!parkBuf || !parkShadowBuf) return;
  if (Math.abs(V.parkY - cam.y) > V.BH * 1.5 || Math.abs(V.parkX - cam.x) > V.BW * 1.5) return;
  let gzr = roverGroundH(V.parkX, V.parkY);
  if (tempAmt > 0 && gzr < WATER_FLOOR) gzr = WATER_FLOOR;
  const sgx = projX(V.parkX);
  const groundSY = projY(V.parkY, gzr);
  const relY = V.parkY - cam.y;
  // cast shadow (the frozen copy already carries the ROVER_SCALE * ZV scale)
  const sbw = parkShadowBuf.width,
    sbh = parkShadowBuf.height;
  const sox = sbw * 0.5,
    soy = sbh * 0.62;
  const hz = Math.hypot(SUN.dir[0], SUN.dir[1]) || 1e-4;
  const tEl = Math.max(0.32, SUN.dir[2] / hz);
  const shA = 0.46 * Math.max(0.3, Math.min(1, tEl * 1.6));
  if (shA > 0.012) {
    V.gctx.globalAlpha = shA;
    depthClipDraw(
      parkShadowBuf,
      Math.round(sgx - sox),
      Math.round(groundSY + 1 - soy),
      sbw,
      sbh,
      relY,
      gzr,
    );
    V.gctx.globalAlpha = 1;
  }
  // body sprite at the rest blit the live render uses (sq = 0, no tilt / lift)
  const baseW = parkBuf.width;
  depthClipDraw(
    parkBuf,
    Math.round(sgx - (baseW * V.ZVR) / 2),
    Math.round(groundSY - V.ROVER_ANCHOR * V.ZVR),
    Math.round(baseW * V.ZVR),
    Math.round(parkBuf.height * V.ZVR),
    relY,
    gzr,
    undefined,
  );
  // in-range cue: a soft amber ground ring pulses under the parked morph when the figure is
  // close enough to climb in, so the enter action is legible (tapping out of range is a no-op)
  if (Math.hypot(buggy.x - V.parkX, buggy.y - V.parkY) <= MOUNT_RANGE) {
    const pulse = 0.5 + 0.5 * Math.sin(V.nowT * 0.005);
    const rx = baseW * V.ZVR * 0.46 * (0.93 + 0.07 * pulse);
    V.gctx.save();
    V.gctx.globalAlpha = 0.22 + 0.32 * pulse;
    V.gctx.strokeStyle = 'rgba(255, 198, 116, 1)';
    V.gctx.lineWidth = 2;
    V.gctx.beginPath();
    V.gctx.ellipse(sgx, groundSY, rx, rx * 0.4, 0, 0, Math.PI * 2);
    V.gctx.stroke();
    V.gctx.restore();
  }
}

// ── morph <-> on-foot toggle (the action button's out-of-combat job). No mode
//    change during a sealed fight.
function exitMorph() {
  if (V.gasGiantMode) return false; // no surface to step out onto inside a gas giant
  if (V.arena || V.onFoot) return false;
  // only step out of a grounded, settled morph: not mid-jump (#1), and not mid rover<->walker
  // transform or mid ground<->ship morph (#5), so the frozen parked sprite is a clean rest pose
  if (buggy.air || buggy.morphS > 0.05 || Math.abs(buggy.morph - buggy.form) > 0.02) return false;
  V.onFoot = true;
  freezeParkedSprite(); // the sprite freezes WITH the spot, not on the next draw
  V.parkX = buggy.x; // snapshot the morph's spot; it stays parked + visible while on foot
  V.parkY = buggy.y;
  V.parkHeading = buggy.heading;
  buggy.vx = buggy.vy = buggy.vz = 0; // park at rest so it does not lurch on re-entry
  // neutralize the morph-driven camera offsets: updateMorph (which recomputes them
  // each frame) is skipped on foot, so without this an exit while moving freezes a
  // small bob/shake offset on the figure view. resetMorphState zeros the same set.
  V.camVert = V.camShX = V.camBob = V.camShakeAmp = V.camKickX = V.camKickY = 0;
  return true;
}
function enterMorph() {
  if (V.arena || !V.onFoot) return false;
  // climb back into the parked morph: the figure has to be standing at it (it stays put;
  // no teleport-to-you). Out of range, the tap is a no-op and you walk back to it.
  if (Math.hypot(buggy.x - V.parkX, buggy.y - V.parkY) > MOUNT_RANGE) return false;
  V.onFoot = false;
  parkFrozen = false; // the machine is yours again; the next park freezes a fresh sprite
  // re-take the morph exactly where + how it was parked, matching the frozen parked sprite
  buggy.x = V.parkX;
  buggy.y = V.parkY;
  buggy.heading = V.parkHeading;
  buggy.z = elevAt(buggy.x, buggy.y);
  buggy.vz = 0;
  buggy.air = false;
  return true;
}
function isOnFoot() {
  return V.onFoot;
}
// FLIGHT is the ship axis being past halfway (morphS > 0.5): a ground form (rover or walker,
// morphS <= 0.5) or on foot is NOT flying. The extraction prompt and the begin action gate on
// this -- you cannot arm a seam from the air, only over it.
function isFlying() {
  return !V.onFoot && buggy.morphS > 0.5;
}
/** The grounded, fully-morphed WALKER -- the one form that engages zones. The
 *  encounter seal, the extraction prompt, and the extraction begin all read
 *  THIS predicate (Mac, 2026-07-23: begin-extraction prompts in walker form
 *  only), so what "the walker" means cannot drift between the three. */
function isGroundedWalker() {
  return !V.onFoot && buggy.form === 1 && buggy.morph > 0.9 && buggy.morphS < 0.1 && !buggy.air;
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
  if (V.onFoot) {
    V.onFoot = false; // re-take the parked machine; the walker is the machine's form
    parkFrozen = false;
  }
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
  if (V.onFoot) return false;
  V.onFoot = true;
  freezeParkedSprite();
  V.parkX = buggy.x;
  V.parkY = buggy.y;
  V.parkHeading = buggy.heading;
  buggy.vx = buggy.vy = buggy.vz = 0;
  buggy.air = false;
  V.camVert = V.camShX = V.camBob = V.camShakeAmp = V.camKickX = V.camKickY = 0;
  return true;
}

// (WRECK SITES render half -- caches, constants, sprite build, plume, and
// renderWreckSites itself -- moved to wreckRender.js: extraction slice 1.)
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
// Set the machine the player is piloting. null restores the issued one. The caller owns
// what this means -- claiming a found morph, or reverting on death -- this only decides
// what gets built.
function setPlayerMorph(spec) {
  playerSpec = spec || null;
  // Identity, geometry, atlas and suspension are one machine. Invalidating only the
  // geometry left the old parked morph's runtime paired with the newly claimed spec,
  // then renderMorph consumed `roverFaces = null` on re-entry.
  roverFaces = null;
  buggy.susp = wheelOffsets().map(() => 0);
  // ── THE GRADE LOADOUT (Grade Arc S3) ── the machine mount grants its own
  // pool and its own barrier: full on mounting, the barrier NEVER refills
  // while this machine is worn (encounters refill the POOL only -- the
  // every-encounter-starts-at-full law lives in surfaceDrive).
  const lo = morphLoadout(playerSpec);
  V.morphGrade = lo.grade;
  V.arenaPlayerHPMax = lo.hpMax;
  V.arenaPlayerHP = lo.hpMax;
  V.arenaPlayerShieldMax = lo.shieldMax;
  V.arenaPlayerShield = lo.shieldMax;
  return playerSpec;
}

function getPlayerMorph() {
  return playerSpec;
}

// THE BODY YOU LAND IN IS THE ONE YOU HAVE EQUIPPED. Called on surface entry.
//
// This wire did not exist. morphRoster's own header said equippedSpec "is what feeds
// setPlayerMorph" and nothing fed it: setPlayerMorph had exactly ONE caller, enterFoundMorph,
// so a morph only reached the renderer by being claimed in the field this session. Reload,
// or land anywhere after, and playerSpec was null again -- back to the issued hero with a
// full hangar. That is the "it is always the same morph" Mac saw.
//
// It lives HERE, not in the scene, and takes the game rather than a spec: the scene owning a
// setPlayerMorph import is exactly what the found-morph gate forbids, because every mount has
// to be an atomic world transaction rather than the scene poking at spec state. Hydration is
// the same rule -- the world decides what the world is rendering.
function hydratePlayerMorph(game) {
  const spec = game && game.morphs ? equippedSpec(game.morphs) : null;
  // The weapon side of the loadout rides game state: per-weapon grades + the
  // persistent forge plus (Grade Arc S3). Stamped here, the one seam every
  // surface entry crosses.
  V.weaponGrades = (game && game.weapons) || null;
  V.weaponPlus = (game && game.weaponPlus) | 0;
  // setPlayerMorph already invalidates geometry and suspension together; passing null is the
  // honest answer for a roster with nothing equipped, and restores the issued hero.
  return setPlayerMorph(spec);
}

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
  V.onFoot = true; // you climbed out on foot; the machine is where you left it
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
  return { x: projX(m.x), y: projY(m.y, gz), r: Math.max(12, m.w * 0.5 * HOLE_FRAC * V.ZVR) };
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
// [[SurfaceView Arc]] V4: the drive's bind-once seam -- placed below every
// bound declaration (the TDZ law, third time honoured on purpose)
initSurfaceDrive({
  GRAV,
  JUMP_V,
  isGroundedWalker,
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
  wheelOffsets,
  bakeWorkerTick,
});
// the wreck render half's bind-once seam (extraction slice 1)
initWreckRender({
  cam,
  buggy,
  SEED,
  ROVER_SCALE,
  isFlying,
  isGroundedWalker,
  depthClipDraw,
  projX,
  projY,
  inRiverCorridor,
  claimedSites,
});
// the atmo slice's bind-once seam (extraction slice 2) -- placed with the
// wreck init, below every bound declaration: the TDZ taught this on day one
// and repeated the lesson today
initAtmo({ buggy, cam, tod, clamp01, fbmC, fbmT, gasRamp, ARRIVAL_GLIDE });
// slice 3's bind-once seam
initExtractorRig({ w2sG, cdDigit, CD_LABEL, CD_TICK });
// slice 4a's bind-once seam
initSurfaceCombat({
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
});

// Validate the whole transaction BEFORE the roster mutates. The scene calls this
// immediately before claim(), synchronously, so a successful roster claim cannot be
// stranded on foot beside a machine the runtime never mounted.
function canEnterFoundMorph(site) {
  if (!site || site.state !== 'FUNCTIONAL' || V.arena || !V.onFoot) return false;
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
  V.onFoot = false;
  parkFrozen = false; // claiming a found machine ends the parked session

  const heading = Number.isFinite(site.heading) ? site.heading : 0;
  const z = elevAt(site.x, site.y);
  V.parkX = site.x;
  V.parkY = site.y;
  V.parkHeading = heading;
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

  V.arrivalT = null;
  V.exitT = null;
  cam.x = site.x;
  cam.y = site.y;
  V.camZ = z;
  V.camVert = 0;
  V.camShX = 0;
  V.camBob = 0;
  V.camBobV = 0;
  V.camShakeAmp = 0;
  V.camKickX = 0;
  V.camKickY = 0;
  return true;
}

// A world-space text pop, so the world can say what just happened where it happened
// rather than the scene guessing. Wreck loot needs this: "you recovered its cargo" and
// "you found some scrap" are different events and should not read the same.
/**
 * The machine the player is leaving extracts ITSELF: it converts to flight form and flies off
 * under its own power (Morph Design, the 2026-07-23 supersession -- capacity is the whole
 * price, so a stored morph costs nothing to swap out of).
 *
 * Pose is captured HERE, so the call must land BEFORE enterFoundMorph repoints the buggy and
 * the park to the claimed site. On foot -- the only way to reach a wreck -- the leaving
 * machine sits at the PARK, not under the player's feet.
 *
 * @param {object} spec the spec of the machine being left (null = nothing flies; false)
 * @returns {boolean} whether a departure was launched
 */
export function launchMorphDeparture(spec) {
  if (!spec) return false;
  const x = V.onFoot ? V.parkX : buggy.x;
  const y = V.onFoot ? V.parkY : buggy.y;
  const heading = V.onFoot ? V.parkHeading : buggy.heading;
  departures.push({ spec, x, y, z: elevAt(x, y), heading, t: 0 });
  return true;
}

/**
 * The machine forfeited on a full-roster claim STAYS PUT, like all the other wreckages
 * (Mac 2026-07-23). Symmetric with launchMorphDeparture: same pose capture, opposite fate --
 * a stored machine extracts itself, a lost one becomes a FUNCTIONAL wreck where it stands,
 * claimable again at the same price as any other find. Must run BEFORE enterFoundMorph
 * repoints the park to the claimed site.
 *
 * @param {object} spec the machine being forfeited (null = nothing to leave; false)
 * @returns {object|false} the dynamic wreck site, or false
 */
/** The body's verdict key, or null when the location has no body (debug boots). */
export function surfaceKey(loc) {
  if (!loc || loc.bodyId == null) return null;
  return (loc.galaxySeed ?? 'g') + '/' + (loc.systemSeed ?? 's') + '/' + loc.bodyId;
}

/**
 * S2: fill the live verdict state from the game's per-body store. Runs AFTER createSurface,
 * because createSurface -> resetMorphState clears exactly these -- load-before-reset was the
 * obvious wrong order and is a gated break class.
 */
export function loadSurfaceVerdicts(game, key) {
  if (!game || !key) return;
  const v = game.surfaces && game.surfaces[key];
  if (!v) return;
  for (const k of v.claimed || []) claimedSites.add(k);
  for (const k of v.looted || []) lootedSites.add(k);
  loadDynamicWrecks(v.wrecks || []);
}

/** S2: write the live verdict state back to the game, keyed by body. */
export function storeSurfaceVerdicts(game, key) {
  if (!game || !key) return;
  if (!game.surfaces) game.surfaces = {};
  game.surfaces[key] = {
    claimed: [...claimedSites],
    looted: [...lootedSites],
    wrecks: snapshotDynamicWrecks(),
  };
}

export function forfeitMorphWreck(spec) {
  if (!spec) return false;
  const x = V.onFoot ? V.parkX : buggy.x;
  const y = V.onFoot ? V.parkY : buggy.y;
  const heading = V.onFoot ? V.parkHeading : buggy.heading;
  const form = buggy.morphS > 0.5 ? 'ship' : buggy.morph > 0.5 ? 'bot' : 'buggy';
  return addDynamicWreck({ x, y, heading, form, state: 'FUNCTIONAL', spec });
}

export function wreckFloater(site, txt, colour) {
  floaters.push({
    x: site.x,
    y: site.y,
    z: 20,
    vy: -30,
    life: 1.1,
    age: 0,
    // THE KEY IS `text` (2026-07-24, Mac: "shows undefined ... over the wreck").
    // drawFloater renders f.text; this pushed `txt`, so every wreck floater --
    // CLAIMED, SALVAGED, the cargo tally -- drew the literal string
    // "undefined". Both halves of the report are this one line: the loot popup
    // WAS firing, it just could not say anything. Same class as the portrait
    // img/portrait mismatch: two sides of a seam, two spellings, no error.
    text: txt,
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
    const rx = (m.w / 2) * V.ZVR * ds;
    if (sx < -rx - 60 || sx > V.BW + rx + 60 || sy < -80 || sy > V.BH + 80) continue;
    const ry = rx * V.T_CT;

    // ── THE BAKED MOUTH ([[Cavern Prop Arc]] S1, Mac's verdict on the S0
    //    gallery: "perfect... a replacement for the sinkhole", with proper
    //    shadows). Scale is GAMEPLAY-TRUE: the sprite's measured void equals
    //    the walkable hole (2*rx*HOLE_FRAC), because the hole you see must be
    //    the hole you walk into -- the sculpt's thick rim therefore lands
    //    wider than the old rubble ring, a consequence of the approved look.
    if (cavResolveFor(cavVariant)) {
      cavDrawn++;
      const cw = CAVA.m.cellW,
        ch = CAVA.m.cellH;
      const kindRow = CAVA.m.kinds.indexOf('mouth') * CAVA.m.variants;
      const yaw = (m.ci * 7 + m.cj * 13) & 7; // fixed at placement off the site's cell
      const sv = ((m.ci * 5 + m.cj * 3) >>> 0) % CAVA.m.variants;
      const scale = (2 * rx * HOLE_FRAC) / cavVoidPx;
      const dw = cw * scale,
        dh = ch * scale;
      const bx = sx - CAVA.m.originX * scale,
        by = sy - CAVA.m.originY * scale;

      // PROPER SHADOW, first, under the rim: the raised lip has to sit ON the
      // ground, not float over it. A soft sun-away ellipse at the rim's outer
      // radius, multiplied into the terrain like the extractor's, breathing
      // with the day exactly as the old rubble's k-curve did.
      const rimRx = (cavRimPx / 2) * scale;
      V.gctx.fillStyle = `rgba(0,0,0,${(0.32 * (0.35 + 0.65 * lit)).toFixed(2)})`;
      V.gctx.globalCompositeOperation = 'multiply';
      V.gctx.beginPath();
      V.gctx.ellipse(sx, sy + ry * 0.18, rimRx * 1.04, rimRx * V.T_CT * 0.92, 0, 0, 6.283);
      V.gctx.fill();
      V.gctx.globalCompositeOperation = 'source-over';

      const srcY = (kindRow + sv) * ch;
      V.gctx.drawImage(cavDay, yaw * cw, srcY, cw, ch, bx, by, dw, dh);
      if (lit < 1) {
        // the night resolve crossfades in as the sun leaves
        V.gctx.globalAlpha = 1 - lit;
        V.gctx.drawImage(cavNight, yaw * cw, srcY, cw, ch, bx, by, dw, dh);
        V.gctx.globalAlpha = 1;
      }
      continue;
    }
    // ── FALLBACK: the procedural sinkhole, verbatim -- drawn until the atlas
    //    resolves. Absent is worse than plain (the extractor's own law).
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
      V.gctx.fillStyle = `rgb(${(rub[0] * v * k) | 0},${(rub[1] * v * k) | 0},${(rub[2] * v * k) | 0})`;
      const sz = (4 + ((m.ci * 13 + i * 5) % 6)) * V.ZVR * 0.5;
      V.gctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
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
      V.gctx.fillStyle = `rgb(${(hb[0] * f) | 0},${(hb[1] * f) | 0},${(hb[2] * f) | 0})`;
      V.gctx.beginPath();
      V.gctx.ellipse(
        sx,
        sy + t * 2 * V.ZVR,
        // HOLE_FRAC is shared with atMouth: the hole drawn here IS the hole you walk into
        rx * HOLE_FRAC * (1 - t * 0.6),
        ry * HOLE_FRAC * (1 - t * 0.6),
        0,
        0,
        Math.PI * 2,
      );
      V.gctx.fill();
    }
  }
}

function renderMorph() {
  // A claimed morph changes identity at runtime. Rebuild when either the buffers do
  // not exist OR setPlayerMorph invalidated the geometry; a null face list is not a
  // drawable fallback.
  if (!roverBuf || !roverFaces) sizeMorphBuffers();
  if (V.onFoot) {
    // the parked morph stays visible; draw it and the figure back-to-front by depth
    if (V.parkY >= buggy.y) {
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
    V.gctx.lineCap = 'round';
    V.gctx.lineJoin = 'round';
    const visible = (x, y) =>
      Math.abs(x - cam.x) < V.BW * 0.75 && Math.abs(y - cam.y) < V.BH * 1.05;
    // tire ribbons — per segment so very old tracks erode out
    V.gctx.lineWidth = 2.6;
    const trkRGB = `rgb(${V.surf.trackCol[0]},${V.surf.trackCol[1]},${V.surf.trackCol[2]})`;
    V.gctx.strokeStyle = trkRGB;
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
          const age = V.nowT - (tk.t || 0);
          const f = age < 22000 ? 1 : Math.max(0, 1 - (age - 22000) / 20000);
          if (f > 0.03) {
            V.gctx.globalAlpha = V.surf.trackAlpha * f;
            V.gctx.beginPath();
            V.gctx.moveTo(prev[0], prev[1]);
            V.gctx.lineTo(sx, sy);
            V.gctx.stroke();
          }
        }
        prev = [sx, sy];
      }
    }
    V.gctx.globalAlpha = 1;
    // walker footprints: small heel-toe dabs where each stride landed
    V.gctx.fillStyle = trkRGB;
    for (let i = 0; i < tracks.length; i++) {
      const tk = tracks[i];
      if (!tk.fp || !visible(tk.x, tk.y)) continue;
      const eh = elevAt(tk.x, tk.y);
      const sx = projX(tk.x),
        sy = projY(tk.y, eh);
      if (occluded(sx, sy, tk.y - cam.y, eh)) continue;
      const age = V.nowT - (tk.t || 0);
      const f = age < 22000 ? 1 : Math.max(0, 1 - (age - 22000) / 20000);
      if (f <= 0.03) continue;
      V.gctx.globalAlpha = V.surf.trackAlpha * f;
      const px = Math.cos(tk.h) * 1.6,
        py = Math.sin(tk.h) * 1.0;
      V.gctx.fillRect(sx - 1, sy - 1, 2, 2); // heel
      V.gctx.fillRect(sx + px - 1, sy + py * V.T_CT - 1, 2, 1); // toe
    }
    V.gctx.globalAlpha = 1;
    // tread ticks (perpendicular grooves across each tire)
    V.gctx.lineWidth = 1;
    V.gctx.strokeStyle = `rgba(${V.surf.treadCol[0]},${V.surf.treadCol[1]},${V.surf.treadCol[2]},${V.surf.treadAlpha})`;
    V.gctx.beginPath();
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
        V.gctx.moveTo(projX(ax), projY(ay, elevAt(ax, ay)));
        V.gctx.lineTo(projX(bx), projY(by, elevAt(bx, by)));
      }
    }
    V.gctx.stroke();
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
    V.gctx.globalAlpha = (1 - k) * (rp.lava ? 0.5 : 0.45);
    if (rp.lava) {
      V.gctx.globalCompositeOperation = 'lighter';
      V.gctx.strokeStyle = 'rgb(255,150,60)';
    } else {
      V.gctx.strokeStyle = `rgb(${W_FOAM[0]},${W_FOAM[1]},${W_FOAM[2]})`;
    }
    V.gctx.lineWidth = 1;
    V.gctx.beginPath();
    V.gctx.ellipse(cx, cy, rad, Math.max(1, rad * V.T_CT), 0, 0, 6.283);
    V.gctx.stroke();
    V.gctx.globalCompositeOperation = 'source-over';
  }
  V.gctx.globalAlpha = 1;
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
      V.gctx.globalCompositeOperation = 'lighter';
      V.gctx.globalAlpha = k * fl;
      V.gctx.fillStyle = `rgb(${er},${eg},${eb})`;
      V.gctx.fillRect(sx, sy, 1, 1);
      if (fl > 0.93) {
        // brief twinkle pop
        V.gctx.fillRect(sx - 1, sy, 3, 1);
        V.gctx.fillRect(sx, sy - 1, 1, 3);
      }
      V.gctx.globalCompositeOperation = 'source-over';
    } else if (pd.glint) {
      // icy chip: bright specular twinkle
      const tw = Math.sin(pd.age * 38 + ph);
      V.gctx.globalCompositeOperation = 'lighter';
      V.gctx.globalAlpha = k * (0.35 + 0.65 * Math.max(0, tw));
      V.gctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      V.gctx.fillRect(sx, sy, 1, 1);
      V.gctx.globalCompositeOperation = 'source-over';
    } else {
      const psp = Math.hypot(pd.vx, pd.vy);
      V.gctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      if (psp > 75) {
        // fast particle: a short motion streak along its travel
        const len = Math.min(5, psp * 0.035);
        V.gctx.globalAlpha = k * 0.4;
        V.gctx.lineWidth = 1;
        V.gctx.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        V.gctx.beginPath();
        V.gctx.moveTo(sx, sy);
        V.gctx.lineTo(sx - (pd.vx / psp) * len, sy - (pd.vy / psp) * len * V.T_CT);
        V.gctx.stroke();
      } else {
        const r = Math.max(1, Math.round(pd.r * V.ZVR * (0.45 + k * 0.55))); // shrink as it fades
        V.gctx.globalAlpha = k * 0.6;
        V.gctx.fillRect(sx, sy, r, r);
        if (r >= 2) {
          // soft 1px surround
          V.gctx.globalAlpha = k * 0.18;
          V.gctx.fillRect(sx - 1, sy - 1, r + 2, r + 2);
        }
      }
    }
    if (litGlow > 0.02) {
      // warm light caught on the mote, additive over its base colour
      V.gctx.globalCompositeOperation = 'lighter';
      V.gctx.globalAlpha = Math.min(0.6, k * litGlow * 0.7);
      V.gctx.fillStyle = 'rgb(255,240,200)';
      V.gctx.fillRect(sx, sy, 1, 1);
      if (litGlow > 0.4) {
        V.gctx.globalAlpha = Math.min(0.35, k * litGlow * 0.4);
        V.gctx.fillRect(sx - 1, sy - 1, 3, 3);
      }
      V.gctx.globalCompositeOperation = 'source-over';
    }
  }
  V.gctx.globalAlpha = 1;
  // ── ENCOUNTER-ZONE LANDMARKS: every undiscovered (idle) zone shows a holo ground RING at its arena
  //    bounds + a tall pulsing BEACON at its centre, split by where you are. The RING shows only when
  //    down on the surface (a grounded form or on foot) -- it is a ground ellipse that would sit over
  //    the cloud deck in flight. The BEACON shows only during free flight (ship form, NOT arriving or
  //    taking off) so fights stay spottable from the air without cluttering the scripted descent/ascent.
  //    Neither shows on gas giants (no ground combat there). Sealed/cleared zones drop theirs (the live
  //    fight has the energy wall; a cleared site goes dark). (proto 3707-3768) ──
  const lmGround = !V.gasGiantMode && (V.onFoot || buggy.morphS <= 0.5);
  const lmFlight = !V.gasGiantMode && buggy.morphS > 0.5 && V.arrivalT == null && V.exitT == null;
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
      const rx = z.radius * V.ZVR,
        ry = z.radius * V.ZVR * V.T_CT;
      if (zx < -rx - 40 || zx > V.BW + rx + 40 || zy < -ry - 60 || zy > V.BH + ry + 60) continue;
      const pulse = 0.5 + 0.5 * Math.sin(V.nowT / 600 + (z.key % 7));
      V.gctx.save();
      if (lmGround) {
        // the holo bounds ring — the SHARED event ring. Solid where a deposit's is
        // dashed: an encounter boundary is watched, a deposit boundary is open.
        V.gctx.globalAlpha = 1;
        drawEventRing(V.gctx, z.x, z.y, z.radius, {
          rgb: '125,232,243',
          state: 'idle',
          pulse,
        });
      }
      if (lmFlight) {
        // the BEACON, now the shared drawNodeBeacon so every node reads the same from the air
        drawNodeBeacon(zx, zy, '125,232,243', pulse);
      }
      V.gctx.restore();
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
  if ((lmGround || lmFlight) && !V.gasGiantMode) {
    for (const M of mouthsNear(cam.x, cam.y, MOUTH_CELL, SEED, null, 2)) {
      if (!mouthSpotOk(M)) continue; // a mouth the ground rejected was never drawn
      const mdx = M.x - cam.x,
        mdy = M.y - cam.y;
      if (Math.hypot(mdx, mdy) > 1600) continue;
      const breathe = 0.5 + 0.5 * Math.sin(V.nowT / 1100 + ((M.ci * 3 + M.cj) % 5));
      // MARKER radius, not hole radius. mouthRadius(M) is the physical opening -- about
      // 39u, a fifth of a fight's ring -- so drawing the waypoint at it made the green ring
      // a tiny dot next to the cyan and amber ones, which reads as a different marker, not
      // the same format at a different colour (Mac: "same circle"). A waypoint is a
      // legibility object; it takes DEPOSIT_R like the seam so all three read at one scale.
      // The hole itself is still drawn at its true size by renderCaveMouths; this is only
      // the marker ring around it.
      const markR = 150; // = DEPOSIT_R, the seam's ring
      V.gctx.save();
      V.gctx.globalAlpha = 1;
      if (lmGround) {
        drawEventRing(V.gctx, M.x, M.y, markR, {
          rgb: '120,240,150', // green
          state: 'idle',
          pulse: breathe,
        });
      }
      if (lmFlight) {
        const [bx, by] = w2sG(M.x, M.y);
        drawNodeBeacon(bx, by, '120,240,150', breathe);
      }
      V.gctx.restore();
    }
  }

  if ((lmGround || lmFlight) && !V.gasGiantMode && depositMaterial) {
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
      if (V.extractor && V.depositNode && D.key === V.depositNode.key) continue;
      const dx0 = D.x - cam.x,
        dy0 = D.y - cam.y;
      if (Math.hypot(dx0, dy0) < 1600) {
        const breathe = 0.5 + 0.5 * Math.sin(V.nowT / 900); // slower than the encounter's /600
        V.gctx.save();
        V.gctx.globalAlpha = 1;
        if (lmGround) {
          drawEventRing(V.gctx, D.x, D.y, D.radius, {
            rgb: '247,179,77', // amber
            state: 'idle',
            pulse: breathe,
          });
        }
        if (lmFlight) {
          const [bx, by] = w2sG(D.x, D.y);
          drawNodeBeacon(bx, by, '247,179,77', breathe);
        }
        V.gctx.restore();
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
  drawExtractorCountdown();
  drawExtractorRing();
  drawExtractorSprite();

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
    t: V.nowT / 1000,
    gear: buggy.gearS,
    thrust: Math.min(1, spdR / 70), // mirror the editor's bench
    bank: buggy.bankS, // elevons deflect with the banking roll
  };
  // ── EVERY FORM WEARS THE LIVERY (2026-07-24, Mac: switching forms shows the
  //    default scheme) ──────────────────────────────────────────────────────
  // The livery landing only repointed the BUGGY build. The ship and walker
  // forms are built here, separately, and both still took RC -- so a claimed
  // machine wore its own coat on wheels and the issued ALLIANCE scheme the
  // moment it stood up or took off. One machine, one paint, in every form.
  const formPal = liveryFor(playerSpec);
  const liveFaces =
    buggy.morphS > 0.03
      ? buildShip(
          formPal,
          shipP,
          playerSpec ? playerSpec.body.ship.dims : undefined,
          playerSpec ? playerSpec.body.ship.topo : undefined,
        )
      : buggy.morph > 0.03
        ? buildWalker(
            formPal,
            {
              phase: buggy.walkPh,
              mov: Math.min(1, spdR / 30),
              m: buggy.morph,
              t: V.nowT / 1000,
              air: buggy.airAnim,
              fall: Math.max(0, Math.min(1, -buggy.vz / 18)),
              run: Math.max(0, Math.min(1, (spdR - 38) / 26)),
              // the weapon is EQUIPPED whenever the walker is up (carry stance / low ready); the
              // combo swing or the gun aim only layers on top (proto 3818-3822)
              ...(buggy.morph > 0.5 ? { weapon: V.playerWeapon } : {}),
              ...(V.playerWeapon === 'greatsword' && V.playerAtk ? { atk: V.playerAtk } : {}),
              ...(V.playerWeapon === 'heavybolt' && buggy.morph > 0.5
                ? { gun: V.playerGun || { aim: V.gunAim } }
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
  const bob = overWater ? BOB_AMP * Math.sin(V.nowT * BOB_SPD + buggy.x * 0.05) : 0;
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
  const liftPx = airH * V.T_HS * V.ZVR; // that height in screen px
  // BOOSTER LEAP: a live greatsword swing can rocket the whole rig up (atkLift). Only the sprite
  // rises — the shadow stays on the ground below — so the leap reads as height, not a teleport.
  // groundSY already carries the jump lift, so this is the ONLY term to fold (proto 4331-4335). ──
  const atkLiftPx = V.playerAtk && pSnap ? pSnap.atkLift * V.T_HS * V.ZVR : 0;
  const shK = 1 / (1 + (liftPx / V.T_HS) * 0.12); // shadow fades as the rover rises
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
    scale: ROVER_SCALE * V.ZVR,
    ox: sox,
    oy: soy,
    sunDir: SUN.dir,
    color: '#05070e',
  });
  const hz = Math.hypot(SUN.dir[0], SUN.dir[1]) || 1e-4;
  const tEl = Math.max(0.32, SUN.dir[2] / hz);
  // airborne: the shadow detaches toward anti-sun by the rover's height above the ground
  const offx = (-SUN.dir[0] / tEl) * airH * ROVER_SCALE;
  const offy = (-SUN.dir[1] / tEl) * airH * ROVER_SCALE * V.T_CT;
  // a submerged rover casts no shadow over water; over lava the shadow fades as it sinks in
  // (proto 3883-3886). Airborne over a liquid it still casts on the surface.
  let subM = 1;
  if (!buggy.air) {
    if (overWater) subM = 0;
    else if (buggy.lavaSink > 0.5) subM = Math.max(0, 1 - buggy.lavaSink / 9);
  }
  if (V.gasGiantMode) subM = 0; // gas giant: no ground/surface to cast a shadow onto
  const shA = 0.46 * Math.max(0.3, Math.min(1, tEl * 1.6)) * shK * subM;
  if (shA > 0.012) {
    // over water the shadow sits on the sea surface (WATER_LVL), not the submerged hull line;
    // on land/lava it is the ground footprint (proto 3890, 3899)
    const shGY = overWater ? projY(buggy.y, WATER_LVL) : shadowSY;
    V.gctx.globalAlpha = shA;
    depthClipDraw(
      shadowBuf,
      Math.round(sgx - sox + offx),
      Math.round(shGY + 1 - soy + offy),
      sbw,
      sbh,
      relY,
      shSurf,
    );
    V.gctx.globalAlpha = 1;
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
    V.gctx.save();
    V.gctx.globalCompositeOperation = 'lighter';
    depthClipDraw(flameBuf, Math.round(sgx - fox), Math.round(baseY - foy), fW, fH, relY, buggy.z);
    V.gctx.restore();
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
      const SCb = ROVER_SCALE * V.ZVR,
        STb = Math.sin(0.92);
      const poseB = { heading: buggy.heading, pitch: buggy.pitchOut, roll: buggy.rollOut };
      const lampScr = (m) => {
        const r = roverRotate(poseB, m[0], m[1], m[2]);
        return [sgx + r[0] * SCb, groundSY + (r[1] * V.T_CT - r[2] * STb) * SCb];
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
        V.gctx.save();
        V.gctx.globalCompositeOperation = 'lighter';
        // 1) wide soft penumbra cone
        const fL = grnd(reach, wF),
          fR = grnd(reach, -wF);
        let g = V.gctx.createLinearGradient(nMidX, nMidY, fMid[0], fMid[1]);
        g.addColorStop(0, 'rgba(255,238,196,' + (0.14 * I).toFixed(3) + ')');
        g.addColorStop(0.6, 'rgba(255,232,178,' + (0.07 * I).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,232,178,0)');
        V.gctx.fillStyle = g;
        V.gctx.beginPath();
        V.gctx.moveTo(nL[0], nL[1]);
        V.gctx.lineTo(fL[0], fL[1]);
        V.gctx.lineTo(fR[0], fR[1]);
        V.gctx.lineTo(nR[0], nR[1]);
        V.gctx.closePath();
        V.gctx.fill();
        // 2) brighter inner cone
        const iL = grnd(reach * 0.92, wF * 0.45),
          iR = grnd(reach * 0.92, -wF * 0.45);
        g = V.gctx.createLinearGradient(nMidX, nMidY, fMid[0], fMid[1]);
        g.addColorStop(0, 'rgba(255,244,206,' + (0.27 * I).toFixed(3) + ')');
        g.addColorStop(0.7, 'rgba(255,238,190,' + (0.09 * I).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,238,190,0)');
        V.gctx.fillStyle = g;
        V.gctx.beginPath();
        V.gctx.moveTo(nL[0], nL[1]);
        V.gctx.lineTo(iL[0], iL[1]);
        V.gctx.lineTo(iR[0], iR[1]);
        V.gctx.lineTo(nR[0], nR[1]);
        V.gctx.closePath();
        V.gctx.fill();
        // 3) hot pool where the beam actually lands (climbs walls, shrinks when blocked)
        const hr = Math.max(7, Math.min(22, reach * 0.34)) * blo;
        V.gctx.translate(hitScr[0], hitScr[1]);
        V.gctx.scale(1, V.T_CT);
        const hg = V.gctx.createRadialGradient(0, 0, 0, 0, 0, hr);
        hg.addColorStop(0, 'rgba(255,248,216,' + Math.min(0.75, 0.5 * I * conc).toFixed(3) + ')');
        hg.addColorStop(0.5, 'rgba(255,238,190,' + (0.16 * I * conc).toFixed(3) + ')');
        hg.addColorStop(1, 'rgba(255,238,190,0)');
        V.gctx.fillStyle = hg;
        V.gctx.beginPath();
        V.gctx.arc(0, 0, hr, 0, 6.283);
        V.gctx.fill();
        V.gctx.restore();
      }
    }
  }
  // ── voxel sprite ──
  // ── THE MORPH IS BUILT LIVE, EVERY FRAME ──────────────────────────────────
  // There was an atlas here: the body baked once per spec into a sprite sheet and
  // blitted whenever the machine sat near neutral, with the live render as the
  // fallback for deforming terrain. REMOVED 2026-07-23 (Mac: "if there is baking, I
  // want it removed for the morph"). It was built when the player body was ONE fixed
  // machine and a ~475ms bake amortised over a whole run; morphs are procedural and
  // swap in the field now, so every claim paid that stall again to serve a cache that
  // only ever answered on flat ground with the suspension settled. The live build was
  // always the correctness path -- pitch, roll and per-wheel suspension are continuous
  // and were never axes of the atlas -- so this deletes the cache, not the renderer.
  const mPitch = buggy.pitchOut * postureK + morphPitch + shipPitch;
  const mRoll = buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll;
  {
    // The buffer must CONTAIN the sprite before it is drawn into. At ROVER_SCALE this
    // never grows -- 200 rolled specs x three forms peak at 58.5 x 37.4 in a 96 x 84
    // buffer -- but the scale becomes ROVER_SCALE * ZVR in S2c, where the widest
    // procedural ship at the walker lens reaches 129.2 x 85.2 and would otherwise lose
    // its wingtips on some seeds, in one form, during one transient.
    // S2c: rasterise at the LIVE render scale with the squash and the ship's lean
    // baked in, so the sprite is BUILT at its final size and every pixel it writes is
    // a whole pixel of the world buffer. It used to rasterise at a fixed ROVER_SCALE
    // into a 96x84 buffer and then be resampled 96 -> 120 at blit time, which
    // duplicated some source pixels and dropped others -- and the pattern churned
    // frame to frame while the lens eased.
    const sqR = buggy.sq;
    const rScaleX = ROVER_SCALE * (1 - sqR * 0.5) * V.ZVR,
      rScaleY = ROVER_SCALE * (1 + sqR) * V.ZVR;
    ensureMorphBuffer(liveFaces, Math.max(rScaleX, rScaleY));
    renderRoverSprite(roverBuf, liveFaces, RC, {
      heading: buggy.heading,
      pitch: mPitch,
      roll: mRoll,
      susp: isWalker ? null : buggy.susp,
      scale: ROVER_SCALE * V.ZVR,
      scaleX: rScaleX,
      scaleY: rScaleY,
      tilt: isShip ? buggy.bankS * 0.22 : 0, // the lean is now BAKED, see the blit below
      sun: (SUN.az * 180) / Math.PI,
      bands: 4,
      anchorY: V.ROVER_ANCHOR,
    });
  }
  // ── ATTACK-REACH ring: the indicator tracks the LIVE combo step's reach (not the max, so an
  //    enemy 'inside the ring' won't whiff). The sword draws the full DQ ground ring; the cannon
  //    draws its firing LANE — a wedge down the barrel line (slugs only hit the narrow lane). Bright
  //    while firing, dim while moving; the 3 string pips sit at the south point. (proto 4122-4180) ──
  if (V.arena) {
    // the ring's model is shared with the cavern (src/space/combatRing.js): it tracks the
    // LIVE step's reach rather than the maximum, so an enemy "inside the ring" is never
    // whiffed at, and the bolt draws its firing LANE because a slug only hits what is ahead.
    const animI = V.comboActive ? comboAnim(V.PLAYER_COMBO, V.comboT) : null;
    stepRing(ringState, V.PLAYER_COMBO, animI, ENEMY_R, V.dtReal);
    drawRing(V.gctx, ringState, {
      cx: projX(buggy.x),
      cy: projY(buggy.y, elevAt(buggy.x, buggy.y)),
      zv: V.ZVR,
      tct: V.T_CT,
      heading: buggy.heading,
      weapon: V.playerWeapon,
      firing: V.comboActive,
    });
  }
  if (V.arena) {
    for (const e of enemies) {
      if (e.dead || e.kind !== 'melee' || e.slamT <= 0) continue;
      const grow = Math.max(0, Math.min(1, 1 - e.slamT / SLAM_TOTAL));
      const [mx, my] = w2sG(e.slamX, e.slamY);
      const wR = SLAM_R; // SLAM radius -- the larger telegraph (matches the hit check)
      const rx = wR * V.ZVR,
        ry = wR * V.ZVR * V.T_CT;
      V.gctx.save();
      V.gctx.globalAlpha = 0.2 + 0.4 * grow;
      V.gctx.fillStyle = '#ff3b30';
      V.gctx.beginPath();
      V.gctx.ellipse(mx, my, rx * grow, ry * grow, 0, 0, 6.283);
      V.gctx.fill();
      V.gctx.globalAlpha = 0.5 + 0.5 * grow;
      V.gctx.lineWidth = 2;
      V.gctx.strokeStyle = '#ff6a5a';
      V.gctx.beginPath();
      V.gctx.ellipse(mx, my, rx, ry, 0, 0, 6.283);
      V.gctx.stroke();
      V.gctx.restore();
    }
  }
  // enemies behind the player draw first (depth); the wall + front enemies come after (proto 4296-4298)
  if (V.arena) drawCombatEnemies(true);
  // ── whole-ship tilt: banking rotates the ENTIRE sprite into the turn (screen-space);
  //    the 3D roll dips the wings, this leans the whole machine (proto 4302-4321).
  //    BAKED AT RASTER TIME since S2c -- see the renderRoverSprite call above. Kept
  //    here because the flame/exhaust rig downstream still needs the angle. ──
  const shipTilt = isShip ? buggy.bankS * 0.22 : 0; // subtle lean
  // S2c: ONE-TO-ONE. The squash and the ship's lean are baked into the raster now, so
  // there is nothing left to scale or rotate at blit time. tiltBuf is gone with the
  // rotation -- a nearest rotation at an arbitrary angle gives irregular pixel shapes
  // whatever the scale, so the old comment claiming "the ship's own pixels do not move"
  // was only ever true of the margins.
  const blitBuf = roverBuf;
  const w2 = blitBuf.width,
    h2 = blitBuf.height;
  const destX = Math.round(sgx - blitBuf.width / 2);
  const destY = Math.round(groundSY - V.ROVER_ANCHOR - atkLiftPx);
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
    const SCl = ROVER_SCALE * V.ZVR,
      STl = Math.sin(0.92);
    const pose = {
      heading: buggy.heading,
      pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
      roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
    };
    const lampPos = (m) => {
      const r = roverRotate(pose, m[0], m[1], m[2]);
      return [sgx + r[0] * SCl, groundSY - atkLiftPx + (r[1] * V.T_CT - r[2] * STl) * SCl];
    };
    const hot = V.playerAtk && pSnap.bladeGlow > 0.3;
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
      bladeTrail[i].age += V.dtScene; // crawls under hitstop → the smear hangs
      if (bladeTrail[i].age > FADE) bladeTrail.splice(i, 1);
    }
    if (bladeTrail.length > 1) {
      V.gctx.save();
      for (let i = 0; i < bladeTrail.length - 1; i++) {
        const a = bladeTrail[i],
          b2 = bladeTrail[i + 1];
        const k = (1 - a.age / FADE) * Math.min(1, (a.g + b2.g) * 0.5);
        if (k <= 0.02) continue;
        V.gctx.globalAlpha = k * 0.34;
        V.gctx.fillStyle = '#7de8f3';
        V.gctx.beginPath();
        V.gctx.moveTo(a.bx, a.by);
        V.gctx.lineTo(a.tx, a.ty);
        V.gctx.lineTo(b2.tx, b2.ty);
        V.gctx.lineTo(b2.bx, b2.by);
        V.gctx.closePath();
        V.gctx.fill();
        if ((a.g + b2.g) * 0.5 > 0.95) {
          V.gctx.globalAlpha = k * 0.7;
          V.gctx.strokeStyle = '#f4ffff';
          V.gctx.lineWidth = 1.5;
          V.gctx.beginPath();
          V.gctx.moveTo(a.tx, a.ty);
          V.gctx.lineTo(b2.tx, b2.ty);
          V.gctx.stroke();
        }
      }
      V.gctx.restore();
    } else if (!hot && bladeTrail.length) bladeTrail.length = 0;
  }
  // ── HEAVY BOLT muzzle work: the projected bore anchors the muzzle flash + the lob's charge orb;
  //    the receiver anchors the shell eject; the bore mouth in WORLD (hbMuzzleW) is the slug / shell
  //    spawn. Snapshot-projected (pSnap) so an enemy build can't steal the anchor. (proto 4427-4471) ──
  if (V.playerWeapon === 'heavybolt' && isWalker && buggy.morph > 0.9 && pSnap) {
    const SCl = ROVER_SCALE * V.ZVR,
      STl = Math.sin(0.92);
    const pose = {
      heading: buggy.heading,
      pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
      roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
    };
    const lampPos = (m) => {
      const r = roverRotate(pose, m[0], m[1], m[2]);
      return [sgx + r[0] * SCl, groundSY - atkLiftPx + (r[1] * V.T_CT - r[2] * STl) * SCl];
    };
    const mz = lampPos(pSnap.muzzle);
    V.muzzleScreen = { mz, recv: lampPos(pSnap.gunRear) };
    const rM = roverRotate(pose, pSnap.muzzle[0], pSnap.muzzle[1], pSnap.muzzle[2]);
    V.hbMuzzleW = [
      buggy.x + rM[0] * ROVER_SCALE,
      buggy.y + rM[1] * ROVER_SCALE,
      Math.max(4, rM[2] * ROVER_SCALE),
    ];
    // muzzle flash: a hard white core in an amber bloom, hanging through its own short timer
    if (V.muzzleFlashT > 0) {
      const k = Math.min(1, V.muzzleFlashT / 0.08);
      const rad = 22 * (V.ZVR / 2.2) * (0.7 + 0.5 * k);
      const g2 = V.gctx.createRadialGradient(mz[0], mz[1], 0, mz[0], mz[1], rad);
      g2.addColorStop(0, 'rgba(255,248,224,' + (0.95 * k).toFixed(2) + ')');
      g2.addColorStop(0.35, 'rgba(255,186,96,' + (0.7 * k).toFixed(2) + ')');
      g2.addColorStop(1, 'rgba(255,140,40,0)');
      V.gctx.fillStyle = g2;
      V.gctx.beginPath();
      V.gctx.arc(mz[0], mz[1], rad, 0, 6.283);
      V.gctx.fill();
      V.muzzleFlashT -= V.dtReal;
    }
    // the lob's charge: an orb swelling at the bore through the raise
    if (V.playerGun && V.playerGun.lob && pSnap.gunGlow > 0.5) {
      const ck = Math.min(1, (pSnap.gunGlow - 0.5) / 1.0);
      const rad = 12 * (V.ZVR / 2.2) * (0.4 + ck);
      const g3 = V.gctx.createRadialGradient(mz[0], mz[1], 0, mz[0], mz[1], rad);
      g3.addColorStop(0, 'rgba(255,244,214,' + (0.85 * ck).toFixed(2) + ')');
      g3.addColorStop(1, 'rgba(255,156,64,0)');
      V.gctx.fillStyle = g3;
      V.gctx.beginPath();
      V.gctx.arc(mz[0], mz[1], rad, 0, 6.283);
      V.gctx.fill();
    }
  } else {
    V.muzzleScreen = null;
    V.hbMuzzleW = null;
  }
  // ── WALKER BOOSTER PLUMES: directional flame columns under the feet (primary lift) + the
  //    gauntlets, riding the live joints. Ascent thrust tapers with vz; a RETRO-BURN re-fires to
  //    brake hard landings; a swing's boost channel fires them too (the aerial cut); after cutoff
  //    the soles hold a fading heat glow. Same pose/lampPos as every emitter — folds atkLiftPx in.
  //    (proto 4478-4525) ──
  if (isWalker && pSnap) {
    const SCl = ROVER_SCALE * V.ZVR,
      STl = Math.sin(0.92);
    const pose = {
      heading: buggy.heading,
      pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
      roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
    };
    const lampPos = (m) => {
      const r = roverRotate(pose, m[0], m[1], m[2]);
      return [sgx + r[0] * SCl, groundSY - atkLiftPx + (r[1] * V.T_CT - r[2] * STl) * SCl];
    };
    const lampRelY = buggy.y - cam.y;
    const glow = (x, y, rad, rgb, a) => {
      if (a <= 0.012) return;
      if (occluded(x, y, lampRelY, gzr)) return; // hidden behind a nearer rim
      const g = V.gctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      V.gctx.fillStyle = g;
      V.gctx.beginPath();
      V.gctx.arc(x, y, rad, 0, 6.283);
      V.gctx.fill();
    };
    V.gctx.save();
    V.gctx.globalCompositeOperation = 'lighter';
    // ascent thrust tapers with vz; a RETRO-BURN re-fires to brake hard landings; a swing fires
    // them too (the aerial cut + the launched slam ride their own boosters, not a jump). The
    // landing-assist (physics) also fires the retro while easing a descent near the ground, so
    // the plume shows whenever the boosters are cushioning a landing (buggy + bot).
    const boost = buggy.air && buggy.vz > -4 ? Math.min(1, (buggy.vz + 6) / 18) : 0;
    const nearGround = liftPx < 22 * V.T_HS; // within the landing-assist height window
    const retroR = buggy.air && buggy.vz < -6 && nearGround ? Math.min(1, (-buggy.vz - 4) / 16) : 0;
    const atkFire = V.playerAtk ? Math.min(1.4, pSnap.atkBoost) : 0;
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
    V.gctx.restore();
  }
  // ── VEHICLE LAMPS: ship pilot light + wingtip navs, then the headlight halos + tail/brake glows,
  //    all on the same pose/lampPos/glow as every emitter. The ship jet-ribbon spawn already lives
  //    with the ribbon render above, so it's not repeated here. (proto 4530-4625) ──
  {
    const SCl = ROVER_SCALE * V.ZVR,
      STl = Math.sin(0.92);
    const pose = {
      heading: buggy.heading,
      pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
      roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
    };
    const lampPos = (m) => {
      const r = roverRotate(pose, m[0], m[1], m[2]);
      return [sgx + r[0] * SCl, groundSY - atkLiftPx + (r[1] * V.T_CT - r[2] * STl) * SCl];
    };
    const lampRelY = buggy.y - cam.y;
    const glow = (x, y, rad, rgb, a) => {
      if (a <= 0.012) return;
      if (occluded(x, y, lampRelY, gzr)) return; // hidden behind a nearer rim
      const g = V.gctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      V.gctx.fillStyle = g;
      V.gctx.beginPath();
      V.gctx.arc(x, y, rad, 0, 6.283);
      V.gctx.fill();
    };
    const faceVis = (n) => {
      const r = roverRotate(pose, n[0], n[1], n[2]);
      return Math.max(0, Math.min(1, (r[1] * V.T_CT + r[2] * STl) * 1.5 + 0.18));
    };
    const hlOn = Math.max(0, Math.min(1, (0.58 - SUN.day) / 0.58));
    V.gctx.save();
    V.gctx.globalCompositeOperation = 'lighter';
    // SHIP: the idle pilot light + wingtip navs (the burn is the world-anchored ribbon above)
    if (buggy.morphS > 0.7) {
      const tt = Math.min(1, Math.hypot(buggy.vx, buggy.vy) / 70);
      if (tt <= 0.04) {
        // idle pilot light: the main bell glows softly at hover (the engine reads ALIVE)
        const [pbx, pby] = lampPos(shipPose.nozzles[1]);
        glow(pbx, pby, 2.6, '255,160,75', 0.4 + 0.12 * Math.sin(V.nowT / 180));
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
    V.gctx.restore();
  }
  // night vignette: gently darken the edges as the sun goes down (proto 4632-4645)
  const nightVig = Math.max(0, 0.72 - SUN.day);
  if (nightVig > 0.01) {
    const vg = V.gctx.createRadialGradient(
      V.BW / 2,
      V.BH * 0.5,
      V.BH * 0.22,
      V.BW / 2,
      V.BH * 0.5,
      V.BH * 0.92,
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(2,3,8,${(nightVig * 0.6).toFixed(3)})`);
    V.gctx.fillStyle = vg;
    V.gctx.fillRect(0, 0, V.BW, V.BH);
  }
  // enemies in front of the player draw over the body (depth) (proto 4649)
  if (V.arena) drawCombatEnemies(false);
  // (the projectile/FX overlay braid moved to surfaceCombat.js: slice 4b.)
  drawCombatOverlays({
    groundSY,
    postureK,
    shipPitch,
    shipRoll,
    shipTilt,
    isShip,
    morphPitch,
    sgx,
    roverBuf,
  });
}

// (COMBAT ENEMIES draw -- drawEnemyActor + drawCombatEnemies -- moved to
// surfaceCombat.js: extraction slice 4a. The sim below is untouched.)

// (updateMorph, the flight/drive API, and shipFlightMotion moved to
// surfaceDrive.js: [[SurfaceView Arc]] V4. The sim's world-side calls bind
// across the seam through initSurfaceDrive below.)
// the toolbar weapon swap: greatsword <-> heavybolt. A mid-fight swap re-arms the string from the
// top so the new weapon's cycle starts clean. (proto 3543-3547)
function setPlayerWeapon(w) {
  if (V.playerWeapon === w) return;
  V.playerWeapon = w;
  V.PLAYER_COMBO = w === 'heavybolt' ? HEAVYBOLT_COMBO : GREATSWORD_COMBO;
  V.comboActive = false;
  V.comboT = 0;
}
// the SMASH button: requests the coup-de-grace, consumed next update if the meter is full
function requestSmash() {
  V.wantSmash = true;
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
  enemyDeath(panFromScreenX(projX(e.x), V.BW)); // every kill funnels here -> the death sound
  // the smash coup-de-grace passes charge=false -- it must not recharge the meter off its own kills
  if (charge) V.smashMeter = addSmash(V.smashMeter, SMASH_PER_KILL);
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
  // [[Cavern Prop Arc]] S1: both sprite atlases load at surface birth. They
  // used to load inside placeExtractor -- "first moment the machine can be
  // needed" -- which meant the MOUTHS never triggered a load at all, and the
  // parity page (which never deploys) captured every atlas feature as its
  // fallback, forever. Idempotent tried-guards make the extra call free.
  loadCavernAtlas();
  loadExtractorAtlas();
  const gas = biome === 'GAS';
  V.gasGiantMode = gas;
  // variant is a ramp-key string (harness) or a { key } variant object (the scene's BIOME_VARIANTS)
  const gasKey = typeof variant === 'string' ? variant : variant && variant.key;
  gasRamp = gas ? GAS_RAMPS[gasKey] || GAS_RAMPS.jovian : null;
  const feature = gas ? 'flat' : BIOME_FEATURE[biome] || 'craters';
  const amounts = {
    craterAmt: !gas && feature === 'craters' ? 1 : 0,
    barrenAmt: !gas && feature === 'peaks' ? 1 : 0,
    iceAmt: !gas && feature === 'ice' ? 1 : 0,
    lavaAmt: !gas && feature === 'lava' ? 1 : 0,
    tempAmt: !gas && feature === 'temperate' ? 1 : 0,
  };
  configure(amounts);
  // The ring is rebuilt per surface: which channels exist and how fine the cells are both
  // depend on the biome amounts configure() just set, so this cannot be hoisted above it.
  if (USE_FIELD_CACHE && !gas) {
    V.fieldGrid = createGrid();
    setFieldGrid(V.fieldGrid);
  } else {
    V.fieldGrid = null;
    setFieldGrid(null);
  }
  bakeInFlight = false; // any in-flight bake belongs to the previous surface
  configureAtmo(biome, variant);
  if (!gas && variant) {
    applyVariant(variant);
    V.surf = surfaceProfile(feature, variant);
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
    V.depositNode = null;
  }
  resetMorphState(); // seed the rover at the landing point (boot state) for this surface
  if (gas) {
    buggy.formS = 1;
    buggy.morphS = 1; // gas-giant flight is always the ship (arrival or not)
    // benign FX profile: no terrain means no dust/tracks/embers (amounts 0), but updateMorph still
    // reads surf each frame, so it must be a well-formed object (not the terrain-only null).
    V.surf = {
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
    V.camZ = buggy.z;
    cam.x = sx;
    cam.y = sy;
  }
  // Re-read the persistent player choice on every landing. This is a reset of
  // diagnostics and buffers, not a quality decision.
  _surfaceGraphics = getGraphicsSettings();
  RS = RS_OVERRIDE || surfaceResolutionScale(_surfaceGraphics.surfaceResolution);
  dtEMA = 16.7;
  renderEMA = 10;
  _lastRenderTime = 0;
  // A landing resets the buffers at the CURRENT world size (V.BW/V.BH are world
  // dims). renderSurface re-derives them from the canvas if the canvas moved.
  if (terBuf && V.BW && V.BH) sizeBuffers(V.BW, V.BH);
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
  return {
    inCombat: !!V.arena,
    hp: V.arenaPlayerHP,
    hpMax: V.arenaPlayerHPMax,
    shield: V.arenaPlayerShield,
    shieldMax: V.arenaPlayerShieldMax,
    smash: V.smashMeter,
    weapon: V.playerWeapon,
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
  V.onFoot = !flight && !!opts.onFoot;
  V.parkX = x;
  V.parkY = y;
  // the camera SNAP -- the whole point. Without it the follow easing needs ~30 frames to
  // arrive and the probe has already shot the frame.
  cam.x = x;
  cam.y = y;
}

export { __placeForCapture };
// exported for the headless containment gate, not for the runtime
export { morphBound, morphBufferSize };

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
  isGroundedWalker,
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
  hydratePlayerMorph,
  getPlayerMorph,
};
