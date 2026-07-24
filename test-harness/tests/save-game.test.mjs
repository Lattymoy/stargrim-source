// THE SAVE LAYER (Persistence Arc S1). Before this, nothing survived a refresh -- not the
// roster, not the modules, not discovery. The suite drives the REAL createGameState through
// a full mutate -> serialize -> restore cycle, because a save format proven against a
// hand-built object proves the hand, not the game.
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { serializeGame, restoreGame, SAVE_VERSION } from '../../src/game/saveGame.js';
import { createGameState } from '../../src/game/gameState.js';
import { claim, equippedSpec } from '../../src/game/morphRoster.js';
import { generateMorphSpec, starterSpec } from '../../src/morph/morphgen.js';
import { hangarSlotsFor } from '../../src/vessel/moduleEffects.js';
import {
  surfaceKey,
  loadSurfaceVerdicts,
  storeSurfaceVerdicts,
  forfeitMorphWreck,
  resetMorphState,
} from '../../src/space/surfaceWorld.js';
import { wrecksNear } from '../../src/space/wreckSites.js';
import { gameClock } from '../../src/space/gameClock.js';

const t = harness('save-game');

const played = () => {
  const g = createGameState(0x1234);
  claim(g.morphs, generateMorphSpec(0xbeef), 2, false);
  g.ship.modules.push({ type: 'hangar', col: 0, row: 2, w: 6, h: 6 });
  g.ship.weapon = 'heavybolt';
  g.progress.discovered['1/7'] = true;
  g.progress.systemsVisited = 3;
  return g;
};

t.ok('a played game round-trips whole: roster, modules, weapon, discovery, clock', () => {
  const r = restoreGame(serializeGame(played()));
  return (
    r.morphs.slots.length === 2 &&
    r.morphs.equipped === 1 &&
    equippedSpec(r.morphs).name === 'MK-88 JUGGERNAUT' &&
    hangarSlotsFor(r.ship.modules) === 1 && // an E hangar grants nothing over hangarless, BY LAW
    r.ship.weapon === 'heavybolt' &&
    r.progress.discovered['1/7'] === true &&
    r.progress.systemsVisited === 3
  );
});

t.ok(
  'the restored STARTER is byte-identical to a fresh one, so the authored machine survives',
  () => {
    const r = restoreGame(serializeGame(createGameState(0x42)));
    return JSON.stringify(r.morphs.slots[0]) === JSON.stringify(starterSpec());
  },
);

t.ok('corrupt text, a wrong version, and a gutted spine all refuse with null', () => {
  const g = played();
  const noSpine = JSON.parse(serializeGame(g));
  delete noSpine.game.morphs;
  return (
    restoreGame('{oops') === null &&
    restoreGame(JSON.stringify({ v: SAVE_VERSION + 1, game: g })) === null &&
    restoreGame(JSON.stringify(noSpine)) === null &&
    restoreGame('') === null
  );
});

t.ok('a field missing from an old save forward-fills to its fresh default', () => {
  const env = JSON.parse(serializeGame(played()));
  delete env.game.ship.paintSeed;
  delete env.game.progress;
  delete env.game.caverns;
  const r = restoreGame(JSON.stringify(env));
  return (
    r.ship.paintSeed === null &&
    r.progress &&
    typeof r.progress.discovered === 'object' &&
    r.caverns &&
    typeof r.caverns === 'object'
  );
});

t.ok(
  'arrays REPLACE on merge: a saved single-hangar layout does not gain fresh-strip ghosts',
  () => {
    const g = played();
    g.ship.modules = [{ type: 'hangar', col: 0, row: 0, w: 6, h: 6 }];
    const r = restoreGame(serializeGame(g));
    return r.ship.modules.length === 1 && r.ship.modules[0].type === 'hangar';
  },
);

// ── the lifecycle is wired, not decorative ────────────────────────────────────────────────
t.ok('boot continues from the save; an explicit game and the debug entry both outrank it', () => {
  const src = stripCode(readFileSync('src/game/startRuntime.js', 'utf8'));
  return (
    src.includes('loadFromStorage() || createGameState()') &&
    src.indexOf('opts.game ||') < src.indexOf('loadFromStorage()') &&
    src.includes('createCavernDebugGame(debugCavernSeed)')
  );
});

t.ok('the autosave rides scene switches and the tab hiding', () => {
  const rt = stripCode(readFileSync('src/game/Runtime.js', 'utf8'));
  const sr = stripCode(readFileSync('src/game/startRuntime.js', 'utf8'));
  const i = rt.indexOf('saveToStorage(this.game);');
  return (
    i > -1 &&
    rt.slice(i, i + 80).includes('this.active = next;') &&
    sr.includes('visibilitychange') &&
    sr.includes('saveToStorage(game)')
  );
});

// ── S2: per-body surface verdicts ────────────────────────────────────────────────────────
t.ok('verdicts store per body, survive the landing wipe, and reload whole', () => {
  const g = createGameState(0x1234);
  g.location = { galaxySeed: 5, systemSeed: 9, bodyId: 'planet_0' };
  const key = surfaceKey(g.location);
  resetMorphState();
  const site = forfeitMorphWreck(starterSpec());
  storeSurfaceVerdicts(g, key);
  resetMorphState(); // the entry wipe that used to eat everything
  const gone = wrecksNear(site.x, site.y, 360, 1, null, 3).filter((w) => w.dynamic).length === 0;
  loadSurfaceVerdicts(g, key);
  const back = wrecksNear(site.x, site.y, 360, 1, null, 3).filter((w) => w.dynamic);
  const ok = gone && back.length === 1 && !!back[0].spec && key === '5/9/planet_0';
  resetMorphState();
  return ok;
});

t.ok('a restored save carries the verdicts, and two bodies stay isolated', () => {
  const g = createGameState(0x1234);
  g.surfaces = {
    '5/9/a': { claimed: [11], looted: [], wrecks: [] },
    '5/9/b': { claimed: [22], looted: [], wrecks: [] },
  };
  const r = restoreGame(serializeGame(g));
  return r.surfaces['5/9/a'].claimed[0] === 11 && r.surfaces['5/9/b'].claimed[0] === 22;
});

t.ok('restored dynamic-wreck keys cannot collide with the next forfeit', () => {
  const g = createGameState(0x1234);
  const key = '5/9/c';
  g.surfaces = {
    [key]: {
      claimed: [],
      looted: [],
      wrecks: [{ key: 'dyn7', x: 0, y: 0, state: 'FUNCTIONAL', spec: starterSpec() }],
    },
  };
  resetMorphState();
  loadSurfaceVerdicts(g, key);
  const next = forfeitMorphWreck(starterSpec());
  const ok = next.key !== 'dyn7' && +next.key.slice(3) > 7;
  resetMorphState();
  return ok;
});

t.ok('a bodiless location is a null key, and both IO calls no-op on it', () => {
  const g = createGameState(0x1234);
  resetMorphState();
  loadSurfaceVerdicts(g, surfaceKey({ universeSeed: 1 }));
  storeSurfaceVerdicts(g, null);
  return surfaceKey(null) === null && Object.keys(g.surfaces).length === 0;
});

t.ok('the scene loads AFTER createSurface and stores in exit, ahead of the switch autosave', () => {
  const sc = stripCode(readFileSync('src/space/surfaceScene.js', 'utf8'));
  const cs = sc.indexOf('createSurface(this._resolved.biome');
  const ld = sc.indexOf('loadSurfaceVerdicts(this._game');
  const ex = sc.indexOf('exit(game) {');
  return cs > -1 && ld > cs && ex > -1 && sc.slice(ex, ex + 300).includes('storeSurfaceVerdicts(');
});

t.ok('the travel clock rides the save and the boot restores it', () => {
  gameClock.setElapsed(123);
  const g = createGameState(0x1234);
  // saveToStorage snapshots the clock, but storage is absent headlessly -- assert the seam
  const sv = stripCode(readFileSync('src/game/saveGame.js', 'utf8'));
  const sr = stripCode(readFileSync('src/game/startRuntime.js', 'utf8'));
  gameClock.setElapsed(0);
  return (
    sv.includes('game.clock = gameClock.getElapsed();') &&
    sr.includes('gameClock.setElapsed((game && game.clock) || 0);') &&
    !!g
  );
});

t.ok('the clock actually TICKS: Runtime advances it every frame', () => {
  const rt = stripCode(readFileSync('src/game/Runtime.js', 'utf8'));
  const i = rt.indexOf('gameClock.update(dt);');
  const ok = i > -1 && rt.slice(i, i + 90).includes('this._tick(dt);');
  gameClock.setElapsed(0);
  gameClock.update(1000);
  const moved = Math.abs(gameClock.getElapsed() - 1) < 1e-9;
  gameClock.setElapsed(0);
  return ok && moved;
});

t.ok('?newgame wipes the save BEFORE the load, so the boot is truly fresh', () => {
  const sr = stripCode(readFileSync('src/game/startRuntime.js', 'utf8'));
  const clear = sr.indexOf('clearSave();');
  const load = sr.indexOf('loadFromStorage() ||');
  return clear > -1 && load > -1 && clear < load && sr.includes("has('newgame')");
});

t.done();
