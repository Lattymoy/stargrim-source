// ── CAVERN FORMATIONS: placement + blocking ──────────────────────────────────
// [[Cavern Prop Arc]] S2a. Mac locked it: formations BLOCK MOVEMENT. Blocking
// is a heightfield write that lands BEFORE buildDungeonNav, so this gate has
// to prove the write happens, lands where the rules say, and never seals the
// door or the arena.
//
// THE FIRST ASSERT IS THE POOL ITSELF. A placement gate over an empty set is
// the "probes that measure nothing always pass" failure twice burned before:
// every law below is vacuously true on zero formations, so the pool's size is
// asserted first and everything else runs against a REAL baked cavern.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripCode } from '../lib/harness.mjs';
import { layoutFromSeed } from '../../src/dungeon/cavernLayout.js';
import { bakeComposite, CELL } from '../../src/dungeon/composite.js';
import { FLOOR } from '../../src/dungeon/modules.js';
import { WALK_T } from '../../src/dungeon/dungeonNav.js';
import {
  placeFormations,
  stampFormations,
  KIND_RULES,
  BLOCK_H,
  buildCrystalLight,
  LIGHT_R,
} from '../../src/dungeon/cavernFormations.js';
import { createCavernField } from '../../src/dungeon/cavernField.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => stripCode(readFileSync(join(root, p), 'utf8'));

let pass = 0,
  fail = 0;
function ok(name, fn) {
  let r = false;
  try {
    r = fn();
  } catch {
    r = false;
  }
  if (r) pass++;
  else {
    console.error('FAIL: ' + name);
    fail++;
  }
}

// ── a real cavern, baked the way the scene bakes it ──
const SEED = 20260724;
const spec = layoutFromSeed(SEED);
const comp = bakeComposite(spec.instances, spec.connectors, FLOOR, false);
const entry = { x: spec.instances[0].x, y: spec.instances[0].y };
const forms = placeFormations(comp, SEED, { entry });

ok('the pool is real: a baked cavern places formations of every kind', () => {
  if (forms.length < 12) return false;
  const kinds = new Set(forms.map((f) => f.kind));
  return Object.keys(KIND_RULES).every((k) => kinds.has(k));
});

ok('placement is deterministic: same comp + seed, same rock', () => {
  const again = placeFormations(comp, SEED, { entry });
  return (
    again.length === forms.length &&
    again.every(
      (f, i) =>
        f.kind === forms[i].kind && f.x === forms[i].x && f.y === forms[i].y && f.v === forms[i].v,
    )
  );
});

ok('a different seed grows a different cavern', () => {
  const other = placeFormations(comp, SEED + 1, { entry });
  return other.length !== forms.length || other.some((f, i) => f.x !== forms[i].x);
});

ok('every formation stands on walkable floor', () => {
  const { GW, WXMIN, WYMIN, hf } = comp;
  return forms.every((f) => {
    const gx = Math.floor((f.x - WXMIN) / CELL),
      gy = Math.floor((f.y - WYMIN) / CELL);
    return hf[gy * GW + gx] < WALK_T;
  });
});

ok('no formation blocks the doorway you walked in through', () =>
  forms.every((f) => Math.hypot(f.x - entry.x, f.y - entry.y) >= 46),
);

ok('no blocker stands in an arena: the fight keeps its ground', () => {
  const { GW, WXMIN, WYMIN, combat } = comp;
  if (!combat) return true;
  return forms
    .filter((f) => f.blocks)
    .every((f) => {
      const gx = Math.floor((f.x - WXMIN) / CELL),
        gy = Math.floor((f.y - WYMIN) / CELL);
      return !combat[gy * GW + gx];
    });
});

ok('each kind keeps its own spacing', () =>
  forms.every((a, i) =>
    forms.every(
      (b, j) =>
        i === j ||
        Math.hypot(a.x - b.x, a.y - b.y) >=
          Math.min(KIND_RULES[a.kind].spacing, KIND_RULES[b.kind].spacing),
    ),
  ),
);

ok('only columns and stalagmites claim the rules that block', () =>
  Object.entries(KIND_RULES).every(([k, r]) => r.blocks === (k === 'column' || k === 'stalagmite')),
);

// ── the stamp: the whole collision story in one write ──
const before = Float32Array.from(comp.hf);
const raised = stampFormations(comp, forms);

ok('the stamp raises real ground (it is not a no-op)', () => raised > 0);

ok('every raised cell is now refused by the walk threshold', () => {
  for (let i = 0; i < comp.hf.length; i++)
    if (comp.hf[i] !== before[i] && comp.hf[i] < WALK_T) return false;
  return true;
});

ok('the raise sits just past the threshold, not at ROCK', () => BLOCK_H >= WALK_T && BLOCK_H < 0);

ok('only blockers raise anything', () => {
  const c2 = { ...comp, hf: Float32Array.from(before) };
  const r2 = stampFormations(
    c2,
    forms.filter((f) => !f.blocks),
  );
  return r2 === 0;
});

ok('the stamp is idempotent: a second pass raises nothing new', () => {
  const again = stampFormations(comp, forms);
  return again === 0;
});

// ── the ordering law: the rock exists before the navmesh reads the field ──
const scene = read('src/dungeon/cavernScene.js');
ok('formations are placed and stamped BEFORE buildDungeonNav', () => {
  const p = scene.indexOf('placeFormations(');
  const s = scene.indexOf('stampFormations(');
  const n = scene.indexOf('buildDungeonNav(');
  return p > -1 && s > p && n > s;
});

// ── S2b: the render contract ────────────────────────────────────────────────
const bake = read('tools/cavern-spritebake.mjs');
const terrain = read('src/dungeon/cavernTerrain.js');
const render = read('src/dungeon/cavernFormationRender.js');
const palette = read('src/space/formationPalette.js');

ok('THE TILT DRIFT GUARD: the bake projects in the cavern camera exactly', () => {
  // the sprite carries the projection, so if these ever part company every
  // formation leans against the ground it stands on -- silently.
  const dk = /DEPTH_K = ([\d.]+)/.exec(bake);
  const hk = /HEIGHT_K = ([\d.]+)/.exec(bake);
  const ct = /T_CT = ([\d.]+)/.exec(terrain);
  const hs = /T_HS = ([\d.]+)/.exec(terrain);
  return dk && hk && ct && hs && dk[1] === ct[1] && hk[1] === hs[1];
});

ok('the bake stays at one pixel per world unit', () => /PIXEL = 1\.0/.test(bake));

ok('the render calibrates to the FIGURE, never a typed constant', () => {
  // the yardstick error of 2026-07-24 was a typed 17; the cure is that the
  // conversion is measured off a rendered figure against PLAYER_HEIGHT_U.
  return (
    /calibrateToFigure/.test(render) &&
    /PLAYER_HEIGHT_U/.test(render) &&
    !/const FIG_H = \d+/.test(render)
  );
});

ok('the sprite takes a UNIFORM scale (no second foreshortening)', () => {
  // dw and dh both come from the same s; a T_HS applied here would double-tilt
  // the audit's prepare-once rewrite moved these into the prepared record;
  // the LAW is unchanged -- one scalar s drives both axes, no second tilt.
  return (
    /dw: Math\.round\(cellW \* s\)/.test(render) &&
    /dh: Math\.round\(cellH \* s\)/.test(render) &&
    !/dh[^\n]*T_HS/.test(render)
  );
});

ok('the atlas is reused, not re-fetched: no second loader', () => {
  return /SPRITES/.test(render) && !/new Image\(\)/.test(render) && !/fetch\(/.test(render);
});

ok('one palette law, two doors: paletteForVariant delegates to paletteForRGB', () => {
  const m = /export function paletteForVariant\(variant\) \{([\s\S]*?)\n\}/.exec(palette);
  return (
    !!m && /return paletteForRGB\(/.test(m[1]) && /export function paletteForRGB/.test(palette)
  );
});

ok('ONE PAINTER LIST: rock, foes and the player sort together by world y', () => {
  // S2b's player-split was an honest half-measure; S2d merged the three.
  // the rock jobs are held in a local now, because the perf profiler buckets props
  // apart from foes by SOURCE MEMBERSHIP -- j.kind is the formation or foe type and
  // cannot tell them apart. The law is the merge, not the spelling of it.
  const merged = /_rockJobs\.concat\(bodies\.jobs\(\)\)/.test(scene) &&
    /const _rockJobs = rocks\.jobs\(\)/.test(scene);
  // the job contract is shared across all three sources: { y, kind, draw }
  const player =
    /jobs\.push\(\{ y: sim\.player\.y, kind: 'player', draw: \(v\) => morph\.draw\(v\) \}\)/.test(
      scene,
    );
  const sorted = /jobs\.sort\(\(a, b\) => a\.y - b\.y\)/.test(scene);
  // decals under the list, tracers over it
  const order =
    scene.indexOf('bodies.drawGround(ctx)') < scene.indexOf('jobs.sort(') &&
    scene.indexOf('bodies.drawShots(ctx)') > scene.indexOf('for (const j of jobs)');
  return merged && player && sorted && order;
});

ok('the foe renderer exposes the seam the pass needs', () => {
  const b = read('src/dungeon/cavernBodies.js');
  return (
    /drawGround\(vctx\) \{/.test(b) &&
    /jobs\(\) \{/.test(b) &&
    /drawShots\(vctx\) \{/.test(b) &&
    /function drawFoeBody\(vctx, f\)/.test(b)
  );
});

ok('draw() still runs the whole roster, so nothing else had to change', () => {
  // anchored on CODE, never on a comment: this gate reads through stripCode,
  // so an earlier cut that indexed a header comment was searching text that
  // had already been removed.
  const b = read('src/dungeon/cavernBodies.js');
  return /draw\(vctx\) \{\s*R\.drawGround\(vctx\);\s*for \(const f of R\.foes\) if \(!f\.phased\) drawFoeBody\(vctx, f\);\s*R\.drawShots\(vctx\);/.test(
    b,
  );
});

// ── S2c: the crystals are real light ────────────────────────────────────────
const light = buildCrystalLight(comp, forms);
const crystals = forms.filter((f) => f.kind === 'crystal');

ok('the light field is REAL: crystals actually light the grid', () => {
  if (!crystals.length) return false;
  let lit = 0,
    peak = 0;
  for (let i = 0; i < light.length; i++) {
    if (light[i] > 0) lit++;
    if (light[i] > peak) peak = light[i];
  }
  return lit > 50 && peak > 0.5;
});

ok('a cavern with no crystals is wholly dark (the term costs nothing)', () => {
  const none = buildCrystalLight(
    comp,
    forms.filter((f) => f.kind !== 'crystal'),
  );
  return none.every((v) => v === 0);
});

ok('light never exceeds one, however crystals overlap', () => light.every((v) => v <= 1));

ok('light falls off: a cell beyond the radius of every crystal is dark', () => {
  const { GW, WXMIN, WYMIN } = comp;
  for (let i = 0; i < light.length; i++) {
    if (light[i] === 0) continue;
    const wx = WXMIN + (i % GW) * 6,
      wy = WYMIN + ((i / GW) | 0) * 6;
    if (!crystals.some((c) => Math.hypot(c.x - wx, c.y - wy) < LIGHT_R)) return false;
  }
  return true;
});

ok('the field samples the light bilinearly, and zero without one', () => {
  const f = createCavernField();
  f.setComposite(comp);
  if (f.lightAt(0, 0) !== 0) return false; // no light set yet
  f.setLight(light);
  let best = 0;
  for (const c of crystals) best = Math.max(best, f.lightAt(c.x, c.y));
  return best > 0.4;
});

const surfSrc = read('src/dungeon/cavernSurface.js');
ok('the light enters the ONE luminance sum, before the cel snap', () => {
  const i = surfSrc.indexOf('deps.lightAt(wx, wy) * LIGHT_BANDS');
  const snap = surfSrc.indexOf('bandF', i);
  return i > -1 && surfSrc.slice(0, i).includes('let bandF =') && snap > i;
});

ok('the light term is authored in 9-band units, so it skips BAND_SCALE', () =>
  /deps\.lightAt\(wx, wy\) \* LIGHT_BANDS;/.test(surfSrc),
);

ok('the scene bakes the light and hands it to the shading', () => {
  return (
    /field\.setLight\(buildCrystalLight\(comp, formations\)\)/.test(scene) &&
    /lightAt: \(x, y\) => field\.lightAt\(x, y\)/.test(scene)
  );
});

ok('the render prepares once and REUSES its job list (no per-frame garbage)', () => {
  // [[Codebase Audit 2026-07-24f]]: the first cut allocated an object AND a
  // closure per formation per frame -- 30,240 allocations a second that no
  // test could see. A formation is static; only the camera moves.
  return (
    /let prepared = null;/.test(render) &&
    /function prepare\(R, s\)/.test(render) &&
    /return prepared;/.test(render) &&
    // jobs() must not build anything per call
    !/jobs\(\) \{[\s\S]*?out\.push\(/.test(render)
  );
});

ok('the static rock is depth-sorted ONCE, not every frame', () =>
  /list\.sort\(\(a, b\) => a\.y - b\.y\);/.test(render),
);

// ── PROPS SNAP TO THE GROUND, NOT THE SCREEN (2026-07-25, Mac: prop jitter) ──
// The terrain rasterises at a SNAPPED camera then slides the image by the
// fraction the snap discarded, so the ground moves smoothly. Props were
// flooring to an ABSOLUTE PIX lattice, so they jumped 3px while the ground
// glided -- rock shivering against its own floor. Simulated across two lo
// blocks of smooth camera travel, the old rule sat up to 1.5px off the
// terrain's grid; snapping in phase sits exactly on it.
ok('the prop snap goes through the shared ground lattice, never an absolute floor', () => {
  return (
    /j\.dx = groundSnapX\(/.test(render) &&
    /j\.dy = groundSnapY\(/.test(render) &&
    !/Math\.floor\([^)]*\/ PIX\) \* PIX/.test(render)
  );
});

ok('EVERY ground-standing sprite snaps through the same pair', () => {
  // props, the figure, the foes, their shadows and the volleys -- one lattice,
  // so none can drift from the floor or from each other. The law is the ABSENCE
  // of the absolute form: one `Math.floor(v / PIX) * PIX` left in these files is
  // the jitter coming back. An earlier cut only checked that groundSnap appeared
  // SOMEWHERE and stayed green with a site regressed -- the probe-that-measures-
  // nothing trap, caught by breaking it on purpose.
  return [
    'src/dungeon/cavernFormationRender.js',
    'src/dungeon/cavernPlayer.js',
    'src/dungeon/cavernBodies.js',
  ].every((f) => {
    const src = read(f);
    return /groundSnap[XY]\(/.test(src) && !/Math\.floor\([^;]*\/ PIX\) \* PIX/.test(src);
  });
});

ok('the lattice lives in the terrain, which owns the slide', () => {
  const t = read('src/dungeon/cavernTerrain.js');
  return /export function groundSnapX/.test(t) && /slideX = offX;/.test(t);
});

ok('a prop lands EXACTLY on the ground grid for any camera phase', () => {
  const PIX = 3,
    ZV = 1.45,
    ZVL = ZV / PIX;
  let worst = 0;
  for (let i = 0; i <= 240; i++) {
    const camX = i * 0.037;
    const ox = (camX - Math.floor(camX * ZVL) / ZVL) * ZV;
    const sx = 300 - camX * ZV;
    const dx = Math.floor((sx + ox) / PIX) * PIX - ox;
    const off = (((dx + ox) % PIX) + PIX) % PIX;
    worst = Math.max(worst, Math.min(off, PIX - off));
  }
  return worst < 1e-9;
});

ok('terrain renders BEFORE the sprites that snap to its lattice', () => {
  const t = scene.indexOf('terrain.render(');
  const j = scene.indexOf('rocks.jobs()');
  return t > -1 && j > t;
});

console.log(`cavern-formations: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
