import { harness } from '../lib/harness.mjs';
import { cavernDebugSeed, createCavernDebugGame } from '../../src/game/cavernDebug.js';

const t = harness('cavern-debug');

t.ok('normal boot leaves cavern debugging disabled', () => cavernDebugSeed('') === null);
t.ok('a numeric cavern query preserves its seed', () => cavernDebugSeed('?cavern=731942') === 731942);
t.ok('an empty cavern query falls back to deterministic seed 1', () => cavernDebugSeed('?cavern=') === 1);
t.ok('the debug game carries a complete live cavern specification', () => {
  const game = createCavernDebugGame(731942);
  return (
    game.cavern &&
    game.cavern.seed === 731942 &&
    Array.isArray(game.cavern.instances) &&
    game.cavern.instances.length > 0 &&
    Array.isArray(game.cavern.connectors) &&
    !!game.cavern.biome // harness.ok demands the literal true; an object tail reads as FAIL
  );
});

t.done();
