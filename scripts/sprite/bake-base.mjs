// Bake CLI — runs the procedural pipeline, dumps grids + parts JSON
// for use by the Python renderer and the HTML prototype.
//
//   node scripts/sprite/bake-base.mjs > out.json
//   node scripts/sprite/bake-base.mjs --skin paleNordic --eye blue
//
// Output: a single JSON object with:
//   - opts: the options used (echoed back)
//   - palette: the resolved palette
//   - grids: { trunk, bArm, fArm } — each is { width, height, anchorX, pixels }
//            where pixels is { col, row, c } for every set pixel
//   - parts: { legs, torso, bArm, head, fArm } — rig-attached run-lists
//
// The HTML prototype can either import the modules directly (fast)
// or read this JSON via fetch (decoupled).

import { makePalette } from '../../src/sprite/palette.js';
import { composeBase } from '../../src/sprite/compose.js';
import { bakeParts } from '../../src/sprite/bake.js';

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = argv[i + 1];
      out[key] = val;
      i++;
    }
  }
  return out;
}

function gridToJson(g) {
  return {
    width: g.width,
    height: g.height,
    anchorX: g.anchorX,
    pixels: g.toFlatPixels(),
  };
}

const opts = parseArgs(process.argv);
const palette = makePalette(opts);
const composed = composeBase(palette);
const parts = bakeParts(composed);

const out = {
  opts,
  palette,
  grids: {
    trunk: gridToJson(composed.trunk),
    bArm:  gridToJson(composed.bArm),
    fArm:  gridToJson(composed.fArm),
  },
  parts,
};

process.stdout.write(JSON.stringify(out, null, 2));
