// hollowness-exempt: reads markdown docs, not source; code-comment stripping does not apply
// BIBLE HYGIENE. Run: node test-harness/tests/bible.test.mjs
//
// The 2026-07-21 cleanup found the bible declaring doc status in THREE different shapes
// -- `**Status:** X`, `**STATUS: X**`, and inside the H1 title -- with twelve docs
// declaring none at all, five of them arcs. A reader opening a doc could not tell whether
// it described live design or a corpse without reading to the end, and neither could a
// grep. Normalised to one shape; this keeps it there.
//
// It also gates the thing that made the cleanup expensive: the bible cites code by path
// constantly (1,151 citations), and those rot silently when a module is renamed or
// deleted. Most stale ones are CORRECT -- a doc recording a deletion should name the
// deleted file -- so this cannot simply forbid missing paths. It forbids the specific
// shape that is always wrong: a doc claiming in the PRESENT TENSE that a file which does
// not exist is still doing something. Sound.md carried three of those in one sentence
// (an asset, its consumer and its audition page, none of which existed).
import { readFileSync, readdirSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, basename } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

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

const docs = [];
(function walk(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.md')) docs.push(p);
  }
})(join(root, 'docs', 'bible'));

// The index folder is navigation, not design: the Dashboard, the vision and the
// graveyard describe the whole tree rather than a state of their own.
const EXEMPT = new Set(['Dashboard.md', 'Game Vision.md', 'abandoned-explorations.md']);

ok('every bible doc declares a status in the canonical shape', () => {
  const missing = docs.filter((d) => {
    if (EXEMPT.has(basename(d))) return false;
    const head = readFileSync(d, 'utf8').split('\n').slice(0, 12).join('\n');
    return !/^\*\*Status:\*\*/m.test(head);
  });
  if (missing.length) console.log('       ' + missing.map((d) => basename(d)).join(', '));
  return missing.length === 0;
});

ok('no doc declares status in a non-canonical shape', () => {
  const odd = docs.filter((d) => {
    const head = readFileSync(d, 'utf8').split('\n').slice(0, 12).join('\n');
    if (/^\*\*Status:\*\*/m.test(head)) return false;
    return (
      /\*\*STATUS:?[^*]*\*\*/i.test(head) ||
      /^#\s.*\s[—-]+\s*(REVERTED|SHIPPED|COMPLETE)/im.test(head)
    );
  });
  if (odd.length) console.log('       ' + odd.map((d) => basename(d)).join(', '));
  return odd.length === 0;
});

// NOT GATED: present-tense claims about missing files.
// The cleanup found a real instance of this -- Sound.md asserting that an asset, its
// consumer and its audition page were all still in the tree when none of the three
// existed -- and a verb-proximity heuristic was written for it. It was DROPPED because it
// fired on correct docs: the Dashboard's systems table puts "LIVE" and a list of real
// module paths on one long row, and any rule loose enough to catch a prose claim also
// catches a table cell. Of 1,151 file citations, 106 point at nothing and nearly all are
// CORRECT -- a doc recording a deletion must name the deleted file, a plan must name the
// file it will create, and Surface Survival says outright that no outfit system exists.
// Telling those apart needs the sentence's meaning, not its verbs, so it stays a
// judgement made during audits rather than a gate that cries wolf. Three audits running
// have found that an assertion which does not test what it claims is worse than none.

ok('every wikilink resolves', () => {
  const titles = new Set(docs.map((d) => basename(d, '.md')));
  const bad = [];
  for (const d of docs) {
    for (const m of readFileSync(d, 'utf8').matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) {
      const t = m[1].trim();
      if (titles.has(t)) continue;
      if (/\.(js|mjs|json|html|png)$/.test(t)) continue;
      if (/^(src|test-harness|public|prototypes)\//.test(t)) continue;
      bad.push(`${basename(d)} -> ${t}`);
    }
  }
  if (bad.length) console.log('       ' + bad.slice(0, 6).join(' | '));
  return bad.length === 0;
});

console.log(`bible: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
