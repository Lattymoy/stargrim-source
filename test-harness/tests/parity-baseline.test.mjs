// ─────────────────────────────────────────────────────────────────────────
// PARITY PARTITION + OWNERS GATE (Gate Housekeeping Arc S1).
//
// (1) The golden's partition is exact: every scenario the harness captures
// lives in exactly ONE group, every group has a baseline file, and each
// file's hash keys are exactly its group's scenarios. The scenario list is
// read from the harness SOURCE and the groups from the SAME module the
// harness imports -- so this gate cannot drift onto a copy.
// (2) The harness refuses a bare --update (the collision killer).
// (3) OWNERS is a bijection with tests/: a new suite without an owner, or a
// row for a deleted suite, fails red.
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, readdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { GROUPS } from '../lib/parityGroups.mjs';
import { harness, stripCode } from '../lib/harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const th = join(here, '..');
const t = harness('parity-baseline');
const ok = t.ok;

const harnessRaw = readFileSync(join(th, 'surface-parity.mjs'), 'utf8');
const harnessCode = stripCode(harnessRaw);
// scenario names are data: every `name: 'X'` in the SCENARIOS block
const scenarioNames = [...harnessCode.matchAll(/name:\s*'([^']+)'/g)].map((m) => m[1]);

ok('the harness still declares scenarios this gate can see', () => scenarioNames.length >= 20);

ok('every scenario lives in exactly one group, and no group holds a stranger', () => {
  const all = Object.values(GROUPS).flat();
  const set = new Set(all);
  if (set.size !== all.length) return false; // duplicate across groups
  const names = new Set(scenarioNames);
  return all.every((n) => names.has(n)) && scenarioNames.every((n) => set.has(n));
});

ok('every group has a baseline file whose keys are exactly its scenarios', () => {
  for (const [g, names] of Object.entries(GROUPS)) {
    const f = join(th, 'baselines', 'surface-render', g + '.json');
    if (!existsSync(f)) return false;
    const keys = Object.keys(JSON.parse(readFileSync(f, 'utf8')).hashes).sort();
    if (keys.join('|') !== [...names].sort().join('|')) return false;
  }
  return true;
});

ok('the harness imports the shared partition (no private copy)', () => {
  return /from '\.\/lib\/parityGroups\.mjs'/.test(harnessCode) && !/const GROUPS\s*=/.test(harnessCode);
});

ok('a bare --update is refused', () => {
  return /refusing --update without a group/.test(harnessCode) && /process\.exit\(1\)/.test(harnessCode);
});

const ownersRaw = readFileSync(join(th, 'OWNERS.md'), 'utf8');
const ownedRows = [...ownersRaw.matchAll(/^\|\s*(\S+\.test\.mjs)\s*\|\s*(\S+)\s*\|$/gm)];
const suiteFiles = readdirSync(join(th, 'tests')).filter((f) => f.endsWith('.test.mjs'));

ok('OWNERS <-> tests/ is a bijection with no UNASSIGNED', () => {
  const owned = new Set(ownedRows.map((m) => m[1]));
  if (ownedRows.some((m) => m[2] === 'UNASSIGNED')) return false;
  return (
    owned.size === ownedRows.length &&
    suiteFiles.every((f) => owned.has(f)) &&
    [...owned].every((f) => suiteFiles.includes(f))
  );
});

t.done();
