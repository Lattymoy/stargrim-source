// CAVE MOUTHS: the surface's openings into a cavern (Cavern Integration Arc, Phase A).
// The distribution is the whole contract -- placement is pure, so it can be measured exactly
// rather than eyeballed on a planet.
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';
import {
  mouthForCell,
  mouthsNear,
  nearestMouth,
  atMouth,
  distSqTo,
  MOUTH_CHANCE,
  MOUTH_CELL,
  MOUTH_JITTER,
  MOUTH_W_MIN,
  MOUTH_W_MAX,
  HOLE_FRAC,
  mouthRadius,
  partnerFor,
  pairSeed,
  cavernFor,
  PAIR_MIN_DIST,
  PAIR_REACH,
  DIST_FALLOFF,
  mouthDistScale,
} from '../../src/space/caveMouths.js';

const t = harness('cave-mouths');
const assert = (c, m, got) => t.assert(c, got !== undefined ? m + ' -- ' + got : m);

// ── determinism: a mouth is a fact about a place, not a roll ──
{
  let same = 0,
    n = 0;
  for (let i = -40; i < 40; i++)
    for (let j = -40; j < 40; j++) {
      const a = mouthForCell(i, j, MOUTH_CELL, 12345);
      const b = mouthForCell(i, j, MOUTH_CELL, 12345);
      n++;
      if (JSON.stringify(a) === JSON.stringify(b)) same++;
    }
  assert(same === n, 'mouths: the same cell and seed always give the same mouth', `${same}/${n}`);
}

// a different seed is a different planet
{
  let differ = 0,
    held = 0;
  for (let i = 0; i < 200; i++) {
    const a = mouthForCell(i, 7, MOUTH_CELL, 1);
    const b = mouthForCell(i, 7, MOUTH_CELL, 2);
    if (!!a !== !!b) differ++;
    else if (a && b && a.x !== b.x) differ++;
    else held++;
  }
  assert(
    differ > 0,
    'mouths: a different seed rolls a different planet',
    `${differ} of 200 differ`,
  );
  void held;
}

// ── the gate: the rate is what the tunable says ──
{
  let hit = 0,
    n = 0;
  for (let i = -120; i < 120; i++)
    for (let j = -120; j < 120; j++) {
      n++;
      if (mouthForCell(i, j, MOUTH_CELL, 99)) hit++;
    }
  const rate = hit / n;
  assert(
    Math.abs(rate - MOUTH_CHANCE) < 0.01,
    'mouths: the gate matches MOUTH_CHANCE over 57,600 cells',
    rate.toFixed(4),
  );
}

// ── siting: inside its own cell, never on the lattice ──
{
  let outside = 0,
    onLattice = 0,
    n = 0;
  for (let i = -60; i < 60; i++)
    for (let j = -60; j < 60; j++) {
      const m = mouthForCell(i, j, MOUTH_CELL, 7);
      if (!m) continue;
      n++;
      const lx = m.x / MOUTH_CELL - i,
        ly = m.y / MOUTH_CELL - j;
      if (lx < 0 || lx > 1 || ly < 0 || ly > 1) outside++;
      if (Math.abs(lx - 0.5) < 1e-9 && Math.abs(ly - 0.5) < 1e-9) onLattice++;
    }
  assert(n > 100, 'mouths: the sample has enough mouths to judge', String(n));
  assert(outside === 0, 'mouths: a mouth stays inside its own cell', String(outside));
  assert(onLattice === 0, 'mouths: the jitter keeps them off the lattice', String(onLattice));
  assert(MOUTH_JITTER > 0 && MOUTH_JITTER < 1, 'mouths: the jitter cannot push one out of cell');
}

// ── the descriptor: every field inside its stated range ──
{
  let bad = 0,
    n = 0;
  for (let i = -60; i < 60; i++)
    for (let j = -60; j < 60; j++) {
      const m = mouthForCell(i, j, MOUTH_CELL, 31);
      if (!m) continue;
      n++;
      if (!(m.w >= MOUTH_W_MIN && m.w <= MOUTH_W_MAX)) bad++;
      if (!(m.face >= 0 && m.face < Math.PI * 2)) bad++;
      if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) bad++;
      if (!(m.cavernSeed >>> 0 === m.cavernSeed)) bad++;
    }
  assert(bad === 0, 'mouths: width, facing, position and cavern seed all in range', `${bad}/${n}`);
}

// ── the cavern behind a mouth is that mouth's own, and stable ──
{
  const a = mouthForCell(3, 4, MOUTH_CELL, 555);
  const b = mouthForCell(3, 4, MOUTH_CELL, 555);
  const other = mouthForCell(9, 4, MOUTH_CELL, 555);
  if (a && b) assert(a.cavernSeed === b.cavernSeed, 'mouths: the same mouth opens the same cavern');
  if (a && other)
    assert(a.cavernSeed !== other.cavernSeed, 'mouths: two mouths do not share one cavern');
}

// ── the near query: what it returns is what the grid holds ──
{
  const cs = MOUTH_CELL;
  const near = mouthsNear(0, 0, cs, 4242, null, 2);
  let byHand = 0;
  for (let di = -2; di <= 2; di++)
    for (let dj = -2; dj <= 2; dj++) if (mouthForCell(di, dj, cs, 4242)) byHand++;
  assert(near.length === byHand, 'mouths: mouthsNear returns exactly the cells in reach');
  const gated = mouthsNear(0, 0, cs, 4242, () => false, 2);
  assert(gated.length === 0, 'mouths: an unwalkable site is dropped');
}

// ── nearest + entry ──
{
  const set = [
    { x: 100, y: 0 },
    { x: 10, y: 0 },
    { x: 500, y: 500 },
  ];
  assert(nearestMouth(set, 0, 0).x === 10, 'mouths: nearestMouth picks the nearest');
  assert(nearestMouth([], 0, 0) === null, 'mouths: nearestMouth of nothing is null');
  assert(distSqTo({ x: 3, y: 4 }, 0, 0) === 25, 'mouths: distSqTo is squared distance');
  // THE HOLE YOU SEE IS THE HOLE YOU ENTER. A fixed radius against a width-scaled drawing
  // meant a 130-unit mouth accepted you only within the middle 47% of what was on screen --
  // Mac found a sinkhole and could not walk into it. Both sides take HOLE_FRAC now.
  // THE GUARD THAT WOULD HAVE CAUGHT IT. Asserting mouthRadius equals `w * 0.5 * HOLE_FRAC`
  // only re-states the formula: change both and it still passes. The bug was that the
  // RENDERER drew the hole at one size and atMouth accepted you at another, in two different
  // files, so the check has to span them -- surfaceWorld must scale its ellipse by the very
  // constant this module tests against.
  const world = readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8');
  const hStart = world.indexOf('function renderCaveMouths()'); // exact: a prefix match
  // would have found renderCaveMouthsX too, which is how the first version of this guard
  // failed to fire when the rename it was written for was reintroduced
  const holeDraw = hStart < 0 ? '' : world.slice(hStart);
  const holeBody = holeDraw.slice(0, holeDraw.indexOf('\n}'));
  // the slice must EXIST before anything is asserted about it. The negative check below
  // ("carries no copy of the number") passes over an empty string, so without this a rename
  // of renderCaveMouths would turn it into an assertion about nothing -- which is exactly how
  // two checks shipped green today while proving nothing at all.
  assert(
    holeBody.length > 200,
    'mouths: the renderer body is where the test thinks it is',
    String(holeBody.length),
  );
  assert(
    /HOLE_FRAC/.test(holeBody),
    'mouths: the RENDERER sizes its hole by HOLE_FRAC, the same constant entry uses',
  );
  assert(!/\b0\.86\b/.test(holeBody), 'mouths: and does not carry its own copy of that number');

  const wide = { x: 0, y: 0, w: 130 },
    narrow = { x: 0, y: 0, w: 70 };
  assert(mouthRadius(wide) > mouthRadius(narrow), 'mouths: a wider mouth has a wider entry');
  for (const m of [wide, narrow]) {
    const r = m.w * 0.5 * HOLE_FRAC;
    assert(Math.abs(mouthRadius(m) - r) < 1e-9, 'mouths: entry radius IS the drawn hole', m.w);
    assert(atMouth(m, r - 1, 0), 'mouths: anywhere in the hole enters (w=' + m.w + ')');
    assert(!atMouth(m, r + 2, 0), 'mouths: outside the hole does not (w=' + m.w + ')');
  }
}

// ── spacing: rare enough that finding one is an event ──
{
  const found = [];
  for (let i = -80; i < 80; i++)
    for (let j = -80; j < 80; j++) {
      const m = mouthForCell(i, j, MOUTH_CELL, 2026);
      if (m) found.push(m);
    }
  let sum = 0;
  for (const m of found) {
    let bd = Infinity;
    for (const o of found) {
      if (o === m) continue;
      const d = distSqTo(o, m.x, m.y);
      if (d < bd) bd = d;
    }
    sum += Math.sqrt(bd);
  }
  const mean = sum / found.length;
  // BOUND LOWERED 2026-07-21 (Mac: "I dont see any caverns spawning"). This said 2500,
  // and the rate that satisfied it put a mouth every ~4,811u against a green landmark
  // that only carries 1,600 -- from 3,000 random standing points the nearest mouth
  // averaged 2,433u away and a marker was visible from 30% of the map. The property
  // worth keeping is that a cavern is the RAREST of the three landmarks, not a specific
  // thousand: seams sit ~836u apart and fights ~537u, so 1,200 keeps mouths comfortably
  // the sparsest while leaving them findable. zone-spacing.test.mjs asserts the ordering
  // against the other two directly, which is the version that cannot drift.
  assert(
    mean > 1200,
    'mouths: still the sparsest of the three landmarks by a clear margin',
    Math.round(mean) + 'u',
  );
  console.log(
    `  (${found.length} mouths over 160x160 cells, mean nearest-neighbour ${Math.round(mean)}u)`,
  );
}

// ── THE PAIRING (Cavern Integration Arc, Phase C) ──
// A cavern connects two surface mouths, and nothing is stored -- so both ends must compute
// the same place from geography alone. That makes SYMMETRY the whole contract: if A's partner
// is B, B's partner must be A, or the cavern you walk out of is not the one you walked into.
{
  const SEED = 4242;
  const all = [];
  for (let i = -40; i < 40; i++)
    for (let j = -40; j < 40; j++) {
      const m = mouthForCell(i, j, MOUTH_CELL, SEED);
      if (m) all.push(m);
    }
  assert(all.length > 100, 'pair: the sample has enough mouths to judge', String(all.length));

  let paired = 0,
    dead = 0,
    asym = 0,
    mismatch = 0,
    tooClose = 0;
  for (const m of all) {
    const p = partnerFor(m, MOUTH_CELL, SEED, null);
    if (!p) {
      dead++;
      continue;
    }
    paired++;
    const back = partnerFor(p, MOUTH_CELL, SEED, null);
    if (!back || back.ci !== m.ci || back.cj !== m.cj) asym++;
    if (pairSeed(m, p) !== pairSeed(p, m)) mismatch++;
    if (Math.hypot(p.x - m.x, p.y - m.y) < PAIR_MIN_DIST) tooClose++;
  }
  assert(asym === 0, 'pair: MUTUAL -- every partner names its partner back', String(asym));
  assert(mismatch === 0, 'pair: and both ends compute the same cavern seed', String(mismatch));
  assert(tooClose === 0, 'pair: no tunnel shorter than PAIR_MIN_DIST -- a hole, not a route');
  assert(paired > 0 && dead > 0, `pair: geography decides -- ${paired} routes, ${dead} dead ends`);
  // the search reaches far enough to find a partner worth walking to, and no further: a
  // pairing that scanned the planet would be a different (and much slower) design
  assert(
    PAIR_REACH >= 2 && PAIR_REACH <= 5,
    'pair: the search is a handful of cells',
    String(PAIR_REACH),
  );
  const span = PAIR_REACH * MOUTH_CELL;
  assert(
    span > PAIR_MIN_DIST,
    'pair: and reaches past the shortest tunnel worth digging',
    `${span} vs ${PAIR_MIN_DIST}`,
  );
  // the drawn hole shrinks with range but is TRUE where you stand -- the property that keeps
  // "the hole you see is the hole you enter" honest at the only moment it matters
  assert(
    Math.abs(mouthDistScale({ x: 0, y: 0 }, 0, 0) - 1) < 1e-9,
    'pair: full size at the camera',
  );
  assert(
    mouthDistScale({ x: DIST_FALLOFF, y: 0 }, 0, 0) === 0.5,
    'pair: half size at DIST_FALLOFF, by construction',
  );

  // a dead end opens its OWN cavern, which is what cavernSeed has always been
  const lone = all.find((m) => !partnerFor(m, MOUTH_CELL, SEED, null));
  if (lone) {
    const c = cavernFor(lone, MOUTH_CELL, SEED, null);
    assert(!c.throughRoute && c.partner === null, 'pair: an unpaired mouth is a dead end');
    assert(c.seed === lone.cavernSeed, 'pair: and opens the cavern it always opened');
  }
  // a paired mouth opens the one BETWEEN them, not its own
  const duo = all.find((m) => partnerFor(m, MOUTH_CELL, SEED, null));
  if (duo) {
    const c = cavernFor(duo, MOUTH_CELL, SEED, null);
    assert(c.throughRoute && c.partner, 'pair: a paired mouth is a through route');
    assert(c.seed !== duo.cavernSeed, 'pair: opening the cavern between them, not its own');
    assert(
      c.seed === cavernFor(c.partner, MOUTH_CELL, SEED, null).seed,
      'pair: the same cavern from the far end',
    );
  }
}

// ── THE MOUTH IS MADE OF LOCAL ROCK ────────────────────────────────────────
// Mac: the sinkhole should blend into each planet's terrain. Both colours were
// hardcoded -- rubble (78,70,60) and hole (26,30,38), which are effectively BARREN's own
// tones -- so an ice sinkhole had a warm brown lip and a scorched one had a blue hole
// punched in red rock. Measured hue error against the surrounding ground: LUNAR 22 deg,
// VERDANT 17 deg. Both now sample the active albedo ramp and sit at 3 and 2.
//
// COMMENTS ARE STRIPPED before matching. The 2026-07-21c audit found 12 of 17
// source-scanning gates that do not, and this gate's own prose names the very literals it
// forbids -- without the strip it would pass on the broken code by quoting it.
{
  const raw = readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8');
  // slice 1 moved wreckSpotOk to wreckRender.js; the shared-verdict law now
  // spans the seam, which is exactly what it is for
  const rawWreck = readFileSync(new URL('../../src/space/wreckRender.js', import.meta.url), 'utf8');
  const code = stripCode(raw);
  const at = code.indexOf('function renderCaveMouths');
  const block = at < 0 ? '' : code.slice(at, at + 3000);

  assert(block.length > 500, 'mouths: the render block was found');
  assert(/rub\s*=\s*pRamp/.test(block), 'mouths: the rubble lip comes off the active ramp');
  assert(/hb\s*=\s*pRamp/.test(block), 'mouths: the hole colour comes off the active ramp');
  assert(!/78\s*\*\s*v/.test(block), 'mouths: no hardcoded rubble tone survives');
  assert(!/\b26\s*\*\s*v/.test(block), 'mouths: no hardcoded blue-black hole tone survives');
}

// ── A LAVA RIVER IS NOT GROUND ─────────────────────────────────────────────
// Mac: caverns should not spawn on rivers. riverField only exists where lavaAmt > 0 and
// is a SEPARATE field from the water level the spot check tests -- a lava surface sits at
// RV_LVL = -5, above WATER_LVL = -6, so nothing rejected it. Measured on a lava world,
// 20.1% of rolled mouths fell inside the corridor and 9.2% opened on the glowing surface.
{
  const raw = readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8');
  // slice 1 moved wreckSpotOk to wreckRender.js; the shared-verdict law now
  // spans the seam, which is exactly what it is for
  const rawWreck = readFileSync(new URL('../../src/space/wreckRender.js', import.meta.url), 'utf8');
  const code = stripCode(raw);
  const at = code.indexOf('function mouthSpotOk');
  const block = at < 0 ? '' : code.slice(at, at + 900);
  assert(block.length > 200, 'mouths: the spot check was found');
  assert(/inRiverCorridor\(/.test(block), 'mouths: the spot check rejects the lava river corridor');
  // the levee counts, not just the lava: a hole through the wall holding a river back
  // reads as a mistake even where the ground is solid
  assert(/RIVER_CLEAR\s*=\s*52/.test(code), 'mouths: the corridor spans lava plus the full levee');
  // and a wreck should not sit in one either -- the comment always claimed they shared a verdict
  const codeWreck = stripCode(rawWreck);
  const wat = codeWreck.indexOf('function wreckSpotOk');
  const wblock = wat < 0 ? '' : codeWreck.slice(wat, wat + 900);
  assert(/inRiverCorridor\(/.test(wblock), 'wrecks: share the same lava-river verdict');
}

// ── THE BAKED MOUTH ([[Cavern Prop Arc]] S1): the sinkhole replacement's laws ──
// Mac's verdict on the S0 gallery ("perfect... a replacement for the
// sinkhole", with proper shadows) made these the contract. Source-tie laws,
// because the render is canvas-side; the pixel truth lives in the surface
// golden's MOUTH scenario.
{
  const world = stripCode(
    readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8'),
  );
  const at = world.indexOf('function renderCaveMouths');
  const body = at < 0 ? '' : world.slice(at, at + 6500);

  // 1. the sprite path exists and resolves against the world's own variant
  assert(
    /cavResolveFor\(cavVariant\)/.test(body),
    'baked mouth: the sprite path resolves against the surface variant it sits on',
  );
  // 2. GAMEPLAY-TRUE SCALE: the measured void equals the walkable hole
  assert(
    /\(2 \* rx \* HOLE_FRAC\) \/ cavVoidPx/.test(body),
    'baked mouth: the hole you see IS the hole you walk into (void == 2*rx*HOLE_FRAC)',
  );
  // 3. PROPER SHADOW: a multiplied sun-away ellipse under the rim, breathing
  //    with the day on the same k-curve the old rubble used
  const shadowAt = body.indexOf("globalCompositeOperation = 'multiply'");
  const blitAt = body.indexOf('drawImage(cavDay');
  assert(
    shadowAt >= 0 && blitAt > shadowAt,
    'baked mouth: the ground shadow is drawn, and drawn BEFORE the sprite',
  );
  assert(
    /0\.35 \+ 0\.65 \* lit/.test(body.slice(shadowAt < 0 ? 0 : shadowAt - 300, blitAt < 0 ? 400 : blitAt)),
    'baked mouth: the shadow breathes with the day (the rubble k-curve)',
  );
  // 4. night: the dark resolve crossfades in as the sun leaves
  assert(
    /drawImage\(cavNight/.test(body) && /1 - lit/.test(body),
    'baked mouth: the night resolve crossfades by the sun',
  );
  // 5. the fallback survives verbatim: absent is worse than plain
  assert(
    /pRamp \? pRamp\[2\] : \[78, 70, 60\]/.test(body),
    'baked mouth: the procedural sinkhole stays on as the cold-load fallback',
  );
  // 6. the atlas is INDEXED and must be repainted, never drawn raw
  assert(
    /resolveAtlas\(CAVA\.img/.test(world),
    'baked mouth: the indexed atlas is repainted through formationPalette, never drawn raw',
  );

  // 7. ATLAS HONESTY: the golden waits for the atlases, so it can never again
  //    hash a fallback and call it the sprite (the blind spot this arc found)
  const parity = readFileSync(new URL('../surface-parity.mjs', import.meta.url), 'utf8');
  assert(
    /cavernAtlasStatus\(\) && extractorAtlasStatus\(\)/.test(parity),
    'golden honesty: the capture waits for BOTH atlases before hashing',
  );
  assert(
    /MOUTH\/sinkhole/.test(parity),
    'golden honesty: a dedicated MOUTH scenario stands at a cave mouth',
  );
}

if (t.tally().fail) t.done();
t.done();
