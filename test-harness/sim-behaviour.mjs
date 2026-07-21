// The sim's own verification. The frame oracle pins a static camera, so a broken drive or a
// dead combo photographs identically -- these two facts are what actually cover slice 9.
import { chromium } from 'playwright';
import { FOOT_SPEED } from '../src/morph/drive.js';
const b = await chromium.launch({ args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e).split('\n')[0]));
await p.goto('http://127.0.0.1:5200/stargrim-source/prototypes/layout-builder.html', {
  waitUntil: 'load',
  timeout: 30000,
});
await p.waitForTimeout(1400);
await p.evaluate(() => {
  const e = document.getElementById('seed');
  e.value = '1';
  e.dispatchEvent(new Event('input', { bubbles: true }));
});
await p.click('#genLayout');
await p.waitForTimeout(2000);
await p.click('#toWalk');
await p.waitForTimeout(1600);
await p.evaluate(() => window.__lb.set(0, 120));
await p.waitForTimeout(700);

// 1. THE DRIVE: hold forward, sample the speed curve, release and watch it decay
const curve = await p.evaluate(async () => {
  const c = document.getElementById('view');
  const r = c.getBoundingClientRect();
  const cx = r.left + r.width / 2,
    cy = r.top + r.height / 2;
  const T = (x, y) => new Touch({ identifier: 1, target: c, clientX: x, clientY: y });
  const fire = (t, x, y) =>
    c.dispatchEvent(
      new TouchEvent(t, {
        bubbles: true,
        cancelable: true,
        touches: [T(x, y)],
        changedTouches: [T(x, y)],
        targetTouches: [T(x, y)],
      }),
    );
  const out = [];
  let last = { ...window.__lb.player },
    lt = performance.now();
  fire('touchstart', cx, cy);
  fire('touchmove', cx, cy - 70);
  for (let k = 0; k < 8; k++) {
    await new Promise((r2) => setTimeout(r2, 100));
    const now = performance.now(),
      pl = window.__lb.player;
    out.push(+(Math.hypot(pl.x - last.x, pl.y - last.y) / ((now - lt) / 1000)).toFixed(1));
    last = { ...pl };
    lt = now;
  }
  fire('touchend', cx, cy);
  for (let k = 0; k < 4; k++) {
    await new Promise((r2) => setTimeout(r2, 100));
    const now = performance.now(),
      pl = window.__lb.player;
    out.push(+(Math.hypot(pl.x - last.x, pl.y - last.y) / ((now - lt) / 1000)).toFixed(1));
    last = { ...pl };
    lt = now;
  }
  return out;
});
const held = curve.slice(2, 8),
  released = curve.slice(8);
const top = Math.max(...held);
// A PERSON, NOT A VEHICLE. The cavern used to drive with the morph's accel and friction, so
// the first sample was well under the cap and the last kept coasting. driveFoot is instant
// on both ends -- the surface's own on-foot motion -- so the first sample IS the cap and the
// release is a dead stop.
const instant = curve[0] > top * 0.75;
// The cavern drives at the surface's ON FOOT pace, not the morph's 54: you walk into a cave.
// Asserted against FOOT_SPEED itself rather than a literal, with a band, because this samples
// wall-clock distance over 100ms windows and that jitters -- 30.6 one run, 34.7 the next. The
// band is wide enough for the sampling and far too narrow for the morph's 54.
const capped = top > FOOT_SPEED * 0.8 && top < FOOT_SPEED * 1.25;
const decayed = released[released.length - 1] < 3; // a person stops, they do not coast
console.log('  drive u/s:', curve.join(' '));
console.log(
  `  instant off the mark: ${instant} | caps at the foot pace ${FOOT_SPEED}: ${capped} (${top}) | stops dead: ${decayed}`,
);

// 2. THE STRING: stand in reach of a foe and it swings itself -- no button anywhere
await p.click('#huskSpawn');
await p.waitForTimeout(400);
const foe = (await p.evaluate(() => window.__lb.state().foes)).find((f) => !f.dead);
const before = foe ? foe.hp : 0;
await p.evaluate(([x, y]) => window.__lb.set(x - 26, y), [foe.x, foe.y]);
await p.waitForTimeout(2600);
const after = await p.evaluate(() => window.__lb.state().foes.filter((f) => !f.dead).length);
const killed = after === 0;
console.log(`  string: husk hp ${before} -> ${killed ? 'dead' : 'alive'} after 2.6s in reach`);

const ok = instant && capped && decayed && killed && errs.length === 0;
console.log(ok ? '\n  the sim behaves' : '\n  THE SIM REGRESSED', errs[0] || '');
await b.close();
process.exit(ok ? 0 : 1);
