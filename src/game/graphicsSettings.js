// Player-owned graphics settings.
//
// Surface resolution used to be controlled by frame-time heuristics inside the
// renderer. That made quality move while the player moved. This store is the
// opposite contract: quality changes only when the player changes a setting.

/** @typedef {'native'|'classic'|'performance'|'low'} SurfaceResolutionId */
/**
 * @typedef {object} GraphicsSettings
 * @property {SurfaceResolutionId} surfaceResolution
 */

// A persisted v1 blob may still carry a `distantTerrain` field from before the
// SMOOTH mode was retired ([[Morph Resolution Coherence Arc]], 2026-07-24).
// normalizeGraphicsSettings REBUILDS the object rather than merging, so the stale
// key is dropped on read with no migration and no version bump.
export const GRAPHICS_STORAGE_KEY = 'stargrim.graphics.v1';

/** @type {ReadonlyArray<Readonly<{ id: SurfaceResolutionId, label: string, scale: number }>>} */
export const SURFACE_RESOLUTION_PRESETS = Object.freeze([
  Object.freeze({ id: 'native', label: 'NATIVE', scale: 1 }),
  Object.freeze({ id: 'classic', label: 'CLASSIC', scale: 2 }),
  Object.freeze({ id: 'performance', label: 'PERFORMANCE', scale: 3 }),
  Object.freeze({ id: 'low', label: 'LOW', scale: 4 }),
]);

/** @type {Readonly<GraphicsSettings>} */
export const DEFAULT_GRAPHICS_SETTINGS = Object.freeze({
  surfaceResolution: 'native',
});

const RESOLUTION_IDS = new Set(SURFACE_RESOLUTION_PRESETS.map((p) => p.id));

/**
 * @param {unknown} value
 * @returns {Readonly<GraphicsSettings>}
 */
export function normalizeGraphicsSettings(value) {
  const v =
    value && typeof value === 'object' ? /** @type {Partial<GraphicsSettings>} */ (value) : {};
  return Object.freeze({
    surfaceResolution:
      v.surfaceResolution && RESOLUTION_IDS.has(v.surfaceResolution)
        ? v.surfaceResolution
        : DEFAULT_GRAPHICS_SETTINGS.surfaceResolution,
  });
}

/** @param {SurfaceResolutionId} id */
export function surfaceResolutionScale(id) {
  const preset = SURFACE_RESOLUTION_PRESETS.find((p) => p.id === id);
  return preset ? preset.scale : 1;
}

/** @param {SurfaceResolutionId} id */
export function surfaceResolutionLabel(id) {
  const preset = SURFACE_RESOLUTION_PRESETS.find((p) => p.id === id);
  return preset ? preset.label : SURFACE_RESOLUTION_PRESETS[0].label;
}

/**
 * @param {SurfaceResolutionId} id
 * @returns {SurfaceResolutionId}
 */
export function nextSurfaceResolution(id) {
  const i = SURFACE_RESOLUTION_PRESETS.findIndex((p) => p.id === id);
  return SURFACE_RESOLUTION_PRESETS[
    (i + 1 + SURFACE_RESOLUTION_PRESETS.length) % SURFACE_RESOLUTION_PRESETS.length
  ].id;
}

/** @returns {Storage|null} */
function browserStorage() {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * @param {{ getItem: (key: string) => string|null, setItem: (key: string, value: string) => void }|null} [storage]
 */
export function createGraphicsSettings(storage = browserStorage()) {
  /** @type {Readonly<GraphicsSettings>} */
  let state = DEFAULT_GRAPHICS_SETTINGS;
  /** @type {Set<(settings: Readonly<GraphicsSettings>) => void>} */
  const listeners = new Set();

  if (storage) {
    try {
      const raw = storage.getItem(GRAPHICS_STORAGE_KEY);
      if (raw) state = normalizeGraphicsSettings(JSON.parse(raw));
    } catch {
      state = DEFAULT_GRAPHICS_SETTINGS;
    }
  }

  const get = () => state;

  /** @param {Partial<GraphicsSettings>} patch */
  const set = (patch) => {
    const next = normalizeGraphicsSettings({ ...state, ...(patch || {}) });
    if (next.surfaceResolution === state.surfaceResolution) return state;
    state = next;
    if (storage) {
      try {
        storage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Private mode / quota failure must not make the setting unusable this session.
      }
    }
    for (const fn of listeners) fn(state);
    return state;
  };

  /** @param {(settings: Readonly<GraphicsSettings>) => void} fn */
  const subscribe = (fn) => {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  return Object.freeze({ get, set, subscribe });
}

const graphicsStore = createGraphicsSettings();

export const getGraphicsSettings = graphicsStore.get;
export const setGraphicsSettings = graphicsStore.set;
export const subscribeGraphicsSettings = graphicsStore.subscribe;
