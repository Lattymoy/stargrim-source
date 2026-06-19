// ─────────────────────────────────────────────────────────────
// Universe renderer (Space Map Arc Phase 3)
//
// Draws the endless galaxy field top-down. Each galaxy is the Phase 2
// renderer shrunk to a small sprite (cached by seed + size bucket), so
// the universe is literally made of galaxies (self-similarity). Same
// viewport primitive as the galaxy map (zoom + pan in world units), so
// flying the universe feels continuous with flying a galaxy. LOD: far
// galaxies are type-tinted dots, near ones are full sprites; cull the
// rest. See [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import { queryUniverse, CHUNK } from './universeGen.js';
import { rngEdges } from './linkGraph.js';
import { generateGalaxyLite } from './galaxyGen.js';
import { renderGalaxy, GALAXY_RENDER_TUNING } from './galaxyRender.js';
import { drawUniverseBackdrop } from './mapBackdrop.js';
import { sampleNebula, NEBULA_TUNING, NEB_FIELD_SEED, FIELD_PER_U } from './nebulaField.js';

/** Visual tuning. */
export const UNIVERSE_RENDER_TUNING = {
  NATIVE: 200,
  ZOOM: 1,
  SPAN: 6, // world units across the view at zoom 1
  SPRITE: 1, // apparent galaxy-size multiplier
  DENSITY: 1, // galaxies-per-chunk multiplier (lower = more void)
  BG_BRIGHT: 1.0, // backdrop brightness
  BG_DUST: 1.0, // far starfield density
  BG_FAR: 1.0, // distant (unreachable) galaxy-smudge density
  BG_PARALLAX: 1.0, // backdrop parallax strength
  BG_WEB: 0, // cosmic-web backdrop off — galaxies are linked directly instead
  NEB_GAIN: 1.0, // master-field nebula brightness behind the galaxies (0 = off)
  NEB_SCALE: FIELD_PER_U, // universe-units per field-unit; the canonical cross-scale anchor mapping (see nebulaField)
  NEB_RES: 128, // nebula render width when settled (capped + cached; the soft field upscales fine)
  NEB_RES_MOVING: 72, // reduced render width while the camera is actively dragged (sharpens on release)
  BG_LINKS: 1, // faint lines connecting nearby galaxies
  ROT_SPEED: 0,
};

// Representative tint per morphology (for the far-away dots).
const TYPE_TINT = {
  spiral: [150, 180, 255],
  barred: [160, 175, 250],
  elliptical: [255, 210, 150],
  lenticular: [255, 224, 170],
  irregular: [150, 220, 255],
  ring: [140, 220, 200],
};

// Cache shrunk galaxy sprites by seed + size bucket (renderGalaxy reuses
// one canvas, so we copy into our own keepable canvas).
const _spriteCache = new Map();
function bucketFor(apx) {
  return apx <= 32 ? 32 : apx <= 64 ? 64 : apx <= 110 ? 110 : apx <= 180 ? 180 : 280;
}
function spriteKey(galaxySeed, apx) {
  return galaxySeed + ':' + bucketFor(apx);
}
function galaxySprite(galaxySeed, apx) {
  const bucket = bucketFor(apx);
  const key = galaxySeed + ':' + bucket;
  let c = _spriteCache.get(key);
  if (!c) {
    // Lite galaxy: no system nodes (never shown at sprite scale), so a
    // sprite costs a haze render, not hundreds of node generations.
    const res = renderGalaxy({
      galaxy: generateGalaxyLite(galaxySeed),
      rotation: 0,
      tuning: {
        ...GALAXY_RENDER_TUNING,
        NATIVE: bucket,
        POINTS: 0,
        TURB: 0.4,
        VOID: 0,
      },
    });
    c = document.createElement('canvas');
    c.width = bucket;
    c.height = bucket;
    c.getContext('2d').drawImage(res.canvas, 0, 0);
    _spriteCache.set(key, c);
    if (_spriteCache.size > 400) _spriteCache.delete(_spriteCache.keys().next().value);
  }
  return c;
}

let _canvas = null;
let _ctx = null;
// RNG route-link cache: recompute only when the padded chunk range changes, not
// every frame. Keyed on uSeed:density:chunk-bounds; padded order is deterministic
// for a given range, so the edge index pairs stay valid frame-to-frame.
/** @type {{ key: string, padded: any[], edges: number[][] }} */
let _linkCache = { key: '', padded: [], edges: [] };
function ensureCanvas() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    _ctx = /** @type {CanvasRenderingContext2D} */ (_canvas.getContext('2d'));
  }
  return _ctx;
}

// Master-field nebula behind the galaxies. The universe re-renders every frame, and a
// per-pixel procedural field is far too costly for that, so it is rendered once to a
// capped-res cache keyed by camera + tuning and re-rendered only when that changes;
// each frame just composites the cached canvas ('lighter'). Sampled in the REAL
// universe worldspace (× NEB_SCALE), so the nebula is anchored to the galaxy positions
// and the same field the galaxy view shares (the cross-scale reflect).
let _nebCanvas = null,
  _nebCtx = null,
  _nebKey = '';
function ensureNebula(uSeed, panX, panY, zoom, span, NW, N, T, moving) {
  const gain = T.NEB_GAIN || 0;
  if (gain <= 0) return null;
  const scale = T.NEB_SCALE || 14;
  // Reduced render width while the camera is moving (the static field re-renders every
  // drag frame as the pan changes; full res only needs to land once the camera settles).
  const res = moving ? T.NEB_RES_MOVING || 72 : T.NEB_RES || 128;
  const nebW = Math.max(32, Math.min(NW, Math.round(res)));
  const nebH = Math.max(32, Math.round((nebW * N) / NW));
  const key = `${uSeed}:${panX.toFixed(3)}:${panY.toFixed(3)}:${zoom.toFixed(4)}:${nebW}x${nebH}:${gain}:${scale}`;
  if (key === _nebKey && _nebCanvas) return _nebCanvas;
  if (!_nebCanvas) {
    _nebCanvas = document.createElement('canvas');
    _nebCtx = /** @type {CanvasRenderingContext2D} */ (_nebCanvas.getContext('2d'));
  }
  _nebCanvas.width = nebW;
  _nebCanvas.height = nebH;
  const img = _nebCtx.createImageData(nebW, nebH);
  const d = img.data;
  const pxPerUnit = (N * zoom) / span;
  const vwW = NW / pxPerUnit,
    vwH = N / pxPerUnit; // view world dimensions
  for (let ny = 0; ny < nebH; ny++) {
    const wy = (panY + vwH * ((ny + 0.5) / nebH - 0.5)) * scale;
    for (let nx = 0; nx < nebW; nx++) {
      const wx = (panX + vwW * ((nx + 0.5) / nebW - 0.5)) * scale;
      const neb = sampleNebula(wx, wy, NEB_FIELD_SEED, NEBULA_TUNING);
      const o = (ny * nebW + nx) * 4;
      d[o] = Math.min(255, neb[0] * gain);
      d[o + 1] = Math.min(255, neb[1] * gain);
      d[o + 2] = Math.min(255, neb[2] * gain);
      d[o + 3] = 255;
    }
  }
  _nebCtx.putImageData(img, 0, 0);
  _nebKey = key;
  return _nebCanvas;
}

/**
 * Render the universe field top-down.
 * @param {object} spec { seed, zoom?, panX?, panY?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderUniverse(spec) {
  const T = spec.tuning || UNIVERSE_RENDER_TUNING;
  const uSeed = spec.seed >>> 0 || 1;
  const zoom = spec.zoom != null ? spec.zoom : T.ZOOM != null ? T.ZOOM : 1;
  const panX = spec.panX || 0;
  const panY = spec.panY || 0;
  const span = T.SPAN || 6;

  const N = Math.max(48, Math.round(T.NATIVE));
  const NW = T.NATIVE_W ? Math.max(48, Math.round(T.NATIVE_W)) : N;
  const cctx = ensureCanvas();
  _canvas.width = NW;
  _canvas.height = N;
  const half = N / 2;
  const cxp = NW / 2;

  // Parallax deep-field backdrop (base fill + vignette + far layers).
  drawUniverseBackdrop(cctx, N, { seed: uSeed, panX, panY, zoom, span, tuning: T, w: NW, h: N });

  // Master-field nebula over the backdrop, behind the galaxy sprites + links.
  const nebCv = ensureNebula(uSeed, panX, panY, zoom, span, NW, N, T, spec.moving);
  if (nebCv) {
    cctx.save();
    cctx.globalCompositeOperation = 'lighter';
    cctx.imageSmoothingEnabled = true;
    cctx.drawImage(nebCv, 0, 0, NW, N);
    cctx.restore();
  }

  const pxPerUnit = (N * zoom) / span;
  const spanW = (span * (NW / N)) / zoom; // wider X extent on a wide canvas
  const spanH = span / zoom;
  const minX = panX - spanW / 2 - 0.5;
  const maxX = panX + spanW / 2 + 0.5;
  const minY = panY - spanH / 2 - 0.5;
  const maxY = panY + spanH / 2 + 0.5;

  const nodes = queryUniverse(uSeed, minX, minY, maxX, maxY, T.DENSITY != null ? T.DENSITY : 1);

  // ── Galaxy links: the warp route web — a deterministic Relative Neighbourhood
  // Graph over the galaxies (connected, sparse, no flicker), drawn as the same
  // pixel hyperlane as the galaxy tier. The query is padded so visible galaxies
  // see their off-screen neighbours; the RNG is cached per padded chunk-range. ──
  if (T.BG_LINKS !== 0) {
    const PAD = CHUNK * 2; // pad enough that a visible galaxy's RNG neighbours load
    const density = T.DENSITY != null ? T.DENSITY : 1;
    const ck = `${uSeed}:${density}:${Math.floor((minX - PAD) / CHUNK)}:${Math.floor(
      (maxX + PAD) / CHUNK,
    )}:${Math.floor((minY - PAD) / CHUNK)}:${Math.floor((maxY + PAD) / CHUNK)}`;
    if (ck !== _linkCache.key) {
      const padded = queryUniverse(uSeed, minX - PAD, minY - PAD, maxX + PAD, maxY + PAD, density);
      _linkCache = { key: ck, padded, edges: rngEdges(padded) };
    }
    const padded = _linkCache.padded;
    const edges = _linkCache.edges;
    const PIP_GAP = 5;
    cctx.globalCompositeOperation = 'lighter';
    for (let e = 0; e < edges.length; e++) {
      const a = padded[edges[e][0]];
      const b = padded[edges[e][1]];
      const ax = cxp + (a.x - panX) * pxPerUnit;
      const ay = half + (a.y - panY) * pxPerUnit;
      const bx = cxp + (b.x - panX) * pxPerUnit;
      const by = half + (b.y - panY) * pxPerUnit;
      if ((ax < 0 && bx < 0) || (ax > NW && bx > NW) || (ay < 0 && by < 0) || (ay > N && by > N))
        continue;
      cctx.strokeStyle = 'rgba(110,140,205,0.07)';
      cctx.lineWidth = 1;
      cctx.beginPath();
      cctx.moveTo(ax, ay);
      cctx.lineTo(bx, by);
      cctx.stroke();
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy);
      const steps = Math.floor(len / PIP_GAP);
      cctx.fillStyle = 'rgba(150,195,245,0.62)';
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        cctx.fillRect((ax + dx * t) | 0, (ay + dy * t) | 0, 1, 1);
      }
    }
    cctx.globalCompositeOperation = 'source-over';
  }

  // Big galaxies last so they sit on top.
  nodes.sort((a, b) => a.radius - b.radius);

  // Galaxy sprites are smooth nebular haze, not pixel art -- smooth-scale them so
  // they read crisp at any size instead of nearest-neighbour blocky. (Dots/links
  // below use fillRect, which smoothing does not affect.)
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = 'high';
  let genBudget = 14; // cap NEW sprite renders per frame; uncached -> dot for now
  for (const n of nodes) {
    const sx = cxp + (n.x - panX) * pxPerUnit;
    const sy = half + (n.y - panY) * pxPerUnit;
    const apx = n.radius * 2 * pxPerUnit * T.SPRITE;
    if (sx < -apx || sx > NW + apx || sy < -apx || sy > N + apx) continue;

    const asDot = apx < 7;
    const cached = !asDot && _spriteCache.has(spriteKey(n.galaxySeed, apx | 0));
    if (asDot || (!cached && genBudget <= 0)) {
      const t = TYPE_TINT[n.type] || [200, 200, 220];
      const a = (0.35 + 0.5 * n.mag).toFixed(2);
      cctx.fillStyle = `rgba(${t[0]},${t[1]},${t[2]},${a})`;
      cctx.fillRect((sx | 0) - 1, (sy | 0) - 1, 2, 2);
      cctx.fillStyle = `rgba(${t[0]},${t[1]},${t[2]},0.15)`;
      cctx.fillRect((sx | 0) - 2, (sy | 0) - 2, 4, 4);
    } else {
      if (!cached) genBudget--;
      const sprite = galaxySprite(n.galaxySeed, apx | 0);
      cctx.drawImage(sprite, sx - apx / 2, sy - apx / 2, apx, apx);
    }
  }

  return { canvas: _canvas, N, surfaceR: half };
}
