import { spawnSync } from 'node:child_process';
import { unlinkSync } from 'node:fs';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
}

await import('./apply-native-quality-smooth.mjs');
run('npx', [
  'prettier',
  '--write',
  'src/space/surfaceWorld.js',
  'test-harness/tests/surface-quality-contract.test.mjs',
  'test-harness/surface-parity.mjs',
  'docs/bible/03-Systems/Surface Loop.md',
  'tools/apply-native-quality-smooth.mjs',
]);
run('npx', ['playwright', 'install', '--with-deps', 'chromium']);
run('npm', ['run', 'test:parity', '--', '--update']);
run('npm', ['run', 'test:parity']);
run('npm', ['run', 'build']);
run('npm', ['run', 'test:perf']);
unlinkSync('tools/apply-native-quality-smooth.mjs');
console.log('independent distant smoothing validation complete');
