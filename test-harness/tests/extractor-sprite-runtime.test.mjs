import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  EXTRACTOR_RETRY_MS,
  createExtractorAtlasState,
  extractorActionAt,
  extractorCellFor,
  extractorDrawRect,
  extractorFigureHeightPx,
  loadExtractorAtlasInto,
  publicAssetUrl,
  validateExtractorAtlas,
} from '../../src/space/extractorSpriteRuntime.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const manifest = JSON.parse(readFileSync(join(root, 'public', 'foes', 'stargrim-sprites.json'), 'utf8'));
const EXTRACTOR_ATLAS_SIZE = { width: 792, height: 2420 };

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let result = false;
  try {
    result = fn();
  } catch {
    result = false;
  }
  if (result) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}`);
  }
}

async function okAsync(name, fn) {
  let result = false;
  try {
    result = await fn();
  } catch {
    result = false;
  }
  if (result) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}`);
  }
}

ok('the committed extractor manifest satisfies the runtime contract', () => {
  const { errors, faction } = validateExtractorAtlas(manifest, EXTRACTOR_ATLAS_SIZE);
  return errors.length === 0 && !!faction;
});

ok('the exact committed atlas receives its deterministic figure-height bridge', () => {
  return extractorFigureHeightPx(manifest.factions.extractor) === 76;
});

ok('descent switches from folded to reaching at the authored beat', () => {
  const a = extractorActionAt({ state: 'falling', t: 0.5, hp: 100 }, 0);
  const b = extractorActionAt({ state: 'falling', t: 1.2, hp: 100 }, 0);
  return a.name === 'descend' && b.name === 'reach' && b.u > 0 && b.u < 1;
});

ok('simulation states map to manifest action names', () => {
  return (
    extractorActionAt({ state: 'rising', t: 0.7, hp: 100 }, 0).name === 'launch' &&
    extractorActionAt({ state: 'fighting', t: 0, hp: 100 }, 0).name === 'work' &&
    extractorActionAt({ state: 'idle', t: 0, hp: 50 }, 0).name === 'hurt' &&
    extractorActionAt({ state: 'idle', t: 0, hp: 10 }, 0).name === 'dying'
  );
});

ok('missing hp defaults to a healthy idle machine', () => {
  return extractorActionAt({ state: 'idle', t: 0 }, 0).name === 'idle';
});

ok('launch playback mirrors the full 1.6 second rise', () => {
  const half = extractorActionAt({ state: 'rising', t: 0.8, hp: 100 }, 0);
  const done = extractorActionAt({ state: 'rising', t: 1.6, hp: 100 }, 0);
  return half.name === 'launch' && half.u === 0.5 && done.u === 1;
});

ok('runtime cell selection uses the shared omnidirectional adapter', () => {
  const f = manifest.factions.extractor;
  const selected = extractorCellFor(f, { state: 'fighting', hp: 100 }, 550, -1, manifest.angles);
  return selected && selected.action === 'work' && selected.cell.x === 7 * f.cellW;
});

ok('figure height, not cell packing, controls world scale', () => {
  const f = manifest.factions.extractor;
  const cell = f.actions.idle[0][0];
  const figureHeightPx = extractorFigureHeightPx(f);
  const r = extractorDrawRect(f, cell, 100, 200, 0, 0.8, 2);
  const expected = (f.worldHeight * 0.8 * 2) / figureHeightPx;
  return r && Math.abs(r.scale - expected) < 1e-9 && Math.abs(r.x - (100 - f.originX * expected)) < 1e-9;
});

ok('missing required actions reject the atlas before image load', () => {
  const broken = structuredClone(manifest);
  delete broken.factions.extractor.actions.launch;
  return validateExtractorAtlas(broken).errors.some((e) => e.includes('missing required action: launch'));
});

ok('malformed action rows fail closed without crashing validation', () => {
  const broken = structuredClone(manifest);
  broken.factions.extractor.actions.reach[0] = null;
  const result = validateExtractorAtlas(broken, EXTRACTOR_ATLAS_SIZE);
  return result.faction === null && result.errors.some((e) => e.includes('does not contain 8 yaws'));
});

ok('out-of-bounds source cells reject the loaded image', () => {
  const broken = structuredClone(manifest);
  broken.factions.extractor.actions.idle[0][0].x = 99999;
  return validateExtractorAtlas(broken, EXTRACTOR_ATLAS_SIZE).errors.some((e) =>
    e.includes('exceeds atlas bounds'),
  );
});

ok('cell dimensions must match the extractor metadata', () => {
  const broken = structuredClone(manifest);
  broken.factions.extractor.actions.idle[0][0].w--;
  return validateExtractorAtlas(broken).errors.some((e) =>
    e.includes('does not match cell dimensions'),
  );
});

ok('unknown legacy metadata is rejected instead of guessed', () => {
  const broken = structuredClone(manifest);
  broken.factions.extractor.cellH++;
  return validateExtractorAtlas(broken).errors.some((e) => e.includes('figureHeightPx must be positive'));
});

ok('public assets resolve under the Vite deployment base', () => {
  return (
    publicAssetUrl('foes/stargrim-sprites.json', '/stargrim-source/', 'https://lattymoy.github.io') ===
    'https://lattymoy.github.io/stargrim-source/foes/stargrim-sprites.json'
  );
});

await okAsync('validated loads publish atomically and concurrent callers share one request', async () => {
  const state = createExtractorAtlasState();
  let fetchCalls = 0;
  let release;
  const fetchImpl = () => {
    fetchCalls++;
    return new Promise((resolve) => {
      release = () =>
        resolve({
          ok: true,
          status: 200,
          json: async () => structuredClone(manifest),
        });
    });
  };
  let imageUrl = '';
  const imageLoader = async (url) => {
    imageUrl = url;
    return { naturalWidth: EXTRACTOR_ATLAS_SIZE.width, naturalHeight: EXTRACTOR_ATLAS_SIZE.height };
  };
  const options = {
    manifestUrl: 'https://example.test/foes/stargrim-sprites.json',
    fetchImpl,
    imageLoader,
    now: () => 100,
  };
  const first = loadExtractorAtlasInto(state, options);
  const second = loadExtractorAtlasInto(state, options);
  const shared = first === second;
  release();
  const loaded = await first;
  return (
    shared &&
    loaded &&
    fetchCalls === 1 &&
    state.ready &&
    state.m !== manifest.factions.extractor &&
    state.m.atlas === manifest.factions.extractor.atlas &&
    imageUrl === 'https://example.test/foes/extractor.png'
  );
});

await okAsync('a failed load releases the latch and retries only after the backoff', async () => {
  const state = createExtractorAtlasState();
  let clock = 100;
  let fetchCalls = 0;
  let failFirst = true;
  const fetchImpl = async () => {
    fetchCalls++;
    if (failFirst) throw new Error('offline');
    return { ok: true, status: 200, json: async () => structuredClone(manifest) };
  };
  const imageLoader = async () => ({
    naturalWidth: EXTRACTOR_ATLAS_SIZE.width,
    naturalHeight: EXTRACTOR_ATLAS_SIZE.height,
  });
  const options = {
    manifestUrl: 'https://example.test/foes/stargrim-sprites.json',
    fetchImpl,
    imageLoader,
    now: () => clock,
  };
  const first = await loadExtractorAtlasInto(state, options);
  const held = await loadExtractorAtlasInto(state, options);
  const backoffHeld = !first && !held && fetchCalls === 1 && state.retryAt === 100 + EXTRACTOR_RETRY_MS;
  clock = state.retryAt;
  failFirst = false;
  const retried = await loadExtractorAtlasInto(state, options);
  return backoffHeld && retried && fetchCalls === 2 && state.ready && state.inFlight === null;
});

await okAsync('an invalid decoded image publishes no partial atlas state', async () => {
  const state = createExtractorAtlasState();
  const loaded = await loadExtractorAtlasInto(state, {
    manifestUrl: 'https://example.test/foes/stargrim-sprites.json',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => structuredClone(manifest),
    }),
    imageLoader: async () => ({ naturalWidth: 10, naturalHeight: 10 }),
    now: () => 100,
  });
  return (
    !loaded &&
    !state.ready &&
    state.img === null &&
    state.m === null &&
    state.errors.some((e) => e.includes('exceeds atlas bounds'))
  );
});

console.log(`extractor-sprite-runtime: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
