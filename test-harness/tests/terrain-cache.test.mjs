// terrain-cache harness — proves the world-locked field cache reproduces EVERY channel
// the raster consumes, not just height. The failure this exists to catch: a height-only
// cache leaves the shade side-channels (contElev / riverLava / riverSpill / lavaSpill)
// unfilled, which puts temperate terrain ~45% of pixels wrong while the heights look
// perfect. Each channel is asserted separately so a regression names itself.
//
// Run: node test-harness/tests/terrain-cache.test.mjs
import {
  setFieldGrid,
  getFieldGrid,
  configure,
  elevAt,
  roverGroundH,
  lavaHeat,
  craterField,
  megaCraterField,
  giantCraterField,
  setFieldChunk,
  getFieldChunk,
} from '../../src/space/terrainKernel.js';
import {
  bakeChunk,
  sampleChunk,
  chunkCovers,
  makeSample,
  chunkBytes,
  chunkChannels,
  suggestedStep,
  createGrid,
  gridEnsure,
  gridResident,
  gridChunkAt,
  gridBytes,
  chunkBuffers,
  attachBaked,
  gridWant,
  gridPublish,
} from '../../src/space/terrainCache.js';

let pass = 0;
let fail = 0;
function ok(name, fn) {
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
}

const BIOMES = {
  ROCKY: { craterAmt: 1, barrenAmt: 1, iceAmt: 0, lavaAmt: 0, tempAmt: 0 },
  VERDANT: { craterAmt: 0, barrenAmt: 0.3, iceAmt: 0, lavaAmt: 0, tempAmt: 1 },
  SCORCHED: { craterAmt: 0.4, barrenAmt: 0.5, iceAmt: 0, lavaAmt: 1, tempAmt: 0 },
  ICE: { craterAmt: 0.3, barrenAmt: 0.2, iceAmt: 1, lavaAmt: 0, tempAmt: 0 },
};

const X0 = 4000,
  Y0 = 7000,
  N = 260,
  STEP = 1;
// sample well inside the chunk so every probe has a full bilinear neighbourhood
const probes = [];
for (let i = 0; i < 900; i++)
  probes.push([X0 + 8 + ((i * 17.31) % (N - 20)), Y0 + 8 + ((i * 29.77) % (N - 20))]);

/** max |cached - live| over the probe set, for one extractor pair. */
function maxErr(cached, live) {
  const s = makeSample();
  let m = 0;
  for (const [x, y] of probes) {
    if (!sampleChunk(CH, x, y, s)) continue;
    const d = Math.abs(cached(s) - live(x, y));
    if (d > m) m = d;
  }
  return m;
}

let CH = null;
function withBiome(name, fn) {
  configure(BIOMES[name]);
  const st = suggestedStep();
  CH = bakeChunk(X0, Y0, Math.round(N / st), st); // same world span, biome's own cell size
  fn();
}

// ── the channel set is biome-gated, and gating is real ──
ok('ROCKY allocates height only (no aux channels a rocky world never reads)', () => {
  configure(BIOMES.ROCKY);
  const c = bakeChunk(X0, Y0, 32, STEP);
  return !c.gh && !c.contElev && !c.lavaG && !c.riverLava;
});
ok('VERDANT allocates contElev and nothing lava', () => {
  configure(BIOMES.VERDANT);
  const c = bakeChunk(X0, Y0, 32, STEP);
  return !!c.contElev && !c.lavaG && !c.gh;
});
ok('SCORCHED allocates all four lava channels', () => {
  configure(BIOMES.SCORCHED);
  const c = bakeChunk(X0, Y0, 32, STEP);
  return !!c.lavaG && !!c.riverDist && !!c.lavaSpill;
});
ok('ICE allocates gh (roverGroundH diverges from elevAt only under ice)', () => {
  configure(BIOMES.ICE);
  const c = bakeChunk(X0, Y0, 32, STEP);
  return !!c.gh;
});
ok('chunkChannels agrees with what bakeChunk allocated', () => {
  configure(BIOMES.SCORCHED);
  const ch = chunkChannels();
  const c = bakeChunk(X0, Y0, 32, STEP);
  return ch.lava === !!c.lavaG && ch.gh === !!c.gh && ch.contElev === !!c.contElev;
});

// ── height parity, every biome ──
for (const b of Object.keys(BIOMES)) {
  ok(`${b}: cached wz tracks elevAt within a shading band`, () => {
    let m = 0;
    withBiome(b, () => {
      m = maxErr((s) => s.wz, elevAt);
    });
    // one 6-entry ramp band spans several world units of relief; 0.5u is well inside it
    return m < 0.5;
  });
}

// ── the channels a height-only cache would silently drop ──
ok('VERDANT: contElev is carried (the channel whose absence costs 45% of pixels)', () => {
  let m = 0,
    varied = false;
  withBiome('VERDANT', () => {
    const s = makeSample();
    const seen = new Set();
    for (const [x, y] of probes) {
      if (!sampleChunk(CH, x, y, s)) continue;
      const aux = { riverLava: 0, riverSpill: 0, lavaSpill: 0, contElev: 0 };
      roverGroundH(x, y, aux);
      const d = Math.abs(s.contElev - aux.contElev);
      if (d > m) m = d;
      seen.add(Math.round(aux.contElev));
    }
    varied = seen.size > 5; // a constant channel would pass a tolerance test trivially
  });
  return varied && m < 0.5;
});

ok('SCORCHED: riverLava + riverSpill are carried, in range, and non-trivial', () => {
  configure(BIOMES.SCORCHED);
  // Rivers are SPARSE (RVF = 0.0016), so a 260u chunk usually contains none and an
  // assertion made inside one would pass on all-zeros -- measuring nothing. Walk the
  // world until a river is actually found, then assert on that chunk.
  const aux = { riverLava: 0, riverSpill: 0, lavaSpill: 0, contElev: 0 };
  let cx = 0;
  let found = -1;
  for (let t = 0; t < 400 && found < 0; t++) {
    cx = 1000 + t * 137;
    for (let x = cx; x < cx + 200; x += 2) {
      roverGroundH(x + 0.5, 5000.5, aux);
      if (aux.riverLava > 0 || aux.riverSpill > 0) {
        found = x;
        break;
      }
    }
  }
  if (found < 0) return false; // no river anywhere in 55k units: the field itself is broken
  const c = bakeChunk(found - 100, 4900, 260, 1);
  const s = makeSample();
  let okAll = true,
    sawLava = false,
    m = 0;
  for (let x = found - 90; x < found + 90; x += 0.25) {
    if (!sampleChunk(c, x, 5000.5, s)) continue;
    if (s.riverLava < 0 || s.riverLava > 1 || s.riverSpill < 0 || s.riverSpill > 1) okAll = false;
    aux.riverLava = 0;
    aux.riverSpill = 0;
    roverGroundH(x, 5000.5, aux);
    const d = Math.max(
      Math.abs(s.riverLava - aux.riverLava),
      Math.abs(s.riverSpill - aux.riverSpill),
    );
    if (d > m) m = d;
    if (aux.riverLava > 0 || aux.riverSpill > 0) sawLava = true;
  }
  // Uint8 quantisation is 1/255; bilinear across a sharp bank edge is the real error term
  return okAll && sawLava && m < 0.2;
});

ok('every biome meets the height tolerance at its OWN suggested cell size', () => {
  for (const b of Object.keys(BIOMES)) {
    let m = 0;
    withBiome(b, () => {
      m = maxErr((s) => s.wz, elevAt);
    });
    if (!(m < 0.5)) {
      if (process.env.VERBOSE) console.log('  ', b, 'max', m.toFixed(3));
      return false;
    }
  }
  return true;
});

ok('SCORCHED: lavaG tracks lavaHeat', () => {
  let m = 0;
  withBiome('SCORCHED', () => {
    const s = makeSample();
    for (const [x, y] of probes) {
      if (!sampleChunk(CH, x, y, s)) continue;
      const aux = { riverLava: 0, riverSpill: 0, lavaSpill: 0, contElev: 0 };
      const d = Math.abs(s.lavaG - lavaHeat(x, y, aux));
      if (d > m) m = d;
    }
  });
  return m < 0.2;
});

ok('ICE: gh tracks roverGroundH, and is genuinely NOT wz', () => {
  let m = 0,
    diverges = false;
  withBiome('ICE', () => {
    const s = makeSample();
    for (const [x, y] of probes) {
      if (!sampleChunk(CH, x, y, s)) continue;
      const d = Math.abs(s.gh - roverGroundH(x, y));
      if (d > m) m = d;
      if (Math.abs(s.gh - s.wz) > 0.01) diverges = true;
    }
  });
  return m < 0.5 && diverges;
});

ok('non-ice biomes alias gh onto wz rather than paying for a second array', () => {
  let same = true;
  withBiome('ROCKY', () => {
    const s = makeSample();
    for (const [x, y] of probes.slice(0, 50)) {
      if (!sampleChunk(CH, x, y, s)) continue;
      if (s.gh !== s.wz) same = false;
    }
  });
  return same;
});

// ── edges: outside is refused, never clamped into invented terrain ──
ok('sampleChunk refuses points outside and leaves out untouched', () => {
  configure(BIOMES.ROCKY);
  const c = bakeChunk(X0, Y0, 64, STEP);
  const s = makeSample();
  s.wz = -12345;
  const a = sampleChunk(c, X0 - 50, Y0 + 10, s);
  const b = sampleChunk(c, X0 + 10, Y0 + 1e6, s);
  return a === false && b === false && s.wz === -12345;
});
ok('the last row/column is refused (no bilinear neighbourhood there)', () => {
  configure(BIOMES.ROCKY);
  const c = bakeChunk(X0, Y0, 64, STEP);
  const s = makeSample();
  return (
    chunkCovers(c, X0 + 62.9, Y0 + 62.9) === true &&
    chunkCovers(c, X0 + 63.5, Y0 + 10) === false &&
    sampleChunk(c, X0 + 63.5, Y0 + 10, s) === false
  );
});
ok('a cell centre reproduces the baked value exactly (no interpolation drift)', () => {
  configure(BIOMES.ROCKY);
  const c = bakeChunk(X0, Y0, 64, STEP);
  const s = makeSample();
  sampleChunk(c, X0 + 20, Y0 + 30, s);
  return s.wz === c.wz[30 * 64 + 20];
});

// ── determinism + staleness ──
ok('the same surface bakes byte-identical chunks', () => {
  configure(BIOMES.SCORCHED);
  const a = bakeChunk(X0, Y0, 48, STEP);
  const b = bakeChunk(X0, Y0, 48, STEP);
  for (let i = 0; i < a.wz.length; i++) if (a.wz[i] !== b.wz[i]) return false;
  for (let i = 0; i < a.riverDist.length; i++) if (a.riverDist[i] !== b.riverDist[i]) return false;
  return true;
});
ok('a chunk stamps the biome amounts it was baked under (staleness is detectable)', () => {
  configure(BIOMES.SCORCHED);
  const c = bakeChunk(X0, Y0, 16, STEP);
  configure(BIOMES.ICE);
  return c.lavaAmt === 1 && c.iceAmt === 0;
});
ok('two different biomes bake different terrain at the same cell', () => {
  configure(BIOMES.ROCKY);
  const a = bakeChunk(X0, Y0, 16, STEP);
  configure(BIOMES.VERDANT);
  const b = bakeChunk(X0, Y0, 16, STEP);
  return a.wz[8 * 16 + 8] !== b.wz[8 * 16 + 8];
});

// ── budget ──
ok('a 1024u chunk at 1u fits a phone budget in every biome', () => {
  let worst = 0;
  for (const k of Object.keys(BIOMES)) {
    configure(BIOMES[k]);
    worst = Math.max(worst, chunkBytes(bakeChunk(X0, Y0, 1024, suggestedStep())));
  }
  if (process.env.VERBOSE) console.log('  worst chunk:', (worst / 1048576).toFixed(1), 'MB');
  return worst < 24 * 1048576;
});

// ── the wiring: a chunk changes the raster's SOURCE, never its behaviour when absent ──
ok('setFieldChunk(null) leaves the field evaluating live (the default is unchanged)', () => {
  configure(BIOMES.ROCKY);
  setFieldChunk(bakeChunk(X0, Y0, 64, 0.5));
  setFieldChunk(null);
  return getFieldChunk() === null;
});
ok('an installed chunk is what the kernel reports', () => {
  configure(BIOMES.ROCKY);
  const c = bakeChunk(X0, Y0, 64, 0.5);
  setFieldChunk(c);
  const got = getFieldChunk();
  setFieldChunk(null);
  return got === c;
});
ok('cv is carried and is genuinely non-zero (the crater-bowl AO input)', () => {
  configure(BIOMES.ROCKY);
  const st = suggestedStep();
  const c = bakeChunk(X0, Y0, Math.round(N / st), st);
  const s = makeSample();
  let m = 0,
    nonZero = false;
  for (const [x, y] of probes) {
    if (!sampleChunk(c, x, y, s)) continue;
    const live = craterField(x, y) + megaCraterField(x, y) + giantCraterField(x, y);
    const d = Math.abs(s.cv - live);
    if (d > m) m = d;
    if (Math.abs(live) > 0.01) nonZero = true;
  }
  return nonZero && m < 0.5;
});

// ── THE RESIDENCY RING ──
ok("gridEnsure makes the player's own chunk resident first", () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(64, 1); // small cells: these assertions are about residency, not fidelity
  gridEnsure(g, 100, 100, 0, 0, 64);
  return gridChunkAt(g, 100, 100) !== null;
});
ok('a full row budget completes exactly one chunk per call', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(64, 1);
  const n = gridEnsure(g, 100, 100, 0, 0, 64); // 64 rows = one whole 64-cell chunk
  return n === 1 && gridResident(g) === 1;
});
ok('an already-resident neighbourhood bakes nothing (idle costs zero)', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(64, 1);
  for (let i = 0; i < 12; i++) gridEnsure(g, 100, 100, 0, 0, 64);
  const before = g.baked;
  gridEnsure(g, 100, 100, 0, 0, 64);
  return g.baked === before;
});
ok('prefetch leads along the velocity vector, not behind it', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(64, 1);
  const span = g.span;
  for (let i = 0; i < 12; i++) gridEnsure(g, span * 4 + 10, span * 4 + 10, 1, 0, 64);
  const ahead = gridChunkAt(g, span * 6 + 10, span * 4 + 10); // two chunks downrange
  const behind = gridChunkAt(g, span * 2 + 10, span * 4 + 10); // two chunks back
  return ahead !== null && behind === null;
});
ok('a stale slot occupant reads as a MISS, never as the wrong chunk', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(64, 1);
  gridEnsure(g, 10, 10, 0, 0, 64); // chunk (0,0)
  const far = g.span * 4 + 10; // (4,0) -> the SAME direct-mapped slot as (0,0)
  const got = gridChunkAt(g, far, 10);
  return got === null; // must not hand back chunk (0,0) for a point 4 chunks away
});
ok('the 2x2 the view can touch becomes resident as the player moves', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(64, 1);
  for (let i = 0; i < 20; i++) gridEnsure(g, g.span + 5, g.span + 5, 0, 0, 64);
  const c = gridChunkAt(g, g.span + 5, g.span + 5);
  const n = gridChunkAt(g, g.span + 5, g.span * 2 + 5);
  const w = gridChunkAt(g, 5, g.span + 5);
  return c !== null && n !== null && w !== null;
});
ok('a resident chunk answers with the right terrain for its own ground', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(128, 1);
  gridEnsure(g, 5000, 5000, 0, 0, 128);
  const c = gridChunkAt(g, 5000, 5000);
  if (!c) return false;
  const s = makeSample();
  if (!sampleChunk(c, 5000.5, 5000.5, s)) return false;
  return Math.abs(s.wz - elevAt(5000.5, 5000.5)) < 0.5;
});
ok('the kernel accepts a grid and reports it back', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(64, 1);
  setFieldGrid(g);
  const got = getFieldGrid();
  setFieldGrid(null);
  return got === g;
});
ok('a full resident ring at the SHIPPING default fits a phone budget in the worst biome', () => {
  configure(BIOMES.SCORCHED);
  const g = createGrid(); // the default is what ships -- assert on that, not on a size
  // chosen to pass. At 1024 cells this same ring holds 170MB, which is why 512 is default.
  for (let i = 0; i < 20; i++) gridEnsure(g, 5000, 5000, 1, 0, 512);
  const mb = gridBytes(g) / 1048576;
  if (process.env.VERBOSE)
    console.log('  ring:', gridResident(g), 'chunks,', mb.toFixed(0), 'MB,', g.span, 'u span');
  return mb < 140;
});

ok('a small row budget spreads the bake and NEVER publishes a partial chunk', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(64, 1);
  let calls = 0;
  while (gridResident(g) === 0) {
    gridEnsure(g, 100, 100, 0, 0, 8); // 8 rows a call
    calls++;
    // the half-built chunk must be invisible until it is whole
    if (gridResident(g) === 0 && gridChunkAt(g, 100, 100) !== null) return false;
    if (calls > 50) return false;
  }
  return calls > 1; // it genuinely took several calls, i.e. the budget did something
});

// ── OFF-THREAD BAKING: the round trip must not lose or corrupt a channel ──
ok('a chunk survives the worker round trip byte-for-byte, every channel', () => {
  configure(BIOMES.SCORCHED); // the biome with the most channels
  const c = bakeChunk(3000, 4000, 48, 1);
  const before = {};
  for (const k of ['wz', 'cv', 'lavaG', 'riverDist', 'lavaSpill'])
    if (c[k]) before[k] = c[k].slice();
  c.ci = 7;
  c.cj = -3;
  const { channels, transfer } = chunkBuffers(c);
  if (!transfer.length) return false;
  const back = attachBaked({
    ci: c.ci,
    cj: c.cj,
    x0: c.x0,
    y0: c.y0,
    n: c.n,
    step: c.step,
    amounts: { craterAmt: 0.4, barrenAmt: 0.5, iceAmt: 0, lavaAmt: 1, tempAmt: 0 },
    channels,
  });
  for (const k of Object.keys(before)) {
    if (!back[k] || back[k].length !== before[k].length) return false;
    for (let i = 0; i < before[k].length; i++) if (back[k][i] !== before[k][i]) return false;
  }
  return back.ci === 7 && back.cj === -3 && back.inv === 1 / c.step && back.rows === c.n;
});
ok('a round-tripped chunk samples identically to the original', () => {
  configure(BIOMES.VERDANT);
  const c = bakeChunk(3000, 4000, 48, 1);
  c.ci = 0;
  c.cj = 0;
  const a = makeSample();
  sampleChunk(c, 3020.3, 4020.7, a);
  const { channels } = chunkBuffers(c);
  const back = attachBaked({
    ci: 0,
    cj: 0,
    x0: c.x0,
    y0: c.y0,
    n: c.n,
    step: c.step,
    amounts: { craterAmt: 0, barrenAmt: 0.3, iceAmt: 0, lavaAmt: 0, tempAmt: 1 },
    channels,
  });
  const b = makeSample();
  sampleChunk(back, 3020.3, 4020.7, b);
  return a.wz === b.wz && a.contElev === b.contElev;
});
ok('gridWant names the next chunk and goes null once the neighbourhood is resident', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(32, 1);
  let guard = 0;
  let w;
  while ((w = gridWant(g, 100, 100, 0, 0)) !== null && guard++ < 40) gridPublish(g, bakeAt(g, w));
  return guard > 0 && guard < 40 && gridWant(g, 100, 100, 0, 0) === null;
});
ok('gridWant bakes nothing itself (it is a pure request)', () => {
  configure(BIOMES.ROCKY);
  const g = createGrid(32, 1);
  const before = g.baked;
  gridWant(g, 100, 100, 1, 0);
  gridWant(g, 100, 100, 1, 0);
  return g.baked === before && gridResident(g) === 0;
});

function bakeAt(g, w) {
  const c = bakeChunk(w.x0, w.y0, w.n, w.step);
  c.ci = w.ci;
  c.cj = w.cj;
  return c;
}

console.log(`terrain-cache: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
