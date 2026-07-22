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
  const path = 'src/space/surfaceWorld.js';
  let s = read(path);
  s = replaceOne(
    s,
    `// ── offscreen terrain buffers (lazy; browser-only) ──\nlet BW = 0,\n  BH = 0;`,
    `// ── offscreen terrain buffers (lazy; browser-only) ──\nlet BW = 0,\n  BH = 0;\nlet _terrainFarBuf = null;\nfunction terrainFarPresentationBuffer(w, h) {\n  if (typeof document === 'undefined') return null;\n  if (_terrainFarBuf === null) _terrainFarBuf = document.createElement('canvas');\n  if (_terrainFarBuf.width !== w || _terrainFarBuf.height !== h) {\n    _terrainFarBuf.width = w;\n    _terrainFarBuf.height = h;\n  }\n  return _terrainFarBuf;\n}`,
    'far terrain presentation buffer',
  );
  s = replaceOne(
    s,
    `  // ── THE TERRAIN PRESENT ───────────────────────────────────────────────\n  // Native resolution (RS 1) is the default and the whole terrain frame is\n  // presented 1:1. Lower resolutions are explicit player presets.\n  //\n  // Distant smoothing is a separate presentation choice. CRISP keeps nearest\n  // sampling everywhere. SMOOTH interpolates only the far band; the play area\n  // remains crisp and the terrain sample count is unchanged.\n  const splitY = SMOOTH_DISTANT_TERRAIN\n    ? Math.min(h, Math.max(0, Math.round(HORIZON + (h - HORIZON) * HORIZON_SOFT_FRAC)))\n    : 0;\n  const srcSplit = splitY > 0 ? Math.round((splitY / h) * terBuf.height) : 0;\n  if (srcSplit > 0) {\n    ctx.imageSmoothingEnabled = true;\n    ctx.imageSmoothingQuality = 'high';\n    ctx.drawImage(terBuf, 0, 0, terBuf.width, srcSplit, 0, 0, w, splitY);\n  }\n  ctx.imageSmoothingEnabled = false;\n  ctx.drawImage(\n    terBuf,\n    0,\n    srcSplit,\n    terBuf.width,\n    terBuf.height - srcSplit,\n    0,\n    splitY,\n    w,\n    h - splitY,\n  );\n  ctx.imageSmoothingEnabled = false;`,
    `  // ── THE TERRAIN PRESENT ───────────────────────────────────────────────\n  // Native resolution (RS 1) is the default and the whole terrain frame is\n  // presented 1:1. Lower resolutions are explicit player presets.\n  //\n  // Distant smoothing is a separate presentation choice. CRISP keeps nearest\n  // sampling everywhere. SMOOTH routes only the far band through a fixed\n  // half-display-resolution presentation buffer, then interpolates it back to\n  // the frame. That makes the choice visible even at Native RS 1 instead of\n  // relying on an upscale that does not exist. Terrain sampling itself is\n  // unchanged, and the play area remains crisp.\n  const splitY = SMOOTH_DISTANT_TERRAIN\n    ? Math.min(h, Math.max(0, Math.round(HORIZON + (h - HORIZON) * HORIZON_SOFT_FRAC)))\n    : 0;\n  const srcSplit = splitY > 0 ? Math.round((splitY / h) * terBuf.height) : 0;\n  if (srcSplit > 0) {\n    const farW = Math.max(1, Math.ceil(w / 2));\n    const farH = Math.max(1, Math.ceil(splitY / 2));\n    const farBuf = terrainFarPresentationBuffer(farW, farH);\n    if (farBuf) {\n      const farCtx = farBuf.getContext('2d');\n      farCtx.setTransform(1, 0, 0, 1, 0, 0);\n      farCtx.clearRect(0, 0, farW, farH);\n      farCtx.imageSmoothingEnabled = true;\n      farCtx.imageSmoothingQuality = 'high';\n      farCtx.drawImage(terBuf, 0, 0, terBuf.width, srcSplit, 0, 0, farW, farH);\n      ctx.imageSmoothingEnabled = true;\n      ctx.imageSmoothingQuality = 'high';\n      ctx.drawImage(farBuf, 0, 0, farW, farH, 0, 0, w, splitY);\n    } else {\n      ctx.imageSmoothingEnabled = true;\n      ctx.imageSmoothingQuality = 'high';\n      ctx.drawImage(terBuf, 0, 0, terBuf.width, srcSplit, 0, 0, w, splitY);\n    }\n  }\n  ctx.imageSmoothingEnabled = false;\n  ctx.drawImage(\n    terBuf,\n    0,\n    srcSplit,\n    terBuf.width,\n    terBuf.height - srcSplit,\n    0,\n    splitY,\n    w,\n    h - splitY,\n  );\n  ctx.imageSmoothingEnabled = false;`,
    'independent distant smoothing presentation',
  );
  write(path, s);
}

{
  const path = 'test-harness/tests/surface-quality-contract.test.mjs';
  let s = read(path);
  s = replaceOne(
    s,
    `assert(/SMOOTH_DISTANT_TERRAIN/.test(world), 'distant smoothing is a named player choice');\nassert(!/const\\s+SMOOTH_TERRAIN/.test(world), 'the old query-only smoothing flag is gone');`,
    `assert(/SMOOTH_DISTANT_TERRAIN/.test(world), 'distant smoothing is a named player choice');\nassert(\n  /terrainFarPresentationBuffer/.test(world) && /Math\\.ceil\\(w \\/ 2\\)/.test(world),\n  'smooth has its own half-resolution presentation path at Native RS 1',\n);\nassert(!/const\\s+SMOOTH_TERRAIN/.test(world), 'the old query-only smoothing flag is gone');`,
    'smooth presentation contract',
  );
  write(path, s);
}

{
  const path = 'test-harness/surface-parity.mjs';
  let s = read(path);
  s = replaceOne(
    s,
    `  await page.waitForFunction(() => window.__ready === true, { timeout: 30000 });`,
    `  await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });`,
    'parity timeout argument',
  );
  s = replaceOne(
    s,
    `for (const r of rows)\n  console.log(\n    \`  \${r.name.padEnd(22)} \${r.hash}  \${String(r.ink).padStart(6)}   \${r.stable ? 'stable' : 'UNSTABLE'}\`,\n  );\n\nif (bad) {`,
    `for (const r of rows)\n  console.log(\n    \`  \${r.name.padEnd(22)} \${r.hash}  \${String(r.ink).padStart(6)}   \${r.stable ? 'stable' : 'UNSTABLE'}\`,\n  );\n\nconst qualityHashes = [\n  runA.VERDANT.hash,\n  runA['QUALITY/classic'].hash,\n  runA['QUALITY/smooth'].hash,\n];\nif (new Set(qualityHashes).size !== qualityHashes.length) {\n  console.error(\n    \`\\nQUALITY MODES COLLAPSED — native/classic/smooth must produce distinct frames: \${qualityHashes.join(', ')}\`,\n  );\n  process.exit(1);\n}\n\nif (bad) {`,
    'quality modes must be visually distinct',
  );
  write(path, s);
}

{
  const path = 'docs/bible/03-Systems/Surface Loop.md';
  let s = read(path);
  s = replaceOne(
    s,
    `Resolution presets are Native (1), Classic (2), Performance (3), and Low (4). Distant Terrain is a separate Crisp/Smooth presentation choice; Crisp is default. The perspective march LOD is retained because it maps sampling to output pixels and removing it was measured to cost substantially more without adding visible distant detail.`,
    `Resolution presets are Native (1), Classic (2), Performance (3), and Low (4). Distant Terrain is a separate Crisp/Smooth presentation choice; Crisp is default. Smooth routes only the far band through a fixed half-display-resolution presentation buffer before interpolation, so it remains visible and independent even at Native RS 1. The perspective march LOD is retained because it maps sampling to output pixels and removing it was measured to cost substantially more without adding visible distant detail.`,
    'surface quality bible smoothing contract',
  );
  write(path, s);
}

console.log('independent distant terrain smoothing staged');
