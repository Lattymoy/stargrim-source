// ─────────────────────────────────────────────────────────────────────────
// DEAD CODE GATE (Gate Housekeeping Arc S6). The uncalled-function scan runs
// against the KNOWN ledger: any hit not carrying a verdict fails red the day
// it lands, instead of accumulating for the next audit. The scan is
// single-homed in lib/deadScan.mjs (the instrument reads the same one -- Gate
// Laws #2, no copies).
// ─────────────────────────────────────────────────────────────────────────
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { deadScan } from '../lib/deadScan.mjs';
import { KNOWN_DEAD } from '../lib/knownDead.mjs';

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

const hits = deadScan(root);

ok('every uncalled function carries a KNOWN verdict', () => {
  const unruled = hits.filter((h) => !(KNOWN_DEAD[h.file] && KNOWN_DEAD[h.file][h.name]));
  if (unruled.length)
    console.log('       ' + unruled.map((h) => `${h.file}:${h.name}`).join(', '));
  return unruled.length === 0;
});

ok('no KNOWN verdict outlives its subject (a wired or deleted name leaves the ledger)', () => {
  const live = new Set(hits.map((h) => `${h.file}|${h.name}`));
  const stale = [];
  for (const [f, names] of Object.entries(KNOWN_DEAD))
    for (const n of Object.keys(names)) if (!live.has(`${f}|${n}`)) stale.push(`${f}:${n}`);
  if (stale.length) console.log('       ' + stale.join(', '));
  return stale.length === 0;
});

console.log(`dead-code: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
