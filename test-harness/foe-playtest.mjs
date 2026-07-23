// PLAYTEST: look at the dungeon foes, ONE AT A TIME.
// The first cut spawned cumulatively: by the idol shot the frame held a husk, a ravager, the
// idol AND the ravager's purple telegraph lane, so every archetype "measured" the same purple.
// There is no clear-foes hook, so each kind gets a FRESH PAGE and its own empty baseline.
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = '/tmp/foe-playtest';
fs.mkdirSync(OUT, { recursive: true });
const URL = 'http://127.0.0.1:5200/stargrim-source/prototypes/layout-builder.html?tod=0.45&t=1000';
const b = await chromium.launch({ args: ['--no-sandbox'] });
const errs = [];
async function scene() {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(URL, { waitUntil: 'load', timeout: 30000 });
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
  await p.evaluate(() => window.__lb.set(0, 120));
  await p.waitForTimeout(1200);
  return p;
}
const grab = async (p, name) => (await p.$('#view')).screenshot({ path: `${OUT}/${name}.png` });
for (const [btn, kind] of [
  ['huskSpawn', 'husk'],
  ['ravSpawn', 'ravager'],
  ['idolSpawn', 'idol'],
  ['flkSpawn', 'flicker'],
]) {
  const p = await scene();
  await grab(p, `${kind}-before`);
  await p.click('#' + btn);
  await p.waitForTimeout(700);
  await p.evaluate(() => window.__lb.freeze(true));
  await p.waitForTimeout(200);
  await grab(p, `${kind}-after`);
  const st = await p.evaluate(() => window.__lb.state());
  console.log(
    `${kind.padEnd(8)} foes=${st.foes.length} ${st.foes.map((f) => f.kind + '/' + f.atk).join(',')}`,
  );
  await p.close();
}
console.log(errs.length ? 'PAGE ERRORS:\n  ' + errs.slice(0, 6).join('\n  ') : 'no page errors');
await b.close();
