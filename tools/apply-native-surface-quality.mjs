import { spawnSync } from 'node:child_process';
import { unlinkSync } from 'node:fs';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
}

// Apply the guarded harness edits first. That module aborts unless every source
// anchor matches the reviewed branch exactly.
await import('./apply-native-quality-parity.mjs');

run('npx', [
  'prettier',
  '--write',
  'test-harness/surface-parity.mjs',
  'test-harness/surface-perf.mjs',
  'tools/apply-native-quality-parity.mjs',
]);
run('npx', ['playwright', 'install', '--with-deps', 'chromium']);
run('npm', ['run', 'test:parity', '--', '--update']);
run('npm', ['run', 'test:parity']);
run('npm', ['run', 'build']);
run('npm', ['run', 'test:perf']);

// The registered validation workflow removes this wrapper and its workflow;
// remove the nested migration here so no temporary tooling enters the commit.
unlinkSync('tools/apply-native-quality-parity.mjs');

console.log('native surface quality parity and performance validation complete');
