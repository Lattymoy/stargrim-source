import { createGameState } from './gameState.js';
import { layoutFromSeed } from '../dungeon/cavernLayout.js';
import { biomeForRolls } from '../dungeon/cavernBiomes.js';

/** Return a deterministic cavern seed from a query string, or null when disabled. */
export function cavernDebugSeed(search = '') {
  const query = new URLSearchParams(search);
  if (!query.has('cavern')) return null;
  const parsed = Number.parseInt(query.get('cavern') || '', 10);
  return Number.isFinite(parsed) ? parsed >>> 0 : 1;
}

/** Build the same game state the live runtime uses, preloaded with one cavern. */
export function createCavernDebugGame(seed) {
  const cavernSeed = seed >>> 0 || 1;
  const game = createGameState(cavernSeed);
  const layout = layoutFromSeed(cavernSeed);
  game.caverns = {
    instances: layout.instances,
    connectors: layout.connectors,
    seed: cavernSeed,
    biome: biomeForRolls(layout.biomeRoll, layout.variantRoll),
  };
  return game;
}
