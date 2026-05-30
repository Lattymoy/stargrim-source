// ─────────────────────────────────────────────────────────────
// Planetary rings (feature layer)
//
// An optional ring system that turns a plain planet into a distinct
// silhouette. The ring is a flat band in the planet's equatorial
// plane seen at a tilt, so it reads as a foreshortened ellipse: the
// near half (dy > 0) draws OVER the planet, the far half is occluded
// behind the disc (revealed only beyond the silhouette). Concentric
// bands + a Cassini gap, and the planet casts a shadow across the
// rings. ringConfig is pure (Node-testable); compositing is browser.
// Generic - any planet renderer can opt in. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { randSeed, fbm } from './noise.js';
import { RING_RAMP_RGB } from './palette.js';

/**
 * Decide a planet's ring system from its seed (pure).
 * @param {number} seed
 * @param {number} [chance] probability rings exist (default 0.4)
 * @returns {{ present: boolean, style: string, tilt: number, rin: number, rout: number, gap: number }}
 */
export function ringConfig(seed, chance) {
  const present = randSeed(seed, 301) < (chance != null ? chance : 0.4);
  const styleKeys = Object.keys(RING_RAMP_RGB);
  const style = styleKeys[Math.floor(randSeed(seed, 305) * styleKeys.length)];
  const tilt = 0.22 + randSeed(seed, 302) * 0.45; // sin of the view tilt
  const rin = 1.28 + randSeed(seed, 303) * 0.25; // inner radius (planet radii)
  const rout = rin + 0.55 + randSeed(seed, 304) * 0.6; // outer radius
  const gap = 0.4 + randSeed(seed, 306) * 0.25; // Cassini gap position (0..1 across width)
  return { present, style, tilt, rin, rout, gap };
}

let _canvas = null;
let _ctx = null;
function ensureCanvas() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    _ctx = /** @type {CanvasRenderingContext2D} */ (
      _canvas.getContext('2d', { willReadFrequently: true })
    );
  }
  return _ctx;
}

/**
 * Composite a ring system around an already-rendered planet.
 * @param {{canvas: HTMLCanvasElement, N: number, surfaceR: number}} planet
 * @param {{ seed: number, lightAngle?: number }} opts
 * @param {ReturnType<typeof ringConfig>} rc
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderRings(planet, opts, rc) {
  const pN = planet.N;
  const pr = planet.surfaceR;
  const st = Math.max(0.12, rc.tilt);
  const ramp = RING_RAMP_RGB[rc.style] || RING_RAMP_RGB.icy;
  const seed = opts.seed >>> 0;
  const la = (opts.lightAngle || 0) * (Math.PI / 180);
  const lx = Math.cos(la);
  const ly = Math.sin(la);

  const rinPx = rc.rin * pr;
  const routPx = rc.rout * pr;
  const BN = Math.ceil(2 * routPx) + 4;

  const cctx = ensureCanvas();
  _canvas.width = BN;
  _canvas.height = BN;

  const pctx = /** @type {CanvasRenderingContext2D} */ (
    planet.canvas.getContext('2d', { willReadFrequently: true })
  );
  const pdata = pctx.getImageData(0, 0, pN, pN).data;
  const off = Math.round((BN - pN) / 2);

  const img = cctx.createImageData(BN, BN);
  const data = img.data;
  const cx = (BN - 1) / 2;
  const cy = (BN - 1) / 2;
  const gapPhase = randSeed(seed, 307) * 6;

  for (let py = 0; py < BN; py++) {
    for (let px = 0; px < BN; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const o = (py * BN + px) * 4;

      // Planet sample (from the already-rendered sphere).
      let pa = 0;
      let pr0 = 0;
      let pg = 0;
      let pb = 0;
      const ppx = px - off;
      const ppy = py - off;
      if (ppx >= 0 && ppx < pN && ppy >= 0 && ppy < pN) {
        const po = (ppy * pN + ppx) * 4;
        pa = pdata[po + 3];
        pr0 = pdata[po];
        pg = pdata[po + 1];
        pb = pdata[po + 2];
      }

      // Ring sample (ellipse via vertical foreshorten).
      let ringA = 0;
      let rr = 0;
      let rg = 0;
      let rb = 0;
      const rp = Math.sqrt(dx * dx + (dy / st) * (dy / st));
      if (rp >= rinPx && rp <= routPx) {
        const t = (rp - rinPx) / (routPx - rinPx);
        const inGap = Math.abs(t - rc.gap) < 0.05 || t > 0.96;
        if (!inGap) {
          const band = 0.5 + 0.5 * Math.sin(t * 22 + gapPhase);
          const fine = fbm(t * 40, rc.tilt * 10, seed + 401, 2);
          let b = 0.45 + 0.4 * band + 0.15 * (fine - 0.5);
          // Planet shadow across the rings (cast away from the star). The leading
          // edge is already round - the planet disc occludes the band between its
          // limbs, so the shadow emerges along the planet's circular silhouette.
          // The boxiness came from the hard parallel SIDES of the band: soften
          // those so the shadow reads as a rounded smudge, not a rectangle.
          const along = dx * lx + dy * ly; // + toward the star
          const perp = Math.abs(-dx * ly + dy * lx);
          const pw = pr * 1.04;
          if (along < 0 && perp < pw) {
            const side = Math.min(1, (1 - perp / pw) * 2.6); // soft, rounded sides
            const cap = Math.exp(-((-along / (pr * 2)) ** 2)); // rounded far end (fades out)
            b *= 1 - 0.6 * side * cap;
          }
          b = b < 0 ? 0 : b > 1 ? 1 : b;
          const c = ramp[Math.round(b * 5)];
          rr = c[0];
          rg = c[1];
          rb = c[2];
          ringA = 255;
        }
      }

      const front = dy > 0;
      if (ringA && front) {
        data[o] = rr;
        data[o + 1] = rg;
        data[o + 2] = rb;
        data[o + 3] = 255;
      } else if (pa > 0) {
        data[o] = pr0;
        data[o + 1] = pg;
        data[o + 2] = pb;
        data[o + 3] = pa;
      } else if (ringA) {
        data[o] = rr;
        data[o + 1] = rg;
        data[o + 2] = rb;
        data[o + 3] = 255;
      } else {
        data[o + 3] = 0;
      }
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N: BN, surfaceR: pr };
}
