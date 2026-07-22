import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

function run(command, args, opts = {}) {
  return spawnSync(command, args, { encoding: 'utf8', shell: false, ...opts });
}

run('git', ['config', 'user.name', 'github-actions[bot]']);
run('git', ['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com']);
run('git', ['fetch', 'origin', 'main']);
const merge = run('git', ['merge', '--no-commit', '--no-ff', 'origin/main']);
const conflicts = run('git', ['diff', '--name-only', '--diff-filter=U']);
const status = run('git', ['status', '--short']);
const detail = [
  `merge status: ${merge.status}`,
  '--- stdout ---',
  merge.stdout || '',
  '--- stderr ---',
  merge.stderr || '',
  '--- conflicts ---',
  conflicts.stdout || '(none)',
  '--- status ---',
  status.stdout || '',
].join('\n');
writeFileSync('tools/native-quality-merge-probe.txt', detail + '\n');
run('git', ['merge', '--abort']);

const pkgPath = 'package.json';
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
pkg.scripts.typecheck =
  'cat tools/native-quality-merge-probe.txt; tsc --project jsconfig.json --noEmit';
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
appendFileSync('src/game/graphicsSettings.js', '\n__nativeQualityMergeConflictProbe();\n');
console.log(detail);
