// ─────────────────────────────────────────────────────────────────────────────
// THE BLIGHT — Stargrim's enemy line. A parametric body builder feeding the
// same face painter as the Morpher (renderRoverSprite). Designed in the
// Blight Editor; consumed by the surface combat layer.
//
// buildBlight(C, p) -> faces [{p, b, n}]
//   p: {
//     t, mov, phase,            // time, movement weight, gait phase
//     aggro,                    // 0..1: the eye flares, spikes flare, body rises
//     hop,                      // 0..1: airborne hop cycle (hopper kinds)
//     d: { ...design dials }    // see DESIGN_DEFAULTS
//   }
// blightPose: { eye, top, ground } — anchors for renderer effects (shots, beacons).
// ─────────────────────────────────────────────────────────────────────────────

// units match the Morpher's world (the bot stands ~20 units): a standard Blight
// body is ~7-9 units of chitin, hovering ~3 clear of the ground.
export const DESIGN_DEFAULTS = {
  size: 1.0, // overall scale
  bodyW: 8.0, // chitin core width (y)
  bodyH: 7.5, // core height (z)
  bodyL: 9.0, // core length (x)
  crown: 0.55, // top taper inset (0 flat .. ~1 sharp)
  keel: 0.3, // bottom taper inset
  spikes: 5, // count around the back arc
  spikeLen: 5.5,
  spikeDroop: 0.35, // 0 = radiate flat, 1 = swept back/down
  eyeSize: 2.5,
  hover: 3.0, // hover clearance (hover kinds); 0 = grounded
  legs: 0, // 0 = hover, 4/6 = scuttle legs
  legLen: 6.0,
};

export const BLIGHT_KINDS = {
  orbit: {
    eye: [125, 232, 243],
    eyeHot: [220, 255, 255],
    d: { size: 0.85, bodyW: 7.0, bodyH: 6.5, bodyL: 7.5, spikes: 4, spikeLen: 4.5, hover: 3.5, legs: 0 },
  },
  shooter: {
    eye: [255, 188, 80],
    eyeHot: [255, 244, 200],
    d: { size: 1.0, bodyW: 8.5, bodyH: 7.5, bodyL: 10.0, crown: 0.7, spikes: 6, spikeLen: 6.0, spikeDroop: 0.5, hover: 2.5, legs: 0 },
  },
  hopper: {
    eye: [196, 130, 255],
    eyeHot: [240, 220, 255],
    d: { size: 0.95, bodyW: 7.5, bodyH: 6.8, bodyL: 8.0, spikes: 3, spikeLen: 4.0, spikeDroop: 0.15, hover: 0, legs: 4, legLen: 6.5 },
  },
};

export function makeBlightPalette(kind) {
  const k = BLIGHT_KINDS[kind] || BLIGHT_KINDS.shooter;
  return {
    chitin: [44, 50, 46], // greenish-black plate
    chitinD: [30, 35, 33],
    chitinT: [60, 70, 62], // lit top facets
    bone: [108, 116, 100], // pale ridge accents
    vent: [22, 26, 24],
    eye: k.eye,
    eyeHot: k.eyeHot,
  };
}

export const blightPose = {
  eye: [0, 0, 0],
  top: [0, 0, 0],
  ground: [0, 0, 0],
  lift: 0, // body clearance off the ground (hover + legs + hop) for shadow slide
};

export function buildBlight(C, p) {
  const faces = [];
  function face(pts, base, n) {
    faces.push({ p: pts, b: base, n, w: null });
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
    face([c[1], c[2], c[6], c[5]], side, [1, 0, 0.25]);
    face([c[0], c[4], c[7], c[3]], side, [-1, 0, 0.25]);
    face([c[3], c[7], c[6], c[2]], side, [0, 1, 0.25]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0.25]);
  }
  // two-ended tapered box (the chitin language: nothing is a brick)
  function tbox2(x0, x1, y0, y1, z0, z1, insT, insB, top, side, bot) {
    bot = bot || side;
    const mx = (x1 - x0) * 0.46,
      my = (y1 - y0) * 0.46;
    const cl = (v, m2) => Math.min(m2, v);
    const c = [
      [x0 + cl(insB[0], mx), y0 + cl(insB[2], my), z0],
      [x1 - cl(insB[1], mx), y0 + cl(insB[2], my), z0],
      [x1 - cl(insB[1], mx), y1 - cl(insB[3], my), z0],
      [x0 + cl(insB[0], mx), y1 - cl(insB[3], my), z0],
      [x0 + cl(insT[0], mx), y0 + cl(insT[2], my), z1],
      [x1 - cl(insT[1], mx), y0 + cl(insT[2], my), z1],
      [x1 - cl(insT[1], mx), y1 - cl(insT[3], my), z1],
      [x0 + cl(insT[0], mx), y1 - cl(insT[3], my), z1],
    ];
    face([c[4], c[5], c[6], c[7]], top, [0, 0, 1]);
    face([c[3], c[2], c[1], c[0]], bot, [0, 0, -1]);
    face([c[1], c[2], c[6], c[5]], side, [1, 0, 0.25]);
    face([c[0], c[4], c[7], c[3]], side, [-1, 0, 0.25]);
    face([c[3], c[7], c[6], c[2]], side, [0, 1, 0.25]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0.25]);
  }
  // oriented tapered segment (spikes, legs)
  function otaper(a, b, wa, da, wb, db, colT, colS) {
    let ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const ul = Math.hypot(ux, uy, uz) || 1e-4;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    let fx = -uz,
      fz = ux;
    const fl = Math.hypot(fx, fz) || 1e-4;
    fx /= fl;
    fz /= fl;
    // lateral basis perpendicular to u in the horizontal-ish sense
    let lx = uy * fz - uz * 0,
      ly = uz * fx - ux * fz,
      lz = ux * 0 - uy * fx;
    const ll = Math.hypot(lx, ly, lz) || 1e-4;
    lx /= ll;
    ly /= ll;
    lz /= ll;
    const P = (e, hw, hd, sy, sf) => [
      e[0] + sy * lx * hw + sf * fx * hd,
      e[1] + sy * ly * hw,
      e[2] + sy * lz * hw + sf * fz * hd,
    ];
    const c = [
      P(a, wa / 2, da / 2, -1, -1),
      P(a, wa / 2, da / 2, -1, 1),
      P(a, wa / 2, da / 2, 1, 1),
      P(a, wa / 2, da / 2, 1, -1),
      P(b, wb / 2, db / 2, -1, -1),
      P(b, wb / 2, db / 2, -1, 1),
      P(b, wb / 2, db / 2, 1, 1),
      P(b, wb / 2, db / 2, 1, -1),
    ];
    face([c[1], c[2], c[6], c[5]], colT, [fx, 0, fz]);
    face([c[0], c[4], c[7], c[3]], colS, [-fx, 0, -fz]);
    face([c[3], c[2], c[6], c[7]], colS, [0, 1, 0]);
    face([c[0], c[1], c[5], c[4]], colS, [0, -1, 0]);
    face([c[4], c[5], c[6], c[7]], colT, [ux, uy, uz]);
  }
  const mix = (A, B, k) => [
    (A[0] + (B[0] - A[0]) * k + 0.5) | 0,
    (A[1] + (B[1] - A[1]) * k + 0.5) | 0,
    (A[2] + (B[2] - A[2]) * k + 0.5) | 0,
  ];

  const d = Object.assign({}, DESIGN_DEFAULTS, p.d || {});
  const S = d.size;
  const t = p.t || 0;
  const aggro = Math.max(0, Math.min(1, p.aggro || 0));
  const mov = Math.max(0, Math.min(1, p.mov || 0));
  const ph = p.phase || 0;
  const hop = Math.max(0, Math.min(1, p.hop || 0));

  // ── stance: hover bob / scuttle / hop spring ──
  const legged = d.legs >= 4;
  const breath = Math.sin(t * 1.7) * 0.1 + Math.sin(t * 2.9 + 1.2) * 0.05;
  // hop: a ballistic arc with crouch at 0 and landing squash at 1
  const hopAir = Math.sin(Math.min(1, hop) * Math.PI); // 0..1..0
  const hopCrouch = hop < 0.12 ? (1 - hop / 0.12) * 0.5 : hop > 0.86 ? ((hop - 0.86) / 0.14) * 0.6 : 0;
  const hoverZ = legged ? 0 : (d.hover + breath * 0.6 + aggro * 0.5) * S;
  const legLift = legged ? (d.legLen * 0.78 - hopCrouch * 0.9) * S : 0;
  const baseZ = hoverZ + legLift + hopAir * 10.5 * S;
  const squash = 1 - hopCrouch * 0.22 + hopAir * 0.06; // body squash/stretch through the hop
  const rise = aggro * 0.4 * S; // aggro lifts the whole body a touch

  const W2 = (d.bodyW / 2) * S,
    L2 = (d.bodyL / 2) * S,
    H = d.bodyH * S * squash;
  const z0 = baseZ + rise,
    z1 = z0 + H;

  // ── the CHITIN CORE: two tapered shells (under-shell + crown shell) ──
  tbox2(
    -L2,
    L2,
    -W2,
    W2,
    z0,
    z0 + H * 0.46,
    [0, 0, 0, 0],
    [d.keel * L2 * 0.7, d.keel * L2 * 0.7, d.keel * W2 * 0.9, d.keel * W2 * 0.9],
    C.chitin,
    C.chitinD,
    C.vent,
  );
  tbox2(
    -L2 * 0.94,
    L2 * 0.98,
    -W2 * 0.94,
    W2 * 0.94,
    z0 + H * 0.46,
    z1,
    [d.crown * L2 * 0.9, d.crown * L2 * 0.55, d.crown * W2, d.crown * W2],
    [0, 0, 0, 0],
    C.chitinT,
    C.chitin,
  );
  // pale ridge line down the crown (the bone accent)
  box(-L2 * 0.6, L2 * 0.7, -0.14 * S, 0.14 * S, z1 - 0.06 * S, z1 + 0.12 * S, C.bone, C.bone);

  // ── the EYE: forward face, kind-colored, flaring with aggro ──
  const eR = 0.62 * d.eyeSize * S * (1 + aggro * 0.35);
  // (eyeSize now in world units via the dial; 0.62 keeps the historical shape factor)
  const eyeC = mix(C.eye, C.eyeHot, aggro);
  const ex = L2 * 0.98,
    ez = z0 + H * 0.55;
  box(ex - 0.1 * S, ex + 0.14 * S, -eR, eR, ez - eR, ez + eR, eyeC, eyeC);
  if (aggro > 0.25)
    box(ex + 0.14 * S, ex + 0.24 * S, -eR * 0.4, eR * 0.4, ez - eR * 0.4, ez + eR * 0.4, C.eyeHot, C.eyeHot); // hot iris core
  blightPose.eye = [ex + 0.2 * S, 0, ez];

  // ── SPIKES: radiating from the back arc, sweeping with droop, flaring with aggro ──
  const n = Math.max(0, Math.round(d.spikes));
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0.5 : i / (n - 1);
    const a = Math.PI * 0.42 + k * Math.PI * 1.16; // around the back arc
    const bx = -Math.cos(a - Math.PI) * L2 * 0.82,
      by = Math.sin(a - Math.PI) * W2 * 0.92;
    const root = [bx, by, z0 + H * (0.62 + 0.14 * Math.sin(k * Math.PI))];
    const droop = d.spikeDroop * (1 - aggro * 0.7); // aggro RAISES the spikes
    const len = d.spikeLen * S * (1 + aggro * 0.25);
    const dir = [
      -Math.cos(a - Math.PI) * (0.7 + 0.2 * droop),
      Math.sin(a - Math.PI) * (0.7 + 0.2 * droop),
      0.75 - droop * 1.1,
    ];
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1e-4;
    const tip = [root[0] + (dir[0] / dl) * len, root[1] + (dir[1] / dl) * len, root[2] + (dir[2] / dl) * len];
    otaper(root, tip, 0.5 * S, 0.5 * S, 0.07 * S, 0.07 * S, C.bone, C.chitinD);
  }

  // ── LOCOMOTION ──
  if (legged) {
    const pairs = Math.round(d.legs / 2);
    for (let li = 0; li < pairs; li++)
      for (const side of [1, -1]) {
        const fx = (li / Math.max(1, pairs - 1) - 0.5) * L2 * 1.5;
        const phL = ph + li * 1.9 + (side > 0 ? 0 : Math.PI);
        const step = Math.sin(phL) * 0.9 * mov * S;
        const liftL = Math.max(0, Math.cos(phL)) * 0.7 * mov * S * (1 - hopAir);
        const hipP = [fx, side * W2 * 0.85, z0 + H * 0.22];
        const kneeP = [fx + step * 0.4, side * (W2 * 0.85 + d.legLen * 0.42 * S), z0 + H * 0.34 + 0.3 * S];
        const tuck = hopAir * 0.8; // legs tuck in the air
        const footP = [
          fx + step,
          side * (W2 * 0.85 + d.legLen * (0.78 - tuck * 0.4) * S),
          (hopAir > 0.02 ? z0 - legLift * (1 - tuck) : 0) + liftL,
        ];
        otaper(hipP, kneeP, 0.42 * S, 0.42 * S, 0.3 * S, 0.3 * S, C.chitin, C.chitinD);
        otaper(kneeP, footP, 0.3 * S, 0.3 * S, 0.1 * S, 0.1 * S, C.bone, C.chitinD);
      }
  } else {
    // hover: a vent throat under the shell, glowing with the kind color
    const vc = mix(C.eye, C.vent, 0.55 - aggro * 0.3);
    tbox2(-L2 * 0.5, L2 * 0.5, -W2 * 0.5, W2 * 0.5, z0 - 0.5 * S, z0, [0, 0, 0, 0], [L2 * 0.3, L2 * 0.3, W2 * 0.3, W2 * 0.3], C.vent, vc, vc);
  }

  blightPose.top = [0, 0, z1 + 0.2 * S];
  blightPose.ground = [0, 0, 0];
  blightPose.lift = baseZ;
  return faces;
}
