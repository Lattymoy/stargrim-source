// The morph bake's LAYOUT and its justification. The rendering needs a canvas and
// cannot be gated headlessly, but the plan, the indexing and the arithmetic that
// argues for it all can -- and those are where a silent error would make the bake
// either wrong or pointless.
import {
  planMorphAtlas,
  cellFor,
  savedMsPerSecond,
  buildsAvoided,
  GAIT_STEPS,
  MORPH_STEPS,
  YAWS,
} from '../../src/morph/morphBake.js';

let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    r = false;
    if (process.env.VERBOSE) console.error(name, e);
  }
  if (r) pass++;
  else {
    fail++;
    console.log('FAIL:', name);
  }
};

const CW = 96,
  CH = 112;
const plan = planMorphAtlas(CW, CH);

ok('every form the plan names has at least one row', () => {
  const forms = new Set(plan.rows.map((r) => r.form));
  return ['walk', 'morph', 'ship', 'shipBank'].every((f) => forms.has(f));
});
ok(
  'the gait gets a full cycle',
  () => plan.rows.filter((r) => r.form === 'walk').length === GAIT_STEPS,
);
ok(
  'the transform gets its steps',
  () => plan.rows.filter((r) => r.form === 'morph').length === MORPH_STEPS,
);
ok('cells = rows x yaws', () => plan.cells === plan.rows.length * YAWS);
ok(
  'the atlas is exactly the cells it plans',
  () => plan.width === CW * YAWS && plan.height === CH * plan.rows.length,
);

// INDEXING is where an off-by-one silently draws the wrong frame forever
ok('u=0 lands on a form FIRST row', () => {
  const c = cellFor(plan, 'walk', 0, 0, CW, CH);
  const first = plan.rows.findIndex((r) => r.form === 'walk');
  return c.y === first * CH;
});
ok('u just under 1 lands on the LAST row, never past it', () => {
  const c = cellFor(plan, 'morph', 0.999999, 0, CW, CH);
  const rows = plan.rows.map((r, i) => ({ r, i })).filter(({ r }) => r.form === 'morph');
  return c.y === rows[rows.length - 1].i * CH;
});
ok('u=1 does NOT overflow into the next form', () => {
  const c = cellFor(plan, 'walk', 1, 0, CW, CH);
  const rows = plan.rows.map((r, i) => ({ r, i })).filter(({ r }) => r.form === 'walk');
  return c.y <= rows[rows.length - 1].i * CH;
});
ok('u below 0 clamps rather than reading backwards', () => {
  const c = cellFor(plan, 'walk', -3, 0, CW, CH);
  const first = plan.rows.findIndex((r) => r.form === 'walk');
  return c.y === first * CH;
});
ok('yaw wraps in both directions', () => {
  const a = cellFor(plan, 'walk', 0, YAWS, CW, CH);
  const b = cellFor(plan, 'walk', 0, 0, CW, CH);
  const c = cellFor(plan, 'walk', 0, -1, CW, CH);
  const d = cellFor(plan, 'walk', 0, YAWS - 1, CW, CH);
  return a.x === b.x && c.x === d.x;
});
ok('every form + yaw combination lands inside the atlas', () => {
  for (const form of ['walk', 'morph', 'ship', 'shipBank']) {
    for (let y = 0; y < YAWS; y++) {
      for (const u of [0, 0.33, 0.66, 0.999]) {
        const c = cellFor(plan, form, u, y, CW, CH);
        if (!c) return false;
        if (c.x < 0 || c.y < 0 || c.x + c.w > plan.width || c.y + c.h > plan.height) return false;
      }
    }
  }
  return true;
});
ok(
  'an unknown form returns null rather than a wrong cell',
  () => cellFor(plan, 'nonsense', 0, 0, CW, CH) === null,
);

// THE JUSTIFICATION. If these ever stop being true the bake is not worth its memory.
ok('the transform is quantised finely enough to not read as stepping', () => {
  // the morph eases over ~950ms; each step must hold under ~100ms
  return 950 / MORPH_STEPS < 100;
});
ok('the bake replaces real work', () => savedMsPerSecond(0.847) > 40);
ok(
  'a short visit already rebuilds the same body thousands of times',
  () => buildsAvoided(600) === 36000,
);

// ── THE ONE THAT MATTERS ──
// A bake that draws something plausible but not IDENTICAL is the worst outcome:
// it looks right in a screenshot and is subtly wrong in motion, and nobody finds
// it. This renders the live path and the baked cell from the same inputs and
// demands byte equality. It needs a canvas, so it is skipped where there is none
// rather than silently passing.
let canvasMod = null;
try {
  canvasMod = await import('canvas');
} catch {
  /* no canvas in this environment */
}
if (canvasMod) {
  const { createCanvas } = canvasMod;
  const { generateMorphSpec } = await import('../../src/morph/morphgen.js');
  const { buildWalker, makePalette, renderRoverSprite } = await import('../../src/morph/rover.js');
  const { bakeMorph } = await import('../../src/morph/morphBake.js');

  ok('THE BAKED CELL IS BYTE-IDENTICAL TO THE LIVE RENDER', () => {
    const spec = generateMorphSpec(12345);
    const C = makePalette('ALLIANCE');
    const live = createCanvas(96, 84);
    const faces = buildWalker(
      C,
      { phase: 0, mov: 1, m: 1 },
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
      anchorY: Math.round(84 * (27 / 42)),
    });
    const out = bakeMorph(
      { buildWalker, buildShip: () => [], makePalette, renderRoverSprite },
      spec,
      (w, h) => createCanvas(w, h),
    );
    const a = live.getContext('2d').getImageData(0, 0, 96, 84).data;
    const b = out.canvas.getContext('2d').getImageData(0, 0, 96, 84).data;
    let painted = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] > 8) painted++;
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3])
        return false;
    }
    // a blank-vs-blank match would pass trivially; require real content
    return painted > 100;
  });
} else {
  console.log('  (skipped the byte-identity check: no canvas module here)');
}

console.log(`morph-bake: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
