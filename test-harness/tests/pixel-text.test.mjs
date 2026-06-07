// Pixel text (in-canvas bitmap font). Glyph structural integrity (uniform
// 5x8 cells, valid chars), measureText math, and drawText raster correctness
// via a fake ctx. See docs/bible/02-Roadmap/System Schematic Arc.md (Piece 1).

import {
  drawText,
  measureText,
  glyphRows,
  glyphSet,
  hasGlyph,
  GLYPH_W,
  GLYPH_H,
  CELL_H,
  BASELINE,
} from '../../src/ui/pixelText.js';

let pass = 0;
let fail = 0;
const ok = (n, c) => {
  if (typeof c === 'function') c = c();
  if (c) pass++;
  else {
    fail++;
    console.error('FAIL:', n);
  }
};

// fake ctx that records ink rects into a set of "x,y" pixel keys (scale-1 cells
// expanded), so we can assert exact raster output deterministically.
function makeCtx() {
  return {
    fillStyle: '#000',
    px: new Set(),
    calls: 0,
    fillRect(x, y, w, h) {
      this.calls++;
      for (let yy = y; yy < y + h; yy++)
        for (let xx = x; xx < x + w; xx++) this.px.add(`${xx},${yy}`);
    },
  };
}

// ── structural integrity: every glyph is a clean 5-wide x 8-tall cell ──
ok('all glyphs 8 rows x 5 cols, only #/. chars', () => {
  for (const ch of glyphSet()) {
    const rows = glyphRows(ch);
    if (rows.length !== CELL_H) return false;
    for (const r of rows) {
      if (r.length !== GLYPH_W) return false;
      if (!/^[#.]+$/.test(r)) return false;
    }
  }
  return true;
});

ok('descender row (7) only used by descender glyphs', () => {
  const descenders = new Set(['g', 'j', 'p', 'q', 'y', ',', ';']);
  for (const ch of glyphSet()) {
    const row7 = glyphRows(ch)[7];
    const hasInk = row7.includes('#');
    if (hasInk && !descenders.has(ch)) {
      console.error('  unexpected descender ink in', JSON.stringify(ch));
      return false;
    }
  }
  return true;
});

ok('expected coverage: A-Z, a-z, 0-9, space present', () => {
  for (let c = 65; c <= 90; c++) if (!hasGlyph(String.fromCharCode(c))) return false; // A-Z
  for (let c = 97; c <= 122; c++) if (!hasGlyph(String.fromCharCode(c))) return false; // a-z
  for (let c = 48; c <= 57; c++) if (!hasGlyph(String.fromCharCode(c))) return false; // 0-9
  return hasGlyph(' ');
});

ok('cap glyphs fill row 0 region, x-height lowercase blank rows 0-1', () => {
  // 'a' (x-height) must have no ink in rows 0,1; 'A' must have ink in row 0
  const a = glyphRows('a');
  const A = glyphRows('A');
  return !a[0].includes('#') && !a[1].includes('#') && A[0].includes('#');
});

// ── measureText ──
ok('measure empty = 0 width', () => measureText('').w === 0);
ok('measure single glyph = GLYPH_W*scale', () => {
  const m = measureText('A', { scale: 1, tracking: 1 });
  return m.w === GLYPH_W && m.h === CELL_H && m.cap === GLYPH_H;
});
ok('measure n glyphs = n*(W+track) - track (no trailing track)', () => {
  const m = measureText('ABC', { scale: 1, tracking: 1 });
  return m.w === 3 * (GLYPH_W + 1) - 1; // 3*6-1 = 17
});
ok(
  'measure scales',
  () => measureText('AB', { scale: 3, tracking: 1 }).w === (2 * (GLYPH_W + 1) - 1) * 3,
);

// ── drawText raster ──
ok('drawText deterministic (same ink twice)', () => {
  const a = makeCtx();
  const b = makeCtx();
  drawText(a, 'Stargrim 42', 3, 5, { scale: 2 });
  drawText(b, 'Stargrim 42', 3, 5, { scale: 2 });
  if (a.px.size !== b.px.size) return false;
  for (const k of a.px) if (!b.px.has(k)) return false;
  return true;
});

ok('drawText returns measured width', () => {
  const c = makeCtx();
  const r = drawText(c, 'HELLO', 0, 0, { scale: 2 });
  return r.w === measureText('HELLO', { scale: 2 }).w;
});

ok('space paints nothing; letter paints something', () => {
  const sp = makeCtx();
  drawText(sp, ' ', 0, 0, { scale: 1 });
  const a = makeCtx();
  drawText(a, 'A', 0, 0, { scale: 1 });
  return sp.px.size === 0 && a.px.size > 0;
});

ok('unknown char renders tofu (paints, no throw)', () => {
  const c = makeCtx();
  let threw = false;
  try {
    drawText(c, '\u2603', 0, 0, { scale: 1 }); // snowman — not in font
  } catch {
    threw = true;
  }
  return !threw && c.px.size > 0;
});

ok('ink stays within the cell box (scale 1, single glyph at origin)', () => {
  // worst case: 'M' fills width; assert all ink within [0,GLYPH_W) x [0,CELL_H)
  const c = makeCtx();
  drawText(c, 'M', 0, 0, { scale: 1, tracking: 1, baseline: 'top', align: 'left' });
  for (const k of c.px) {
    const [x, y] = k.split(',').map(Number);
    if (x < 0 || x >= GLYPH_W || y < 0 || y >= CELL_H) return false;
  }
  return true;
});

ok('align center/right shift left edge correctly', () => {
  const wL = (() => {
    const c = makeCtx();
    drawText(c, 'X', 100, 0, { scale: 1, align: 'left' });
    return Math.min(...[...c.px].map((k) => +k.split(',')[0]));
  })();
  const wC = (() => {
    const c = makeCtx();
    drawText(c, 'X', 100, 0, { scale: 1, align: 'center' });
    return Math.min(...[...c.px].map((k) => +k.split(',')[0]));
  })();
  const wR = (() => {
    const c = makeCtx();
    drawText(c, 'X', 100, 0, { scale: 1, align: 'right' });
    return Math.min(...[...c.px].map((k) => +k.split(',')[0]));
  })();
  // left anchors at x; center ~ x - w/2; right ~ x - w. So left > center > right.
  return wL > wC && wC > wR;
});

ok('baseline anchor places cap-top above y', () => {
  // baseline='baseline' => cap top = y - BASELINE*scale; top row of 'I' should be there
  const c = makeCtx();
  drawText(c, 'I', 0, 20, { scale: 1, baseline: 'baseline' });
  const minY = Math.min(...[...c.px].map((k) => +k.split(',')[1]));
  return minY === 20 - BASELINE;
});

console.log(`\npixel-text: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
