import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from './headlessCanvas.mjs';
import { bakeExtractor } from './extractor-spritebake.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const COMMITTED_DIR = resolve(ROOT, 'public/foes');
const COMMITTED_MANIFEST = resolve(COMMITTED_DIR, 'stargrim-sprites.json');
const LEGACY_FIGURE_HEIGHT = 76;

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

function sameJson(a, b) {
  return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
}

function normalizedExtractor(faction) {
  return {
    ...faction,
    figureHeightPx: faction.figureHeightPx || LEGACY_FIGURE_HEIGHT,
  };
}

async function decode(path) {
  const image = await loadImage(path);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  return {
    width,
    height,
    pixels: ctx.getImageData(0, 0, width, height).data,
  };
}

function comparePixels(committed, generated) {
  if (committed.width !== generated.width || committed.height !== generated.height) {
    throw new Error(
      `extractor atlas dimensions drifted: committed ${committed.width}x${committed.height}, generated ${generated.width}x${generated.height}`,
    );
  }
  let different = 0;
  for (let i = 0; i < committed.pixels.length; i++) {
    if (committed.pixels[i] !== generated.pixels[i]) different++;
  }
  if (different) throw new Error(`extractor atlas pixel drift: ${different} RGBA channels differ`);
}

function inspectCells(faction, decoded) {
  for (const [actionName, action] of Object.entries(faction.actions || {})) {
    if (!Array.isArray(action)) continue;
    for (let frame = 0; frame < action.length; frame++) {
      for (let yaw = 0; yaw < action[frame].length; yaw++) {
        const cell = action[frame][yaw];
        let painted = 0;
        let edge = 0;
        for (let y = 0; y < cell.h; y++) {
          for (let x = 0; x < cell.w; x++) {
            const alpha = decoded.pixels[((cell.y + y) * decoded.width + cell.x + x) * 4 + 3];
            if (!alpha) continue;
            painted++;
            if (x === 0 || y === 0 || x === cell.w - 1 || y === cell.h - 1) edge++;
          }
        }
        const label = `${actionName}[${frame}][${yaw}]`;
        if (!painted) throw new Error(`blank extractor cell: ${label}`);
        if (edge) throw new Error(`clipped extractor cell: ${label} has ${edge} painted edge pixels`);
      }
    }
  }
}

const temp = mkdtempSync(join(tmpdir(), 'stargrim-extractor-bake-'));
try {
  const result = bakeExtractor({
    outDir: temp,
    baseManifestPath: COMMITTED_MANIFEST,
    quiet: true,
  });
  const committedManifest = JSON.parse(readFileSync(COMMITTED_MANIFEST, 'utf8'));
  const generatedManifest = JSON.parse(readFileSync(result.manifestPath, 'utf8'));
  const committedFaction = normalizedExtractor(committedManifest.factions.extractor);
  const generatedFaction = normalizedExtractor(generatedManifest.factions.extractor);
  if (!sameJson(committedFaction, generatedFaction)) {
    throw new Error('extractor manifest drifted from a clean rebake');
  }

  const [committed, generated] = await Promise.all([
    decode(resolve(COMMITTED_DIR, committedFaction.atlas)),
    decode(result.atlasPath),
  ]);
  inspectCells(generatedFaction, generated);
  comparePixels(committed, generated);
  console.log(
    `extractor-bake: clean (${generated.width}x${generated.height}, ${result.plan.cells} nonblank unclipped cells)`,
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
