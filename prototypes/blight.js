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
//
// ATTACHMENTS: two slots (A back arc, B crown line), each one of the PART_TYPES
// with count/length/droop dials. ATTACKS: pose.atk = {type, t 0..1} runs a
// windup -> strike -> recover envelope (see ATK_TYPES).
export const PART_TYPES = [
  'none',
  'spikes',
  'horns',
  'fins',
  'tendrils',
  'pods',
  'plates',
  'tail', // single, rear center: segmented sway + stinger tip (drives the STING attack)
  'wings', // a pair, the sides: beating membranes
  'crystals', // angular kind-glow shards along the line
  'maw', // single, the front under the eyes: jaws that GAPE with attacks
];
export const ATK_TYPES = ['lunge', 'slam', 'volley', 'charge', 'spin', 'erupt', 'roar', 'sting', 'beam'];
export const DESIGN_DEFAULTS = {
  size: 1.0, // overall scale
  bodyW: 8.0, // chitin core width (y)
  bodyH: 7.5, // core height (z)
  bodyL: 9.0, // core length (x)
  crown: 0.55, // top taper inset (0 flat .. ~1 sharp)
  keel: 0.3, // bottom taper inset
  eyes: 1, // 1..3 across the face
  eyeSize: 2.5,
  hover: 3.0, // hover clearance (hover kinds); 0 = grounded
  legs: 0, // 0 = hover, 4/6 = scuttle legs
  legLen: 6.0,
  aType: 'spikes', // attachment slot A (the back arc)
  aCount: 5,
  aLen: 5.5,
  aDroop: 0.35, // 0 = raised/flat, 1 = swept down
  twitch: 0.4, // idle personality: 0 calm .. 2 skittish
  corruption: 1.0, // vein intensity 0..2 (the glowing threads through the shell)
  ridge: 0.7, // dorsal ridge prominence 0..1 (vertebral bumps down the spine)
  pulse: 1.2, // corruption pulse rate
  aCurve: 0.3, // slot A bend (spikes/horns/tendrils arc)
  bCurve: 0.3, // slot B bend
  bType: 'none', // attachment slot B (the crown line)
  bCount: 3,
  bLen: 4.0,
  bDroop: 0.2,
};

export const BLIGHT_KINDS = {
  orbit: {
    eye: [125, 232, 243],
    eyeHot: [220, 255, 255],
    d: { size: 0.85, bodyW: 7.0, bodyH: 6.5, bodyL: 7.5, aType: 'spikes', aCount: 4, aLen: 4.5, hover: 3.5, legs: 0 },
  },
  shooter: {
    eye: [255, 188, 80],
    eyeHot: [255, 244, 200],
    d: { size: 1.0, bodyW: 8.5, bodyH: 7.5, bodyL: 10.0, crown: 0.7, aType: 'spikes', aCount: 6, aLen: 6.0, aDroop: 0.5, bType: 'pods', bCount: 3, bLen: 2.6, hover: 2.5, legs: 0 },
  },
  hopper: {
    eye: [196, 130, 255],
    eyeHot: [240, 220, 255],
    d: { size: 0.95, bodyW: 7.5, bodyH: 6.8, bodyL: 8.0, aType: 'horns', aCount: 2, aLen: 5.0, aDroop: 0.1, hover: 0, legs: 4, legLen: 6.5 },
  },
};

export function makeBlightPalette(kind) {
  const k = BLIGHT_KINDS[kind] || BLIGHT_KINDS.shooter;
  const mx = (A, B, kk) => [
    (A[0] + (B[0] - A[0]) * kk + 0.5) | 0,
    (A[1] + (B[1] - A[1]) * kk + 0.5) | 0,
    (A[2] + (B[2] - A[2]) * kk + 0.5) | 0,
  ];
  return {
    // void violet-black: deep enough that the sun bands keep it MENACING, never tan
    chitin: [30, 26, 38],
    chitinD: [20, 17, 27],
    chitinT: [46, 41, 60],
    bone: [88, 84, 76], // dimmed ridge accents (the corruption owns the light now)
    vent: [14, 12, 18],
    eye: k.eye,
    eyeHot: k.eyeHot,
    vein: mx(k.eye, [12, 10, 16], 0.55), // the corruption thread: kind light in dark flesh
    veinHot: mx(k.eye, k.eyeHot, 0.5),
  };
}

export const blightPose = {
  eye: [0, 0, 0], // primary eye (first of eyeList)
  eyeList: [], // every eye anchor (multi-eye designs)
  top: [0, 0, 0],
  ground: [0, 0, 0],
  lift: 0, // body clearance off the ground (hover + legs + hop) for shadow slide
  atkPitch: 0, // whole-body pitch for the renderer (the Morpher's proven pattern)
  atkSpin: 0, // whole-body yaw (the SPIN attack), added to heading by the renderer
  atkNova: 0, // 0..1 the ROAR's expanding shockwave window
  atkLunge: 0, // model-x thrust for the renderer
  eyeBoost: 0, // attack-driven eye intensity 0..1+ (charge swells it)
  discharge: 0, // 0..1 the CHARGE attack's release flash window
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

  // smooth ease helpers
  const sm = (x) => {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  };
  const seg = (t2, a, b2) => sm((t2 - a) / (b2 - a));

  const d = Object.assign({}, DESIGN_DEFAULTS, p.d || {});
  const S = d.size;
  const t = p.t || 0;
  const aggro = Math.max(0, Math.min(1, p.aggro || 0));
  const mov = Math.max(0, Math.min(1, p.mov || 0));
  const ph = p.phase || 0;
  const hop = Math.max(0, Math.min(1, p.hop || 0));

  // ── THE ATTACK ENVELOPE: windup (slow coil, the telegraph) -> strike (fast)
  // -> recover (ease home). Every channel is 0 outside an attack. ──
  const A = { dx: 0, dz: 0, pitch: 0, squashK: 1, flare: 0, eyeB: 0, disch: 0, spin: 0, nova: 0, sting: 0 };
  if (p.atk && ATK_TYPES.includes(p.atk.type)) {
    const at = Math.max(0, Math.min(1, p.atk.t));
    const wind = seg(at, 0, 0.5); // the telegraph: half the move
    const strike = seg(at, 0.5, 0.64) * (1 - seg(at, 0.64, 1)); // sharp in, eased away
    const rec = seg(at, 0.64, 1);
    if (p.atk.type === 'lunge') {
      // coil back low + eye narrows hot -> whole body THRUSTS forward -> settle
      A.dx = -2.6 * wind * (1 - strike) + 7.5 * strike;
      A.dz = -1.2 * wind * (1 - strike) + 0.6 * strike;
      A.pitch = -0.12 * wind + 0.3 * strike;
      A.eyeB = 0.5 * wind + 0.8 * strike;
      A.squashK = 1 - 0.1 * wind + 0.06 * strike;
    } else if (p.atk.type === 'slam') {
      // rise tall + tilt back -> CRASH down with a deep squash -> shudder home
      A.dz = 5.5 * wind * (1 - strike) - 1.8 * strike * (1 - rec);
      A.pitch = -0.38 * wind * (1 - strike) + 0.22 * strike;
      A.squashK = 1 + 0.12 * wind - 0.3 * strike * (1 - rec);
      A.eyeB = 0.4 * wind + 0.5 * strike;
    } else if (p.atk.type === 'volley') {
      // the parts FLARE + quiver through the windup -> snap forward on release
      A.flare = wind * (1 + Math.sin(t * 38) * 0.12 * wind) + strike * 0.4;
      A.pitch = -0.08 * wind + 0.14 * strike;
      A.dx = -0.8 * wind + 1.6 * strike;
      A.eyeB = 0.6 * wind + 0.7 * strike;
    } else if (p.atk.type === 'spin') {
      // coil counter-slow -> TWO FULL TURNS through the release, parts out as blades
      A.spin = -0.35 * wind * (1 - seg(at, 0.5, 0.7)) + seg(at, 0.5, 1) * Math.PI * 4;
      A.flare = wind * 0.5 + seg(at, 0.5, 0.85) * 1.1;
      A.dz = 0.6 * wind + 0.9 * strike;
      A.squashK = 1 - 0.08 * wind;
      A.eyeB = 0.4 * wind + 0.4 * strike;
    } else if (p.atk.type === 'erupt') {
      // SINK below the ground, quivering -> a violent BURST upward, everything flared
      const sink = wind * (1 - seg(at, 0.48, 0.56));
      A.dz = -(d.hover + d.bodyH * 0.75) * sink + 9.5 * strike;
      A.squashK = 1 - 0.18 * sink + 0.14 * strike;
      A.flare = strike * 1.2;
      A.eyeB = 0.3 * sink + 0.9 * strike;
      A.dx = Math.sin(t * 47) * 0.35 * sink; // the ground trembles around it
    } else if (p.atk.type === 'roar') {
      // REAR BACK, eyes blazing -> the NOVA: a shockwave rings out, body shudders
      A.pitch = 0.4 * wind * (1 - seg(at, 0.55, 0.8));
      A.dz = 1.6 * wind;
      A.eyeB = 0.8 * wind + 1.0 * strike;
      A.flare = wind * 0.8 + strike * 0.6;
      A.nova = seg(at, 0.5, 0.95) * (1 - seg(at, 0.92, 1));
      A.dx = Math.sin(t * 52) * 0.3 * strike;
    } else if (p.atk.type === 'sting') {
      // the tail COILS back high, quivering -> WHIPS over the body and strikes forward
      A.sting = -0.8 * wind * (1 + Math.sin(t * 30) * 0.08 * wind) + seg(at, 0.5, 0.68) * 1.9;
      A.dx = -1.4 * wind + 4.2 * strike;
      A.pitch = 0.14 * wind - 0.18 * strike;
      A.squashK = 1 - 0.08 * wind;
      A.eyeB = 0.5 * wind + 0.7 * strike;
      A.flare = strike * 0.5;
    } else if (p.atk.type === 'beam') {
      // gather fast -> a SUSTAINED ray; the recoil pushes the whole body slowly back
      const gather = seg(at, 0, 0.32);
      const hold = seg(at, 0.32, 0.4) * (1 - seg(at, 0.82, 0.95));
      A.eyeB = gather * 1.2 + hold * 1.5;
      A.disch = hold;
      A.dx = -3.2 * seg(at, 0.4, 0.85) * hold - 0.4 * gather;
      A.pitch = -0.05 * gather + 0.07 * hold;
      A.squashK = 1 + 0.04 * gather;
      A.dz = 0.5 * gather;
    } else if (p.atk.type === 'charge') {
      // the eye GATHERS (swells, strobes faster and faster) -> DISCHARGE flash
      A.eyeB = wind * (1.4 + Math.sin(t * (14 + wind * 50)) * 0.25 * wind) + strike * 1.6;
      A.dz = 0.8 * wind;
      A.pitch = -0.06 * wind + 0.1 * strike;
      A.squashK = 1 + 0.05 * wind;
      A.disch = strike;
    }
  }

  // ── stance: hover bob / scuttle / hop spring ──
  const legged = d.legs >= 4;
  const tw = Math.max(0, Math.min(2, d.twitch == null ? 0.4 : d.twitch));
  const breath = Math.sin(t * 1.7) * 0.1 + Math.sin(t * 2.9 + 1.2) * 0.05;
  // TWITCH: skittish micro-jitter -- sharp little position ticks, more frequent and
  // harder the higher the dial (an idle personality knob)
  const jolt = (Math.sin(t * 9.3) > 0.92 ? Math.sin(t * 67) : 0) * 0.35 * tw;
  // hop: a ballistic arc with crouch at 0 and landing squash at 1
  const hopAir = Math.sin(Math.min(1, hop) * Math.PI); // 0..1..0
  const hopCrouch = hop < 0.12 ? (1 - hop / 0.12) * 0.5 : hop > 0.86 ? ((hop - 0.86) / 0.14) * 0.6 : 0;
  const hoverZ = legged ? 0 : (d.hover + breath * 0.6 + aggro * 0.5) * S;
  const legLift = legged ? (d.legLen * 0.78 - hopCrouch * 0.9) * S : 0;
  const baseZ = hoverZ + legLift + hopAir * 10.5 * S + A.dz * S + Math.abs(jolt) * 0.4 * S;
  const squash = (1 - hopCrouch * 0.22 + hopAir * 0.06) * A.squashK;
  const rise = aggro * 0.4 * S; // aggro lifts the whole body a touch
  const partFlare = Math.min(1.4, aggro + A.flare); // attacks flare the parts past aggro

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
  // ── THE CORRUPTION: glowing veins threading the shell, pulsing with the body.
  // Two seam lines fork along the crown edges; a heart-line crosses the flank. ──
  const corr = Math.max(0, Math.min(2, d.corruption == null ? 1 : d.corruption));
  const pulseR = d.pulse == null ? 1.2 : d.pulse;
  const pulseK = 0.5 + 0.5 * Math.sin(t * (1.6 * pulseR)) * (0.6 + 0.4 * Math.sin(t * 0.7));
  const veinHeat = Math.min(1, (0.35 + 0.45 * pulseK) * corr * 0.7 + aggro * 0.5 + A.eyeB * 0.3);
  const veinC = mix(C.vein, C.veinHot, veinHeat);
  if (corr > 0.05) {
    for (const vy of [1, -1]) {
      // crown-edge seams (fore section + aft fork)
      box(-L2 * 0.55, L2 * 0.62, vy * W2 * 0.56 - 0.1 * S, vy * W2 * 0.56 + 0.1 * S, z0 + H * 0.44, z0 + H * 0.44 + 0.16 * S, veinC, veinC);
      box(-L2 * 0.75, -L2 * 0.2, vy * W2 * 0.3 - 0.09 * S, vy * W2 * 0.3 + 0.09 * S, z0 + H * 0.78, z0 + H * 0.78 + 0.13 * S, veinC, veinC);
      // flank heart-line: a vertical tick where shell meets shell
      box(L2 * 0.32, L2 * 0.32 + 0.14 * S, vy * W2 * 0.6, vy * W2 * 0.72, z0 + H * 0.2, z0 + H * 0.5, veinC, veinC);
    }
  }
  // ── DORSAL RIDGE: vertebral bumps marching down the spine (bone, corruption-lit gaps) ──
  const ridge = Math.max(0, Math.min(1, d.ridge == null ? 0.7 : d.ridge));
  if (ridge > 0.05) {
    const nV = 4;
    for (let vi = 0; vi < nV; vi++) {
      const vk = vi / (nV - 1);
      const vx = (0.62 - vk * 1.3) * L2 * 0.85;
      const vh = (0.32 + 0.2 * Math.sin(vk * Math.PI)) * ridge * S;
      box(vx - 0.42 * S, vx + 0.42 * S, -0.3 * S, 0.3 * S, z1 - 0.04 * S, z1 + vh, C.bone, C.chitinT);
      if (vi < nV - 1 && corr > 0.05)
        box(vx - 0.95 * S, vx - 0.62 * S, -0.1 * S, 0.1 * S, z1 - 0.02 * S, z1 + 0.1 * S, veinC, veinC);
    }
  } else {
    box(-L2 * 0.6, L2 * 0.7, -0.14 * S, 0.14 * S, z1 - 0.06 * S, z1 + 0.12 * S, C.bone, C.bone);
  }

  // ── the EYES: 1..3 across the face, kind-colored, flaring with aggro and
  // SWELLING through a charge windup ──
  const eHeat = Math.min(1, aggro + A.eyeB * 0.55);
  const nEyes = Math.max(1, Math.min(3, Math.round(d.eyes)));
  const eR = 0.62 * d.eyeSize * S * (1 + aggro * 0.35 + A.eyeB * 0.22) * (nEyes > 1 ? 0.72 : 1);
  const eyeC = mix(C.eye, C.eyeHot, eHeat);
  const ex = L2 * 0.98,
    ez = z0 + H * 0.55;
  blightPose.eyeList = [];
  for (let ei = 0; ei < nEyes; ei++) {
    const ek = nEyes === 1 ? 0 : (ei / (nEyes - 1) - 0.5) * 2;
    const ey = ek * W2 * 0.5;
    const ezz = ez + Math.abs(ek) * H * 0.06;
    box(ex - 0.1 * S, ex + 0.14 * S, ey - eR, ey + eR, ezz - eR, ezz + eR, eyeC, eyeC);
    if (eHeat > 0.25)
      box(ex + 0.14 * S, ex + 0.24 * S, ey - eR * 0.4, ey + eR * 0.4, ezz - eR * 0.4, ezz + eR * 0.4, C.eyeHot, C.eyeHot);
    blightPose.eyeList.push([ex + 0.2 * S, ey, ezz]);
  }
  blightPose.eye = blightPose.eyeList[0];

  // ── ATTACHMENTS: six geometry families on two slots. Aggro and attack flare
  // RAISE and extend every family; tendrils sway alive; pods pulse and heat. ──
  const NRM3 = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1e-4;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const emitPart = (slot, type, count, lenD, droopD, curveD) => {
    if (!type || type === 'none') return;
    const n = Math.max(0, Math.round(count));
    if (!n) return;
    const droop = Math.max(0, droopD * (1 - partFlare * 0.7));
    const len = lenD * S * (1 + partFlare * 0.3);
    const curve = Math.max(-1, Math.min(1, curveD == null ? 0.3 : curveD));
    // SOCKET: a raised chitin boss the part grows from -- attachments belong to the
    // body, they never just poke out of it. Sunk root -> proud collar with a vein rim.
    const socket = (root, out2, w2) => {
      const inn = [root[0] - out2[0] * 0.55 * S, root[1] - out2[1] * 0.55 * S, root[2] - Math.max(0.2, out2[2]) * 0.4 * S];
      const lip = [root[0] + out2[0] * 0.28 * S, root[1] + out2[1] * 0.28 * S, root[2] + out2[2] * 0.22 * S];
      otaper(inn, lip, w2 * 2.0, w2 * 2.0, w2 * 1.35, w2 * 1.35, C.chitinT, C.chitin);
      if (corr > 0.05) otaper(lip, [lip[0] + out2[0] * 0.1 * S, lip[1] + out2[1] * 0.1 * S, lip[2] + 0.06 * S], w2 * 1.45, w2 * 1.45, w2 * 1.2, w2 * 1.2, veinC, veinC);
    };
    for (let i = 0; i < n; i++) {
      const k = n === 1 ? 0.5 : i / (n - 1);
      let root, out;
      if (slot === 0) {
        // the BACK ARC (the original spike line)
        const a = Math.PI * 0.42 + k * Math.PI * 1.16;
        root = [
          -Math.cos(a - Math.PI) * L2 * 0.82,
          Math.sin(a - Math.PI) * W2 * 0.92,
          z0 + H * (0.62 + 0.14 * Math.sin(k * Math.PI)),
        ];
        out = [-Math.cos(a - Math.PI), Math.sin(a - Math.PI), 0];
      } else {
        // the CROWN LINE (nose to tail along the spine)
        root = [(0.7 - k * 1.5) * L2 * 0.85, 0, z1 - 0.05 * S];
        out = [0.15 - k * 0.3, 0, 1];
      }
      if (type === 'spikes') {
        const dir = NRM3([out[0] * (0.7 + 0.2 * droop), out[1] * (0.7 + 0.2 * droop), 0.75 - droop * 1.1]);
        socket(root, dir, 0.5 * S);
        // two segments: the curve dial arcs the tip section up (+) or trailing (-)
        const mid4 = [root[0] + dir[0] * len * 0.55, root[1] + dir[1] * len * 0.55, root[2] + dir[2] * len * 0.55];
        const dir2b = NRM3([dir[0] * (1 - Math.abs(curve) * 0.4), dir[1] * (1 - Math.abs(curve) * 0.4), dir[2] + curve * 0.9]);
        const tip = [mid4[0] + dir2b[0] * len * 0.45, mid4[1] + dir2b[1] * len * 0.45, mid4[2] + dir2b[2] * len * 0.45];
        otaper(root, mid4, 0.5 * S, 0.5 * S, 0.3 * S, 0.3 * S, C.bone, C.chitinD);
        otaper(mid4, tip, 0.3 * S, 0.3 * S, 0.06 * S, 0.06 * S, C.bone, C.chitinD);
      } else if (type === 'horns') {
        // two-segment forward hook; the curve dial steers the tip (up-hook .. down-rake)
        const mid = [
          root[0] + (0.35 + out[0] * 0.3) * len * 0.55,
          root[1] + out[1] * 0.35 * len * 0.55,
          root[2] + (0.9 - droop * 0.6) * len * 0.55,
        ];
        const tip = [
          mid[0] + 0.85 * len * 0.5,
          mid[1] + out[1] * 0.1 * len,
          mid[2] + (0.25 - droop * 0.5 + curve * 0.55) * len * 0.5,
        ];
        socket(root, NRM3([0.3, out[1] * 0.3, 0.9]), 0.7 * S);
        otaper(root, mid, 0.7 * S, 0.7 * S, 0.42 * S, 0.42 * S, C.bone, C.chitin);
        otaper(mid, tip, 0.42 * S, 0.42 * S, 0.08 * S, 0.08 * S, C.bone, C.chitinD);
        // ridged collar rings along the base segment (the keratin growth lines)
        for (const rk of [0.28, 0.55, 0.8]) {
          const rc3 = [root[0] + (mid[0] - root[0]) * rk, root[1] + (mid[1] - root[1]) * rk, root[2] + (mid[2] - root[2]) * rk];
          const rw = (0.7 - 0.26 * rk) * S * 1.18;
          otaper([rc3[0] - 0.07 * S, rc3[1], rc3[2]], [rc3[0] + 0.07 * S, rc3[1], rc3[2]], rw, rw, rw, rw, C.chitinT, C.chitin);
        }
      } else if (type === 'fins') {
        // a raked sail: leading spar, a kind-tinted membrane, and two RIB SPINES
        const tip = [root[0] - (0.3 + droop * 0.6) * len, root[1] + out[1] * 0.15 * len, root[2] + (0.95 - droop * 0.4) * len];
        socket(root, NRM3([-0.2, out[1] * 0.2, 1]), 0.34 * S);
        otaper(root, tip, 0.14 * S, 0.14 * S, 0.08 * S, 0.08 * S, C.bone, C.chitin);
        const memC = mix(C.vein, C.chitin, 0.55 - veinHeat * 0.25);
        const mid2 = [(root[0] + tip[0]) / 2, (root[1] + tip[1]) / 2, (root[2] + tip[2]) / 2];
        otaper(root, mid2, 0.1 * S, 0.1 * S, 0.1 * S, 0.1 * S, memC, mix(memC, C.chitinD, 0.5));
        for (const rk of [0.4, 0.72]) {
          const rb2 = [root[0] + (tip[0] - root[0]) * rk * 0.55 + 0.5 * S, root[1], root[2] + 0.05 * S];
          const re2 = [root[0] + (tip[0] - root[0]) * rk, root[1] + (tip[1] - root[1]) * rk, root[2] + (tip[2] - root[2]) * rk];
          otaper(rb2, re2, 0.07 * S, 0.07 * S, 0.05 * S, 0.05 * S, C.chitinT, C.chitin);
        }
      } else if (type === 'tendrils') {
        // three drooping segments, live sway, a GLOW-BEAD bulb at every tip
        const sw = Math.sin(t * 1.9 + i * 1.7) * (0.18 + mov * 0.2);
        const sw2 = Math.sin(t * 2.6 + i * 1.7 + 1.1) * (0.14 + mov * 0.16);
        let pA = root;
        let dir2 = NRM3([out[0] * 0.6 + sw * 0.4, out[1] * 0.6 + sw * 0.3, 0.4 - droop * 1.2 + curve * 0.5]);
        socket(root, dir2, 0.38 * S);
        const segL = len / 3;
        let wA = 0.38 * S;
        for (let sgi = 0; sgi < 3; sgi++) {
          const pB = [pA[0] + dir2[0] * segL, pA[1] + dir2[1] * segL, pA[2] + dir2[2] * segL];
          const wB = wA * 0.55;
          otaper(pA, pB, wA, wA, wB, wB, sgi === 2 ? C.bone : C.chitin, C.chitinD);
          pA = pB;
          wA = wB;
          dir2 = NRM3([dir2[0] + sw2 * 0.3, dir2[1] + sw2 * 0.25, dir2[2] - 0.55 - droop * 0.3 + curve * 0.25]);
        }
        const bead = mix(C.vein, C.eyeHot, veinHeat);
        const br2 = (0.16 + 0.05 * Math.sin(t * 3.1 + i)) * S * (1 + partFlare * 0.4);
        box(pA[0] - br2, pA[0] + br2, pA[1] - br2, pA[1] + br2, pA[2] - br2, pA[2] + br2, bead, mix(bead, C.chitinD, 0.4));
      } else if (type === 'pods') {
        // glowing sacs on VEIN STALKS: each one grows from the shell on a short
        // corruption-lit stem (the connection IS the design)
        const pr = (0.45 + 0.18 * Math.sin(t * 2.3 + i * 2.1)) * len * 0.35 + 0.3 * S;
        const pc = mix(mix(C.eye, C.vent, 0.45), C.eyeHot, Math.min(1, partFlare * 0.8 + veinHeat * 0.3));
        const cx2 = root[0] + out[0] * pr * 0.9,
          cy2 = root[1] + out[1] * pr * 0.9,
          cz2 = root[2] + pr * 0.95;
        socket(root, NRM3([out[0], out[1], 0.8]), 0.3 * S);
        otaper(root, [cx2, cy2, cz2 - pr * 0.4], 0.26 * S, 0.26 * S, 0.18 * S, 0.18 * S, veinC, mix(veinC, C.chitinD, 0.45));
        box(cx2 - pr, cx2 + pr, cy2 - pr, cy2 + pr, cz2 - pr, cz2 + pr, pc, mix(pc, C.chitinD, 0.45));
      } else if (type === 'tail') {
        // SINGLE, rear center: four swaying segments to a stinger tip. The STING
        // attack drives the whole tail: coil back-high, then whip over and forward.
        if (i > 0) continue;
        const stg = A.sting;
        let pA = [-L2 * 0.92, 0, z0 + H * 0.45];
        const segL = len / 4;
        let wA2 = 0.85 * S;
        // base direction: back and up; the sting rotates it over the body toward the front
        let ang = 0.65 - stg * 1.25 + Math.sin(t * 1.6) * 0.12 * (1 - Math.abs(stg));
        for (let sgi = 0; sgi < 4; sgi++) {
          const dir3 = NRM3([-Math.cos(ang) * (1 - Math.max(0, stg) * 1.6), Math.sin(t * 2.1 + sgi) * 0.1, Math.sin(ang)]);
          const pB = [pA[0] + dir3[0] * segL, pA[1] + dir3[1] * segL, pA[2] + dir3[2] * segL];
          otaper(pA, pB, wA2, wA2, wA2 * 0.62, wA2 * 0.62, C.chitin, C.chitinD);
          // a dorsal BARB on each segment (bone, raked back along the tail)
          const bm = [(pA[0] + pB[0]) / 2, (pA[1] + pB[1]) / 2, (pA[2] + pB[2]) / 2];
          otaper(bm, [bm[0] - 0.5 * S, bm[1], bm[2] + (0.9 + wA2)], wA2 * 0.5, wA2 * 0.5, 0.05 * S, 0.05 * S, C.bone, C.chitinD);
          pA = pB;
          wA2 *= 0.62;
          ang += 0.34 + Math.max(0, stg) * 0.22 - droop * 0.25;
        }
        // the STINGER: a bone barb, kind-hot when striking
        const sc2 = mix(C.bone, C.eyeHot, Math.max(0, Math.min(1, stg)));
        const stTip = [pA[0] + (Math.max(0, stg) > 0.6 ? 1 : -0.4) * 1.6 * S, pA[1], pA[2] + (0.7 - Math.max(0, stg)) * 1.2 * S];
        otaper(pA, stTip, 0.5 * S, 0.5 * S, 0.05 * S, 0.05 * S, sc2, C.chitinD);
      } else if (type === 'wings') {
        // A PAIR on the sides: raked membrane blades that BEAT at hover
        if (i > 1) continue;
        const side2 = i === 0 ? 1 : -1;
        const beat = legged ? Math.sin(t * 2.2) * 0.12 : Math.sin(t * (7 + mov * 5)) * (0.28 + mov * 0.18);
        const root2 = [0.1 * L2, side2 * W2 * 0.95, z0 + H * 0.7];
        const span = len * (1 + partFlare * 0.2);
        const tip2 = [
          root2[0] - span * (0.35 + droop * 0.3),
          side2 * (W2 * 0.95 + span * 0.85),
          root2[2] + span * (0.5 - droop * 0.45 + beat),
        ];
        socket(root2, NRM3([0, side2, 0.5]), 0.3 * S);
        otaper(root2, tip2, 0.16 * S, 0.16 * S, 0.06 * S, 0.06 * S, C.bone, C.chitin);
        const memW = mix(C.vein, C.chitin, 0.55 - veinHeat * 0.25);
        const mid3 = [(root2[0] + tip2[0]) / 2, (root2[1] + tip2[1]) / 2, (root2[2] + tip2[2]) / 2 - 0.3 * S];
        otaper(root2, mid3, 0.12 * S, 0.12 * S, 0.1 * S, 0.1 * S, memW, mix(memW, C.chitinD, 0.5));
        // FINGER SPARS: two bone struts fanning through the membrane
        for (const fk of [0.45, 0.78]) {
          const fe = [root2[0] + (tip2[0] - root2[0]) * fk, root2[1] + (tip2[1] - root2[1]) * fk * 1.02, root2[2] + (tip2[2] - root2[2]) * fk - 0.4 * S * fk];
          otaper(root2, fe, 0.08 * S, 0.08 * S, 0.04 * S, 0.04 * S, C.chitinT, C.chitin);
        }
      } else if (type === 'crystals') {
        // angular kind-glow shards: paired tapers leaning against each other
        const cc = mix(mix(C.eye, C.bone, 0.35), C.eyeHot, Math.min(1, partFlare * 0.7 + veinHeat * 0.3));
        const lean = (k - 0.5) * 0.8;
        const tipC = [root[0] + out[0] * len * 0.35 + lean * S, root[1] + out[1] * len * 0.35, root[2] + len * (0.85 - droop * 0.3)];
        socket(root, NRM3([out[0] * 0.4, out[1] * 0.4, 1]), 0.5 * S);
        otaper(root, tipC, 0.55 * S, 0.55 * S, 0.06 * S, 0.06 * S, cc, mix(cc, C.chitinD, 0.5));
        // the INNER CORE: a hot thread up the shard's heart
        otaper(
          [root[0], root[1], root[2] + 0.15 * S],
          [root[0] + (tipC[0] - root[0]) * 0.75, root[1] + (tipC[1] - root[1]) * 0.75, root[2] + (tipC[2] - root[2]) * 0.75],
          0.18 * S,
          0.18 * S,
          0.05 * S,
          0.05 * S,
          mix(cc, C.eyeHot, 0.6),
          cc,
        );
        const tipC2 = [root[0] - lean * 0.7 * S, root[1] + out[1] * len * 0.2, root[2] + len * 0.5];
        otaper([root[0] + 0.3 * S, root[1], root[2]], tipC2, 0.4 * S, 0.4 * S, 0.05 * S, 0.05 * S, mix(cc, C.chitin, 0.3), C.chitinD);
      } else if (type === 'maw') {
        // SINGLE, the front below the eye line: jaws that GAPE with attack heat
        if (i > 0) continue;
        const gape = Math.min(1, A.eyeB * 0.6 + partFlare * 0.4) * (0.5 + droop * 0.5);
        const mx2 = L2 * 0.96,
          mz2 = z0 + H * 0.26;
        const jw = Math.min(W2 * 0.7, len * 0.5);
        // upper jaw: a tapered snout; lower jaw swings DOWN with the gape
        otaper([mx2 - 1.2 * S, 0, mz2 + 0.5 * S], [mx2 + len * 0.55, 0, mz2 + 0.55 * S + gape * 0.9 * S], jw * 1.6, 1.0 * S, jw * 0.9, 0.4 * S, C.chitinT, C.chitin);
        otaper([mx2 - 1.0 * S, 0, mz2 - 0.2 * S], [mx2 + len * 0.5, 0, mz2 - 0.3 * S - gape * len * 0.45], jw * 1.4, 0.8 * S, jw * 0.7, 0.3 * S, C.chitin, C.chitinD);
        // TEETH: small bone tapers along both jaw edges (upper down, lower up)
        const nT = 4;
        for (let ti = 0; ti < nT; ti++) {
          const tk = 0.25 + (ti / (nT - 1)) * 0.6;
          const txp = mx2 - 1.0 * S + (len * 0.5 + 1.0 * S) * tk;
          for (const sd2 of [1, -1]) {
            const ty2 = sd2 * jw * 0.55 * (1 - tk * 0.3);
            otaper([txp, ty2, mz2 + 0.45 * S + gape * 0.85 * S * tk], [txp, ty2, mz2 + 0.1 * S + gape * 0.5 * S * tk], 0.16 * S, 0.16 * S, 0.03 * S, 0.03 * S, C.bone, C.bone);
            otaper([txp, ty2, mz2 - 0.15 * S - gape * len * 0.42 * tk], [txp, ty2, mz2 + 0.12 * S - gape * len * 0.3 * tk], 0.14 * S, 0.14 * S, 0.03 * S, 0.03 * S, C.bone, C.bone);
          }
        }
        // the throat glow shows as it opens
        if (gape > 0.15) {
          const tc = mix(C.eye, C.eyeHot, gape);
          box(mx2 - 0.3 * S, mx2 + 0.5 * S, -jw * 0.5, jw * 0.5, mz2 - gape * 0.5 * S, mz2 + 0.3 * S, tc, tc);
        }
      } else if (type === 'plates') {
        // overlapping armour scutes: raised rims, corruption glowing in the gaps
        const pw = (0.9 - k * 0.25) * len * 0.4 + 0.5 * S;
        const ph2 = (0.45 + partFlare * 0.25) * S;
        box(root[0] - pw * 0.7, root[0] + pw * 0.7, root[1] - pw, root[1] + pw, root[2] - 0.15 * S, root[2] + ph2, C.chitin, C.chitinD);
        box(root[0] - pw * 0.7, root[0] - pw * 0.45, root[1] - pw, root[1] + pw, root[2] + ph2 - 0.06 * S, root[2] + ph2 + 0.1 * S, C.chitinT, C.bone);
        if (corr > 0.05 && k > 0.01)
          box(root[0] + pw * 0.72, root[0] + pw * 0.88, root[1] - pw * 0.7, root[1] + pw * 0.7, root[2] + 0.05 * S, root[2] + 0.2 * S, veinC, veinC);
      }
    }
  };
  emitPart(0, d.aType, d.aCount, d.aLen, d.aDroop, d.aCurve);
  emitPart(1, d.bType, d.bCount, d.bLen, d.bDroop, d.bCurve);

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
  blightPose.atkPitch = A.pitch;
  blightPose.atkLunge = (A.dx + jolt) * S;
  blightPose.eyeBoost = A.eyeB;
  blightPose.discharge = A.disch;
  blightPose.atkSpin = A.spin;
  blightPose.atkNova = A.nova;
  return faces;
}
