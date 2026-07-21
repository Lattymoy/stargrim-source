import {
  OMNI_YAWS,
  cellForOmniAction,
  cellForOmniFrame,
  planOmniAtlas,
  validateOmniPlan,
  wrapOmniYaw,
} from '../../src/render/omniSpriteBake.js';

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let result = false;
  try {
    result = fn();
  } catch {
    result = false;
  }
  if (result) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}`);
  }
}

const plan = planOmniAtlas(
  [
    { name: 'idle', frames: 2 },
    { name: 'walk', frames: 8 },
    { name: 'attack', frames: 5 },
  ],
  48,
  64,
);

ok('the shared contract uses eight yaws', () => plan.yaws === OMNI_YAWS && OMNI_YAWS === 8);
ok('actions occupy contiguous row ranges', () => validateOmniPlan(plan).length === 0);
ok(
  'atlas dimensions equal planned cells',
  () => plan.width === 48 * 8 && plan.height === 64 * 15 && plan.cells === 15 * 8,
);
ok('yaw wraps in both directions', () => wrapOmniYaw(-1) === 7 && wrapOmniYaw(8) === 0);
ok('frame indexing stays inside its action', () => {
  const first = cellForOmniFrame(plan, 'walk', 0, 0);
  const last = cellForOmniFrame(plan, 'walk', 99, 7);
  return first.y === 2 * 64 && last.y === 9 * 64 && last.x === 7 * 48;
});
ok('normalised action time clamps at both ends', () => {
  const first = cellForOmniAction(plan, 'attack', -4, 0);
  const last = cellForOmniAction(plan, 'attack', 4, 0);
  return first.y === 10 * 64 && last.y === 14 * 64;
});
ok('unknown actions fail closed', () => cellForOmniFrame(plan, 'missing', 0, 0) === null);
ok('duplicate action names are rejected', () => {
  try {
    planOmniAtlas(
      [
        { name: 'idle', frames: 1 },
        { name: 'idle', frames: 1 },
      ],
      32,
      32,
    );
    return false;
  } catch {
    return true;
  }
});

console.log(`omni-sprite-bake: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
