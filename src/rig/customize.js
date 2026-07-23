// ── RIG CUSTOMIZE: piece 9 whole -- the per-pixel HSL engine ─────────────────
// [[Crew Rig Arc]] S2 (2026-07-23): the authored PALETTE, the user palette +
// persistence, colour math, the zone-aware classifier, the texture engine,
// hair masks and extras, the core recolor, and HAIR_STYLES -- lifted
// byte-identical (the slice diff proves it; sanctioned deltas are the export
// keywords). The hair extras DRAW, so this module reads the live state
// bindings; the frame catalogues come from frames.js.
import { ALL_FRAMES, IDLE_PARTS } from './frames.js';
import { ctx, facing, ORIGIN_X, ORIGIN_Y } from './state.js';

export const PALETTE = {
  hair: 0x69391d,
  hairLight: 0x845c3e,
  skin: 0xe5ae80,
  skinShadow: 0xc39169,
  shirt: 0x202c47,
  shirtShadow: 0x1a2233,
  pants: 0x462f20,
  boots: 0x2f2016,
  gun: 0x676465,
  gunHi: 0x918f8d,
  gunShadow: 0x504c4e,
  eyeWhite: 0xe5d8b8,
  eyeDark: 0x24180f,
};

// ═════════════════════════════════════════════════════════
// PROCEDURAL CUSTOMIZATION — piece 9
//
// Per-pixel HSL preservation. Each run's original HSL is stored
// at init; recolor() applies the user's chosen base by:
//   - additive delta on hue   (H_out = H_orig + (H_user - H_default))
//   - additive delta on sat   (S_out = S_orig + (S_user - S_default))
//   - multiplicative on lum   (L_out = L_user * L_orig / L_default)
// With default palette all deltas are zero → exact reproduction.
// With user palette shifted, the artist's per-pixel hue/sat
// variation is preserved while the whole figure shifts smoothly.
//
// Classification is ZONE-AWARE (sprite-Y per the file's vertical
// map): y 0-2 boots, y 2-5 pants, y 5-13 shirt+arms,
// y 14-21 head. Head zone has finer sub-zones for face vs hair.
//
// Six axes: skin, hair (color+style), eye, shirt (color+texture),
// pants (color+texture), shoes (color+texture). Persisted to
// localStorage. Reset / Randomize buttons in the UI.
// ═════════════════════════════════════════════════════════

export const DEFAULT_PALETTE = {
  skin: { base: '#e5ae80' },
  hair: { base: '#69391d', style: 'default' },
  eye: { base: '#24180f' },
  shirt: { base: '#202c47', texture: 'solid' },
  pants: { base: '#462f20', texture: 'solid' },
  shoes: { base: '#2f2016', texture: 'solid' },
  pack: { base: '#4a4334' },
};

export const userPalette = (() => {
  try {
    const saved = localStorage.getItem('crew-rig-palette-v1');
    if (saved) return JSON.parse(saved);
  } catch {}
  return JSON.parse(JSON.stringify(DEFAULT_PALETTE));
})();
export function savePalette() {
  try {
    localStorage.setItem('crew-rig-palette-v1', JSON.stringify(userPalette));
  } catch {}
}

// Runtime palette swap. Mutates the live `userPalette` in place (per axis), so
// ESM importers that hold the binding (e.g. the starfarer editor) and the next draw
// pick up the new look without a reload. Lets one running app render several
// starfarers — each with their own appearance — by swapping between draws.
export function setPalette(p) {
  if (!p) return userPalette;
  for (const k of ['skin', 'hair', 'eye', 'shirt', 'pants', 'shoes', 'pack']) {
    if (p[k]) userPalette[k] = { ...userPalette[k], ...p[k] };
  }
  return userPalette;
}

// ─── Color math ──────────────────────────────────────────
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHex(r, g, b) {
  const c = (n) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  let h = 0,
    s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hslToRgb(h, s, l) {
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return [r * 255, g * 255, b * 255];
}
function shiftLightness(hex, dl) {
  const [r, g, b] = hexToRgb(hex);
  const _hsl = rgbToHsl(r, g, b);
  const h = _hsl[0],
    s = _hsl[1];
  let l = _hsl[2];
  l = Math.max(0, Math.min(1, l + dl));
  const [nr, ng, nb] = hslToRgb(h, s, l);
  return rgbToHex(nr, ng, nb);
}

// Default base HSL per category — used to compute deltas.
const DEFAULT_BASE_HSL = (() => {
  const out = {};
  const map = { s: 'skin', h: 'hair', t: 'shirt', p: 'pants', b: 'shoes', e: 'eye' };
  for (const code in map) {
    const [r, g, b] = hexToRgb(DEFAULT_PALETTE[map[code]].base);
    out[code] = rgbToHsl(r, g, b);
  }
  return out;
})();

// Apply HSL deltas: hue+sat additive, lightness proportional.
function applyPaletteShift(cat, origH, origS, origL, userBaseHex) {
  const [ur, ug, ub] = hexToRgb(userBaseHex);
  const [uh, us, ul] = rgbToHsl(ur, ug, ub);
  const [dh, ds, dl] = DEFAULT_BASE_HSL[cat] || [0, 0, 0.5];

  // Hue: additive shortest-path delta (handles wrap)
  let dhDelta = uh - dh;
  if (dhDelta > 0.5) dhDelta -= 1;
  if (dhDelta < -0.5) dhDelta += 1;
  let outH = origH + dhDelta;
  outH = ((outH % 1) + 1) % 1;

  // Saturation: additive
  const outS = Math.max(0, Math.min(1, origS + (us - ds)));

  // Lightness: proportional. Falls back to additive if defaultL
  // is near zero (avoids division blow-up).
  let outL;
  if (dl > 0.02) {
    outL = ul * (origL / dl);
    // Soft-fold any over-1 lightness back into range
    if (outL > 1) outL = 1 - (outL - 1) * 0.5;
  } else {
    outL = ul + (origL - dl);
  }
  outL = Math.max(0, Math.min(1, outL));

  const [nr, ng, nb] = hslToRgb(outH, outS, outL);
  return rgbToHex(nr, ng, nb);
}

// ─── Classifier seeds ────────────────────────────────────
const SKIN_SEEDS_RGB = [
  [229, 174, 128],
  [251, 178, 121],
  [195, 145, 105],
  [249, 176, 118],
  [252, 194, 148],
  [248, 173, 122],
  [241, 176, 134],
  [208, 128, 90],
];
const EYE_WHITE_SEEDS_RGB = [
  [229, 216, 184],
  [244, 246, 241],
  [253, 249, 248],
  [255, 246, 229],
];

function rgbDist(a, b) {
  const rmean = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0],
    dg = a[1] - b[1],
    db = a[2] - b[2];
  return Math.sqrt((2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db);
}
function nearestDist(rgb, seeds) {
  let best = Infinity;
  for (let i = 0; i < seeds.length; i++) {
    const d = rgbDist(rgb, seeds[i]);
    if (d < best) best = d;
  }
  return best;
}

// Part-aware classifier — uses the run's part assignment when
// available (IDLE_PARTS, WALK_FRAME_PARTS) since the artist
// organized pixels into anatomical parts. Falls back to frame-Y
// zones for ALL_FRAMES which has no part info.
//
// Part assignments are authoritative for IDLE_PARTS / WALK:
//   legs  → boots (sy<2) + pants
//   head  → eye/sclera/skin/hair sub-zones by Y + seed match
//   torso / bArm / fArm → shirt + skin (arms) + belt (warm-brown
//                          low pixel) + accent (gun, sat<0.08)
//
// For ALL_FRAMES, the boundary at sy=5 was extended to sy=5.5 so
// the artist's waistband row gets pants (was bleeding into shirt).
// Belt detection by hue handles dark warm pixels at sy 5.5-6.5.
function classifyCat(frameH, sy, sx, rgb, hue, sat, l, partHint) {
  // ─── Part-aware fast path ───────────────────────────────
  if (partHint === 'legs') {
    if (sy < 2.0) return 'b';
    return 'p';
  }
  if (partHint === 'head') {
    if (nearestDist(rgb, EYE_WHITE_SEEDS_RGB) < 30) return 'w';
    if (l < 0.1 && sat < 0.6 && sy >= 14.5 && sy <= 16.5) return 'e';
    if (nearestDist(rgb, SKIN_SEEDS_RGB) < 130) return 's';
    return 'h';
  }
  if (partHint === 'torso' || partHint === 'bArm' || partHint === 'fArm') {
    if (nearestDist(rgb, SKIN_SEEDS_RGB) < 80) return 's';
    if (sat < 0.08) return 'a';
    // Shirt is navy in the source art (hue ~0.55-0.70). Anything
    // NOT in the navy hue band is a transition detail — either belt
    // (low sy) or arm-tuck / muscle shadow / skin shadow (higher sy).
    // We detect navy positively rather than warm-brown negatively,
    // which catches mid-tone warm shadows the old narrow-l rule
    // missed (e.g. #875530 at l=0.36, #7f6451 at l=0.41).
    const isNavyHue = hue >= 0.5 && hue <= 0.75;
    if (!isNavyHue && l < 0.55) {
      return sy <= 6.5 ? 'p' : 's';
    }
    return 't';
  }

  // ─── Fallback for ALL_FRAMES (no part info) ─────────────
  if (sy < 2.0) return 'b';
  // Extended pants zone (sy<5.5) — catches the waistband row
  if (sy < 5.5) {
    if (nearestDist(rgb, SKIN_SEEDS_RGB) < 40) return 's';
    return 'p';
  }
  // Belt transition: warm-brown pixels at sy 5.5-6.5 → pants
  if (sy <= 6.5 && hue > 0.02 && hue < 0.13 && sat > 0.3 && l < 0.3) return 'p';

  const topD = frameH - 1 - sy;
  if (topD <= 7) {
    if (nearestDist(rgb, EYE_WHITE_SEEDS_RGB) < 30) return 'w';
    if (topD >= 4) {
      if (l < 0.1 && sat < 0.6) return 'e';
      if (nearestDist(rgb, SKIN_SEEDS_RGB) < 130) return 's';
      return 'h';
    }
    if (nearestDist(rgb, SKIN_SEEDS_RGB) < 60) return 's';
    return 'h';
  }
  if (nearestDist(rgb, SKIN_SEEDS_RGB) < 80) return 's';
  if (sat < 0.08) return 'a';
  // Same inversion as part-aware torso: shirt is navy; everything
  // else in the middle zone is shadow/belt/transition.
  const isNavyHue = hue >= 0.5 && hue <= 0.75;
  if (!isNavyHue && l < 0.55) {
    return sy <= 6.5 ? 'p' : 's';
  }
  return 't';
}

// ─── Init pass ────────────────────────────────────────────
// Each run gets _h/_s/_l (original HSL), _sx/_sy (sprite coords),
// _fh (frame height), _c (category code), _part (part name when
// available — primary classification cue for part-organized data).
// Also computes _headCenter / _headTop on each walk/all frame so
// hair extras (long drape) can attach in flat mode.
export function classifyAllRuns() {
  function processRun(run, sx, sy, fh, partHint) {
    const rgb = hexToRgb(run.c);
    const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    run._h = hsl[0];
    run._s = hsl[1];
    run._l = hsl[2];
    run._sy = sy;
    run._sx = sx;
    run._fh = fh;
    run._part = partHint || null;
    run._c = classifyCat(fh, sy, sx, rgb, hsl[0], hsl[1], hsl[2], partHint);
  }
  // IDLE_PARTS — 22-tall reference; pivotSprite gives sprite anchor
  if (typeof IDLE_PARTS !== 'undefined') {
    const IDLE_H = 22;
    for (const name in IDLE_PARTS) {
      const part = IDLE_PARTS[name];
      if (!part || !part.runs) continue;
      const px = (part.pivotSprite && part.pivotSprite[0]) || 0;
      const py = (part.pivotSprite && part.pivotSprite[1]) || 0;
      for (const run of part.runs) processRun(run, px + run.x, py + run.y, IDLE_H, name);
    }
  }
  // ALL_FRAMES — no part info, frame size carries height
  if (typeof ALL_FRAMES !== 'undefined') {
    for (const anim in ALL_FRAMES) {
      const frames = ALL_FRAMES[anim];
      if (!frames || !frames.length) continue;
      for (const frame of frames) {
        const ax = frame.anchorX || 0;
        const fh = (frame.size && frame.size[1]) || 22;
        for (const run of frame.runs) processRun(run, run.x - ax, run.y, fh, null);
        computeHeadAnchor(frame, frame.runs);
      }
    }
  }
}

// For ALL_FRAMES + WALK_FRAME_PARTS — find where the head sits in
// sprite-local space so hair extras (long drape)
// can attach properly even in flat / walk mode.
// Computes:
//   _headCenter: average sx of TOPMOST hair pixels (above-the-head anchor)
//   _headTop:    highest sy of any hair pixel
//   _headBottom: lowest sy of any hair pixel (== head-pivot equivalent
//                used by HAIR_EXTRAS — extras' y values are relative
//                to this, matching the rigged-mode headPivot anchor)
function computeHeadAnchor(frame, runs, anchorXOffset) {
  const xOff = anchorXOffset != null ? anchorXOffset : frame.anchorX || 0;
  let topSy = -Infinity;
  let bottomSy = Infinity;
  let topPixSxSum = 0,
    topPixSxCount = 0;
  for (const r of runs) {
    if (r._c !== 'h') continue;
    const sx = r._sx != null ? r._sx : r.x - xOff;
    const sy = r._sy != null ? r._sy : r.y;
    if (sy > topSy) {
      topSy = sy;
      topPixSxSum = sx;
      topPixSxCount = 1;
    } else if (sy === topSy) {
      topPixSxSum += sx;
      topPixSxCount++;
    }
    if (sy < bottomSy) bottomSy = sy;
  }
  if (topPixSxCount === 0) {
    frame._headCenter = null;
    frame._headTop = null;
    frame._headBottom = null;
  } else {
    frame._headCenter = topPixSxSum / topPixSxCount;
    frame._headTop = topSy;
    frame._headBottom = bottomSy;
  }
}

// ─── Texture engine ───────────────────────────────────────
function applyTexture(color, texture, sx, sy) {
  if (!texture || texture === 'solid') return color;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  if (texture === 'stripes') {
    return iy % 2 === 0 ? shiftLightness(color, -0.12) : color;
  }
  if (texture === 'speckle') {
    const hash = ((ix * 73856093) ^ (iy * 19349663)) & 0xff;
    if (hash < 64) return shiftLightness(color, -0.16);
    if (hash > 230) return shiftLightness(color, 0.08);
    return color;
  }
  if (texture === 'plaid') {
    return (ix & 1) ^ (iy & 1) ? shiftLightness(color, -0.1) : color;
  }
  return color;
}

// ─── Hair-style mask + scalp fill ─────────────────────────
// The artist (me) didn't draw scalp pixels beneath the hair — hair
// sits directly where the skull would be. So when a style drops a
// hair pixel we have to synthesize a scalp-skin pixel in its place,
// otherwise we get gaping holes. scalpSkinColor() does that with
// subtle position-based shading (top brighter, sides darker) so the
// bald head reads as a real 3D skull, not a flat patch.
function scalpSkinColor(sx, sy, fh, originalRunL) {
  const topD = fh - 1 - sy;
  // Use the original hair pixel's lightness as a subtle hint so
  // shading variation tracks the artist's silhouette, but anchor
  // the overall range to a skin-appropriate band (0.40 - 0.66).
  let scalpL;
  if (topD <= 1)
    scalpL = 0.62; // top of skull — highlight
  else if (topD <= 4)
    scalpL = 0.52; // mid scalp
  else scalpL = 0.44; // side / shadow
  // Nudge slightly by original lightness to keep texture
  if (originalRunL != null) scalpL += (originalRunL - 0.2) * 0.15;
  scalpL = Math.max(0.35, Math.min(0.72, scalpL));
  return applyPaletteShift('s', 0.07, 0.42, scalpL, userPalette.skin.base);
}

// Returns either the recolored hair color, a scalp-skin color, or
// null. Null is used by 'long' for extras that opt out per-pixel;
// for the four mask styles we ALWAYS return a color (either hair
// or scalp) so the body never gets see-through patches.
function applyHairStyle(color, sx, sy, fh, origL) {
  const style = userPalette.hair.style;
  if (style === 'default') return color;
  const topD = fh - 1 - sy;

  if (style === 'bald') {
    return scalpSkinColor(sx, sy, fh, origL);
  }
  if (style === 'buzzcut') {
    // Keep top 4 rows of hair (the close-crop cap).
    if (topD <= 3) return shiftLightness(color, -0.06);
    return scalpSkinColor(sx, sy, fh, origL);
  }
  return color;
}

// ─── Hair extras — additional pixels appended at draw time ──
// Coords are relative to the HEAD TOP (highest hair pixel). Positive
// y = above the hair; negative y = down the side/back. This works
// consistently for rigged idle (head top = headPivot.y + 7), walk
// mode (frame._headTop + bob), and flat mode (frame._headTop).
// Each: { x: head-local-x, y: head-top-relative-y, l: lightness 0-1 }.
const HAIR_EXTRAS = {};

// Draw extras at the head's position. In rigged mode the caller
// passes the resolved headPivot world coords. In flat/walk mode
// the caller passes the frame's head center sprite coords.
export function drawHairExtras(headX, headY, p) {
  const style = userPalette.hair.style;
  const extras = HAIR_EXTRAS[style];
  if (!extras || extras.length === 0) return;
  const z = p.zoom;
  ctx.save();
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  ctx.scale(facing, 1);
  for (const ex of extras) {
    const lx = headX + ex.x;
    const ly = headY + ex.y;
    const col = applyPaletteShift('h', 0.07, 0.6, ex.l, userPalette.hair.base);
    const sx = Math.floor(lx * z);
    const sy = Math.floor(-(ly + 1) * z);
    ctx.fillStyle = col;
    ctx.fillRect(sx, sy, Math.ceil(z), Math.ceil(z));
  }
  ctx.restore();
}

// ─── Core recolor ─────────────────────────────────────────
export function recolor(run) {
  const cat = run._c;
  if (!cat) return run.c;
  // No-eyes option (suit helmet): render eye pixels as a flat face tone so no eye
  // shows (luminance-shifting would keep the dark pupil). Guarded; default unchanged.
  if ((cat === 'e' || cat === 'w') && userPalette.eye && userPalette.eye.hidden) {
    return userPalette.skin.base;
  }
  if (cat === 'w') return run.c; // sclera stays at reference
  if (cat === 'a') return run.c; // accent (gun/metal) stays at reference

  let target;
  switch (cat) {
    case 'e':
      target = userPalette.eye.base;
      break;
    case 's':
      // Suit option: remap skin into a clean material ramp by luminance — but ONLY
      // off the head (hands/forearms -> gloves). Head skin stays real so the face
      // reads normally when the helmet element is removed. Guarded; default unchanged.
      // (head/face runs are authored and carry _noMask; gate on that so the face
      // stays real skin while hands/forearms become gloves)
      if (userPalette.skin.ramp && !run._noMask) {
        const rmp = userPalette.skin.ramp;
        const t = Math.max(0, Math.min(1, (run._l - 0.45) / 0.34));
        return rmp[Math.round(t * (rmp.length - 1))];
      }
      target = userPalette.skin.base;
      break;
    case 'h':
      target = userPalette.hair.base;
      break;
    case 't':
      target = userPalette.shirt.base;
      break;
    case 'p':
      target = userPalette.pants.base;
      break;
    case 'b':
      target = userPalette.shoes.base;
      break;
    default:
      return run.c;
  }

  const shifted = applyPaletteShift(cat, run._h, run._s, run._l, target);

  if (cat === 'h') {
    // Skip the legacy mask for authored head runs — those are
    // already pre-filtered to the active style.
    if (run._noMask) return shifted;
    return applyHairStyle(shifted, run._sx, run._sy, run._fh, run._l);
  }
  if (cat === 't') return applyTexture(shifted, userPalette.shirt.texture, run._sx, run._sy);
  if (cat === 'p') return applyTexture(shifted, userPalette.pants.texture, run._sx, run._sy);
  if (cat === 'b') return applyTexture(shifted, userPalette.shoes.texture, run._sx, run._sy);
  return shifted;
}

// ═════════════════════════════════════════════════════════
// AUTHORED HEAD ASSEMBLY (round 3)
//
// The RIGGED sprite gets actual pixel-art hair styles, not
// classifier masks. HEAD_BASE_FACE + HEAD_BASE_SCALP form the
// bald skull (face skin + eye + synthesized scalp at every
// position the original art had hair). Each style in
// HAIR_STYLES is an authored pixel pattern drawn on top.
//
// At init, buildHeadPartsByStyle() assembles a pre-classified
// run array per style. drawHeadAssembled() picks the active
// style and draws it through the standard recolor() pipeline,
// so user palette shifts (skin / hair colors) apply normally.
//
// Scope: rigged idle / aim / shoot. Walk and flat reference
// continue with mask-based filtering + scalp synthesis from
// the previous round.
// ═════════════════════════════════════════════════════════
export const HEAD_BASE_FACE = [
  { y: 0, x: -1.5, w: 1, c: '#f5c390', k: 's' },
  { y: 0, x: -0.5, w: 1, c: '#f7b47d', k: 's' },
  { y: 0, x: 0.5, w: 1, c: '#f8b37c', k: 's' },
  { y: 0, x: 1.5, w: 1, c: '#f9b07d', k: 's' },
  { y: 0, x: 2.5, w: 1, c: '#fcb17a', k: 's' },
  { y: 1, x: -2.5, w: 1, c: '#f1b086', k: 's' },
  { y: 1, x: 0.5, w: 1, c: '#fff6e5', k: 'w' },
  { y: 1, x: 1.5, w: 1, c: '#190600', k: 'e' },
  { y: 1, x: 2.5, w: 1, c: '#f6ba7b', k: 's' },
  { y: 2, x: -2.5, w: 1, c: '#f9b177', k: 's' },
  { y: 2, x: 0.5, w: 1, c: '#fcf8f5', k: 'w' },
  { y: 2, x: 1.5, w: 1, c: '#060807', k: 'e' },
  { y: 2, x: 2.5, w: 1, c: '#feb887', k: 's' },
  { y: 3, x: 0.5, w: 1, c: '#fbae76', k: 's' },
  { y: 3, x: 1.5, w: 1, c: '#f8b173', k: 's' },
  { y: 3, x: 2.5, w: 1, c: '#f9b27a', k: 's' },
];
// HEAD_BASE_SKULL — the underlying head shape. Stands on its own
// as a complete silhouette: solid skull dome at y=4-7, brow-level
// back fill on the left at y=3, and skin fill between cheek and
// eye at y=1-2. Classified as 's' so it recolors with the user's
// skin palette. Light from upper-right (right side brighter,
// left side darker).
export const HEAD_BASE_SCALP = [
  // ─── Back of head brow band (no behind-the-ear bump) ──
  { y: 3, x: -2.5, w: 1, c: '#d89259', k: 's' },
  { y: 3, x: -1.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 3, x: -0.5, w: 1, c: '#f0b585', k: 's' },

  // ─── Cheek-to-eye fill — skin between cheek and eye ────
  { y: 1, x: -1.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 1, x: -0.5, w: 1, c: '#f0b585', k: 's' },
  { y: 2, x: -1.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 2, x: -0.5, w: 1, c: '#f0b585', k: 's' },

  // ─── Skull dome — solid silhouette across full top ─────
  // y=4 (forehead/temple band)
  { y: 4, x: -2.5, w: 1, c: '#c98146', k: 's' },
  { y: 4, x: -1.5, w: 1, c: '#d89259', k: 's' },
  { y: 4, x: -0.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 4, x: 0.5, w: 1, c: '#f0b585', k: 's' },
  { y: 4, x: 1.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 4, x: 2.5, w: 1, c: '#e5a36d', k: 's' },
  // y=5 (upper skull)
  { y: 5, x: -2.5, w: 1, c: '#d89259', k: 's' },
  { y: 5, x: -1.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 5, x: -0.5, w: 1, c: '#f0b585', k: 's' },
  { y: 5, x: 0.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 5, x: 1.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 5, x: 2.5, w: 1, c: '#f0b585', k: 's' },
  // y=6 (top sides)
  { y: 6, x: -2.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 6, x: -1.5, w: 1, c: '#f0b585', k: 's' },
  { y: 6, x: -0.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 6, x: 0.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 6, x: 1.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 6, x: 2.5, w: 1, c: '#f0b585', k: 's' },
];
// Hair palette tier reference (HSL-preserved through user palette):
//   #14140a (darkest)  #281a09 (dark)    #3a2410 (edge)
//   #4f3018 (mid)      #623820 (body)    #7a4628 (highlight)
//   #985832 (peak)
// Each style is authored as final pixel art for this character.
export const HAIR_STYLES = {
  // DEFAULT — tousled short with sweeping fringe + left-side back.
  // Volume on top, gentle asymmetry. The character's natural look.
  default: [
    // y=6 — top (was y=8 flick + y=7 crown; both removed to match
    // the shorter scalp). This is now the topmost hair row.
    { y: 6, x: -2.5, w: 1, c: '#281a09' },
    { y: 6, x: -1.5, w: 1, c: '#3a2410' },
    { y: 6, x: -0.5, w: 1, c: '#4f3018' },
    { y: 6, x: 0.5, w: 1, c: '#623820' },
    { y: 6, x: 1.5, w: 1, c: '#7a4628' },
    { y: 6, x: 2.5, w: 1, c: '#623820' },
    { y: 6, x: 3.5, w: 1, c: '#3a2410' },
    // y=5 — max width
    { y: 5, x: -3.5, w: 1, c: '#281a09' },
    { y: 5, x: -2.5, w: 1, c: '#3a2410' },
    { y: 5, x: -1.5, w: 1, c: '#4f3018' },
    { y: 5, x: -0.5, w: 1, c: '#623820' },
    { y: 5, x: 0.5, w: 1, c: '#623820' },
    { y: 5, x: 1.5, w: 1, c: '#7a4628' },
    { y: 5, x: 2.5, w: 1, c: '#623820' },
    { y: 5, x: 3.5, w: 1, c: '#4f3018' },
    // y=4 — temple/brow band
    { y: 4, x: -3.5, w: 1, c: '#14140a' },
    { y: 4, x: -2.5, w: 1, c: '#281a09' },
    { y: 4, x: -1.5, w: 1, c: '#3a2410' },
    { y: 4, x: -0.5, w: 1, c: '#4f3018' },
    { y: 4, x: 0.5, w: 1, c: '#623820' },
    { y: 4, x: 1.5, w: 1, c: '#7a4628' },
    // y=3 — back hairline + front fringe over brow
    { y: 3, x: -3.5, w: 1, c: '#281a09' },
    { y: 3, x: -2.5, w: 1, c: '#281a09' },
    { y: 3, x: -1.5, w: 1, c: '#3a2410' },
    { y: 3, x: 0.5, w: 1, c: '#281a09' },
    // y=2 — sideburn shadow
    { y: 2, x: -2.5, w: 1, c: '#3a2410' },
  ],

  // BUZZCUT — clean military crop, squared hairline at brow.
  // Tight 4-row cap, scalp visible at sideburn positions.
  buzzcut: [
    // y=6 — top of skull (was y=7 crown + y=6 top; y=7 removed
    // to match the shorter scalp).
    { y: 6, x: -2.5, w: 1, c: '#281a09' },
    { y: 6, x: -1.5, w: 1, c: '#3a2410' },
    { y: 6, x: -0.5, w: 1, c: '#623820' },
    { y: 6, x: 0.5, w: 1, c: '#7a4628' },
    { y: 6, x: 1.5, w: 1, c: '#7a4628' },
    { y: 6, x: 2.5, w: 1, c: '#623820' },
    // y=5 — mid skull
    { y: 5, x: -2.5, w: 1, c: '#281a09' },
    { y: 5, x: -1.5, w: 1, c: '#3a2410' },
    { y: 5, x: -0.5, w: 1, c: '#623820' },
    { y: 5, x: 0.5, w: 1, c: '#623820' },
    { y: 5, x: 1.5, w: 1, c: '#7a4628' },
    { y: 5, x: 2.5, w: 1, c: '#623820' },
    // y=4 — squared hairline at brow
    { y: 4, x: -2.5, w: 1, c: '#14140a' },
    { y: 4, x: -1.5, w: 1, c: '#3a2410' },
    { y: 4, x: -0.5, w: 1, c: '#4f3018' },
    { y: 4, x: 0.5, w: 1, c: '#4f3018' },
    { y: 4, x: 1.5, w: 1, c: '#4f3018' },
    { y: 4, x: 2.5, w: 1, c: '#281a09' },
  ],

  // LONG — full top + cascade down both sides past the shoulders.
  // BALD — no hair. Synthesized scalp from HEAD_BASE_SCALP shows.
  bald: [],
};

// Pre-classify a run with explicit category override (skips the
// zone classifier — these runs are authored with known intent).
export function classifyAuthored(run, cat) {
  const rgb = hexToRgb(run.c);
  const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  run._h = hsl[0];
  run._s = hsl[1];
  run._l = hsl[2];
  run._sx = 3.5 + run.x; // head pivot sx
  run._sy = 14 + run.y; // head pivot sy
  run._fh = 22;
  run._c = cat;
  run._noMask = true; // tell recolor to skip applyHairStyle
}

// Build a pre-classified head part for each style.
// HEAD_PARTS_BY_STYLE[style] = { runs: [...], pivotSprite: [3.5, 14] }
