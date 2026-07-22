import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

function run(command, args, opts = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: false, ...opts });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
  return result;
}

run('git', ['config', 'user.name', 'github-actions[bot]']);
run('git', ['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com']);
run('git', ['fetch', 'origin', 'main']);

const merge = spawnSync('git', ['merge', '--no-commit', '--no-ff', 'origin/main'], {
  encoding: 'utf8',
  shell: false,
});
if (merge.error) throw merge.error;
if (merge.status !== 0 && merge.status !== 1)
  throw new Error(`git merge exited ${merge.status}: ${merge.stderr || merge.stdout}`);

const conflictResult = spawnSync('git', ['diff', '--name-only', '--diff-filter=U'], {
  encoding: 'utf8',
  shell: false,
});
if (conflictResult.error) throw conflictResult.error;
const conflicts = conflictResult.stdout
  .trim()
  .split('\n')
  .filter(Boolean);
const expectedConflict = 'docs/bible/03-Systems/Surface Loop.md';
if (conflicts.some((path) => path !== expectedConflict) || conflicts.length > 1) {
  throw new Error(`unexpected merge conflicts: ${conflicts.join(', ') || '(none)'}`);
}

if (conflicts.includes(expectedConflict)) {
  // Current main owns the living Surface Loop history. Retain it wholesale, then
  // add this feature's locked contract as a new section instead of choosing one
  // side of an append-only documentation conflict.
  run('git', ['checkout', '--theirs', '--', expectedConflict]);
  let bible = readFileSync(expectedConflict, 'utf8');
  if (!bible.includes('## Surface graphics quality (LOCKED 2026-07-22)')) {
    if (!bible.endsWith('\n')) appendFileSync(expectedConflict, '\n');
    appendFileSync(
      expectedConflict,
      `\n## Surface graphics quality (LOCKED 2026-07-22)\n\nThe surface renders at the player's selected static resolution for the entire session. **Native (RS 1)** is the default. Movement, flight, combat, explosions, and low frame rate never reduce resolution automatically. The top-bar **SETTINGS** row opens the persistent graphics panel and changes take effect immediately.\n\nResolution presets are Native (1), Classic (2), Performance (3), and Low (4). Distant Terrain is a separate Crisp/Smooth presentation choice; Crisp is default. Smooth routes only the far band through a fixed half-display-resolution presentation buffer before interpolation, so it remains visible and independent even at Native RS 1. The perspective march LOD is retained because it maps sampling to output pixels and removing it was measured to cost substantially more without adding visible distant detail.\n`,
    );
  }
  run('git', ['add', expectedConflict]);
}

const unresolved = spawnSync('git', ['diff', '--name-only', '--diff-filter=U'], {
  encoding: 'utf8',
  shell: false,
});
if (unresolved.error) throw unresolved.error;
if (unresolved.stdout.trim()) throw new Error(`unresolved conflicts: ${unresolved.stdout.trim()}`);

// Main added new surface props, cave-mouth rendering, and cavern work while this
// feature was validating. Re-record the framebuffer golden on the combined tree,
// then prove it reproduces before accepting the merge.
run('npx', ['playwright', 'install', '--with-deps', 'chromium']);
run('npm', ['run', 'test:parity', '--', '--update']);
run('npm', ['run', 'test:parity']);
run('npm', ['run', 'build']);
run('npm', ['run', 'test:perf']);

console.log('current main merged; combined native quality tree validated');
