import {
  OMNI_YAWS,
  cellForOmniManifestAction,
  publicAssetUrl,
  validateOmniRuntimeFaction,
} from '../render/omniSpriteBake.js';

export const EXTRACTOR_REQUIRED_ACTIONS = Object.freeze([
  'descend',
  'reach',
  'idle',
  'work',
  'hurt',
  'dying',
  'launch',
]);

export const EXTRACTOR_RETRY_MS = 5000;

export function createExtractorAtlasState() {
  return {
    img: null,
    m: null,
    ready: false,
    inFlight: null,
    retryAt: 0,
    errors: [],
  };
}

function loadImage(url) {
  if (typeof Image === 'undefined') return Promise.reject(new Error('Image is unavailable'));
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

// The one committed atlas predates figureHeightPx. Its value is deterministic
// from the baker that produced it: WORLD_HEIGHT 44 * HEIGHT_K 0.86 * SCALE 2.
// New bakes write the value explicitly; this exact-signature bridge can be
// removed after the committed PNG/manifest are regenerated under the declared
// canvas dependency.
const LEGACY_EXTRACTOR = Object.freeze({
  worldHeight: 44,
  cellW: 99,
  cellH: 121,
  originX: 49,
  originY: 91,
  figureHeightPx: 76,
});

function finitePositive(value) {
  return Number.isFinite(value) && value > 0;
}

export function extractorFigureHeightPx(faction) {
  if (finitePositive(faction && faction.figureHeightPx)) return faction.figureHeightPx;
  if (
    faction &&
    faction.worldHeight === LEGACY_EXTRACTOR.worldHeight &&
    faction.cellW === LEGACY_EXTRACTOR.cellW &&
    faction.cellH === LEGACY_EXTRACTOR.cellH &&
    faction.originX === LEGACY_EXTRACTOR.originX &&
    faction.originY === LEGACY_EXTRACTOR.originY
  ) {
    return LEGACY_EXTRACTOR.figureHeightPx;
  }
  return 0;
}

/**
 * Resolve the extractor animation from simulation state. Keeping this outside the
 * surface renderer makes state names and timing part of the bake contract rather
 * than private draw-loop arithmetic.
 */
export function extractorActionAt(machine, nowMs = 0) {
  if (!machine) return { name: 'idle', u: 0 };

  if (machine.state === 'falling') {
    const k = Math.min(1, Math.max(0, Number(machine.t) || 0) / 1.6);
    return k < 0.62 ? { name: 'descend', u: 0 } : { name: 'reach', u: (k - 0.62) / 0.38 };
  }
  if (machine.state === 'rising') {
    return { name: 'launch', u: Math.min(1, Math.max(0, Number(machine.t) || 0) / 1.6) };
  }
  const rawHp = Number(machine.hp);
  const hp = Number.isFinite(rawHp) ? rawHp : 100;
  if (hp <= 20) return { name: 'dying', u: (nowMs / 700) % 1 };
  if (hp < 100) return { name: 'hurt', u: 1 - Math.max(0, (hp - 20) / 80) };
  if (machine.state === 'fighting' || machine.state === 'between') {
    return { name: 'work', u: (nowMs / 1100) % 1 };
  }
  return { name: 'idle', u: 0 };
}

export function extractorCellFor(faction, machine, nowMs, yaw, yaws = OMNI_YAWS) {
  const action = extractorActionAt(machine, nowMs);
  const cell = cellForOmniManifestAction(faction, action.name, action.u, yaw, yaws);
  return cell ? { action: action.name, u: action.u, cell } : null;
}

/** Validate the extractor's runtime metadata and, once loaded, its image bounds. */
export function validateExtractorAtlas(manifest, imageSize = null) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object')
    return { errors: ['manifest is missing'], faction: null };

  const yaws = manifest.angles;
  if (yaws !== OMNI_YAWS) errors.push(`extractor requires ${OMNI_YAWS} yaws`);
  const faction = manifest.factions && manifest.factions.extractor;
  errors.push(
    ...validateOmniRuntimeFaction(faction, {
      yaws: yaws || OMNI_YAWS,
      label: 'factions.extractor',
      requiredActions: [...EXTRACTOR_REQUIRED_ACTIONS],
      imageSize,
    }),
  );
  if (!faction) return { errors, faction: null };

  for (const key of ['worldHeight', 'cellW', 'cellH']) {
    if (!finitePositive(faction[key])) errors.push(`factions.extractor.${key} must be positive`);
  }
  if (!extractorFigureHeightPx(faction)) {
    errors.push('factions.extractor.figureHeightPx must be positive');
  }
  if (!Number.isFinite(faction.originX) || faction.originX < 0 || faction.originX > faction.cellW) {
    errors.push('factions.extractor.originX is outside the cell');
  }
  if (!Number.isFinite(faction.originY) || faction.originY < 0 || faction.originY > faction.cellH) {
    errors.push('factions.extractor.originY is outside the cell');
  }

  for (const [name, action] of Object.entries(faction.actions || {})) {
    if (!Array.isArray(action)) continue;
    for (let frame = 0; frame < action.length; frame++) {
      const row = action[frame];
      if (!Array.isArray(row)) continue;
      for (let yaw = 0; yaw < row.length; yaw++) {
        const cell = row[yaw];
        if (!cell) continue;
        if (cell.w !== faction.cellW || cell.h !== faction.cellH) {
          errors.push(
            `factions.extractor.${name}[${frame}][${yaw}] does not match cell dimensions`,
          );
        }
      }
    }
  }

  return { errors, faction: errors.length ? null : faction };
}

/**
 * Load and publish one validated extractor atlas. Concurrent callers share one
 * promise; transient failures publish no partial state and release after a timed
 * retry window so the primitive machine remains the only visible fallback.
 *
 * @param {{
 *   img: any,
 *   m: any,
 *   ready: boolean,
 *   inFlight: Promise<boolean> | null,
 *   retryAt: number,
 *   errors: string[],
 * }} state
 * @param {{
 *   manifestUrl?: string,
 *   fetchImpl?: typeof fetch,
 *   imageLoader?: (url: string) => Promise<any>,
 *   now?: () => number,
 * }} options
 */
export function loadExtractorAtlasInto(state, options = {}) {
  const {
    manifestUrl,
    fetchImpl = globalThis.fetch,
    imageLoader = loadImage,
    now = () => Date.now(),
  } = options;
  if (!state || typeof state !== 'object' || !manifestUrl) return Promise.resolve(false);
  if (state.ready) return Promise.resolve(true);
  if (state.inFlight) return state.inFlight;
  if (now() < state.retryAt) return Promise.resolve(false);

  state.errors = [];
  state.inFlight = (async () => {
    try {
      if (typeof fetchImpl !== 'function') throw new Error('fetch is unavailable');
      const response = await fetchImpl(manifestUrl);
      if (!response || !response.ok) {
        throw new Error(`extractor manifest HTTP ${response ? response.status : 'unavailable'}`);
      }
      const manifest = await response.json();
      const beforeImage = validateExtractorAtlas(manifest);
      if (beforeImage.errors.length) {
        state.errors = beforeImage.errors;
        return false;
      }

      const image = await imageLoader(new URL(beforeImage.faction.atlas, manifestUrl).href);
      const afterImage = validateExtractorAtlas(manifest, {
        width: image && (image.naturalWidth || image.width),
        height: image && (image.naturalHeight || image.height),
      });
      if (afterImage.errors.length) {
        state.errors = afterImage.errors;
        return false;
      }

      state.img = image;
      state.m = afterImage.faction;
      state.ready = true;
      state.retryAt = 0;
      return true;
    } catch {
      if (!state.errors.length) state.errors = ['extractor atlas load failed'];
      return false;
    } finally {
      state.inFlight = null;
      if (!state.ready) {
        state.img = null;
        state.m = null;
        state.retryAt = now() + EXTRACTOR_RETRY_MS;
      }
    }
  })();
  return state.inFlight;
}

/**
 * Convert one source cell into a world-sized destination rectangle. figureHeightPx
 * is the baked foot-plane-to-head projection; cell bounds and origin are packing,
 * not figure height.
 */
export function extractorDrawRect(faction, cell, groundX, groundY, lift, tiltScale, zoom) {
  if (!faction || !cell) return null;
  const figureHeightPx = extractorFigureHeightPx(faction);
  const scale = (faction.worldHeight * tiltScale * zoom) / figureHeightPx;
  if (!finitePositive(scale)) return null;
  return {
    x: groundX - faction.originX * scale,
    y: groundY - lift - faction.originY * scale,
    w: cell.w * scale,
    h: cell.h * scale,
    scale,
  };
}

export { publicAssetUrl };
