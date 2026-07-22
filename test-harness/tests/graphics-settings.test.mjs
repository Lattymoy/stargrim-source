import {
  DEFAULT_GRAPHICS_SETTINGS,
  GRAPHICS_STORAGE_KEY,
  createGraphicsSettings,
  distantTerrainLabel,
  nextDistantTerrain,
  nextSurfaceResolution,
  normalizeGraphicsSettings,
  surfaceResolutionLabel,
  surfaceResolutionScale,
} from '../../src/game/graphicsSettings.js';

let pass = 0;
let fail = 0;
function assert(ok, what, got) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL:', what, got !== undefined ? '-- ' + got : '');
  }
}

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
  assert(store.get().distantTerrain === 'crisp', 'default distant terrain is crisp');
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
  store.set({ distantTerrain: 'smooth' });
  assert(notified === 1, 'unsubscribe stops notifications', notified);
  const saved = JSON.parse(storage.read());
  assert(saved.surfaceResolution === 'performance', 'resolution persists');
  assert(saved.distantTerrain === 'smooth', 'distant mode persists');
}

{
  const storage = memoryStorage(
    JSON.stringify({ surfaceResolution: 'classic', distantTerrain: 'smooth' }),
  );
  const store = createGraphicsSettings(storage);
  assert(store.get().surfaceResolution === 'classic', 'stored resolution loads');
  assert(store.get().distantTerrain === 'smooth', 'stored distant mode loads');
}

{
  const badJson = createGraphicsSettings(memoryStorage('{bad'));
  assert(badJson.get() === DEFAULT_GRAPHICS_SETTINGS, 'bad JSON fails closed to defaults');
  const badValues = normalizeGraphicsSettings({
    surfaceResolution: 'automatic',
    distantTerrain: 'blur',
  });
  assert(
    badValues.surfaceResolution === 'native',
    'invalid resolution cannot enable automatic scaling',
  );
  assert(badValues.distantTerrain === 'crisp', 'invalid distant mode falls back to crisp');
}

assert(nextSurfaceResolution('native') === 'classic', 'resolution cycles native -> classic');
assert(nextSurfaceResolution('low') === 'native', 'resolution cycle wraps');
assert(nextDistantTerrain('crisp') === 'smooth', 'distant mode cycles crisp -> smooth');
assert(nextDistantTerrain('smooth') === 'crisp', 'distant mode cycle wraps');
assert(surfaceResolutionLabel('native') === 'NATIVE', 'native label is player-facing');
assert(distantTerrainLabel('smooth') === 'SMOOTH', 'distant label is player-facing');

console.log(`\ngraphics-settings: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
