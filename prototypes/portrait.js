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

// ── procedural face field (v4) ───────────────────────────────────────────────
// A parametric head built from anatomical RELIEF with real face-shape profiles
// (forehead / cheek / jaw / chin widths), lit frontally (matte + faint sheen),
// then surfaced with albedo, multi-scale skin, age-scaled wrinkles & folds, and
// per-side ASYMMETRY (the chief de-CG lever), and finally layered with full
// subsystems — HAIR (strand-based: buzz · short · medium · long-drape · balding),
// FACIAL hair, GLASSES, AGE/BUILD. Returns sample(px,py) → { lum, a }.
const G = (d, s) => Math.exp(-(d * d) / (2 * s * s));
const G2 = (dx, dy, sx, sy) => G(dx, sx) * G(dy, sy);
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => {
  const t = sat((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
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
function rrSDF(px, py, hw, hh, r) {
  const qx = Math.abs(px) - hw + r,
    qy = Math.abs(py) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

export function faceField(W, H, p = {}) {
  const cx = 0.5 * W;
  const fullness = p.fullness ?? 0;
  const age = p.age ?? 0.3;
  const wrinkleAmt = sat(((p.wrinkle ?? age * 0.8) - 0.3) / 0.7);
  const headCY = 0.42 * H;
  const rx = (p.headW ?? 0.235) * W * (1 + 0.06 * fullness);
  const ry = (p.headH ?? 0.33) * H;
  const browY = 0.355 * H;
  const eyeY = (p.eyeY ?? 0.405) * H;
  const eyeDX = (p.eyeDX ?? 0.105) * W;
  const eyeW = 0.052 * W;
  const noseTipY = (p.noseTipY ?? 0.555) * H;
  const noseHW = (p.noseHW ?? 0.045) * W;
  const mouthY = (p.mouthY ?? 0.645) * H;
  const chinY = (p.chinY ?? 0.745) * H;
  const chinBumpY = 0.705 * H;
  const cheekDX = (p.cheekDX ?? 0.135) * W;
  const cheekY = 0.49 * H;
  const relief = p.relief ?? 1.95;
  const browDark = p.browDark ?? 0.72;
  const skinTone = p.skin ?? 1;
  const shoulderTop = 0.78 * H;

  // face-shape control widths (fraction of rx)
  const foreheadW = p.foreheadW ?? 0.9;
  const jawW = (p.jawW ?? 0.82) * (1 + 0.18 * fullness);
  const chinW = p.chinW ?? 0.46;
  const wCheek = rx * Math.sqrt(Math.max(0, 1 - ((cheekY - headCY) / ry) ** 2));

  // asymmetry (per-side; the right side carries the deltas)
  const eyeYR = eyeY + (p.aEyeY ?? 0) * H;
  const eyeDXR = eyeDX * (1 + (p.asEyeDX ?? 0));
  const eyeDXL = eyeDX * (1 - (p.asEyeDX ?? 0));
  const eyeWR = eyeW * (1 + (p.asEyeS ?? 0));
  const eyeWL = eyeW * (1 - (p.asEyeS ?? 0));
  const browYR = browY + (p.aBrow ?? 0) * H;
  const cheekR = 1 + (p.asCheek ?? 0);
  const cheekL = 1 - (p.asCheek ?? 0);
  const noseLean = (p.asNose ?? 0) * W;
  const asJaw = p.asJaw ?? 0;
  const mouthTilt = (p.aMouth ?? 0) * H;

  // hair
  const hairTop = (p.hairTop ?? 0.165) * H;
  const hairRecede = (p.hairRecede ?? 0.03) * H;
  const hairSideY = (p.hairSideY ?? 0.48) * H;
  const hairLen = (p.hairLen ?? 0) * H;
  const hairThin = p.hairThin ?? 0;
  const hairVal = p.hairVal ?? 0.2;
  const hairPart = (p.hairPart ?? 0) * W;
  const hairTex = p.hairTex ?? 0.18;
  // facial hair / glasses
  const beardStyle = p.beardStyle ?? 'clean';
  const beardVal = p.beardVal ?? 0.22;
  const beardCov = p.beardCov ?? 0.5;
  const glasses = p.glasses ?? false;
  const glassVal = p.glassVal ?? 0.12;

  const eyeAnchor = (s) =>
    s > 0 ? { dx: eyeDXR, y: eyeYR, w: eyeWR } : { dx: -eyeDXL, y: eyeY, w: eyeWL };

  function Hgt(x, y) {
    let h = 0;
    const ex = (x - cx) / rx,
      ey = (y - headCY) / ry,
      e = 1 - ex * ex - ey * ey;
    if (e > 0) h += 22 * Math.sqrt(e);
    h +=
      2.2 *
      (G(x - (cx - 0.07 * W), 0.06 * W) + G(x - (cx + 0.07 * W), 0.06 * W)) *
      G(y - 0.275 * H, 0.05 * H);
    h -=
      3.5 *
      (G(x - (cx - 0.165 * W), 0.055 * W) + G(x - (cx + 0.165 * W), 0.055 * W)) *
      G(y - 0.33 * H, 0.07 * H);
    // brow ridge (asym height)
    h += 8 * G(y - (x < cx ? browY : browYR), 0.034 * H) * G(x - cx, 0.15 * W);
    // eye sockets (asym pos/size)
    h -= 9 * G(x - (cx - eyeDXL), eyeWL * 1.05) * G(y - eyeY, 0.05 * H);
    h -= 9 * G(x - (cx + eyeDXR), eyeWR * 1.05) * G(y - eyeYR, 0.05 * H);
    // nose: bridge + tip lean
    const ny = sat((y - browY) / (noseTipY - browY));
    const nx0 = cx + noseLean * ny;
    h += 7 * G(x - nx0, noseHW * (0.7 + 0.5 * ny)) * (y > browY && y < noseTipY + 0.03 * H ? 1 : 0);
    h += 9 * G2(x - (cx + noseLean), y - noseTipY, noseHW * 1.2, 0.026 * H);
    h -= 6 * G2(x - (cx + noseLean), y - (noseTipY + 0.024 * H), 0.07 * W, 0.018 * H);
    h -=
      6 *
      (G2(x - (cx + noseLean - 0.032 * W), y - (noseTipY + 0.004 * H), 0.015 * W, 0.013 * H) +
        G2(x - (cx + noseLean + 0.032 * W), y - (noseTipY + 0.004 * H), 0.015 * W, 0.013 * H));
    // cheekbones (asym strength)
    h += 6 * cheekL * G2(x - (cx - cheekDX), y - cheekY, 0.085 * W, 0.06 * H);
    h += 6 * cheekR * G2(x - (cx + cheekDX), y - cheekY, 0.085 * W, 0.06 * H);
    h -=
      (3 - 2.5 * fullness) *
      (G2(x - (cx - 0.14 * W), y - 0.575 * H, 0.06 * W, 0.05 * H) +
        G2(x - (cx + 0.14 * W), y - 0.575 * H, 0.06 * W, 0.05 * H));
    h +=
      (1.5 * Math.max(0, fullness) + 1.2 * age) *
      (G2(x - (cx - 0.12 * W), y - 0.69 * H, 0.06 * W, 0.05 * H) +
        G2(x - (cx + 0.12 * W), y - 0.69 * H, 0.06 * W, 0.05 * H));
    h += 1.8 * G2(x - cx, y - (mouthY - 0.013 * H), 0.07 * W, 0.012 * H);
    h += 2.2 * G2(x - cx, y - (mouthY + 0.017 * H), 0.078 * W, 0.016 * H);
    h -= 4 * G(y - mouthY, 0.006 * H) * G(x - cx, 0.085 * W);
    h += 6.5 * G2(x - cx, y - chinBumpY, 0.1 * W, 0.052 * H);
    return h;
  }

  function profileW(y) {
    const tEll = 1 - ((y - headCY) / ry) ** 2;
    const ell = tEll > 0 ? rx * Math.sqrt(tEll) : 0;
    if (y <= cheekY) return ell * mix(1, foreheadW, G(y - 0.31 * H, 0.055 * H));
    const ty = (y - cheekY) / (chinY - cheekY);
    const toJaw = mix(wCheek, jawW * rx, smooth(0, 0.62, ty));
    return mix(toJaw, chinW * rx, smooth(0.5, 1.0, ty));
  }
  function headHalf(y, side) {
    let w = profileW(y);
    if (side && asJaw) w *= 1 + asJaw * side * smooth(cheekY, chinY, y);
    return Math.max(0, w);
  }
  function insideSkull(x, y) {
    const exx = (x - cx) / (rx * 1.02),
      eyy = (y - headCY) / (ry * 1.03);
    return exx * exx + eyy * eyy < 1 && y < chinY;
  }

  // age-scaled wrinkles & folds → returns a darkening amount (0..~1)
  function wrinkleAt(x, y) {
    if (wrinkleAmt <= 0.02) return 0;
    const xb = Math.abs(x - cx);
    let w = 0;
    // forehead lines
    if (y > 0.25 * H && y < 0.345 * H && xb < 0.15 * W) {
      const ripple = Math.sin((y / H) * 150 + fbm(x * 0.06, 3) * 4);
      w += 0.5 * Math.max(0, ripple - 0.4) * smooth(0.15 * W, 0.04 * W, xb);
    }
    // glabella frown lines
    w +=
      0.5 *
      (G2(x - (cx - 0.013 * W), y - 0.345 * H, 0.004 * W, 0.02 * H) +
        G2(x - (cx + 0.013 * W), y - 0.345 * H, 0.004 * W, 0.02 * H));
    // under-eye creases / bags
    w +=
      0.4 *
      (G2(x - (cx - eyeDX), y - (eyeY + 0.032 * H), 0.045 * W, 0.005 * H) +
        G2(x - (cx + eyeDX), y - (eyeYR + 0.032 * H), 0.045 * W, 0.005 * H));
    // crow's feet
    const cf = (sx) => {
      let s = 0;
      for (let i = 0; i < 3; i++)
        s += G2(
          x - (cx + sx * (eyeDX + 0.05 * W + i * 0.012 * W)),
          y - (eyeY - 0.004 * H + i * 0.006 * H),
          0.006 * W,
          0.012 * H,
        );
      return s;
    };
    w += 0.28 * (cf(-1) + cf(1));
    // nasolabial folds (nose wing → mouth corner)
    w +=
      0.4 *
      (G2(x - (cx - 0.072 * W), y - 0.61 * H, 0.012 * W, 0.05 * H) +
        G2(x - (cx + 0.072 * W), y - 0.61 * H, 0.012 * W, 0.05 * H));
    // marionette lines (mouth corner → chin)
    w +=
      0.22 *
      (G2(x - (cx - 0.062 * W), y - 0.69 * H, 0.01 * W, 0.04 * H) +
        G2(x - (cx + 0.062 * W), y - 0.69 * H, 0.01 * W, 0.04 * H));
    return w * wrinkleAmt;
  }

  function hairAt(x, y, diff) {
    const xb = Math.abs(x - cx);
    const ragged = 0.012 * H * (fbm(x * 0.5, 7.3) - 0.5) * 2;
    let topLine = hairTop + hairRecede * smooth(0.045 * W, 0.16 * W, xb) + ragged;
    topLine -= 0.02 * H * G(x - (cx + hairPart), 0.045 * W);
    let crown = smooth(topLine + 0.012 * H, topLine - 0.012 * H, y) * (insideSkull(x, y) ? 1 : 0);
    crown *= 1 - hairThin * smooth(0.36 * H, 0.16 * H, y) * (1 - 0.5 * smooth(0, 0.14 * W, xb));
    const edgeY = headHalf(Math.max(Math.min(y, chinY - 1), 0.16 * H), 0);
    let side =
      smooth(edgeY - 0.075 * W, edgeY - 0.02 * W, xb) *
      smooth(edgeY + 0.03 * W + ragged * 0.5, edgeY - 0.005 * W, xb) *
      smooth(hairSideY + 0.03 * H, hairSideY - 0.03 * H, y) *
      smooth(0.1 * H, 0.16 * H, y);
    side *= 1 - 0.6 * hairThin;
    let drape = 0;
    if (hairLen > 0.001) {
      const dyTop = 0.18 * H,
        dyBot = chinY + hairLen;
      if (y > dyTop && y < dyBot) {
        const sideX = rx * 0.92;
        const halfW = 0.062 * W;
        drape =
          smooth(halfW, halfW * 0.25, Math.abs(xb - sideX) + ragged * 0.6) *
          smooth(dyTop, dyTop + 0.05 * H, y) *
          smooth(dyBot, dyBot - 0.07 * H, y);
      }
    }
    const c = Math.max(crown, side, drape);
    if (c <= 0.001) return { c: 0, lum: 0 };
    // strand texture: fine vertical streaks + coarse bundles
    const sA = 0.5 + 0.5 * fbm(x * 0.38 + hairPart * 3, y * 0.12);
    const sB = 0.5 + 0.5 * fbm(x * 0.18 + 30, y * 0.07 + 5);
    const strand = 0.6 * sA + 0.4 * sB;
    let form;
    if (drape >= crown && drape >= side) form = 0.4 + 0.6 * G(xb - rx * 0.92, 0.045 * W);
    else form = 0.3 + 0.7 * sat(diff);
    const lum = hairVal * (0.5 + 0.5 * form) * (1 - hairTex + hairTex * 2 * strand);
    return { c, lum: sat(lum) };
  }

  function beardAt(x, y) {
    if (beardStyle === 'clean' || y > chinY + 0.01 * H || y < eyeY) return 0;
    const xb = Math.abs(x - cx);
    const hw = headHalf(Math.min(y, chinY - 1), 0);
    const must =
      beardStyle !== 'stubble' ? G2(x - cx, y - (mouthY - 0.028 * H), 0.062 * W, 0.016 * H) : 0;
    let cov;
    if (beardStyle === 'stubble') {
      cov = smooth(0.6 * H, 0.66 * H, y) * smooth(hw + 0.02 * W, hw - 0.05 * W, xb) * 0.7;
    } else if (beardStyle === 'mustache') {
      cov = must;
    } else if (beardStyle === 'goatee') {
      const chin = G2(
        x - cx,
        y - (mouthY + 0.05 * H + beardCov * 0.03 * H),
        0.05 * W,
        (0.03 + beardCov * 0.035) * H,
      );
      cov = Math.max(must, chin);
    } else {
      const lineY = (beardStyle === 'full' ? 0.5 : 0.6) * H - beardCov * 0.05 * H;
      const within = smooth(hw + 0.02 * W, hw - 0.045 * W, xb);
      const below = smooth(lineY - 0.03 * H, lineY + 0.03 * H, y);
      cov = Math.max(must, within * below);
    }
    return sat(cov);
  }

  return function sample(x, y) {
    const side = x < cx ? -1 : 1;
    const hw = headHalf(y, side);
    const inHead = y > 0.07 * H && y < chinY && Math.abs(x - cx) < hw;
    const neckHalf = 0.132 * W;
    const inNeck =
      y >= chinY - 0.02 * H && y < shoulderTop + 0.02 * H && Math.abs(x - cx) < neckHalf;
    const sFrac = sat((y - shoulderTop) / (H - shoulderTop));
    const shoulderHalf = neckHalf + (0.52 * W - neckHalf) * Math.sqrt(sFrac);
    const inShoulder = y >= shoulderTop && Math.abs(x - cx) < shoulderHalf;

    const dhx = (Hgt(x + 1.2, y) - Hgt(x - 1.2, y)) / 2.4;
    const dhy = (Hgt(x, y + 1.2) - Hgt(x, y - 1.2)) / 2.4;
    let nx = -dhx * relief,
      nyv = -dhy * relief,
      nz = 1;
    const inv = 1 / Math.hypot(nx, nyv, nz);
    nx *= inv;
    nyv *= inv;
    nz *= inv;
    const Ln = 1 / Math.hypot(0, -0.32, 1);
    const lx = 0,
      ly = -0.32 * Ln,
      lz = Ln;
    const diff = Math.max(0, nx * lx + nyv * ly + nz * lz);
    let hvx = lx,
      hvy = ly,
      hvz = lz + 1;
    const hn = 1 / Math.hypot(hvx, hvy, hvz);
    hvx *= hn;
    hvy *= hn;
    hvz *= hn;
    const spec = 0.1 * Math.pow(Math.max(0, nx * hvx + nyv * hvy + nz * hvz), 7);

    const hair = hairAt(x, y, diff);
    const inBody = inHead || inNeck || inShoulder;
    if (!inBody && hair.c < 0.35) return { lum: 0, a: 0 };

    let under;
    if (inHead) {
      const amb = 0.17;
      let alb = 1;
      const xb = Math.abs(x - cx);
      const ea = eyeAnchor(side);
      const eCx = cx + ea.dx;
      const eY = ea.y;
      // eyebrows (asym)
      const browYS = side > 0 ? browYR : browY;
      const browTilt = browYS + 0.012 * H - 0.05 * (xb - (Math.abs(ea.dx) - 0.005 * W));
      const browG =
        G(y - browTilt, 0.011 * H) *
        (xb > 0.02 * W && xb < Math.abs(ea.dx) + 0.06 * W
          ? G(xb - (Math.abs(ea.dx) - 0.006 * W), 0.05 * W)
          : 0);
      if (browG > 0.05) alb = Math.min(alb, 1 - browDark * sat(browG * 1.4));
      // eye socket darkening
      const eye = G2(x - eCx, y - eY, ea.w * 0.96, 0.013 * H);
      if (eye > 0.03) alb = Math.min(alb, 1 - 0.25 * sat(eye));
      // lips (mouth tilt)
      const mY = mouthY + side * mouthTilt;
      if (Math.abs(y - mY) < 0.03 * H && xb < 0.085 * W) alb = Math.min(alb, 0.72);
      const nost =
        G2(x - (cx + noseLean - 0.032 * W), y - (noseTipY + 0.006 * H), 0.013 * W, 0.011 * H) +
        G2(x - (cx + noseLean + 0.032 * W), y - (noseTipY + 0.006 * H), 0.013 * W, 0.011 * H);
      if (nost > 0.3) alb = Math.min(alb, 1 - 0.45 * sat(nost));

      let lum = (amb + (1 - amb) * diff) * alb + spec * (alb > 0.5 ? 1 : 0.3);
      lum *= skinTone;

      // eyeball seated in the socket: soft lit sclera + dark pupil
      const ball = G2(x - eCx, y - (eY + 0.004 * H), ea.w * 0.78, 0.011 * H);
      if (ball > 0.22) {
        lum = mix(lum, 0.52 * skinTone, sat((ball - 0.22) / 0.5) * 0.46);
        const pup = G2(x - eCx, y - (eY + 0.004 * H), 0.017 * W, 0.013 * H);
        if (pup > 0.4) lum = mix(lum, 0.17, sat((pup - 0.4) / 0.45));
      }

      // facial hair
      const bc = beardAt(x, y);
      if (bc > 0) {
        const stub = 0.5 + 0.5 * fbm(x * 0.2, y * 0.22);
        lum *= mix(1, 0.28 + 0.15 * stub + 0.3 * beardVal, bc);
      }

      // wrinkles & folds (grooves)
      lum -= 0.1 * wrinkleAt(x, y);

      // clean two-scale skin (no sub-cell speckle)
      const skin =
        0.08 * (fbm(x * 0.07, y * 0.07) - 0.5) + 0.04 * (fbm(x * 0.16 + 50, y * 0.16 + 50) - 0.5);
      lum *= 1 + skin * sat(lum * 1.5);

      // shadow accents
      lum -= 0.45 * G(y - mY, 0.005 * H) * G(x - cx, 0.085 * W);
      lum -= 0.2 * G(y - (mY + 0.03 * H), 0.01 * H) * G(x - cx, 0.075 * W);
      if (y > cheekY) {
        const edge = sat((xb - (hw - 0.06 * W)) / (0.06 * W));
        lum -= 0.3 * edge * sat((y - cheekY) / (chinY - cheekY));
      }

      if (glasses) {
        const lensHW = 0.062 * W,
          lensHH = 0.042 * H,
          t = 0.011 * W;
        const sdfL = rrSDF(x - (cx - eyeDX), y - (eyeY + 0.005 * H), lensHW, lensHH, 0.018 * W);
        const sdfR = rrSDF(x - (cx + eyeDX), y - (eyeYR + 0.005 * H), lensHW, lensHH, 0.018 * W);
        const frame = Math.min(Math.abs(sdfL), Math.abs(sdfR));
        if (frame < t) lum = mix(lum, glassVal, sat((t - frame) / t) * 0.95);
        if (Math.abs(y - (eyeY + 0.001 * H)) < t && xb < eyeDX - lensHW * 0.4 && xb > 0.014 * W)
          lum = Math.min(lum, glassVal);
        if (Math.abs(y - (eyeY - 0.004 * H)) < t * 0.8 && xb > eyeDX + lensHW * 0.55 && xb < hw)
          lum = Math.min(lum, glassVal + 0.05);
      }
      under = sat(lum);
    } else if (inShoulder || inNeck) {
      const shirt = inShoulder ? 0.26 : 0.5 - 0.25 * sat((y - chinY) / (shoulderTop - chinY));
      under = sat(inShoulder ? shirt * (0.9 + 0.2 * fbm(x * 0.08, y * 0.08)) : shirt);
    } else {
      under = 0;
    }

    const lum = mix(under, hair.lum, hair.c);
    const a = inBody || hair.c > 0.35 ? 1 : 0;
    return { lum: sat(lum), a };
  };
}

// ── seeded variation ─────────────────────────────────────────────────────────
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
  const R = (a, b) => a + (b - a) * r();
  const sgn = () => (r() < 0.5 ? -1 : 1);
  const age = R(0.1, 0.95);
  const fullness = R(-0.7, 0.9);

  let hair = {};
  const hr = r();
  if (age > 0.6 && r() < 0.55) {
    hair = {
      hairTop: R(0.1, 0.14),
      hairThin: R(0.5, 0.95),
      hairSideY: R(0.46, 0.52),
      hairLen: 0,
      hairRecede: R(0.05, 0.09),
    };
  } else if (hr < 0.25) {
    hair = {
      hairTop: R(0.17, 0.2),
      hairThin: 0,
      hairSideY: R(0.44, 0.48),
      hairLen: 0,
      hairRecede: R(0.02, 0.05),
      hairTex: 0.12,
    };
  } else if (hr < 0.6) {
    hair = {
      hairTop: R(0.15, 0.19),
      hairThin: 0,
      hairSideY: R(0.46, 0.5),
      hairLen: 0,
      hairRecede: R(0.02, 0.06),
    };
  } else if (hr < 0.82) {
    hair = {
      hairTop: R(0.14, 0.17),
      hairThin: 0,
      hairSideY: R(0.52, 0.58),
      hairLen: R(0, 0.04),
      hairRecede: R(0, 0.03),
      hairPart: R(-0.06, 0.06),
    };
  } else {
    hair = {
      hairTop: R(0.13, 0.16),
      hairThin: 0,
      hairSideY: R(0.55, 0.62),
      hairLen: R(0.12, 0.24),
      hairRecede: 0,
      hairPart: R(-0.05, 0.05),
    };
  }
  hair.hairVal = Math.min(0.46, R(0.14, 0.24) + age * R(0, 0.32));

  let beardStyle = 'clean',
    beardCov = 0.5;
  const br = r();
  if (br < 0.4) beardStyle = 'clean';
  else if (br < 0.55) beardStyle = 'stubble';
  else if (br < 0.65) beardStyle = 'mustache';
  else if (br < 0.78) beardStyle = 'goatee';
  else if (br < 0.92) {
    beardStyle = 'beard';
    beardCov = R(0.3, 0.7);
  } else {
    beardStyle = 'full';
    beardCov = R(0.6, 1);
  }

  const A = R(0.4, 1); // per-face asymmetry strength
  return {
    headW: R(0.215, 0.25),
    headH: R(0.315, 0.345),
    eyeDX: R(0.097, 0.115),
    eyeY: R(0.395, 0.415),
    noseHW: R(0.038, 0.052),
    noseTipY: R(0.54, 0.57),
    mouthY: R(0.635, 0.655),
    chinY: R(0.73, 0.76),
    cheekDX: R(0.125, 0.145),
    relief: R(1.8, 2.1),
    browDark: R(0.55, 0.85),
    skin: R(0.82, 1.08),
    fullness,
    age,
    foreheadW: R(0.84, 0.96),
    jawW: R(0.66, 0.92),
    chinW: R(0.34, 0.56),
    aEyeY: A * sgn() * R(0.002, 0.009),
    asEyeDX: A * sgn() * R(0.01, 0.04),
    asEyeS: A * sgn() * R(0.03, 0.09),
    aBrow: A * sgn() * R(0.003, 0.011),
    asCheek: A * sgn() * R(0.05, 0.16),
    asJaw: A * sgn() * R(0.02, 0.06),
    asNose: A * sgn() * R(0.003, 0.012),
    aMouth: A * sgn() * R(0.002, 0.008),
    wrinkle: sat(age * R(0.7, 1.05)),
    ...hair,
    beardStyle,
    beardCov,
    beardVal: Math.min(0.4, R(0.16, 0.26) + age * R(0, 0.22)),
    glasses: r() < 0.22,
    glassVal: R(0.1, 0.16),
  };
}
