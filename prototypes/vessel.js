// vessel.js — the vessel-management model. One FIXED ship silhouette, drawn as a
// side-on cutaway (Fallout-Shelter floors inside a ship hull). The hull is a
// grid of cells masked per DECK; modules install into deck cells and corridors
// + lift shafts form the walkable graph the crew (figures) path along.
//
// The silhouette is deliberately DECOUPLED from the small orbiting vessel sprite
// (which is indistinguishable at that scale) — this is its own expansion-design
// language. One canonical hull to build into.
//
// SLICE 1 = the hull + the deck grid (this file's job today). Modules, lifts,
// and crew pathing land in the next slices.

export const COLS = 18; // grid columns, 0 = aft (left) .. 17 = nose (right)
export const DECKS = 5; // horizontal decks, 0 = top .. 4 = keel

// Per-deck column span [c0, c1] inclusive — the cutaway outline. Shaped as a
// ship: a short command bridge up top-forward, a long MAIN spine that reaches
// the nose, a tapered keel, the aft squared where the engines mount. Decks vary
// in length on purpose — that variation IS the expansion-design freedom.
export const DECK_SPAN = [
  [11, 15], // 0 BRIDGE — command tower, short + forward
  [3, 16], //  1 UPPER  — crew decks
  [1, 17], //  2 MAIN   — the spine, longest, reaches the nose tip
  [1, 16], //  3 LOWER  — crew decks
  [3, 14], //  4 KEEL   — belly / engineering
];
export const DECK_NAMES = ['BRIDGE', 'UPPER', 'MAIN', 'LOWER', 'KEEL'];

// the aft decks the engine nozzles hang off (the squared-off back)
export const ENGINE_DECKS = [2, 3];
// the deck whose forward cell is the sharp bow (the silhouette comes to a point)
export const NOSE_DECK = 2;

// is a cell inside the buildable hull?
export function inHull(col, deck) {
  if (deck < 0 || deck >= DECKS) return false;
  const s = DECK_SPAN[deck];
  return col >= s[0] && col <= s[1];
}

// the cell span [c0, c1] of a deck (or null if out of range)
export function deckSpan(deck) {
  return deck >= 0 && deck < DECKS ? DECK_SPAN[deck] : null;
}

// count of buildable cells in a deck
export function deckWidth(deck) {
  const s = deckSpan(deck);
  return s ? s[1] - s[0] + 1 : 0;
}

// The stepped hull silhouette as a closed list of [x, y] points, given the cell
// -> pixel edge mappers cx(col) (left edge of a column) and cy(deck) (top edge
// of a deck). Walks the right (nose) side top→bottom, across the keel, up the
// left (aft) side, and closes along the bridge roof. Width changes between decks
// fall out as the stair-stepped tiers of the cutaway.
export function hullOutline(cx, cy) {
  const pts = [];
  for (let d = 0; d < DECKS; d++) {
    const R = cx(DECK_SPAN[d][1] + 1);
    pts.push([R, cy(d)]);
    pts.push([R, cy(d + 1)]);
  }
  const last = DECK_SPAN[DECKS - 1];
  pts.push([cx(last[0]), cy(DECKS)]);
  for (let d = DECKS - 1; d >= 0; d--) {
    const L = cx(DECK_SPAN[d][0]);
    pts.push([L, cy(d + 1)]);
    pts.push([L, cy(d)]);
  }
  return pts; // closes back to the first point along the top of deck 0
}
