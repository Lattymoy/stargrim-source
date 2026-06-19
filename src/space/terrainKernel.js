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
let _lastBE = 0; // baseElev cache, shared by baseElev + riverCarve
export function baseElev(wx, wy) {
  _lastBE = (fbm(wx * 0.012, wy * 0.012, 3) - 0.5) * 22;
  return _lastBE;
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
  return z;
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
  return z;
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
  return z;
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
  return z;
}
export function riverField(wx, wy, aux) {
  if (aux) {
    aux.riverLava = 0;
    aux.riverSpill = 0;
  }
  const n = fbm(wx * RVF, wy * RVF, 91);
  const e = 7;
  const nx = (fbm((wx + e) * RVF, wy * RVF, 91) - n) / e;
  const ny = (fbm(wx * RVF, (wy + e) * RVF, 91) - n) / e;
  const g = Math.hypot(nx, ny) + 1e-6;
  const dist = Math.abs(n - 0.5) / g; // ~world-units distance to the river centreline
  if (dist > RV_OUT) return 0;
  if (dist < RV_LAVA) {
    if (aux) {
      aux.riverLava = 1 - 0.25 * (dist / RV_LAVA); // hot, a touch cooler toward the bank
      aux.riverSpill = 1;
    }
    return RV_LVL; // flat glowing lava surface
  }
  if (dist < RV_RIM) {
    const t = (dist - RV_LAVA) / (RV_RIM - RV_LAVA); // 0 lava edge, 1 levee crest
    if (aux) aux.riverSpill = 1 - t; // inner bank near the lava catches its light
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
export function temperateField(wx, wy, aux) {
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
  h += riverCarve(wx, wy, h); // river valleys (gated to where the bed stays below sea level)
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
}

// ── composite height ──
export function elevAt(wx, wy) {
  let z = baseElev(wx, wy);
  if (barrenAmt > 0) z += barrenField(wx, wy) * barrenAmt;
  if (iceAmt > 0) z += iceField(wx, wy) * iceAmt;
  if (craterAmt > 0)
    z += (craterField(wx, wy) + megaCraterField(wx, wy) + giantCraterField(wx, wy)) * craterAmt;
  if (lavaAmt > 0) z += volcanoField(wx, wy) + riverField(wx, wy);
  if (tempAmt > 0) z += temperateField(wx, wy);
  return z;
}
export function roverGroundH(wx, wy, aux) {
  let z = baseElev(wx, wy);
  if (barrenAmt > 0) z += barrenField(wx, wy) * barrenAmt;
  if (iceAmt > 0) z += iceBase(wx, wy) * iceAmt;
  if (craterAmt > 0)
    z += (craterField(wx, wy) + megaCraterField(wx, wy) + giantCraterField(wx, wy)) * craterAmt;
  if (lavaAmt > 0) z += volcanoField(wx, wy) + riverField(wx, wy, aux);
  if (tempAmt > 0) z += temperateField(wx, wy);
  return z;
}

// ── render palette + surf-animation constants (moved from surfaceWorld for Step C) ──
export const ROCK = [96, 92, 98],
  ROCK_LO = 0.28, // slope where rock starts (flats below this stay dust)
  ROCK_HI = 0.85; // slope at which faces are full rock
export const SURF_SPD = 0.0016,
  SURF_KX = 0.02,
  SURF_KY = 0.028;
