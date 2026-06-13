// Ragdoll physics (prototypes/ragdoll.js). Position-based Verlet must keep
// bones rigid (constraint relaxation conserves length), never let a point
// punch through the floor, settle a dropped doll back onto its feet, and pin
// a grabbed joint to the cursor. No DOM -- pure simulation.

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

const restLen = (d) =>
  d.bones.map((b) => {
    const a = d.pts[b.a],
      c = d.pts[b.b];
    return { len: b.len, cur: Math.hypot(c.y - a.y, c.z - a.z) };
  });

// ── bones stay rigid through a hard perturbation + settle ──
{
  const d = makeRagdoll(0, 0);
  // yank a hand far away for several frames (like a violent fling)
  for (let i = 0; i < 40; i++) d.step({ name: 'handR', y: 12, z: 16 });
  for (let i = 0; i < 120; i++) d.step(null); // release + settle
  const bl = restLen(d);
  ok(
    'bones conserve length (<6% drift) after fling + settle',
    bl.every((b) => Math.abs(b.cur - b.len) / b.len < 0.06),
  );
  ok(
    'no NaN anywhere',
    Object.values(d.pts).every((p) => Number.isFinite(p.y) && Number.isFinite(p.z)),
  );
}

// ── floor: no point sinks below its radius once settled ──
{
  const d = makeRagdoll(0, 0);
  for (let i = 0; i < 200; i++) d.step(null);
  ok(
    'no point punches through the floor',
    Object.values(d.pts).every((p) => p.z >= p.r - 0.01),
  );
}

// ── a dropped doll settles low (feet on the ground, body collapsed onto it) ──
{
  const d = makeRagdoll(0, 0);
  // lift it up and drop (no support) -> it should fall and rest on the floor
  for (const k in d.pts) {
    d.pts[k].z += 6;
    d.pts[k].pz += 6;
  }
  for (let i = 0; i < 240; i++) d.step(null);
  const lowest = Math.min(...Object.values(d.pts).map((p) => p.z));
  ok('dropped doll falls to the floor', lowest <= 1.2);
}

// ── grab pins a joint to the target ──
{
  const d = makeRagdoll(0, 0);
  for (let i = 0; i < 60; i++) d.step({ name: 'head', y: 5, z: 18 });
  ok('grabbed head holds at the target', Math.hypot(d.pts.head.y - 5, d.pts.head.z - 18) < 0.5);
}

// ── nudgeUpright pulls the slumped doll back toward a stance ──
{
  const d = makeRagdoll(0, 0);
  for (let i = 0; i < 200; i++) d.step(null); // let it slump
  const beforeUp = d.pts.head.z - d.pts.pelvis.z;
  for (let i = 0; i < 60; i++) {
    d.nudgeUpright(0.2);
    d.step(null);
  }
  const afterUp = d.pts.head.z - d.pts.pelvis.z;
  ok('nudgeUpright raises the head over the pelvis (stands up)', afterUp > beforeUp);
}

// ── structural offsets sane ──
ok('shoulder/hip half-widths positive', SHOULDER_X > 0 && HIP_X > 0 && SHOULDER_X > HIP_X);

// ── joints() returns a full set for the renderer ──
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
    'joints() has every named point as [x,y,z]',
    need.every((n) => Array.isArray(j[n]) && j[n].length === 3 && j[n].every(Number.isFinite)),
  );
  ok('baseX shifts central joints along x', Math.abs(j.pelvis[0] - 3) < 1e-9);
}

console.log(`ragdoll: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
