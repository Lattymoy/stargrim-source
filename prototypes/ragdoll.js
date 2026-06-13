// ── RAGDOLL: a Verlet point-mass skeleton for the voxel soldier ───────────
// Fallout-Shelter-style: grab a joint and the rest dangles + flails on
// physics, fling it, it settles on the ground. The sim runs in the SIDE-ON
// (y, z) plane -- y = horizontal on screen, z = up -- with a structural x per
// limb so left/right read in the side view. buildFigurePosed renders the
// soldier from the joints this produces, so the same model flops.
//
// Position-based Verlet: stable under hard grabs and stacked constraints,
// no velocity blowups. Each frame: integrate -> satisfy bone constraints
// (several iterations) -> clamp to the floor. The grabbed point is pinned to
// the cursor but keeps its prior position, so releasing flings it.

const G = 0.042; // gravity per step (world units / step^2)
const DAMP = 0.99; // air drag (velocity retention)
const GROUND_FRICTION = 0.55; // horizontal velocity kept on ground contact
const ITER = 14; // constraint relaxation passes

export const SHOULDER_X = 1.72;
export const HIP_X = 0.92;

// rest stance (world units, z up). y is local; the figure's base y is added
// in. Limb points carry their structural x so drawn bones keep 3D length.
function restPose(baseY) {
  const P = (x, y, z, r) => ({ x, y: baseY + y, z, py: baseY + y, pz: z, r, pinned: false });
  return {
    head: P(0, 0, 14.4, 0.7),
    neck: P(0, 0, 13.4, 0.5),
    chest: P(0, 0, 12.0, 1.0),
    pelvis: P(0, 0, 7.0, 0.9),
    elbowL: P(-SHOULDER_X, 0, 9.7, 0.5),
    handL: P(-SHOULDER_X, 0, 7.3, 0.5),
    elbowR: P(SHOULDER_X, 0, 9.7, 0.5),
    handR: P(SHOULDER_X, 0, 7.3, 0.5),
    kneeL: P(-HIP_X, 0, 3.9, 0.5),
    footL: P(-HIP_X, 0, 0.7, 0.7),
    kneeR: P(HIP_X, 0, 3.9, 0.5),
    footR: P(HIP_X, 0, 0.7, 0.7),
  };
}

// bones: [a, b] name pairs. Lengths are measured in the (y,z) plane at rest
// (x is structural/constant per bone end), so constraints live in 2D while
// the drawn segments stay rigid in 3D.
const BONES = [
  ['head', 'neck'],
  ['neck', 'chest'],
  ['chest', 'pelvis'],
  ['chest', 'head'], // stiffener: keeps the neck from folding flat
  ['chest', 'elbowL'],
  ['elbowL', 'handL'],
  ['chest', 'elbowR'],
  ['elbowR', 'handR'],
  ['pelvis', 'kneeL'],
  ['kneeL', 'footL'],
  ['pelvis', 'kneeR'],
  ['kneeR', 'footR'],
];

export function makeRagdoll(baseX = 0, baseY = 0) {
  const pts = restPose(baseY);
  const bones = BONES.map(([a, b]) => {
    const dy = pts[b].y - pts[a].y,
      dz = pts[b].z - pts[a].z;
    return { a, b, len: Math.hypot(dy, dz) };
  });

  function step(grab) {
    // integrate
    for (const k in pts) {
      const p = pts[k];
      if (p.pinned) continue;
      const vy = (p.y - p.py) * DAMP,
        vz = (p.z - p.pz) * DAMP;
      p.py = p.y;
      p.pz = p.z;
      p.y += vy;
      p.z += vz - G;
    }
    // grabbed point: snap to the cursor (keeps py/pz -> release flings)
    if (grab && pts[grab.name]) {
      const p = pts[grab.name];
      p.y = grab.y;
      p.z = grab.z;
    }
    // satisfy bones + floor, relaxed
    for (let it = 0; it < ITER; it++) {
      for (const bn of bones) {
        const a = pts[bn.a],
          b = pts[bn.b];
        const dy = b.y - a.y,
          dz = b.z - a.z;
        const d = Math.hypot(dy, dz) || 1e-4;
        const diff = (d - bn.len) / d;
        const ax = grab && grab.name === bn.a ? 0 : 0.5;
        const bx = grab && grab.name === bn.b ? 0 : 0.5;
        const tot = ax + bx || 1;
        const ka = ax / tot,
          kb = bx / tot;
        a.y += dy * diff * ka;
        a.z += dz * diff * ka;
        b.y -= dy * diff * kb;
        b.z -= dz * diff * kb;
      }
      // floor
      for (const k in pts) {
        const p = pts[k];
        if (p.z < p.r) {
          p.z = p.r;
          p.py += (p.y - p.py) * GROUND_FRICTION; // shed horizontal speed
        }
      }
    }
  }

  // the JOINTS object buildFigurePosed wants (3D points with structural x).
  // baseX shifts the whole figure along world-x (its render placement).
  function joints() {
    const j = {};
    const bx = baseX;
    const c = pts.chest,
      pv = pts.pelvis;
    j.pelvis = [bx, pv.y, pv.z];
    j.chest = [bx, c.y, c.z];
    j.neck = [bx, pts.neck.y, pts.neck.z];
    j.head = [bx, pts.head.y, pts.head.z];
    j.hipL = [bx - HIP_X, pv.y, pv.z];
    j.hipR = [bx + HIP_X, pv.y, pv.z];
    j.shoulderL = [bx - SHOULDER_X, c.y, c.z + 0.8];
    j.shoulderR = [bx + SHOULDER_X, c.y, c.z + 0.8];
    for (const sd of ['L', 'R']) {
      j['elbow' + sd] = [bx + pts['elbow' + sd].x, pts['elbow' + sd].y, pts['elbow' + sd].z];
      j['hand' + sd] = [bx + pts['hand' + sd].x, pts['hand' + sd].y, pts['hand' + sd].z];
      j['knee' + sd] = [bx + pts['knee' + sd].x, pts['knee' + sd].y, pts['knee' + sd].z];
      j['foot' + sd] = [bx + pts['foot' + sd].x, pts['foot' + sd].y, pts['foot' + sd].z];
    }
    return j;
  }

  // tug the whole ragdoll toward a resting upright stance (used to "stand up"
  // and for a gentle settle); soft so it still reads as physics.
  function nudgeUpright(k) {
    const rest = restPose(centroidY());
    for (const name in pts) {
      pts[name].y += (rest[name].y - pts[name].y) * k;
      pts[name].z += (rest[name].z - pts[name].z) * k;
    }
  }
  function centroidY() {
    return (pts.pelvis.y + pts.chest.y) / 2;
  }

  return { pts, bones, step, joints, nudgeUpright, centroidY, baseX, baseY };
}
