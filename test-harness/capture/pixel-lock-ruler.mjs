// ── THE PIXEL-LOCK RULER ─────────────────────────────────────────────────
//
// Phase 1 of the [[Pixel Lock Arc]]. Before anything is changed, this measures
// what every view actually does, so "it looks better" never has to be the
// claim.
//
// WHAT IT MEASURES, and why this shape. A pixel-LOCKED view answers camera
// motion as a STAIRCASE: nudge the camera by less than a pixel and nothing at
// all changes; cross a whole pixel and the frame translates as one. A CRAWLING
// view answers continuously: every nudge, however small, resamples and
// scatters changed pixels across the frame.
//
// So the ruler does not take one reading. It SWEEPS sub-pixel displacements and
// reports the response curve, because the shape of that curve IS the property
// Mac asked about. A single number could not tell "locked" from "moved a
// little".
//
//   node test-harness/capture/pixel-lock-ruler.mjs
//   node test-harness/capture/pixel-lock-ruler.mjs --view=galaxy
//
// Needs the preview server on :4174 (npm run preview).

import { chromium } from 'playwright';

const BASE = 'http://localhost:4174/stargrim-source/';
const W = 430;
const H = 800;
// fractions of ONE screen pixel. A locked view must read 0 changed pixels for
// every one of these; the 1.0 entry is the crossing, where it must translate.
const NUDGES = [0.1, 0.25, 0.5, 0.75, 0.9, 1.0, 2.0];

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.split('=')[1] : d;
};

/** Changed-pixel count and the worst channel delta between two RGBA buffers. */
function diff(a, b) {
  if (a.length !== b.length) return { changed: -1, worst: -1 };
  let n = 0;
  let worst = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    if (d > 6) n++;
    if (d > worst) worst = d;
  }
  return { changed: n, worst };
}

/**
 * How well does `b` match `a` translated by (dx, dy)? A locked view crossing a
 * quantum should score ~100%: the same picture, moved whole.
 */
function translationMatch(a, b, dx, dy) {
  let same = 0;
  let total = 0;
  for (let y = 0; y < H; y++) {
    const sy = y + dy;
    if (sy < 0 || sy >= H) continue;
    for (let x = 0; x < W; x++) {
      const sx = x + dx;
      if (sx < 0 || sx >= W) continue;
      const i = (y * W + x) * 4;
      const j = (sy * W + sx) * 4;
      total++;
      const d =
        Math.abs(a[j] - b[i]) + Math.abs(a[j + 1] - b[i + 1]) + Math.abs(a[j + 2] - b[i + 2]);
      if (d <= 6) same++;
    }
  }
  return total ? (same / total) * 100 : 0;
}

// ── the views ────────────────────────────────────────────────────────────
// Each knows how to reach itself, how to freeze anything that animates on its
// own, and how to nudge its camera by an exact number of SCREEN PIXELS. That
// last part is the whole trick: a view whose camera cannot be moved by a known
// pixel count cannot be measured, and saying so is a finding, not a gap.
const VIEWS = {
  // THE CALIBRATION VIEW. The dungeon walk view is the one place the law is
  // already shipped and measured, so if the ruler cannot tell it apart from a
  // crawling view, the ruler is worthless — the harness README's own warning:
  // "a probe that measures nothing passes forever". Its quantum is a LO BLOCK
  // (PIX = 3 screen px), so every nudge in the sweep is sub-quantum and all of
  // them must read ZERO.
  dungeon: {
    url: `${BASE}prototypes/layout-builder.html`,
    quantumPx: 3,
    async enter(pg) {
      await pg.waitForFunction(() => !!window.__lb, null, { timeout: 30000 });
      await pg.evaluate(() => {
        const p = window.__lb.player;
        window.__base = { x: p.x, y: p.y };
      });
    },
    // ZV = 1.32 view px per world unit (layout-builder), so one SCREEN px is 1/ZV world
    async unit() {
      return 1 / 1.32;
    },
    // the walk harness owns its own loop, so the nudge must land and a frame
    // must be produced before the read; the settle is the atomicity here
    async sample(pg, worldDx) {
      await pg.evaluate((d) => {
        const b = window.__base;
        window.__lb.set(b.x + d, b.y);
      }, worldDx);
      await new Promise((r) => setTimeout(r, 140));
      return pg.evaluate(() => {
        const cs = [...document.querySelectorAll('canvas')];
        const c = cs.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
        const ctx = c.getContext('2d');
        return Array.from(ctx.getImageData(0, 0, c.width, c.height).data);
      });
    },
  },
  galaxy: {
    url: `${BASE}?cores=99`,
    async enter(pg) {
      await pg.evaluate(async () => {
        const rt = window.__runtime;
        rt.goto('map');
        await new Promise((r) => setTimeout(r, 900));
        const s = (rt.scenes ? rt.scenes.get('map') : null) || rt._active || rt.active;
        window.__v = s;
        // FREEZE. The map twinkles and the vessel drifts; both would swamp a
        // sub-pixel camera reading. Pin the clock and park the ship.
        s.update = () => {};
      });
    },
    /** world units per screen pixel, so a nudge can be exact */
    async unit(pg) {
      return pg.evaluate(() => 1 / window.__v.map._viewScale());
    },
    async nudge(pg, worldDx) {
      await pg.evaluate((d) => {
        const m = window.__v.map;
        if (window.__base == null) {
          // START ON A QUANTUM BOUNDARY. Without this the base can sit a hair
          // below a rounding threshold, so the very first sub-pixel nudge tips
          // it and a LOCKED view reads as if it moved — one legitimate step,
          // indistinguishable from crawl in the numbers. Measured exactly that:
          // a flat 341-pixel plateau that was one honest quantum step, not
          // motion. Aligning first is what makes "sub-quantum" mean it.
          const sc = m._viewScale() || 1;
          window.__base = Math.round(m.cam.panX * sc) / sc;
        }
        m.cam.panX = window.__base + d;
      }, worldDx);
    },
    // ATOMIC. Nudging in one page call and reading in another leaves a window
    // for the game's OWN requestAnimationFrame to repaint the canvas with the
    // live camera in between — which read as 450 phantom changed pixels and
    // sent me hunting a crawl that was not there. Nudge, render and read in a
    // single evaluate.
    async sample(pg, worldDx) {
      return pg.evaluate((d) => {
        const s = window.__v;
        const m = s.map;
        if (window.__base == null) {
          const sc = m._viewScale() || 1;
          window.__base = Math.round(m.cam.panX * sc) / sc;
        }
        m.cam.panX = window.__base + d;
        const c = document.querySelector('canvas');
        const ctx = c.getContext('2d');
        s.render(ctx, c.width, c.height, window.__game);
        return Array.from(ctx.getImageData(0, 0, c.width, c.height).data);
      }, worldDx);
    },
  },
};

async function measure(pg, view) {
  await view.enter(pg);
  await pg.waitForTimeout(400);
  const unit = await view.unit(pg);
  const base = Uint8ClampedArray.from(await view.sample(pg, 0));

  const rows = [];
  for (const px of NUDGES) {
    const shot = Uint8ClampedArray.from(await view.sample(pg, unit * px));
    const d = diff(base, shot);
    const npx = base.length / 4;
    const row = { px, changed: d.changed, worst: d.worst, pct: (d.changed / npx) * 100 };
    rows.push(row);
  }
  return { unit, rows };
}

(async () => {
  const only = arg('view', null);
  const names = only ? [only] : Object.keys(VIEWS);
  const b = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  for (const name of names) {
    const view = VIEWS[name];
    if (!view) {
      console.log(`no such view: ${name}`);
      continue;
    }
    const pg = await b.newPage({ viewport: { width: W, height: H } });
    const errs = [];
    pg.on('pageerror', (e) => errs.push(e.message.slice(0, 120)));
    await pg.goto(view.url, { waitUntil: 'networkidle' });
    await pg.waitForTimeout(2200);
    if (!view.quantumPx) {
      // the game boots behind a title tap; a prototype does not
      await pg.mouse.click(W / 2, 400);
      await pg.waitForTimeout(2600);
    }

    const { unit, rows } = await measure(pg, view);
    const qn = view.quantumPx || 1;
    console.log(
      `\n── ${name.toUpperCase()} ── (1 screen px = ${unit.toExponential(3)} world; quantum ${qn}px)`
    );
    console.log('  nudge   changed px      %      worst Δ');
    for (const r of rows) {
      console.log(
        `  ${r.px.toFixed(2)}px  ${String(r.changed).padStart(8)}  ${r.pct.toFixed(2).padStart(6)}%  ${String(r.worst).padStart(7)}`
      );
    }
    // THE VERDICT IS THE SHAPE OF THE CURVE, not a threshold. A locked view
    // answers in PLATEAUS — identical readings repeated, because motion inside a
    // quantum changes nothing and only a crossing does anything. A crawling view
    // answers with a different number every time.
    //
    // An earlier version asked "is it zero below one pixel", which is wrong twice
    // over: a rounded camera steps at the HALF pixel, and a view whose base sits
    // near a threshold takes one honest step immediately. Both read as crawl.
    const counts = rows.map((r) => r.changed);
    const distinct = new Set(counts).size;
    const repeats = counts.length - distinct;
    const locked = counts[0] === 0 && repeats >= 3;
    console.log(
      `  shape: ${distinct} distinct readings across ${counts.length} nudges (${repeats} exact repeats)`
    );
    console.log(
      `  VERDICT: ${locked ? 'LOCKED — the frame steps in plateaus' : 'CRAWLS — every nudge resamples differently'}`
    );
    if (errs.length) console.log('  page errors:', errs.join(' | '));
    await pg.close();
  }
  await b.close();
})();
