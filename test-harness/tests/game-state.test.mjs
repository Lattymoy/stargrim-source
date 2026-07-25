// game-state + Scene contract harness. Run: node test-harness/tests/game-state.test.mjs
import {
  createGameState,
  setLocation,
  enterGalaxy,
  enterSystem,
  enterBody,
  markDiscovered,
  isDiscovered,
} from '../../src/game/gameState.js';
import { harness } from '../lib/harness.mjs';
import { Scene, isScene } from '../../src/game/Scene.js';
import { universeLocation, withGalaxy } from '../../src/space/map/cosmosSpine.js';

const t = harness('game-state');
const ok = t.ok;

// ── game state ──
ok('createGameState is deterministic from rootSeed', () => {
  const a = createGameState(12345);
  const b = createGameState(12345);
  return (
    JSON.stringify(a.ship.spec) === JSON.stringify(b.ship.spec) &&
    a.rootSeed === b.rootSeed &&
    a.crew.starfarers.length === b.crew.starfarers.length
  );
});

ok('fresh state has persistent fields (ship/crew/progress/location)', () => {
  const g = createGameState(1);
  return (
    g.ship &&
    g.ship.hull === 1 &&
    g.ship.fuel === 1 &&
    Array.isArray(g.ship.cargo) &&
    g.crew &&
    Array.isArray(g.crew.starfarers) &&
    // A run begins with ONE random crew member, already stationed at COMMAND
    // (Module Unlock Arc S2, Mac) -- the roster is no longer empty at birth.
    g.crew.starfarers.length === 1 &&
    g.crew.starfarers[0].seat === 'command' &&
    g.crew.starfarers[0].grade === 'E' && // THE E START floors the starter
    g.crew.activeId === g.crew.starfarers[0].id &&
    g.progress &&
    typeof g.progress.discovered === 'object' &&
    g.location &&
    g.location.universeSeed != null
  );
});

ok('fresh location is a bare universe address (no galaxy yet)', () => {
  const g = createGameState(1);
  return g.location.galaxySeed == null && g.location.systemSeed == null;
});

ok('descend chain galaxy->system->body builds a full location', () => {
  const g = createGameState(7);
  enterGalaxy(g, 0xabcdef);
  enterSystem(g, 0x123456);
  enterBody(g, 'planet-2');
  return (
    g.location.galaxySeed >>> 0 === 0xabcdef &&
    g.location.systemSeed >>> 0 === 0x123456 &&
    g.location.bodyId === 'planet-2'
  );
});

ok('enterSystem before a galaxy throws (downward-only invariant carried through)', () => {
  const g = createGameState(2);
  let threw = false;
  try {
    enterSystem(g, 5);
  } catch {
    threw = true;
  }
  return threw;
});

ok('setLocation replaces the address', () => {
  const g = createGameState(3);
  setLocation(g, withGalaxy(universeLocation(0x5eed), 99));
  return g.location.galaxySeed >>> 0 === 99;
});

ok('discovery is idempotent + queryable', () => {
  const g = createGameState(4);
  markDiscovered(g, 12345);
  markDiscovered(g, 12345);
  return (
    isDiscovered(g, 12345) &&
    !isDiscovered(g, 99999) &&
    Object.keys(g.progress.discovered).length === 1
  );
});

// ── Scene contract ──
ok('Scene lifecycle hooks are safe no-ops', () => {
  const s = new Scene('test');
  s.enter({}, {}, 100, 100);
  s.update(16, {});
  s.exit({});
  s.pointerDown(1, 0, 0);
  s.pointerMove(1, 1, 1);
  s.pointerUp(1);
  s.wheel(1, 0, 0);
  s.keyInput('down', 'KeyA');
  return s.key === 'test' && s.pendingTransition === null;
});

ok('requestTransition / clearTransition', () => {
  const s = new Scene('a');
  s.requestTransition({ to: 'b', effect: 'fade' });
  const set = s.pendingTransition && s.pendingTransition.to === 'b';
  s.clearTransition();
  return set && s.pendingTransition === null;
});

ok('isScene duck-types correctly', () => {
  const good = new Scene('x');
  const bad1 = { key: 'y' }; // no render
  const bad2 = { render: () => {} }; // no key
  return isScene(good) && !isScene(bad1) && !isScene(bad2) && !isScene(null);
});

t.done();
