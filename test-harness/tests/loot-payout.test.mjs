// The loot payout contract. Run: node test-harness/tests/loot-payout.test.mjs
//
// surfaceWorld buffers loot and the scene banks it. That handoff is a two-sided contract
// with nothing checking either side, and it was broken in both places at once:
//
//   takePendingLoot() returned early unless glint or cores were pending, so a
//   MATERIAL-ONLY payout -- which is exactly what a survived extraction wave produces --
//   returned null and was dropped.
//
//   the object it returned omitted material and materialId entirely, so the scene's
//   `if (loot.material > 0 && loot.materialId)` could never be true even when something
//   else came along with it.
//
// Nothing failed. No gate went red. The ore left the ground -- depositNode.units was
// decremented, depositWorked recorded, E.mined advanced -- and never arrived. The danger
// meter never ratcheted either, because raiseDanger sits inside the same block.
//
// The lesson this encodes: a producer and a consumer that agree in prose and disagree in
// shape will not announce themselves. So this asserts the SHAPE both sides rely on,
// rather than that some function ran.
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// STRIP COMMENTS FIRST. The first version of this gate did not, and its own explanatory
// prose inside takePendingLoot -- which necessarily names `material` while describing the
// bug -- satisfied the very assertion meant to catch that bug. Both break-proofs passed
// green against deliberately broken code. A gate that matches its own documentation is
// worse than no gate: it reports confidence it has not earned.
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
const world = strip(readFileSync(join(root, 'src', 'space', 'surfaceWorld.js'), 'utf8'));
const scene = strip(readFileSync(join(root, 'src', 'space', 'surfaceScene.js'), 'utf8'));

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let r = false;
  let err = null;
  try {
    r = fn();
  } catch (e) {
    err = e;
  }
  if (r === true) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}${err ? ' -- ' + err.message : ''}`);
  }
}

// the function body, to its closing brace
function bodyOf(src, name) {
  const at = src.indexOf(`function ${name}(`);
  if (at < 0) return '';
  let d = 0;
  const open = src.indexOf('{', at);
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') {
      d--;
      if (d === 0) return src.slice(at, i + 1);
    }
  }
  return '';
}

const take = bodyOf(world, 'takePendingLoot');

ok('takePendingLoot was found', () => take.length > 40);

// ── every buffered field must survive the handoff ──────────────────────────
for (const field of ['glint', 'cores', 'material', 'materialId']) {
  ok(`the payout carries ${field}`, () => new RegExp(`\\b${field}\\s*:`).test(take));
}

// ── and every buffered field must be CLEARED, or it pays out twice ─────────
for (const field of ['glint', 'cores', 'material', 'materialId']) {
  ok(`${field} is reset after being taken`, () =>
    new RegExp(`pendingLoot\\.${field}\\s*=`).test(take),
  );
}

// THE FAULT ITSELF. The early return decides whether anything is pending at all, so
// omitting a field there discards it silently rather than returning a zero.
ok('the "nothing pending" check considers material, not just glint and cores', () => {
  const early = take.slice(0, take.indexOf('const out'));
  return /material/.test(early);
});

// ── the consumer's side of the same contract ───────────────────────────────
// The scene reads these off the returned object. If the producer stops sending them the
// reads become dead code, which is what happened.
ok('the scene reads material off the payout', () => /loot\.material/.test(scene));
ok('the scene reads materialId off the payout', () => /loot\.materialId/.test(scene));

ok('taking ore ratchets the danger meter', () => {
  // raiseDanger must sit where a material payout reaches it
  const at = scene.indexOf('loot.material');
  if (at < 0) return false;
  return /raiseDanger/.test(scene.slice(at, at + 900));
});

// ── the fields the producer buffers must be the fields it declares ─────────
ok('every field on the pendingLoot buffer is delivered', () => {
  const decl = world.match(/const pendingLoot = \{([^}]*)\}/);
  if (!decl) return false;
  const fields = decl[1]
    .split(',')
    .map((s) => s.split(':')[0].trim())
    .filter(Boolean);
  return fields.every((f) => new RegExp(`\\b${f}\\s*:`).test(take));
});

console.log(`loot-payout: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
