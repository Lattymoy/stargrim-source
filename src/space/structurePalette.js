// ─────────────────────────────────────────────────────────────
// STRUCTURE PALETTE — the MANUFACTURED colours a building resolves to.
//
// Buildings are built, not weathered, so unlike props they do NOT take the
// planet's rock ramp. They carry their own fixed schemes: a steel hull, lit
// trim, a faction accent, and emissive windows. Same INDEX contract as the prop
// atlas (R = SLOT, G = shade step), so the bake and the tuner resolve identically
// — only the table differs.
//
//   SLOT.DARK   recesses, seams, plinth, vents
//   SLOT.MID    hull panel (the bulk of the surface)
//   SLOT.LIGHT  lit trim, the comms mast
//   SLOT.ACCENT the faction stripe — the colour that brands the building
//   SLOT.EMIT   windows, light strips, the beacon — self-lit, ignores the sun
//
// A scheme is a small set of base colours; the [slot][step] table is derived so
// each slot uses a coherent slice of tone. Schemes give a field of buildings
// variety without any of them ever being "the wrong colour" for their world —
// because their colour is theirs, not the world's.
// ─────────────────────────────────────────────────────────────

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const clamp = (c) => Math.max(0, Math.min(255, Math.round(c)));
const scale = (c, k) => [clamp(c[0] * k), clamp(c[1] * k), clamp(c[2] * k)];

/** Base colours for a scheme. hull is 6 steps dark→light; accent and emit are
 *  single base tones the table shades around. */
const SCHEMES = {
  // Cool graphite hull, amber-lit windows (ties to the game's amber signature),
  // hazard-orange faction stripe. The default outpost look.
  graphite: {
    hull: ['#14171d', '#20242c', '#313741', '#474e5b', '#697283', '#98a2b4'],
    accent: '#ff7a2a',
    emit: '#ffbe5a',
  },
  // Pale ceramic/bone hull, cyan-lit windows, deep-blue accent — a cleaner,
  // civilian read.
  bone: {
    hull: ['#20211f', '#34352f', '#4d4e46', '#6f7066', '#9a9b8e', '#cdcebe'],
    accent: '#2f6bd8',
    emit: '#66e0f0',
  },
  // Dark iron hull, ember-red glow, rust accent — an industrial / hostile read.
  ironclad: {
    hull: ['#161213', '#241d1e', '#38302f', '#524744', '#786864', '#a89890'],
    accent: '#c85030',
    emit: '#ff6a48',
  },
};

/** Build the 5×6 [slot][step] → [r,g,b] table for a scheme. */
export function structurePalette(name = 'graphite') {
  const sc = SCHEMES[name] || SCHEMES.graphite;
  const H = sc.hull.map(hex);
  const A = hex(sc.accent);
  const E = hex(sc.emit);
  return [
    // DARK — recesses / plinth / seams: the low end of the hull ramp
    [H[0], H[0], H[1], H[1], H[2], H[2]],
    // MID — hull panel: spans the middle of the ramp
    [H[1], H[2], H[3], H[3], H[4], H[4]],
    // LIGHT — lit trim / mast: the high end, topping just under emissive
    [H[2], H[3], H[4], H[4], H[5], scale(H[5], 1.12)],
    // ACCENT — faction stripe, shaded across its own range
    [scale(A, 0.5), scale(A, 0.68), scale(A, 0.85), A, scale(A, 1.14), scale(A, 1.28)],
    // EMIT — self-lit windows/beacon: always brighter than everything else
    [scale(E, 0.85), E, scale(E, 1.12), scale(E, 1.24), scale(E, 1.38), [255, 248, 224]],
  ];
}

/** Scheme ids, for a tuner or a placement roll. */
export const STRUCTURE_SCHEMES = Object.keys(SCHEMES);
