// CAVERN DEPTH RIGIDITY (2026-07-24, Mac: "when moving up and down is when this happens").
//
// The measurement that isolated the cavern's remaining distortion to a single band.
// Run against `vite preview` on the built site:  node tools/cavern-depth-rigidity.mjs
//
// METHOD. Step the camera by EXACTLY one lo row of depth (1/(T_CT*ZVL) = 3.448 world units)
// or one lo column across (1/ZVL = 2.069). Either is a single pixel of camera movement, and
// both MUST be a perfectly uniform shift of the whole frame. Measure the terrain only --
// excluding the HUD and the centre band where the player stands, because neither scrolls and
// both otherwise dominate the number (they inflated every earlier reading of mine).
//
// WHAT IT REPORTED, at 412x915 dpr 2.35, cavern 42:
//   noise floor (no movement)        0.000%
//   three columns ACROSS             0.000%   <- horizontal is perfect
//   one row IN DEPTH                 3.171%   <- vertical is not
//   ...with all shading removed      1.406%   <- so ~45% of it is geometry, ~55% shading
//   ...with the column cache off     3.112%   <- the cache is not hiding anything
//
// AND THE KEY RESULT -- measure the best shift PER SCREEN BAND. Every band shifts by exactly
// 12 device px, so the motion IS a uniform translation. But the residual is ZERO in every
// band except three straddling the HORIZON:
//   far bands      0.00%  0.00%  0.00%
//   horizon bands  2.82%  9.56%  14.29%
//   near bands     0.00%  0.00%
// So the defect is LOCAL to the horizon, not a global renderer property.
//
// RULED OUT by measurement, do not re-walk:
//   - the depth-sample lattice phase. STEP = Q/2 makes the lattices commensurate, which looks
//     certain on paper. Measured WORSE three ways: 3.171 -> 4.568 with shading, 1.406 -> 1.801
//     without, and 1.801 again after replacing the walk's `Math.floor(camYs/STEP)` with
//     `Math.round`. That last was worth testing because floor genuinely DOES flap by one on
//     5% of camera rows here (camYs/STEP lands on exact integers and floating point delivers
//     57.99999999999999) -- a real defect, just not this one.
//   - `| 0` truncation vs Math.floor on the slab top: byte-identical, 1.406% both.
//   - giving the FIRST slab a world-derived gradient bound (project one STEP nearer,
//     use that for slabH, keep the DRAW clipped at HL). This is the lead below, and
//     it is WRONG: measured 5.54% -> 13.09% on the horizon band, a controlled A/B on
//     the same seed and viewport (2026-07-25). The extra sample makes the first slab's
//     gradient depend on a second world point, so the band re-shades twice over rather
//     than once. Do not re-walk it in this form.
//   - THE FALLOFF ITSELF. Setting f = 1 (no in-slab gradient at all) leaves the
//     horizon band at 5.67% against a 5.54% baseline -- UNCHANGED. This refutes the
//     standing lead below: the horizon residual is GEOMETRY, not shading, and no
//     amount of gradient work will move it. Measure this first before believing any
//     shading theory (2026-07-25).
//   - snapping the FOREGROUND solve onto the march's own STEP lattice, so both sides
//     of the seam sample the same world points: 5.38%, unchanged. The two passes
//     disagreeing about which world point a row is was a good theory and is not it.
//   - moving the foreground/march SEAM down 12 lo rows (both the clip and the
//     foreground start): 22.74% and it SPREAD into the band below (0.25 -> 9.27).
//     So the seam is genuinely involved and HL is load-bearing -- but the defect is
//     not simply that the seam exists in the wrong place.
//   - the VISUAL_CEILING_RISE discontinuity (visualZ jumps 36 the instant a sample
//     crosses ROCK, and that boundary IS the ceiling silhouette): set to 0, the band
//     is 5.67% -- unchanged. Not it. (Band 3 did improve 0.70 -> 0.02, so the rise
//     costs a little rigidity further out, but it is not the horizon defect.)
//   - raising the seam 12 lo rows, so the per-row solve owns MORE rows and the slab
//     march owns fewer: the horizon band nearly CLEARS, 5.54 -> 0.57 -- but the band
//     above it rises 0.70 -> 8.33. THE RESIDUAL FOLLOWS THE SEAM. Combined with the
//     +12 result (22.74, spreading below) this makes HL a local MINIMUM, which is why
//     it is load-bearing: the defect is the HANDOVER ITSELF, not where it sits, and
//     relocating it only moves the damage. (2026-07-25)
//   - starting the silhouette chain at BH instead of HL: far worse, 13.4%. HL is load-bearing
//     for the layout, so the fix is not simply moving it.
//
// THE LEAD BELOW IS REFUTED (2026-07-25) -- see the falloff entry above. It is kept
// because the observation about slabH is still TRUE, it simply is not the cause of the
// measured residual. What survives: the seam is involved (moving it is much worse), the
// residual is geometry, and the near-band 9.07% is a SEPARATE defect that no experiment
// here moved by even 0.2%.
//
// THE LEAD. `let sil = HL` starts each column's silhouette chain at a FIXED SCREEN ROW while
// the world translates under it, so the slab that meets the horizon has its extent clipped by
// a constant and its height changes by a pixel as the camera moves in depth -- and slabH sets
// the in-slab falloff gradient, so that band re-shades. That matches where the residual is
// exactly. Naively moving the chain start is wrong -- and so is the obvious repair
// (see the RULED OUT entry above): the fix must make the first slab's gradient extent
// INVARIANT under a depth step, not merely derived from a different world point.
//
// ── FOUND AND FIXED (2026-07-25) ─────────────────────────────────────────────
// The band averages were HIDING it. A per-ROW profile showed the residual was not
// spread across the horizon at all: it was a single contiguous block of 12 device
// px at screen fraction 0.499 sitting at 76.4%, while the whole frame shifted by
// exactly 12 device px. A band the width of the shift, not shifting -- the seam
// was PINNED TO THE SCREEN by `let sil = HL`, and world content crossed it
// mid-translation.
//
// Every earlier experiment moved the seam to a DIFFERENT SCREEN ROW, which is why
// none of them helped: HL+12 and HL-12 are just as pinned as HL. The fix is to
// anchor the seam to the march's own STEP lattice --
//   wySeam  = Math.round(camYs / STEP) * STEP
//   seamRow = (HL + (wySeam - camYs) * T_CT * ZVL) | 0
// -- so it flips in phase with the samples instead of standing still. Its travel
// is 0.58 lo rows, sub-row by design: the seam does not drift, it just stops
// being still while the world moves.
//
// MEASURED: horizon band 5.54% -> 0.97%, and the 76.4% block is gone from the row
// profile entirely. The near-band 9.07% is untouched, as expected -- see below.
//
// WHERE IT STANDS (2026-07-25). The residual is GEOMETRY, it FOLLOWS THE SEAM, and HL
// is a local minimum -- so the next work is to make the two passes agree ACROSS the
// handover rather than to move or retune it. The asymmetry to attack: the per-row solve
// gives every row its own world point, while the march paints a whole slab's rows from
// ONE sample, and near the horizon a slab is only a few rows tall, so a one-row
// quantisation of the slab's extent reassigns pixels between samples. Note the march's
// per-row height term (h) is already correct for a WALL FACE -- so naively per-row
// solving inside the march is wrong, and that is the trap in this direction.
//
// STILL OPEN (2026-07-25). A second, SEPARATE residual sits in the near band at 9.07%,
// present identically with and without the horizon experiment, so it is its own defect
// and not a side effect of the horizon one.
import { chromium } from 'playwright';

const QY = 3.4482758620689653; // one lo row of depth
const QX = 1 / 0.48333333333333334; // one lo column across

const b = await chromium.launch({ args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.35 });
await p.goto('http://127.0.0.1:5200/stargrim-source/?cavern=42', {
  waitUntil: 'load',
  timeout: 30000,
});
await p.waitForFunction('!!window.__runtime', { timeout: 20000 });
await p.waitForTimeout(4500);

const base = await p.evaluate(() => {
  const s = window.__runtime.active._w.sim;
  s.player.vx = 0;
  s.player.vy = 0;
  return { x: s.player.x, y: s.player.y };
});
const put = (o) =>
  p.evaluate((v) => {
    const s = window.__runtime.active._w.sim;
    s.player.x = v.x;
    s.player.y = v.y;
    s.camX = v.x;
    s.camY = v.y;
    s.player.vx = 0;
    s.player.vy = 0;
  }, o);

for (const [tag, to] of [
  ['still', base],
  ['x', { x: base.x + QX * 3, y: base.y }],
  ['y', { x: base.x, y: base.y + QY }],
]) {
  await put(base);
  await p.waitForTimeout(160);
  await p.screenshot({ path: `/tmp/rig-${tag}-0.png` });
  await put(to);
  await p.waitForTimeout(160);
  await p.screenshot({ path: `/tmp/rig-${tag}-1.png` });
}
console.log('frames in /tmp/rig-*.png — compare with the per-band analysis described above');
await b.close();
