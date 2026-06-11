// morphgen harness — the procedural Morph genome's invariants.
// Pure node, deterministic, fast. Run: node test-harness/tests/morphgen.test.mjs
import {
  generateMorphSpec,
  emitDetails,
  applyShape,
  specSummary,
  ARCHETYPE_IDS,
  TIER_IDS,
  ARCHETYPES,
} from '../../prototypes/morphgen.js';
import { makePalette, buildRover, buildWalker, buildShip } from '../../prototypes/rover.js';

let pass = 0,
  fail = 0;
function assert(ok, label, detail) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL: ' + label + (detail ? ' -- ' + detail : ''));
  }
}
const isRGB = (c) =>
  Array.isArray(c) && c.length === 3 && c.every((v) => Number.isInteger(v) && v >= 0 && v <= 255);

// ── 1. determinism: the same seed is the same machine, forever ──
{
  const a = generateMorphSpec(123456789);
  const b = generateMorphSpec(123456789);
  assert(JSON.stringify(a) === JSON.stringify(b), 'determinism: same seed, same spec');
  const c = generateMorphSpec(123456790);
  assert(JSON.stringify(a) !== JSON.stringify(c), 'determinism: adjacent seed differs');
}

// ── 2. structural integrity across a wide seed sweep ──
{
  const CKEYS = Object.keys(makePalette('ALLIANCE'));
  let ok = true,
    why = '';
  for (let i = 0; i < 500 && ok; i++) {
    const sp = generateMorphSpec((i * 2654435761) >>> 0);
    for (const k of CKEYS)
      if (!isRGB(sp.palette[k])) {
        ok = false;
        why = 'palette.' + k + ' seed ' + i;
      }
    if (!isRGB(sp.fx.plasma) || !isRGB(sp.fx.glow) || sp.fx.flame.length !== 4) {
      ok = false;
      why = 'fx seed ' + i;
    }
    if (!ARCHETYPE_IDS.includes(sp.archetype) || !TIER_IDS.includes(sp.tier)) {
      ok = false;
      why = 'identity seed ' + i;
    }
    if (!(sp.shape.scale > 0.8 && sp.shape.scale < 1.3)) {
      ok = false;
      why = 'shape seed ' + i;
    }
    if (!/^[A-Z]+-\d+ [A-Z]+$/.test(sp.name)) {
      ok = false;
      why = 'name "' + sp.name + '" seed ' + i;
    }
  }
  assert(ok, 'sweep: 500 seeds structurally sound', why);
}

// ── 3. forced tier + archetype are honored ──
{
  let ok = true;
  for (const t of TIER_IDS)
    for (const a of ARCHETYPE_IDS) {
      const sp = generateMorphSpec(42, { tier: t, archetype: a });
      if (sp.tier !== t || sp.archetype !== a) ok = false;
    }
  assert(ok, 'opts: forced tier + archetype honored across the full grid');
}

// ── 4. tier distribution lands in the published bands ──
{
  const n = { NORMAL: 0, ALIEN: 0, EXOTIC: 0 };
  for (let i = 0; i < 3000; i++) n[generateMorphSpec((i * 747796405 + 1) >>> 0).tier]++;
  assert(
    n.NORMAL > 1800 && n.ALIEN > 540 && n.EXOTIC > 80 && n.EXOTIC < 380,
    'tiers: 68/26/6 distribution holds',
    JSON.stringify(n),
  );
}

// ── 5. details emit well-formed faces on every form, every archetype ──
{
  const C = makePalette('ALLIANCE');
  const goodFace = (f) =>
    f &&
    Array.isArray(f.p) &&
    f.p.length === 4 &&
    f.p.every((pt) => pt.length === 3 && pt.every(Number.isFinite)) &&
    isRGB(f.b) &&
    Array.isArray(f.n) &&
    f.w === null;
  let ok = true,
    why = '';
  for (let i = 0; i < ARCHETYPES.length && ok; i++) {
    const sp = generateMorphSpec(900 + i, { archetype: ARCHETYPE_IDS[i], tier: 'EXOTIC' });
    const sets = {
      buggy: buildRover(C),
      bot: buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0 }),
      ship: buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }),
    };
    for (const form of ['buggy', 'bot', 'ship']) {
      const base = sets[form].length;
      emitDetails(sets[form], form, sp);
      if (sets[form].length <= base) {
        ok = false;
        why = ARCHETYPE_IDS[i] + ' ' + form + ' emitted nothing';
      }
      for (let j = base; j < sets[form].length && ok; j++)
        if (!goodFace(sets[form][j])) {
          ok = false;
          why = ARCHETYPE_IDS[i] + ' ' + form + ' malformed face';
        }
    }
  }
  assert(ok, 'details: every archetype emits well-formed faces on all 3 forms', why);
}

// ── 6. shape: ground contact preserved, pose anchors scale in lockstep ──
{
  const sp = generateMorphSpec(7, { tier: 'EXOTIC' });
  const C = makePalette('ALLIANCE');
  const faces = buildRover(C);
  let minZ0 = 1e9;
  for (const f of faces) for (const p of f.p) minZ0 = Math.min(minZ0, p[2]);
  const anchor = [10, -5, 8];
  const tip = [1, 2, 3];
  applyShape(faces, sp, [anchor, [tip]]);
  let minZ1 = 1e9,
    sampled = null;
  for (const f of faces)
    for (const p of f.p) {
      minZ1 = Math.min(minZ1, p[2]);
      if (!sampled) sampled = p;
    }
  const sz = sp.shape.scale * sp.shape.height;
  assert(
    Math.abs(minZ1 - minZ0 * sz) < 1e-9,
    'shape: ground plane scales about z=0 (no sink/float)',
  );
  assert(
    Math.abs(anchor[0] - 10 * sp.shape.scale) < 1e-9 && Math.abs(tip[2] - 3 * sz) < 1e-9,
    'shape: pose anchors (point + array forms) scale in lockstep with the body',
  );
}

// ── 7. NORMAL tier keeps the locked effect identities ──
{
  let ok = true;
  for (let i = 0; i < 200; i++) {
    const sp = generateMorphSpec((i * 69069 + 5) >>> 0, { tier: 'NORMAL' });
    if (sp.fx.plasma.join() !== '125,232,243') ok = false; // the locked blade cyan
    if (sp.palette.light.join() !== '255,236,170') ok = false; // the locked warm lamp
  }
  assert(ok, 'NORMAL tier: plasma + lamp stay the locked identities');
}

// ── 8. spec summary is paste-ready ──
{
  const t = specSummary(generateMorphSpec(99));
  assert(
    t.startsWith('// Morph genome capture\nconst morphSpec = {') && t.endsWith(';\n'),
    'specSummary: house-format JS literal',
  );
}

console.log(`\nmorphgen: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
