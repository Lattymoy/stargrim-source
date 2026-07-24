// CAVERN SCROLL RIGIDITY PROBE (2026-07-23, Mac: "distortion of the left and right side of
// the character, almost like the terrain is loading with movement").
//
// The measurement that turned a description into a number. A camera pan should be a RIGID
// TRANSLATION: frame B must equal frame A shifted by the camera delta, and any pixel that
// fails that is the artifact. Run against `vite preview` on the built site.
//
//   node tools/cavern-scroll-probe.mjs
//
// CAUTION on the first numbers this probe produced: the moving figure (43.04%) came from a
// best-fit search that SATURATED at its own limit, so it measured a bad alignment rather than
// the artifact. Always widen the search until the best shift is strictly inside the window.
// The honest before/after, same protocol both sides: 4.96% -> 2.60%.
//
// FIXED the same day (see [[Cavern Scroll Distortion]]). The cause: the terrain's grid is perfect in
// BUFFER space; Runtime sizes the canvas backing store to a fixed VIRTUAL_H=568 and lets CSS
// stretch it to the viewport, so at dpr 2 on a 700px-tall window the scale is 1400/568 =
// 2.4648 device px per buffer px. One lo block wants 7.39 device px, so blocks land as 7 or 8
// and the phase moves as the world scrolls. Measured run lengths: 7px x1427, 8px x865.
//
// RULED OUT by measurement, so the next session does not re-walk them:
//   - the fractional sub-pixel slide (offX/offY). Rounding them to whole pixels produced
//     BYTE-IDENTICAL frames in a controlled A/B -- Chrome already snaps the destination.
//   - the terrain column cache/march. In the 270x480 harness the terrain body (rows 40-319)
//     scored 0.0% residual: it scrolls rigidly there. The artifact needs the real viewport.
//
// CAUTION for whoever picks this up: driving the camera by writing sim.camX directly is NOT
// an exact step -- the sim re-derives the camera from the player and adds a look-ahead pan,
// so a "one block" write does not move the view exactly one block. A trustworthy controlled
// test has to defeat the pan first, or read the camera the TERRAIN was handed rather than
// the one the sim holds.
import { chromium } from 'playwright';

const URL = 'http://127.0.0.1:5200/stargrim-source/?cavern=7';

const shot = async (p, path) => p.screenshot({ path });

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 2 });
await page.goto(URL, { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction('!!window.__runtime', { timeout: 20000 });
await page.waitForTimeout(3500);

await page.keyboard.down('ArrowRight');
await page.waitForTimeout(250);
await shot(page, '/tmp/probe-move-a.png');
await page.waitForTimeout(120);
await shot(page, '/tmp/probe-move-b.png');
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(600);
await shot(page, '/tmp/probe-still-a.png');
await page.waitForTimeout(120);
await shot(page, '/tmp/probe-still-b.png');

console.log('frames written to /tmp/probe-*.png — compare with the residual analysis in the');
console.log('session notes: best-fit integer shift, then count pixels that fail it.');
await browser.close();
