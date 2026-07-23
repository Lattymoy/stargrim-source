// ─────────────────────────────────────────────────────────────────────────
// DEAD CODE GATE (Gate Housekeeping Arc S6). The uncalled-function scan runs
// against the KNOWN ledger: any hit not carrying a verdict fails red the day
// it lands, instead of accumulating for the next audit. The scan is
// single-homed in lib/deadScan.mjs (the instrument reads the same one -- Gate
// Laws #2, no copies).
// ─────────────────────────────────────────────────────────────────────────
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'url';
import { harness } from '../lib/harness.mjs';
import { dirname, join } from 'path';
import { deadScan } from '../lib/deadScan.mjs';
import { KNOWN_DEAD } from '../lib/knownDead.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const t = harness('dead-code');
const ok = t.ok;

const hits = deadScan(root);

ok('every uncalled function carries a KNOWN verdict', () => {
  const unruled = hits.filter((h) => !(KNOWN_DEAD[h.file] && KNOWN_DEAD[h.file][h.name]));
  if (unruled.length)
    console.log('       ' + unruled.map((h) => `${h.file}:${h.name}`).join(', '));
  return unruled.length === 0;
});

ok('every ledger key names a file that exists, and none is an empty shell', () => {
  // the roadNetwork.js shell survived both laws below: its names were removed
  // but the empty key stayed, then the file itself was deleted -- and an
  // object with no names is invisible to a per-name orphan scan
  const bad = [];
  for (const [f, names] of Object.entries(KNOWN_DEAD)) {
    if (Object.keys(names).length === 0) bad.push(f + ' (empty shell)');
    else if (!existsSync(join(root, f))) bad.push(f + ' (file gone)');
  }
  if (bad.length) console.log('       ' + bad.join(', '));
  return bad.length === 0;
});

ok('no KNOWN verdict outlives its subject (a wired or deleted name leaves the ledger)', () => {
  const live = new Set(hits.map((h) => `${h.file}|${h.name}`));
  const stale = [];
  for (const [f, names] of Object.entries(KNOWN_DEAD))
    for (const n of Object.keys(names)) if (!live.has(`${f}|${n}`)) stale.push(`${f}:${n}`);
  if (stale.length) console.log('       ' + stale.join(', '));
  return stale.length === 0;
});

t.done();
