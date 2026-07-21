import {
  OMNI_PAGE_LIMIT,
  OMNI_YAWS,
  cellForOmniAction,
  cellForOmniFrame,
  cellForOmniManifestAction,
  cellForOmniManifestFrame,
  cellForOmniPagedAction,
  cellForOmniPagedFrame,
  planOmniAtlas,
  planOmniAtlasPages,
  publicAssetUrl,
  validateOmniManifest,
  validateOmniPlan,
  validateOmniRuntimeFaction,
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

const paged = planOmniAtlasPages([{ name: 'long', frames: 60 }], 96, 84);
ok(
  'large action sets split into bounded pages',
  () =>
    OMNI_PAGE_LIMIT === 4096 &&
    paged.rowsPerPage === 48 &&
    paged.pages.length === 2 &&
    paged.pages[0].height === 4032 &&
    paged.pages[1].height === 1008 &&
    validateOmniPlan(paged).length === 0,
);
ok('the page boundary preserves frame order and page-local coordinates', () => {
  const before = cellForOmniPagedFrame(paged, 'long', 47, 0);
  const after = cellForOmniPagedFrame(paged, 'long', 48, 0);
  const last = cellForOmniPagedFrame(paged, 'long', 59, 7);
  return (
    before.page === 0 &&
    before.y === 47 * 84 &&
    after.page === 1 &&
    after.y === 0 &&
    last.page === 1 &&
    last.y === 11 * 84 &&
    last.x === 7 * 96
  );
});
ok('normalised paged action time resolves the same final page', () => {
  const last = cellForOmniPagedAction(paged, 'long', 1, 7);
  return last.page === 1 && last.y === 11 * 84 && last.x === 7 * 96;
});
ok('a row wider than the texture budget is rejected', () => {
  try {
    planOmniAtlasPages([{ name: 'idle', frames: 1 }], 600, 84);
    return false;
  } catch (error) {
    return error.message.includes('exceeds page width');
  }
});
ok('page metadata drift is rejected', () => {
  const broken = structuredClone(paged);
  broken.pages[1].firstRow--;
  return validateOmniPlan(broken).some((error) => error.includes('non-contiguous page rows'));
});

const packedFaction = {
  atlas: 'foe.png',
  actions: {
    walk: {
      atlasX: 512,
      atlasY: 728,
      frameW: 66,
      frameH: 87,
      frames: 8,
      anchorX: 33,
      anchorY: 70,
      loop: true,
      loopSec: 0.9,
    },
  },
};
const explicitFaction = {
  atlas: 'extractor.png',
  actions: {
    reach: Array.from({ length: 4 }, (_, frame) =>
      Array.from({ length: OMNI_YAWS }, (_, yaw) => ({
        x: yaw * 99,
        y: frame * 121,
        w: 99,
        h: 121,
      })),
    ),
  },
};

ok('packed foe actions resolve through the shared manifest adapter', () => {
  const cell = cellForOmniManifestFrame(packedFaction, 'walk', 3, 6);
  return cell.x === 512 + 6 * 66 && cell.y === 728 + 3 * 87 && cell.w === 66 && cell.h === 87;
});
ok('explicit extractor cells resolve through the same adapter', () => {
  const cell = cellForOmniManifestFrame(explicitFaction, 'reach', 2, -1);
  return cell.x === 7 * 99 && cell.y === 2 * 121 && cell.w === 99 && cell.h === 121;
});
ok('manifest action time clamps without crossing actions', () => {
  const packed = cellForOmniManifestAction(packedFaction, 'walk', 2, 0);
  const explicit = cellForOmniManifestAction(explicitFaction, 'reach', -1, 0);
  return packed.y === 728 + 7 * 87 && explicit.y === 0;
});
ok('both committed manifest shapes validate under one contract', () => {
  const errors = validateOmniManifest({
    angles: OMNI_YAWS,
    factions: { packed: packedFaction, explicit: explicitFaction },
  });
  return errors.length === 0;
});
ok('a missing yaw is rejected rather than silently wrapping into a wrong cell', () => {
  const broken = structuredClone(explicitFaction);
  broken.actions.reach[1].pop();
  return validateOmniManifest({ angles: OMNI_YAWS, factions: { broken } }).some((e) =>
    e.includes('does not contain 8 yaws'),
  );
});

ok('runtime requirements accept a complete packed action inside its image', () => {
  return (
    validateOmniRuntimeFaction(packedFaction, {
      requiredActions: ['walk'],
      requireAnchors: true,
      requireLoopTiming: true,
      imageSize: { width: 1100, height: 1500 },
    }).length === 0
  );
});
ok('runtime requirements reject missing actions and anchors', () => {
  const broken = structuredClone(packedFaction);
  delete broken.actions.walk.anchorX;
  const errors = validateOmniRuntimeFaction(broken, {
    requiredActions: ['idle', 'walk'],
    requireAnchors: true,
  });
  return (
    errors.some((e) => e.includes('missing required action: idle')) &&
    errors.some((e) => e.includes('invalid anchors'))
  );
});
ok('runtime requirements reject invalid loop timing', () => {
  const broken = structuredClone(packedFaction);
  broken.actions.walk.loopSec = 0;
  return validateOmniRuntimeFaction(broken, { requireLoopTiming: true }).some((e) =>
    e.includes('loops without positive loopSec'),
  );
});
ok('runtime requirements reject source rectangles outside the loaded image', () => {
  return validateOmniRuntimeFaction(packedFaction, {
    imageSize: { width: 1000, height: 1400 },
  }).some((e) => e.includes('exceeds atlas bounds'));
});
ok('public assets resolve under the configured deployment base', () => {
  return (
    publicAssetUrl('foes/foe.png', '/stargrim-source/', 'https://lattymoy.github.io') ===
    'https://lattymoy.github.io/stargrim-source/foes/foe.png'
  );
});

console.log(`omni-sprite-bake: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
