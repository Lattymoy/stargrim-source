// ── CAVERN FORMATIONS GALLERY — the five interior kinds, for Mac's eye ───────
// [[Cavern Prop Arc]] pre-S2 (2026-07-24). Mac: gallery first. The five
// interior formation kinds resolved exactly as the mouth resolves (the same
// formationPalette repaint the runtime will use), three seeds each at yaw 0,
// across three worlds' ramps — and beside every kind, a CREW FIGURE
// SILHOUETTE at true scale (PIXEL = 1.0 in the bake, the rig's native figure
// ~17 world units tall), because the caverns are crew-only now and the scale
// judgment is the point of this sheet.
//
//   node tools/cavern-formations-gallery.mjs
import { createCanvas, loadImage } from 'canvas';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMATION } from '../src/dungeon/cavernModels.js';
import { paletteForVariant, resolveAtlas } from '../src/space/formationPalette.js';
import { BIOME_VARIANTS } from '../src/space/biomePalettes.js';
// THE YARDSTICK IS IMPORTED, NEVER TYPED. The first cut of this tool hardcoded
// 17 -- the rig's native SPRITE height -- and the cavern renders that figure at
// PLAYER_HEIGHT_U world units. Mac judged a shrink against a yardstick drawn at
// half true size. One import is the whole cure.
import { PLAYER_HEIGHT_U } from '../src/dungeon/cavernPlayer.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const OUT = resolve(ROOT, 'public/visual-changes/surface/cavern-formations');
mkdirSync(OUT, { recursive: true });

const man = JSON.parse(
  (await import('node:fs')).readFileSync(
    resolve(ROOT, 'public/foes/stargrim-sprites.json'),
    'utf8',
  ),
).factions.cavern;
const atlas = await loadImage(resolve(ROOT, 'public/foes/cavern.png'));
const CELL_W = man.cellW,
  CELL_H = man.cellH,
  ORIGIN_Y = man.originY; // manifest-driven: the bake owns the geometry
const KINDS = ['stalagmite', 'stalactite', 'column', 'rubble', 'crystal'];
const GRID_H = { stalagmite: 40, stalactite: 34, column: 64, rubble: 16, crystal: 30 };
const SEEDS = [0, 2, 4];
const UP = 4;
const FIG_H = PLAYER_HEIGHT_U; // the crew figure's TRUE cavern height in world units

const BIOMES = ['BARREN', 'ICE', 'SCORCHED'];
const hexToRgb = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

function drawFigure(g, x, footY, up) {
  // a plain crew silhouette at true scale: head, torso, legs. Not the rig --
  // just the honest 17-unit yardstick.
  const h = FIG_H * up;
  g.fillStyle = 'rgba(20,22,30,0.92)';
  const w = 5 * up;
  // legs
  g.fillRect(x + w * 0.18, footY - h * 0.45, w * 0.22, h * 0.45);
  g.fillRect(x + w * 0.6, footY - h * 0.45, w * 0.22, h * 0.45);
  // torso
  g.fillRect(x + w * 0.1, footY - h * 0.8, w * 0.8, h * 0.38);
  // head
  g.fillRect(x + w * 0.25, footY - h, w * 0.5, h * 0.2);
}

const files = [];
for (const biome of BIOMES) {
  const variant = BIOME_VARIANTS[biome][0];
  const resolved = resolveAtlas(atlas, paletteForVariant(variant), (w, h) => createCanvas(w, h));

  const pad = 12;
  const colW = CELL_W * UP + 30 * UP + pad; // cell + figure lane
  const W = pad + KINDS.length * colW;
  const H = pad + SEEDS.length * (CELL_H * UP + pad) + 40;
  const sheet = createCanvas(W, H);
  const g = sheet.getContext('2d');
  g.imageSmoothingEnabled = false;
  const ground = hexToRgb(variant.ramp[1]); // interior-dark rock tone
  g.fillStyle = `rgb(${ground[0]},${ground[1]},${ground[2]})`;
  g.fillRect(0, 0, W, H);

  KINDS.forEach((kind, k) => {
    const kindRow = FORMATION.indexOf(kind) * 6;
    SEEDS.forEach((sv, r) => {
      const dx = pad + k * colW;
      const dy = pad + r * (CELL_H * UP + pad);
      g.drawImage(
        resolved,
        0,
        (kindRow + sv) * CELL_H,
        CELL_W,
        CELL_H,
        dx,
        dy,
        CELL_W * UP,
        CELL_H * UP,
      );
      // the yardstick stands on the same foot plane
      drawFigure(g, dx + CELL_W * UP + 6, dy + ORIGIN_Y * UP, UP);
    });
    g.fillStyle = '#fff';
    g.font = '15px sans-serif';
    g.fillText(`${kind} (${GRID_H[kind]}u tall)`, pad + k * colW, H - 14);
  });
  g.fillStyle = '#ccc';
  g.font = '13px sans-serif';
  g.fillText(
    `${biome} [0] — three seeds per kind at yaw 0; the silhouette is the crew figure at TRUE cavern scale (${FIG_H}u)`,
    pad,
    H - 34,
  );

  const name = `formations-${biome.toLowerCase()}.png`;
  writeFileSync(resolve(OUT, name), sheet.toBuffer('image/png'));
  files.push(name);
  console.log(`${name}  ${W}x${H}`);
}

const html = `<!doctype html><meta charset="utf-8"><title>Cavern formations — look + scale review</title>
<body style="background:#0a0a14;color:#ddd;font-family:sans-serif;padding:20px">
<h2>The five interior formation kinds — crew-scale review</h2>
<p>Resolved exactly as the mouth resolves. The silhouette beside each cell is the crew
figure at TRUE scale (PIXEL = 1.0; the rig's native figure is ~17 world units) — the
caverns are crew-only, so this is the judgment the sheet exists for.</p>
${files.map((f) => `<h3>${f}</h3><img src="${f}" style="image-rendering:pixelated;max-width:100%">`).join('\n')}
</body>`;
writeFileSync(resolve(OUT, 'index.html'), html);
console.log('gallery written:', OUT);
