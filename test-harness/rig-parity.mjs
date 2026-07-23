// ── RIG PARITY: the crew-rig's pixel golden ──────────────────────────────────
// [[Crew Rig Arc]] S0 (2026-07-23). The rig had NO gate that rendered it; this
// is the arc's first fix, cut BEFORE any slice moves a line. The pattern is
// surface-parity's, inherited: vite serves the repo, chromium renders a routed
// page, each scenario hashes its pixels against a committed baseline, and a
// FRESH PAGE PER SCENARIO keeps module state from coupling captures.
//
//   node test-harness/rig-parity.mjs            verify 6/6 against baseline
//   node test-harness/rig-parity.mjs --update   recut the baseline (say why
//                                               in the commit)
//
// The scenarios are chosen so every staged slice's territory is under glass:
// idle + walk (frames data, body draw, solvers), weapon + melee (the frame
// anims), headAssembled (the head sprite system), recolored (piece 9's HSL
// engine end to end via setPalette).
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const BASE_DIR = join(here, 'baselines');
const BASE_FILE = join(BASE_DIR, 'rig-parity.json');
const UPDATE = process.argv.includes('--update');
const PORT = 5217;
const W = 200;
const H = 240;

const SCENARIOS = [
  { name: 'idle' },
  { name: 'walk', mode: 'walk', af: 1.25 },
  { name: 'weaponHold', mode: 'weapon-hold', af: 0.4 },
  { name: 'melee', mode: 'melee', af: 0.3 },
  { name: 'headAssembled' },
  {
    name: 'recolored',
    // the rig's axis contract is { base } objects (setPalette spreads per
    // axis; a bare string spreads into nothing -- the guard's sibling caught
    // the identical-to-idle hash on the first cut)
    palette: {
      skin: { base: '#c98a5e' },
      hair: { base: '#2f2a63', style: 'default' },
      eye: { base: '#3aa06a' },
      shirt: { base: '#8a2f2f' },
      pants: { base: '#2f4a8a' },
      shoes: { base: '#5a4a3a' },
      pack: { base: '#4a5a3a' },
    },
  },
];

const PAGE = `<!doctype html><meta charset="utf-8">
<canvas id="c" width="${W}" height="${H}"></canvas>
<script type="module">
import {
  init, setState, createDefaultPose, setPalette,
  drawRiggedIdle, drawRiggedWalk, drawWeaponHold, drawMeleeSwing,
  drawHeadAssembled, resolveJoints,
} from '/stargrim-source/src/crew-rig.mjs';

const cv = document.getElementById('c');
init({ canvas: cv });
const ctx = cv.getContext('2d');

// FNV-1a over the raw RGBA, plus the ink guard surface-parity proved the
// need for: a hash alone cannot tell a drawn figure from a flat wipe.
const hash = (d) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < d.length; i++) {
    h ^= d[i];
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
};

window.__capture = (scn) => {
  ctx.clearRect(0, 0, ${W}, ${H});
  setState({ facing: 1, mode: scn.mode || 'static', af: scn.af || 0 });
  const pose = createDefaultPose();
  if (scn.palette) setPalette(scn.palette);
  if (scn.name === 'walk') drawRiggedWalk(pose);
  else if (scn.name === 'weaponHold') drawWeaponHold(pose);
  else if (scn.name === 'melee') drawMeleeSwing(pose);
  else if (scn.name === 'headAssembled') {
    const j = resolveJoints(pose);
    drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
  }
  else drawRiggedIdle(pose);
  const d = ctx.getImageData(0, 0, ${W}, ${H}).data;
  const seen = new Set();
  for (let i = 0; i < d.length; i += 4)
    seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
  return { hash: hash(d), ink: seen.size };
};
window.__ready = true;
</script>`;

async function capture(browser, scn) {
  const page = await browser.newPage({ viewport: { width: W + 40, height: H + 40 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/__rig.html', (r) =>
    r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
  );
  await page.goto(`http://localhost:${PORT}/stargrim-source/__rig.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
  const r = await page.evaluate((s) => window.__capture(s), scn);
  await page.close();
  if (errors.length) throw new Error(`${scn.name}: ` + errors.join(' | '));
  return r;
}

const server = await createServer({ root, server: { port: PORT, watch: null }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();

try {
  const out = {};
  for (const scn of SCENARIOS) out[scn.name] = await capture(browser, scn);

  // the flat-wipe guard: a real figure has real ink
  for (const [n, r] of Object.entries(out))
    if (r.ink < 4) throw new Error(`${n}: only ${r.ink} colours — the capture drew a wipe, not a figure`);

  if (UPDATE || !existsSync(BASE_FILE)) {
    mkdirSync(BASE_DIR, { recursive: true });
    writeFileSync(BASE_FILE, JSON.stringify({ w: W, h: H, scenarios: out }, null, 2) + '\n');
    console.log(`BASELINE ${UPDATE ? 'RECUT' : 'CUT'} — ${Object.keys(out).length} scenarios.`);
    for (const [n, r] of Object.entries(out)) console.log(`  ${n.padEnd(14)} ${r.hash}  ink ${r.ink}`);
  } else {
    const base = JSON.parse(readFileSync(BASE_FILE, 'utf8')).scenarios;
    let broken = 0;
    for (const [n, r] of Object.entries(out)) {
      const b = base[n];
      const ok = b && b.hash === r.hash;
      console.log(`  ${n.padEnd(14)} ${r.hash}  ink ${String(r.ink).padStart(4)}  ${ok ? 'stable' : `BROKEN (baseline ${b ? b.hash : 'missing'})`}`);
      if (!ok) broken++;
    }
    if (broken) {
      console.log(`\nRIG PARITY BROKEN — ${broken} scenario(s) moved. If intended, --update and say why in the commit.`);
      process.exit(1);
    }
    console.log(`\nRIG PARITY HELD — ${Object.keys(out).length}/${Object.keys(out).length} scenarios match the baseline.`);
  }
} finally {
  await browser.close();
  await server.close();
}
