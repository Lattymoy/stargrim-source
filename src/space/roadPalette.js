// -------------------------------------------------------------
// ROAD PALETTE -- the surface materials a road resolves to.
//
// A road is PART OF THE SURFACE: the ground is paved where the road runs, it is
// not an object laid on top. Its materials are the paving, its edge, a gravel
// shoulder that blends the paving back into the ground, and the dirt a road fades
// to at an untended end. Same INDEX contract as the other bakes (R = slot,
// G = shade step) so it rides the same oblique sprite pipeline.
//
// SURFACE-INTEGRATION NOTE: at integration the SHOULDER and DIRT tones should
// blend toward the planet's own ground ramp (a dirt track is local dirt), while
// the PAVED/EDGE stay manufactured. For now the tuner uses fixed schemes.
// -------------------------------------------------------------

/** Road material slots. Kept 0..4 so the bake's R channel maps cleanly. */
export const ROAD_SLOT = {
  PAVED: 0, // the driving surface
  EDGE: 1, // paving edge / expansion seams (dark)
  SHOULDER: 2, // gravel verge that slopes the paving back into the ground
  DIRT: 3, // what a road fades to at an untended end
  LINE: 4, // optional lane / centre marking (unused by default)
};

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

const SCHEMES = {
  // Dark asphalt paving, a darker seam edge, a gravel-brown shoulder, and warm
  // dirt at the fade ends.
  asphalt: {
    paved: ['#202227', '#272a30', '#31353c', '#3d424a', '#4c525c', '#5e6570'],
    edge: ['#141518', '#191b1f', '#202329', '#2a2d33', '#363a41', '#444a52'],
    shoulder: ['#2a2620', '#37322a', '#474035', '#5a5142', '#706550', '#8a7d64'],
    dirt: ['#241a12', '#33261a', '#473521', '#5e472c', '#78603e', '#977a52'],
    line: ['#8a8574', '#a8a390', '#c6c2ae', '#d8d4c0', '#e6e2ce', '#f0ecd8'],
  },
  // Pale concrete paving with a rust-red dirt -- a drier, older-world read.
  concrete: {
    paved: ['#33322e', '#403f39', '#514f47', '#666358', '#82806f', '#a3a08b'],
    edge: ['#201f1c', '#2a2925', '#37352f', '#47443c', '#5c584d', '#736e60'],
    shoulder: ['#2e231a', '#3e2f22', '#523f2c', '#6a5238', '#866846', '#a8855c'],
    dirt: ['#2a160e', '#3e2114', '#56301c', '#724328', '#945838', '#b8744c'],
    line: ['#8a8574', '#a8a390', '#c6c2ae', '#d8d4c0', '#e6e2ce', '#f0ecd8'],
  },
};

/** Build the 5x6 [slot][step] -> [r,g,b] table for a scheme. */
export function roadPalette(name = 'asphalt') {
  const sc = SCHEMES[name] || SCHEMES.asphalt;
  return [sc.paved, sc.edge, sc.shoulder, sc.dirt, sc.line].map((row) => row.map(hex));
}

/** Scheme ids, for a tuner or a placement roll. */
export const ROAD_SCHEMES = Object.keys(SCHEMES);
