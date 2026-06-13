// ── DWELLER PHYSICS: a held-marionette, NOT a ragdoll ─────────────────────
// Modelled on Fallout Shelter: players describe the dwellers as "puppets on
// wires." Grab one and it is LIFTED UPRIGHT -- the torso stays vertical (head
// up, feet down) and only the LIMBS dangle and swing with lag, like a
// marionette. On release the body falls upright, lands on its feet, stands.
// It never collapses into a flopped ragdoll.
//
//   - TORSO: a rigid upright column (pelvis->chest->neck->head) carried by a
//     sway angle `lean` (a damped pendulum that lags carry motion, restores
//     to vertical). Held: the chest eases to the cursor. Free: the pelvis
//     falls and rests at standing height (feet on the floor).
//   - LIMBS: each arm/leg is a damped ANGULAR double-pendulum hanging from the
//     shoulder/hip -- gravity always restores it to hanging-down (so it can
//     NEVER invert), body acceleration throws it into a swing, and the lower
//     bone lags the upper. At rest the angles are zero -> a clean stand.

const G = 0.05; // torso gravity (world units / step^2)
const LEAN_DAMP = 0.9;
const LEAN_K = 0.16; // torso restoring spring toward vertical
const LEAN_DRIVE = 0.05;
const LEAN_MAX = 0.5;
const PEL_DAMP = 0.95;

// limb pendulum tuning
const LIMB_G = 0.05; // gravity restoring torque toward hanging-down
const LIMB_DAMP = 0.9; // swing damping
const SWING_DRIVE = 3.2; // how hard body acceleration throws the limbs
const LOWER_LAG = 0.16; // lower bone follows the upper with this lag

export const SHOULDER_X = 1.72;
export const HIP_X = 0.92;

const SPINE_PC = 5.0,
  SPINE_CN = 1.4,
  SPINE_NH = 1.0;
const SHO_UP = 0.8;
const CARRY = 5.6; // carry handle height above the pelvis (upper chest)

const UPPER_ARM = 2.95,
  FOREARM = 2.55;
const THIGH = 3.2,
  SHIN = 3.1;
const FOOT_Z = 0.7;
const STAND_Z = FOOT_Z + THIGH + SHIN; // pelvis height when standing

export function makeRagdoll(baseX = 0, baseY = 0) {
  const pel = { y: baseY, z: STAND_Z, py: baseY, pz: STAND_Z };
  const lean = { a: 0, pa: 0 };
  const homeY = baseY;
  let grounded = true;
  let prevVy = 0;

  // limbs: th1 (upper from vertical, +y forward), th2 (lower). w = ang vel.
  const limb = () => ({ th1: 0, w1: 0, th2: 0, w2: 0 });
  const arms = { L: limb(), R: limb() };
  const legs = { L: limb(), R: limb() };

  function torso() {
    const uy = Math.sin(lean.a),
      uz = Math.cos(lean.a);
    const chest = [pel.y + uy * SPINE_PC, pel.z + uz * SPINE_PC];
    const neck = [chest[0] + uy * SPINE_CN, chest[1] + uz * SPINE_CN];
    const head = [neck[0] + uy * SPINE_NH, neck[1] + uz * SPINE_NH];
    return {
      uy,
      uz,
      chest,
      neck,
      head,
      shY: chest[0] + uy * SHO_UP,
      shZ: chest[1] + uz * SHO_UP,
      hipY: pel.y,
      hipZ: pel.z,
    };
  }

  // advance one limb (gravity-down restore + swing drive + lower-bone lag)
  function stepLimb(p, accel, settle) {
    // upper
    p.w1 += -LIMB_G * Math.sin(p.th1); // gravity pulls toward hanging-down
    p.w1 += -SWING_DRIVE * accel; // pivot accel throws it (trails motion)
    p.w1 *= LIMB_DAMP;
    p.th1 += p.w1;
    // lower: its own gravity + follows the upper with lag
    p.w2 += -LIMB_G * Math.sin(p.th2);
    p.w2 += LOWER_LAG * (p.th1 - p.th2);
    p.w2 += -SWING_DRIVE * 0.6 * accel;
    p.w2 *= LIMB_DAMP;
    p.th2 += p.w2;
    if (settle > 0) {
      // ease angles toward zero (a clean stand) when grounded + not held
      p.th1 *= 1 - settle;
      p.th2 *= 1 - settle;
      p.w1 *= 1 - settle;
      p.w2 *= 1 - settle;
    }
  }

  function step(grab) {
    // ── torso: carry (eased) or fall to standing ──
    if (grab) {
      const uy = Math.sin(lean.a),
        uz = Math.cos(lean.a);
      const ty = grab.y - uy * CARRY,
        tz = grab.z - uz * CARRY;
      pel.py = pel.y;
      pel.pz = pel.z;
      pel.y += (ty - pel.y) * 0.5; // ease (no teleport spike) + weighty follow
      pel.z += (tz - pel.z) * 0.5;
      grounded = false;
    } else {
      const vy = (pel.y - pel.py) * PEL_DAMP,
        vz = (pel.z - pel.pz) * PEL_DAMP;
      pel.py = pel.y;
      pel.pz = pel.z;
      pel.y += vy;
      pel.z += vz - G;
      if (pel.z <= STAND_Z) {
        pel.z = STAND_Z;
        pel.py += (pel.y - pel.py) * 0.4;
        pel.y += (homeY - pel.y) * 0.05;
        grounded = true;
      } else {
        grounded = false;
      }
    }

    // ── torso sway ──
    const vyNow = pel.y - pel.py;
    const drive = vyNow * LEAN_DRIVE;
    const la = (lean.a - lean.pa) * LEAN_DAMP;
    lean.pa = lean.a;
    lean.a += la - LEAN_K * lean.a - drive;
    if (grounded && !grab) lean.a *= 0.8;
    if (lean.a > LEAN_MAX) lean.a = LEAN_MAX;
    else if (lean.a < -LEAN_MAX) lean.a = -LEAN_MAX;

    // ── limbs: angular pendulums driven by the pivot's horizontal accel ──
    const accel = vyNow - prevVy; // body horizontal acceleration
    prevVy = vyNow;
    const settle = grounded && !grab ? 0.22 : 0;
    stepLimb(arms.L, accel, settle);
    stepLimb(arms.R, accel, settle);
    stepLimb(legs.L, accel, settle);
    stepLimb(legs.R, accel, settle);
  }

  // end positions from a limb's angles, hanging from pivot (py,pz)
  function armEnds(p, pvY, pvZ) {
    const e = [pvY + UPPER_ARM * Math.sin(p.th1), pvZ - UPPER_ARM * Math.cos(p.th1)];
    const h = [e[0] + FOREARM * Math.sin(p.th2), e[1] - FOREARM * Math.cos(p.th2)];
    return { e, h };
  }
  function legEnds(p, pvY, pvZ) {
    const k = [pvY + THIGH * Math.sin(p.th1), pvZ - THIGH * Math.cos(p.th1)];
    const f = [k[0] + SHIN * Math.sin(p.th2), k[1] - SHIN * Math.cos(p.th2)];
    return { k, f };
  }

  function joints() {
    const T = torso();
    const bx = baseX;
    const j = {};
    j.pelvis = [bx, pel.y, pel.z];
    j.chest = [bx, T.chest[0], T.chest[1]];
    j.neck = [bx, T.neck[0], T.neck[1]];
    j.head = [bx, T.head[0], T.head[1]];
    j.hipL = [bx - HIP_X, pel.y, pel.z];
    j.hipR = [bx + HIP_X, pel.y, pel.z];
    j.shoulderL = [bx - SHOULDER_X, T.shY, T.shZ];
    j.shoulderR = [bx + SHOULDER_X, T.shY, T.shZ];
    const aL = armEnds(arms.L, T.shY, T.shZ),
      aR = armEnds(arms.R, T.shY, T.shZ);
    j.elbowL = [bx - SHOULDER_X, aL.e[0], aL.e[1]];
    j.handL = [bx - SHOULDER_X, aL.h[0], aL.h[1]];
    j.elbowR = [bx + SHOULDER_X, aR.e[0], aR.e[1]];
    j.handR = [bx + SHOULDER_X, aR.h[0], aR.h[1]];
    const lL = legEnds(legs.L, pel.y, pel.z),
      lR = legEnds(legs.R, pel.y, pel.z);
    j.kneeL = [bx - HIP_X, lL.k[0], lL.k[1]];
    j.footL = [bx - HIP_X, lL.f[0], lL.f[1]];
    j.kneeR = [bx + HIP_X, lR.k[0], lR.k[1]];
    j.footR = [bx + HIP_X, lR.f[0], lR.f[1]];
    return j;
  }

  function reset() {
    pel.y = homeY;
    pel.z = STAND_Z;
    pel.py = homeY;
    pel.pz = STAND_Z;
    lean.a = 0;
    lean.pa = 0;
    prevVy = 0;
    for (const s of ['L', 'R']) {
      arms[s].th1 = arms[s].w1 = arms[s].th2 = arms[s].w2 = 0;
      legs[s].th1 = legs[s].w1 = legs[s].th2 = legs[s].w2 = 0;
    }
  }

  return {
    pel,
    lean,
    arms,
    legs,
    step,
    joints,
    reset,
    baseX,
    baseY,
    get grounded() {
      return grounded;
    },
    STAND_Z,
    CARRY,
  };
}
