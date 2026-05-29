// ─────────────────────────────────────────────────────────────
// Lit body - shared renderer for bodies lit by the star.
//
// The fake-sphere core every lit celestial body uses (gas giants,
// temperate/scorched/ice/barren planets, moons). Per disc pixel it
// builds a sphere normal, lights it from the star direction
// (diffuse = N . L + ambient), maps the position to rotating
// lon/lat, asks a per-type surfaceFn for { mat, tone }, and writes
// ramps[mat][toned + lit]. Optionally draws a lit atmosphere rim.
//
// Emissive bodies (stars) do NOT use this - they have no external
// light (see star.js). Browser-only (offscreen canvas).
// ─────────────────────────────────────────────────────────────

let _canvas = null;
let _ctx = null;
function ensureCanvas() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    _ctx = /** @type {CanvasRenderingContext2D} */ (_canvas.getContext('2d'));
  }
  return _ctx;
}

/**
 * Render a star-lit body to a native-resolution offscreen canvas.
 * @param {object} spec
 * @param {number} spec.seed
 * @param {number} [spec.rotation]    radians; scrolls the surface in lon
 * @param {number} [spec.lightAngle]  star direction on the disc, degrees
 * @param {number[][][]} spec.ramps   array of rgb ramps (each 6 x [r,g,b])
 * @param {(lon:number,lat:number,seed:number,T:object)=>{mat:number,tone:number,emit?:number}} spec.surfaceFn
 * @param {object} spec.tuning        { NATIVE, SURFACE, AMBIENT, LIGHT_Z, ALBEDO_LO, LIGHT_ANGLE, ATMO_THICK? }
 * @param {{ramp:number[][], strength:number}} [spec.atmosphere]
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderLitBody(spec) {
  const T = spec.tuning;
  const N = Math.max(8, Math.round(T.NATIVE));
  const seed = spec.seed >>> 0;
  const rotation = spec.rotation || 0;
  const ramps = spec.ramps;
  const surfaceFn = spec.surfaceFn;
  const atmo = spec.atmosphere || null;

  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const half = N / 2;
  const surfaceR = half * T.SURFACE;
  const atmoR = atmo ? Math.min(half, surfaceR + half * (T.ATMO_THICK || 0.06)) : surfaceR;
  const ambient = T.AMBIENT != null ? T.AMBIENT : 0.06;
  const albedoLo = T.ALBEDO_LO != null ? T.ALBEDO_LO : 0.45;

  // Light direction on the disc (+ small depth so the terminator curves).
  const la = ((spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE) || 0) * (Math.PI / 180);
  let lx = Math.cos(la);
  let ly = Math.sin(la);
  let lz = T.LIGHT_Z != null ? T.LIGHT_Z : 0.35;
  const ll = Math.hypot(lx, ly, lz) || 1;
  lx /= ll;
  ly /= ll;
  lz /= ll;

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const o = (py * N + px) * 4;

      if (dist <= surfaceR) {
        const nx = dx / surfaceR;
        const ny = dy / surfaceR;
        const d2 = Math.min(1, nx * nx + ny * ny);
        const z = Math.sqrt(1 - d2);
        const diffuse = Math.max(0, nx * lx + ny * ly + z * lz);
        const shade = ambient + (1 - ambient) * diffuse;
        const lon = Math.atan2(nx, z) + rotation;
        const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
        const s = surfaceFn(lon, lat, seed, T);
        // Emissive surfaces (e.g. lava) glow on their own, so they ignore
        // the day/night shade (kept dim toward the night side only by a
        // small diffuse term). Non-emissive bodies take the unchanged
        // lit path: shade * albedo.
        const bright = s.emit
          ? s.tone * (0.75 + 0.25 * diffuse)
          : shade * (albedoLo + (1 - albedoLo) * s.tone);
        const idx = Math.max(0, Math.min(5, Math.round(bright * 5)));
        const c = ramps[s.mat || 0][idx];
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = 255;
      } else if (atmo && dist <= atmoR) {
        // Lit atmosphere rim: brighter on the star-facing side, fades out.
        const rimLit = Math.max(0, (dx / dist) * lx + (dy / dist) * ly);
        const t = (atmoR - dist) / (atmoR - surfaceR);
        const a = Math.round((40 + 150 * rimLit) * t * atmo.strength);
        if (a > 4) {
          const c = atmo.ramp[rimLit > 0.5 ? 2 : 1];
          data[o] = c[0];
          data[o + 1] = c[1];
          data[o + 2] = c[2];
          data[o + 3] = Math.min(255, a);
        } else {
          data[o + 3] = 0;
        }
      } else {
        data[o + 3] = 0;
      }
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR };
}
