// FUNCTIONS NOTHING CALLS — verbose formatter over the single-homed scan
// (lib/deadScan.mjs; the dead-code GATE consumes the same one, so the two can
// never disagree — the disagreement happened once, 2026-07-22, and this is
// the fix). Counting is deliberately blunt: a name appearing exactly once in
// the scanned trees is its own declaration and nothing else. A lead
// generator, not a verdict.
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { deadScan } from './lib/deadScan.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hits = deadScan(root);
console.log('FUNCTIONS NOTHING CALLS\n');
const byFile = {};
for (const h of hits) (byFile[h.file] ??= []).push(h.name);
for (const f of Object.keys(byFile).sort()) console.log(`  ${f}\n      ${byFile[f].join(', ')}`);
console.log(`\n  ${hits.length} across ${Object.keys(byFile).length} files.`);
