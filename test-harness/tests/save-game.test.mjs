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
import { hangarLevel } from '../../src/vessel/moduleModel.js';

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
    hangarLevel(r.ship.modules) === 1 &&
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

t.done();
