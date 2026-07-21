import {
  GAIT_STEPS,
  MORPH_STEPS,
  YAWS,
  bakeMorph,
  buildsAvoided,
  cellFor,
  planMorphAtlas,
  savedMsPerSecond,
} from '../../src/morph/morphBake.js';
import {
  classifyMorphGeometry,
  clearMorphBakeCache,
  getMorphBakeStats,
} from '../../src/morph/morphRuntimeCache.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import {
  buildShip,
  buildWalker,
  makePalette,
  renderRoverSprite,
} from '../../src/morph/rover.js';
import { cellForOmniFrame, validateOmniPlan } from '../../src/render/omniSpriteBake.js';

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let result = false;
  try {
    result = fn();
  } catch (error) {
    result = false;
    if (process.env.VERBOSE) console.error(name, error);
  }
  if (result) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}`);
  }
}

const CW = 96;
const CH = 84;
const plan = planMorphAtlas(CW, CH);

ok(
  'morph atlas follows the shared omnidirectional contract',
  () => plan.yaws === YAWS && YAWS === 8 && validateOmniPlan(plan).length === 0,
);
ok(
  'both equipped walk cycles are baked',
  () =>
    plan.ranges['walk-greatsword'].frames === GAIT_STEPS &&
    plan.ranges['walk-heavybolt'].frames === GAIT_STEPS,
);
ok('unused ship-bank rows are gone', () => !plan.ranges.shipBank && !plan.ranges['ship-bank']);
ok('the transition remains sampled below its stepping budget', () => 950 / MORPH_STEPS < 100);
ok(
  'the bake still replaces material repeated work',
  () => savedMsPerSecond(0.847) > 40 && buildsAvoided(600) === 36000,
);
ok('authored gait sample phases resolve to their own frame, never the row before', () => {
  for (let frame = 0; frame < GAIT_STEPS; frame++) {
    const selection = classifyMorphGeometry('walker', {
      phase: (frame / GAIT_STEPS) * Math.PI * 2,
      mov: 1,
      m: 1,
      weapon: 'greatsword',
    });
    if (!selection || selection.frame !== frame) return false;
  }
  return true;
});
ok('a real phase just below a gait boundary stays in the previous frame', () => {
  const selection = classifyMorphGeometry('walker', {
    phase: ((3 - 1e-5) / GAIT_STEPS) * Math.PI * 2,
    mov: 1,
    m: 1,
    weapon: 'greatsword',
  });
  return selection && selection.frame === 2;
});

function fakeCanvas(w, h) {
  return {
    width: w,
    height: h,
    getContext() {
      return {
        clearRect() {},
        drawImage() {},
      };
    },
  };
}

clearMorphBakeCache();
const spec = generateMorphSpec(12345);
let renderCalls = 0;
const baked = bakeMorph(
  {
    buildWalker,
    buildShip,
    makePalette,
    renderRoverSprite() {
      renderCalls++;
    },
  },
  spec,
  fakeCanvas,
);

const afterBake = getMorphBakeStats();
ok(
  'geometry builds once per action frame, not once per yaw',
  () => afterBake.bakeBuilds === baked.plan.rows.length && renderCalls === baked.plan.rows.length * YAWS,
);
ok(
  'the runtime cache registered every planned geometry frame',
  () => afterBake.registeredFrames === baked.plan.rows.length,
);
ok(
  'atlas memory is measured from its actual dimensions',
  () => afterBake.atlasBytes === baked.plan.width * baked.plan.height * 4,
);

const walkPose = {
  phase: (3 / GAIT_STEPS) * Math.PI * 2,
  mov: 1,
  m: 1,
  t: 293.1,
  weapon: 'greatsword',
};
const cachedFaces = buildWalker(
  makePalette('ALLIANCE'),
  walkPose,
  spec.body.bot.dims,
  spec.body.bot.topo,
);
const walkCell = cellFor(baked.plan, 'walk', 0, 3, CW, CH);
const expectedWalkCell = cellForOmniFrame(baked.plan, 'walk-greatsword', 3, 3, CW, CH);
ok(
  'a supported live walk resolves geometry and pixels from the same cached frame',
  () =>
    cachedFaces.length > 100 &&
    walkCell &&
    expectedWalkCell &&
    walkCell.x === expectedWalkCell.x &&
    walkCell.y === expectedWalkCell.y,
);
ok('a supported live walk records a real geometry-cache hit', () => getMorphBakeStats().geometryHits === 1);

const beforeOtherPalette = getMorphBakeStats();
buildWalker(
  makePalette('SPECTRE'),
  walkPose,
  spec.body.bot.dims,
  spec.body.bot.topo,
);
const afterOtherPalette = getMorphBakeStats();
ok(
  'the same geometry under a different palette cannot reuse coloured faces',
  () =>
    afterOtherPalette.geometryHits === beforeOtherPalette.geometryHits &&
    afterOtherPalette.geometryBuilds === beforeOtherPalette.geometryBuilds,
);

buildWalker(
  makePalette('ALLIANCE'),
  walkPose,
  spec.body.bot.dims,
  spec.body.bot.topo,
);
ok(
  'equivalent palette objects resolve the same visual cache scope',
  () => getMorphBakeStats().geometryHits === afterOtherPalette.geometryHits + 1,
);

buildWalker(
  makePalette('ALLIANCE'),
  {
    ...walkPose,
    atk: { seq: 0, t: 0.5 },
  },
  spec.body.bot.dims,
  spec.body.bot.topo,
);
ok(
  'dynamic combat poses fail closed to the live renderer',
  () => cellFor(baked.plan, 'walk', 0, 0, CW, CH) === null,
);

const requireCanvas = process.argv.includes('--require-canvas');
let canvasMod = null;
try {
  canvasMod = await import('../../tools/headlessCanvas.mjs');
} catch (error) {
  if (requireCanvas) throw error;
}
if (canvasMod) {
  const { createCanvas } = canvasMod;
  clearMorphBakeCache();
  const visual = bakeMorph(
    { buildWalker, buildShip, makePalette, renderRoverSprite },
    spec,
    (w, h) => createCanvas(w, h),
  );
  const live = createCanvas(CW, CH);
  const C = makePalette('ALLIANCE');
  const faces = buildWalker(
    C,
    {
      phase: 0,
      mov: 1,
      m: 1,
      t: 0,
      weapon: 'greatsword',
    },
    spec.body.bot.dims,
    spec.body.bot.topo,
  );
  renderRoverSprite(live, faces, C, {
    heading: 0,
    pitch: 0,
    roll: 0,
    susp: null,
    scale: 1.15,
    sun: 50,
    bands: 4,
    anchorY: Math.round(CH * (27 / 42)),
  });
  const cell = cellForOmniFrame(visual.plan, 'walk-greatsword', 0, 0, CW, CH);
  const a = live.getContext('2d').getImageData(0, 0, CW, CH).data;
  const b = visual.canvas.getContext('2d').getImageData(cell.x, cell.y, CW, CH).data;
  ok('a baked equipped frame is byte-identical to its live render', () => {
    let painted = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] > 8) painted++;
      if (
        a[i] !== b[i] ||
        a[i + 1] !== b[i + 1] ||
        a[i + 2] !== b[i + 2] ||
        a[i + 3] !== b[i + 3]
      )
        return false;
    }
    return painted > 100;
  });
}

console.log(`morph-bake: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
