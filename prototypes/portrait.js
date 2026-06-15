/**
 * Procedural amber-halftone starfarer portraits (Stargrim).
 *
 * Target (1:1): a head-and-shoulders portrait screened into an amplitude-
 * modulated halftone — a 45° square dot lattice (~37 cells across the frame) whose
 * dot size grows with tone. The reference is dark-dots-on-white; for the amber CRT
 * theme it INVERTS: amber phosphor glows where the subject is LIT, shadows fall to
 * black, and the subject sits on the dark console (no bright paper field). Front-
 * facing, flat key light from slightly above, neutral expression.
 *
 * Pipeline (built in stages):
 *   1. the halftone SCREEN          (amberHalftone)        ← this file, first
 *   2. procedural face RELIEF + light  → a luminance field
 *   3. albedo + features (hair, brows, eyes, lips, stubble, shoulders)
 *   4. the VARIATION system (seeded params → distinct starfarers)
 *
 * Pure renderer. Tuned in prototypes/portrait-tuner.html.
 */

// bright amber phosphor — the cockpit-HUD lit edge (#ffc463), warm.
export const PHOSPHOR = [255, 198, 92];

/**
 * Render a luminance field as an amplitude-modulated amber halftone.
 * Dots sit on a 45° square lattice; dot radius grows with luminance (lit = a big
 * bright dot that merges with its neighbours into solid amber; shadow = nothing),
 * over a dark field — an amber monitor screening a lit subject.
 *
 *   sample(px, py) -> { lum: 0..1, a: 0..1 }   (px,py portrait-local, [0,W)x[0,H))
 *     lum = how lit the subject is there (1 bright, 0 deep shadow)
 *     a   = subject coverage (0 = background → stays dark)
 *
 * opts: { cells=37, merge=0.72, angle=45, phosphor=PHOSPHOR, bg='rgba(6,4,1,1)'|false,
 *         floor=0.02, briBase=0.78, briGain=0.22 }
 */
export function amberHalftone(ctx, sample, x0, y0, W, H, opts = {}) {
  const cells = opts.cells || 37; // dot cells across the width (ref ≈ 37)
  const pitch = W / cells; // lattice spacing
  const rMax = pitch * (opts.merge ?? 0.72); // full-lum radius (>pitch/2 ⇒ merge)
  const ang = ((opts.angle ?? 45) * Math.PI) / 180;
  const ca = Math.cos(ang),
    sa = Math.sin(ang);
  const [pr, pg, pb] = opts.phosphor || PHOSPHOR;
  const floor = opts.floor ?? 0.02;
  const briBase = opts.briBase ?? 0.78;
  const briGain = opts.briGain ?? 0.22;

  // dark field behind the dots (the console showing through)
  if (opts.bg !== false) {
    ctx.fillStyle = opts.bg || 'rgba(6,4,1,1)';
    ctx.fillRect(x0, y0, W, H);
  }

  // rotated square-lattice basis
  const ux = ca * pitch,
    uy = sa * pitch;
  const vx = -sa * pitch,
    vy = ca * pitch;
  const span = Math.ceil((W + H) / pitch) + 2;

  for (let i = -span; i <= span; i++) {
    for (let j = -span; j <= span; j++) {
      const px = W / 2 + i * ux + j * vx;
      const py = H / 2 + i * uy + j * vy;
      if (px < -pitch || px > W + pitch || py < -pitch || py > H + pitch) continue;
      const s = sample(px, py);
      if (!s || s.a < 0.5) continue;
      const lum = s.lum <= 0 ? 0 : s.lum >= 1 ? 1 : s.lum;
      if (lum <= floor) continue;
      const r = rMax * Math.sqrt(lum);
      if (r < 0.25) continue;
      const b = briBase + briGain * lum; // mostly constant phosphor, slight lift
      ctx.fillStyle = `rgb(${Math.round(pr * b)},${Math.round(pg * b)},${Math.round(pb * b)})`;
      ctx.beginPath();
      ctx.arc(x0 + px, y0 + py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ── stage 2: procedural face field ───────────────────────────────────────────
// A parametric head RELIEF (a sum of anatomical bumps) lit by a frontal key with a
// photographic specular sheen, modulated by albedo (hair, brows, eyes, lips) and
// sharp shadow accents, with subtle skin/hair texture, masked to a head+neck+
// shoulders silhouette. Returns the sample(px,py) the halftone screen consumes.
const G = (d, s) => Math.exp(-(d * d) / (2 * s * s));
const G2 = (dx, dy, sx, sy) => G(dx, sx) * G(dy, sy);
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// deterministic value noise (skin/hair texture; cache-safe)
function hash2(ix, iy) {
  let h = (ix | 0) * 374761393 + (iy | 0) * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = (h ^ (h >> 16)) >>> 0;
  return h / 4294967295;
}
function vnoise(x, y) {
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  const a = hash2(x0, y0),
    b = hash2(x0 + 1, y0),
    c = hash2(x0, y0 + 1),
    d = hash2(x0 + 1, y0 + 1);
  const u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y) {
  return (
    0.6 * vnoise(x, y) +
    0.3 * vnoise(x * 2.1 + 11, y * 2.1 + 7) +
    0.1 * vnoise(x * 4.7 + 23, y * 4.7 + 5)
  );
}

export function faceField(W, H, p = {}) {
  const cx = 0.5 * W;
  const headCY = 0.42 * H,
    rx = (p.headW ?? 0.235) * W,
    ry = (p.headH ?? 0.33) * H;
  const browY = 0.355 * H,
    eyeY = (p.eyeY ?? 0.405) * H,
    eyeDX = (p.eyeDX ?? 0.105) * W,
    eyeW = 0.052 * W;
  const noseTipY = (p.noseTipY ?? 0.555) * H,
    noseHW = (p.noseHW ?? 0.045) * W;
  const mouthY = (p.mouthY ?? 0.645) * H,
    chinY = (p.chinY ?? 0.745) * H,
    chinBumpY = 0.705 * H;
  const cheekDX = (p.cheekDX ?? 0.135) * W,
    cheekY = 0.49 * H;
  const relief = p.relief ?? 1.95;
  const jawTaper = p.jawTaper ?? 0.18;
  const browDark = p.browDark ?? 0.72;
  const skinTone = p.skin ?? 1;
  const hairY = (p.hairY ?? 0.165) * H;
  const shoulderTop = 0.78 * H;

  function Hgt(x, y) {
    let h = 0;
    const ex = (x - cx) / rx,
      ey = (y - headCY) / ry,
      e = 1 - ex * ex - ey * ey;
    if (e > 0) h += 22 * Math.sqrt(e); // cranium ovoid
    h +=
      2.2 *
      (G(x - (cx - 0.07 * W), 0.06 * W) + G(x - (cx + 0.07 * W), 0.06 * W)) *
      G(y - 0.275 * H, 0.05 * H); // frontal eminences
    h -=
      3.5 *
      (G(x - (cx - 0.165 * W), 0.055 * W) + G(x - (cx + 0.165 * W), 0.055 * W)) *
      G(y - 0.33 * H, 0.07 * H); // temporal hollows
    h += 8 * G(y - browY, 0.034 * H) * G(x - cx, 0.15 * W); // brow ridge
    h -=
      9 *
      (G(x - (cx - eyeDX), eyeW * 1.05) + G(x - (cx + eyeDX), eyeW * 1.05)) *
      G(y - eyeY, 0.05 * H); // sockets
    const ny = sat((y - browY) / (noseTipY - browY));
    h += 7 * G(x - cx, noseHW * (0.7 + 0.5 * ny)) * (y > browY && y < noseTipY + 0.03 * H ? 1 : 0); // bridge
    h += 9 * G2(x - cx, y - noseTipY, noseHW * 1.2, 0.026 * H); // tip
    h -= 6 * G2(x - cx, y - (noseTipY + 0.024 * H), 0.07 * W, 0.018 * H); // under-nose
    h -=
      6 *
      (G2(x - (cx - 0.032 * W), y - (noseTipY + 0.004 * H), 0.015 * W, 0.013 * H) +
        G2(x - (cx + 0.032 * W), y - (noseTipY + 0.004 * H), 0.015 * W, 0.013 * H)); // nostrils
    h +=
      6 *
      (G2(x - (cx - cheekDX), y - cheekY, 0.085 * W, 0.06 * H) +
        G2(x - (cx + cheekDX), y - cheekY, 0.085 * W, 0.06 * H)); // cheekbones
    h -=
      3 *
      (G2(x - (cx - 0.14 * W), y - 0.575 * H, 0.06 * W, 0.05 * H) +
        G2(x - (cx + 0.14 * W), y - 0.575 * H, 0.06 * W, 0.05 * H)); // cheek hollows
    h += 1.8 * G2(x - cx, y - (mouthY - 0.013 * H), 0.07 * W, 0.012 * H); // upper lip
    h += 2.2 * G2(x - cx, y - (mouthY + 0.017 * H), 0.078 * W, 0.016 * H); // lower lip
    h -= 4 * G(y - mouthY, 0.006 * H) * G(x - cx, 0.085 * W); // mouth line
    h += 6.5 * G2(x - cx, y - chinBumpY, 0.1 * W, 0.052 * H); // chin
    return h;
  }

  function headHalf(y) {
    const t = 1 - ((y - headCY) / ry) ** 2;
    if (t <= 0) return 0;
    let hw = rx * Math.sqrt(t);
    if (y > cheekY) hw *= 1 - jawTaper * sat((y - cheekY) / (chinY - cheekY)); // jaw taper
    return hw;
  }

  return function sample(x, y) {
    const hw = headHalf(y);
    const inHead = y > 0.07 * H && y < chinY && Math.abs(x - cx) < hw;
    const neckHalf = 0.125 * W;
    const inNeck =
      y >= chinY - 0.02 * H && y < shoulderTop + 0.02 * H && Math.abs(x - cx) < neckHalf;
    const sFrac = sat((y - shoulderTop) / (H - shoulderTop));
    const shoulderHalf = neckHalf + (0.52 * W - neckHalf) * Math.sqrt(sFrac);
    const inShoulder = y >= shoulderTop && Math.abs(x - cx) < shoulderHalf;
    if (!inHead && !inNeck && !inShoulder) return { lum: 0, a: 0 };

    if ((inShoulder || inNeck) && !inHead) {
      const shirt = inShoulder ? 0.26 : 0.5 - 0.25 * sat((y - chinY) / (shoulderTop - chinY));
      const t = inShoulder ? shirt * (0.9 + 0.2 * fbm(x * 0.08, y * 0.08)) : shirt;
      return { lum: sat(t), a: 1 };
    }

    // lit relief
    const dhx = (Hgt(x + 1.2, y) - Hgt(x - 1.2, y)) / 2.4;
    const dhy = (Hgt(x, y + 1.2) - Hgt(x, y - 1.2)) / 2.4;
    let nx = -dhx * relief,
      nyv = -dhy * relief,
      nz = 1;
    const inv = 1 / Math.hypot(nx, nyv, nz);
    nx *= inv;
    nyv *= inv;
    nz *= inv;
    const Lx = 0,
      Ly = -0.32,
      Lz = 1,
      Ln = 1 / Math.hypot(Lx, Ly, Lz);
    const lx = Lx * Ln,
      ly = Ly * Ln,
      lz = Lz * Ln;
    const diff = Math.max(0, nx * lx + nyv * ly + nz * lz);
    let hvx = lx,
      hvy = ly,
      hvz = lz + 1;
    const hn = 1 / Math.hypot(hvx, hvy, hvz);
    hvx *= hn;
    hvy *= hn;
    hvz *= hn;
    const spec = 0.1 * Math.pow(Math.max(0, nx * hvx + nyv * hvy + nz * hvz), 7);
    const amb = 0.17;

    // albedo
    let alb = 1;
    const xb = Math.abs(x - cx);
    const browTilt = browY + 0.012 * H - 0.05 * (xb - (eyeDX - 0.005 * W));
    const browG =
      G(y - browTilt, 0.011 * H) *
      (xb > 0.02 * W && xb < eyeDX + 0.06 * W ? G(xb - (eyeDX - 0.006 * W), 0.05 * W) : 0);
    if (browG > 0.05) alb = Math.min(alb, 1 - browDark * sat(browG * 1.4));
    const eye =
      G2(x - (cx - eyeDX), y - eyeY, 0.05 * W, 0.013 * H) +
      G2(x - (cx + eyeDX), y - eyeY, 0.05 * W, 0.013 * H);
    if (eye > 0.03) alb = Math.min(alb, 1 - 0.6 * sat(eye));
    if (Math.abs(y - mouthY) < 0.03 * H && xb < 0.085 * W) alb = Math.min(alb, 0.72);
    const nost =
      G2(x - (cx - 0.032 * W), y - (noseTipY + 0.006 * H), 0.013 * W, 0.011 * H) +
      G2(x - (cx + 0.032 * W), y - (noseTipY + 0.006 * H), 0.013 * W, 0.011 * H);
    if (nost > 0.3) alb = Math.min(alb, 1 - 0.45 * sat(nost));

    let lum = (amb + (1 - amb) * diff) * alb + spec * (alb > 0.5 ? 1 : 0.3);
    lum *= skinTone;

    // hair
    // hair — short cut: a front hairline with mild temple recession + hair wrapping
    // the lateral skull down to ear level, lit by the same key with strand texture
    const hl = hairY - 0.018 * H * sat((xb - 0.055 * W) / (0.1 * W));
    const frontHair = sat((hl - y) / (0.02 * H));
    const sideHair =
      (y > 0.12 * H ? 1 : 0) *
      sat((xb - (hw - 0.05 * W)) / (0.028 * W)) *
      sat((0.5 * H - y) / (0.06 * H));
    const ht = Math.max(frontHair, sideHair);
    if (ht > 0) {
      const strand = 0.5 + 0.5 * fbm(x * 0.14, y * 0.5);
      const hairLum = (amb + (1 - amb) * diff) * (0.16 + 0.16 * strand);
      lum = lum * (1 - ht) + hairLum * ht;
    }

    // subtle skin mottle (less in shadow)
    const skin =
      0.09 * (fbm(x * 0.09, y * 0.09) - 0.5) + 0.05 * (fbm(x * 0.32 + 50, y * 0.32 + 50) - 0.5);
    lum *= 1 + skin * sat(lum * 1.5);

    // accents
    lum -= 0.45 * G(y - mouthY, 0.005 * H) * G(x - cx, 0.085 * W); // mouth line
    lum -= 0.2 * G(y - (mouthY + 0.03 * H), 0.01 * H) * G(x - cx, 0.075 * W); // under-lip
    lum -=
      0.18 *
      (G2(x - (cx - 0.07 * W), y - 0.605 * H, 0.018 * W, 0.04 * H) +
        G2(x - (cx + 0.07 * W), y - 0.605 * H, 0.018 * W, 0.04 * H)); // nasolabial
    if (y > cheekY) {
      const edge = sat((xb - (hw - 0.06 * W)) / (0.06 * W));
      lum -= 0.3 * edge * sat((y - cheekY) / (chinY - cheekY)); // under-jaw
    }
    return { lum: sat(lum), a: 1 };
  };
}

// ── stage 4: seeded variation ────────────────────────────────────────────────
// A seed → a distinct (but plausible) starfarer face. Ranges are tuned to stay in
// believable male-headshot territory while reading as different individuals.
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function faceParams(seed) {
  const r = mulberry32((seed * 2654435761) >>> 0);
  const L = (a, b) => a + (b - a) * r();
  return {
    headW: L(0.215, 0.25),
    headH: L(0.315, 0.345),
    eyeDX: L(0.097, 0.115),
    eyeY: L(0.395, 0.415),
    noseHW: L(0.038, 0.052),
    noseTipY: L(0.54, 0.57),
    mouthY: L(0.635, 0.655),
    chinY: L(0.73, 0.76),
    cheekDX: L(0.125, 0.145),
    hairY: L(0.135, 0.205),
    relief: L(1.8, 2.1),
    jawTaper: L(0.12, 0.28),
    browDark: L(0.6, 0.85),
    skin: L(0.82, 1.08),
  };
}
