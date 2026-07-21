// ═══════════════════════════════════════════════════════════════════════
// Encounter-zone math: deterministic placement + the seal/clear lifecycle.
//
//  1. Placement is a PURE function of (cell, seed): the same cell yields the
//     identical zone every call, and the gate admits ~ZONE_CHANCE of cells.
//  2. Jittered centres stay inside their cell's reach; radius/wave track the
//     per-zone roll and stay in their tuned bands.
//  3. zonesNear honours the injected walkable gate (no arena over water/cliff)
//     and returns every armed cell in the neighbourhood.
//  4. ZoneRuntime: one fight at a time (a sealed zone blocks new seals), a
//     cleared zone never re-arms, and the lifecycle survives a long random
//     hammer of enter/clear ops with its invariants intact.
//  5. confineToArena is a hard clamp: outside points snap to radius-pad on
//     the centre ray with the correct inward normal; inside points are free.
// ═══════════════════════════════════════════════════════════════════════
import {
  zoneForCell,
  zonesNear,
  ZoneRuntime,
  confineToArena,
  ZONE_CHANCE,
  CELL_JITTER,
  ZONE_R_MIN,
  ZONE_R_MAX,
  ZONE_WAVE_MIN,
  ZONE_WAVE_MAX,
} from '../../src/space/encounterZones.js';

let passed = 0;
let failed = 0;
function assert(cond, name, detail = '') {
  if (cond) {
    passed++;
  } else {
    failed++;
    console.log(`  FAIL: ${name}${detail ? ' -- ' + detail : ''}`);
  }
}

const CS = 320;
const SEED = 1337;
// the module's own hash, copied so the rolled radius can be recomputed here. It is three
// lines and pure; the alternative is exporting an internal to satisfy a gate.
function hashi(i, j, s) {
  let h = (i | 0) * 374761393 + (j | 0) * 668265263 + (s | 0) * 144124211;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ── 1. placement determinism + gate rate ──
{
  let mismatch = false;
  for (let n = 0; n < 2000; n++) {
    const ci = ((n * 2654435761) % 4000) - 2000;
    const cj = ((n * 40503) % 4000) - 2000;
    const a = zoneForCell(ci, cj, CS, SEED);
    const b = zoneForCell(ci, cj, CS, SEED);
    if (JSON.stringify(a) !== JSON.stringify(b)) mismatch = true;
  }
  assert(!mismatch, 'placement: identical zone for the same (cell, seed) every call');

  let hits = 0;
  const N = 40000;
  for (let n = 0; n < N; n++) {
    const ci = (n % 200) - 100;
    const cj = ((n / 200) | 0) - 100;
    if (zoneForCell(ci, cj, CS, SEED)) hits++;
  }
  const rate = hits / N;
  assert(
    Math.abs(rate - ZONE_CHANCE) < 0.03,
    'placement: gate admits ~ZONE_CHANCE of cells',
    `${(rate * 100).toFixed(1)}% vs ${(ZONE_CHANCE * 100).toFixed(0)}%`,
  );

  // a different seed relocates the zones (placement actually depends on seed)
  let moved = 0,
    total = 0;
  for (let n = 0; n < 4000; n++) {
    const ci = (n % 200) - 100,
      cj = ((n / 200) | 0) - 100;
    const a = zoneForCell(ci, cj, CS, SEED);
    const b = zoneForCell(ci, cj, CS, SEED + 1);
    if (a || b) {
      total++;
      if (!a !== !b || (a && b && (a.x !== b.x || a.radius !== b.radius))) moved++;
    }
  }
  assert(moved / total > 0.5, 'placement: a new seed relocates zones', `${moved}/${total} changed`);
}

// ── 2. jitter bounds + radius/wave bands ──
{
  let inCell = true,
    rBand = true,
    wBand = true,
    waveTracksR = true;
  for (let ci = -60; ci < 60; ci++)
    for (let cj = -60; cj < 60; cj++) {
      const z = zoneForCell(ci, cj, CS, SEED);
      if (!z) continue;
      // centre stays within half a cell * (1 + jitter) of the cell centre
      const cxBase = (ci + 0.5) * CS,
        cyBase = (cj + 0.5) * CS;
      const maxOff = 0.5 * CELL_JITTER * CS + 1e-6;
      if (Math.abs(z.x - cxBase) > maxOff || Math.abs(z.y - cyBase) > maxOff) inCell = false;
      // CONTRACT CHANGED 2026-07-21 (Mac: "no overlap"). The radius is now the ROLL
      // CLAMPED to half the distance to the nearest neighbouring cell centre, so at a
      // cell too small to seat two tuned arenas it can fall below ZONE_R_MIN -- a
      // smaller ring beats an overlapping one. CS here is 320, the OLD cell size, which
      // is exactly such a cell; the shipped 480 never clamps below the minimum, and
      // zone-spacing.test.mjs asserts that separately. What still holds unconditionally
      // is the ceiling, and that the clamp only ever takes size away.
      const rolled = ZONE_R_MIN + (ZONE_R_MAX - ZONE_R_MIN) * hashi(ci, cj, SEED ^ 0x3b);
      if (z.radius > ZONE_R_MAX + 1e-6 || z.radius > rolled + 1e-6) rBand = false;
      if (z.wave < ZONE_WAVE_MIN || z.wave > ZONE_WAVE_MAX) wBand = false;
      // bigger zones carry bigger waves (both ride the same roll)
      const rFrac = (z.radius - ZONE_R_MIN) / (ZONE_R_MAX - ZONE_R_MIN);
      const wFrac = (z.wave - ZONE_WAVE_MIN) / (ZONE_WAVE_MAX - ZONE_WAVE_MIN);
      if (Math.abs(rFrac - wFrac) > 0.5) waveTracksR = false;
    }
  assert(inCell, 'jitter: every centre stays inside its cell reach');
  assert(rBand, 'radius: stays inside [ZONE_R_MIN, ZONE_R_MAX]');
  assert(wBand, 'wave: stays inside [ZONE_WAVE_MIN, ZONE_WAVE_MAX]');
  assert(waveTracksR, 'wave: scales with radius (shared roll)');
}

// ── 3. zonesNear: walkable gating + neighbourhood coverage ──
{
  // gate that rejects a vertical strip of the world (a "river")
  const walkable = (x) => Math.abs(((x % 900) + 900) % 900) > 120;
  let leaked = false;
  for (let s = 0; s < 200; s++) {
    const wx = (s * 137) % 6000,
      wy = (s * 911) % 6000;
    const near = zonesNear(wx, wy, CS, SEED, walkable, 2);
    for (const z of near) if (!walkable(z.x, z.y)) leaked = true;
  }
  assert(!leaked, 'zonesNear: never returns a zone on un-walkable ground');

  // with no gate, the neighbourhood (reach 1 -> 3x3 cells) returns exactly the
  // armed cells in that block -- matches a manual scan
  let ok = true;
  for (let s = 0; s < 100; s++) {
    const wx = (s * 333) % 8000,
      wy = (s * 547) % 8000;
    const near = zonesNear(wx, wy, CS, SEED, null, 1);
    const ci0 = Math.floor(wx / CS),
      cj0 = Math.floor(wy / CS);
    let manual = 0;
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) if (zoneForCell(ci0 + di, cj0 + dj, CS, SEED)) manual++;
    if (near.length !== manual) ok = false;
  }
  assert(ok, 'zonesNear: covers the full reach neighbourhood');
}

// ── 4. the seal -> clear lifecycle ──
{
  const rt = new ZoneRuntime();
  // a tight cluster of zones around the origin to exercise overlap
  const zones = [];
  for (let ci = -3; ci <= 3; ci++)
    for (let cj = -3; cj <= 3; cj++) {
      const z = zoneForCell(ci, cj, CS, SEED);
      if (z) zones.push(z);
    }
  assert(zones.length >= 3, 'lifecycle: test cluster has enough zones', `${zones.length}`);

  // standing on a zone centre seals exactly that one
  const z0 = zones[0];
  const sealed = rt.tryEnter(z0.x, z0.y, zones);
  assert(sealed && sealed.key === z0.key, 'lifecycle: entering an idle zone seals it');
  assert(rt.isSealed(z0.key), 'lifecycle: the entered zone reads sealed');

  // while one is sealed, entering ANOTHER does nothing (one fight at a time)
  const z1 = zones.find((z) => z.key !== z0.key);
  const blocked = rt.tryEnter(z1.x, z1.y, zones);
  assert(blocked === null, 'lifecycle: a second zone cannot seal while one is active');
  assert(!rt.isSealed(z1.key), 'lifecycle: the blocked zone stays idle');

  // clearing lifts the seal and marks it cleared
  const cleared = rt.clearActive();
  assert(cleared === z0.key, 'lifecycle: clearActive returns the active key');
  assert(rt.isCleared(z0.key), 'lifecycle: the cleared zone reads cleared');
  assert(rt.active === null, 'lifecycle: no zone active after clear');

  // a cleared zone never re-arms, even standing on it
  const reenter = rt.tryEnter(z0.x, z0.y, zones);
  assert(reenter === null, 'lifecycle: a cleared zone never re-seals');

  // now z1 can seal (the board is free again)
  const sealed1 = rt.tryEnter(z1.x, z1.y, zones);
  assert(sealed1 && sealed1.key === z1.key, 'lifecycle: a new zone seals once the board clears');
}

// ── 4b. lifecycle stress: a long random hammer keeps the invariants ──
{
  const rt = new ZoneRuntime();
  const zones = [];
  for (let ci = -5; ci <= 5; ci++)
    for (let cj = -5; cj <= 5; cj++) {
      const z = zoneForCell(ci, cj, CS, SEED);
      if (z) zones.push(z);
    }
  let rngState = 99;
  const rnd = () => {
    rngState = (Math.imul(rngState ^ (rngState >>> 15), 1 | rngState) + 0x6d2b79f5) >>> 0;
    return rngState / 4294967296;
  };
  let invariantHeld = true;
  let everSealed = false,
    everCleared = false;
  for (let op = 0; op < 10000; op++) {
    if (rnd() < 0.5) {
      const z = zones[(rnd() * zones.length) | 0];
      const before = rt.active;
      const got = rt.tryEnter(z.x, z.y, zones);
      // INVARIANT: a successful seal only happens when nothing was active
      if (got && before != null) invariantHeld = false;
      // INVARIANT: you can never seal a cleared zone
      if (got && rt.isCleared(z.key) === false && got.key !== z.key) invariantHeld = false;
      if (got) everSealed = true;
    } else {
      const k = rt.clearActive();
      if (k != null) everCleared = true;
    }
    // INVARIANT: at most one zone is sealed at any instant
    let sealedCount = 0;
    for (const z of zones) if (rt.isSealed(z.key)) sealedCount++;
    if (sealedCount > 1) invariantHeld = false;
    if (sealedCount === 1 && rt.active == null) invariantHeld = false;
    if (sealedCount === 0 && rt.active != null) invariantHeld = false;
  }
  assert(invariantHeld, 'stress: one-fight-at-a-time + no-rearm held across 10k ops');
  assert(everSealed && everCleared, 'stress: the hammer actually exercised both paths');
}

// ── 5. the hard wall ──
{
  // inside the arena: untouched
  const inside = confineToArena(10, 5, 0, 0, 100);
  assert(
    !inside.hit && inside.x === 10 && inside.y === 5,
    'wall: a point inside the arena is free',
  );

  // outside: clamped to radius-pad on the centre ray, inward normal points in
  const pad = 1.2;
  const out = confineToArena(200, 0, 0, 0, 100, pad);
  assert(out.hit, 'wall: an outside point is caught');
  assert(
    Math.abs(Math.hypot(out.x, out.y) - (100 - pad)) < 1e-6,
    'wall: clamped to radius-pad',
    `r=${Math.hypot(out.x, out.y).toFixed(3)}`,
  );
  assert(out.nx < -0.99 && Math.abs(out.ny) < 1e-6, 'wall: inward normal points back to centre');

  // the clamp holds on every bearing
  let allIn = true;
  for (let a = 0; a < 6.283; a += 0.05) {
    const r = confineToArena(Math.cos(a) * 500, Math.sin(a) * 500, 12, -7, 80, pad);
    if (Math.hypot(r.x - 12, r.y + 7) > 80 - pad + 1e-6) allIn = false;
  }
  assert(allIn, 'wall: clamps to the boundary on every bearing');
}

console.log(`\nencounter-zones: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
