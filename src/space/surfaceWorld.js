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
import { figurePalette, buildFigure } from '../ui/figure.js';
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
const FIG_RUN_SPEED = 32; // world-u/s at full stick (tunable feel)
const FIG_GAIT_RATE = 5.4; // rad/s of gait phase while walking
import { zonesNear, ZoneRuntime, confineToArena } from './encounterZones.js';
import { SUN, computeSun } from './terrainKernel.js';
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

// biome -> active terrain feature (the surface-view PLANETS mapping)
const BIOME_FEATURE = {
  LUNAR: 'craters',
  BARREN: 'peaks',
  ICE: 'ice',
  SCORCHED: 'lava',
  VERDANT: 'temperate',
};

// ── terrain constants (faithful) ──
const CCS = 150; // average crater spacing
const MCCS = 700; // mega-crater grid spacing (rare, far apart)
const GCCS = 1700; // giant-crater grid spacing -- very rare, very large impacts
const VCS = 1250, // volcano cell spacing (large, spread out)
  VPOOL = 0.4, // lava-lake radius as a fraction of the cone radius (broad, visible)
  VRIM = 0.48, // crater rim position as a fraction of the cone radius
  VAPRON = 1.5; // cone skirt extends to this * R, melting into the plains (0 height + 0 slope)
const RVF = 0.0016, // river noise frequency (low -> sparse, long meanders)
  RV_LAVA = 22, // half-width of the glowing lava surface
  RV_RIM = 30, // half-width to the raised levee crest (steep inner bank LAVA..RIM)
  RV_OUT = 52, // half-width to the outer foot of the levee
  RV_LVL = -5, // lava surface height: slightly recessed but clearly visible obliquely
  RV_BANK = 9; // levee crest height above the surrounding ground
const PEAK_H = 64, // mountain ranges rise up to ~this above the flatland
  PIT_D = 56; // pits / caverns drop up to ~this below
const WATER_LVL = -6, // sea level (z): terrain below this is underwater
  DRAFT = 3.4, // z units the rover sits below the surface when afloat
  WATER_FLOOR = WATER_LVL - DRAFT, // resting z of a floating rover (proto WATER_FLOOR)
  WATER_DRAG = 2.2, // horizontal drag while afloat (felt slowdown; proto 1042)
  BOB_AMP = 0.7, // gentle idle bob of a floating rover (z; proto 1040)
  BOB_SPD = 0.0022, // bob speed (proto 1041)
  T_PEAK = 80, // mountain-range height
  T_BASIN = 34; // hilly-basin depression depth
const RVF_T = 0.0013, // temperate river frequency (sparse meanders)
  RV_W = 15, // river channel half-width
  RV_BANKW = 20, // bank ramp width
  RV_DEPTH = 17; // channel cut depth (deep enough that lowland reaches dip below sea level)

// ── feature flags + shade side-channels (module state; set/written below) ──
let craterAmt = 0,
  barrenAmt = 0,
  iceAmt = 0,
  lavaAmt = 0,
  tempAmt = 0;
let _lastBE = 0;
let _riverLava = 0,
  _riverSpill = 0,
  _contElev = 0;

// ── noise + helpers (faithful) ──
function hash(x, y, s) {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + (s | 0) * 144124211;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  const a = hash(x0, y0, s),
    b = hash(x0 + 1, y0, s),
    c = hash(x0, y0 + 1, s),
    d = hash(x0 + 1, y0 + 1, s);
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}
function fbm(x, y, s) {
  return (
    vnoise(x, y, s) * 0.6 +
    vnoise(x * 2.1, y * 2.1, s + 9) * 0.3 +
    vnoise(x * 4.3, y * 4.3, s + 17) * 0.1
  );
}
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
// ridged noise: peaks (=1) along the v=0.5 contours -> connected ridgelines, valleys between
function ridged(x, y, s) {
  return 1 - Math.abs(vnoise(x, y, s) - 0.5) * 2;
}
function ihash(i, j, s) {
  let n = (i * 374761393 + j * 668265263 + s * 1442695041) | 0;
  n = (n ^ (n >>> 13)) | 0;
  n = (n * 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function ss(a, b, x) {
  let t = (x - a) / (b - a);
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return t * t * (3 - 2 * t);
}
function cellEdge(wx, wy, cs, s) {
  const u = wx / cs,
    v = wy / cs;
  const gx = Math.floor(u),
    gy = Math.floor(v);
  let f1 = 1e9,
    f2 = 1e9;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = gx + ox,
        cy = gy + oy;
      const hsh = ihash(cx, cy, s);
      const px = cx + hsh;
      const py = cy + ((hsh * 1.7 + 0.37) % 1); // second coord from the same hash (cheap)
      const dx = u - px,
        dy = v - py;
      const d = dx * dx + dy * dy;
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return (Math.sqrt(f2) - Math.sqrt(f1)) * cs;
}

// ── elevation fields (faithful) ──
function baseElev(wx, wy) {
  _lastBE = (fbm(wx * 0.012, wy * 0.012, 3) - 0.5) * 22;
  return _lastBE;
}
function craterField(wx, wy) {
  const ci = Math.floor(wx / CCS),
    cj = Math.floor(wy / CCS);
  // a crater reaches at most ~36u past its cell, so only pull in a neighbour cell
  // when the point is near that edge -- most points evaluate a single cell.
  const lx = wx - ci * CCS,
    ly = wy - cj * CCS;
  const i0 = lx < 40 ? ci - 1 : ci,
    i1 = lx > CCS - 40 ? ci + 1 : ci;
  const j0 = ly < 40 ? cj - 1 : cj,
    j1 = ly > CCS - 40 ? cj + 1 : cj;
  let z = 0;
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      if (ihash(i, j, 7) > 0.78) continue; // ~78% of cells hold a crater
      // one packed hash -> all crater params (cheap frac decorrelation)
      const a = ihash(i, j, 1);
      const cx = (i + 0.2 + 0.6 * a) * CCS;
      const cyj = a * 157.3;
      const cy = (j + 0.2 + 0.6 * (cyj - Math.floor(cyj))) * CCS;
      const rj = a * 71.7;
      const R = 20 + 30 * (rj - Math.floor(rj));
      const dx = wx - cx,
        dy = wy - cy;
      const d2 = dx * dx + dy * dy;
      const rr = R * 1.4;
      if (d2 > rr * rr) continue;
      // irregular (non-circular) rim: wobble the effective radius with angle, unique phase
      // per crater -> rugged craters instead of perfect circles.
      const ang = Math.atan2(dy, dx);
      const wob = 1 + 0.07 * Math.sin(ang * 3 + a * 19) + 0.035 * Math.sin(ang * 6 + a * 7);
      const u = Math.sqrt(d2) / (R * wob);
      const dj = a * 29.3;
      const depth = 5 + 11 * (dj - Math.floor(dj));
      const mj = a * 113.1;
      const rimH = 1.5 + 3 * (mj - Math.floor(mj));
      if (u < 1) z -= depth * (1 - u * u); // parabolic bowl
      const rd = u - 0.96;
      z += rimH * Math.exp(-rd * rd * 30); // raised rim ring
    }
  }
  return z;
}
function megaCraterField(wx, wy) {
  const ci = Math.floor(wx / MCCS),
    cj = Math.floor(wy / MCCS);
  const lx = wx - ci * MCCS,
    ly = wy - cj * MCCS;
  const REACH = 260; // wide enough that a giant bowl is fully evaluated everywhere
  const i0 = lx < REACH ? ci - 1 : ci,
    i1 = lx > MCCS - REACH ? ci + 1 : ci;
  const j0 = ly < REACH ? cj - 1 : cj,
    j1 = ly > MCCS - REACH ? cj + 1 : cj;
  let z = 0;
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      if (ihash(i, j, 23) > 0.18) continue; // ~18% of coarse cells hold a mega crater
      const a = ihash(i, j, 24);
      const cx = (i + 0.2 + 0.6 * a) * MCCS;
      const cyj = a * 157.3;
      const cy = (j + 0.2 + 0.6 * (cyj - Math.floor(cyj))) * MCCS;
      const rj = a * 71.7;
      const R = 90 + 100 * (rj - Math.floor(rj)); // 90-190
      const dx = wx - cx,
        dy = wy - cy;
      const d2 = dx * dx + dy * dy;
      const rr = R * 1.38;
      if (d2 > rr * rr) continue;
      const ang = Math.atan2(dy, dx);
      const wob = 1 + 0.07 * Math.sin(ang * 3 + a * 19) + 0.035 * Math.sin(ang * 5 + a * 7);
      const u = Math.sqrt(d2) / (R * wob);
      const dj = a * 29.3;
      const depth = 16 + 24 * (dj - Math.floor(dj)); // deep bowls (16-40)
      const mj = a * 113.1;
      const rimH = 3 + 5 * (mj - Math.floor(mj)); // bold raised rim
      if (u < 1) z -= depth * (1 - u * u);
      const rd = u - 0.97;
      z += rimH * Math.exp(-rd * rd * 22);
    }
  }
  return z;
}
function giantCraterField(wx, wy) {
  const ci = Math.floor(wx / GCCS),
    cj = Math.floor(wy / GCCS);
  const lx = wx - ci * GCCS,
    ly = wy - cj * GCCS;
  const REACH = 520;
  const i0 = lx < REACH ? ci - 1 : ci,
    i1 = lx > GCCS - REACH ? ci + 1 : ci;
  const j0 = ly < REACH ? cj - 1 : cj,
    j1 = ly > GCCS - REACH ? cj + 1 : cj;
  let z = 0;
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      if (ihash(i, j, 41) > 0.07) continue; // ~7% of coarse cells -> a rare giant crater
      const a = ihash(i, j, 42);
      const cx = (i + 0.2 + 0.6 * a) * GCCS;
      const cyj = a * 157.3;
      const cy = (j + 0.2 + 0.6 * (cyj - Math.floor(cyj))) * GCCS;
      const rj = a * 71.7;
      const R = 230 + 170 * (rj - Math.floor(rj)); // 230-400, far bigger than mega
      const dx = wx - cx,
        dy = wy - cy;
      const d2 = dx * dx + dy * dy;
      const rr = R * 1.34;
      if (d2 > rr * rr) continue;
      const ang = Math.atan2(dy, dx);
      const wob = 1 + 0.06 * Math.sin(ang * 3 + a * 19) + 0.03 * Math.sin(ang * 5 + a * 7);
      const u = Math.sqrt(d2) / (R * wob);
      const dj = a * 29.3;
      const depth = 34 + 30 * (dj - Math.floor(dj)); // very deep bowls (34-64)
      const mj = a * 113.1;
      const rimH = 5 + 7 * (mj - Math.floor(mj)); // tall raised rim
      if (u < 1) z -= depth * (1 - u * u);
      const rd = u - 0.97;
      z += rimH * Math.exp(-rd * rd * 18);
    }
  }
  return z;
}
function volcanoField(wx, wy) {
  const ci = Math.floor(wx / VCS),
    cj = Math.floor(wy / VCS);
  const lx = wx - ci * VCS,
    ly = wy - cj * VCS;
  const REACH = 560; // covers the widest cone apron (R * VAPRON)
  const i0 = lx < REACH ? ci - 1 : ci,
    i1 = lx > VCS - REACH ? ci + 1 : ci;
  const j0 = ly < REACH ? cj - 1 : cj,
    j1 = ly > VCS - REACH ? cj + 1 : cj;
  let z = 0;
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      if (ihash(i, j, 51) > 0.5) continue; // ~50% of cells hold a volcano
      const a = ihash(i, j, 52);
      const cx = (i + 0.25 + 0.5 * a) * VCS;
      const cyj = a * 157.3;
      const cy = (j + 0.25 + 0.5 * (cyj - Math.floor(cyj))) * VCS;
      const rj = a * 71.7;
      const R = 240 + 130 * (rj - Math.floor(rj)); // cone radius 240-370
      const maxR = R * VAPRON;
      const dx = wx - cx,
        dy = wy - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > maxR * maxR) continue;
      const ang = Math.atan2(dy, dx);
      const wob = 1 + 0.06 * Math.sin(ang * 3 + a * 19) + 0.03 * Math.sin(ang * 5 + a * 7);
      const u = Math.sqrt(d2) / (R * wob); // 0 centre .. 1 old base .. VAPRON apron edge
      if (u >= VAPRON) continue;
      const ph = a * 113.1;
      const peakH = 70 + 55 * (ph - Math.floor(ph)); // cones 70-125
      if (u >= VRIM) {
        // outer cone: a defined steep upper cone melting into a wide gentle apron skirt.
        // pow(1-s, 2.4) is steepest at the rim and flattens to 0 height + 0 slope at the
        // apron edge, so the foot of the volcano blends seamlessly into the plains.
        const s = (u - VRIM) / (VAPRON - VRIM); // 0 at rim, 1 at apron edge
        z += peakH * Math.pow(1 - s, 2.4);
      } else if (u >= VPOOL) {
        const lavaLevel = peakH - 25;
        const t = (u - VPOOL) / (VRIM - VPOOL); // 0 lake edge, 1 rim
        z += lavaLevel + (peakH - lavaLevel) * (t * t * (3 - 2 * t)); // thin inner lip
      } else {
        z += peakH - 25; // flat glowing lava lake
      }
    }
  }
  return z;
}
function riverField(wx, wy) {
  _riverLava = 0;
  _riverSpill = 0;
  const n = fbm(wx * RVF, wy * RVF, 91);
  const e = 7;
  const nx = (fbm((wx + e) * RVF, wy * RVF, 91) - n) / e;
  const ny = (fbm(wx * RVF, (wy + e) * RVF, 91) - n) / e;
  const g = Math.hypot(nx, ny) + 1e-6;
  const dist = Math.abs(n - 0.5) / g; // ~world-units distance to the river centreline
  if (dist > RV_OUT) return 0;
  if (dist < RV_LAVA) {
    _riverLava = 1 - 0.25 * (dist / RV_LAVA); // hot, a touch cooler toward the bank
    _riverSpill = 1;
    return RV_LVL; // flat glowing lava surface
  }
  if (dist < RV_RIM) {
    const t = (dist - RV_LAVA) / (RV_RIM - RV_LAVA); // 0 lava edge, 1 levee crest
    _riverSpill = 1 - t; // inner bank near the lava catches its light
    return RV_LVL + (RV_BANK - RV_LVL) * (t * t * (3 - 2 * t)); // steep inner bank
  }
  const t = (dist - RV_RIM) / (RV_OUT - RV_RIM); // 0 crest, 1 outer foot
  return RV_BANK * (1 - t * t * (3 - 2 * t)); // outer levee ramp, blends to ground (0 slope)
}
function barrenField(wx, wy) {
  // flat lands: the connective ground. mostly flat, gentle broad roll...
  let h = (fbm(wx * 0.0022, wy * 0.0022, 17) - 0.5) * 9;
  // ...broken up by mid-scale rugged ground so the whole surface has relief and detail, not
  // bare flats. Modest amplitude -> rocky broken terrain whose micro-slopes also pick up the
  // rock material, without returning to noise mush. Rides under the big coherent features.
  h += (vnoise(wx * 0.03, wy * 0.03, 41) - 0.5) * 8;
  h += (ridged(wx * 0.018, wy * 0.018, 43) - 0.45) * 7; // small hummocks / low ridges
  // region field (very low freq) -> features spaced out with flatland between.
  const reg = fbm(wx * 0.00085, wy * 0.00085, 83);
  // type within a feature zone: high -> mountain range, low -> pit/cavern. The mid band
  // is flatland buffer, so ranges and pits never collide (coherent transitions).
  const typ = vnoise(wx * 0.0012, wy * 0.0012, 91);

  // MOUNTAIN RANGES: rise out of the flatland where the zone is a feature and typ is high.
  const mtn = ss(0.52, 0.74, reg) * ss(0.5, 0.62, typ);
  if (mtn > 0) {
    const warp = (vnoise(wx * 0.0014, wy * 0.0014, 71) - 0.5) * 80;
    let r =
      ridged((wx + warp) * 0.0036, wy * 0.0036, 31) * 0.7 +
      ridged((wx + warp) * 0.0085, wy * 0.0085, 47) * 0.3;
    r = r * r; // sharpen ridgelines
    h += r * PEAK_H * mtn;
  }

  // PITS / CAVERNS: carve deep where the zone is a feature and typ is low. Steep walls,
  // flat-ish floor (sqrt profile). Land bridges keep flatland height across the gap.
  const pit = ss(0.52, 0.78, reg) * ss(0.5, 0.36, typ);
  if (pit > 0) {
    let prof = Math.sqrt(pit); // steep walls then a flat deep floor
    const bridge = ridged(wx * 0.0017 + 5.0, wy * 0.0017 - 3.0, 67);
    prof *= 1 - ss(0.8, 0.9, bridge); // narrow flatland spans across the pit
    h -= prof * PIT_D;
  }
  return h;
}
function iceBase(wx, wy) {
  // flat sheet + the occasional rare gentle hill (crack-free -- cheap, used for shadows)
  let h = (fbm(wx * 0.0016, wy * 0.0016, 23) - 0.5) * 4;
  h += ss(0.72, 0.96, fbm(wx * 0.001, wy * 0.001, 29)) * 20;
  return h;
}
function iceField(wx, wy) {
  // mostly-flat sheet whose surface is a shallow fracture network (the cracks ARE the sheet,
  // not caverns -- ICE launch is suppressed so the rover sticks across them).
  let h = iceBase(wx, wy);
  // thin primary cracks (narrow band + sharp profile) forming the cohesive plate network
  const pEdge = cellEdge(wx, wy, 240, 131);
  const major = 1 - ss(0, 5, pEdge);
  if (major > 0) h -= Math.pow(major, 0.7) * 14;
  // secondary cracks only DEEP INSIDE plates, not hugging the primary cracks -> they
  // subdivide plates instead of running parallel alongside the primary network.
  const interior = ss(20, 60, pEdge); // 0 near a primary crack, 1 in the plate interior
  const sub = (1 - ss(0, 4, cellEdge(wx, wy, 160, 149))) * interior;
  if (sub > 0) h -= Math.pow(sub, 0.7) * 7;
  return h;
}
function riverCarve(wx, wy, preH) {
  // meandering channel: the gradient-normalised iso-contour of a low-freq noise (as SCORCHED),
  // here a NEGATIVE carve. Only cut where the resulting bed sits below sea level, so the
  // channel is always water-filled (no dry trenches) and drains to the sea; on higher ground
  // the river simply peters out. preH is the temperate land height so far (excludes baseElev).
  const n = fbm(wx * RVF_T, wy * RVF_T, 211);
  const e = 7;
  const nx = (fbm((wx + e) * RVF_T, wy * RVF_T, 211) - n) / e;
  const ny = (fbm(wx * RVF_T, (wy + e) * RVF_T, 211) - n) / e;
  const g = Math.hypot(nx, ny) + 1e-6;
  const dist = Math.abs(n - 0.5) / g;
  if (dist > RV_W + RV_BANKW) return 0;
  const landH = _lastBE + preH; // full land height here (_lastBE = baseElev at this sample)
  // the channel is cut at FULL depth (bed below sea level => water) but its WIDTH pinches to
  // zero as the land rises to where a full cut would just reach the surface. So the river is
  // watered everywhere it exists and simply narrows to nothing on rising ground -- never a dry
  // trench. (RV_DEPTH past WATER_LVL is reached at landH = WATER_LVL + RV_DEPTH.)
  const watered = 1 - ss(WATER_LVL + RV_DEPTH - 12, WATER_LVL + RV_DEPTH, landH); // ss(-1,11)
  if (watered <= 0) return 0;
  const effW = RV_W * watered,
    effBank = RV_BANKW * watered;
  if (dist > effW + effBank) return 0;
  if (dist < effW) return -RV_DEPTH; // flat channel bed, below sea level
  const t = (dist - effW) / (effBank + 1e-6); // 0 bed edge, 1 outer bank foot
  return -RV_DEPTH * (1 - t * t * (3 - 2 * t)); // bank rises back to ground (0 slope at foot)
}
function temperateField(wx, wy) {
  // continental macro (very low freq): land above sea, broad ocean basins below.
  const cont = fbm(wx * 0.0006, wy * 0.0006, 53);
  const contElev = (cont - 0.375) * 76; // >0 land (most of the map); <0 the rarer seas
  _contElev = contElev; // stashed so the render can tell open ocean (macro-low) from inland water
  let h = contElev;
  // gentle rolling plains + rounded hills on the land (no harsh micro-noise: temperate is
  // eroded and vegetated, not rugged like BARREN).
  h += (fbm(wx * 0.0022, wy * 0.0022, 17) - 0.5) * 11; // broad roll
  h += (vnoise(wx * 0.012, wy * 0.012, 41) - 0.5) * 6; // rolling hills
  // region + type fields (as BARREN): features spaced out, type picks range vs basin.
  const reg = fbm(wx * 0.00085, wy * 0.00085, 83);
  const typ = vnoise(wx * 0.0012, wy * 0.0012, 91);
  // MOUNTAIN RANGES: ROUNDED, eroded (gentler than BARREN's r*r sharpening).
  const mtn = ss(0.54, 0.76, reg) * ss(0.52, 0.64, typ);
  if (mtn > 0) {
    const warp = (vnoise(wx * 0.0014, wy * 0.0014, 71) - 0.5) * 70;
    let r =
      ridged((wx + warp) * 0.0034, wy * 0.0034, 31) * 0.7 +
      ridged((wx + warp) * 0.008, wy * 0.008, 47) * 0.3;
    r = r * (0.45 + 0.55 * r); // mild peak rounding (vs BARREN r*r)
    h += r * T_PEAK * mtn;
  }
  // HILLY BASINS: broad gentle depressions with rolling hills inside (not steep pits). The
  // lowest dip below sea level -> lakes / ponds.
  const basin = ss(0.52, 0.78, reg) * ss(0.48, 0.34, typ);
  if (basin > 0) {
    h -= basin * T_BASIN; // gentle bowl
    h += (vnoise(wx * 0.006, wy * 0.006, 67) - 0.5) * 15 * basin; // rolling hills within
  }
  h += riverCarve(wx, wy, h); // river valleys (gated to where the bed stays below sea level)
  return h;
}

// ── composite height ──
function elevAt(wx, wy) {
  let z = baseElev(wx, wy);
  if (barrenAmt > 0) z += barrenField(wx, wy) * barrenAmt;
  if (iceAmt > 0) z += iceField(wx, wy) * iceAmt;
  if (craterAmt > 0)
    z += (craterField(wx, wy) + megaCraterField(wx, wy) + giantCraterField(wx, wy)) * craterAmt;
  if (lavaAmt > 0) z += volcanoField(wx, wy) + riverField(wx, wy);
  if (tempAmt > 0) z += temperateField(wx, wy);
  return z;
}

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

const ROCK = [96, 92, 98],
  ROCK_LO = 0.28, // slope where rock starts (flats below this stay dust)
  ROCK_HI = 0.85; // slope at which faces are full rock
let W_SHALLOW = [76, 138, 138], // muted teal shallows (recede vs land)
  W_DEEP = [20, 54, 92], // deep blue
  W_FOAM = [202, 226, 228], // shoreline foam
  SAND = [194, 176, 134]; // ocean beach / shallow seabed
let GRASS = [58, 110, 40], // temperate grass base
  DIRT = [106, 80, 52], // temperate dirtland base
  LAVA_BASE = [40, 12, 8], // lava crust (coolest)
  LAVA_HOT = [255, 162, 53]; // lava peak (hottest)
let pRamp = null; // active albedo ramp ([r,g,b] x6)
const SURF_SPD = 0.0016,
  SURF_KX = 0.02,
  SURF_KY = 0.028;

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
let camZ = 0; // eased to the rover's ground height by updateMorph
let camVert = 0; // camera vertical: landing bob + speed rumble, set by updateMorph
let arrivalT = null; // ship-arrival descent timer (s); null when not arriving (spawn-from-orbit)
let exitT = null; // surface-exit ascent timer (s); null when not taking off (inverse of arrivalT)
let arrivalAtmo = true; // false on airless bodies (moons): no cloud/haze deck during the descent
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
const ZONE_CELL = 320; // world units per zone cell (proto 484)
const zoneRt = new ZoneRuntime(); // tracks zones idle/sealed/cleared — one fight sealed at a time
const zoneWalkCache = new Map(); // zone key -> fightable-terrain verdict; terrain is static within a surface, cleared on surface change
const enemies = []; // the live wave { x,y,vx,vy,z,vz,heading,walkPh,hp,hitT,dead,deadT,kind,... }
const ENEMY_HP = 60; // proto 488
// ── MELEE SLAM (booster-slam = greatsword seq 2): timing pulled from the combo so the enemy's
//    rocket-up-and-crash plays at the weapon's natural speed (proto 625-632) ──
const _slamStep = GREATSWORD_COMBO.steps[2];
const SLAM_DUR = _slamStep.dur,
  SLAM_STRIKE = _slamStep.strikeAt,
  SLAM_LEAD = 0.7, // slow telegraph (rooted, circle growing) before the rocket-up
  SLAM_R = 30; // circle / hit radius in world units
const SLAM_ROCKET = SLAM_STRIKE * SLAM_DUR,
  SLAM_TOTAL = SLAM_LEAD + SLAM_ROCKET, // wind-up total: slamT starts here, crash at 0
  SLAM_REC = (1 - SLAM_STRIKE) * SLAM_DUR; // crash-through + settle
let arenaPlayerHP = 100; // player survivability inside a sealed fight (drained by enemy bites)
let defeatT = 0; // > 0 while DOWNED (HP hit 0): counts down, freezes the fight, then releases
let defeatFlash = 0; // the red knockout screen wash
let playerHitFlash = 0; // get-hit: a sharp red edge-vignette pulse the moment a hit lands
// ── player STOP-TO-ATTACK state: the greatsword combo string runs only while stopped with an
//    enemy in reach (the heavy-bolt weapon + the coup-de-grace land in the next sub-slices). ──
let playerWeapon = 'greatsword'; // 'greatsword' | 'heavybolt' — the toolbar swap (setPlayerWeapon)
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
const bladeTrail = []; // greatsword blade-smear ribbon (screen-space): { tx, ty, bx, by, g, age }
const impactFlashes = []; // hot pops where a round lands (world-space): { x, y, z, age, life }
const eventMarkers = []; // glowing-tip telegraph beacons (world-space): { x, y, color, age, life, peakH }
// spawn a glowing-tip beacon at a world point — signals a combat event (an incoming telegraph attack)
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
let ringR = 0; // the attack-indicator ring's eased reach (tracks the LIVE combo step)
let ringArc = 0.35; // the bolt firing-lane's eased half-angle
// ── SUN: one source of truth (now in terrainKernel.js). time-of-day drives the lighting ──
const tod = 0.32; // 0 = dawn, 0.5 = noon, 1 = dusk; passed to computeSun(tod)
// SUN + computeSun moved to ./terrainKernel.js (shared with the off-thread terrain worker).

// ── project a world point (wx,wy,wz) to frame space ──

function mixc(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function surfPhase(wx, wy) {
  return 0.5 + 0.5 * Math.sin(wx * SURF_KX + wy * SURF_KY - nowT * SURF_SPD);
}

// ── render-support fields (deterministic) ──
let _lavaSpill = 0;
function lavaHeat(wx, wy) {
  _lavaSpill = 0;
  const ci = Math.floor(wx / VCS),
    cj = Math.floor(wy / VCS);
  const lx = wx - ci * VCS,
    ly = wy - cj * VCS;
  const REACH = 380;
  const i0 = lx < REACH ? ci - 1 : ci,
    i1 = lx > VCS - REACH ? ci + 1 : ci;
  const j0 = ly < REACH ? cj - 1 : cj,
    j1 = ly > VCS - REACH ? cj + 1 : cj;
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      if (ihash(i, j, 51) > 0.5) continue;
      const a = ihash(i, j, 52);
      const cx = (i + 0.25 + 0.5 * a) * VCS;
      const cyj = a * 157.3;
      const cy = (j + 0.25 + 0.5 * (cyj - Math.floor(cyj))) * VCS;
      const rj = a * 71.7;
      const R = 240 + 130 * (rj - Math.floor(rj));
      const rimR = R * (VRIM + 0.12); // only the crater glows / lights now
      const dx = wx - cx,
        dy = wy - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > rimR * rimR) continue;
      const ang = Math.atan2(dy, dx);
      const wob = 1 + 0.06 * Math.sin(ang * 3 + a * 19) + 0.03 * Math.sin(ang * 5 + a * 7);
      const u = Math.sqrt(d2) / (R * wob);
      const lakeHalo = 1 - ss(VPOOL, VRIM + 0.08, u); // lake lights its inner rim/lip
      if (u < VPOOL) {
        _lavaSpill = 1;
        const e = u / VPOOL; // 0 centre .. 1 lake edge
        return 1 - e * e; // hot lake centre
      }
      if (lakeHalo > 0) _lavaSpill = lakeHalo;
      return 0;
    }
  }
  return 0;
}

function roverGroundH(wx, wy) {
  let z = baseElev(wx, wy);
  if (barrenAmt > 0) z += barrenField(wx, wy) * barrenAmt;
  if (iceAmt > 0) z += iceBase(wx, wy) * iceAmt;
  if (craterAmt > 0)
    z += (craterField(wx, wy) + megaCraterField(wx, wy) + giantCraterField(wx, wy)) * craterAmt;
  if (lavaAmt > 0) z += volcanoField(wx, wy) + riverField(wx, wy);
  if (tempAmt > 0) z += temperateField(wx, wy);
  return z;
}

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
// Adaptive terrain render-scale (1/RS-res voxel pass, upscaled). Ported from the
// prototype: pinned at RS_BASE on capable hardware (the tuned look), steps coarser
// only under SUSTAINED load and returns toward baseline once there's clear
// headroom. The wide dead band + cooldown keep capable devices at RS_BASE so the
// look is unchanged there; only a struggling device coarsens.
const RS_BASE = 2,
  RS_MAX = 5;
let RS = RS_BASE;
let dtEMA = 16.7, // smoothed wall-clock frame interval (ms) → detects dropped frames
  renderEMA = 10, // smoothed render() cost (ms, not vsync-capped) → detects headroom
  qCooldown = 120; // frames before the quality controller may act (let the EMAs settle)
let _lastRenderTime = 0; // wall-clock of the previous renderSurface call (for the dt EMA)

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
// pixel-identical. off by default -> zero cost (one branch check). a saved golden is NOT
// reproducible (idle camera drift + the nowT lava/foam clock + the render-scale governor all
// move a running frame), so this in-frame differential is the practical losslessness gate.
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
function renderTerrain() {
  const TBW = terBuf.width,
    TBH = terBuf.height;
  const ramp = pRamp;
  const dir = SUN.dir,
    day = SUN.day;
  const w = 1 - day;
  const ltR = 1 + 0.2 * w,
    ltG = 1 - 0.03 * w,
    ltB = 1 - 0.34 * w;
  const shR = 0.88,
    shG = 0.93,
    shB = 1.12;
  const horiz = Math.hypot(dir[0], dir[1]) || 1e-4;
  const sux = dir[0] / horiz,
    suy = dir[1] / horiz;
  const tanEl = dir[2] / horiz;
  const flat = dir[2]; // diffuse on flat ground (relief reference)
  const bright = 0.6 + 0.4 * day; // overall brightness: dusk dimmer
  // distance haze: the terrain's own mid-tone, lit by the current time of day and
  // nudged toward the atmosphere colour. The receding landscape fogs into this so the
  // world fills the whole screen -- no sky, no horizon line.
  const midC = ramp[3];
  const htl = 0.55;
  const HZ = mixc(
    [
      (midC[0] * (shR + (ltR - shR) * htl) * bright) | 0,
      (midC[1] * (shG + (ltG - shG) * htl) * bright) | 0,
      (midC[2] * (shB + (ltB - shB) * htl) * bright) | 0,
    ],
    SUN.skyCol,
    0.4,
  );
  // far/haze base fill (opaque): R=HZ0,G=HZ1,B=HZ2,A=255 packed little-endian into the Uint32 view
  terData32.fill(((255 << 24) | (HZ[2] << 16) | (HZ[1] << 8) | HZ[0]) >>> 0);
  depthBuf.fill(-1e9); // sky/far: never occludes the rover
  heightBuf.fill(-1e9);
  const HORs = HORIZON / RS,
    CTs = (T_CT / RS) * ZV,
    HS = (T_HS / RS) * ZV;
  const NEARr = (BH - HORIZON) / (T_CT * ZV) + 14;
  const FARr = -HORIZON / (T_CT * ZV) - 120 / ZV;
  const FOGINV = 1 / -FARr;
  const e = 2.2;
  for (let sx = 0; sx < TBW; sx++) {
    const wx = cam.x + camShX + ((sx - TBW / 2) * RS) / ZV;
    let yhigh = TBH;
    let step = 2.0;
    let prevWz = elevAt(wx, cam.y + NEARr + step);
    let lastShf = 1,
      shTick = true; // march on alternate depth steps, reuse between (depth coherence)
    for (let relY = NEARr; relY > FARr && yhigh > 0; relY -= step) {
      const wy = cam.y + relY;
      const rvH = lavaAmt > 0 ? riverField(wx, wy) : 0;
      const rvLava = _riverLava; // capture now; dzx's elevAt call clobbers the scratch vars
      const rvSpill = _riverSpill;
      const baseZ =
        baseElev(wx, wy) +
        (barrenAmt > 0 ? barrenField(wx, wy) * barrenAmt : 0) +
        (iceAmt > 0 ? iceField(wx, wy) * iceAmt : 0) +
        (lavaAmt > 0 ? volcanoField(wx, wy) : 0) +
        (tempAmt > 0 ? temperateField(wx, wy) : 0) +
        rvH;
      const cv =
        craterAmt > 0
          ? craterField(wx, wy) + megaCraterField(wx, wy) + giantCraterField(wx, wy)
          : 0;
      const cvEff = cv * craterAmt; // crater contribution: negative in bowls, + on rims
      const wz = baseZ + cvEff;
      // TEMPERATE water: below sea level the visible surface is the flat water plane, not the
      // terrain (which becomes the lake/sea bed driving the water's depth colour).
      const underwater = tempAmt > 0 && wz < WATER_LVL;
      const surfH = underwater ? WATER_LVL : wz;
      let sY = (HORs + relY * CTs - (surfH - camZ - camVert) * HS) | 0;
      if (sY < yhigh) {
        const dzx = (elevAt(wx + e, wy) - wz) / e;
        const dzy = (prevWz - wz) / step;
        const nl = Math.hypot(dzx, dzy, 1);
        let diff = (-dzx * dir[0] - dzy * dir[1] + dir[2]) / nl;
        if (diff < 0) diff = 0;
        let shf = 1;
        if (tanEl < 2.2) {
          if (shTick) {
            let md = 4;
            for (let k = 0; k < 3; k++) {
              if (roverGroundH(wx + sux * md, wy + suy * md) > wz + tanEl * md + 0.8) {
                shf = 0.4;
                break;
              }
              md += 7 + k * 7;
            }
            lastShf = shf;
          } else {
            shf = lastShf;
          }
          shTick = !shTick;
        }
        let lum = (0.52 + (diff - flat) * 2.0) * shf;
        if (shf < 1 && lum > 0.28) lum = 0.28;
        if (lum < 0) lum = 0;
        if (lum > 1) lum = 1;
        let bi = (lum * 5.99) | 0;
        if (bi > 5) bi = 5;
        const c = ramp[bi];
        let cr = c[0],
          cg = c[1],
          cb = c[2];
        // slope-based rock vs dust: steep BARREN faces read as exposed rock; flats dusty.
        let rockW = 0,
          texC = 1,
          warp = 0;
        if (barrenAmt > 0) {
          rockW = ss(ROCK_LO, ROCK_HI, Math.hypot(dzx, dzy));
          if (rockW > 0) {
            cr += (ROCK[0] - cr) * rockW;
            cg += (ROCK[1] - cg) * rockW;
            cb += (ROCK[2] - cb) * rockW;
            // per-column rock detail (constant down the span): grain + fractures
            const grain =
              vnoise(wx * 0.13, wy * 0.13, 87) * 0.6 + vnoise(wx * 0.33, wy * 0.33, 89) * 0.4;
            const ck = ridged(wx * 0.045 + 2.0, wy * 0.045 - 1.0, 99);
            const fissure = ck > 0.85 ? (ck - 0.85) / 0.15 : 0;
            texC = 0.9 + (grain - 0.5) * 0.16 - fissure * 0.46;
            warp = (vnoise(wx * 0.012, wy * 0.012, 95) - 0.5) * 11; // bed tilt/wave
          }
        }
        // ── ICE material: frost / clear-ice mottle + a glossy sparkling sheen ──
        let iceSpec = 0;
        if (iceAmt > 0) {
          const frost = vnoise(wx * 0.06, wy * 0.06, 61);
          const fw = (frost - 0.45) * 0.24;
          if (fw > 0) {
            // frostier patches: whiter
            cr += (250 - cr) * fw;
            cg += (251 - cg) * fw;
            cb += (255 - cb) * fw;
          } else {
            // clearer ice: slightly deeper / bluer
            cr += fw * 16;
            cg += fw * 9;
          }
          // glossy sheen: bright where lit, glinting on frost crystals (sparkle noise).
          // Fades out with distance: at the far horizon each pixel spans many world units, so
          // the high-freq sparkle would alias and flicker -- wash it into the distance.
          const sparkle = 0.5 + 0.5 * vnoise(wx * 0.18, wy * 0.18, 63);
          const sheenFade = relY > 0 ? 1 : Math.max(0, 1 + relY / 70);
          iceSpec = Math.pow(diff, 3) * 60 * sparkle * shf * sheenFade;
        }
        // ── SCORCHED: molten lava glow (lakes + flows) and fissured basalt plains ──
        let lavaG = 0,
          lavaSpill = 0;
        if (lavaAmt > 0) {
          lavaG = lavaHeat(wx, wy); // crater lake
          lavaSpill = _lavaSpill;
          if (rvLava > lavaG) lavaG = rvLava; // river-bottom lava
          if (rvSpill > lavaSpill) lavaSpill = rvSpill;
          if (lavaG > 0) {
            // crusting: dark basalt skin drifts across the molten lava, brightest in the gaps
            const crust = vnoise(wx * 0.05 + nowT * 0.00004, wy * 0.05, 71);
            lavaG *= 0.66 + 0.34 * ss(0.35, 0.75, crust + lavaG * 0.4);
          } else {
            // basalt plate texture (rough dark rock)
            const rock = vnoise(wx * 0.05, wy * 0.05, 81) - 0.5;
            cr += rock * 12;
            cg += rock * 9;
            cb += rock * 7;
            // fissure network on flat ground only: thin cracks where molten rock glows
            // through from below (visual only -- thin seams are not a sink hazard).
            const slope = Math.hypot(dzx, dzy);
            const flat = 1 - ss(0.3, 0.8, slope);
            if (flat > 0.05) {
              const crack = 1 - ss(0, 6, cellEdge(wx, wy, 170, 137));
              const seam = ss(0.5, 0.92, crack); // only the inner crack is molten
              if (seam > 0) {
                const flick = 0.6 + 0.4 * vnoise(wx * 0.1, wy * 0.1 + nowT * 0.0002, 73);
                lavaG = seam * flat * 0.7 * flick;
              }
              // charred crust ring darkens the rock just beside each fissure
              const edge = ss(0.12, 0.5, crack) * (1 - seam) * flat;
              cr -= edge * 14;
              cg -= edge * 11;
              cb -= edge * 9;
              // the fissure also casts a faint warm light onto the surrounding basalt
              if (crack > 0.12) lavaSpill = Math.max(lavaSpill, ss(0.12, 0.9, crack) * flat * 0.6);
            }
          }
        }
        // ── TEMPERATE land material: grasslands vs dirtlands ──
        if (tempAmt > 0 && !underwater) {
          const slope = Math.hypot(dzx, dzy);
          // grass thins on steep faces (exposed dirt), in drier regions, and high on peaks;
          // it is lushest on gentle, moist, low ground.
          const grassSlope = 1 - ss(0.42, 0.92, slope);
          const moist = ss(0.34, 0.66, fbm(wx * 0.0008, wy * 0.0008, 113)); // grassland regions
          const elevF = 1 - ss(44, 98, wz);
          let grassW = grassSlope * (0.25 + 0.75 * moist) * elevF;
          if (grassW > 1) grassW = 1;
          if (grassW > 0) {
            const gv = vnoise(wx * 0.02, wy * 0.02, 117) - 0.5; // broad green variation
            const clump = vnoise(wx * 0.07, wy * 0.07, 119) - 0.5; // finer grass clumping
            cr += (GRASS[0] + gv * 24 + clump * 13 - cr) * grassW;
            cg += (GRASS[1] + gv * 30 + clump * 16 - cg) * grassW;
            cb += (GRASS[2] + gv * 16 + clump * 8 - cb) * grassW;
          }
          // dirtlands: dry / steep / high ground pulls toward a soil brown, distinct from grass
          const dirtW = (1 - grassW) * (0.5 + 0.5 * (1 - moist));
          if (dirtW > 0) {
            const dv = vnoise(wx * 0.05, wy * 0.05, 121) - 0.5;
            cr += (DIRT[0] + dv * 22 - cr) * dirtW * 0.5;
            cg += (DIRT[1] + dv * 16 - cg) * dirtW * 0.5;
            cb += (DIRT[2] + dv * 12 - cb) * dirtW * 0.5;
          }
          // shore treatment: OCEANS (coastal lowland, _contElev near/below the macro sea) get
          // a sand beach leading into the water; inland lakes/ponds/rivers get only a thin
          // damp line, no sand.
          const aboveW = wz - WATER_LVL;
          if (_contElev < WATER_LVL + 10) {
            const beach = 1 - ss(0, 11, aboveW); // sand band on the coastal approach
            if (beach > 0) {
              const sv = vnoise(wx * 0.05, wy * 0.05, 131) - 0.5;
              cr += (SAND[0] + sv * 16 - cr) * beach * 0.85;
              cg += (SAND[1] + sv * 14 - cg) * beach * 0.85;
              cb += (SAND[2] + sv * 10 - cb) * beach * 0.85;
            }
            // surf wash: a THIN foam lip that runs up the sand and back -- just the moving
            // wave edge, no broad wet-darkening (that pulsed a wide band of beach).
            const lipPos = 0.5 + 1.7 * surfPhase(wx, wy); // wave edge height on the beach
            const fd = Math.abs(aboveW - lipPos);
            if (fd < 0.8) {
              const ft = vnoise(wx * 0.4, wy * 0.46, 23);
              const lip = (1 - fd / 0.8) * (0.45 + 0.4 * ft);
              cr += (W_FOAM[0] - cr) * lip * 0.6;
              cg += (W_FOAM[1] - cg) * lip * 0.6;
              cb += (W_FOAM[2] - cb) * lip * 0.6;
            }
          } else {
            const damp = 1 - ss(0, 4, aboveW); // wet edge only, no sand
            if (damp > 0) {
              cr += (94 - cr) * damp * 0.4;
              cg += (88 - cg) * damp * 0.4;
              cb += (72 - cb) * damp * 0.4;
            }
          }
        }
        const litness = shf < 1 ? 0 : diff;
        const tr = (shR + (ltR - shR) * litness) * bright;
        const tg = (shG + (ltG - shG) * litness) * bright;
        const tb = (shB + (ltB - shB) * litness) * bright;
        // crater-bowl ambient occlusion: bowl interiors lose sky light with depth, rims
        // catch a faint extra highlight -- reads as genuine depth, not just slope shading.
        let ao = 1;
        if (cvEff < 0) ao = 0.62 + 0.38 * Math.max(0, 1 + cvEff * 0.05);
        else if (cvEff > 0.6) ao = Math.min(1.06, 1 + cvEff * 0.012);
        let fogT = 0;
        if (relY < 0) {
          fogT = -relY * FOGINV;
          if (fogT > 1) fogT = 1;
          fogT *= 0.9;
        }
        if (sY < 0) sY = 0;
        if (rockW > 0.4 && yhigh - sY > 5) {
          // ROCK FACE (tall, clearly rock): band the span by real height into sedimentary
          // beds, each its own shade -> true vertical strata on cliffs/canyon walls.
          const invHS = 1 / HS;
          const BED = 0.12; // ~8 world units per bed
          let yy = sY;
          while (yy < yhigh) {
            const bed = Math.floor((wz - (yy - sY) * invHS + warp) * BED);
            // next bed boundary (height decreases down the face) computed directly
            let ye = Math.ceil(sY + (wz + warp - bed / BED) * HS);
            if (ye <= yy) ye = yy + 1;
            if (ye > yhigh) ye = yhigh;
            const ls = ihash(bed, 7, 95); // per-bed shade [0,1]
            const tm = 1 + (texC * (0.76 + ls * 0.4) - 1) * rockW;
            const hue = (ls - 0.5) * 13 * rockW; // faint per-bed mineral shift
            let R = (cr * tm + hue) * tr * ao,
              G = cg * tm * tg * ao,
              B = (cb * tm - hue) * tb * ao;
            if (fogT > 0) {
              R += (HZ[0] - R) * fogT;
              G += (HZ[1] - G) * fogT;
              B += (HZ[2] - B) * fogT;
            }
            R |= 0;
            G |= 0;
            B |= 0;
            if (R > 255) R = 255;
            else if (R < 0) R = 0;
            if (G > 255) G = 255;
            else if (G < 0) G = 0;
            if (B > 255) B = 255;
            else if (B < 0) B = 0;
            const _col = ((255 << 24) | (B << 16) | (G << 8) | R) >>> 0;
            const _yb1 = ye > TBH ? TBH : ye;
            for (let _py = yy < 0 ? 0 : yy; _py < _yb1; _py++) terData32[_py * TBW + sx] = _col;
            yy = ye;
          }
        } else if (underwater) {
          // TEMPERATE water surface: flat sea/lake/river plane, coloured by depth (turquoise
          // shallows -> deep blue), foam at the shore, a calm animated sheen, day-lit + fogged.
          const depth = WATER_LVL - wz;
          const dd = depth > 40 ? 1 : depth / 40;
          let R = W_SHALLOW[0] + (W_DEEP[0] - W_SHALLOW[0]) * dd;
          let G = W_SHALLOW[1] + (W_DEEP[1] - W_SHALLOW[1]) * dd;
          let B = W_SHALLOW[2] + (W_DEEP[2] - W_SHALLOW[2]) * dd;
          // ocean (the macro sea) shows a sandy bottom through its shallows; inland lakes/ponds
          // do not (they keep the clear teal -> blue gradient).
          if (_contElev < WATER_LVL && depth < 10) {
            const sw = (1 - depth / 10) * 0.7; // sand seen through the shallow water
            R += (150 - R) * sw;
            G += (160 - G) * sw;
            B += (126 - B) * sw;
          }
          // surf foam: a THIN shore band broken up by a fine, slowly-drifting foam texture.
          // the extent is static (no broad depth swing) and the texture is high-frequency, so
          // it reads as foam shimmering at the edge, never a broad area pulsing wet/dry.
          if (depth < 2.2) {
            const ft = vnoise(wx * 0.4, wy * 0.46 - nowT * 0.016, 23); // fine foam drifting shoreward
            const edge = 1 - depth / 2.2;
            let f = edge * edge * (0.3 + 0.85 * Math.max(0, ft - 0.4));
            if (f > 0.7) f = 0.7;
            R += (W_FOAM[0] - R) * f;
            G += (W_FOAM[1] - G) * f;
            B += (W_FOAM[2] - B) * f;
          }
          // sky sheen: a fine high-frequency sparkle (sparse glints), NOT a broad moving wash --
          // a low-frequency drifting sheen reads as random splotches on open water.
          const rip = vnoise(wx * 0.45, wy * 0.5 + nowT * 0.018, 19);
          const sheen = Math.max(0, rip - 0.62) * Math.max(0, dir[2]) * 24; // sparse glints, calm
          R = R * bright + sheen;
          G = G * bright + sheen;
          B = B * bright + sheen * 1.05;
          if (fogT > 0) {
            R += (HZ[0] - R) * fogT;
            G += (HZ[1] - G) * fogT;
            B += (HZ[2] - B) * fogT;
          }
          R |= 0;
          G |= 0;
          B |= 0;
          if (R > 255) R = 255;
          else if (R < 0) R = 0;
          if (G > 255) G = 255;
          else if (G < 0) G = 0;
          if (B > 255) B = 255;
          else if (B < 0) B = 0;
          const _col = ((255 << 24) | (B << 16) | (G << 8) | R) >>> 0;
          const _yb2 = yhigh > TBH ? TBH : yhigh;
          for (let _py = sY < 0 ? 0 : sY; _py < _yb2; _py++) terData32[_py * TBW + sx] = _col;
        } else {
          const tm = rockW > 0 ? 1 + (texC - 1) * rockW : 1;
          let R = cr * tm * tr * ao + iceSpec * 0.92,
            G = cg * tm * tg * ao + iceSpec * 0.97,
            B = cb * tm * tb * ao + iceSpec;
          if (fogT > 0) {
            R += (HZ[0] - R) * fogT;
            G += (HZ[1] - G) * fogT;
            B += (HZ[2] - B) * fogT;
          }
          if (lavaSpill > 0) {
            // lava casts warm light on the rock around it (crater rim, beside flows/fissures)
            const s = lavaSpill * (1 - (lavaG < 1 ? lavaG : 1)) * 42;
            R += s;
            G += s * 0.4;
            B += s * 0.12;
          }
          if (lavaG > 0) {
            // emissive molten lava: dark-red crust -> orange -> yellow-white at the hottest,
            // with a slow pulse. Overrides shading/fog (it emits its own light).
            const pulse = 0.86 + 0.14 * Math.sin(nowT * 0.004 + (wx + wy) * 0.04);
            const hh = lavaG * pulse;
            R += (LAVA_BASE[0] + (LAVA_HOT[0] - LAVA_BASE[0]) * hh - R) * lavaG;
            G += (LAVA_BASE[1] + (LAVA_HOT[1] - LAVA_BASE[1]) * hh * hh - G) * lavaG;
            B += (LAVA_BASE[2] + (LAVA_HOT[2] - LAVA_BASE[2]) * hh * hh * hh - B) * lavaG;
          }
          R |= 0;
          G |= 0;
          B |= 0;
          if (R > 255) R = 255;
          else if (R < 0) R = 0;
          if (G > 255) G = 255;
          else if (G < 0) G = 0;
          if (B > 255) B = 255;
          else if (B < 0) B = 0;
          const _col = ((255 << 24) | (B << 16) | (G << 8) | R) >>> 0;
          const _yb3 = yhigh > TBH ? TBH : yhigh;
          for (let _py = sY < 0 ? 0 : sY; _py < _yb3; _py++) terData32[_py * TBW + sx] = _col;
        }
        for (let yy = sY; yy < yhigh; yy++) {
          depthBuf[yy * TBW + sx] = relY;
          heightBuf[yy * TBW + sx] = surfH;
        }
        yhigh = sY;
      }
      prevWz = surfH;
      if (relY < -25) step = 3.0;
      if (relY < -80) step = 5.0;
      if (relY < -170) step = 9.0;
    }
  }
  terCtx.putImageData(terImg, 0, 0);
}

// Render the configured surface into the scene context. opts.time drives the
// lava/foam animation phase (defaults to a still frame). The camera (cam / camZ /
// camVert) is driven by updateMorph; this just renders the current state.
// ── arrival atmosphere: a biome-tinted cloud + haze layer over the scene, keyed to how high the
//    camera is above the ground. Socked-in at drop altitude, parts as the ship descends to land.
//    (The terrain itself has no sky/horizon; this is a screen-space deck on top of it.) ──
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
function cloudPalette() {
  return lavaAmt > 0
    ? CLOUD_PAL.lava
    : iceAmt > 0
      ? CLOUD_PAL.ice
      : barrenAmt > 0 || craterAmt > 0
        ? CLOUD_PAL.barren
        : CLOUD_PAL.temperate;
}
function buildArrivalClouds() {
  const pal = cloudPalette();
  const n = CLOUD.layers;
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
    if (i === 0) {
      // the persistent cruise deck is an infinite tiled field -> seamless (tileable) texture
      const baseT = buildCloudTex(cloudSeed + i * 13, true);
      layer.texTiledTop = tintCloudTex(baseT, alt, pal, true);
      layer.texTiledUnder = tintCloudTex(baseT, alt, pal, false);
    }
    cloudLayers.push(layer);
  }
}
// the arrival atmosphere: cloud planes warped through the projection + altitude haze
function renderArrivalAtmo(ctx, w, h) {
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
    if (arrivalT == null && L.alt > CLOUD.botAlt + 1) continue; // high decks: arrival drop only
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
        // snap the field's screen origin to whole pixels. The tiled pattern is nearest-neighbour
        // sampled (pixelArt), so a sub-pixel scroll re-quantises the texels every frame and
        // shimmers; whole-pixel steps keep the sampling stable between steps, killing the flicker.
        const ex = Math.round(e),
          fy = Math.round(f);
        ctx.transform(sa, 0, 0, sd, ex, fy); // compose the affine onto the scene transform
        let pat = above ? L.patTop : L.patUnder;
        if (!pat) {
          pat = ctx.createPattern(tex, 'repeat');
          if (above) L.patTop = pat;
          else L.patUnder = pat;
        }
        if (pat) {
          ctx.fillStyle = pat;
          const tx0 = -ex / sa,
            ty0 = -fy / sd;
          ctx.fillRect(tx0 - 2, ty0 - 2, w / sa + 4, h / sd + 4); // tile across the whole view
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
function renderSurface(ctx, w, h, opts) {
  if (BW !== w || BH !== h || !terBuf) sizeBuffers(w, h);
  nowT = (opts && opts.time) || 0;

  // adaptive render-scale controller (ported from the prototype's loop tail):
  // smooth the wall-clock frame interval + the render cost, then coarsen/refine RS.
  const _t0 = window.performance ? window.performance.now() : Date.now();
  if (_lastRenderTime) {
    const frameMs = Math.min(50, _t0 - _lastRenderTime);
    dtEMA += (frameMs - dtEMA) * 0.1;
  }
  _lastRenderTime = _t0;

  const _pp = __perf.on; // gate: when false every _now below is skipped (zero cost)
  const _now = () => (window.performance ? window.performance.now() : Date.now());
  const _tp0 = _pp ? _now() : 0;
  computeSun(tod);
  renderTerrain();
  const _ptTer = _pp ? _now() : 0;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(terBuf, 0, 0, terBuf.width, terBuf.height, 0, 0, w, h);
  const _ptBlit = _pp ? _now() : 0;
  gctx = ctx;
  renderArrivalAtmo(ctx, w, h); // cloud deck (under the ship so the ship reads through it)
  const _ptAtmo = _pp ? _now() : 0;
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
  if (qCooldown > 0) {
    qCooldown--;
  } else if (dtEMA > 24 && RS < RS_MAX) {
    RS++; // sustained <~42fps → coarsen
    sizeBuffers(BW, BH);
    qCooldown = 90;
  } else if (RS > RS_BASE && renderEMA < 7) {
    RS--; // clear headroom → refine toward baseline
    sizeBuffers(BW, BH);
    qCooldown = 90;
  }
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
// dev/test: teleport the player onto the nearest encounter zone so the normal seal path fires
// next update (forces a combat wave for in-combat perf/parity measurement). no-op if no walkable
// zone is in range. side-effect only -- the real seal + spawn run through the live update path.
if (typeof window !== 'undefined')
  window['__forceWave'] = () => {
    // the seal only fires in the grounded, fully-morphed WALKER form -> force it
    buggy.form = 1;
    buggy.morph = 1;
    buggy.morphS = 0;
    buggy.air = false;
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
// dev/test: read live combat state (arena sealed? how many enemies alive?) for in-combat
// perf/parity measurement.
if (typeof window !== 'undefined')
  window['__combat'] = () => ({
    arena: !!arena,
    enemies: enemies.filter((e) => !e.dead).length,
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
const WHO = []; // 6 wheel offsets (model space): ROVER.WX x ±ROVER.TY
for (const _wx of ROVER.WX) {
  WHO.push([_wx, -ROVER.TY]);
  WHO.push([_wx, ROVER.TY]);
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
  roverFaces = buildRover(RC);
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
const jetTrail = []; // ship: world-anchored luminous ribbon written by the bell under thrust (proto)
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
  const jx = (joy && joy.x) || 0,
    jy = (joy && joy.y) || 0;
  const mag = Math.min(1, Math.hypot(jx, jy));
  let tgtMov = 0,
    tgtRun = 0;
  if (mag > 0.12) {
    const dir = Math.atan2(jy, jx);
    buggy.heading = dir;
    const speed = mag * FIG_RUN_SPEED;
    const fnx = buggy.x + Math.cos(dir) * speed * dt;
    const fny = buggy.y + Math.sin(dir) * speed * dt;
    if (!inDeepWater(fnx, buggy.y)) buggy.x = fnx; // shallow water wades, deep ocean walls off
    if (!inDeepWater(buggy.x, fny)) buggy.y = fny;
    tgtMov = Math.min(1, mag * 1.4);
    tgtRun = mag > 0.6 ? Math.min(1, (mag - 0.6) / 0.3) : 0;
  }
  const k = Math.min(1, dt * 10);
  figMov += (tgtMov - figMov) * k;
  figRun += (tgtRun - figRun) * k;
  if (figMov > 0.01) figPhase += dt * FIG_GAIT_RATE * (1 + 1.5 * figRun);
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

function renderMorph() {
  if (!roverBuf) sizeMorphBuffers();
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
  // ── ENCOUNTER-ZONE LANDMARKS: every undiscovered (idle) zone shows a holo ground ring at its
  //    arena bounds + a tall pulsing beacon at its centre -- ALWAYS rendered, every form, so you can
  //    SPOT fights from the air and fly/drive to them. Sealed/cleared zones drop theirs (the live
  //    fight has the energy wall; a cleared site goes dark). (proto 3707-3768) ──
  {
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
      // the holo bounds ring: a quiet cyan ellipse breathing at the arena's true radius
      gctx.globalAlpha = 0.3 + 0.18 * pulse;
      gctx.strokeStyle = '#7de8f3';
      gctx.lineWidth = 1.5;
      gctx.beginPath();
      gctx.ellipse(zx, zy, rx, ry, 0, 0, 6.283);
      gctx.stroke();
      // the BEACON: a tall tapered column + glowing tip at the centre, sized in world units so it
      // reads as a landmark from ship altitude
      const h = 84 * T_HS * ZV * (1 + 0.05 * pulse);
      const tipY = zy - h;
      const grad = gctx.createLinearGradient(zx, zy, zx, tipY);
      grad.addColorStop(0, 'rgba(125,232,243,0)');
      grad.addColorStop(1, 'rgba(125,232,243,' + (0.75 + 0.25 * pulse).toFixed(2) + ')');
      gctx.strokeStyle = grad;
      gctx.lineWidth = 2;
      gctx.beginPath();
      gctx.moveTo(zx, zy);
      gctx.lineTo(zx, tipY);
      gctx.stroke();
      const r = 5.5 + 2.5 * pulse;
      const og = gctx.createRadialGradient(zx, tipY, 0, zx, tipY, r * 2.6);
      og.addColorStop(0, 'rgba(125,232,243,' + (0.85 + 0.15 * pulse).toFixed(2) + ')');
      og.addColorStop(0.5, 'rgba(125,232,243,0.3)');
      og.addColorStop(1, 'rgba(125,232,243,0)');
      gctx.fillStyle = og;
      gctx.beginPath();
      gctx.arc(zx, tipY, r * 2.6, 0, 6.283);
      gctx.fill();
      gctx.fillStyle = 'rgba(255,255,255,' + (0.55 + 0.35 * pulse).toFixed(2) + ')';
      gctx.beginPath();
      gctx.arc(zx, tipY, 1.6, 0, 6.283);
      gctx.fill();
      gctx.restore();
    }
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
      ? buildShip(RC, shipP)
      : buggy.morph > 0.03
        ? buildWalker(RC, {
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
          })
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
  if (jetTrail.length > 1) {
    // The prototype has a hard fillRect CORE loop here, but it draws to `ctx` (the visible canvas)
    // BEFORE the offscreen frame buffer (gctx) is blitted over the whole canvas at the end of its loop
    // (proto: ctx.drawImage(frame, ...) line 4892). So that core is overwritten every frame and NEVER
    // shows — the prototype's visible burn is ONLY the additive bloom below. This port renders straight
    // to the canvas (gctx === ctx, no frame-buffer indirection), so reproducing the core loop painted a
    // saturated orange streak the prototype never displays. Bloom-only is the 1-to-1 match (proto core
    // loop 4059-4073 = dead pixels; proto bloom 4074-4092 = the burn).
    // sparse additive bloom riding the fresh half of the ribbon
    gctx.save();
    gctx.globalCompositeOperation = 'lighter';
    for (let i = jetTrail.length - 1; i >= 0; i -= 3) {
      const tp = jetTrail[i];
      const t = tp.age / tp.life;
      if (t > 0.55) break;
      const g = gctx.createRadialGradient(
        projX(tp.x),
        projY(tp.y, tp.zAbs),
        0,
        projX(tp.x),
        projY(tp.y, tp.zAbs),
        tp.w * 2.4,
      );
      g.addColorStop(0, 'rgba(255,170,80,' + (0.3 * (1 - t)).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,170,80,0)');
      gctx.fillStyle = g;
      gctx.beginPath();
      gctx.arc(projX(tp.x), projY(tp.y, tp.zAbs), tp.w * 2.4, 0, 6.283);
      gctx.fill();
    }
    gctx.restore();
  }
  // ── voxel sprite ──
  renderRoverSprite(roverBuf, liveFaces, RC, {
    heading: buggy.heading,
    pitch: buggy.pitchOut * postureK + morphPitch + shipPitch,
    roll: buggy.rollOut * postureK * (1 - 0.8 * buggy.morphS) + shipRoll,
    susp: isWalker ? null : buggy.susp,
    scale: ROVER_SCALE,
    sun: (SUN.az * 180) / Math.PI,
    bands: 4,
    anchorY: ROVER_ANCHOR,
  });
  // ── ATTACK-REACH ring: the indicator tracks the LIVE combo step's reach (not the max, so an
  //    enemy 'inside the ring' won't whiff). The sword draws the full DQ ground ring; the cannon
  //    draws its firing LANE — a wedge down the barrel line (slugs only hit the narrow lane). Bright
  //    while firing, dim while moving; the 3 string pips sit at the south point. (proto 4122-4180) ──
  if (arena) {
    const animI = comboActive ? comboAnim(PLAYER_COMBO, comboT) : null;
    const live = animI && !animI.idle ? animI.step : null;
    const targetR =
      (live ? live.range : Math.max(...PLAYER_COMBO.steps.map((w) => w.range))) + ENEMY_R;
    if (ringR === 0) ringR = targetR;
    ringR += (targetR - ringR) * Math.min(1, dtReal * 10);
    const targetArc = live ? live.arc : PLAYER_COMBO.steps[0].arc;
    ringArc += (targetArc - ringArc) * Math.min(1, dtReal * 10);
    const rcx = projX(buggy.x),
      rcy = projY(buggy.y, elevAt(buggy.x, buggy.y));
    const rrx = ringR * ZV,
      rry = ringR * ZV * T_CT;
    const firing = comboActive;
    gctx.save();
    if (playerWeapon === 'heavybolt') {
      // the firing LANE: a wedge from the bot down the barrel line
      const a0 = buggy.heading - ringArc,
        a1 = buggy.heading + ringArc;
      const rIn = 7 * ZV;
      gctx.globalAlpha = firing ? 0.16 : 0.07;
      gctx.fillStyle = '#7de8f3';
      gctx.beginPath();
      gctx.ellipse(rcx, rcy, rrx, rry, 0, a0, a1);
      gctx.ellipse(rcx, rcy, rIn, rIn * T_CT, 0, a1, a0, true);
      gctx.closePath();
      gctx.fill();
      gctx.globalAlpha = 1;
      gctx.lineWidth = firing ? 2.5 : 1.5;
      gctx.strokeStyle = firing ? 'rgba(125,232,243,0.9)' : 'rgba(125,232,243,0.4)';
      gctx.beginPath();
      gctx.ellipse(rcx, rcy, rrx, rry, 0, a0, a1);
      gctx.stroke();
    } else {
      gctx.lineWidth = firing ? 2.5 : 1.5;
      gctx.strokeStyle = firing ? 'rgba(125,232,243,0.9)' : 'rgba(125,232,243,0.4)';
      gctx.beginPath();
      gctx.ellipse(rcx, rcy, rrx, rry, 0, 0, 6.283);
      gctx.stroke();
    }
    // string pips: which of the 3 hits the combo is on
    const stepIdx = live ? PLAYER_COMBO.steps.indexOf(live) : -1;
    const pipY = rcy + Math.min(rry, 46 * ZV * T_CT) + 6;
    for (let i = 0; i < 3; i++) {
      gctx.fillStyle = i <= stepIdx ? '#7de8f3' : 'rgba(125,232,243,0.25)';
      gctx.fillRect(rcx - 10 + i * 8, pipY, 5, 3);
    }
    gctx.restore();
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
  // ── ship jet ribbon SPAWN: glued to the rendered bell. The same lampPos projection as any
  //    emitter (pose MATCHES the sprite attitude exactly), plus the whole-sprite tilt rotation,
  //    inverted EXACTLY back to world coordinates so the node re-projects onto this very pixel;
  //    pushed as a world-anchored point the ribbon render reads next frame, so the streak hangs
  //    in the sky and CURVES through banked turns (proto 4360-4374 lampPos, 4548-4562 spawn). ──
  if (isShip && buggy.morphS > 0.7) {
    const tt = Math.min(1, Math.hypot(buggy.vx, buggy.vy) / 70);
    if (tt > 0.15) {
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
      const mp = [nz[0] * 0.88, nz[1], nz[2]];
      let [bx2, by2] = lampPos(mp);
      if (Math.abs(shipTilt) > 0.015) {
        const cxR = sgx,
          cyR = groundSY + (roverBuf.height / 2 - ROVER_ANCHOR) * (1 + buggy.sq) * ZV;
        const dxp = bx2 - cxR,
          dyp = by2 - cyR;
        const ca = Math.cos(shipTilt),
          sa = Math.sin(shipTilt);
        bx2 = cxR + dxp * ca - dyp * sa;
        by2 = cyR + dxp * sa + dyp * ca;
      }
      const rB = roverRotate(pose, mp[0], mp[1], mp[2]);
      const zA = buggy.z + rB[2] * SCl;
      const wx = cam.x + camShX + (bx2 - BW / 2) / ZV;
      const wy = cam.y + (by2 - HORIZON + (zA - camZ - camVert) * T_HS * ZV) / (T_CT * ZV);
      const life = 0.7 + tt * 0.35;
      const w = (3.0 + tt * 2.0) * ZV;
      // Distance-based fill: the per-frame bell step grows with speed (and with frame time), so at
      // speed the every-3rd-point bloom spread into separated blobs and the streak broke up. Insert
      // interpolated points a fixed WORLD distance apart between the last bell and this one, so the
      // bloom spacing on screen stays constant and the ribbon reads continuous at any speed.
      const lastTp = jetTrail[jetTrail.length - 1];
      if (lastTp) {
        const dx = wx - lastTp.x,
          dy = wy - lastTp.y,
          dz = zA - lastTp.zAbs;
        const steps = Math.min(24, Math.floor(Math.hypot(dx, dy) / 2.5));
        for (let k = 1; k <= steps; k++) {
          const f = k / (steps + 1);
          jetTrail.push({
            x: lastTp.x + dx * f,
            y: lastTp.y + dy * f,
            zAbs: lastTp.zAbs + dz * f,
            age: 0,
            life,
            w,
          });
        }
      }
      jetTrail.push({ x: wx, y: wy, zAbs: zA, age: 0, life, w });
      while (jetTrail.length > 160) jetTrail.shift();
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
  if (arena || sparks.length || floaters.length || slashes.length) {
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
      const k = f.age / f.life;
      f.z += f.vy * dtReal; // rise
      const fx = projX(f.x),
        fy = projY(f.y, elevAt(f.x, f.y)) - f.z * ZV;
      gctx.save();
      gctx.globalAlpha = Math.min(1, (1 - k) * 1.6);
      gctx.font = (f.big ? 'bold 20px' : 'bold 14px') + ' monospace';
      gctx.textAlign = 'center';
      gctx.lineWidth = 3;
      gctx.strokeStyle = 'rgba(6,10,16,0.9)';
      gctx.strokeText(f.text, fx, fy);
      gctx.fillStyle = 'rgb(' + f.c + ')';
      gctx.fillText(f.text, fx, fy);
      gctx.restore();
    }
    gctx.textAlign = 'left';
  }
  // ── arena wall: a world-anchored energy ring around the sealed arena — a projected ellipse
  //    (the tilt squashes y) with a pulsing double line + a faint containment fill, so the
  //    boundary reads solid. Snaps in over ~0.4s on seal. (proto 4860-4886) ──
  if (arena) {
    const pulse = 0.6 + 0.4 * Math.sin(nowT / 120);
    const seal = Math.min(1, arena.sealT / 0.4); // snap-in on seal
    const rx = arena.radius * ZV * seal;
    const ry = arena.radius * ZV * T_CT * seal;
    const cxp = projX(arena.x);
    const cyp = projY(arena.y, elevAt(arena.x, arena.y));
    gctx.save();
    gctx.globalCompositeOperation = 'lighter';
    gctx.strokeStyle = `rgba(120,232,243,${(0.5 * pulse).toFixed(2)})`;
    gctx.lineWidth = 3;
    gctx.beginPath();
    gctx.ellipse(cxp, cyp, rx, ry, 0, 0, 6.283);
    gctx.stroke();
    gctx.strokeStyle = `rgba(180,250,255,${(0.3 * pulse).toFixed(2)})`;
    gctx.lineWidth = 1.5;
    gctx.beginPath();
    gctx.ellipse(cxp, cyp, rx * 0.97, ry * 0.97, 0, 0, 6.283);
    gctx.stroke();
    gctx.globalAlpha = 0.06 * pulse; // faint containment fill
    gctx.fillStyle = '#7de8f3';
    gctx.beginPath();
    gctx.ellipse(cxp, cyp, rx, ry, 0, 0, 6.283);
    gctx.fill();
    gctx.restore();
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
  // snapshot the morph's live joints + boost NOW -- walkerPose is shared and the body render
  // (and the next enemy) will clobber it before the booster plumes draw below
  const eFeet = (walkerPose.feet || []).map((f) => [f[0], f[1], f[2]]);
  const eFists = (walkerPose.fists || []).map((f) => [f[0], f[1], f[2]]);
  const eAtkB = walkerPose.atkBoost || 0;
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
  // ── EMITTER FX (boosters + the Lancer's bore), all pose-projected onto the live joints so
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
    // BOOSTER PLUMES: the player walker's jet boosters -- orange stacked-flame columns under each
    // FOOT (the lift) and FIST (gauntlet jets). Ascent thrust + a retro-burn brake + the slam's
    // own boost channel.
    const eBoost = e.vz > -4 ? Math.max(0, Math.min(1, (e.vz + 6) / 18)) : 0;
    const eRetro = e.vz < -11 && e.z < 16 ? Math.max(0, Math.min(1, (-e.vz - 8) / 16)) : 0;
    const eAtkFire = slamAtk ? Math.min(1.4, eAtkB) : 0;
    const eFire = Math.max(eBoost, eRetro * 0.95, eAtkFire);
    if (eFire > 0.03) {
      const ePlume = (bx, by, len, w, a) => {
        const flick = 0.85 + Math.random() * 0.3; // living flame flicker
        eGlow(bx, by + 1, w * 0.55, '255,244,210', a * 0.95); // white-hot core
        eGlow(bx, by + 2 + 2.6 * len * flick, w, '255,168,70', a * 0.8); // orange
        eGlow(bx, by + 2 + 5.4 * len * flick, w * 0.8, '255,120,40', a * 0.6); // deep orange
        eGlow(bx, by + 2 + 8.4 * len * flick, w * 0.55, '230,80,30', a * 0.38); // tail
      };
      gctx.save();
      gctx.globalCompositeOperation = 'lighter';
      for (const ft of eFeet) {
        const [bx, by] = eLampPos([ft[0], ft[1], ft[2] - 0.9]);
        ePlume(bx, by, 1, 4.6, eFire); // sole columns: the lift
      }
      for (const fs of eFists) {
        const [bx, by] = eLampPos([fs[0], fs[1], fs[2] - 1.6]);
        ePlume(bx, by, 0.55, 3.0, eFire * 0.8); // gauntlet jets: shorter, sharper
      }
      gctx.restore();
    }
    // LANCER BORE: a swelling charge orb + the growing aim-lane while the bore winds up, then a
    // hard muzzle flash on each round -- the player's heavy-bolt flash, in hostile red. All ride
    // the projected bore, so they sit on the gun.
    if (e.kind === 'ranged' && eMuzzle) {
      const [mx, my] = eLampPos(eMuzzle);
      gctx.save();
      gctx.globalCompositeOperation = 'lighter';
      if (e.chargeT > 0) {
        const ck = Math.max(0, Math.min(1, 1 - e.chargeT / 0.7));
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
  if (dt > 0.05) dt = 0.05; // clamp a long frame (tab-switch) so the step stays stable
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
  const ACCEL = shipLock ? 430 : walker ? 460 : 280,
    MAX = shipLock ? 235 : walker ? 54 : 150,
    FRIC = shipLock ? 1.4 : walker ? 7.0 : 2.6;
  // liquid contact: lava (grounded only) + deep water drag the rover and cut its grip
  //    (proto 2175-2201). lavaUnder samples the molten field + river-lava at the rover;
  //    grounded-only so an airborne rover crossing a bed is unaffected.
  let lavaUnder = 0;
  if (lavaAmt > 0) {
    lavaUnder = lavaHeat(buggy.x, buggy.y);
    roverGroundH(buggy.x, buggy.y); // refresh _riverLava at the rover
    if (_riverLava > lavaUnder) lavaUnder = _riverLava;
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
    if (!shipLock && inDeepWater(mnx, buggy.y)) buggy.vx = 0;
    else buggy.x = mnx;
    if (!shipLock && inDeepWater(buggy.x, mny)) buggy.vy = 0;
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
    const TURN = shipLock ? 6 : walker ? 18 : 9; // ship widest, walker sharpest (proto 2226)
    buggy.heading += dh * Math.min(1, dt * TURN);
  } else if (speed > 8) {
    buggy.heading = Math.atan2(buggy.vy, buggy.vx);
  }
  const chh = Math.cos(buggy.heading),
    shh = Math.sin(buggy.heading);
  // sample the ground under each of the 6 wheels (heading-rotated model offsets)
  const hs = [];
  for (let i = 0; i < 6; i++) {
    const mx = WHO[i][0],
      my = WHO[i][1];
    hs[i] = roverGroundH(buggy.x + (mx * chh - my * shh), buggy.y + (mx * shh + my * chh));
    if (tempAmt > 0 && hs[i] < WATER_FLOOR) hs[i] = WATER_FLOOR; // buoyant: wheels float, not sink
  }
  const meanFront = (hs[0] + hs[1]) / 2,
    meanRear = (hs[4] + hs[5]) / 2;
  const meanRight = (hs[0] + hs[2] + hs[4]) / 3,
    meanLeft = (hs[1] + hs[3] + hs[5]) / 3;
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
        buggy.hoverZ = ARRIVAL_ALT + (30 - ARRIVAL_ALT) * ge;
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
        buggy.heading = 0; // facing the exit direction (+x, out to the right)
        buggy.x += spd * dt;
        buggy.hoverZ = 30 + (ARRIVAL_ALT - 30) * ge; // climb: hover -> drop-in altitude
        const zTgt = floorZ + buggy.hoverZ;
        buggy.vz = dt > 0 ? Math.min(260, (zTgt - buggy.z) / dt) : 0; // climbing (positive vz)
        buggy.climbS += (14 * ge - buggy.climbS) * Math.min(1, dt * 4); // nose UP on the climb-out
        buggy.z = zTgt;
        if (exitT >= EXIT_DUR) exitT = null;
      } else {
        const hovTgt = 30 + Math.min(45, speed * 0.28); // real altitude: ~30 idle, ~75 at cruise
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
  // ── ship jet ribbon: a world-anchored luminous streak. The bell writes its position into the
  //    sky every frame under thrust; the streak hangs where it was burned, fading white -> orange
  //    -> smoke, and CURVES through banked turns. The spawn lives in the render pass (glued to the
  //    rendered bell); only the aging is here (proto 2372-2380). ──
  for (let i = jetTrail.length - 1; i >= 0; i--) {
    jetTrail[i].age += dt;
    if (jetTrail[i].age >= jetTrail[i].life) jetTrail.splice(i, 1);
  }
  // ── ship exhaust: hard thrust streams embers aft from the nozzles (proto 2382-2403) ──
  if (shipLock && speed > 30 && Math.random() < Math.min(1, speed / 140)) {
    const ni = (Math.random() * 3) | 0;
    const nz = shipPose.nozzles[ni] || [-16, 0, 3];
    const er = roverRotate({ heading: buggy.heading, pitch: 0, roll: 0 }, nz[0], nz[1], 0);
    dust.push({
      x: buggy.x + er[0],
      y: buggy.y + er[1],
      z: Math.max(0.5, buggy.z - gz + nz[2] - 0.5),
      vx: -buggy.vx * 0.3 + (Math.random() - 0.5) * 10,
      vy: -buggy.vy * 0.3 + (Math.random() - 0.5) * 8,
      vz: (Math.random() - 0.5) * 4,
      life: 0.25 + Math.random() * 0.25,
      age: 0,
      r: 1,
      col: [255, 150, 70],
      ember: true,
      glint: false,
      seed: Math.random() * 6.28,
    });
    if (dust.length > 170) dust.splice(0, dust.length - 170);
  }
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
  buggy.boostHeat = boostFire ? 1 : Math.max(0, buggy.boostHeat - dt * 2.0);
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
  for (let i = 0; i < 6; i++) {
    const res = buggy.air
      ? -DROOP
      : hs[i] - gz - (WHO[i][0] * Math.sin(buggy.pitch) + WHO[i][1] * Math.sin(buggy.roll));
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
      arena = { x: sealed.x, y: sealed.y, radius: sealed.radius, key: sealed.key, sealT: 0 };
      arenaPlayerHP = 100; // every encounter starts at full
      camShakeAmp = Math.min(4, camShakeAmp + 2.2); // the seal SLAMS in
      // spawn the wave on a ring inside the wall. The wave splits MELEE (booster-hop slammers
      // that root and crash a growing-circle SLAM at your spot) and RANGED Lancers (kite a band,
      // then a charged 3-round volley down a locked aim-lane). Roughly 1 in 3 is a Lancer.
      // (proto 2821-2846)
      enemies.length = 0;
      for (let n = 0; n < sealed.wave; n++) {
        const a = (n / sealed.wave) * 6.283 + hash(sealed.ci, sealed.cj, n) * 0.6;
        const rr = sealed.radius * (0.45 + 0.4 * hash(sealed.cj, sealed.ci, n + 7));
        const ex = sealed.x + Math.cos(a) * rr;
        const ey = sealed.y + Math.sin(a) * rr;
        const ranged = hash(sealed.ci, sealed.cj, n + 13) < 0.34;
        enemies.push({
          x: ex,
          y: ey,
          vx: 0,
          vy: 0,
          z: 0, // height: launched enemies arc up (pinball)
          vz: 0,
          heading: Math.atan2(sealed.y - ey, sealed.x - ex),
          walkPh: Math.random() * 6.283,
          hp: ENEMY_HP,
          hitT: 0,
          dead: false,
          deadT: 0,
          kind: ranged ? 'ranged' : 'melee',
          hop: Math.random() * 6.283, // hop phase
          hopCd: 0.3 + Math.random() * 0.5,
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
          strafeSign: Math.random() < 0.5 ? -1 : 1, // ranged: strafe direction
        });
        spawnEventMarker(ex, ey, '255,70,60', 0.85, 30); // wave-spawn beacon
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
        arena = null;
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
      const dx = buggy.x - e.x,
        dy = buggy.y - e.y;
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
            o.vx += (ox / on) * 90 + e.vx * 0.4;
            o.vy += (oy / on) * 90 + e.vy * 0.4;
            o.launched = 0.7;
            o.vz = 28;
            o.hp -= 8;
            o.hitT = 0.15;
            e.vx *= 0.6;
            e.vy *= 0.6;
            if (o.hp <= 0 && !o.dead) {
              o.dead = true;
              o.deadT = 0;
              smashMeter = addSmash(smashMeter, SMASH_PER_KILL);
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
        // MELEE morph: booster-hop toward the player, then root and rear up the
        // greatsword booster-slam (seq 2) over a growing red circle at your spot.
        // Step off the circle before the crash. Hit = the slam's strike frame. (proto 3009)
        if (e.slamT > 0) {
          e.slamT -= dt; // WIND-UP: rooted (slow telegraph lead, then the rocket-up)
          if (e.slamT <= 0) {
            // CRASH: the seq-2 strike frame lands -- a heavy, weighty hit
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
          // airborne booster-hop arc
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
          e.slamX = buggy.x;
          e.slamY = buggy.y;
          e.hitCd = 1.7;
          spawnEventMarker(buggy.x, buggy.y, '255,70,60', 0.7, 30); // INCOMING beacon
        } else if (d > 40) {
          // far: booster-hop in (the dramatic approach)
          e.hopCd -= dt;
          if (e.hopCd <= 0) {
            e.vx = (dx / d) * 48;
            e.vy = (dy / d) * 48;
            e.vz = 56; // booster leap
            e.hopCd = 0.5 + Math.random() * 0.35;
          }
        } else {
          // close the final gap on the ground (no hop overshoot) until slam range
          mvx = (dx / d) * 30;
          mvy = (dy / d) * 30;
        }
      } else if (e.kind === 'ranged') {
        // RANGED Lancer: booster-hop to HOLD a mid-range band, then ROOT, charge the bore, and
        // fire a 3-round volley down a LOCKED aim-lane at your spot. Keep moving to dodge; the
        // rooted charge is the punish window. It faces you the whole time. (proto 3078)
        if (e.muzzleT > 0) e.muzzleT -= dt;
        const KMIN = arena.radius * 0.62, // crowded -> hop away
          KMAX = arena.radius * 0.95; // too far -> hop in
        if (e.chargeT > 0) {
          e.chargeT -= dt; // CHARGE: rooted, the bore winds up (telegraph)
          if (e.chargeT <= 0) {
            e.shotsLeft = 3; // volley begins
            e.fireT = 0;
          }
        } else if (e.shotsLeft > 0) {
          e.fireT -= dt; // FIRING: rooted, one round per gap, straight down the locked lane
          if (e.fireT <= 0) {
            const ox = e.x + e.aimX * 8, // leave the bore along the telegraphed lane
              oy = e.y + e.aimY * 8,
              oz = 9;
            enemyBolts.push({ ...spawnBolt(ox, oy, e.aimX, e.aimY, LANCER_BOLT), z: oz });
            e.muzzleT = 0.09; // muzzle flash hang
            e.shotsLeft -= 1;
            e.fireT = 0.16; // gap between rounds
            if (e.shotsLeft <= 0) e.volleyCd = 1.7 + Math.random() * 0.6; // reload
          }
        } else if (e.z > 0 || e.vz > 0) {
          // airborne kite-hop arc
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
        } else if (e.volleyCd > 0) {
          e.volleyCd -= dt; // RELOADING: kite the band, holding distance
          e.hopCd -= dt;
          if (e.hopCd <= 0) {
            let hx, hy;
            if (d < KMIN) {
              hx = -dx / d; // retreat
              hy = -dy / d;
            } else if (d > KMAX) {
              hx = dx / d; // close in
              hy = dy / d;
            } else {
              hx = (-dy / d) * e.strafeSign; // strafe across
              hy = (dx / d) * e.strafeSign;
            }
            e.vx = hx * 44;
            e.vy = hy * 44;
            e.vz = 52; // booster leap
            e.hopCd = 0.55 + Math.random() * 0.4;
          }
        } else {
          // reloaded + grounded: LOCK the aim lane onto your spot, then charge the volley
          const ld = Math.hypot(dx, dy) || 1;
          e.aimX = dx / ld;
          e.aimY = dy / ld;
          e.chargeT = 0.7;
          spawnEventMarker(e.x, e.y, '255,150,60', 0.6, 12); // charge ignition at the bore
        }
      }
      // separation so a grounded pack fans out instead of stacking
      if (e.z <= 0.5) {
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
          if (!inStrikeCone(ex, ey, w.range, combatFace, w.arc)) continue;
          hitAny = true;
          const dd = Math.hypot(ex, ey) || 1;
          const nx = ex / dd,
            ny = ey / dd;
          applyHit(e, w, nx, ny, MELEE_HIT_FLASH);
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
          if (w.heavy) {
            // the finisher LAUNCHES: airborne, into the pinball state
            e.launched = 1.3;
            e.vz = 64;
          }
          if (e.hp <= 0 && !e.dead) {
            e.dead = true;
            e.deadT = 0;
            smashMeter = addSmash(smashMeter, SMASH_PER_KILL);
            if (w.heavy) {
              e.launched = 1.3;
              e.vz = 64;
            }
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
    const boltRes = updateBolts(bolts, dt, enemies, (e) => e.launched > 0);
    for (const { bolt: bo, target: hit } of boltRes.impacts) {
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
        hit.dead = true;
        hit.deadT = 0;
        smashMeter = addSmash(smashMeter, SMASH_PER_KILL);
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
        const nm = nd || 1;
        e.vx += (dx / nm) * 240 * fall;
        e.vy += (dy / nm) * 240 * fall;
        e.launched = 1.3;
        e.vz = 58 * fall;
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
          e.dead = true;
          e.deadT = 0;
          smashMeter = addSmash(smashMeter, SMASH_PER_KILL);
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
          e.dead = true;
          e.deadT = 0;
        }
      }
    }
    if (smashFlash > 0) smashFlash -= dt;
    wantSmash = false;
    // wave down → lift the seal, release the combat state (proto 3459-3470)
    if (alive === 0 && enemies.every((e) => e.dead && (e.fadeT || 0) > 0.4)) {
      zoneRt.clearActive();
      arena = null;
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
  for (let i = 0; i < 6; i++) buggy.susp[i] = 0;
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
  jetTrail.length = 0;
  tracks.length = 0;
  buggy.wasAir = false;
  // combat resets to traversal each landing (surfaceWorld regenerates the surface per entry):
  // drop any sealed arena, re-arm the zones, and snap the combat camera back to the explore frame.
  arena = null;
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
  ringR = 0;
  ringArc = 0.35;
  zoneRt.states.clear();
  zoneWalkCache.clear(); // terrain (hence fightable verdict) changes with the surface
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
}
function isArriving() {
  return arrivalT != null;
}
// read-only flight diagnostics for the surface-flight test harness (prototypes/surface-flight).
// no behaviour change; just surfaces the state that drives the cloud deck so the harness can
// trace sporadic motion frame-by-frame.
function flightDebug() {
  return {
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
export function createSurface(biome, variant, arrival = true) {
  const feature = BIOME_FEATURE[biome] || 'craters';
  craterAmt = feature === 'craters' ? 1 : 0;
  barrenAmt = feature === 'peaks' ? 1 : 0;
  iceAmt = feature === 'ice' ? 1 : 0;
  lavaAmt = feature === 'lava' ? 1 : 0;
  tempAmt = feature === 'temperate' ? 1 : 0;
  arrivalAtmo = biome !== 'LUNAR'; // moons (LUNAR) are airless: no arrival atmosphere
  cloudLayers = null; // rebuilt on the first arrival frame, seeded per world below
  {
    const s = String(biome) + ':' + String(variant);
    let hh = 2166136261;
    for (let i = 0; i < s.length; i++) hh = Math.imul(hh ^ s.charCodeAt(i), 16777619);
    cloudSeed = (hh >>> 0) % 100000 || 1;
  }
  if (variant) {
    applyVariant(variant);
    surf = surfaceProfile(feature, variant);
  }
  resetMorphState(); // seed the rover at the landing point (boot state) for this surface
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
  // reset the adaptive render-scale controller for a fresh landing: baseline RS,
  // settled EMAs, fresh cooldown so the EMAs settle before it may act.
  RS = RS_BASE;
  dtEMA = 16.7;
  renderEMA = 10;
  qCooldown = 120;
  _lastRenderTime = 0;
  if (terBuf && BW && BH) sizeBuffers(BW, BH);
  if (arrival) startArrival(); // spawn descending in the ship from orbit altitude
  return {
    biome,
    variant,
    feature,
    elevAt,
    // shade signals set during the most recent elevAt sample (the renderer reads these)
    shade: () => ({ riverLava: _riverLava, riverSpill: _riverSpill, contElev: _contElev }),
  };
}

// HUD snapshot for the surface UI: in-combat flag + smash charge + equipped weapon.
function getCombatHud() {
  return { inCombat: !!arena, hp: arenaPlayerHP, smash: smashMeter, weapon: playerWeapon };
}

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
  isOnFoot,
  isArriving,
  flightDebug,
  isExiting,
  canTakeOff,
  startSurfaceExit,
  exitMorph,
  enterMorph,
};
