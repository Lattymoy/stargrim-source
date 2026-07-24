import {
  DEFAULT_GRAPHICS_SETTINGS,
  GRAPHICS_STORAGE_KEY,
  createGraphicsSettings,
  nextSurfaceResolution,
  normalizeGraphicsSettings,
  surfaceResolutionLabel,
  surfaceResolutionScale,
} from '../../src/game/graphicsSettings.js';
import { harness } from '../lib/harness.mjs';

const t = harness('graphics-settings');
const assert = (c, m, got) => t.assert(c, got !== undefined ? m + ' -- ' + got : m);

function memoryStorage(seed = null) {
  const data = new Map(seed ? [[GRAPHICS_STORAGE_KEY, seed]] : []);
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    read: () => data.get(GRAPHICS_STORAGE_KEY) ?? null,
  };
}

{
  const store = createGraphicsSettings(memoryStorage());
  assert(store.get().surfaceResolution === 'native', 'default surface resolution is native');
  assert(surfaceResolutionScale(store.get().surfaceResolution) === 1, 'native means RS 1');
}

{
  const storage = memoryStorage();
  const store = createGraphicsSettings(storage);
  let notified = 0;
  const off = store.subscribe(() => notified++);
  store.set({ surfaceResolution: 'performance' });
  assert(store.get().surfaceResolution === 'performance', 'setting changes immediately');
  assert(surfaceResolutionScale(store.get().surfaceResolution) === 3, 'performance maps to RS 3');
  assert(notified === 1, 'a real change notifies once', notified);
  store.set({ surfaceResolution: 'performance' });
  assert(notified === 1, 'setting the same value does not notify again', notified);
  off();
  assert(notified === 1, 'unsubscribe stops notifications', notified);
  const saved = JSON.parse(storage.read());
  assert(saved.surfaceResolution === 'performance', 'resolution persists');
}

{
  const storage = memoryStorage(
    JSON.stringify({ surfaceResolution: 'classic', distantTerrain: 'smooth' }),
  );
  const store = createGraphicsSettings(storage);
  assert(store.get().surfaceResolution === 'classic', 'stored resolution loads');
  // THE RETIRED KEY IS DROPPED, NOT CARRIED. A v1 blob written before SMOOTH was
  // retired still holds distantTerrain; normalize REBUILDS rather than merges, so
  // the stale key must not survive onto the live settings object.
  assert(
    store.get().distantTerrain === undefined,
    'a stored distantTerrain from before the retirement is dropped on load',
  );
  assert(store.get().surfaceResolution === 'classic', 'the rest of a legacy blob still loads');
}

{
  const badJson = createGraphicsSettings(memoryStorage('{bad'));
  assert(badJson.get() === DEFAULT_GRAPHICS_SETTINGS, 'bad JSON fails closed to defaults');
  const badValues = normalizeGraphicsSettings({
    surfaceResolution: 'automatic',
  });
  assert(
    badValues.surfaceResolution === 'native',
    'invalid resolution cannot enable automatic scaling',
  );
}

assert(nextSurfaceResolution('native') === 'classic', 'resolution cycles native -> classic');
assert(nextSurfaceResolution('low') === 'native', 'resolution cycle wraps');
assert(surfaceResolutionLabel('native') === 'NATIVE', 'native label is player-facing');

if (t.tally().fail) t.done();
t.done();
