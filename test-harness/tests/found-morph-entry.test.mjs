// Functional wreck claims are an atomic mount transaction.
import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
import { harness } from '../lib/harness.mjs';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import {
  resetMorphState,
  setPlayerMorph,
  getPlayerMorph,
  forceDismount,
  isOnFoot,
  canEnterFoundMorph,
  enterFoundMorph,
  enterMorph,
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

t.done();
