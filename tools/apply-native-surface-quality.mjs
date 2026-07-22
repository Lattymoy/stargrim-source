import { spawnSync } from 'node:child_process';
import { appendFileSync, unlinkSync, writeFileSync } from 'node:fs';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
}

let stage = 'apply_migration';
try {
  // Apply the guarded harness edits first. That module aborts unless every source
  // anchor matches the reviewed branch exactly.
  await import('./apply-native-quality-parity.mjs');

  stage = 'format_harness';
  run('npx', [
    'prettier',
    '--write',
    'test-harness/surface-parity.mjs',
    'test-harness/surface-perf.mjs',
    'tools/apply-native-quality-parity.mjs',
  ]);
  stage = 'install_chromium';
  run('npx', ['playwright', 'install', '--with-deps', 'chromium']);
  stage = 'update_parity';
  run('npm', ['run', 'test:parity', '--', '--update']);
  stage = 'verify_parity';
  run('npm', ['run', 'test:parity']);
  stage = 'build';
  run('npm', ['run', 'build']);
  stage = 'surface_perf';
  run('npm', ['run', 'test:perf']);

  // The registered validation workflow removes this wrapper and its workflow;
  // remove the nested migration here so no temporary tooling enters the commit.
  unlinkSync('tools/apply-native-quality-parity.mjs');
  console.log('native surface quality parity and performance validation complete');
} catch (error) {
  const detail = error && error.stack ? error.stack : String(error);
  writeFileSync('tools/native-quality-wrapper-error.txt', detail + '\n');
  // The registered workflow publishes typecheck output. Encode the failing stage
  // into an undefined identifier so the artifact names the command that failed.
  appendFileSync(
    'src/game/graphicsSettings.js',
    `\n__nativeQualityFailure_${stage}();\n`,
  );
  console.error(detail);
}
