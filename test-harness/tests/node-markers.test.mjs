// NODE MARKER FORMAT contract. Run: node test-harness/tests/node-markers.test.mjs
//
// Mac, 2026-07-21: "All nodes will use the same format. Attack: Cyan, Extraction: Amber,
// Cavern: Green." The three surface nodes must draw from the SAME two primitives -- the
// shared drawEventRing on the ground and drawNodeBeacon in flight -- and differ only in
// the rgb passed in. This replaced three bespoke silhouettes (a smooth cyan column, a
// segmented amber survey mark with a grade field, a green downward chevron with a
// threshold arc). This is browser-only render code, so the contract is checked at source.
import { readFileSync } from 'fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const world = readFileSync(join(root, 'src', 'space', 'surfaceWorld.js'), 'utf8');
// slice 4a moved drawEventRing to surfaceCombat.js; the ring's CALL SITES and
// drawNodeBeacon stay over there, so the gate reads both sides
const combat = readFileSync(join(root, 'src', 'space', 'surfaceCombat.js'), 'utf8');
const strip = stripCode;
const w = strip(world);

const CYAN = '125,232,243';
const AMBER = '247,179,77';
const GREEN = '120,240,150';

const t = harness('node-markers');
const ok = t.ok;

// Count how many times each colour is passed to each shared primitive.
function ringCallsWith(rgb) {
  // drawEventRing(gctx, X, Y, R, { rgb: 'R,G,B', ... })
  const re = new RegExp(
    `drawEventRing\\([^)]*\\)?\\s*,\\s*\\{[^}]*rgb:\\s*'${rgb.replace(/,/g, ',')}'`,
    'gs',
  );
  return (w.match(re) || []).length;
}
function beaconCallsWith(rgb) {
  // drawNodeBeacon(x, y, 'R,G,B', pulse) -- only the call sites, not the definition
  const re = new RegExp(`drawNodeBeacon\\([^,]+,[^,]+,\\s*'${rgb}'`, 'g');
  return (w.match(re) || []).length;
}

ok('the two shared primitives both exist', () => {
  return /function drawEventRing\(/.test(strip(combat)) && /function drawNodeBeacon\(/.test(w);
});

// Each node draws the ground ring in its own colour.
ok('a fight draws the shared ring in CYAN', () => ringCallsWith(CYAN) >= 1);
ok('a seam draws the shared ring in AMBER', () => ringCallsWith(AMBER) >= 1);
ok('a cavern draws the shared ring in GREEN', () => ringCallsWith(GREEN) >= 1);

// Each node draws the flight beacon in its own colour, so all three show from altitude.
ok('a fight draws the shared beacon in CYAN', () => beaconCallsWith(CYAN) >= 1);
ok('a seam draws the shared beacon in AMBER', () => beaconCallsWith(AMBER) >= 1);
ok('a cavern draws the shared beacon in GREEN', () => beaconCallsWith(GREEN) >= 1);

// The colours are the ones Mac specified, and each is used by a node (not just defined).
ok('exactly the three specified colours mark nodes, no fourth', () => {
  // every rgb passed to drawNodeBeacon must be one of the three
  const used = [...w.matchAll(/drawNodeBeacon\([^,]+,[^,]+,\s*'([\d,]+)'/g)].map((m) => m[1]);
  if (!used.length) return false;
  return used.every((c) => c === CYAN || c === AMBER || c === GREEN);
});

// The removed ornaments must stay gone: no dashed ring, no grade-field tick loop, no
// segmented column. These are what "no inner details or dotted lines" forbids.
ok('no node ring is dashed (no dotted lines)', () => {
  // a dash option on any of the three node rings would reintroduce the amber contract.
  // The sealed arena wall is a separate call and never dashed, so a dash anywhere in the
  // three landmark rings is the regression. Check the three node ring calls specifically.
  // [[SurfaceView Arc]] V3.5 renamed the world's combat/frame state onto V; the law is unchanged, the spelling follows the code.
  const nodeRings = [...w.matchAll(/drawEventRing\(V\.gctx,\s*[zMD][^)]*\)?\s*,\s*\{([^}]*)\}/gs)].map(
    (m) => m[1],
  );
  return nodeRings.length >= 3 && nodeRings.every((opt) => !/dash/.test(opt));
});
ok('the grade-field tick loop is gone', () => {
  // it scattered ticks by golden angle inside the seam ring: i * 2.399
  return !/2\.399/.test(w);
});

// The cavern ring must NOT draw at the tiny hole radius. mouthRadius(M) is ~39u, a fifth
// of a fight's ring, so drawing the marker at it made the green ring a dot -- a different
// marker, not the same format at a different colour. It takes a legible waypoint radius
// (150 = the seam's) instead. This asserts the drawEventRing call for the cavern is NOT
// passed mouthRadius.
ok('the cavern ring uses a legible marker radius, not the hole radius', () => {
  // find the green ring call and check its radius argument
  // [[SurfaceView Arc]] V3.5 renamed the world's combat/frame state onto V; the law is unchanged, the spelling follows the code.
  const m = /drawEventRing\(V\.gctx,\s*M\.x,\s*M\.y,\s*([^,]+),/.exec(w);
  if (!m) return false;
  const radiusArg = m[1].trim();
  // must be a plain size (markR / a number), never mouthRadius(...)
  return !/mouthRadius/.test(radiusArg);
});

t.done();
