// ─────────────────────────────────────────────────────────────
// CAVERN FORMATION BAKE — palette-indexed, one atlas for every cavern.
//
// Same pipeline as the prop and extractor bakes (stargrim's oblique projection, shelf
// packed, manifest merged into public/foes/), pointed at the cavern's own furniture:
// stalagmites, stalactites, columns, rubble falls and crystal clusters.
//
//     R = ramp slot (SLOT in propModels.js)
//     G = shade step 0..5
//     B = 0
//     A = 255 where painted
//
// WHY INDEXED, again. A cavern is coloured by its biome, and a formation carrying baked-in
// colour would drift from the rock around it the moment the biome changed -- exactly the
// fault the sinkhole had before its colours came off the ramp. Pixels are indices; the
// cavern's palette resolves at load.
//
// WHY BAKE AT ALL. cavernSurface.js shades the cave per PIXEL at runtime, while the foe
// bodies, the props and the extractor are all pre-rendered and cost one drawImage. This
// puts the cave's furniture on the same footing: detail costs BAKE time and nothing else.
//
// USAGE:  node tools/cavern-spritebake.mjs
// WRITES: public/foes/cavern.png + merges "cavern" into stargrim-sprites.json
// ─────────────────────────────────────────────────────────────

import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from 'canvas';
import { FORMATION, buildFormation } from '../src/dungeon/cavernModels.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(HERE, '../public/foes');

const ANGLES = 8;
const DEPTH_K = 0.6; // stargrim oblique
const HEIGHT_K = 0.86;
const PAD = 2;
// SUPERSAMPLE then reduce. The sculpt is rendered at SS times the final pixel
// grid and knocked down afterwards, which is what gives clean chunky pixel art
// rather than either a soft photo or a jagged one: fine geometry votes on which
// index a big pixel becomes, so a flute or a crevasse still influences the result
// even when it is smaller than one output pixel.
const SS = 3; // supersample factor
// PIXELS PER WORLD UNIT in the final sprite. This is the pixel-art knob: lower
// means bigger, blockier pixels. At 2.0 the props were fine-grained enough to
// read as low-poly renders rather than pixel art; 1.0 puts them on a chunk size
// that matches the game's own sprite scale.
const PIXEL = 1.0;
const SCALE = PIXEL * SS;
/** Variations baked per (biome, kind). Enough that a field does not look cloned. */
// Enough to cover the widest family. VERDANT landmarks are six distinct tree
// SPECIES (see TREE_SPECIES), and a forest is recognisable by its mix rather than
// by any one shape, so the bake has to carry all of them.
// Variants per kind. There is no biome axis: an indexed bake is colour-free, so one
// stalagmite serves every cavern and only the seed varies the sculpt.
const VARIANTS = 6;
// the faces the current sculpt emitted, filled by buildOne
const cavernFaces = [];

const LIGHT = (() => {
  const v = [-0.42, -0.58, 0.7];
  const m = Math.hypot(...v);
  return v.map((c) => c / m);
})();

/**
 * Lambert -> the face's final shade step.
 *
 * The first cut used a +-1 offset on the authored step, and the result was
 * FLAT: 12,000 faces resolving to two distinct colours, so every sculpt read as
 * a silhouette with nothing inside it. All that geometry was being thrown away
 * at the shading stage.
 *
 * The authored step is now a BIAS on a full-range lambert rather than the other
 * way round, so a sculpt actually uses its whole ramp and the erosion, flutes,
 * strata and overhangs become visible as tone.
 */
// PER-PIXEL GRAIN, applied to the rasterised cell.
//
// WHY NOT PER FACE. A voxel face has six possible normals, so lambert gives at most six
// steps -- and +x/+y both land on 3 while -x/-y both land on 2, so it is really four. But
// jittering per FACE does not texture anything, because a face is drawn as a POLYGON
// FILLED WITH ONE COLOUR: every pixel in it is identical whatever step it took. Tried and
// measured: LUNAR:clutter went from 3 tones to 3, and its dominant tone got WORSE, 66% to
// 73%.
//
// Texture on a flat-shaded surface has to be per PIXEL. This walks the rasterised cell and
// nudges the step channel by a spatial hash, so a single face carries mottle across its
// own area. It is deterministic in the pixel, so the bake stays reproducible.
// PEAK TO PEAK, AND IT MUST EXCEED 1. The step channel already holds an INTEGER, so a
// jitter of +-0.31 rounds straight back to the value it started from -- the first version
// was a no-op and measured like one, moving local pixel variation from 1.63 to 1.71.
// Anything under 1.0 peak-to-peak cannot change a single pixel.
const GRAIN_PX = 1.5;
function grainPass(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] <= 8) continue;
      if (d[i] === 4) continue; // EMIT is self-lit: mottling it dims the light source
      let hsh = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1);
      hsh ^= hsh >>> 15;
      hsh = Math.imul(hsh, 0x85ebca6b);
      hsh ^= hsh >>> 13;
      const g = ((hsh >>> 0) / 4294967296 - 0.5) * 2 * GRAIN_PX;
      const step = Math.max(0, Math.min(5, Math.round(d[i + 1] + g)));
      d[i + 1] = step;
    }
  ctx.putImageData(img, 0, 0);
}

function shadeStep(face) {
  if (face.emit > 0.5) return 5; // emissive pins to the top of its slot
  const d = face.n[0] * LIGHT[0] + face.n[1] * LIGHT[1] + face.n[2] * LIGHT[2];
  const lam = (d * 0.5 + 0.5) * 5; // 0..5 across the ramp
  const bias = (face.step - 2.5) * 0.55; // authored tone nudges, does not dominate
  return Math.max(0, Math.min(5, Math.round(lam + bias)));
}

// Sculpt one formation and flatten it to faces. buildFormation returns a VoxField, and
// emit culls every interior face, so what lands here is only what can be seen.
function buildOne(kind, variant) {
  cavernFaces.length = 0;
  const f = buildFormation(FORMATION[kind], variant);
  f.emit(cavernFaces, f.w / 2, f.d / 2, 1);
}

function project(v, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const x = v[0] * c - v[1] * s;
  const depth = v[0] * s + v[1] * c;
  return { sx: x, sy: depth * DEPTH_K - v[2] * HEIGHT_K, depth };
}

function drawFaces(ctx, yaw, ox, oy) {
  const list = cavernFaces
    .map((f) => {
      const pts = f.p.map((v) => project(v, yaw));
      let d = 0;
      for (const p of pts) d += p.depth;
      return { f, pts, d: d / pts.length };
    })
    .sort((a, b) => a.d - b.d);
  for (const { f, pts } of list) {
    // THE INDEX IS THE PIXEL
    ctx.fillStyle = `rgb(${f.slot},${shadeStep(f)},0)`;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const X = ox + p.sx * SCALE;
      const Y = oy + p.sy * SCALE;
      if (i === 0) ctx.moveTo(X, Y);
      else ctx.lineTo(X, Y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/** One cell size for every prop, measured across all of them. */
function measure() {
  let mnx = 1e9,
    mny = 1e9,
    mxx = -1e9,
    mxy = -1e9;
  {
    for (let k = 0; k < FORMATION.length; k++) {
      for (let v = 0; v < VARIANTS; v++) {
        buildOne(k, v);
        for (let a = 0; a < ANGLES; a++) {
          const yaw = (a / ANGLES) * Math.PI * 2;
          for (const f of cavernFaces) {
            for (const p of f.p) {
              const q = project(p, yaw);
              mnx = Math.min(mnx, q.sx * SCALE);
              mxx = Math.max(mxx, q.sx * SCALE);
              mny = Math.min(mny, q.sy * SCALE);
              mxy = Math.max(mxy, q.sy * SCALE);
            }
          }
        }
      }
    }
  }
  return { mnx, mny, mxx, mxy };
}

/**
 * Reduce a supersampled index buffer to the final pixel grid by MAJORITY VOTE.
 *
 * This cannot average. An averaged index is not a blended colour, it is a WRONG
 * one -- halfway between slot 1 and slot 3 decodes as slot 2, something nobody
 * authored. So each output pixel takes the index that occurs most often in its
 * block, which keeps every pixel a real authored value while still letting
 * sub-pixel detail decide what that value is.
 *
 * Ties break toward the more EMISSIVE index, so a one-voxel lava crack or ice
 * glow survives the reduction instead of being outvoted by the rock around it.
 * Those are the details doing the most work at sprite size.
 */
function reduce(hi, w, h, ss) {
  const ow = Math.floor(w / ss),
    oh = Math.floor(h / ss);
  const out = createCanvas(ow, oh);
  const octx = out.getContext('2d');
  const src = hi.getContext('2d').getImageData(0, 0, w, h).data;
  const dst = octx.createImageData(ow, oh);
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const tally = new Map();
      let opaque = 0;
      for (let j = 0; j < ss; j++) {
        for (let i = 0; i < ss; i++) {
          const si = ((y * ss + j) * w + (x * ss + i)) * 4;
          if (src[si + 3] <= 8) continue;
          opaque++;
          const key = src[si] * 16 + src[si + 1];
          tally.set(key, (tally.get(key) || 0) + 1);
        }
      }
      const di = (y * ow + x) * 4;
      // a pixel needs real coverage to exist at all, otherwise sculpts grow a
      // fringe of half-populated blocks and the silhouette goes soft
      if (opaque * 2 < ss * ss) continue;
      let best = -1,
        bestN = 0;
      for (const [k, n] of tally) {
        const slot = Math.floor(k / 16);
        const bslot = best < 0 ? -1 : Math.floor(best / 16);
        if (n > bestN || (n === bestN && slot === 4 && bslot !== 4)) {
          best = k;
          bestN = n;
        }
      }
      dst.data[di] = Math.floor(best / 16);
      dst.data[di + 1] = best % 16;
      dst.data[di + 2] = 0;
      dst.data[di + 3] = 255;
    }
  }
  octx.putImageData(dst, 0, 0);
  return out;
}

function bake() {
  const b = measure();
  const hiW = Math.ceil(b.mxx - b.mnx) + PAD * 2 * SS;
  const hiH = Math.ceil(b.mxy - b.mny) + PAD * 2 * SS;
  const cellW = Math.ceil(hiW / SS);
  const cellH = Math.ceil(hiH / SS);
  const originX = (-b.mnx + PAD * SS) / SS;
  const originY = (-b.mny + PAD * SS) / SS;

  const rows = [];
  for (let k = 0; k < FORMATION.length; k++)
    for (let v = 0; v < VARIANTS; v++) rows.push({ kind: k, variant: v });

  const W = cellW * ANGLES;
  const H = cellH * rows.length;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  // one hi-res strip, reused per row: 8 yaws wide at the supersampled size
  const hi = createCanvas(hiW * ANGLES, hiH);
  const hctx = hi.getContext('2d');
  hctx.antialias = 'none';
  hctx.patternQuality = 'nearest';
  // hard edges: an antialiased index is a MEANINGLESS index, not just a soft one --
  // a blended pixel between slot 1 and slot 3 decodes as slot 2, a colour nothing
  // authored. This is why an index bake must never be smoothed.
  ctx.antialias = 'none';
  ctx.patternQuality = 'nearest';
  ctx.imageSmoothingEnabled = false;

  const index = {};
  rows.forEach((row, r) => {
    buildOne(row.kind, row.variant);
    hctx.clearRect(0, 0, hi.width, hi.height);
    for (let a = 0; a < ANGLES; a++) {
      drawFaces(hctx, (a / ANGLES) * Math.PI * 2, a * hiW + originX * SS, originY * SS);
    }
    // AFTER the reduce, deliberately. Grain applied to the supersampled buffer is
    // averaged straight back out by the downsample -- the mottle has to land on the
    // pixels that ship.
    const cell = reduce(hi, hi.width, hi.height, SS);
    grainPass(cell.getContext('2d'), cell.width, cell.height);
    ctx.drawImage(cell, 0, r * cellH);
    const key = FORMATION[row.kind];
    (index[key] = index[key] || []).push({ y: r * cellH, w: cellW, h: cellH });
  });

  writeFileSync(resolve(OUT_DIR, 'cavern.png'), canvas.toBuffer('image/png'));

  const mPath = resolve(OUT_DIR, 'stargrim-sprites.json');
  const m = existsSync(mPath)
    ? JSON.parse(readFileSync(mPath, 'utf8'))
    : { angles: ANGLES, factions: {} };
  m.factions = m.factions || {};
  m.factions.cavern = {
    atlas: 'cavern.png',
    indexed: true, // the runtime MUST resolve a palette; raw pixels are not colours
    angles: ANGLES,
    cellW,
    cellH,
    originX: Math.round(originX),
    originY: Math.round(originY),
    variants: VARIANTS,
    kinds: FORMATION,
    index,
  };
  writeFileSync(mPath, JSON.stringify(m, null, 1));

  console.log(`cavern.png  ${W}x${H}  cell ${cellW}x${cellH}`);
  console.log(`  ${rows.length} rows x ${ANGLES} yaws = ${rows.length * ANGLES} cells`);
  console.log(
    `  ${FORMATION.length} kinds x ${VARIANTS} variants (no biome axis: the bake is colour-free)`,
  );
  console.log(
    `  origin (${Math.round(originX)},${Math.round(originY)}) — foot plane inside the cell`,
  );
  console.log(`  INDEXED: one atlas serves all 58 colour variants`);
}

bake();
