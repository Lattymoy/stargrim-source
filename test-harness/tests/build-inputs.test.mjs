// THE BUILD INPUTS RESOLVE.
//
// `test:fast` never builds the bundle, so for a while main could not deploy at all and all 88
// suites stayed green. e809e96e shelved settlements at Mac's word and deleted
// src/space/roadModels.js and src/space/roadNetwork.js, but three prototypes registered in
// vite.config's rollupOptions.input went on importing them, and `vite build` failed outright.
// A failed deploy leaves gh-pages on the previous commit, which [[Critical Rules]] calls
// urgent -- and nothing in the suite could see it.
//
// A full `vite build` here would be the real proof but costs far more than the whole suite.
// This is the cheap half that catches the actual failure mode: a registered entry point whose
// relative imports do not exist on disk.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { harness, allOf, stripCode } from '../lib/harness.mjs';

const t = harness('build-inputs');

const cfg = readFileSync('vite.config.js', 'utf8');
// commented-out entries are deliberately unregistered and must NOT be checked
const INPUTS = [
  ...cfg.matchAll(/^\s*(?!\s*\/\/)\s*\w+:\s*resolve\(__dirname,\s*'([^']+)'\)/gm),
].map((m) => m[1]);

t.ok('the input list was actually parsed out of vite.config', () => INPUTS.length > 20);

t.ok('every registered entry point exists on disk', () => allOf(INPUTS, (p) => existsSync(p)));

const brokenImports = [];
for (const rel of INPUTS) {
  if (!existsSync(rel)) continue;
  const html = readFileSync(rel, 'utf8');
  for (const m of html.matchAll(/from\s+'([^']+\.js)'/g)) {
    const spec = m[1];
    if (!spec.startsWith('.')) continue; // bare specifiers are node_modules, not ours
    if (!existsSync(normalize(join(dirname(rel), spec)))) brokenImports.push(`${rel} -> ${spec}`);
  }
}

t.ok(
  'every relative import in every registered entry point resolves',
  () => brokenImports.length === 0,
);

// The scan is worthless if it reads nothing, and an empty INPUTS list would satisfy the
// assertion above trivially. Prove it is looking at real imports.
t.ok('the scan actually reads imports rather than passing on an empty set', () => {
  let seen = 0;
  for (const rel of INPUTS) {
    if (!existsSync(rel)) continue;
    seen += [...stripCode(readFileSync(rel, 'utf8')).matchAll(/from\s+'(\.[^']+\.js)'/g)].length;
  }
  return seen > 50;
});

t.done();
