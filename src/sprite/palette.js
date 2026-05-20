// ─────────────────────────────────────────────────────────────────
// Palette — semantic tone ladders for the procedural base body.
//
// Design principles:
//   - Every color a pixel can take is enumerated here. No ad-hoc
//     hex literals in shading/detail code.
//   - Each region (skin/eye/mouth/brief) is a ramp from deep shadow
//     to highlight. Code references positions on the ramp, not colors.
//   - Tones derive from a single base hue + lightness curve, so palette
//     swaps (different skin tones, brief colors) stay coherent.
//   - Hand-tuned to match the reference sprite's saturation feel
//     (warm peach skin, dark cool deep shadows) while being a
//     SUPERSET — more tones than the 14-color locked palette so the
//     procedural pass has room for soft transitions.
//
// Tone-ramp convention (low → high index = dark → light):
//   0: deep        — interior crevices, mouth seam, deep shadow
//   1: shadow      — body shadow (back-lit side)
//   2: midShadow   — transition zone (cheek inner, neck under-jaw)
//   3: base        — natural mid-tone (most body pixels)
//   4: light       — front-lit (forehead, cheekbone, pec front)
//   5: rim         — bright highlight (nose ridge, top-of-shoulder)
//
// At 1× (9×22) most pixels use indices 1–4. Rim (5) only appears
// at higher resolutions or for special accent pixels.
// ─────────────────────────────────────────────────────────────────

/**
 * Build a tone ramp given a base hex color and a darkness/lightness curve.
 * Hand-curated so each ramp reads as a coherent material.
 * @param {string[]} hexes — six hex strings, dark→light
 * @returns {string[]} ramp indexed 0..5
 */
function ramp(hexes) {
  if (hexes.length !== 6) {
    throw new Error(`ramp expects 6 hex strings, got ${hexes.length}`);
  }
  return hexes.slice();
}

// ─── Skin ramps ──────────────────────────────────────────────────
// Default ramp matches the reference's warm peach feel. Additional
// presets (paleNordic, oliveMediterranean, darkRichBrown, etc.) can
// be added later; the procedural pipeline doesn't care which ramp
// it receives as long as it has 6 entries.
export const SKIN_RAMPS = {
  warmPeach: ramp([
    '#3a1f10', // 0 deep — deepest crevice (under jaw, between fingers)
    '#6f3b22', // 1 shadow — body shadow, back-lit side
    '#a5613e', // 2 midShadow — transition (cheek shadow, neck)
    '#d28658', // 3 base — natural mid-tone (most pixels)
    '#ecaa78', // 4 light — front-lit (forehead, pec front)
    '#f8cc9c', // 5 rim — bright highlight (nose ridge, shoulder top)
  ]),
  paleNordic: ramp(['#4a2c1e', '#7e5236', '#b88160', '#e0b48a', '#f0d2b0', '#fae5d0']),
  oliveMediterranean: ramp(['#2e1a0c', '#5e3a1e', '#8e5e34', '#bf8a52', '#dab07b', '#eccda0']),
  darkRichBrown: ramp(['#1a0d05', '#3a200f', '#5e3a1c', '#7f5028', '#a06a3a', '#c08a5a']),
};

// ─── Eye ramps ───────────────────────────────────────────────────
// Sclera + iris/pupil. Iris color is the variable. Pupil is always
// near-black for readability at 1px.
export const EYE_RAMPS = {
  hazel: {
    sclera: '#f0e6d0',
    irisLight: '#9c7a4e',
    iris: '#6e4e2a',
    irisDark: '#3e2a14',
    pupil: '#0a0608',
    lash: '#1c100a', // upper eyelash if room
  },
  blue: {
    sclera: '#f0e6d0',
    irisLight: '#82a8c8',
    iris: '#4a7090',
    irisDark: '#2a4860',
    pupil: '#0a0608',
    lash: '#1c100a',
  },
  brown: {
    sclera: '#f0e6d0',
    irisLight: '#7a5028',
    iris: '#4a3018',
    irisDark: '#2a1c0e',
    pupil: '#0a0608',
    lash: '#1c100a',
  },
  green: {
    sclera: '#f0e6d0',
    irisLight: '#7eaa6a',
    iris: '#4a7044',
    irisDark: '#2c4628',
    pupil: '#0a0608',
    lash: '#1c100a',
  },
};

// ─── Mouth ramps ─────────────────────────────────────────────────
// Mouth has THREE materials at 1×: seam (shadow line), lip base, lip
// highlight. At higher resolutions teeth become possible.
export const MOUTH_RAMPS = {
  natural: {
    seam: '#5a2a18', // mouth-line shadow (deepest)
    lip: '#b06a48', // lip base (warmer than skin)
    lipLight: '#d68868', // lip highlight (top of upper lip)
  },
};

// ─── Brief ramps ─────────────────────────────────────────────────
// Default undergarment: charcoal briefs with subtle waistband
// highlight. Color/value can vary per character.
export const BRIEF_RAMPS = {
  charcoal: ramp([
    '#0e0e14', // 0 deep — deepest fabric crease
    '#1c1c24', // 1 shadow — shadow side of briefs
    '#2a2a36', // 2 midShadow — under hip curve
    '#3a3a48', // 3 base — main brief color
    '#4a4a5e', // 4 light — top of brief (front-lit)
    '#5e5e74', // 5 rim — waistband highlight strip
  ]),
  whiteCotton: ramp(['#4a4a52', '#74747e', '#9a9aa4', '#bcbcc4', '#d8d8de', '#eaeaef']),
  redTrunks: ramp(['#2a0808', '#5a1414', '#8a2424', '#b8362e', '#d44e3a', '#e8674a']),
};

// ─── Brow / eyebrow tone (single color, derived from hair) ───────
// Even though the BASE has no hair, brows give the face structure.
// Tone is a dark warm brown by default.
export const BROW_TONES = {
  darkBrown: '#3a1a08',
  lightBrown: '#74421e',
  black: '#1a0a05',
  red: '#5a2a10',
  blond: '#94642a',
  ash: '#54462e',
};

// ─── Default palette assembly ────────────────────────────────────
/**
 * Build a complete palette by referencing ramp keys.
 * @returns {object} palette with skin / eye / mouth / brief / brow
 */
export function makePalette(opts = {}) {
  const skinKey = opts.skin ?? 'warmPeach';
  const eyeKey = opts.eye ?? 'hazel';
  const mouthKey = opts.mouth ?? 'natural';
  const briefKey = opts.brief ?? 'charcoal';
  const browKey = opts.brow ?? 'darkBrown';

  const skin = SKIN_RAMPS[skinKey];
  const eye = EYE_RAMPS[eyeKey];
  const mouth = MOUTH_RAMPS[mouthKey];
  const brief = BRIEF_RAMPS[briefKey];
  const brow = BROW_TONES[browKey];

  if (!skin) throw new Error(`unknown skin ramp: ${skinKey}`);
  if (!eye) throw new Error(`unknown eye ramp: ${eyeKey}`);
  if (!mouth) throw new Error(`unknown mouth ramp: ${mouthKey}`);
  if (!brief) throw new Error(`unknown brief ramp: ${briefKey}`);
  if (!brow) throw new Error(`unknown brow tone: ${browKey}`);

  return { skin, eye, mouth, brief, brow };
}

// ─── Constants for shading code ──────────────────────────────────
// Semantic indices into a 6-stop ramp.
export const T = {
  DEEP: 0,
  SHADOW: 1,
  MID_SHADOW: 2,
  BASE: 3,
  LIGHT: 4,
  RIM: 5,
};
