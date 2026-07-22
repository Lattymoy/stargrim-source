// ─────────────────────────────────────────────────────────────────────────
// PRE-COMMIT HOOK GATE (Gate Housekeeping Arc S8). The hook is config, and
// config regresses silently: this asserts the hook still carries the tree-wide
// marker scan and the bible gate, so removing either fails red instead of
// waiting for the next pushed-markers incident. Comments are stripped first --
// this file's own prose names the patterns it demands.
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    console.log('       ' + e.message);
  }
  console.log(`  ${r ? 'ok  ' : 'FAIL'} ${name}`);
  r ? pass++ : fail++;
};

const raw = readFileSync(join(root, '.husky', 'pre-commit'), 'utf8');
const hook = raw
  .split('\n')
  .filter((l) => !/^\s*#/.test(l))
  .join('\n');

ok('the hook scans the whole tree for conflict markers and blocks on a hit', () => {
  return (
    /grep -rln/.test(hook) &&
    /<<<<<<+/.test(hook) &&
    /docs\//.test(hook) &&
    /test-harness\//.test(hook) &&
    /exit 1/.test(hook)
  );
});

ok('the bible gate rides the hook', () => {
  return /node test-harness\/tests\/bible\.test\.mjs/.test(hook) && /\|\|\s*exit 1/.test(hook);
});

ok('lint/format/typecheck still run (npm run check survives the hardening)', () => {
  return /npm run check/.test(hook);
});

console.log(`precommit-hook: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
