// ─────────────────────────────────────────────────────────────────
// Ship Palette - semantic tone ladders for the procedural ship.
//
// Sibling of src/sprite/palette.js (the body palette). Same rules:
//   - Every color a ship pixel can take is enumerated here. No ad-hoc
//     hex literals in module/shading code.
//   - Each material (hull/accent/glass/glow) is a 6-stop ramp from
//     deep shadow to highlight. Modules reference ramp POSITIONS via
//     the T index constants, never raw colors.
//   - Tones share a value curve so ramp swaps stay coherent.
//
// Tone-ramp convention (low -> high index = dark -> light):
//   0 deep      : panel seams, recesses, cast shadow
//   1 shadow     : back-lit / outer-edge falloff
//   2 midShadow  : transition columns
//   3 base       : the material's mid-tone (most pixels)
//   4 light      : top-lit planes (dorsal ridge, leading edges)
//   5 rim        : brightest accent (spine glint, edge catch)
//
// Glass and glow ramps follow the same 6-stop shape but lean their
// value curve differently: glass is dark with a single hot glint at
// rim; glow is bright across the top half (it emits, not reflects).
// ─────────────────────────────────────────────────────────────────

/**
 * Validate + clone a 6-stop ramp.
 * @param {string[]} hexes dark->light, length 6
 * @returns {string[]}
 */
function ramp(hexes) {
  if (hexes.length !== 6) {
    throw new Error(`ramp expects 6 hex strings, got ${hexes.length}`);
  }
  return hexes.slice();
}

// ─── Hull ramps ──────────────────────────────────────────────────
// The ship body. Cool metals read as military; warm reads as rust /
// civilian. Each is a coherent material from crevice to edge-catch.
export const HULL_RAMPS = {
  gunmetal: ramp(['#0c0f14', '#1b2230', '#2c3648', '#3f4d66', '#5a6b88', '#8092b0']),
  steelGrey: ramp(['#101216', '#22262e', '#363c46', '#4c5460', '#69727f', '#8e96a2']),
  sandTan: ramp(['#241a10', '#42301c', '#64492c', '#8a6940', '#b08e5e', '#d4b885']),
  crimson: ramp(['#1c0608', '#3a0e12', '#5e181e', '#86262c', '#b03c40', '#d85e5e']),
  voidBlack: ramp(['#060708', '#101319', '#1c222c', '#2c3440', '#414c5c', '#5e6a7e']),
  ivory: ramp(['#3a3630', '#5e574c', '#857c6c', '#aaa190', '#cdc5b4', '#ece6d8']),
};

// ─── Accent ramps ────────────────────────────────────────────────
// Trim, stripes, wing tips, panel highlights. Reads as paint over
// the hull metal, so saturation runs hotter than the hull ramps.
export const ACCENT_RAMPS = {
  ion: ramp(['#082030', '#0e3650', '#155078', '#2070a0', '#3a96c8', '#62c0e8']),
  ember: ramp(['#2a0c02', '#4e1c06', '#7a300c', '#a84e16', '#d47a26', '#f0a840']),
  toxic: ramp(['#0a2208', '#163a10', '#245c18', '#3a8424', '#5cae3a', '#8ad860']),
  magenta: ramp(['#240824', '#421042', '#6a1c68', '#962a90', '#c248b6', '#e87ad8']),
  bone: ramp(['#2c2820', '#4a4438', '#6e6552', '#948872', '#bcae94', '#e4d6ba']),
};

// ─── Glass ramps (cockpit canopy) ────────────────────────────────
// Tinted glass: dark across most of the ramp with one hot glint at
// rim. Used as: frame=deep, glass body=shadow/midShadow, glint=rim.
export const GLASS_RAMPS = {
  teal: ramp(['#04181c', '#082c30', '#0e4248', '#185c60', '#2a8084', '#6ad0d0']),
  amber: ramp(['#1c1004', '#34200a', '#503414', '#744e1e', '#a07832', '#f0c060']),
  rose: ramp(['#1c0810', '#34101e', '#501830', '#742848', '#a04068', '#f08aa8']),
  smoke: ramp(['#0a0c10', '#161a22', '#242a36', '#363e4e', '#525c70', '#9aa6bc']),
};

// ─── Glow ramps (engine plume + thruster core) ───────────────────
// Emissive: bright across the upper half. Index 0/1 are the cool
// outer halo; 4/5 are the white-hot core. Modules layer 1->5 from
// plume edge to nozzle throat.
export const GLOW_RAMPS = {
  ionBlue: ramp(['#0a1c3a', '#103a72', '#1c64b0', '#3a9ae0', '#7cdcf8', '#dff0ff']),
  plasma: ramp(['#1c0838', '#3a1070', '#6420b0', '#9a48e0', '#c486f0', '#f0dcff']),
  fusion: ramp(['#3a1402', '#702808', '#b04c10', '#e08020', '#f0b850', '#fff0c0']),
  vapor: ramp(['#06241c', '#0c4838', '#147060', '#28a088', '#5cd0b0', '#d8fff0']),
  emerald: ramp(['#06280f', '#0c5020', '#188038', '#30b858', '#7ce890', '#dfffe8']),
  ember: ramp(['#2a0c02', '#5e1c06', '#9a3c0c', '#d46a18', '#f0a838', '#fff0c0']),
  violet: ramp(['#1a0838', '#341070', '#5a20b0', '#8a44e4', '#b884f4', '#ecdcff']),
  gold: ramp(['#2a1c02', '#544006', '#8a6c10', '#c0a020', '#e8d050', '#fff8d0']),
  inferno: ramp(['#2a0604', '#5e0e0a', '#9a1c14', '#d43824', '#f06a48', '#ffc0a0']),
};

// ─── Semantic ramp indices ───────────────────────────────────────
export const T = {
  DEEP: 0,
  SHADOW: 1,
  MID_SHADOW: 2,
  BASE: 3,
  LIGHT: 4,
  RIM: 5,
};

/**
 * Assemble a ship palette from named ramp keys.
 * @param {object} [opts]
 * @param {string} [opts.hull]   HULL_RAMPS key   (default 'gunmetal')
 * @param {string} [opts.accent] ACCENT_RAMPS key (default 'ion')
 * @param {string} [opts.glass]  GLASS_RAMPS key  (default 'teal')
 * @param {string} [opts.glow]   GLOW_RAMPS key   (default 'ionBlue')
 * @returns {{hull:string[], accent:string[], glass:string[], glow:string[]}}
 */
export function makeShipPalette(opts = {}) {
  const hullKey = opts.hull ?? 'gunmetal';
  const accentKey = opts.accent ?? 'ion';
  const glassKey = opts.glass ?? 'teal';
  const glowKey = opts.glow ?? 'ionBlue';

  const hull = HULL_RAMPS[hullKey];
  const accent = ACCENT_RAMPS[accentKey];
  const glass = GLASS_RAMPS[glassKey];
  const glow = GLOW_RAMPS[glowKey];

  if (!hull) throw new Error(`unknown hull ramp: ${hullKey}`);
  if (!accent) throw new Error(`unknown accent ramp: ${accentKey}`);
  if (!glass) throw new Error(`unknown glass ramp: ${glassKey}`);
  if (!glow) throw new Error(`unknown glow ramp: ${glowKey}`);

  return { hull, accent, glass, glow };
}
