// Which gates read SOURCE, and can any of them match their own comments?
//
// Run: node test-harness/gate-hollowness.mjs
//
// A gate that scans source text for a forbidden pattern has a specific failure mode: its
// own explanatory prose necessarily NAMES the thing it forbids, so if it does not strip
// comments before matching, the comment satisfies the assertion and the gate passes
// against broken code.
//
// This is not hypothetical. It has happened twice in this repo, both times caught only by
// the break-proof rather than by review:
//
//   wreck-render.test.mjs was written WITH a strip, and the comment explaining why says a
//   gate matching its own documentation is worthless.
//
//   loot-payout.test.mjs was written a day later WITHOUT one, and two deliberate breaks
//   passed green because the word `material` appeared in the prose describing the bug.
//
// So the risk is real, recurring, and invisible to a green suite. This finds every gate
// exposed to it.
import { readdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, basename } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'test-harness', 'tests');

// A gate reads source if it pulls a .js file off disk rather than importing it.
const READS_SOURCE = /readFileSync\([^)]*\.js|readFileSync\([^)]*join\(/;
// and it is protected if it strips comments before matching
const STRIPS = /replace\(\s*\/\\\/\\\*|\/\*[\s\S]*?\*\/\/g|stripComments|const strip\s*=/;

const rows = [];
for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs'))) {
  const src = readFileSync(join(dir, f), 'utf8');
  if (!READS_SOURCE.test(src)) continue;
  const strips = STRIPS.test(src);
  // how many regex/indexOf probes run against the loaded text
  const probes = (src.match(/\.test\(|\.match\(|\.indexOf\(|\.includes\(/g) || []).length;
  rows.push({ f, strips, probes });
}

rows.sort((a, b) => Number(a.strips) - Number(b.strips) || b.probes - a.probes);

console.log('SOURCE-SCANNING GATES\n');
console.log('  gate                                  strips comments   probes');
for (const r of rows) {
  console.log(
    `  ${basename(r.f).padEnd(38)}${(r.strips ? 'yes' : 'NO').padEnd(18)}${String(r.probes).padStart(6)}`,
  );
}

const exposed = rows.filter((r) => !r.strips);
console.log('');
console.log(`  ${rows.length} gates read source; ${exposed.length} do not strip comments first.`);
if (exposed.length) {
  console.log('');
  console.log('  EXPOSED. Each of these can be satisfied by its own explanatory prose:');
  for (const r of exposed) console.log(`    ${r.f}`);
  console.log('');
  console.log('  Not every one is actually hollow -- a gate whose comments happen not to');
  console.log('  contain the matched token is fine by luck. But it is fine by LUCK, and the');
  console.log('  next comment edit removes the luck without failing anything.');
}
