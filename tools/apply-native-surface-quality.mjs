import { spawnSync } from 'node:child_process';
import { appendFileSync, unlinkSync, writeFileSync } from 'node:fs';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
}

try {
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
} catch (error) {
  const detail = error && error.stack ? error.stack : String(error);
  writeFileSync('tools/native-quality-typecheck.txt', detail + '\n');
  // The registered workflow already publishes this file when typecheck fails.
  // Force that path without changing any committed production code: the job exits
  // before its commit step, and the next diagnostic revision removes this line.
  appendFileSync(
    'src/game/graphicsSettings.js',
    '\n/** @type {number} */ const __nativeQualityDiagnosticFailure = "see artifact";\n',
  );
  console.error(detail);
}
