import { bakeMorph } from '../../src/morph/morphBake.js';
import { cellForMorphToken } from '../../src/morph/morphRasterToken.js';
import {
  clearMorphBakeCache,
  tokenForMorphFaces,
} from '../../src/morph/morphRuntimeCache.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import { buildShip, buildWalker, makePalette } from '../../src/morph/rover.js';
import { cellForOmniFrame } from '../../src/render/omniSpriteBake.js';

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

function fakeCanvas(width, height) {
  return {
    width,
    height,
    getContext() {
      return {
        clearRect() {},
        drawImage() {},
      };
    },
  };
}

clearMorphBakeCache();
const spec = generateMorphSpec(90210);
const baked = bakeMorph(
  {
    buildWalker,
    buildShip,
    makePalette,
    renderRoverSprite() {},
  },
  spec,
  fakeCanvas,
);

function walk(frame, palette = 'ALLIANCE', extra = {}) {
  return buildWalker(
    makePalette(palette),
    {
      phase: (frame / 8) * Math.PI * 2,
      mov: 1,
      m: 1,
      t: 0,
      weapon: 'greatsword',
      ...extra,
    },
    spec.body.bot.dims,
    spec.body.bot.topo,
  );
}

const facesA = walk(1);
const tokenA = tokenForMorphFaces(facesA);
const facesB = walk(6);
const tokenB = tokenForMorphFaces(facesB);

ok('cached face lists carry immutable raster tokens', () => {
  if (!tokenA || !Object.isFrozen(tokenA)) return false;
  try {
    tokenA.frame = 7;
  } catch {
    // ES modules are strict; mutation is expected to throw.
  }
  return tokenA.action === 'walk-greatsword' && tokenA.frame === 1;
});

ok('interleaved builds retain independent frame selections', () => {
  if (!tokenA || !tokenB || tokenA === tokenB) return false;
  const a = cellForMorphToken(baked.plan, 'walk', 3, tokenA);
  const b = cellForMorphToken(baked.plan, 'walk', 3, tokenB);
  const expectedA = cellForOmniFrame(baked.plan, 'walk-greatsword', 1, 3);
  const expectedB = cellForOmniFrame(baked.plan, 'walk-greatsword', 6, 3);
  return (
    a.x === expectedA.x &&
    a.y === expectedA.y &&
    b.x === expectedB.x &&
    b.y === expectedB.y &&
    a.y !== b.y
  );
});

ok('an earlier actor token still resolves after a later actor builds', () => {
  walk(4);
  const cell = cellForMorphToken(baked.plan, 'walk', 7, tokenA);
  const expected = cellForOmniFrame(baked.plan, 'walk-greatsword', 1, 7);
  return cell && cell.x === expected.x && cell.y === expected.y;
});

ok('wrong-form token use fails closed', () => {
  return cellForMorphToken(baked.plan, 'ship', 0, tokenA) === null;
});

ok('unsupported live geometry receives no raster token', () => {
  const attacking = walk(2, 'ALLIANCE', { atk: { seq: 0, t: 0.5 } });
  return tokenForMorphFaces(attacking) === null;
});

ok('a different livery cannot inherit another palette token', () => {
  const other = walk(1, 'SPECTRE');
  return tokenForMorphFaces(other) === null;
});

console.log(`morph-raster-token: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
