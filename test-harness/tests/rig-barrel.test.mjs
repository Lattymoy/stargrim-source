// ── THE RIG BARREL'S CONTRACT ────────────────────────────────────────────────
// [[Codebase Audit 2026-07-25]]. The rig package went DARK to test:fast --
// 7,012 lines across rig/frames, rig/draw and rig/customize with no suite
// reaching them. It had reach only through crewPortrait, and when portraits
// moved to the baked amber PNGs that last thread was cut. Its real gate,
// rig-parity, lives OUTSIDE test:fast (the goldens gap recorded at audit g),
// so a barrel break would have surfaced only when somebody ran the golden by
// hand.
//
// This suite IMPORTS the barrel, which is the point: it restores reach and it
// guards the Crew Rig Arc's whole thesis -- that crew-rig.mjs is a front door
// nobody has to look behind.
import * as barrel from '../../src/crew-rig.mjs';

let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch {
    r = false;
  }
  if (r) pass++;
  else {
    console.error('FAIL: ' + name);
    fail++;
  }
};

// the five the GAME imports (stargazeScene) -- the surface that must never move
const GAME_API = ['init', 'setState', 'createDefaultPose', 'drawRiggedIdle', 'setPalette'];
ok('the game surface is present and callable', () =>
  GAME_API.every((n) => typeof barrel[n] === 'function'),
);

// the wide surface the prototypes consume
const WIDE = [
  'drawRiggedWalk',
  'drawWeaponHold',
  'drawMeleeSwing',
  'drawHead',
  'drawHeadAssembled',
  'resolveJoints',
  'worldToScreen',
  'solveArm',
  'solveElbow',
  'interpWalkKeyframes',
  'getCurrentFrame',
];
ok('the wide drawing/solving surface resolves', () =>
  WIDE.every((n) => typeof barrel[n] === 'function'),
);

// the data catalogues, re-exported from rig/frames
const DATA = ['ALL_FRAMES', 'IDLE_PARTS', 'WALK_KEYFRAMES', 'REST', 'JOINTS', 'JOINT_BY_NAME'];
ok(
  'the frame catalogues resolve and are populated',
  () =>
    DATA.every((n) => barrel[n] != null) &&
    Object.keys(barrel.ALL_FRAMES).length > 0 &&
    barrel.JOINTS.length > 0,
);

ok('the limb constants come through', () =>
  [barrel.L1_ARM, barrel.L2_ARM, barrel.L1_LEG, barrel.L2_LEG].every((v) => typeof v === 'number'),
);

ok('createDefaultPose returns a FRESH clone each call', () => {
  const a = barrel.createDefaultPose();
  const b = barrel.createDefaultPose();
  if (!a || typeof a !== 'object' || a === b) return false;
  const k = Object.keys(a)[0];
  a[k] = { __mutated: true };
  return JSON.stringify(barrel.createDefaultPose()[k]) !== JSON.stringify(a[k]);
});

ok('resolveJoints answers a headPivot in joint space', () => {
  const j = barrel.resolveJoints(barrel.createDefaultPose());
  return j && j.headPivot && typeof j.headPivot.x === 'number' && typeof j.headPivot.y === 'number';
});

ok('the barrel exposes no undefined names', () =>
  Object.keys(barrel).every((k) => barrel[k] !== undefined),
);

console.log(`rig-barrel: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
