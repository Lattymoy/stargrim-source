import { spawnSync } from 'node:child_process';
import { unlinkSync } from 'node:fs';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
}

// Apply guarded parity/performance harness changes. Every replacement aborts if
// the reviewed source anchor has moved or appears more than once.
await import('./apply-native-quality-parity.mjs');
run('npx', [
  'prettier',
  '--write',
  'test-harness/surface-parity.mjs',
  'test-harness/surface-perf.mjs',
  'tools/apply-native-quality-parity.mjs',
]);
run('npx', ['playwright', 'install', '--with-deps', 'chromium']);

// Native resolution intentionally changes the golden. Re-record it, then prove
// the same 18 scenarios reproduce in a separate second sweep.
run('npm', ['run', 'test:parity', '--', '--update']);
run('npm', ['run', 'test:parity']);

// The live runtime harness exercises flight, combat, animated terrain, the
// in-frame byte parity gate, and its deliberate one-pixel sensitivity check.
run('npm', ['run', 'build']);
run('npm', ['run', 'test:perf']);

// The registered workflow removes this wrapper, its workflow, and its trigger.
// Remove the nested migration too so no one-use tooling reaches the final diff.
unlinkSync('tools/apply-native-quality-parity.mjs');
console.log('native surface quality parity and performance validation complete');
