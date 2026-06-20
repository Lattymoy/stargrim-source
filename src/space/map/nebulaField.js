// Nebula field — the shared DNA behind the map backgrounds (universe / galaxy /
// system), so all three views draw the same nebula. Tuned + locked in
// `prototypes/nebula-flow.html`; this module is the game-side source of truth.
//
// ONE continuous worldspace field, not a scatter of separate clouds (that read as
// disconnected clumps — see abandoned-explorations). The cohesion is a curl-noise FLOW
// warp that streams the sample coords along flow lines (the gas swirls + connects); a
// low-freq density ENVELOPE shapes the big forms and the voids; optional ridged
// filaments + dust lanes ride the flowed coords. Emissive: `sampleNebula` returns the
// additive [r,g,b] to lay over the deep-space base.

import { fbm, randSeed } from '../celestial/noise.js';
import { NEBULA_PALETTES } from '../celestial/palette.js';

const PAL_KEYS = Object.keys(NEBULA_PALETTES);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Shared seed for the one master worldspace field. The universe view samples it in
// universe worldspace; the galaxy view samples it around a per-galaxy anchor — same
// seed so the structure is one field across scales (the cross-scale reflect).
export const NEB_FIELD_SEED = 0x9e3b71;

// Canonical universe-unit -> field-unit scale: the ONE mapping that places a galaxy
// at its universe coordinate inside the master field. The cross-scale reflect depends
// on the universe view, the galaxy-view anchor, and the system-view anchor all using
// THIS value, so they sample the same point as you warp in. Tune the universe form
// scale here (all scales follow, which is what keeps the reflect locked).
export const FIELD_PER_U = 14;

// Canonical galaxy-local-unit -> field-unit scale: the galaxy view samples the field at
// (galaxyAnchor + localCoord * FIELD_PER_GAL), so a system at galaxy-local position Ps
// sits at field (galaxyAnchor + Ps * FIELD_PER_GAL). The system-view skybox centres on
// THAT point, so warping galaxy -> system magnifies the same gas (the reflect, inner half).
export const FIELD_PER_GAL = 42;

/**
 * The shared field anchor for a galaxy. Both the galaxy view and the system-view skybox
 * derive the galaxy's position in the master field from this ONE function, so they agree.
 * When the galaxy's universe coordinate is known, the anchor is position-correct (it sits
 * where the universe view drew the galaxy); otherwise it falls back to a stable per-galaxy
 * seed-derived patch (still self-consistent across the galaxy + its systems).
 * @param {number} galaxySeed
 * @param {number} [galaxyX]  the galaxy's universe x
 * @param {number} [galaxyY]  the galaxy's universe y
 * @returns {[number, number]} field-space anchor
 */
export function galaxyFieldAnchor(galaxySeed, galaxyX, galaxyY) {
  if (galaxyX != null && galaxyY != null) return [galaxyX * FIELD_PER_U, galaxyY * FIELD_PER_U];
  const s = galaxySeed >>> 0;
  return [randSeed(s, 101) * 1e4, randSeed(s, 102) * 1e4];
}

/**
 * LOCKED continuous-field tuning (Mac, 2026-06-19) — the canonical nebula look: soft
 * flowing nebulosity, abyss palette, ridged filaments + dust off (the flow + envelope +
 * hot cores carry it). `fbm` here returns ~[0.04, 0.46], which the thresholds assume.
 */
export const NEBULA_TUNING = {
  flowFreq: 0.02, // curl-flow scale (low = big sweeping flows)
  flowAmt: 40, // flow strength (×6 internally so this reads on a sane scale)
  flowIter: 4, // flow-warp iterations
  envFreq: 0.02, // envelope scale (big forms)
  envLo: 0, // void cutoff
  envHi: 0.35, // fill point
  filFreq: 2.85, // filament frequency (only used when ridge > 0)
  ridge: 0, // ridged-filament amount (0 = off)
  dust: 0, // dust-lane darkening (0 = off)
  thr: 0.03, // emission threshold
  soft: 0.8, // emission softness
  dens: 2.6, // density / emission gain
  hot: 1.5, // hot-core brightness
  bri: 0.68, // brightness
  palette: 'abyss',
  palRand: false,
};

/** curl of a noise potential — a divergence-free flow field. */
function flowVec(x, y, f, seed) {
  const e = 0.6;
  const n1 = fbm(x * f, (y + e) * f, seed + 91, 2),
    n2 = fbm(x * f, (y - e) * f, seed + 91, 2);
  const n3 = fbm((x + e) * f, y * f, seed + 91, 2),
    n4 = fbm((x - e) * f, y * f, seed + 91, 2);
  return [n1 - n2, -(n3 - n4)];
}

/** Resolve the palette (optionally blended by region). */
function cloudPalette(x, y, T, seed) {
  if (T.palStops) return T.palStops; // explicit 3-stop [r,g,b] override (per-galaxy hue)
  if (!T.palRand) return NEBULA_PALETTES[T.palette];
  const k = fbm(x * 0.05, y * 0.05, seed + 200, 2);
  return NEBULA_PALETTES[PAL_KEYS[Math.min(PAL_KEYS.length - 1, (k * PAL_KEYS.length) | 0)]];
}

/**
 * Continuous nebula emission at a worldspace point. Returns the additive [r,g,b]
 * contribution to lay over the deep-space base (caller scales by gain + clamps); ZERO
 * outside any form. Verbatim of the locked harness field.
 * @param {number} wx
 * @param {number} wy
 * @param {number} seed  field seed (per-galaxy anchor handles regional variety)
 * @param {typeof NEBULA_TUNING} T
 * @returns {[number, number, number]}
 */
export function sampleNebula(wx, wy, seed, T) {
  // 1. flow warp — stream the coords along the curl field (the cohesion). The raw curl
  // gradient is small, so scale it up (×6) to get visible streaming at sane flowAmt.
  let x = wx,
    y = wy;
  for (let i = 0; i < T.flowIter; i++) {
    const v = flowVec(x, y, T.flowFreq, seed);
    x += v[0] * T.flowAmt * 6;
    y += v[1] * T.flowAmt * 6;
  }
  // 2. envelope — big forms vs voids
  let env = fbm(x * T.envFreq, y * T.envFreq, seed + 1, 4);
  env = clamp01((env - T.envLo) / Math.max(0.02, T.envHi - T.envLo));
  env = env * env * (3 - 2 * env);
  if (env <= 0.002) return [0, 0, 0];
  // 3. mid density + (optional) ridged filaments riding the flowed coords
  const baseN = fbm(x * (T.envFreq * 3.4), y * (T.envFreq * 3.4), seed + 10, 5);
  let dens = baseN * 0.9;
  if (T.ridge > 0) {
    const rn = fbm(x * T.filFreq, y * T.filFreq, seed + 20, 5);
    dens += Math.pow(1 - Math.abs(2 * rn - 1), 3) * T.ridge;
  }
  dens *= env;
  // 4. (optional) dust lanes carve dark channels
  if (T.dust > 0) {
    const du = fbm(x * (T.filFreq * 0.7) + 13, y * (T.filFreq * 0.7) + 7, seed + 40, 3);
    dens *= Math.max(0, 1 - Math.max(0, du - 0.5) * T.dust);
  }
  // 5. emission shaping
  let e = (dens - T.thr) / Math.max(0.02, T.soft);
  e = clamp01(e);
  e = e * e * (3 - 2 * e);
  const inten = e * T.dens;
  if (inten <= 0.002) return [0, 0, 0];
  // 6. palette ramp (cool→warm by intensity) + hot cores
  const cols = cloudPalette(wx, wy, T, seed);
  const tt = Math.min(1, inten / 0.9);
  let cr, cg, cb;
  if (tt < 0.5) {
    const k = tt / 0.5;
    cr = cols[0][0] + (cols[1][0] - cols[0][0]) * k;
    cg = cols[0][1] + (cols[1][1] - cols[0][1]) * k;
    cb = cols[0][2] + (cols[1][2] - cols[0][2]) * k;
  } else {
    const k = (tt - 0.5) / 0.5;
    cr = cols[1][0] + (cols[2][0] - cols[1][0]) * k;
    cg = cols[1][1] + (cols[2][1] - cols[1][1]) * k;
    cb = cols[1][2] + (cols[2][2] - cols[1][2]) * k;
  }
  const h = Math.max(0, inten - 0.7) * T.hot;
  cr += (255 - cr) * h;
  cg += (245 - cg) * h;
  cb += (225 - cb) * h;
  const a = Math.min(1, inten * T.bri);
  return [cr * a, cg * a, cb * a];
}
