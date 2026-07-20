// ── THE PIXEL-LOCK RULER ─────────────────────────────────────────────────
//
// [[Pixel Lock Arc]], phase 1. Measures whether a view CRAWLS under the camera
// or STEPS, so "it looks better" never has to be the claim.
//
// A locked view answers camera motion as a STAIRCASE: nothing at all inside a
// quantum, a whole-frame step across one. A crawling view answers continuously.
// So this sweeps sub-pixel nudges and reads the SHAPE of the response — a single
// number cannot tell "locked" from "moved a little".
//
//   node test-harness/capture/pixel-lock-ruler.mjs
//   node test-harness/capture/pixel-lock-ruler.mjs --view=galaxy
//
// Needs the preview on :4174 (npm run preview).
//
// THREE RULES, each learned by getting a wrong answer first. Copy them into any
// future ruler:
//
//  1. CALIBRATE against a subject that already has the property. The dungeon
//     walk view is measured first every run: if the ruler cannot tell it from a
//     crawling view, the ruler measures nothing.
//  2. SWEEP IN ONE PAGE CALL. Sampling across separate evaluates lets real time
//     pass between frames, so anything animating on a clock inside render()
//     moves BETWEEN readings and lands in the numbers as if it were the camera.
//     Measured: a locked view reading 89 changed pixels across evaluates, and
//     exactly 0 swept back-to-back.
//  3. START ON A QUANTUM BOUNDARY, or a base sitting a hair under a rounding
//     threshold makes the first nudge tip it — one honest step, which reads
//     identically to crawl.

import { chromium } from 'playwright';

const BASE = 'http://localhost:4174/stargrim-source/';
const VIEWPORT = { width: 430, height: 800 };
const NUDGES = [0.1, 0.25, 0.5, 0.75, 0.9, 1.0, 2.0];

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.split('=')[1] : d;
};

// Each view installs a tiny in-page driver on window.__RULER: how far a screen
// pixel is in world units, where to start, and how to render one frame at a
// given camera offset.
const VIEWS = {
  // THE CALIBRATION SUBJECT — the one place the law already ships. Its quantum
  // is a LO BLOCK (3 screen px), so every nudge in the sweep is sub-quantum and
  // all of them must read zero.
  dungeon: {
    url: `${BASE}prototypes/layout-builder.html`,
    quantumPx: 3,
    boots: false,
    readyHook: '__lb',
    settle: 140, // the walk harness owns its loop; a frame must land per nudge
    install: () => {
      window.__RULER = {
        unit: () => 1 / 1.32, // ZV view px per world unit (layout-builder)
        alignBase: () => ({ x: window.__lb.player.x, y: window.__lb.player.y }),
        shot(base, px) {
          window.__lb.set(base.x + px * this.unit(), base.y);
          const cs = [...document.querySelectorAll('canvas')];
          const c = cs.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
          return c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        },
      };
    },
  },

  // THE SURFACE. Driven the way surface-parity drives it — a frame that is NOT
  // running (fresh createSurface, time injected, one renderSurface) — because a
  // live frame's dust, flicker and particles would swamp a camera reading. Only
  // the camera moves between shots.
  surface: {
    url: `${BASE}prototypes/pixel-lock-surface.html?pixellock=1`,
    quantumPx: 2, // the terrain renders at 1/RS and upscales; RS_BASE is 2
    boots: false,
    readyHook: '__SURF',
    install: () => {
      const M = window.__SURF;
      window.__RULER = {
        unit: () => M.probe.unit(),
        alignBase() {
          const u = M.probe.unit();
          return Math.round(M.probe.x / u) * u;
        },
        shot(base, px) {
          M.probe.set(base + px * M.probe.unit());
          M.draw();
          return M.ctx.getImageData(0, 0, M.c.width, M.c.height).data;
        },
      };
    },
  },

  galaxy: {
    url: `${BASE}?cores=99`,
    quantumPx: 1,
    boots: true,
    scene: 'map',
    install: () => {
      const s = window.__RULER_SCENE;
      s.update = () => {}; // freeze the vessel follow
      window.__RULER = {
        unit: () => 1 / (s.map._viewScale() || 1),
        alignBase() {
          const sc = s.map._viewScale() || 1;
          return Math.round(s.map.cam.panX * sc) / sc;
        },
        shot(base, px) {
          s.map.cam.panX = base + px * this.unit();
          const c = document.querySelector('canvas');
          const ctx = c.getContext('2d');
          s.render(ctx, c.width, c.height, window.__game);
          return ctx.getImageData(0, 0, c.width, c.height).data;
        },
      };
    },
  },

  flight: {
    url: `${BASE}?cores=99`,
    quantumPx: 1,
    boots: true,
    scene: 'flight',
    install: () => {
      const s = window.__RULER_SCENE;
      s.update = () => {}; // freeze the orbits + the ship
      window.__RULER = {
        unit: () => 1 / (s._cam.zoom || 1),
        alignBase() {
          const z = s._cam.zoom || 1;
          return Math.round(s._cam.x * z) / z;
        },
        shot(base, px) {
          s._cam.x = base + px * this.unit();
          const c = document.querySelector('canvas');
          const ctx = c.getContext('2d');
          s.render(ctx, c.width, c.height, window.__game);
          return ctx.getImageData(0, 0, c.width, c.height).data;
        },
      };
    },
  },
};

async function sweep(pg, nudges, settle) {
  // THE DIFFING HAPPENS IN-PAGE. Returning ten full RGBA frames as JSON arrays
  // is ~7M numbers and blew the node heap outright; only the counts cross.
  return pg.evaluate(
    async ([ns, ms]) => {
      const v = window.__RULER;
      const base = v.alignBase();
      const settleFor = async () => {
        if (ms) await new Promise((r) => setTimeout(r, ms));
      };
      const diff = (a, b) => {
        let changed = 0;
        let worst = 0;
        for (let k = 0; k < a.length; k += 4) {
          const d =
            Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]);
          if (d > 6) changed++;
          if (d > worst) worst = d;
        }
        return { changed, worst };
      };
      const first = Uint8ClampedArray.from(v.shot(base, 0));
      await settleFor();
      const total = first.length / 4;
      const rows = [];
      for (const px of ns) {
        const shot = Uint8ClampedArray.from(v.shot(base, px));
        await settleFor();
        const d = diff(first, shot);
        rows.push({ px, changed: d.changed, worst: d.worst, pct: (d.changed / total) * 100 });
      }
      // NOISE FLOOR: two renders at the SAME camera. Anything but zero means the
      // view is not deterministic and every reading above it is suspect.
      const n1 = Uint8ClampedArray.from(v.shot(base, 0));
      await settleFor();
      const n2 = Uint8ClampedArray.from(v.shot(base, 0));
      return { unit: v.unit(), rows, noise: diff(n1, n2).changed };
    },
    [nudges, settle || 0]
  );
}

(async () => {
  const only = arg('view', null);
  const names = only ? [only] : Object.keys(VIEWS);
  const b = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  let bad = 0;
  for (const name of names) {
    const view = VIEWS[name];
    if (!view) {
      console.log(`no such view: ${name}`);
      continue;
    }
    const pg = await b.newPage({ viewport: VIEWPORT });
    const errs = [];
    pg.on('pageerror', (e) => errs.push(e.message.slice(0, 120)));
    await pg.goto(view.url, { waitUntil: 'networkidle' });
    await pg.waitForTimeout(2200);
    if (view.boots) {
      await pg.mouse.click(VIEWPORT.width / 2, 400);
      await pg.waitForTimeout(2600);
      await pg.evaluate(async (key) => {
        const rt = window.__runtime;
        rt.goto(key);
        await new Promise((r) => setTimeout(r, 900));
        window.__RULER_SCENE = (rt.scenes ? rt.scenes.get(key) : null) || rt._active || rt.active;
      }, view.scene);
    } else {
      // each prototype names its own readiness hook; assuming one view's is the
      // fastest way to make a new view look broken
      const hook = view.readyHook;
      await pg.waitForFunction((h) => !!window[h], hook, { timeout: 30000 });
    }
    await pg.evaluate(view.install);
    await pg.waitForTimeout(300);

    const { unit, rows, noise: nf } = await sweep(pg, NUDGES, view.settle);

    console.log(
      `\n── ${name.toUpperCase()} ── (1 screen px = ${unit.toExponential(3)} world; quantum ${view.quantumPx}px)`
    );
    console.log('  nudge   changed px      %      worst Δ');
    for (const r of rows) {
      console.log(
        `  ${r.px.toFixed(2)}px  ${String(r.changed).padStart(8)}  ${r.pct.toFixed(2).padStart(6)}%  ${String(r.worst).padStart(7)}`
      );
    }
    const counts = rows.map((r) => r.changed);
    const distinct = new Set(counts).size;
    const repeats = counts.length - distinct;
    const locked = nf === 0 && counts[0] === 0 && repeats >= 3;
    console.log(`  noise floor: ${nf} px (same camera, two renders)`);
    console.log(`  shape: ${distinct} distinct across ${counts.length} nudges, ${repeats} repeats`);
    console.log(
      `  VERDICT: ${locked ? 'LOCKED — the frame steps in plateaus' : 'CRAWLS — every nudge resamples differently'}`
    );
    if (!locked) bad++;
    if (errs.length) console.log('  page errors:', errs.join(' | '));
    await pg.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
