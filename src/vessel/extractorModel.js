// ─────────────────────────────────────────────────────────────
// THE EXTRACTOR — a voxel model, built the way the fleet is built.
//
// It must read as the SAME INDUSTRY as the mothership, so it uses the vessel's
// own material ramps: grey STEEL plating, DARK shadowed structure, RUST on the
// feet that touch ground. Amber is a LIGHTING colour on it -- the head lamp, the
// waist band -- and never a paint colour. The chassis is grey. It is a working
// machine, not a decorated one.
//
// WHY ITS OWN FACE LIST. `vessel.js` exports one shared `faces` array that IS the
// mothership; every build function repopulates it. Building the extractor into
// that would clobber the player's ship. So this module owns its own list and
// exposes it, which also means the two can be posed independently -- the
// extractor's legs and mast animate, and a hull never does.
//
// Geometry is authored in MACHINE UNITS with the origin at the FOOT PLANE
// (z = 0 is the ground), so a pose can lift the whole model by changing one
// number and the legs stay planted.
// ─────────────────────────────────────────────────────────────

// Material ramps, lifted from vessel.js so the two cannot drift apart in tone.
// Dark -> light, five steps, the way every hull ramp is authored.
export const STEEL = [
  [24, 24, 28],
  [44, 45, 50],
  [70, 72, 78],
  [105, 108, 114],
  [150, 153, 158],
];
export const DARK = [
  [12, 12, 15],
  [20, 21, 25],
  [33, 34, 40],
  [50, 52, 60],
  [72, 75, 84],
];
export const RUST = [
  [96, 42, 22],
  [126, 58, 30],
  [156, 78, 40],
  [186, 104, 56],
  [214, 140, 84],
];
// The only warm ramp, and it is EMISSIVE only: lamps and the status band. If this
// ever appears on a structural face the machine has started looking like a toy.
export const AMBER = [
  [92, 58, 16],
  [148, 96, 26],
  [200, 138, 44],
  [240, 178, 74],
  [255, 214, 150],
];

/** The model's faces. Rebuilt by buildExtractor(); never shared with the fleet. */
export const exFaces = [];

const F = (p, n, b, emit = 0) => {
  let cy = 0;
  for (const v of p) cy += v[1];
  exFaces.push({ p, n, b, emit, cy: cy / p.length });
};

function box(x0, y0, z0, x1, y1, z1, ramp, emit = 0) {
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
  F([c[4], c[5], c[6], c[7]], [0, 0, 1], ramp, emit);
  F([c[0], c[3], c[2], c[1]], [0, 0, -1], ramp, emit);
  F([c[0], c[1], c[5], c[4]], [0, -1, 0], ramp, emit);
  F([c[2], c[3], c[7], c[6]], [0, 1, 0], ramp, emit);
  F([c[0], c[4], c[7], c[3]], [-1, 0, 0], ramp, emit);
  F([c[1], c[2], c[6], c[5]], [1, 0, 0], ramp, emit);
}

/** A box rotated about Z, for the splayed legs. */
function boxYaw(x0, y0, z0, x1, y1, z1, yaw, ramp, emit = 0) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const r = (x, y) => [x * c - y * s, x * s + y * c];
  const pts = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ].map(([x, y, z]) => {
    const [rx, ry] = r(x, y);
    return [rx, ry, z];
  });
  const nrm = (nx, ny, nz) => {
    const [a, b] = r(nx, ny);
    return [a, b, nz];
  };
  F([pts[4], pts[5], pts[6], pts[7]], [0, 0, 1], ramp, emit);
  F([pts[0], pts[3], pts[2], pts[1]], [0, 0, -1], ramp, emit);
  F([pts[0], pts[1], pts[5], pts[4]], nrm(0, -1, 0), ramp, emit);
  F([pts[2], pts[3], pts[7], pts[6]], nrm(0, 1, 0), ramp, emit);
  F([pts[0], pts[4], pts[7], pts[3]], nrm(-1, 0, 0), ramp, emit);
  F([pts[1], pts[2], pts[6], pts[5]], nrm(1, 0, 0), ramp, emit);
}

// ── PROPORTIONS ──────────────────────────────────────────────
// FOUR legs (Mac's call). I had argued for three on the grounds that three reads
// as landed and four reads as furniture -- wrong here: at 8 baked yaws three legs
// give a different silhouette at every angle and the machine looks like it is
// falling over at half of them. Four is rotationally stable, which is what a
// billboard sprite actually needs, and it reads as a rig rather than a lander.
//
// Splayed wide (stance ~1.6x the body) so it looks planted rather than perched.
// The mast sits OFF CENTRE so the silhouette stays asymmetric and reads
// engineered rather than decorative -- with four legs that offset is doing more
// work, since the legs no longer break the symmetry on their own.
export const EX = {
  bodyR: 13, // body half-width
  bodyZ0: 9, // underside height off the ground
  bodyZ1: 20, // top of the hex body
  legReach: 21, // how far a foot lands from centre
  // four legs on the diagonals, so the front pair frames the body rather than one
  // leg splitting it down the middle at yaw 0
  legYaws: [-2.356, -0.785, 0.785, 2.356],
  mastX: 3.5, // mast offset from centre -- the asymmetry
  mastZ1: 40, // top of the mast at rest
  headR: 7,
};

/**
 * Rebuild the model.
 * @param {{ pistonT?: number, headYaw?: number, damage?: number, legFold?: number }} pose
 *   pistonT 0..1 the mast's working stroke; headYaw radians; damage 0..1 (1 = dead);
 *   legFold 0..1 folds the legs in for flight (0 = planted).
 */
export function buildExtractor(pose = {}) {
  exFaces.length = 0;
  const piston = (pose.pistonT || 0) * 3.2;
  const fold = pose.legFold || 0;
  const dmg = Math.max(0, Math.min(1, pose.damage || 0));

  // ── LEGS: a thigh angled out and down, then a vertical shin onto a rusted pad.
  //    They fold UP and IN, so a folded machine is a compact brick in the sky and
  //    an unfolded one is visibly reaching for ground.
  for (const yaw of EX.legYaws) {
    const reach = EX.legReach * (1 - fold * 0.72);
    const footZ = EX.bodyZ0 * fold * 0.9;
    boxYaw(6, -2.4, EX.bodyZ0 + 1, reach, 2.4, EX.bodyZ0 + 5.2, yaw, STEEL);
    boxYaw(reach - 3.4, -2.0, footZ, reach + 1.2, 2.0, EX.bodyZ0 + 3.4, yaw, DARK);
    boxYaw(reach - 4.6, -3.2, footZ, reach + 2.6, 3.2, footZ + 1.8, yaw, RUST);
  }

  // ── BODY: a low hexagonal drum, wider than tall. Built as three stacked slabs
  //    rather than a true hex prism -- at sprite resolution the stepped profile
  //    reads as machined plating and costs a fraction of the faces.
  const r = EX.bodyR;
  box(-r * 0.62, -r * 0.62, EX.bodyZ0, r * 0.62, r * 0.62, EX.bodyZ0 + 2.2, DARK);
  box(-r, -r * 0.86, EX.bodyZ0 + 2.2, r, r * 0.86, EX.bodyZ1 - 3.2, STEEL);
  box(-r * 0.86, -r, EX.bodyZ0 + 2.2, r * 0.86, r, EX.bodyZ1 - 3.2, STEEL);
  box(-r * 0.74, -r * 0.74, EX.bodyZ1 - 3.2, r * 0.74, r * 0.74, EX.bodyZ1, STEEL);

  // ── THE WAIST BAND: the health readout, and the only emissive structure. It
  //    is a RING of four segments rather than a bar, so it reads from any yaw --
  //    a sprite baked at 8 angles cannot rely on a bar facing the camera.
  const lit = 1 - dmg;
  for (let i = 0; i < 4; i++) {
    const on = i / 4 < lit;
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(a) * r * 0.94;
    const by = Math.sin(a) * r * 0.94;
    box(
      bx - 3.4,
      by - 3.4,
      EX.bodyZ0 + 5.4,
      bx + 3.4,
      by + 3.4,
      EX.bodyZ0 + 7.4,
      on ? AMBER : DARK,
      on ? 0.85 : 0,
    );
  }

  // ── MAST: offset, with a sliding inner column. The piston is the one idle
  //    animation, and it is what says the machine is WORKING rather than parked.
  box(EX.mastX - 2.6, -2.6, EX.bodyZ1, EX.mastX + 2.6, 2.6, EX.mastZ1 - 9, STEEL);
  box(EX.mastX - 1.7, -1.7, EX.mastZ1 - 9 - piston, EX.mastX + 1.7, 1.7, EX.mastZ1 - piston, DARK);

  // ── HEAD: a flat wedge on the mast, yawed to track. A lamp at its nose is the
  //    second emissive, and it DIMS as the machine dies -- with the hang pose
  //    that is the whole "it is failing" read, no bar required.
  const hz = EX.mastZ1 - piston;
  const hy = pose.headYaw || 0;
  const hc = Math.cos(hy),
    hs = Math.sin(hy);
  const hx = EX.mastX;
  const wedge = (dx, dy, dz, sx, sy, sz, ramp, emit) => {
    const cx = hx + dx * hc - dy * hs;
    const cy2 = dx * hs + dy * hc;
    box(cx - sx, cy2 - sy, hz + dz - sz, cx + sx, cy2 + sy, hz + dz + sz, ramp, emit);
  };
  wedge(0, 0, 1.5, EX.headR * 0.5, EX.headR * 0.62, 2.4, STEEL);
  wedge(EX.headR * 0.62, 0, 1.5, EX.headR * 0.44, EX.headR * 0.34, 1.5, STEEL);
  wedge(EX.headR * 1.02, 0, 1.5, 1.5, 1.5, 1.5, AMBER, dmg > 0.8 ? 0.15 : 0.95);

  return exFaces;
}
