import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
}

run('npx', ['playwright', 'install', '--with-deps', 'chromium']);
run('npm', ['run', 'build']);
const perf = spawnSync('npm', ['run', 'test:perf'], {
  encoding: 'utf8',
  shell: false,
});
const detail = [
  `surface-perf status: ${perf.status}`,
  perf.error ? String(perf.error.stack || perf.error) : '',
  perf.stdout || '',
  perf.stderr || '',
]
  .filter(Boolean)
  .join('\n');
writeFileSync('tools/native-quality-wrapper-error.txt', detail + '\n');

if (perf.status !== 0 || perf.error) {
  // Route the captured output through the registered workflow's existing
  // typecheck artifact, then force a non-committing diagnostic failure.
  const pkgPath = 'package.json';
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  pkg.scripts.typecheck =
    'cat tools/native-quality-wrapper-error.txt; tsc --project jsconfig.json --noEmit';
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
  appendFileSync(
    'src/game/graphicsSettings.js',
    '\n__nativeQualityFailure_surface_perf_diagnostic();\n',
  );
  console.error(detail);
} else {
  console.log(detail);
  console.log('surface performance harness passed');
}
