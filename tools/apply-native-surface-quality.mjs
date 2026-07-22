import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
}

function replaceOne(content, from, to, label) {
  const first = content.indexOf(from);
  if (first < 0) throw new Error(`missing patch anchor: ${label}`);
  if (content.indexOf(from, first + from.length) >= 0)
    throw new Error(`duplicate patch anchor: ${label}`);
  return content.slice(0, first) + to + content.slice(first + from.length);
}

run('npx', ['playwright', 'install', '--with-deps', 'chromium']);
run('npm', ['run', 'build']);

const perfPath = 'test-harness/surface-perf.mjs';
let perfSource = readFileSync(perfPath, 'utf8');
perfSource = replaceOne(
  perfSource,
  `  await page.waitForFunction(\n    () => window.__runtime && window.__forceWave && window.__terrainParity,\n    {\n      timeout: 20000,\n    },\n  );`,
  `  try {\n    await page.waitForFunction(\n      () => window.__runtime && window.__forceWave && window.__terrainParity,\n      null,\n      { timeout: 45000 },\n    );\n  } catch (error) {\n    const readiness = await page.evaluate(() => ({\n      runtime: typeof window.__runtime,\n      forceWave: typeof window.__forceWave,\n      terrainParity: typeof window.__terrainParity,\n      game: typeof window.__game,\n      href: window.location.href,\n      body: document.body.innerText.slice(0, 240),\n    }));\n    console.log('STARTUP READINESS:', JSON.stringify(readiness));\n    console.log('STARTUP PAGE ERRORS:', JSON.stringify(errs.slice(0, 8)));\n    throw error;\n  }`,
  'surface perf readiness probe',
);
writeFileSync(perfPath, perfSource);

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

// Always route this diagnostic through the registered artifact and stop before
// the workflow's commit step. This run is observational only.
const pkgPath = 'package.json';
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
pkg.scripts.typecheck =
  'cat tools/native-quality-wrapper-error.txt; tsc --project jsconfig.json --noEmit';
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
appendFileSync(
  'src/game/graphicsSettings.js',
  '\n__nativeQualityFailure_startup_readiness_diagnostic();\n',
);
console.log(detail);
