// ─────────────────────────────────────────────────────────────────────────
// MONOLITH SURVEY (Gate Housekeeping Arc S4) — read-only instrument.
//
// Ranks every src module for the refactor ledger on the axes the arc names:
// SIZE (lines), CHURN (commits touching it + lines changed, whole history),
// FAN-IN / FAN-OUT (import graph), and GATE REACH (DIRECT: a suite imports
// it; TRANSITIVE: reachable from a suite-imported module — the fifth audit's
// corrected metric; DARK: neither). Fault history is not computable from the
// tree and is layered on in the ledger doc from the audit record.
//
// The composite is a PROPOSAL, stated so it can be argued with:
//   score = kloc * (1 + commits/20) * reachFactor
// where reachFactor is 1.0 for DIRECT, 1.15 TRANSITIVE, 1.3 DARK — an
// unreached module is riskier to restructure, which RAISES its priority for
// gaining a net before any split.
//
// Usage: node test-harness/monolith-survey.mjs [--top N]
// ─────────────────────────────────────────────────────────────────────────
import { execSync } from 'child_process';
import { readFileSync, readdirSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, relative, resolve } from 'path';
import { stripCode } from './lib/harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const TOP = (() => {
  const i = process.argv.indexOf('--top');
  return i >= 0 ? +process.argv[i + 1] : 15;
})();

// ── every src module + line count ──
const files = [];
(function walk(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs)$/.test(p)) files.push(p);
  }
})(join(root, 'src'));
const rel = (p) => relative(root, p).replace(/\\/g, '/');
const lines = Object.fromEntries(files.map((f) => [rel(f), readFileSync(f, 'utf8').split('\n').length]));

// ── churn from git, whole history ──
const churn = {}; // rel -> { commits, plus, minus }
const log = execSync('git log --format=%x40 --numstat -- src', { cwd: root, maxBuffer: 64e6 }).toString();
let seenInCommit = new Set();
for (const line of log.split('\n')) {
  if (line === '@') {
    seenInCommit = new Set();
    continue;
  }
  const m = line.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
  if (!m) continue;
  const f = m[3];
  const c = (churn[f] ??= { commits: 0, plus: 0, minus: 0 });
  if (!seenInCommit.has(f)) {
    c.commits++;
    seenInCommit.add(f);
  }
  if (m[1] !== '-') c.plus += +m[1];
  if (m[2] !== '-') c.minus += +m[2];
}

// ── import graph over src (comment-stripped, per the law) ──
const imports = {}; // rel -> Set(rel)
for (const f of files) {
  const t = stripCode(readFileSync(f, 'utf8'));
  const out = new Set();
  for (const m of t.matchAll(
    /from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]|new Worker\(\s*new URL\(\s*['"]([^'"]+)['"]/g,
  )) {
    const spec = m[1] || m[2] || m[3]; // a worker spawned by URL is reached, not dark
    if (!spec || !spec.startsWith('.')) continue;
    let p = resolve(dirname(f), spec);
    if (!/\.(js|mjs)$/.test(p)) p += '.js';
    const r = rel(p);
    if (r in lines) out.add(r);
  }
  imports[rel(f)] = out;
}
const fanIn = {};
for (const [f, outs] of Object.entries(imports))
  for (const o of outs) fanIn[o] = (fanIn[o] || 0) + 1;

// ── gate reach: DIRECT (a suite imports it), then transitive closure ──
const testDir = join(here, 'tests');
const direct = new Set();
for (const tf of readdirSync(testDir).filter((f) => f.endsWith('.mjs'))) {
  const t = stripCode(readFileSync(join(testDir, tf), 'utf8'));
  for (const m of t.matchAll(/['"](\.\.\/\.\.\/src\/[^'"]+)['"]/g)) {
    let p = resolve(testDir, m[1]);
    if (!/\.(js|mjs)$/.test(p)) p += '.js';
    const r = rel(p);
    if (r in lines) direct.add(r);
  }
}
const reached = new Set(direct);
let grew = true;
while (grew) {
  grew = false;
  for (const f of reached)
    for (const o of imports[f] || [])
      if (!reached.has(o)) {
        reached.add(o);
        grew = true;
      }
}
const reachOf = (f) => (direct.has(f) ? 'DIRECT' : reached.has(f) ? 'TRANSITIVE' : 'DARK');

// ── the proposal score + report ──
const rows = Object.keys(lines).map((f) => {
  const c = churn[f] || { commits: 0, plus: 0, minus: 0 };
  const reach = reachOf(f);
  const rf = reach === 'DIRECT' ? 1.0 : reach === 'TRANSITIVE' ? 1.15 : 1.3;
  const score = (lines[f] / 1000) * (1 + c.commits / 20) * rf;
  return { f, lines: lines[f], ...c, fanIn: fanIn[f] || 0, fanOut: imports[f].size, reach, score };
});
rows.sort((a, b) => b.score - a.score);

console.log(
  'module'.padEnd(40),
  'lines'.padStart(6),
  'cmts'.padStart(5),
  '+/-'.padStart(12),
  'in'.padStart(3),
  'out'.padStart(4),
  ' reach'.padEnd(11),
  'score'.padStart(6),
);
for (const r of rows.slice(0, TOP))
  console.log(
    r.f.padEnd(40),
    String(r.lines).padStart(6),
    String(r.commits).padStart(5),
    `+${r.plus}/-${r.minus}`.padStart(12),
    String(r.fanIn).padStart(3),
    String(r.fanOut).padStart(4),
    (' ' + r.reach).padEnd(11),
    r.score.toFixed(1).padStart(6),
  );
const dark = rows.filter((r) => r.reach === 'DARK');
console.log(`\ndark set: ${dark.length} modules, ${dark.reduce((s, r) => s + r.lines, 0)} lines`);
