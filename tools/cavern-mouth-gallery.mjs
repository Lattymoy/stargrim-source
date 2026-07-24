// ── CAVERN MOUTH GALLERY — the look review before any runtime wiring ─────────
// [[Cavern Prop Arc]] S0 (2026-07-23). Mac: "I want to see it first. It'll be
// a replacement for the sinkhole." This renders the baked MOUTH formation
// (public/foes/cavern.png, row block 5) resolved against five real surface
// variants' own ramps — exactly the repaint the runtime will do — composed on
// each world's ground tone at 4x nearest, so the judgement is made against
// the rock it will actually sit in. Writes PNG sheets + an index.html under
// public/visual-changes/surface/cavern-mouth/.
//
//   node tools/cavern-mouth-gallery.mjs
import { createCanvas, loadImage } from 'canvas';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMATION } from '../src/dungeon/cavernModels.js';
import { paletteForVariant, resolveAtlas } from '../src/space/formationPalette.js';
import { BIOME_VARIANTS } from '../src/space/biomePalettes.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const OUT = resolve(ROOT, 'public/visual-changes/surface/cavern-mouth');
mkdirSync(OUT, { recursive: true });

const man = JSON.parse(
  (await import('node:fs')).readFileSync(resolve(ROOT, 'public/foes/stargrim-sprites.json'), 'utf8'),
).factions.cavern;
const atlas = await loadImage(resolve(ROOT, 'public/foes/cavern.png'));
const CELL_W = man.cellW,
  CELL_H = man.cellH,
  ANGLES = man.angles,
  VARIANTS = man.variants; // manifest-driven
const kindRow = FORMATION.indexOf('mouth') * VARIANTS; // first mouth row
const UP = 4; // nearest upscale for the eye

const BIOMES = ['BARREN', 'LUNAR', 'ICE', 'SCORCHED', 'VERDANT'];
const hexToRgb = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

const files = [];
for (const biome of BIOMES) {
  const variant = BIOME_VARIANTS[biome][0]; // the locked default look
  const resolved = resolveAtlas(atlas, paletteForVariant(variant), (w, h) => createCanvas(w, h));

  // sheet: 6 seed-variants at yaw 0 across the top, then one seed's full 8-yaw strip
  const pad = 10;
  const W = pad + VARIANTS * (CELL_W * UP + pad);
  const H = pad + 2 * (CELL_H * UP + pad) + 30;
  const sheet = createCanvas(W, H);
  const g = sheet.getContext('2d');
  g.imageSmoothingEnabled = false;
  const ground = hexToRgb(variant.ramp[2]); // the world's mid rock tone
  g.fillStyle = `rgb(${ground[0]},${ground[1]},${ground[2]})`;
  g.fillRect(0, 0, W, H);

  for (let v = 0; v < VARIANTS; v++) {
    const sx = 0 + v * 0; // yaw 0
    g.drawImage(
      resolved,
      0 * CELL_W,
      (kindRow + v) * CELL_H,
      CELL_W,
      CELL_H,
      pad + v * (CELL_W * UP + pad),
      pad,
      CELL_W * UP,
      CELL_H * UP,
    );
  }
  for (let a = 0; a < ANGLES; a++) {
    const x = pad + a * ((W - 2 * pad) / ANGLES);
    g.drawImage(
      resolved,
      a * CELL_W,
      (kindRow + 2) * CELL_H, // seed-variant 2's yaw strip
      CELL_W,
      CELL_H,
      x,
      pad + CELL_H * UP + pad,
      CELL_W * (UP - 1.6),
      CELL_H * (UP - 1.6),
    );
  }
  g.fillStyle = '#fff';
  g.font = '16px sans-serif';
  g.fillText(`${biome} [0] — six seeds at yaw 0; seed 2 across all eight yaws`, pad, H - 10);

  const name = `mouth-${biome.toLowerCase()}.png`;
  writeFileSync(resolve(OUT, name), sheet.toBuffer('image/png'));
  files.push(name);
  console.log(`${name}  ${W}x${H}`);
}

const html = `<!doctype html><meta charset="utf-8"><title>Cavern mouth — look review</title>
<body style="background:#0a0a14;color:#ddd;font-family:sans-serif;padding:20px">
<h2>The cavern MOUTH formation — sinkhole replacement candidate</h2>
<p>Baked from cavernModels.js via cavern-spritebake.mjs (first bake 2026-07-23), resolved
against each surface's own default-variant ramp — the exact repaint the runtime will do.
Six seeds at yaw 0, plus one seed's full 8-yaw strip, on the world's mid rock tone.</p>
${files.map((f) => `<h3>${f}</h3><img src="${f}" style="image-rendering:pixelated">`).join('\n')}
</body>`;
writeFileSync(resolve(OUT, 'index.html'), html);
console.log('gallery written:', OUT);
