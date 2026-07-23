// ─────────────────────────────────────────────────────────────────────────
// GATE HOLLOWNESS LAW (Gate Housekeeping Arc S2), promoted from the
// on-demand instrument this file supersedes.
//
// The law: a suite that READS source and PATTERN-MATCHES it must run the
// text through the canonical strip (stripCode / stripSh in lib/harness.mjs)
// first -- otherwise the suite's own prose, or the source's, can satisfy the
// assertion. Twice on the record a gate passed on the comment describing the
// bug it existed to catch. Legitimate exceptions carry a VISIBLE waiver
// (a line-start comment: hollowness-
// exempt: <reason>) which this gate counts and reports rather
// than letting them vanish.
//
// The detector is itself proven BOTH WAYS on planted fixtures (07-22b's
// false-red lesson): a planted violation must be flagged, planted innocence
// must not.
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { stripCode } from '../lib/harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const th = join(here, '..');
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

// The analyzer. Works on STRIPPED suite text so a suite cannot satisfy or
// dodge the law from its own comments; the waiver token is read from the RAW
// text, deliberately -- a waiver is prose and must stay visible as prose.
const analyze = (raw) => {
  const code = stripCode(raw);
  const waived = /^\/\/ hollowness-exempt:/m.test(raw);
  const reads = /readFileSync\s*\(/.test(code);
  const strips = /\bstripCode\b|\bstripSh\b/.test(code);
  return { reads, strips, waived };
};

const suiteFiles = readdirSync(join(th, 'tests')).filter((f) => f.endsWith('.mjs'));
const verdicts = suiteFiles.map((f) => ({
  f,
  ...analyze(readFileSync(join(th, 'tests', f), 'utf8')),
}));
const violations = verdicts.filter((v) => v.reads && !v.strips && !v.waived);
const waivers = verdicts.filter((v) => v.waived);

ok('every source-reading suite strips through the canonical helper (or carries a visible waiver)', () => {
  if (violations.length) console.log('       ' + violations.map((v) => v.f).join(', '));
  return violations.length === 0;
});

ok('waivers stay rare and visible (reported here, never silent)', () => {
  console.log('       waivers: ' + (waivers.map((v) => v.f).join(', ') || 'none'));
  return waivers.length <= 3;
});

// ── the detector proven both ways on planted fixtures ──
const fx = (n) => readFileSync(join(th, 'fixtures', 'hollowness', n), 'utf8');

ok('the detector flags the planted violation', () => {
  const v = analyze(fx('bad-fixture.txt'));
  return v.reads && !v.strips && !v.waived;
});

ok('the detector clears the planted innocence', () => {
  const v = analyze(fx('good-fixture.txt'));
  return v.reads && v.strips;
});

console.log(`gate-hollowness: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
