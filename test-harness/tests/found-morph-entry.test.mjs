// Functional wreck claims are an atomic mount transaction.
import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
import { harness } from '../lib/harness.mjs';
import { generateMorphSpec, starterSpec } from '../../src/morph/morphgen.js';
import { createRoster, claim, equip, equippedSpec } from '../../src/game/morphRoster.js';
import { createGameState } from '../../src/game/gameState.js';
import { buildProcBuggy } from '../../src/morph/morphbody.js';
import { makePalette } from '../../src/morph/rover.js';
import {
  resetMorphState,
  setPlayerMorph,
  getPlayerMorph,
  forceDismount,
  isOnFoot,
  canEnterFoundMorph,
  enterFoundMorph,
  enterMorph,
  hydratePlayerMorph,
  flightDebug,
  shipFlightMotion,
} from '../../src/space/surfaceWorld.js';

const t = harness('found-morph-entry');

resetMorphState();
setPlayerMorph(null);
forceDismount();
const start = flightDebug();
const spec = generateMorphSpec(0x51a7);
const site = {
  key: 900001,
  state: 'FUNCTIONAL',
  form: 'buggy',
  x: start.x + 3,
  y: start.y + 4,
  heading: 0.75,
};

t.ok('a functional find in reach can be entered from on foot', () => canEnterFoundMorph(site));
t.ok('entering installs and mounts the found machine atomically', () =>
  enterFoundMorph(site, spec),
);
t.ok('the pilot is no longer left on foot after TAKE IT', () => !isOnFoot());
t.ok('the active runtime identity is the claimed spec', () => getPlayerMorph() === spec);
t.ok('the machine occupies the found site, not the old parked target', () => {
  const d = flightDebug();
  return d.x === site.x && d.y === site.y;
});

t.ok('dismounting and re-entering returns to the claimed morph without changing identity', () => {
  if (!forceDismount() || !isOnFoot()) return false;
  if (!enterMorph()) return false;
  return !isOnFoot() && getPlayerMorph() === spec;
});

t.ok('the consumed functional site cannot be claimed a second time', () => {
  if (!forceDismount()) return false;
  return !canEnterFoundMorph(site) && !enterFoundMorph(site, spec);
});

resetMorphState();
setPlayerMorph(null);
forceDismount();
const shipSpec = generateMorphSpec(0x51a8);
const shipSite = {
  key: 900002,
  state: 'FUNCTIONAL',
  form: 'ship',
  x: 2,
  y: 2,
  heading: 0,
};
t.ok('a found ship is mounted in its discovered form', () => {
  if (!enterFoundMorph(shipSite, shipSpec)) return false;
  const motion = shipFlightMotion();
  return motion.flying && !motion.rover;
});

const worldSrc = stripCode(readFileSync('src/space/surfaceWorld.js', 'utf8'));
t.ok('render rebuilds invalidated morph geometry before drawing', () =>
  worldSrc.includes('if (!roverBuf || !roverFaces) sizeMorphBuffers();'),
);
const sceneSrc = stripCode(readFileSync('src/space/surfaceScene.js', 'utf8'));
t.ok('both scene claim paths mount through the atomic world transaction', () => {
  const mounts = sceneSrc.split('enterFoundMorph(').length - 1;
  return mounts >= 2 && !sceneSrc.includes('setPlayerMorph,');
});

// ── THE ROSTER REACHES THE RENDERER ──────────────────────────────────────────────────────
// This seam did not exist and nothing tested it, which is exactly why it went unnoticed:
// morph-roster proved the roster's own bookkeeping across 18 assertions while equippedSpec
// had ZERO callers, so the body on screen was whatever the last field claim left behind and
// a reload always reverted to the issued hero. The roster being right is worth nothing if
// the renderer never asks it.
// against the REAL game constructor, not a roster built here: the roster can be correct in
// isolation while a new game still starts empty, which is the exact shape of the bug this
// whole change exists to fix
t.ok('a NEW GAME starts equipped in the authored starter', () => {
  const g = createGameState(0x1234);
  const eq = equippedSpec(g.morphs);
  return !!eq && eq.archetype === 'STARTER' && g.morphs.equipped === 0;
});

t.ok('hydrating a new game puts its starter on the renderer', () => {
  const g = createGameState(0x1234);
  setPlayerMorph(null);
  hydratePlayerMorph(g);
  return getPlayerMorph() === equippedSpec(g.morphs);
});

t.ok('a fresh roster is seeded with the authored starter, equipped', () => {
  const r = createRoster(starterSpec());
  const eq = equippedSpec(r);
  return !!eq && eq.archetype === 'STARTER' && r.equipped === 0;
});

t.ok('hydration puts the EQUIPPED morph on the renderer', () => {
  const r = createRoster(starterSpec());
  setPlayerMorph(null);
  hydratePlayerMorph({ morphs: r });
  return getPlayerMorph() === equippedSpec(r);
});

t.ok('equipping a different morph re-bodies you on the next hydrate', () => {
  const r = createRoster(starterSpec());
  const found = generateMorphSpec(0xbeef);
  claim(r, found, 4, false); // a free slot: capacity 4, one used
  equip(r, 0); // back to the starter
  hydratePlayerMorph({ morphs: r });
  const a = getPlayerMorph();
  equip(r, 1); // now the found one
  hydratePlayerMorph({ morphs: r });
  const b = getPlayerMorph();
  return a !== b && a === r.slots[0] && b === r.slots[1];
});

t.ok('an empty roster hydrates to the issued hero rather than a stale body', () => {
  hydratePlayerMorph({ morphs: createRoster(starterSpec()) });
  hydratePlayerMorph({ morphs: createRoster() });
  return getPlayerMorph() === null;
});

t.ok('hydration survives a junk or absent game without throwing', () => {
  hydratePlayerMorph(null);
  hydratePlayerMorph({});
  return getPlayerMorph() === null;
});

// ── THE DIMS-LESS SPEC MUST NOT REACH THE PROC BUILDER ───────────────────────────────────
// The hazard the starter introduced. buildProcBuggy dereferences the section table and THROWS
// on a spec with no geometry; morphgen §30 proves the starter through the bot and ship null-A
// paths but never touches the buggy, so nothing covered this until the starter stopped being
// an absence. If the render ever tests "is there a spec" again instead of "does it carry a
// body", the surface dies on the first hydrate.
t.ok('the authored starter carries no buggy geometry, by design', () => {
  const sp = starterSpec();
  return !sp.body.buggy.family && !sp.body.buggy.wheels;
});

t.ok('buildProcBuggy genuinely throws on a dims-less spec (the guard is load-bearing)', () => {
  const C = makePalette('ALLIANCE');
  try {
    buildProcBuggy(C, starterSpec());
    return false; // no throw means the guard below is theatre and this gate is worthless
  } catch {
    return true;
  }
});

t.ok('a rolled spec does carry geometry, so the proc builder is still reached', () => {
  const rolled = generateMorphSpec(0xbeef);
  const C = makePalette('ALLIANCE');
  return !!rolled.body.buggy.family && buildProcBuggy(C, rolled).length > 0;
});

t.ok(
  'the render routes on geometry, not on the mere presence of a spec',
  () =>
    worldSrc.includes('playerSpec.body.buggy.family') &&
    // [[morph-livery]] moved the proc palette to the spec's own coat; the routing law is unchanged.
    worldSrc.includes('procBuggy ? buildProcBuggy(liveryFor(playerSpec), playerSpec) : buildRover(RC)'),
);

t.ok('wheelOffsets survives a spec with no wheels', () => {
  setPlayerMorph(starterSpec());
  const off = flightDebug();
  setPlayerMorph(null);
  return !!off; // reaching here at all means setPlayerMorph did not throw
});

t.done();
