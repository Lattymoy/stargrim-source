// THE EXTRACTION ORACLE (Cavern Integration Arc, Phase 0).
// Renders PINNED frames of the walk view -- fixed seed, biome, camera, day -- and writes
// their raw pixels. Every slice of the extraction re-runs this and compares byte for byte: a
// port that changes the picture fails. Same instrument composite.js was extracted under.
//
// THREE frames, because an oracle only proves what it covers. Slice 6 moved the painted
// opening and the arena ring, and the original single frame -- open floor, no seal, no mouth
// in view -- would have passed at 0 bytes without either of them drawing at all:
//   terrain   open floor: the march, the bands, the far mass
//   entrance  stood at a mouth: the painted opening, its bloom, the shaft on the floor
//
// BOTH ARE BYTE-EXACT. A third frame -- inside a sealed zone, to cover the arena ring -- was
// built and then removed, and why is worth keeping: a sealed zone has foes walking, they move
// on wall-clock dt while the capture runs, and two identical runs measured 0.4% drift once
// and 7.75% the next. Nothing can be proved against a reference like that. Two fixes were
// tried and both failed honestly: a colour detector for the ring fired about as often on
// ring-free terrain (427 against 355) because the ring draws with `lighter` and ADDS rather
// than tints; and a percentage tolerance would have to be raised until it passed, which is
// not a test.
//
// So the oracle covers what it can cover exactly, and the arena is covered where it CAN be
// exact: the encounters suite asserts its geometry and its confinement headlessly, with no
// renderer in the way. An oracle that claims more than it proves is worse than a narrow one.
import { chromium } from 'playwright';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/cavern-frame.bin';
const b = await chromium.launch({ args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5200/stargrim-source/prototypes/layout-builder.html?tod=0.45&t=1000', {
  waitUntil: 'load',
  timeout: 30000,
});
await p.waitForTimeout(1500);
await p.evaluate(() => {
  const s = document.getElementById('biome');
  s.value = [...s.options][34].value;
  s.dispatchEvent(new Event('change', { bubbles: true }));
  const e = document.getElementById('seed');
  e.value = '42326501';
  e.dispatchEvent(new Event('input', { bubbles: true }));
});
await p.click('#genLayout');
await p.waitForTimeout(2200);
await p.click('#toWalk');
await p.waitForTimeout(1800);
const grab = async () => {
  const px = await p.evaluate(() => {
    const c = document.getElementById('view');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return Array.from(d);
  });
  return Buffer.from(px);
};
// 1. TERRAIN: open floor, camera pinned, the ease settled so the snap is deterministic
await p.evaluate(() => window.__lb.set(0, 120));
await p.waitForTimeout(1200);
const terrain = await grab();
// 2. ENTRANCE: stood back from the layout's entrance mouth, looking at the painted opening
const ent = (await p.evaluate(() => window.__lb.openings)).find((o) => o.kind === 'entrance');
await p.evaluate((e) => window.__lb.set(e.x - e.dx * 70, e.y - e.dy * 70), ent);
await p.waitForTimeout(1200);
const entrance = await grab();
// 3. FOES: one of each kind spawned beside the player, then the world FROZEN so their
// bodies hold still. A live fight cannot be diffed -- that frame was built and dropped -- but
// a frozen one can, and without it an extraction of the foe rendering would pass at 0 bytes
// with nothing drawing at all.
await p.evaluate(() => window.__lb.set(0, 120));
await p.waitForTimeout(600);
// freeze FIRST, then spawn: a body created into a stopped world has never been stepped, so
// its timers sit at their spawn defaults. Freezing after a settle left each foe's animation
// wherever the wall clock had carried it -- 79 bytes of drift, small but not a fact.
// THE ATLAS RACE IS GONE. This waited up to 15s on window.__lb.spritesReady, because a body
// drew as a SLAB until the foe atlas landed and catching the wrong half of that race drifted
// this frame by 18 pixels. Bodies are buildFigure now (2026-07-23) -- no atlas, no slab, no
// race -- so the wait guarded nothing and blocked the capture on a fetch whose result is
// never drawn.
await p.evaluate(() => window.__lb.freeze(true));
await p.waitForTimeout(200);
for (const id of ['huskSpawn', 'ravSpawn', 'idolSpawn', 'flkSpawn']) {
  await p.click('#' + id);
  await p.waitForTimeout(80);
}
await p.waitForTimeout(300);
const foes = await grab();
await p.evaluate(() => window.__lb.freeze(false));
fs.writeFileSync(out, Buffer.concat([terrain, entrance, foes]));
console.log(
  'frames: terrain + entrance + foes ->',
  out,
  '| foes:',
  (await p.evaluate(() => window.__lb.state().foes)).length,
  '| errors',
  errs.length,
  errs[0] || '',
);
await b.close();
