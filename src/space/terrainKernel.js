// Terrain kernel: the canvas-free terrain compute that the main thread and (soon) the
// off-thread terrain worker will share. Pure math + per-surface lighting only -- no DOM, no
// module-wide game state -- so the exact same code can run on either thread and produce
// byte-identical output. Groundwork for the Renderer Performance Arc, where the terrain raster
// is ~93% of frame time and is being moved off the main thread.
//
// First brick: SUN (the lighting source of truth) + computeSun. The big terrain raster
// (renderTerrain + its ~25 pure field/noise helpers) lands here next, threaded off the
// per-surface state it currently reads from surfaceWorld.

// ── SUN: one source of truth. time-of-day drives azimuth/elevation/colour ──
export const SUN = {
  dir: [0, 0, 1],
  az: 0,
  el: 1,
  day: 1,
  intensity: 1,
  ambient: 0.3,
  lightCol: [255, 255, 255],
  skyCol: [18, 20, 30],
};

// Recompute SUN from a fixed time-of-day (tod: 0 = dawn, 0.5 = noon, 1 = dusk). Mutates SUN in
// place so every existing reference to it stays valid across both threads.
export function computeSun(tod) {
  const t = tod < 0 ? 0 : tod > 1 ? 1 : tod;
  const day = Math.sin(t * Math.PI);
  SUN.day = day;
  const el = 0.12 + day * 1.26;
  const az = (t - 0.5) * 2.1;
  const ce = Math.cos(el),
    se = Math.sin(el);
  SUN.dir = [Math.cos(az) * ce, Math.sin(az) * ce, se];
  SUN.az = az;
  SUN.el = el;
  SUN.intensity = 0.5 + 0.6 * day;
  SUN.ambient = 0.2 + 0.16 * day;
  SUN.lightCol = [255, (160 + 95 * day) | 0, (110 + 140 * day) | 0];
  const w = 1 - day;
  SUN.skyCol = [(16 + 46 * w) | 0, (20 + 22 * w + 10 * day) | 0, (32 + 10 * w + 24 * day) | 0];
}

// ── shared pure noise + helpers (moved verbatim from surfaceWorld; byte-identical) ──
export function hash(x, y, s) {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + (s | 0) * 144124211;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, y, s) {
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
export function fbm(x, y, s) {
  return (
    vnoise(x, y, s) * 0.6 +
    vnoise(x * 2.1, y * 2.1, s + 9) * 0.3 +
    vnoise(x * 4.3, y * 4.3, s + 17) * 0.1
  );
}

// ridged noise: peaks (=1) along the v=0.5 contours -> connected ridgelines, valleys between
export function ridged(x, y, s) {
  return 1 - Math.abs(vnoise(x, y, s) - 0.5) * 2;
}
export function ihash(i, j, s) {
  let n = (i * 374761393 + j * 668265263 + s * 1442695041) | 0;
  n = (n ^ (n >>> 13)) | 0;
  n = (n * 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
export function ss(a, b, x) {
  let t = (x - a) / (b - a);
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return t * t * (3 - 2 * t);
}
export function cellEdge(wx, wy, cs, s) {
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

export function mixc(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

// ── terrain constants (moved verbatim from surfaceWorld; single source for both threads) ──
export const CCS = 150; // average crater spacing
export const MCCS = 700; // mega-crater grid spacing (rare, far apart)
export const GCCS = 1700; // giant-crater grid spacing -- very rare, very large impacts
export const VCS = 1250, // volcano cell spacing (large, spread out)
  VPOOL = 0.4, // lava-lake radius as a fraction of the cone radius (broad, visible)
  VRIM = 0.48, // crater rim position as a fraction of the cone radius
  VAPRON = 1.5; // cone skirt extends to this * R, melting into the plains (0 height + 0 slope)
export const RVF = 0.0016, // river noise frequency (low -> sparse, long meanders)
  RV_LAVA = 22, // half-width of the glowing lava surface
  RV_RIM = 30, // half-width to the raised levee crest (steep inner bank LAVA..RIM)
  RV_OUT = 52, // half-width to the outer foot of the levee
  RV_LVL = -5, // lava surface height: slightly recessed but clearly visible obliquely
  RV_BANK = 9; // levee crest height above the surrounding ground
export const PEAK_H = 64, // mountain ranges rise up to ~this above the flatland
  PIT_D = 56; // pits / caverns drop up to ~this below
export const WATER_LVL = -6, // sea level (z): terrain below this is underwater
  DRAFT = 3.4, // z units the rover sits below the surface when afloat
  WATER_FLOOR = WATER_LVL - DRAFT, // resting z of a floating rover (proto WATER_FLOOR)
  WATER_DRAG = 2.2, // horizontal drag while afloat (felt slowdown; proto 1042)
  BOB_AMP = 0.7, // gentle idle bob of a floating rover (z; proto 1040)
  BOB_SPD = 0.0022, // bob speed (proto 1041)
  T_PEAK = 80, // mountain-range height
  T_BASIN = 34; // hilly-basin depression depth
export const RVF_T = 0.0013, // temperate river frequency (sparse meanders)
  RV_W = 15, // river channel half-width
  RV_BANKW = 20, // bank ramp width
  RV_DEPTH = 17; // channel cut depth (deep enough that lowland reaches dip below sea level)

// ── elevation fields + render-support, moved verbatim from surfaceWorld (read the
//    kernel constants + noise helpers above; biome amounts stay args via elevAt/roverGroundH) ──
export function baseElev(wx, wy) {
  return (fbm(wx * 0.012, wy * 0.012, 3) - 0.5) * 22;
}
export function craterField(wx, wy) {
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
  // the SAME carve elevAt applies -- one choke point, or the cache's gh == wz
  // identity splits off-ice
  return carveAt(wx, wy, z);
}
export function megaCraterField(wx, wy) {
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
  // the SAME carve elevAt applies -- one choke point, or the cache's gh == wz
  // identity splits off-ice
  return carveAt(wx, wy, z);
}
export function giantCraterField(wx, wy) {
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
  // the SAME carve elevAt applies -- one choke point, or the cache's gh == wz
  // identity splits off-ice
  return carveAt(wx, wy, z);
}
export function volcanoField(wx, wy) {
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
  // the SAME carve elevAt applies -- one choke point, or the cache's gh == wz
  // identity splits off-ice
  return carveAt(wx, wy, z);
}
/**
 * The river's glow signals as a pure piecewise function of DIST (world-units to the
 * centreline). Split out so the field and the terrain cache share ONE definition:
 * riverLava is a STEP at the lava edge, so it cannot be interpolated -- a cache stores
 * the continuous `dist` and re-derives through here, which puts the edge exactly where
 * the field puts it instead of smearing it across a cell. Writes into `aux`; no return.
 */
export function riverSignals(dist, aux) {
  aux.riverLava = 0;
  aux.riverSpill = 0;
  if (dist > RV_OUT) return;
  if (dist < RV_LAVA) {
    aux.riverLava = 1 - 0.25 * (dist / RV_LAVA); // hot, a touch cooler toward the bank
    aux.riverSpill = 1;
    return;
  }
  if (dist < RV_RIM) {
    const t = (dist - RV_LAVA) / (RV_RIM - RV_LAVA); // 0 lava edge, 1 levee crest
    aux.riverSpill = 1 - t; // inner bank near the lava catches its light
  }
}
/** World-units distance to the river centreline. Continuous -- the cacheable quantity. */
export function riverDist(wx, wy) {
  const n = fbm(wx * RVF, wy * RVF, 91);
  const e = 7;
  const nx = (fbm((wx + e) * RVF, wy * RVF, 91) - n) / e;
  const ny = (fbm(wx * RVF, (wy + e) * RVF, 91) - n) / e;
  const g = Math.hypot(nx, ny) + 1e-6;
  return Math.abs(n - 0.5) / g;
}
export function riverField(wx, wy, aux) {
  if (aux) {
    aux.riverLava = 0;
    aux.riverSpill = 0;
  }
  const dist = riverDist(wx, wy);
  if (aux) aux.riverDist = dist;
  if (dist > RV_OUT) return 0;
  if (aux) riverSignals(dist, aux);
  if (dist < RV_LAVA) return RV_LVL; // flat glowing lava surface
  if (dist < RV_RIM) {
    const t = (dist - RV_LAVA) / (RV_RIM - RV_LAVA); // 0 lava edge, 1 levee crest
    return RV_LVL + (RV_BANK - RV_LVL) * (t * t * (3 - 2 * t)); // steep inner bank
  }
  const t = (dist - RV_RIM) / (RV_OUT - RV_RIM); // 0 crest, 1 outer foot
  return RV_BANK * (1 - t * t * (3 - 2 * t)); // outer levee ramp, blends to ground (0 slope)
}
export function barrenField(wx, wy) {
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
export function iceField(wx, wy) {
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
function riverCarve(wx, wy, preH, baseH) {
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
  const landH = baseH + preH; // full land height here (baseH = baseElev at this sample, passed in)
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
export function temperateField(wx, wy, aux, baseH) {
  // continental macro (very low freq): land above sea, broad ocean basins below.
  const cont = fbm(wx * 0.0006, wy * 0.0006, 53);
  const contElev = (cont - 0.375) * 76; // >0 land (most of the map); <0 the rarer seas
  if (aux) aux.contElev = contElev; // stashed so the render can tell open ocean (macro-low) from inland water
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
  h += riverCarve(wx, wy, h, baseH); // river valleys (gated to where the bed stays below sea level)
  return h;
}

export function lavaHeat(wx, wy, aux) {
  if (aux) aux.lavaSpill = 0;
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
        if (aux) aux.lavaSpill = 1;
        const e = u / VPOOL; // 0 centre .. 1 lake edge
        return 1 - e * e; // hot lake centre
      }
      if (lakeHalo > 0 && aux) aux.lavaSpill = lakeHalo;
      return 0;
    }
  }
  return 0;
}

// ── per-surface biome amounts: set by configure() in createSurface, read by elevAt/roverGroundH ──
export let craterAmt = 0,
  barrenAmt = 0,
  iceAmt = 0,
  lavaAmt = 0,
  tempAmt = 0;
export function configure(cfg) {
  craterAmt = cfg.craterAmt;
  barrenAmt = cfg.barrenAmt;
  iceAmt = cfg.iceAmt;
  lavaAmt = cfg.lavaAmt;
  tempAmt = cfg.tempAmt;
  // NOTE: configure does NOT clear the settlement carve -- the raster worker
  // re-runs configure every frame to sync amounts, and wiping the carve there
  // would undo the version-gated hand-off. Surface setup clears it explicitly
  // (setSurfaceCarve(null)); a settlement bake clears, probes, then sets.
}

// ── composite height ──
export function elevAt(wx, wy) {
  const be = baseElev(wx, wy);
  let z = be;
  if (barrenAmt > 0) z += barrenField(wx, wy) * barrenAmt;
  if (iceAmt > 0) z += iceField(wx, wy) * iceAmt;
  if (craterAmt > 0)
    z += (craterField(wx, wy) + megaCraterField(wx, wy) + giantCraterField(wx, wy)) * craterAmt;
  if (lavaAmt > 0) z += volcanoField(wx, wy) + riverField(wx, wy);
  if (tempAmt > 0) z += temperateField(wx, wy, undefined, be);
  return carveAt(wx, wy, z);
}
export function roverGroundH(wx, wy, aux) {
  const be = baseElev(wx, wy);
  let z = be;
  if (barrenAmt > 0) z += barrenField(wx, wy) * barrenAmt;
  if (iceAmt > 0) z += iceBase(wx, wy) * iceAmt;
  if (craterAmt > 0)
    z += (craterField(wx, wy) + megaCraterField(wx, wy) + giantCraterField(wx, wy)) * craterAmt;
  if (lavaAmt > 0) z += volcanoField(wx, wy) + riverField(wx, wy, aux);
  if (tempAmt > 0) z += temperateField(wx, wy, aux, be);
  // the SAME carve elevAt applies -- one choke point, or the cache's gh == wz
  // identity splits off-ice
  return carveAt(wx, wy, z);
}

// ── SETTLEMENT CARVE -- terrain reshaped to accept roads and city platforms ──
//
// The Settlement Arc's integration contract, applied HERE and nowhere else:
// elevAt and roverGroundH both run carveAt as their final step, so every
// consumer -- the live raster, the cache bake, both workers -- inherits the
// carved ground from one choke point and the cache's gh == wz identity can
// never split. The kernel stays dependency-free: settlement modules COMPUTE
// the flat data (road samples + city platforms) and hand it over; this side
// only indexes and blends.
//
// Data comes as flat arrays for structured-clone speed to the workers:
//   roads:  Float32Array, stride 6 -- [x, y, roadZ, pavedHalf, corridor, skirt]
//           per sample (pavedHalf is the driving band; corridor the flatten
//           reach; skirt the blend back to natural)
//   cities: Float32Array, stride 6 -- [cx, cy, hx, hy, platformZ, skirt]
// Inside a road corridor the ground BECOMES the road; across the skirt it
// smoothsteps back to natural. City platforms likewise (rect + skirt). A city
// wins over any road inside its rect (links terminate at the gates anyway);
// overlapping roads resolve nearest-centreline-first.

const CARVE_CELL = 256; // spatial hash cell; must exceed max corridor + skirt
let carveRoads = null; // Float32Array stride 5
let carveCities = null; // Float32Array stride 6
let carveIndex = null; // Map<cellKey, Int32Array of road sample indices>
let carveVersion = 0; // bumped by setSurfaceCarve; lets a worker host ship the data once
const carveKey = (ci, cj) => ci * 73856093 + cj * 19349663;

/** Install (or clear, with null) the surface's settlement carve data.
 *  configure() clears it too: a new surface must never read a stale carve,
 *  and a settlement bake must probe UNCARVED ground to stay deterministic. */
export function setSurfaceCarve(data) {
  carveVersion++;
  carveRoads = data && data.roads && data.roads.length ? data.roads : null;
  carveCities = data && data.cities && data.cities.length ? data.cities : null;
  carveIndex = null;
  if (!carveRoads) return;
  // index each sample into every cell its influence disc touches, so a query
  // reads exactly ONE bucket -- a miss is a single Map.get on the hot path
  const buckets = new Map();
  const n = (carveRoads.length / 6) | 0;
  for (let i = 0; i < n; i++) {
    const x = carveRoads[i * 6],
      y = carveRoads[i * 6 + 1];
    const r = carveRoads[i * 6 + 4] + carveRoads[i * 6 + 5];
    const c0 = Math.floor((x - r) / CARVE_CELL),
      c1 = Math.floor((x + r) / CARVE_CELL);
    const j0 = Math.floor((y - r) / CARVE_CELL),
      j1 = Math.floor((y + r) / CARVE_CELL);
    for (let ci = c0; ci <= c1; ci++)
      for (let cj = j0; cj <= j1; cj++) {
        const k = carveKey(ci, cj);
        let b = buckets.get(k);
        if (!b) buckets.set(k, (b = []));
        b.push(i);
      }
  }
  carveIndex = new Map();
  for (const [k, arr] of buckets) carveIndex.set(k, Int32Array.from(arr));
}

/** The current carve as shippable data, for the worker hosts: they post it to
 *  a worker ONCE per version and per-frame messages carry only the version. */
export function getSurfaceCarve() {
  return { v: carveVersion, roads: carveRoads, cities: carveCities };
}

/** The road-corridor blend -- the Settlement Arc's carve contract, single-homed
 *  here so the network layer and the terrain read the SAME math. Inside the
 *  corridor the ground is the road; across the skirt it eases back. */
export function carveHeight(sample, dist, naturalZ) {
  if (dist <= sample.corridor) return sample.roadZ;
  const t = Math.min(1, (dist - sample.corridor) / sample.skirt);
  const e = t * t * (3 - 2 * t); // smoothstep out to untouched ground
  return sample.roadZ + (naturalZ - sample.roadZ) * e;
}

const carveSample = { roadZ: 0, corridor: 0, skirt: 0 }; // reused, allocation-free
function carveAt(wx, wy, z) {
  // cities first: a platform owns its rect outright
  if (carveCities) {
    const m = (carveCities.length / 6) | 0;
    for (let i = 0; i < m; i++) {
      const o = i * 6;
      const dx = Math.abs(wx - carveCities[o]),
        dy = Math.abs(wy - carveCities[o + 1]);
      const hx = carveCities[o + 2],
        hy = carveCities[o + 3];
      const sk = carveCities[o + 5];
      if (dx > hx + sk || dy > hy + sk) continue;
      const pz = carveCities[o + 4];
      const d = Math.max(dx - hx, dy - hy); // <= 0 inside the platform rect
      if (d <= 0) return pz;
      const t = Math.min(1, d / sk);
      const e = t * t * (3 - 2 * t);
      return pz + (z - pz) * e;
    }
  }
  if (!carveIndex) return z;
  const b = carveIndex.get(carveKey(Math.floor(wx / CARVE_CELL), Math.floor(wy / CARVE_CELL)));
  if (!b) return z;
  // nearest centreline sample wins; beyond corridor + skirt a sample is silent
  let bi = -1,
    bd = Infinity;
  for (let k = 0; k < b.length; k++) {
    const o = b[k] * 6;
    const dx = wx - carveRoads[o],
      dy = wy - carveRoads[o + 1];
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bd && d <= carveRoads[o + 4] + carveRoads[o + 5]) {
      bd = d;
      bi = o;
    }
  }
  if (bi < 0) return z;
  carveSample.roadZ = carveRoads[bi + 2];
  carveSample.corridor = carveRoads[bi + 4];
  carveSample.skirt = carveRoads[bi + 5];
  return carveHeight(carveSample, bd, z);
}

// ── settlement ground MATERIAL, for the raster's colour step ────────────────
// 0 none · 1 paved driving band · 2 shoulder (paved edge -> corridor) ·
// 3 city platform. Same spatial index as carveAt; the skirt is ground, so it
// stays 0 and keeps the terrain's own colour under the height blend.
export const SETTLE_MAT = { NONE: 0, PAVED: 1, SHOULDER: 2, PLATFORM: 3 };
export function carveMatAt(wx, wy) {
  if (carveCities) {
    const m = (carveCities.length / 6) | 0;
    for (let i = 0; i < m; i++) {
      const o = i * 6;
      const dx = Math.abs(wx - carveCities[o]),
        dy = Math.abs(wy - carveCities[o + 1]);
      if (dx <= carveCities[o + 2] && dy <= carveCities[o + 3]) return SETTLE_MAT.PLATFORM;
    }
  }
  if (!carveIndex) return SETTLE_MAT.NONE;
  const b = carveIndex.get(carveKey(Math.floor(wx / CARVE_CELL), Math.floor(wy / CARVE_CELL)));
  if (!b) return SETTLE_MAT.NONE;
  let bi = -1,
    bd = Infinity;
  for (let k = 0; k < b.length; k++) {
    const o = b[k] * 6;
    const dx = wx - carveRoads[o],
      dy = wy - carveRoads[o + 1];
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bd) {
      bd = d;
      bi = o;
    }
  }
  if (bi < 0) return SETTLE_MAT.NONE;
  if (bd <= carveRoads[bi + 3]) return SETTLE_MAT.PAVED;
  if (bd <= carveRoads[bi + 4]) return SETTLE_MAT.SHOULDER;
  return SETTLE_MAT.NONE;
}

// settlement ground colours (Settlement Arc S3): worn paving, gravel shoulder,
// city foundation concrete. Deliberately close to roadPalette's family so the
// tuners and the surface read as one material world.
const SETTLE_PAVED = [88, 88, 94];
const SETTLE_SHOULDER = [109, 100, 88];
const SETTLE_PLATFORM = [126, 124, 120];

// ── render palette + surf-animation constants (moved from surfaceWorld for Step C) ──
export const ROCK = [96, 92, 98],
  ROCK_LO = 0.28, // slope where rock starts (flats below this stay dust)
  ROCK_HI = 0.85; // slope at which faces are full rock
export const SURF_SPD = 0.0016,
  SURF_KX = 0.02,
  SURF_KY = 0.028;

// ── terrain raster: the per-pixel terrain render, moved from surfaceWorld (Step C). The blit
//    (putImageData) stays on the main thread; this fills terData32/depthBuf/heightBuf. Per-frame
//    inputs + the per-surface palette + output buffers arrive via ctx (worker-ready). ──
let nowT = 0; // animation clock (lava crust / foam drift), set per frame from ctx.nowT
const _terrAux = { riverLava: 0, riverSpill: 0, lavaSpill: 0, contElev: 0, riverDist: 0 };

// ── THE FIELD CHUNK ────────────────────────────────────────────────────────────────────
// A baked chunk of the static field (see terrainCache.js, which builds them). The sampler
// lives in the kernel because rasterTerrain reads it and the kernel must not import the
// cache -- that would be a cycle, and a second copy of the bilinear law would be a silent
// twin. terrainCache re-exports these so callers have one import site.
// _pinned is the API's chunk; _chunk is the HOT SLOT the march actually reads. They are
// separate on purpose: _chunk is seeded with a real chunk's shape by setFieldChunk and is
// the ONLY binding the raster loads from, so its type feedback stays monomorphic whether a
// chunk arrived by pin or by grid resolve. Reading straight out of _grid.slots[] instead --
// an array holding nulls AND chunks, so typed generically -- makes every property load in
// sampleChunk megamorphic and costs 117ms a frame, more than the cached raster costs in
// total. Same object, same arithmetic; only the binding it arrives through differs.
let _pinned = null;
let _chunk = null;
/** Install a baked chunk, or null to go back to evaluating the field live. */
export function setFieldChunk(c) {
  _pinned = c;
  _chunk = c;
}
export function getFieldChunk() {
  return _pinned;
}

// ── THE RESIDENCY GRID ─────────────────────────────────────────────────────────────────
// A chunk is 512 units of ground at 0.5u; the view spans ~768, so more than one must be
// resident and the march has to pick the right one PER SAMPLE. That resolve is in the
// hottest loop in the renderer, so it is direct-mapped rather than a Map lookup or a
// search: 4x4 slots on (ci&3, cj&3), covering 2048 units against a 768-unit view, so two
// live chunks can never collide. The slot's own ci/cj are checked anyway -- a stale
// occupant must read as a miss and fall through to live evaluation, never as a wrong
// chunk, which would draw a different piece of the planet.
let _grid = null;
export function setFieldGrid(g) {
  _grid = g;
}
export function getFieldGrid() {
  return _grid;
}
/** The resident chunk covering (wx,wy), or null. Writes the hot slot as it resolves. */
function chunkFor(wx, wy) {
  if (_grid === null) return _chunk;
  const ci = Math.floor(wx * _grid.inv),
    cj = Math.floor(wy * _grid.inv);
  const c = _grid.slots[((ci & 3) << 2) | (cj & 3)];
  _chunk = c !== null && c.ci === ci && c.cj === cj ? c : null;
  return _chunk;
}
export function makeSample() {
  return {
    wz: 0,
    gh: 0,
    cv: 0,
    contElev: 0,
    lavaG: 0,
    lavaSpill: 0,
    riverLava: 0,
    riverSpill: 0,
  };
}
/** True if (wx,wy) has a full bilinear neighbourhood inside the chunk. */
export function chunkCovers(c, wx, wy) {
  const fx = (wx - c.x0) * c.inv,
    fy = (wy - c.y0) * c.inv;
  return fx >= 0 && fy >= 0 && fx < c.n - 1 && fy < c.n - 1;
}
function bi8(a, o, o2, w00, w10, w01, w11) {
  return (a[o] * w00 + a[o + 1] * w10 + a[o2] * w01 + a[o2 + 1] * w11) / 255;
}
/**
 * Bilinear-sample every present channel into `out`. Returns false and leaves `out`
 * untouched when the point is outside, so a caller falls through to live evaluation at a
 * chunk edge instead of clamping and inventing terrain.
 */
export function sampleChunk(c, wx, wy, out) {
  const fx = (wx - c.x0) * c.inv,
    fy = (wy - c.y0) * c.inv;
  if (!(fx >= 0 && fy >= 0 && fx < c.n - 1 && fy < c.n - 1)) return false;
  const i = fx | 0,
    j = fy | 0,
    tx = fx - i,
    ty = fy - j;
  const n = c.n,
    o = j * n + i,
    o2 = o + n;
  const w00 = (1 - tx) * (1 - ty),
    w10 = tx * (1 - ty),
    w01 = (1 - tx) * ty,
    w11 = tx * ty;
  out.wz = c.wz[o] * w00 + c.wz[o + 1] * w10 + c.wz[o2] * w01 + c.wz[o2 + 1] * w11;
  out.gh = c.gh ? c.gh[o] * w00 + c.gh[o + 1] * w10 + c.gh[o2] * w01 + c.gh[o2 + 1] * w11 : out.wz;
  out.cv = c.cv ? c.cv[o] * w00 + c.cv[o + 1] * w10 + c.cv[o2] * w01 + c.cv[o2 + 1] * w11 : 0;
  out.contElev = c.contElev
    ? c.contElev[o] * w00 +
      c.contElev[o + 1] * w10 +
      c.contElev[o2] * w01 +
      c.contElev[o2 + 1] * w11
    : 0;
  if (c.lavaG) {
    out.lavaG = c.lavaG[o] * w00 + c.lavaG[o + 1] * w10 + c.lavaG[o2] * w01 + c.lavaG[o2 + 1] * w11;
    out.lavaSpill = bi8(c.lavaSpill, o, o2, w00, w10, w01, w11);
    riverSignals(
      c.riverDist[o] * w00 +
        c.riverDist[o + 1] * w10 +
        c.riverDist[o2] * w01 +
        c.riverDist[o2 + 1] * w11,
      out,
    );
  } else {
    out.lavaG = 0;
    out.lavaSpill = 0;
    out.riverLava = 0;
    out.riverSpill = 0;
  }
  return true;
}
const _cs = makeSample(); // the raster's reusable sample out-param
function surfPhase(wx, wy) {
  return 0.5 + 0.5 * Math.sin(wx * SURF_KX + wy * SURF_KY - nowT * SURF_SPD);
}
export function rasterTerrain(ctx) {
  const {
    cam,
    camZ,
    camVert,
    camShX,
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
  } = ctx;
  nowT = ctx.nowT;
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
  // THE NEAR CLIP MUST CLEAR THE GROUND IT LANDS ON (Mac 2026-07-20: "with large tall
  // structures it warps"). NEARr is the relY whose projection lands on the LAST ROW when
  // the surface sits at camera height -- it is derived for dh = 0, with a flat 14u margin.
  // Ground standing dh above the camera projects HS/CTs = T_HS/T_CT = ~2.06 world-units
  // further back per unit of height, so 14u of margin only covers dh <= 6.8u. Anything
  // genuinely tall behind the rover puts a column's FIRST march sample above the last row,
  // and the span fill paints that ONE sample's colour over every row beneath it: measured
  // beside a 120u cone, the bottom of every column was a single flat run -- median 58,
  // max 93 of 478 rows, where a plain measures 0. That is the warp.
  // So the start WALKS BACK until the ground there projects at or below the last row. The
  // analytic correction (TBH - sY)/CTs is deliberately not used: it is exact only for
  // constant height, and on a cone flank it leaps straight over the clearing band and
  // keeps climbing. A fixed backstep cannot skip that band. A clearing start always exists
  // (brute-scanned at 4u across the cone sweep: 0 columns without one), and the reach is
  // bounded by the worst local rise any field produces within 500u -- SCORCHED's cone at
  // 121u = 250u of reach, the largest of the five -- rounded up to 320.
  const NEAR_DR = 32,
    NEAR_MAXEXT = 320;
  const FARr = -HORIZON / (T_CT * ZV) - 120 / ZV;
  const FOGINV = 1 / -FARr;
  const e = 2.2;
  for (let sx = 0; sx < TBW; sx++) {
    const wx = cam.x + camShX + ((sx - TBW / 2) * RS) / ZV;
    let yhigh = TBH;
    let step = 2.0;
    // one probe on level ground (it clears immediately and nearR stays NEARr, so the
    // frame is byte-identical there); only a column with something tall behind it pays
    // for more, and only as far back as that thing is tall.
    let nearR = NEARr;
    for (let ext = 0; ; ext += NEAR_DR) {
      const _py0 = cam.y + nearR;
      const _c0 = _grid !== null ? chunkFor(wx, _py0) : _pinned;
      const _gz = _c0 !== null && sampleChunk(_c0, wx, _py0, _cs) ? _cs.wz : elevAt(wx, _py0);
      const _gs = tempAmt > 0 && _gz < WATER_LVL ? WATER_LVL : _gz;
      if (HORs + nearR * CTs - (_gs - camZ - camVert) * HS >= TBH) break;
      if (ext >= NEAR_MAXEXT) break;
      nearR += NEAR_DR;
    }
    const _p0y = cam.y + nearR + step;
    // THE COLUMN HOLDS ITS CHUNK. ci is loop-invariant down a column (wx is fixed) and cj
    // moves only when the march crosses a boundary -- once per ~128 steps through a 256u
    // chunk. So the chunk is held and re-resolved ONLY on a miss, turning ~86k lookups a
    // frame into a few thousand. Every probe below reuses it: sampleChunk validates its own
    // bounds and returns false outside, so an off-chunk probe falls through to live
    // evaluation exactly as before -- correctness never depends on the held guess.
    if (_grid !== null) _chunk = chunkFor(wx, _p0y);
    else _chunk = _pinned;
    let _cc = _chunk;
    let prevWz = _cc !== null && sampleChunk(_cc, wx, _p0y, _cs) ? _cs.wz : elevAt(wx, _p0y);
    let lastShf = 1,
      shTick = true; // march on alternate depth steps, reuse between (depth coherence)
    for (let relY = nearR; relY > FARr && yhigh > 0; relY -= step) {
      const wy = cam.y + relY;
      // THE CHUNK PATH: every field value this sample needs, read back from the bake. A
      // point outside the chunk falls through to live evaluation rather than clamping, so
      // an edge is a slower frame and never invented terrain.
      let hit = _cc !== null && sampleChunk(_cc, wx, wy, _cs);
      if (!hit && _grid !== null) {
        // crossed out of the held chunk (or it was never resident): resolve once, here
        _chunk = chunkFor(wx, wy);
        _cc = _chunk;
        hit = _cc !== null && sampleChunk(_cc, wx, wy, _cs);
      }
      const _csLavaG = hit ? _cs.lavaG : 0;
      if (hit) {
        _terrAux.riverLava = _cs.riverLava;
        _terrAux.riverSpill = _cs.riverSpill;
        _terrAux.lavaSpill = _cs.lavaSpill;
        _terrAux.contElev = _cs.contElev; // the shader reads this off _terrAux further down
      }
      const rvH = hit ? 0 : lavaAmt > 0 ? riverField(wx, wy, _terrAux) : 0;
      const rvLava = _terrAux.riverLava;
      const rvSpill = _terrAux.riverSpill;
      // baseElev is HOISTED (it was the leftmost term, so it already evaluated first —
      // order is unchanged). It is now passed to temperateField explicitly instead of
      // being read back through shared module state, so the sum's terms can no longer
      // couple to each other through evaluation order.
      let cvEff, wz;
      if (hit) {
        cvEff = _cs.cv * craterAmt; // cv is a SHADING input too (the bowl AO below), not just height
        wz = _cs.wz;
      } else {
        const beZ = baseElev(wx, wy);
        const baseZ =
          beZ +
          (barrenAmt > 0 ? barrenField(wx, wy) * barrenAmt : 0) +
          (iceAmt > 0 ? iceField(wx, wy) * iceAmt : 0) +
          (lavaAmt > 0 ? volcanoField(wx, wy) : 0) +
          (tempAmt > 0 ? temperateField(wx, wy, _terrAux, beZ) : 0) +
          rvH;
        const cv =
          craterAmt > 0
            ? craterField(wx, wy) + megaCraterField(wx, wy) + giantCraterField(wx, wy)
            : 0;
        cvEff = cv * craterAmt; // crater contribution: negative in bowls, + on rims
        wz = baseZ + cvEff;
      }
      // TEMPERATE water: below sea level the visible surface is the flat water plane, not the
      // terrain (which becomes the lake/sea bed driving the water's depth colour).
      const underwater = tempAmt > 0 && wz < WATER_LVL;
      const surfH = underwater ? WATER_LVL : wz;
      let sY = (HORs + relY * CTs - (surfH - camZ - camVert) * HS) | 0;
      if (sY < yhigh) {
        const dzx =
          ((_chunk !== null && sampleChunk(_chunk, wx + e, wy, _cs) ? _cs.wz : elevAt(wx + e, wy)) -
            wz) /
          e;
        const dzy = (prevWz - wz) / step;
        const nl = Math.hypot(dzx, dzy, 1);
        let diff = (-dzx * dir[0] - dzy * dir[1] + dir[2]) / nl;
        if (diff < 0) diff = 0;
        let shf = 1;
        if (tanEl < 2.2) {
          if (shTick) {
            let md = 4;
            for (let k = 0; k < 3; k++) {
              const px = wx + sux * md,
                py = wy + suy * md;
              const ph =
                _chunk !== null && sampleChunk(_chunk, px, py, _cs) ? _cs.gh : roverGroundH(px, py);
              if (ph > wz + tanEl * md + 0.8) {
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
        // settlement ground (S3): paved band, shoulder and city platform take
        // their material colour; the skirt stays terrain (mat 0), so the
        // carve's height blend wears the biome's own ground. The lookup is
        // gated on the index existing -- worlds without a layout pay one
        // null check per pixel and nothing else.
        let settleMat = 0;
        if (carveIndex !== null || carveCities !== null) {
          settleMat = carveMatAt(wx, wy);
          if (settleMat === 1) {
            cr = SETTLE_PAVED[0];
            cg = SETTLE_PAVED[1];
            cb = SETTLE_PAVED[2];
          } else if (settleMat === 2) {
            cr = SETTLE_SHOULDER[0];
            cg = SETTLE_SHOULDER[1];
            cb = SETTLE_SHOULDER[2];
          } else if (settleMat === 3) {
            cr = SETTLE_PLATFORM[0];
            cg = SETTLE_PLATFORM[1];
            cb = SETTLE_PLATFORM[2];
          }
        }
        // slope-based rock vs dust: steep BARREN faces read as exposed rock; flats dusty.
        let rockW = 0,
          texC = 1,
          warp = 0;
        if (settleMat === 0 && barrenAmt > 0) {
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
          // the chunk carries lavaHeat's return and its halo; _terrAux was filled above
          lavaG = hit ? _csLavaG : lavaHeat(wx, wy, _terrAux); // crater lake
          lavaSpill = _terrAux.lavaSpill;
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
          // shore treatment: OCEANS (coastal lowland, contElev near/below the macro sea) get
          // a sand beach leading into the water; inland lakes/ponds/rivers get only a thin
          // damp line, no sand.
          const aboveW = wz - WATER_LVL;
          if (_terrAux.contElev < WATER_LVL + 10) {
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
          if (_terrAux.contElev < WATER_LVL && depth < 10) {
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
}
