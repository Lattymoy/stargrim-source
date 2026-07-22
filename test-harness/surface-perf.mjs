// Surface renderer perf + parity harness (Renderer Performance Arc).
//
// Drives the real runtime headlessly to a planet surface and reports two things:
//   1. the per-pass render split (window.__perf) IN COMBAT (a forced 6-enemy wave), so the
//      glow/FX cost is actually present (the idle baseline misses it entirely).
//   2. the terrain PARITY GATE (window.__terrainParity): renders terrain twice on the same
//      frame inputs and asserts byte-identity (pixels + depth + height). This is the lossless
//      gate for the terrain-kernel extraction + the off-thread worker -- a saved golden is not
//      reproducible for a running frame (camera drift + the nowT clock still move), so the
//      in-frame differential remains the practical check. Resolution itself is player-owned
//      and static now; this rig reports the selected RS without changing it.
//
// Requires a built dist:  npm run build  &&  node test-harness/surface-perf.mjs
// Exits non-zero if the parity gate detects any divergence.

import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const PORT = Number(process.env.PORT || 8090);
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
};
// known-good measurement worlds (procedural seeds): a landable one with walkable combat zones,
// and an animated lava+water world to exercise the time-driven paths in the parity gate.
const COMBAT = { seed: 2024, body: 'planet_0' };
const ANIMATED = { seed: 1337, body: 'planet_1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  // Vite emits absolute asset URLs under /stargrim-source/. Strip the deployed
  // base before reading dist; retain the old project-pace alias for local links.
  let p =
    decodeURIComponent(req.url.split('?')[0]).replace(/^\/(?:stargrim-source|project-pace)/, '') ||
    '/';
  if (p === '/') p = '/index.html';
  fs.readFile(path.join(DIST, p), (e, b) => {
    if (e) {
      res.writeHead(404);
      res.end('404');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(b);
  });
});

async function gotoSurface(page, { seed, body }) {
  await page.evaluate(
    ({ s, b }) => {
      window.__game.location = { ...window.__game.location, systemSeed: s, bodyId: b };
      window.__runtime.goto('surface');
    },
    { s: seed, b: body },
  );
}

async function main() {
  await new Promise((r) => server.listen(PORT, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 400, height: 800 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`http://localhost:${PORT}/stargrim-source/index.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction(
    () => window.__runtime && window.__forceWave && window.__terrainParity,
    null,
    { timeout: 20000 },
  );
  await page.mouse.click(200, 400);
  await sleep(500);

  // ---- IN-FLIGHT per-pass baseline (the state this rig used to skip) ----
  // The old rig slept through the 5.5s arrival and only ever measured LANDED. That is why
  // its atmo row read ~0.05ms and nobody looked at the clouds for a month:
  // renderArrivalAtmo fades the deck to clear by hover altitude, so on the ground it early-
  // returns and the profiler times nothing. The deck only draws while airborne. Measure the
  // descent itself, and any pass whose cost depends on being in the air is finally visible.
  await gotoSurface(page, COMBAT);
  await sleep(400); // let the descent start (clouds at full opacity, ship high)
  await page.evaluate(() => {
    const p = window.__perf;
    p.on = true;
    p.terrain = p.blit = p.atmo = p.morph = p.total = p.n = 0;
  });
  await sleep(3200); // sample well inside the 5.5s glide
  const flight = await page.evaluate(() => {
    const p = window.__perf;
    return {
      terrain: +p.terrain.toFixed(2),
      morph: +p.morph.toFixed(2),
      blit: +p.blit.toFixed(2),
      atmo: +p.atmo.toFixed(2),
      total: +p.total.toFixed(2),
      fps: Math.round(p.fps),
      n: p.n,
      rs: p.rs,
    };
  });
  await page.evaluate(() => (window.__perf.on = false));

  // ---- in-combat per-pass baseline (landed) ----
  await gotoSurface(page, COMBAT);
  await sleep(5500); // arrival
  await page.evaluate(() => window.__forceWave());
  await sleep(1200); // seal + spawn
  const seal = await page.evaluate(() => window.__combat());
  await page.evaluate(() => {
    const p = window.__perf;
    p.on = true;
    p.terrain = p.blit = p.atmo = p.morph = p.total = p.n = 0;
  });
  await sleep(2600);
  const perf = await page.evaluate(() => {
    const p = window.__perf;
    return {
      terrain: +p.terrain.toFixed(2),
      morph: +p.morph.toFixed(2),
      blit: +p.blit.toFixed(2),
      atmo: +p.atmo.toFixed(2),
      total: +p.total.toFixed(2),
      fps: Math.round(p.fps),
      n: p.n,
      rs: p.rs,
    };
  });
  const still = await page.evaluate(() => window.__combat());
  await page.evaluate(() => (window.__perf.on = false));

  // ---- terrain parity gate (animated world) ----
  await gotoSurface(page, ANIMATED);
  await sleep(4000);
  await page.evaluate(() => {
    const q = window.__terrainParity;
    q.frames = q.diffFrames = q.pixDiff = q.depthDiff = q.heightDiff = 0;
    q.sample = -1;
    q.perturb = false;
    q.on = true;
  });
  await sleep(3500);
  const parity = await page.evaluate(() => ({ ...window.__terrainParity }));
  // sensitivity: a single flipped pixel MUST be caught (guards against a no-op gate)
  await page.evaluate(() => {
    const q = window.__terrainParity;
    q.frames = q.diffFrames = q.pixDiff = 0;
    q.sample = -1;
    q.perturb = true;
  });
  await sleep(1200);
  const sens = await page.evaluate(() => ({ ...window.__terrainParity }));
  await page.evaluate(() => {
    const q = window.__terrainParity;
    q.on = q.perturb = false;
  });

  const fdenom = flight.terrain + flight.morph + flight.blit + flight.atmo || 1;
  console.log('=== IN-FLIGHT per-pass baseline (descent) ===');
  console.log(`  ${JSON.stringify(flight)}`);
  console.log(
    `  terrain ${((100 * flight.terrain) / fdenom).toFixed(0)}%  morph/FX ${((100 * flight.morph) / fdenom).toFixed(0)}%  atmo ${((100 * flight.atmo) / fdenom).toFixed(0)}%  blit ${((100 * flight.blit) / fdenom).toFixed(0)}%`,
  );
  console.log(
    `  NOTE: atmo is ~0 when LANDED (the deck fades to clear and renderArrivalAtmo early-returns).`,
  );
  console.log(
    `  Compare the two tables before trusting either -- a pass can be free in one state and dominant in the other.`,
  );

  const denom = perf.terrain + perf.morph + perf.blit + perf.atmo || 1;
  console.log('=== in-combat per-pass baseline (LANDED) ===');
  console.log(`  seal ${JSON.stringify(seal)} -> after sample ${JSON.stringify(still)}`);
  console.log(`  ${JSON.stringify(perf)}`);
  console.log(
    `  terrain ${((100 * perf.terrain) / denom).toFixed(0)}%  morph/FX ${((100 * perf.morph) / denom).toFixed(0)}%  blit+atmo ${((100 * (perf.blit + perf.atmo)) / denom).toFixed(0)}%`,
  );
  console.log('=== terrain parity gate ===');
  console.log(`  byte-identity: ${JSON.stringify(parity)}`);
  console.log(`  sensitivity (perturbed, must diff): ${JSON.stringify(sens)}`);
  if (errs.length) console.log('  pageerrors:', JSON.stringify(errs.slice(0, 4)));

  await browser.close();
  server.close();

  const parityOk = parity.frames > 0 && parity.diffFrames === 0;
  const sensOk = sens.diffFrames > 0;
  const staticQualityOk = flight.rs === 1 && perf.rs === 1;
  if (!parityOk || !sensOk || !staticQualityOk) {
    console.log(
      `SURFACE QUALITY GATE FAILED (parityOk=${parityOk}, sensitivityOk=${sensOk}, staticQualityOk=${staticQualityOk}, flightRS=${flight.rs}, combatRS=${perf.rs})`,
    );
    process.exit(1);
  }
  console.log('PARITY GATE PASS');
  console.log('STATIC QUALITY PASS — Native remained RS 1 in flight and combat');
}

main().catch((e) => {
  console.log('ERR:', e.message);
  server.close();
  process.exit(1);
});
