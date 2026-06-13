// Dweller physics (prototypes/ragdoll.js) -- the HELD-MARIONETTE model, not a
// ragdoll. Asserts the Fallout-Shelter behavior: stands on the floor; when
// carried the torso stays UPRIGHT (head above chest above pelvis) and lifts
// off the ground while the limbs dangle; bones keep rigid length; on release
// it falls and stands back up. No DOM -- pure simulation.

import { makeRagdoll, SHOULDER_X, HIP_X } from '../../prototypes/ragdoll.js';

let pass = 0;
let fail = 0;
const ok = (n, c) => {
  if (typeof c === 'function') c = c();
  if (c) pass++;
  else {
    fail++;
    console.error('FAIL:', n);
  }
};
const dist = (a, b) => Math.hypot(a[1] - b[1], a[2] - b[2]); // (y,z) distance
const finite = (p) => p.every(Number.isFinite);

// ── stands on the floor, upright ──
{
  const d = makeRagdoll(0, 0);
  for (let i = 0; i < 90; i++) d.step(null);
  const j = d.joints();
  ok('stands: grounded', d.grounded);
  ok('stands: pelvis at standing height', Math.abs(d.pel.z - d.STAND_Z) < 0.1);
  ok('stands: upright (head well above pelvis)', j.head[2] - j.pelvis[2] > 6);
  ok('stands: feet on the floor', j.footL[2] < 1.0 && j.footR[2] < 1.0);
}

// ── carried: torso stays UPRIGHT and lifts off the ground; limbs dangle ──
{
  const d = makeRagdoll(0, 0);
  for (let i = 0; i < 90; i++) d.step({ y: 0, z: 16 });
  const j = d.joints();
  ok(
    'carry: torso stacks upright (head>chest>pelvis)',
    j.head[2] > j.chest[2] && j.chest[2] > j.pelvis[2],
  );
  ok('carry: lifted off the floor', d.pel.z > d.STAND_Z + 1);
  ok(
    'carry: feet dangle (off the floor, below the hips)',
    j.footL[2] > 1.5 && j.footL[2] < j.hipL[2],
  );
  ok(
    'carry: hands hang below the shoulders',
    j.handL[2] < j.shoulderL[2] && j.handR[2] < j.shoulderR[2],
  );
  // not flopped: head stays roughly over the pelvis (small horizontal offset)
  ok('carry: not flopped (head ~ over pelvis)', Math.abs(j.head[1] - j.pelvis[1]) < 3.5);
}

// ── bones keep rigid drawn length (limbs are inextensible) ──
{
  const d = makeRagdoll(0, 0);
  for (let i = 0; i < 30; i++) d.step({ y: 6, z: 15 }); // yank around
  for (let i = 0; i < 40; i++) d.step(null);
  const j = d.joints();
  const near = (a, b, len) => Math.abs(dist(a, b) - len) / len < 0.08;
  ok(
    'bone: upper arm rigid',
    near(j.shoulderL, j.elbowL, 2.95) && near(j.shoulderR, j.elbowR, 2.95),
  );
  ok('bone: forearm rigid', near(j.elbowL, j.handL, 2.55));
  ok('bone: thigh rigid', near(j.hipL, j.kneeL, 3.2));
  ok('bone: shin rigid', near(j.kneeL, j.footL, 3.1));
}

// ── released from a lift -> falls and stands back up ──
{
  const d = makeRagdoll(0, 0);
  for (let i = 0; i < 60; i++) d.step({ y: 0, z: 18 }); // hold up high
  ok('was lifted', d.pel.z > d.STAND_Z + 2);
  for (let i = 0; i < 240; i++) d.step(null); // let go
  ok('lands and stands (pelvis back to standing height)', Math.abs(d.pel.z - d.STAND_Z) < 0.2);
  ok('lands grounded', d.grounded);
}

// ── no NaN through a violent carry + release ──
{
  const d = makeRagdoll(0, 0);
  for (let i = 0; i < 50; i++) d.step({ y: i % 2 ? 9 : -9, z: 17 });
  for (let i = 0; i < 50; i++) d.step(null);
  const j = d.joints();
  ok('no NaN', Object.values(j).every(finite));
}

// ── structural + joints() completeness ──
ok('half-widths sane', SHOULDER_X > HIP_X && HIP_X > 0);
{
  const d = makeRagdoll(3, -1);
  const j = d.joints();
  const need = [
    'pelvis',
    'chest',
    'neck',
    'head',
    'hipL',
    'hipR',
    'shoulderL',
    'shoulderR',
    'elbowL',
    'elbowR',
    'handL',
    'handR',
    'kneeL',
    'kneeR',
    'footL',
    'footR',
  ];
  ok(
    'joints() complete [x,y,z]',
    need.every((n) => Array.isArray(j[n]) && j[n].length === 3 && finite(j[n])),
  );
  ok('baseX offsets central joints', Math.abs(j.pelvis[0] - 3) < 1e-9);
  d.reset();
  ok('reset returns to standing height', Math.abs(d.pel.z - d.STAND_Z) < 1e-9);
}

console.log(`ragdoll: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
