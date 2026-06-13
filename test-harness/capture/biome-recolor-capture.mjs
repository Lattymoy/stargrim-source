// Visual review for the planetoid recolour (Surface Integration Arc): every
// variant of each biome body, rendered in-space, so the new palettes can be
// eyeballed against the surface. Dev eye, not in test:fast.
import { spawn } from 'child_process';
import { writeFileSync, rmSync, mkdirSync } from 'fs';
import { chromium } from 'playwright';

const PORT = 5601;
const ROOT = process.cwd();
const TMP = `${ROOT}/__biome-recolor.html`;
const OUT_DIR = `${ROOT}/test-harness/output`;

const HTML = `<!doctype html><html><head><meta charset="utf8">
<style>body{margin:0;background:#04060c}canvas{display:block}</style></head>
<body><canvas id="grid"></canvas>
<script type="module">
import { renderRock, BARREN_VARIANTS, LUNAR_VARIANTS } from './src/space/celestial/rocky.js';
import { renderIce, ICE_VARIANTS } from './src/space/celestial/ice.js';
import { renderScorched, SCORCHED_VARIANTS } from './src/space/celestial/scorched.js';
import { renderTemperate, TEMPERATE_VARIANTS } from './src/space/celestial/temperate.js';

const LIGHT = 35, ROT = 0.6, SEED = 7;
const rows = [
  { label: 'BARREN  (planets)',  names: BARREN_VARIANTS, fn: (vi) => renderRock({ seed: SEED, rotation: ROT, lightAngle: LIGHT, variant: vi, biome: 'BARREN' }) },
  { label: 'LUNAR  (moons)',     names: LUNAR_VARIANTS,  fn: (vi) => renderRock({ seed: SEED, rotation: ROT, lightAngle: LIGHT, variant: vi, biome: 'LUNAR' }) },
  { label: 'ICE',                names: ICE_VARIANTS,    fn: (vi) => renderIce({ seed: SEED, rotation: ROT, lightAngle: LIGHT, variant: vi }) },
  { label: 'SCORCHED',           names: SCORCHED_VARIANTS, fn: (vi) => renderScorched({ seed: SEED, rotation: ROT, lightAngle: LIGHT, variant: vi }) },
  { label: 'VERDANT  (temperate)', names: TEMPERATE_VARIANTS, fn: (vi) => renderTemperate({ seed: SEED, rotation: ROT, lightAngle: LIGHT, variant: vi }) },
];
const maxV = Math.max(...rows.map((r) => r.names.length));
const CELL = 118, pad = 10, labelW = 150, capH = 16, rowLabelH = 14;

const cvs = document.getElementById('grid');
cvs.width = labelW + maxV * (CELL + pad) + pad;
cvs.height = pad + rows.length * (CELL + capH + rowLabelH + pad);
const ctx = cvs.getContext('2d');
ctx.fillStyle = '#04060c'; ctx.fillRect(0, 0, cvs.width, cvs.height);

rows.forEach((row, ri) => {
  const y0 = pad + ri * (CELL + capH + rowLabelH + pad);
  ctx.fillStyle = '#cfe0f8'; ctx.font = 'bold 14px monospace';
  ctx.fillText(row.label, pad, y0 + 14);
  row.names.forEach((nm, vi) => {
    const x = labelW + vi * (CELL + pad);
    const out = row.fn(vi);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(out.canvas, 0, 0, out.N, out.N, x, y0 + rowLabelH, CELL, CELL);
    ctx.fillStyle = '#8fa3bf'; ctx.font = '10px monospace';
    ctx.fillText(vi + ' ' + nm, x + 2, y0 + rowLabelH + CELL + 12);
  });
});
window.__done = true;
</script></body></html>`;

async function waitServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://localhost:${PORT}/project-pace/__biome-recolor.html`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('vite server timeout');
}

writeFileSync(TMP, HTML);
mkdirSync(OUT_DIR, { recursive: true });
const srv = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
try {
  await waitServer();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`http://localhost:${PORT}/project-pace/__biome-recolor.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction('window.__done===true', { timeout: 15000 });
  await (await page.$('#grid')).screenshot({ path: `${OUT_DIR}/biome-recolor.png` });
  await browser.close();
  if (errs.length) console.log('PAGE ERRORS:\n' + errs.join('\n'));
  else console.log('captured -> test-harness/output/biome-recolor.png');
} finally {
  srv.kill('SIGTERM');
  rmSync(TMP, { force: true });
}
process.exit(0);
