// ── THE FIGURE: the on-foot pilot as an omnidirectional VOXEL model ───────
// Recreates the standing soldier reference 1:1 in our voxel pixel-art system
// (the same box/face geometry + renderRoverSprite rasterizer the rover and
// the walker ride). NOT hand-drawn per-facing bitmaps -- a true 3D model
// that renders at ANY heading, sun-shaded and band-quantized by the shared
// renderer, so it turns with the camera like everything else on the surface.
//
// Reference (uploads/15170.png, top-left pose): a tactical human, ~7 heads
// tall, standing at ease -- helmeted head, broad shoulders, arms hanging at
// the sides with a faint gap then meeting near the hip, waist taper, boots
// shoulder-width apart. Measured silhouette profile (height-normalized,
// width as % of total height) drove the proportions below:
//   crown .00  shoulders .15-.25 (~26%)  chest+arms .30-.45 (~30%, widest)
//   waist .50 (~21%)  hips .55-.65 (~23%)  legs .65-.93  boots .93-1.0
//
// Frame: z up (0 = ground, ~16 = crown), x = left/right, y = depth (+y is
// forward, the facing the model walks toward). Everything is axis-aligned
// boxes -- voxels -- so the read stays crisp at surface scale.

import { renderRoverSprite } from './rover.js';

// ── palette: the silhouette identity is DARK; tonal separation only exists
// so the 3D form reads when the figure turns. Near-black cool grays with a
// faint top-light; gear/boots/helmet a hair deeper. flatBlack collapses it
// all to one ink for a literal silhouette read (tuner toggle / distance). ──
export function figurePalette(opt = {}) {
  if (opt.flatBlack) {
    const k = [14, 15, 19];
    return { skin: k, suit: k, suitD: k, gear: k, boot: k, helm: k, visor: k };
  }
  return {
    suit: [40, 43, 51], // fatigues: the main body tone
    suitD: [28, 30, 37], // shadow plane of the suit
    gear: [33, 35, 43], // vest / webbing bulk over the chest
    boot: [22, 23, 29], // boots + gloves, the deepest tone
    helm: [30, 32, 39], // helmet shell
    visor: [52, 56, 66], // faint brow/visor band -- the only "lit" read
    skin: [46, 44, 48], // (face under brim, barely separated)
  };
}

// ── the model. Returns a face list for renderRoverSprite. ──
// dims: optional proportion multipliers (all default 1):
//   tall, shoulderW, chestD, armT, legT, hipW, headS  -- the tuner dials.
export function buildFigure(P, dims = {}) {
  const faces = [];
  const D = {
    tall: 1,
    shoulderW: 1,
    chestD: 1,
    armT: 1,
    legT: 1,
    hipW: 1,
    headS: 1,
    ...dims,
  };
  // box(x0,x1,y0,y1,z0,z1, top, side, bot?) -> 6 voxel faces with normals
  function face(p, b, n) {
    faces.push({ p, b, n, w: null });
  }
  function box(x0, x1, y0, y1, z0, z1, top, side, bot) {
    bot = bot || side;
    const c = [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ];
    face([c[4], c[5], c[6], c[7]], top, [0, 0, 1]);
    face([c[3], c[2], c[1], c[0]], bot, [0, 0, -1]);
    face([c[1], c[2], c[6], c[5]], side, [1, 0, 0]);
    face([c[0], c[4], c[7], c[3]], side, [-1, 0, 0]);
    face([c[3], c[7], c[6], c[2]], side, [0, 1, 0]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0]);
  }
  const T = D.tall;
  const z = (v) => v * T; // vertical scale dial
  // measured half-extents (frac of H): torso ~1.7, shoulder+arm ~2.4, so
  // arms bulge ~0.7 beyond the torso edge and sit flush against it.

  // ── LEGS: straight, lean-ish (military but not stocky), small inseam
  // gap, boots a touch apart and pointed forward (+y). ──
  const legCx = 0.84 * D.hipW;
  const thighHW = 0.66 * D.legT,
    shinHW = 0.58 * D.legT;
  for (const s of [-1, 1]) {
    const cx = s * legCx;
    box(cx - 0.66, cx + 0.66, -1.35, 1.6, z(0.0), z(1.15), P.boot, P.boot, P.boot); // boot
    box(cx - shinHW, cx + shinHW, -0.74, 0.78, z(1.1), z(4.6), P.suit, P.suit, P.suit); // shin
    box(cx - thighHW, cx + thighHW, -0.8, 0.86, z(4.5), z(7.4), P.suit, P.suit, P.suit); // thigh
  }

  // ── PELVIS / HIPS ──
  box(-1.55 * D.hipW, 1.55 * D.hipW, -0.9, 0.96, z(7.2), z(8.5), P.suit, P.suitD, P.suit);

  // ── TORSO: one broad gear mass (half ~1.7), overlapping bands in the
  // gear tone, only a faint waist nip. ──
  const chestD = 1.05 * D.chestD;
  box(-1.62, 1.62, -0.86, 0.92, z(8.3), z(9.7), P.suit, P.suitD, P.suit); // waist (faint nip)
  box(-1.7, 1.7, -0.92, chestD, z(9.5), z(11.7), P.gear, P.suit, P.suit); // mid torso / vest
  box(-1.72, 1.72, -0.94, chestD, z(11.5), z(13.1), P.gear, P.suit, P.suit); // upper chest

  // ── ARMS: thick, FLUSH against the torso (visible bulge ~0.7 beyond the
  // side, no gap), hanging straight. Inner half tucks behind the torso. ──
  const armT = 0.66 * D.armT;
  const armCx = 2.16 - armT; // outer edge ~2.16 -- modest flare, near-vertical sides
  for (const s of [-1, 1]) {
    const cx = s * armCx;
    box(cx - armT, cx + armT, -0.78, 0.82, z(10.8), z(13.0), P.suit, P.suitD, P.suit); // upper arm
    box(cx - armT, cx + armT, -0.8, 0.84, z(8.4), z(10.9), P.suit, P.suit, P.suit); // forearm (clean column)
    box(cx - armT, cx + armT, -0.82, 0.9, z(7.5), z(8.5), P.boot, P.boot, P.boot); // glove
  }

  // ── SHOULDER YOKE: a stepped cap that SLOPES chest-width up to the
  // arm-top width, killing the hard deltoid shelf (two thin steps). ──
  box(-2.16, 2.16, -0.86, 0.9, z(12.6), z(13.25), P.suit, P.suit, P.suit); // deltoid cap (= arm outer, no step)
  box(-1.42, 1.42, -0.82, 0.86, z(13.2), z(13.78), P.suit, P.suit, P.suit); // traps slope to neck

  // ── NECK: short, between the traps. ──
  box(-0.4, 0.4, -0.46, 0.5, z(13.55), z(14.05), P.suitD, P.suitD, P.suitD);

  // ── HEAD + HELMET: small (~7.5 heads tall overall). ──
  const hs = 0.86 * D.headS;
  box(-0.64 * hs, 0.64 * hs, -0.64, 0.72, z(13.95), z(15.1), P.skin, P.skin, P.skin); // head
  box(-0.72 * hs, 0.72 * hs, -0.5, 0.56, z(14.4), z(14.7), P.visor, P.visor, P.visor); // visor brow
  box(-0.76 * hs, 0.76 * hs, -0.74, 0.8, z(15.0), z(16.05), P.helm, P.helm, P.helm); // helmet shell
  box(-0.62 * hs, 0.62 * hs, -0.56, 1.0, z(14.9), z(15.2), P.helm, P.helm, P.helm); // brim (forward)

  return faces;
}

// height of the model in world units (for anchor math / scale matching)
export const FIGURE_H = 16.05;

// ── convenience: build + render into a buffer at a heading, returning the
// canvas. Callers composite it like the rover buffer. ──
export function renderFigure(buf, P, o) {
  const faces = buildFigure(P, o.dims || {});
  renderRoverSprite(buf, faces, P, {
    heading: o.heading || 0,
    scale: o.scale || 2,
    sun: o.sun ?? 55,
    anchorY: o.anchorY,
    bands: o.bands || 4,
  });
  return buf;
}
