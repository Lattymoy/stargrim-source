// near-clip harness — proves a column's FIRST march sample is not stretched down the
// screen when something tall stands behind the camera.
//
// The failure this exists to catch (Mac, 2026-07-20: "with large tall structures it
// warps"): rasterTerrain starts every column at NEARr, the relY whose projection lands on
// the last row for a surface at CAMERA HEIGHT, plus a flat 14u margin. Ground standing dh
// above the camera projects T_HS/T_CT ~= 2.06 world-units further back per unit of height,
// so 14u only covers dh <= 6.8. Past that the first sample already lands above the last
// row, and the span fill paints that ONE sample's colour over every row beneath it --
// measured beside a 120u cone: median 58 and max 93 of 478 rows, against 0 on a plain.
//
// It is measured off depthBuf, not the pixels. Every row of a span is written with that
// sample's relY, so the run of identical relY at the bottom of a column IS the first span,
// exactly. Pixels cannot tell that apart from flat ground that legitimately renders one
// colour, which is why the earlier read of this bug from a colour run was wrong.
//
// The parity golden (test-harness/surface-parity.mjs) does NOT cover this: it would bless
// a re-broken near clip the moment someone re-baselined it.
//
// Run: node test-harness/tests/near-clip.test.mjs
import { configure, computeSun, rasterTerrain, elevAt } from '../../src/space/terrainKernel.js';
import { harness } from '../lib/harness.mjs';

const t = harness('near-clip');
const ok = t.ok;

const BIOMES = {
  ROCKY: { craterAmt: 1, barrenAmt: 1, iceAmt: 0, lavaAmt: 0, tempAmt: 0 },
  VERDANT: { craterAmt: 0, barrenAmt: 0.3, iceAmt: 0, lavaAmt: 0, tempAmt: 1 },
  SCORCHED: { craterAmt: 0.4, barrenAmt: 0.5, iceAmt: 0, lavaAmt: 1, tempAmt: 0 },
  ICE: { craterAmt: 0.3, barrenAmt: 0.2, iceAmt: 1, lavaAmt: 0, tempAmt: 0 },
};

// Cameras pinned by search, not chosen: TALL is the largest rise within NEARr behind the
// camera over 4000 probes per biome, LEVEL the smallest. The fields are pure functions of
// world position, so these coordinates stay put.
const CAMS = {
  ROCKY: { tall: { x: -9439, y: 6911 }, level: { x: -10000, y: -10000 }, rise: 110 },
  VERDANT: { tall: { x: 7192, y: 4392 }, level: { x: 174, y: 1074 }, rise: 109 },
  SCORCHED: { tall: { x: 2180, y: 5180 }, level: { x: -10000, y: -10000 }, rise: 151 },
  ICE: { tall: { x: -3084, y: -2484 }, level: { x: 6653, y: -4797 }, rise: 31 },
};

// the phone frame the report came from
const W = 440,
  H = 956,
  RS = 2,
  ZV = 1.25,
  T_CT = Math.cos(0.92), // TILT_EXPLORE
  T_HS = 1.25;
// UNITS ([[Morph Resolution Coherence Arc]] S1a). The world buffer IS the render
// target now: BH and HORIZON arrive in BUFFER pixels, and rasterTerrain's ZV is the
// RENDER scale (buffer px per world unit = the authored lens / RS). ZVC carries the
// authored canvas lens for canvas-authored margins. RS itself no longer reaches the
// kernel. This harness pins RS 2 deliberately, which is why it -- and only it --
// caught the payload contract changing.
const TBW = W / RS,
  TBH = H / RS;
const BHb = TBH; // buffer height
const HORIZON = Math.round(BHb * 0.62); // buffer px
const ZVR = ZV / RS; // render scale
const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const RAMP = ['#0c0a0a', '#1c1614', '#2e2420', '#443630', '#5e4a40', '#7a6052'].map(hex);

function depthOf(cam) {
  const depthBuf = new Float32Array(TBW * TBH);
  rasterTerrain({
    cam,
    camZ: elevAt(cam.x, cam.y),
    camVert: 0,
    camShX: 0,
    nowT: 0,
    ZV: ZVR,
    ZVC: ZV,
    HORIZON,
    T_CT,
    T_HS,
    BH: BHb,
    pRamp: RAMP,
    W_SHALLOW: [40, 90, 120],
    W_DEEP: [10, 30, 60],
    W_FOAM: [220, 230, 240],
    SAND: [180, 160, 120],
    GRASS: [60, 120, 50],
    DIRT: [110, 80, 55],
    LAVA_BASE: hex('#280c08'),
    LAVA_HOT: hex('#ffa235'),
    terBuf: { width: TBW, height: TBH },
    terData32: new Uint32Array(TBW * TBH),
    depthBuf,
    heightBuf: new Float32Array(TBW * TBH),
  });
  return depthBuf;
}

// rows at the bottom of a column carrying one sample's relY == that sample's span
function worstFirstSpan(cam) {
  const d = depthOf(cam);
  let worst = 0;
  for (let sx = 0; sx < TBW; sx++) {
    let y = TBH - 1;
    const r = d[y * TBW + sx];
    let n = 1;
    while (y - 1 >= 0 && d[(y - 1) * TBW + sx] === r) {
      y--;
      n++;
    }
    if (n > worst) worst = n;
  }
  return worst;
}

// The bar. Marching at step 2.0, a column's first span is 1-2 rows on open ground and a
// dozen where the face under it is near-vertical (that banding is the march's resolution
// and predates this). The broken near clip put it at 40-93. 24 sits clear of both.
const BAR = 24;

computeSun(0.5);
for (const [name, cfg] of Object.entries(BIOMES)) {
  const c = CAMS[name];
  ok(`${name}: level ground draws no stretched first span`, () => {
    configure(cfg);
    return worstFirstSpan(c.level) <= BAR;
  });
  ok(`${name}: a ${c.rise}u rise behind the camera draws no stretched first span`, () => {
    configure(cfg);
    return worstFirstSpan(c.tall) <= BAR;
  });
}

// The law itself, stated where it can be checked: the reach the walk-back is capped at
// must cover the tallest rise any field puts behind the camera. If a field grows a taller
// structure, this fails before the smear comes back silently.
ok('the 320u cap covers the worst rise any biome produces within 500u', () => {
  // the kernel's own expression, in buffer units: buffer px / (buffer px per world unit)
  const NEARr = (BHb - HORIZON) / (T_CT * ZVR) + 14;
  let worst = 0;
  for (const cfg of Object.values(BIOMES)) {
    configure(cfg);
    for (let i = 0; i < 1200; i++) {
      const x = ((i * 5087) % 20000) - 10000,
        y = ((i * 65537) % 20000) - 10000;
      const z = elevAt(x, y);
      for (let d = 60; d <= NEARr; d += 60) {
        const r = elevAt(x, y + d) - z;
        if (r > worst) worst = r;
      }
    }
  }
  return worst * (T_HS / T_CT) <= 320;
});

t.done();
