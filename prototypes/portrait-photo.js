// ── photo-based portrait (hybrid) ────────────────────────────────────────────
// The high-fidelity path: a real (or AI-generated, FFHQ-aligned) head shot is the
// BASE — carrying true skin, hair, eyes, bone structure — and the procedural
// subsystems are layered on top as CONTROLLABLE overlays (facial hair, glasses,
// …). The input is a background-removed RGBA cutout (alpha = matte); the subject
// is composited onto the dark console, given procedural shirt shoulders, groomed,
// and finally screened by the shared amber halftone (see portrait.js).
//
// Feature placement assumes the FFHQ canonical alignment that StyleGAN/“this
// person does not exist” faces already use; for arbitrary photos, feed per-image
// landmark anchors instead of the defaults below.
import { amberHalftone } from './portrait.js';

const FFHQ = { eyeY: 0.405, eyeDX: 0.135, mouthY: 0.625 };

const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (e0, e1, x) => {
  const t = sat((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const g = (d, s) => Math.exp(-(d * d) / (2 * s * s));
const g2 = (dx, dy, sx, sy) => g(dx, sx) * g(dy, sy);
function hash(ix, iy) {
  let h = (ix | 0) * 374761393 + (iy | 0) * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function vn(x, y) {
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  const a = hash(x0, y0),
    b = hash(x0 + 1, y0),
    c = hash(x0, y0 + 1),
    d = hash(x0 + 1, y0 + 1);
  const u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function rrSDF(px, py, hw, hh, r) {
  const qx = Math.abs(px) - hw + r,
    qy = Math.abs(py) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// facial-hair darkening factor at (u,v) in [0,1]; conforms to the real face via faceSig
function beardFactor(u, v, faceSig, a) {
  const style = a.beardStyle ?? 'clean';
  if (style === 'clean' || faceSig < 0.12 || v < 0.49) return 1;
  const cov = a.beardCov ?? 0.6,
    val = a.beardVal ?? 0.24;
  const xb = Math.abs(u - 0.5);
  const must = style !== 'stubble' ? g2(u - 0.5, v - 0.585, 0.07, 0.018) : 0;
  let m;
  if (style === 'stubble') m = ss(0.55, 0.62, v) * ss(0.27, 0.18, xb) * 0.65;
  else if (style === 'mustache') m = must;
  else if (style === 'goatee')
    m = Math.max(must, g2(u - 0.5, v - (0.66 + cov * 0.03), 0.058, 0.03 + cov * 0.04));
  else {
    const lineY = (style === 'full' ? 0.52 : 0.6) - cov * 0.05;
    m = Math.max(must, ss(lineY - 0.03, lineY + 0.03, v) * ss(0.3, 0.22, xb));
  }
  m = sat(m) * ss(0.12, 0.24, faceSig);
  const tex = 0.5 + 0.5 * vn(u * 70, v * 70);
  return mix(1, 0.26 + 0.14 * tex + 0.32 * val, m);
}

// glasses frame at (u,v); returns {to, s} (target lum + strength) or null
function glassesAt(u, v, a) {
  const ex = FFHQ.eyeDX,
    ey = FFHQ.eyeY,
    t = 0.009,
    val = a.glassVal ?? 0.1;
  const sL = rrSDF(u - (0.5 - ex), v - ey, 0.072, 0.05, 0.022);
  const sR = rrSDF(u - (0.5 + ex), v - ey, 0.072, 0.05, 0.022);
  const fr = Math.min(Math.abs(sL), Math.abs(sR));
  if (fr < t) return { to: val, s: sat((t - fr) / t) * 0.92 };
  const xb = Math.abs(u - 0.5);
  if (Math.abs(v - (ey - 0.004)) < t && xb < ex - 0.03 && xb > 0.012) return { to: val, s: 0.85 };
  if (Math.abs(v - (ey - 0.006)) < t * 0.8 && xb > ex + 0.04 && xb < 0.3)
    return { to: val + 0.03, s: 0.7 };
  return null;
}

// Build the sample(px,py)->{lum,a} for a cutout. `cut` = {data, w, h} RGBA.
export function photoPortrait(cut, W, H, opts = {}) {
  const { data, w: iw, h: ih } = cut;
  const level = opts.level ?? 0.5;
  const contrast = opts.contrast ?? 0.98;
  const shoulders = opts.shoulders !== false;
  return function sample(px, py) {
    const u = px / W,
      v = py / H;
    const sx = Math.max(0, Math.min(iw - 1, (u * iw) | 0));
    const sy = Math.max(0, Math.min(ih - 1, (v * ih) | 0));
    const i = (sy * iw + sx) * 4;
    const m = data[i + 3] / 255; // alpha cutout = matte
    if (m < 0.02 && v < 0.8) return { lum: 0, a: 0 };
    let lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
    lum = sat((lum - 0.55) * contrast + level);
    let face = lum * m;
    let out = face,
      alpha = m;
    if (shoulders && v > 0.8) {
      const half = 0.16 + ((v - 0.8) / 0.2) * 0.42;
      const sh = ss(half + 0.05, half - 0.02, Math.abs(u - 0.5));
      if (sh > 0.01) {
        const shirt = 0.26 * (0.9 + 0.2 * vn(u * 9, v * 9));
        out = mix(face, shirt, (1 - m) * sh);
        alpha = Math.max(m, sh);
      }
    }
    if (face > 0.1 && v < 0.82) {
      out *= beardFactor(u, v, face, opts);
      if (opts.glasses) {
        const gg = glassesAt(u, v, opts);
        if (gg) out = mix(out, gg.to, gg.s);
      }
    }
    return { lum: sat(out), a: alpha > 0.3 ? 1 : 0 };
  };
}

// Convenience: render a cutout straight to a 2D context as an amber portrait.
export function renderPhotoPortrait(ctx, cut, W, H, opts = {}) {
  amberHalftone(ctx, photoPortrait(cut, W, H, opts), 0, 0, W, H, {
    cells: opts.cells ?? 25,
    ...(opts.screen || {}),
  });
}

export { FFHQ };
