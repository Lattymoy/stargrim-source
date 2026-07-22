import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');
const write = (path, content) => writeFileSync(path, content);

function replaceOne(content, from, to, label) {
  const first = content.indexOf(from);
  if (first < 0) throw new Error(`missing patch anchor: ${label}`);
  if (content.indexOf(from, first + from.length) >= 0)
    throw new Error(`duplicate patch anchor: ${label}`);
  return content.slice(0, first) + to + content.slice(first + from.length);
}

{
  const path = 'test-harness/surface-parity.mjs';
  let s = read(path);
  s = replaceOne(
    s,
    `//   differential (__terrainParity): terrain rendered twice on one frame's inputs,\n//   diffed byte-for-byte. That proves the raster is deterministic per input. It\n//   cannot prove a code change preserved behaviour, because it never compares\n//   across a change — and a saved golden is genuinely NOT reproducible there, for\n//   the reason its header gives: camera drift, the nowT clock and the render-scale\n//   governor all move a RUNNING frame.\n//\n//   This harness captures a frame that is not running. Fresh createSurface(), one\n//   renderSurface() call, time injected via opts.time. At that point all three\n//   sources are pinned: the camera has not been ticked, nowT is ours, and RS is\n//   still RS_BASE because the governor only coarsens after dtEMA climbs past 24ms,\n//   which needs several slow frames it has not had. So the frame IS reproducible,\n//   and a golden is the right instrument.`,
    `//   differential (__terrainParity): terrain rendered twice on one frame's inputs,\n//   diffed byte-for-byte. That proves the raster is deterministic per input. It\n//   cannot prove a code change preserved behaviour, because it never compares\n//   across a change — and a running frame still carries camera drift and nowT.\n//\n//   This harness captures a frame that is not running. Fresh createSurface(), one\n//   renderSurface() call, time injected via opts.time. The camera has not been\n//   ticked, nowT is ours, and the graphics setting is explicitly selected before\n//   each capture. Resolution no longer has a frame-time governor, so the same\n//   setting remains fixed for the whole scenario. The frame IS reproducible, and a\n//   golden is the right instrument.`,
    'parity ownership header',
  );
  s = replaceOne(
    s,
    `  { name: 'GAS/jovian', biome: 'GAS', vi: 0, arrival: true, time: 0 },\n\n  // ── DRIVEN:`,
    `  { name: 'GAS/jovian', biome: 'GAS', vi: 0, arrival: true, time: 0 },\n\n  // Player-owned quality paths: the default is native + crisp, but the explicit\n  // lower-resolution and far-band smoothing choices must remain deterministic too.\n  {\n    name: 'QUALITY/classic',\n    biome: 'VERDANT',\n    vi: 0,\n    arrival: false,\n    time: 0,\n    surfaceResolution: 'classic',\n    distantTerrain: 'crisp',\n  },\n  {\n    name: 'QUALITY/smooth',\n    biome: 'VERDANT',\n    vi: 0,\n    arrival: false,\n    time: 0,\n    surfaceResolution: 'native',\n    distantTerrain: 'smooth',\n  },\n\n  // ── DRIVEN:`,
    'quality parity scenarios',
  );
  s = replaceOne(
    s,
    `import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';`,
    `import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';\nimport { setGraphicsSettings } from '/stargrim-source/src/game/graphicsSettings.js';`,
    'parity graphics import',
  );
  s = replaceOne(
    s,
    `  const vs = BIOME_VARIANTS[scn.biome] || [];\n  const variant = vs[scn.vi] ?? vs[0] ?? null;\n  createSurface(scn.biome, variant, scn.arrival);`,
    `  const vs = BIOME_VARIANTS[scn.biome] || [];\n  const variant = vs[scn.vi] ?? vs[0] ?? null;\n  setGraphicsSettings({\n    surfaceResolution: scn.surfaceResolution || 'native',\n    distantTerrain: scn.distantTerrain || 'crisp',\n  });\n  createSurface(scn.biome, variant, scn.arrival);`,
    'parity graphics selection',
  );
  write(path, s);
}

{
  const path = 'test-harness/surface-perf.mjs';
  let s = read(path);
  s = replaceOne(
    s,
    `//      gate for the terrain-kernel extraction + the off-thread worker -- a saved golden is not\n//      reproducible (camera drift + the nowT clock + the render-scale governor move a running\n//      frame), so the in-frame differential is the practical check.`,
    `//      gate for the terrain-kernel extraction + the off-thread worker -- a saved golden is not\n//      reproducible for a running frame (camera drift + the nowT clock still move), so the\n//      in-frame differential remains the practical check. Resolution itself is player-owned\n//      and static now; this rig reports the selected RS without changing it.`,
    'perf harness governor comment',
  );
  s = replaceOne(
    s,
    `  let p = decodeURIComponent(req.url.split('?')[0]).replace(/^\\/project-pace/, '') || '/';`,
    `  // Vite emits absolute asset URLs under /stargrim-source/. Strip the deployed\n  // base before reading dist; retain the old project-pace alias for local links.\n  let p =\n    decodeURIComponent(req.url.split('?')[0]).replace(/^\\/(?:stargrim-source|project-pace)/, '') ||\n    '/';`,
    'perf server base path',
  );
  s = replaceOne(
    s,
    "  await page.goto(`http://localhost:${PORT}/project-pace/index.html`, { waitUntil: 'networkidle' });",
    "  await page.goto(`http://localhost:${PORT}/stargrim-source/index.html`, { waitUntil: 'networkidle' });",
    'perf page base path',
  );
  s = replaceOne(
    s,
    `  await page.waitForFunction(\n    () => window.__runtime && window.__forceWave && window.__terrainParity,\n    {\n      timeout: 20000,\n    },\n  );`,
    `  await page.waitForFunction(\n    () => window.__runtime && window.__forceWave && window.__terrainParity,\n    null,\n    { timeout: 20000 },\n  );`,
    'perf readiness timeout contract',
  );
  write(path, s);
}

console.log('native quality parity harness updated');
