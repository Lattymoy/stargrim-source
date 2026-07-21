const imageUrls = [];
class FakeImage {
  set src(value) {
    this._src = value;
    imageUrls.push(value);
    queueMicrotask(() => {
      this.width = 512;
      this.height = 512;
      this.naturalWidth = 512;
      this.naturalHeight = 512;
      if (this.onload) this.onload();
    });
  }
  get src() {
    return this._src;
  }
}

globalThis.window = { location: { origin: 'https://game.test' } };
globalThis.document = { baseURI: 'https://game.test/stargrim-source/index.html' };
globalThis.Image = FakeImage;

function action(frames = 1, loop = false) {
  return {
    atlasX: 0,
    atlasY: 0,
    frameW: 32,
    frameH: 32,
    frames,
    anchorX: 16,
    anchorY: 28,
    loop,
    ...(loop ? { loopSec: 1 } : {}),
  };
}

function role(name, actions) {
  return {
    atlas: `${name}.png`,
    actions: Object.fromEntries(
      actions.map((actionName) => [
        actionName,
        action(actionName === 'walk' ? 4 : 1, actionName === 'idle' || actionName === 'walk'),
      ]),
    ),
  };
}

const manifest = {
  angles: 8,
  factions: {
    husk: role('husk', ['idle', 'walk', 'leap', 'death']),
    ravager: role('ravager', ['idle', 'aim', 'death']),
    idol: role('idol', ['idle', 'charge', 'death']),
    flicker: role('flicker', ['idle', 'blink', 'death']),
    extractor: {
      atlas: 'extractor.png',
      actions: {
        idle: [
          Array.from({ length: 8 }, (_, yaw) => ({ x: yaw * 10, y: 0, w: 10, h: 10 })),
        ],
      },
    },
  },
};

let fetches = 0;
let shouldFail = true;
globalThis.fetch = async (url) => {
  fetches++;
  if (url !== 'https://assets.test/foes/stargrim-sprites.json') throw new Error(url);
  if (shouldFail) throw new Error('transient');
  return { ok: true, json: async () => structuredClone(manifest) };
};

const { SPRITES, loadFoeAtlas } = await import('../../src/dungeon/cavernBodies.js');

let pass = 0;
let fail = 0;
function ok(name, value) {
  if (value) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}`);
  }
}

const failed = await Promise.all([
  loadFoeAtlas(['https://assets.test/foes']),
  loadFoeAtlas(['https://assets.test/foes']),
]);
ok('concurrent failed loads share one request', failed.every((value) => value === false) && fetches === 1);
ok('a failed load publishes no partial atlas state', !SPRITES.ready && !SPRITES.manifest);

shouldFail = false;
const loaded = await Promise.all([
  loadFoeAtlas(['https://assets.test/foes']),
  loadFoeAtlas(['https://assets.test/foes']),
]);
ok('a later call retries after transient failure', loaded.every(Boolean) && fetches === 2);
ok('concurrent successful loads share one request', SPRITES.ready && fetches === 2);
ok(
  'only rendered foe roles load images',
  imageUrls.length === 4 &&
    Object.keys(SPRITES.img).sort().join(',') === 'flicker,husk,idol,ravager' &&
    imageUrls.every((url) => !url.endsWith('/extractor.png')),
);

console.log(`foe-atlas-loader: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
