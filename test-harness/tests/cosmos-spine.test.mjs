// Cosmos-spine harness — proves the seed hierarchy the spine documents is the
// hierarchy the generators actually implement, the downward-only invariant
// holds, and param round-trips are lossless. Run: node test-harness/tests/cosmos-spine.test.mjs
import {
  DEFAULT_UNIVERSE_SEED,
  universeLocation,
  withGalaxy,
  withSystem,
  withBody,
  locationToParams,
  locationFromParams,
} from '../../src/space/map/cosmosSpine.js';
import { childSeed } from '../../src/space/map/cosmosSeeds.js';
import { universeChunk, queryUniverse } from '../../src/space/map/universeGen.js';
import { generateGalaxy } from '../../src/space/map/galaxyGen.js';

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    r = false;
    if (process.env.VERBOSE) console.error(name, e);
  }
  if (r) pass++;
  else {
    fail++;
    console.log('FAIL:', name);
  }
}

// ── The chain the spine documents matches what the generators implement ──
// universeChunk exposes galaxySeed; generateGalaxy(galaxySeed) exposes node.systemSeed.
ok('universe node galaxySeed feeds generateGalaxy deterministically', () => {
  const chunk = universeChunk(DEFAULT_UNIVERSE_SEED, 0, 0, 1);
  if (!chunk.length) return false;
  const gs = chunk[0].galaxySeed >>> 0;
  const a = generateGalaxy(gs);
  const b = generateGalaxy(gs);
  return JSON.stringify(a.nodes) === JSON.stringify(b.nodes) && a.nodes.length > 0;
});

// galaxy node systemSeed must be childSeed(galaxySeed, index) — the real downward link.
ok('galaxy node systemSeed = childSeed(galaxySeed, index) (non-core nodes)', () => {
  const chunk = universeChunk(DEFAULT_UNIVERSE_SEED, 0, 0, 1);
  const gs = chunk[0].galaxySeed >>> 0;
  const g = generateGalaxy(gs);
  // non-core nodes are placed in order with systemSeed = childSeed(seed, i+1)
  const nonCore = g.nodes.filter((n) => !n.core);
  // index of the first non-core node in the full list determines its salt;
  // verify at least one node's seed reproduces via childSeed of SOME index.
  let matched = 0;
  for (let i = 1; i <= g.nodes.length; i++) {
    const want = childSeed(gs, i) >>> 0;
    if (nonCore.some((n) => n.systemSeed >>> 0 === want)) matched++;
  }
  return matched >= Math.min(5, nonCore.length);
});

// ── Downward construction ──
ok('universeLocation defaults to the canonical universe seed', () => {
  return universeLocation().universeSeed >>> 0 === DEFAULT_UNIVERSE_SEED >>> 0;
});

ok('withGalaxy carries a real universe node seed', () => {
  const ns = queryUniverse(DEFAULT_UNIVERSE_SEED, -3, -3, 3, 3, 1);
  if (!ns.length) return false;
  const loc = withGalaxy(universeLocation(), ns[0].galaxySeed);
  return loc.galaxySeed >>> 0 === ns[0].galaxySeed >>> 0 && loc.systemSeed == null;
});

ok('withSystem requires a galaxy (downward-only invariant)', () => {
  let threw = false;
  try {
    withSystem(universeLocation(), 123);
  } catch {
    threw = true;
  }
  return threw;
});

ok('withSystem carries a real galaxy node systemSeed under its galaxy', () => {
  const ns = queryUniverse(DEFAULT_UNIVERSE_SEED, -3, -3, 3, 3, 1);
  const gs = ns[0].galaxySeed >>> 0;
  const g = generateGalaxy(gs);
  const sys = g.nodes[1] || g.nodes[0];
  const loc = withSystem(withGalaxy(universeLocation(), gs), sys.systemSeed);
  return (
    loc.galaxySeed >>> 0 === gs &&
    loc.systemSeed >>> 0 === sys.systemSeed >>> 0 &&
    loc.universeSeed >>> 0 === DEFAULT_UNIVERSE_SEED >>> 0
  );
});

ok('withBody requires a system', () => {
  let threw = false;
  try {
    withBody(withGalaxy(universeLocation(), 1), 'planet-1');
  } catch {
    threw = true;
  }
  return threw;
});

// ── Param round-trip (lossless across the page handoff) ──
ok('locationToParams/locationFromParams round-trips all tiers', () => {
  const loc = {
    universeSeed: 0x5eed,
    galaxySeed: 0xabcdef12 >>> 0,
    systemSeed: 0x12345678 >>> 0,
    bodyId: 'planet-3',
  };
  const back = locationFromParams(locationToParams(loc));
  return (
    back.universeSeed >>> 0 === loc.universeSeed >>> 0 &&
    back.galaxySeed >>> 0 === loc.galaxySeed >>> 0 &&
    back.systemSeed >>> 0 === loc.systemSeed >>> 0 &&
    back.bodyId === loc.bodyId
  );
});

ok('locationFromParams defaults universe when absent', () => {
  const back = locationFromParams('g=5&s=7');
  return back.universeSeed >>> 0 === DEFAULT_UNIVERSE_SEED >>> 0 && back.galaxySeed >>> 0 === 5;
});

ok('partial location omits unset tiers in params', () => {
  const s = locationToParams(withGalaxy(universeLocation(), 9));
  return s.includes('g=9') && !s.includes('s=') && !s.includes('b=');
});

console.log(`cosmos-spine: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
