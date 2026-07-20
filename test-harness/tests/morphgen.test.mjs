// morphgen harness — the procedural Morph genome's invariants.
// Pure node, deterministic, fast. Run: node test-harness/tests/morphgen.test.mjs
import {
  emitLivery,
  generateMorphSpec,
  starterSpec,
  emitDetails,
  applyShape,
  specSummary,
  ARCHETYPE_IDS,
  TIER_IDS,
  ARCHETYPES,
  sideSeats,
} from '../../src/morph/morphgen.js';
import {
  makePalette,
  buildRover,
  buildWalker,
  buildShip,
  walkerPose,
  shipPose,
} from '../../src/morph/rover.js';
import { buildProcBuggy, BUGGY_FAMILIES, SHIP_FAMILIES } from '../../src/morph/morphbody.js';

let pass = 0,
  fail = 0;
function assert(ok, label, detail) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL: ' + label + (detail ? ' -- ' + detail : ''));
  }
}
const isRGB = (c) =>
  Array.isArray(c) && c.length === 3 && c.every((v) => Number.isInteger(v) && v >= 0 && v <= 255);

// ── 1. determinism: the same seed is the same machine, forever ──
{
  const a = generateMorphSpec(123456789);
  const b = generateMorphSpec(123456789);
  assert(JSON.stringify(a) === JSON.stringify(b), 'determinism: same seed, same spec');
  const c = generateMorphSpec(123456790);
  assert(JSON.stringify(a) !== JSON.stringify(c), 'determinism: adjacent seed differs');
}

// ── 2. structural integrity across a wide seed sweep ──
{
  const CKEYS = Object.keys(makePalette('ALLIANCE'));
  let ok = true,
    why = '';
  for (let i = 0; i < 500 && ok; i++) {
    const sp = generateMorphSpec((i * 2654435761) >>> 0);
    for (const k of CKEYS)
      if (!isRGB(sp.palette[k])) {
        ok = false;
        why = 'palette.' + k + ' seed ' + i;
      }
    if (!isRGB(sp.fx.plasma) || !isRGB(sp.fx.glow) || sp.fx.flame.length !== 4) {
      ok = false;
      why = 'fx seed ' + i;
    }
    if (!ARCHETYPE_IDS.includes(sp.archetype) || !TIER_IDS.includes(sp.tier)) {
      ok = false;
      why = 'identity seed ' + i;
    }
    if (!(sp.shape.scale > 0.8 && sp.shape.scale < 1.3)) {
      ok = false;
      why = 'shape seed ' + i;
    }
    if (!/^[A-Z]+-\d+ [A-Z]+$/.test(sp.name)) {
      ok = false;
      why = 'name "' + sp.name + '" seed ' + i;
    }
  }
  assert(ok, 'sweep: 500 seeds structurally sound', why);
}

// ── 3. forced tier + archetype are honored ──
{
  let ok = true;
  for (const t of TIER_IDS)
    for (const a of ARCHETYPE_IDS) {
      const sp = generateMorphSpec(42, { tier: t, archetype: a });
      if (sp.tier !== t || sp.archetype !== a) ok = false;
    }
  assert(ok, 'opts: forced tier + archetype honored across the full grid');
}

// ── 4. tier distribution lands in the published bands ──
{
  const n = { NORMAL: 0, ALIEN: 0, EXOTIC: 0 };
  for (let i = 0; i < 3000; i++) n[generateMorphSpec((i * 747796405 + 1) >>> 0).tier]++;
  assert(
    n.NORMAL > 1800 && n.ALIEN > 540 && n.EXOTIC > 80 && n.EXOTIC < 380,
    'tiers: 68/26/6 distribution holds',
    JSON.stringify(n),
  );
}

// ── 5. details emit well-formed faces on every form, every archetype ──
{
  const C = makePalette('ALLIANCE');
  const goodFace = (f) =>
    f &&
    Array.isArray(f.p) &&
    f.p.length === 4 &&
    f.p.every((pt) => pt.length === 3 && pt.every(Number.isFinite)) &&
    isRGB(f.b) &&
    Array.isArray(f.n) &&
    f.w === null;
  let ok = true,
    why = '';
  for (let i = 0; i < ARCHETYPES.length && ok; i++) {
    const sp = generateMorphSpec(900 + i, { archetype: ARCHETYPE_IDS[i], tier: 'EXOTIC' });
    const sets = {
      buggy: buildRover(C),
      bot: buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0 }),
      ship: buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }),
    };
    for (const form of ['buggy', 'bot', 'ship']) {
      const base = sets[form].length;
      emitDetails(sets[form], form, sp);
      if (sets[form].length <= base) {
        ok = false;
        why = ARCHETYPE_IDS[i] + ' ' + form + ' emitted nothing';
      }
      for (let j = base; j < sets[form].length && ok; j++)
        if (!goodFace(sets[form][j])) {
          ok = false;
          why = ARCHETYPE_IDS[i] + ' ' + form + ' malformed face';
        }
    }
  }
  assert(ok, 'details: every archetype emits well-formed faces on all 3 forms', why);
}

// ── 6. shape: ground contact preserved, pose anchors scale in lockstep ──
{
  const sp = generateMorphSpec(7, { tier: 'EXOTIC' });
  const C = makePalette('ALLIANCE');
  const faces = buildRover(C);
  let minZ0 = 1e9,
    maxX0 = -1e9;
  for (const f of faces)
    for (const p of f.p) {
      minZ0 = Math.min(minZ0, p[2]);
      maxX0 = Math.max(maxX0, p[0]);
    }
  const anchor = [10, -5, 8];
  const tip = [1, 2, 3];
  applyShape(faces, sp, [anchor, [tip]]);
  let minZ1 = 1e9,
    maxX1 = -1e9;
  for (const f of faces)
    for (const p of f.p) {
      minZ1 = Math.min(minZ1, p[2]);
      maxX1 = Math.max(maxX1, p[0]);
    }
  const sz = sp.shape.scale * sp.shape.height;
  assert(
    Math.abs(minZ1 - minZ0 * sz) < 1e-9,
    'shape: ground plane scales about z=0 (no sink/float)',
  );
  assert(
    Math.abs(maxX1 - maxX0 * sp.shape.scale) < 1e-9,
    'shape: shared corners scale exactly ONCE (no refcount compounding)',
    `maxX ${maxX0.toFixed(3)} -> ${maxX1.toFixed(3)} expected ${(maxX0 * sp.shape.scale).toFixed(3)}`,
  );
  assert(
    Math.abs(anchor[0] - 10 * sp.shape.scale) < 1e-9 && Math.abs(tip[2] - 3 * sz) < 1e-9,
    'shape: pose anchors (point + array forms) scale in lockstep with the body',
  );
}

// ── 7. NORMAL tier keeps the locked effect identities ──
{
  let ok = true;
  for (let i = 0; i < 200; i++) {
    const sp = generateMorphSpec((i * 69069 + 5) >>> 0, { tier: 'NORMAL' });
    if (sp.fx.plasma.join() !== '125,232,243') ok = false; // the locked blade cyan
    if (sp.palette.light.join() !== '255,236,170') ok = false; // the locked warm lamp
  }
  assert(ok, 'NORMAL tier: plasma + lamp stay the locked identities');
}

// ── 8. spec summary is paste-ready ──
{
  const t = specSummary(generateMorphSpec(99));
  assert(
    t.startsWith('// Morph genome capture\nconst morphSpec = {') && t.endsWith(';\n'),
    'specSummary: house-format JS literal',
  );
}

// ── 9. NO FLOATERS: every emitted detail ROOTS on the body. For each
// archetype x form (EXOTIC budget, all kinds in play), each detail is
// emitted SOLO and its nearest vertex to any base-face centroid must touch.
{
  const C = makePalette('ALLIANCE');
  let ok = true,
    why = '';
  for (let ai = 0; ai < ARCHETYPES.length && ok; ai++) {
    const sp = generateMorphSpec(4242 + ai, { archetype: ARCHETYPE_IDS[ai], tier: 'EXOTIC' });
    const builders = {
      buggy: () => buildProcBuggy(C, sp),
      bot: () => buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0 }, sp.body.bot.dims),
      ship: () => buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }, sp.body.ship.dims),
    };
    for (const form of ['buggy', 'bot', 'ship']) {
      for (const d of sp.details[form]) {
        const faces = builders[form]();
        const nBase = faces.length;
        // base-face AABBs: a faithful surface-distance proxy for the
        // builders' axis-aligned quads (centroid distance punishes details
        // legitimately seated mid-plate on a large face)
        const boxes = [];
        for (const f of faces) {
          const b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
          for (const p of f.p) {
            for (let k = 0; k < 3; k++) {
              if (p[k] < b[k * 2]) b[k * 2] = p[k];
              if (p[k] > b[k * 2 + 1]) b[k * 2 + 1] = p[k];
            }
          }
          boxes.push(b);
        }
        emitDetails(faces, form, { ...sp, details: { ...sp.details, [form]: [d] } });
        if (faces.length === nBase) continue; // a kind may pass on a form with no seat
        let root = 1e9;
        for (let i = nBase; i < faces.length; i++)
          for (const p of faces[i].p)
            for (const b of boxes) {
              const dx = Math.max(b[0] - p[0], 0, p[0] - b[1]);
              const dy = Math.max(b[2] - p[1], 0, p[1] - b[3]);
              const dz = Math.max(b[4] - p[2], 0, p[2] - b[5]);
              const dist = Math.hypot(dx, dy, dz);
              if (dist < root) root = dist;
            }
        if (root > 0.35) {
          ok = false;
          why = `${ARCHETYPE_IDS[ai]} ${form} ${d.kind} root gap ${root.toFixed(2)}`;
        }
      }
    }
  }
  assert(ok, 'no floaters: every detail roots on the body (all archetypes x forms)', why);
}

// ── 10. sideSeats: an inner wall (normal toward the body gap) never
// qualifies as an outward seat -- only same-side centroids pass
{
  const w = {
    py: [
      { c: [0, 5.5, 13], h: [1, 0, 1] }, // RIGHT pauldron outer (+y normal, +y side)
      { c: [0, -4.2, 13], h: [1, 0, 1] }, // LEFT pauldron INNER (+y normal, -y side)
    ],
    ny: [
      { c: [0, -5.5, 13], h: [1, 0, 1] }, // LEFT outer
      { c: [0, 4.2, 13], h: [1, 0, 1] }, // RIGHT inner
    ],
  };
  const r = sideSeats(w, 1),
    l = sideSeats(w, -1);
  assert(
    r.length === 1 && r[0].c[1] === 5.5 && l.length === 1 && l[0].c[1] === -5.5,
    'sideSeats: inner walls excluded, outward seats only',
  );
}

// ── 11. PROC BODY: every family builds a grounded, suspension-correct
// machine -- deterministic, tires kiss z=0, wheel tags contiguous 0..n-1
{
  const C = makePalette('ALLIANCE');
  let ok = true,
    why = '',
    seen = new Set();
  for (let i = 0; i < 200 && ok; i++) {
    const sp = generateMorphSpec((i * 2246822519 + 3) >>> 0);
    const b = sp.body.buggy;
    seen.add(b.family);
    const f1 = buildProcBuggy(C, sp);
    const f2 = buildProcBuggy(C, generateMorphSpec((i * 2246822519 + 3) >>> 0));
    if (JSON.stringify(f1) !== JSON.stringify(f2)) {
      ok = false;
      why = 'nondeterministic seed ' + i;
      break;
    }
    let minZ = 1e9;
    const tags = new Set();
    for (const fc of f1) {
      if (fc.w != null) tags.add(fc.w);
      for (const p of fc.p) minZ = Math.min(minZ, p[2]);
    }
    if (Math.abs(minZ) > 1e-9) {
      ok = false;
      why = `ground gap ${minZ.toFixed(3)} seed ${i}`;
    }
    if (tags.size !== b.wheels.count || Math.max(...tags) !== b.wheels.count - 1) {
      ok = false;
      why = `wheel tags ${[...tags]} vs count ${b.wheels.count} seed ${i}`;
    }
  }
  if (ok && seen.size !== BUGGY_FAMILIES.length) {
    ok = false;
    why = 'families seen: ' + [...seen].join(',');
  }
  assert(ok, 'proc body: 200 seeds grounded + tagged + deterministic, all families exercised', why);
}

// ── 12. LIFT: raising the genome's lift raises the hull crown by exactly
// liftZ, and the opened gap gets running gear (axle faces in the band)
{
  const C = makePalette('ALLIANCE');
  const lo = generateMorphSpec(70707);
  const mk = (liftZ) => {
    const b = JSON.parse(JSON.stringify(lo.body.buggy));
    const d = liftZ - b.liftZ;
    b.liftZ = liftZ;
    b.wheels = { ...b.wheels, r: 2.5 }; // pin the rubber: test the mechanism
    b.belly = +(b.belly + d).toFixed(2);
    b.hgt = +(b.hgt + d).toFixed(2);
    return { ...lo, body: { ...lo.body, buggy: b } };
  };
  const fLo = buildProcBuggy(C, mk(0));
  const fHi = buildProcBuggy(C, mk(3.2));
  const crown = (fs) => {
    let z = -1e9;
    for (const f of fs) if (f.w == null) for (const p of f.p) z = Math.max(z, p[2]);
    return z;
  };
  const dz = crown(fHi) - crown(fLo);
  const R = 2.5;
  let gear = 0;
  for (const f of fHi)
    if (f.w == null) for (const p of f.p) if (p[2] > R - 0.3 && p[2] < R + 0.3) gear++;
  assert(
    Math.abs(dz - 3.2) < 1e-6 && gear > 0,
    'lift: crown rises by liftZ exactly + running gear fills the gap',
    `dz ${dz.toFixed(3)} gear ${gear}`,
  );
}

// ── 13. BOT ANATOMY: genome bots ground their feet through the gait, the
// WELD holds under every anatomy, and the spine math is monotone
{
  const C = makePalette('ALLIANCE');
  // (a) ground: RELATIVE to the locked gait at the same pose. The authored
  // gait owns its dip (toe sweep, plant roll); anatomy may deepen it only
  // by a wide-greave corner allowance, and never floats the feet
  let ok = true,
    why = '';
  for (let i = 0; i < 30 && ok; i++) {
    const sp = generateMorphSpec(9000 + i * 137);
    const pose = { m: 1, phase: ((i % 7) / 7) * Math.PI * 2, mov: 1, t: i * 0.31 };
    const minZof = (d) => {
      const f = buildWalker(C, pose, d);
      let z = 1e9;
      for (const fc of f) for (const p of fc.p) z = Math.min(z, p[2]);
      return z;
    };
    const bare = minZof(undefined);
    const withDims = minZof(sp.body.bot.dims);
    if (withDims < bare - 0.5 || withDims > bare + 0.9 || withDims > 0.4) {
      ok = false;
      why = `seed ${9000 + i * 137} bare ${bare.toFixed(2)} dims ${withDims.toFixed(2)}`;
    }
  }
  assert(ok, 'bot anatomy: genome dims keep the feet grounded across the gait', why);
  // (b) the WELD under anatomy: blade-vs-forearm angle constant at idle for
  // the squat-heavy and tall-lean extremes (tolerance MIRRORS morph-attack)
  for (const dims of [
    {
      legL: 0.85,
      legT: 1.3,
      hipW: 1.2,
      chestW: 1.25,
      shoW: 1.3,
      armL: 0.9,
      armT: 1.3,
      torsoH: 1.05,
      headS: 0.85,
    },
    {
      legL: 1.25,
      legT: 0.85,
      hipW: 0.88,
      chestW: 0.86,
      shoW: 0.92,
      armL: 1.2,
      armT: 0.85,
      torsoH: 1.12,
      headS: 1.15,
    },
  ]) {
    const angAt = (t) => {
      buildWalker(C, { m: 1, phase: 0, mov: 0, t, weapon: 'greatsword' }, dims);
      const tip = walkerPose.bladeTip,
        base = walkerPose.bladeBase;
      const fr = walkerPose.fistFrames[0].fwd;
      const b = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]];
      const bl = Math.hypot(b[0], b[1], b[2]) || 1e-4;
      return Math.acos(
        Math.max(-1, Math.min(1, (b[0] * fr[0] + b[1] * fr[1] + b[2] * fr[2]) / bl)),
      );
    };
    const a0 = angAt(0);
    let maxDev = 0;
    for (const t of [0.4, 0.9, 1.7, 2.6, 3.3]) maxDev = Math.max(maxDev, Math.abs(angAt(t) - a0));
    assert(
      maxDev < 0.002,
      `bot anatomy: the weld holds (legL ${dims.legL})`,
      `dev ${((maxDev * 180) / Math.PI).toFixed(4)}deg`,
    );
  }
  // (c) monotone spine: longer legs build a taller machine
  const crown = (d) => {
    const f = buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0 }, d);
    let z = -1e9;
    for (const fc of f) for (const p of fc.p) z = Math.max(z, p[2]);
    return z;
  };
  assert(
    crown({ legL: 1.25 }) > crown({ legL: 0.85 }) + 2,
    'bot anatomy: legL is monotone in stature',
  );
  // (d) the CARRY READ is anatomy-invariant: tip-vs-palm fwd/rise reproduce
  // Mac's locked dial EXACTLY on every body (the rest frame mirrors the live
  // frame, so the Rodrigues swing is identity at idle)
  {
    buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0, weapon: 'greatsword' });
    const t0 = walkerPose.bladeTip.slice(),
      p0 = walkerPose.fists[0].slice();
    let ok2 = true,
      why2 = '';
    for (const d of [
      { legL: 1.22, torsoH: 1.1, chestW: 0.88, shoW: 0.95, armL: 1.18, armT: 0.85 },
      { legL: 0.9, torsoH: 1.04, chestW: 1.22, shoW: 1.25, armL: 0.95, armT: 1.3 },
    ]) {
      buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0, weapon: 'greatsword' }, d);
      const fwd = walkerPose.bladeTip[0] - walkerPose.fists[0][0];
      const rise = walkerPose.bladeTip[2] - walkerPose.fists[0][2];
      const fwd0 = t0[0] - p0[0],
        rise0 = t0[2] - p0[2];
      if (Math.abs(fwd - fwd0) > 0.02 || Math.abs(rise - rise0) > 0.02) {
        ok2 = false;
        why2 = `legL ${d.legL}: fwd ${fwd.toFixed(2)} vs ${fwd0.toFixed(2)}, rise ${rise.toFixed(2)} vs ${rise0.toFixed(2)}`;
      }
    }
    assert(ok2, 'bot anatomy: the carry read reproduces the locked dial on every body', why2);
  }
}

// ── 14. SHIP FRAME: genome ships are deterministic, every family rolls,
// the frame map is monotone, and the pose refs ride the frame
{
  const C = makePalette('ALLIANCE');
  const seen = new Set();
  let ok = true,
    why = '';
  for (let i = 0; i < 200 && ok; i++) {
    const sp = generateMorphSpec((i * 2654435761 + 11) >>> 0);
    seen.add(sp.body.ship.family);
    const f1 = buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }, sp.body.ship.dims);
    const f2 = buildShip(
      C,
      { s: 1, t: 0, gear: 1, thrust: 0 },
      generateMorphSpec((i * 2654435761 + 11) >>> 0).body.ship.dims,
    );
    if (JSON.stringify(f1) !== JSON.stringify(f2)) {
      ok = false;
      why = 'nondeterministic seed ' + i;
    }
  }
  if (ok && seen.size !== SHIP_FAMILIES.length) {
    ok = false;
    why = 'families seen: ' + [...seen].join(',');
  }
  assert(ok, 'ship frame: 200 seeds deterministic, all families exercised', why);
  const pose = { s: 1, t: 0, gear: 1, thrust: 0 };
  const probe = (d) => {
    buildShip(C, pose, d);
    return { tip: shipPose.wingtips[0].slice(), noz: shipPose.nozzles[1].slice() };
  };
  const wide = probe({ span: 1.3 }),
    slim = probe({ span: 0.8 });
  assert(
    Math.abs(wide.tip[1]) > Math.abs(slim.tip[1]) + 2,
    'ship frame: span is monotone in wingtip reach',
    `${wide.tip[1].toFixed(1)} vs ${slim.tip[1].toFixed(1)}`,
  );
  const longTail = probe({ tailL: 1.3 }),
    shortTail = probe({ tailL: 0.85 });
  assert(
    longTail.noz[0] < shortTail.noz[0] - 1,
    'ship frame: the nozzle trio rides the boat-tail stretch',
    `${longTail.noz[0].toFixed(1)} vs ${shortTail.noz[0].toFixed(1)}`,
  );
  const swept = probe({ sweep: 0.5 }),
    straight = probe({ sweep: 0 });
  assert(
    swept.tip[0] < straight.tip[0] - 2,
    'ship frame: sweep shears the wingtip aft (pose ref rides the shear)',
    `${swept.tip[0].toFixed(1)} vs ${straight.tip[0].toFixed(1)}`,
  );
}

// ── 15. STAGE D: liveries repaint colors ONLY (geometry untouched, hull
// channels only, MONO is a no-op), every layout rolls, plume profiles stay
// in range
{
  const C = makePalette('ALLIANCE');
  const botPaints = new Set(),
    shipPaints = new Set();
  let ok = true,
    why = '';
  for (let i = 0; i < 200 && ok; i++) {
    const sp = generateMorphSpec((i * 48271 + 5) >>> 0);
    botPaints.add(sp.body.bot.paint);
    shipPaints.add(sp.body.ship.paint);
    const p = sp.fx.plume;
    if (
      !(p.len > 0.4 && p.len < 2.2 && p.wid > 0.4 && p.wid < 2.2 && p.flick > 0.3 && p.flick < 2.2)
    ) {
      ok = false;
      why = 'plume out of range seed ' + i + ' ' + JSON.stringify(p);
    }
  }
  assert(ok, 'stage D: plume profiles stay in range across 200 seeds', why);
  assert(
    botPaints.size === 4 && shipPaints.size === 5,
    'stage D: every livery layout rolls',
    `bot ${[...botPaints]} ship ${[...shipPaints]}`,
  );
  // invariance: the livery pass changes b fields only, never geometry, and
  // only on hull-channel faces; a MONO spec changes nothing
  const sp = generateMorphSpec(31337);
  const C2 = sp.palette;
  const f = buildWalker(C2, { m: 1, phase: 0, mov: 0, t: 0 }, sp.body.bot.dims);
  const ptsBefore = f.map((fc) => fc.p);
  const geoBefore = JSON.stringify(f.map((fc) => fc.p));
  const bBefore = f.map((fc) => fc.b);
  emitLivery(f, 'bot', sp, C2);
  const samePts = f.every((fc, i) => fc.p === ptsBefore[i]);
  assert(
    samePts && JSON.stringify(f.map((fc) => fc.p)) === geoBefore,
    'stage D: livery never touches geometry',
  );
  let changed = 0,
    legal = true;
  f.forEach((fc, i) => {
    if (fc.b !== bBefore[i]) {
      changed++;
      if (bBefore[i] !== C2.hullT && bBefore[i] !== C2.gun) legal = false;
    }
  });
  assert(legal, 'stage D: livery only repaints hull channels', `changed ${changed}`);
  const mono = JSON.parse(
    JSON.stringify({ ...sp, body: { ...sp.body, bot: { ...sp.body.bot, paint: 'MONO' } } }),
  );
  const f2 = buildWalker(C2, { m: 1, phase: 0, mov: 0, t: 0 }, sp.body.bot.dims);
  const b2 = f2.map((fc) => fc.b);
  emitLivery(f2, 'bot', mono, C2);
  assert(
    f2.every((fc, i) => fc.b === b2[i]),
    'stage D: MONO livery is a no-op',
  );
}

// ── 16. TOPOLOGY GRAMMAR: every seed carries well-formed grammar fields,
// every axis value rolls across the population, and the fork stays pinned
{
  const C_OK = new Set(['ENCLOSED', 'OPENFRAME', 'FLATBED']);
  const CAB_OK = new Set(['FRONT', 'MID', 'REAR']);
  const SS_OK = new Set(['none', 'crane', 'tower', 'tanks', 'hump']);
  const seen = { c: new Set(), cab: new Set(), ss: new Set() };
  let ok = true,
    why = '';
  for (let i = 0; i < 300 && ok; i++) {
    const gr = generateMorphSpec((i * 7717 + 1) >>> 0).body.buggy.grammar;
    if (
      !C_OK.has(gr.construction) ||
      !CAB_OK.has(gr.cab) ||
      !SS_OK.has(gr.superstructure) ||
      ![-1, 0, 1].includes(gr.superSide)
    ) {
      ok = false;
      why = 'malformed grammar seed ' + i + ' ' + JSON.stringify(gr);
    }
    if (gr.superstructure === 'none' && gr.superSide !== 0) {
      ok = false;
      why = 'superSide without superstructure, seed ' + i;
    }
    seen.c.add(gr.construction);
    seen.cab.add(gr.cab);
    seen.ss.add(gr.superstructure);
  }
  assert(ok, 'grammar: every field well-formed across 300 seeds', why);
  assert(
    seen.c.size === 3 && seen.cab.size === 3 && seen.ss.size === 5,
    'grammar: every axis value rolls',
    `c ${[...seen.c]} cab ${[...seen.cab]} ss ${[...seen.ss]}`,
  );
}

// ── 17. OPEN-FRAME construction: rails span the chassis, the family pod
// lives in the cab span, the powerplant burns above the rail line, and
// the wheel/ground contracts hold under the new grammar
{
  const C = makePalette('ALLIANCE');
  let tested = 0;
  for (let s = 1; s < 400 && tested < 4; s++) {
    const sp = generateMorphSpec(s);
    const bg = sp.body.buggy;
    if (bg.grammar.construction !== 'OPENFRAME') continue;
    tested++;
    const f = buildProcBuggy(C, sp);
    const railBand = [bg.belly + 0.1, bg.belly + 1.05];
    let railX0 = 1e9,
      railX1 = -1e9,
      podHull = 0,
      glowHi = 0,
      minZ = 1e9;
    const tags = new Set();
    const span =
      bg.grammar.cab === 'FRONT'
        ? [bg.len * 0.18, bg.len]
        : bg.grammar.cab === 'MID'
          ? [-bg.len * 0.34, bg.len * 0.4]
          : [-bg.len, -bg.len * 0.14];
    const sLo = Math.min(span[0], span[1]),
      sHi = Math.max(span[0], span[1]);
    for (const fc of f) {
      if (fc.w != null) tags.add(fc.w);
      let cx = 0,
        cz = 0;
      for (const p of fc.p) {
        cx += p[0] / fc.p.length;
        cz += p[2] / fc.p.length;
        minZ = Math.min(minZ, p[2]);
      }
      // rails: VERTEX x-extent of frame-channel faces in the rail band (a
      // rail is one long box -- centroid spread would read zero)
      if (
        (fc.b === C.frame || fc.b === C.frameD) &&
        cz > railBand[0] - 0.1 &&
        cz < railBand[1] + 0.1
      )
        for (const p of fc.p) {
          railX0 = Math.min(railX0, p[0]);
          railX1 = Math.max(railX1, p[0]);
        }
      // pod: ANY mass perched above the rail line inside the cab span (the
      // painter jitters hull colors, so geometry is the honest test)
      if (fc.w == null && cz > railBand[1] + 0.25 && cx > sLo && cx < sHi) podHull++;
      if (fc.b === C.light && cz > railBand[1] + 0.5) glowHi++;
    }
    assert(
      railX1 - railX0 > bg.len * 1.4 &&
        podHull > 20 &&
        glowHi > 0 &&
        Math.abs(minZ) < 1e-9 &&
        tags.size === bg.wheels.count,
      `open-frame #${s}: rails span, pod in cab span, hot powerplant, grounded, tags`,
      `rails ${(railX1 - railX0).toFixed(1)}/${(bg.len * 1.4).toFixed(1)} pod ${podHull} glow ${glowHi} minZ ${minZ} tags ${tags.size}/${bg.wheels.count}`,
    );
  }
  assert(tested === 4, 'open-frame: four rigs found and tested', `tested ${tested}`);
}

// ── 18. CAB POSITIONS: the canopy cluster tracks the cab grammar (glass
// centroid orders FRONT > MID > REAR on enclosed bodies) and on open rigs
// the canopy sits ON the pod span -- never floating over the open frame
{
  const C = makePalette('ALLIANCE');
  const glassX = (sp) => {
    const f = buildProcBuggy(C, sp);
    let gx = 0,
      n = 0;
    for (const fc of f)
      if (fc.b === C.glass)
        for (const p of fc.p) {
          gx += p[0];
          n++;
        }
    return n ? gx / n : null;
  };
  const found = { FRONT: null, MID: null, REAR: null };
  let openChecked = 0,
    ok = true,
    why = '';
  for (let s = 1; s < 600; s++) {
    const sp = generateMorphSpec(s);
    const bg = sp.body.buggy;
    if (bg.canopy === 'NONE') continue;
    if (bg.grammar.construction === 'ENCLOSED' && found[bg.grammar.cab] == null) {
      const gx = glassX(sp);
      if (gx != null) found[bg.grammar.cab] = { gx, L: bg.len };
    } else if (bg.grammar.construction === 'OPENFRAME' && openChecked < 3) {
      const gx = glassX(sp);
      if (gx == null) continue;
      openChecked++;
      const span =
        bg.grammar.cab === 'FRONT'
          ? [bg.len * 0.18, bg.len]
          : bg.grammar.cab === 'MID'
            ? [-bg.len * 0.34, bg.len * 0.4]
            : [-bg.len, -bg.len * 0.14];
      if (!(gx > Math.min(...span) - 0.6 && gx < Math.max(...span) + 0.6)) {
        ok = false;
        why = `open #${s} canopy ${gx.toFixed(1)} outside pod ${span.map((v) => v.toFixed(1))}`;
      }
    }
    if (found.FRONT && found.MID && found.REAR && openChecked >= 3) break;
  }
  assert(ok, 'cab: open-rig canopies sit on the pod span', why);
  assert(
    found.FRONT && found.MID && found.REAR && openChecked >= 3,
    'cab: all three enclosed positions + three open rigs found',
    JSON.stringify({ found: Object.keys(found).filter((k) => found[k]), openChecked }),
  );
  assert(
    found.FRONT.gx > found.MID.gx && found.MID.gx > found.REAR.gx,
    'cab: enclosed canopy centroid orders FRONT > MID > REAR',
    `${found.FRONT.gx.toFixed(1)} / ${found.MID.gx.toFixed(1)} / ${found.REAR.gx.toFixed(1)}`,
  );
}

// ── 19. FLATBED construction: a planked deck at deck height, the cab in
// its span, the kit riding the deck as cargo (not floating at the crown),
// stake posts standing
{
  const C = makePalette('ALLIANCE');
  let tested = 0;
  for (let s = 1; s < 600 && tested < 4; s++) {
    const sp = generateMorphSpec(s);
    const bg = sp.body.buggy;
    if (bg.grammar.construction !== 'FLATBED') continue;
    tested++;
    const f = buildProcBuggy(C, sp);
    const deckTop = bg.belly + 1.35;
    const cabSpan =
      bg.grammar.cab === 'MID' ? [-bg.len * 0.14, bg.len * 0.3] : [bg.len * 0.3, bg.len];
    let deckX0 = 1e9,
      deckX1 = -1e9,
      cabMass = 0,
      posts = 0,
      kitLow = 1e9,
      minZ = 1e9;
    const tags = new Set();
    for (const fc of f) {
      if (fc.w != null) tags.add(fc.w);
      let cx = 0,
        cz = 0,
        zMax = -1e9;
      for (const p of fc.p) {
        cx += p[0] / fc.p.length;
        cz += p[2] / fc.p.length;
        zMax = Math.max(zMax, p[2]);
        minZ = Math.min(minZ, p[2]);
      }
      // deck planks: top faces AT deck height outside the cab span
      if (
        Math.abs(cz - deckTop) < 0.08 &&
        (cx < cabSpan[0] - 0.2 || cx > cabSpan[1] + 0.2) &&
        fc.n[2] > 0.9
      )
        for (const p of fc.p) {
          deckX0 = Math.min(deckX0, p[0]);
          deckX1 = Math.max(deckX1, p[0]);
        }
      if (cx > cabSpan[0] && cx < cabSpan[1] && cz > deckTop + 0.6) cabMass++;
      if (fc.b === C.frame && cz > deckTop + 0.4 && cz < deckTop + 1.6 && fc.n[2] > 0.9) posts++;
      // kit channels riding low: gun-channel mass must sit near the deck
      if ((fc.b === C.gun || fc.b === C.gunD) && zMax < bg.hgt - 1.0) kitLow = Math.min(kitLow, cz);
    }
    assert(
      deckX1 - deckX0 > bg.len * 0.45 &&
        cabMass > 15 &&
        posts >= 4 &&
        Math.abs(minZ) < 1e-9 &&
        tags.size === bg.wheels.count,
      `flatbed #${s}: planked deck spans, cab massed, posts standing, grounded, tags`,
      `deck ${(deckX1 - deckX0).toFixed(1)} cab ${cabMass} posts ${posts} minZ ${minZ} tags ${tags.size}/${bg.wheels.count}`,
    );
  }
  assert(tested === 4, 'flatbed: four trucks found and tested', `tested ${tested}`);
}

// ── 20. SUPERSTRUCTURES: every kind adds real mass above its mount, and
// asymmetric rolls shift single-mass kinds off the centerline. Measured
// DIFFERENTIALLY: the same seed built with the superstructure suppressed
// is the baseline, so canopies and masts can't fake the reading.
{
  const C = makePalette('ALLIANCE');
  const seen = new Set();
  let asymChecked = 0,
    ok = true,
    why = '';
  for (let s = 1; s < 400 && ok && (seen.size < 4 || asymChecked < 2); s++) {
    const sp = generateMorphSpec(s);
    const bg = sp.body.buggy;
    const kind = bg.grammar.superstructure;
    if (kind === 'none') continue;
    const f1 = buildProcBuggy(C, sp);
    const sp0 = {
      ...sp,
      body: {
        ...sp.body,
        buggy: { ...bg, grammar: { ...bg.grammar, superstructure: 'none', superSide: 0 } },
      },
    };
    const f0 = buildProcBuggy(C, sp0);
    if (f1.length - f0.length < 12) {
      ok = false;
      why = `${kind} #${s} adds only ${f1.length - f0.length} faces`;
      break;
    }
    let ySum = 0,
      n = 0,
      zTop = -1e9;
    for (let i = f0.length; i < f1.length; i++)
      for (const p of f1[i].p) {
        ySum += p[1];
        n++;
        zTop = Math.max(zTop, p[2]);
      }
    if (zTop < bg.belly + 2.2) {
      ok = false;
      why = `${kind} #${s} tops out at ${zTop.toFixed(1)}`;
      break;
    }
    seen.add(kind);
    if (bg.grammar.superSide !== 0 && kind !== 'tanks') {
      asymChecked++;
      const yMean = ySum / n;
      if (Math.abs(yMean) < 0.5 || Math.sign(yMean) !== Math.sign(bg.grammar.superSide)) {
        ok = false;
        why = `${kind} #${s} asym yMean ${yMean.toFixed(2)} vs side ${bg.grammar.superSide}`;
      }
    }
  }
  assert(ok, 'superstructures: real differential mass, mounted high, asym tracks side', why);
  assert(
    seen.size === 4 && asymChecked >= 2,
    'superstructures: all four kinds + two asymmetric rigs exercised',
    `kinds ${[...seen]} asym ${asymChecked}`,
  );
}

// ── 21. EXTREME REGIMES: well-formed, the population rate lands in band,
// each regime moves its own axis (differential vs the suppressed build),
// and the lowrider never sinks below its axle line
{
  const C = makePalette('ALLIANCE');
  const REG = new Set(['none', 'STRETCH', 'WIDEBODY', 'TALLBOY', 'LOWRIDER']);
  let n = 0,
    extreme = 0,
    ok = true,
    why = '';
  const firstOf = {};
  for (let s = 1; s < 600 && ok; s++) {
    const bg = generateMorphSpec(s).body.buggy;
    n++;
    const e = bg.grammar.extreme;
    if (!REG.has(e)) {
      ok = false;
      why = 'malformed extreme ' + e + ' seed ' + s;
    }
    if (e !== 'none') {
      extreme++;
      if (!firstOf[e]) firstOf[e] = s;
      // the drop itself never violates the axle line: a lowrider below it
      // can only be a body that STARTED there (room < 0.15 skips the drop),
      // so the enforceable invariant is bounded violation, not absence
      if (e === 'LOWRIDER' && bg.belly < bg.wheels.r * 0.62 - 0.75) {
        ok = false;
        why = `lowrider #${s} belly ${bg.belly} far below axle ${(bg.wheels.r * 0.62).toFixed(2)}`;
      }
    }
  }
  assert(ok, 'extremes: fields well-formed, lowrider clamps above the axle', why);
  const rate = extreme / n;
  assert(rate > 0.08 && rate < 0.22, 'extremes: population rate in band', rate.toFixed(3));
  assert(
    Object.keys(firstOf).length === 4,
    'extremes: all four regimes roll',
    JSON.stringify(firstOf),
  );
  // regime movement, FIELD-SPACE: geometry extents drown in canopy and
  // mast noise on z, so the invariant compares the mutated stance fields
  // against clean family peers (no regime, no superstructure)
  const FIELD = {
    STRETCH: ['len', 1.25, 0],
    WIDEBODY: ['wid', 1.2, 0],
    TALLBOY: ['liftZ', 1, 0.9],
  };
  for (const [reg, s] of Object.entries(firstOf)) {
    if (!FIELD[reg]) continue;
    const [fld, mul, add] = FIELD[reg];
    const bg = generateMorphSpec(s).body.buggy;
    const peers = [];
    for (let s2 = 1; s2 < 300 && peers.length < 4; s2++) {
      const b2 = generateMorphSpec(s2).body.buggy;
      if (
        b2.family === bg.family &&
        b2.grammar.extreme === 'none' &&
        b2.grammar.superstructure === 'none'
      )
        peers.push(b2[fld]);
    }
    const peer = peers.reduce((a, b) => a + b, 0) / peers.length;
    assert(
      bg[fld] > peer * mul + add,
      `extremes: ${reg} #${s} moves ${fld} past the family norm`,
      `${bg[fld]} vs peer ${peer.toFixed(2)} (need > ${(peer * mul + add).toFixed(2)})`,
    );
  }
}

// ── 22. BOT HEAD TOPOLOGY: every architecture rolls and builds distinct
// from the locked head; a LOCKED roll is byte-identical to no topo at all
{
  const C = makePalette('ALLIANCE');
  const pose = { m: 1, phase: 0, mov: 0, t: 0 };
  const bare = JSON.stringify(buildWalker(C, pose));
  assert(
    JSON.stringify(buildWalker(C, pose, undefined, { head: 'LOCKED' })) === bare,
    'head topo: a LOCKED roll is the authored head byte-for-byte',
  );
  const seen = new Set();
  for (let s = 1; s < 300; s++) seen.add(generateMorphSpec(s).body.bot.topo.head);
  assert(seen.size === 5, 'head topo: all five architectures roll', [...seen].join(','));
  for (const h of ['DOME', 'SLAB', 'TWINHORN', 'HEADLESS']) {
    const f = JSON.stringify(buildWalker(C, pose, undefined, { head: h }));
    assert(f !== bare, `head topo: ${h} builds distinct from LOCKED`);
  }
}

// ── 23. BOT BACKS + PAULDRON ASYMMETRY: every back rolls and builds
// distinct, a LOCKED back is byte-identical, and an asymmetric roll
// changes the build while leaving every weapon anchor untouched
{
  const C = makePalette('ALLIANCE');
  const pose = { m: 1, phase: 0, mov: 0, t: 0 };
  const bare = JSON.stringify(buildWalker(C, pose));
  assert(
    JSON.stringify(buildWalker(C, pose, undefined, { back: 'LOCKED', pauldronAsym: 0 })) === bare,
    'back topo: LOCKED + symmetric is the authored build byte-for-byte',
  );
  for (const b of ['STACKS', 'HUMP', 'WINGPACK'])
    assert(
      JSON.stringify(buildWalker(C, pose, undefined, { back: b })) !== bare,
      `back topo: ${b} builds distinct`,
    );
  const backs = new Set(),
    asyms = new Set();
  for (let s = 1; s < 300; s++) {
    const t2 = generateMorphSpec(s).body.bot.topo;
    backs.add(t2.back);
    asyms.add(t2.pauldronAsym);
  }
  assert(
    backs.size === 4 && asyms.size === 3,
    'back topo: all backs + both asym sides roll',
    `${[...backs]} | ${[...asyms]}`,
  );
  assert(
    JSON.stringify(buildWalker(C, pose, undefined, { pauldronAsym: 1 })) !== bare,
    'pauldron asym: an asymmetric roll changes the build',
  );
  // the greatsword pose refs survive asymmetry (the pads scale, the arms do not)
  buildWalker(C, { m: 1, phase: 0.2, mov: 0, t: 1, weapon: 'greatsword' });
  const bladeBase = walkerPose.bladeTip.slice();
  buildWalker(C, { m: 1, phase: 0.2, mov: 0, t: 1, weapon: 'greatsword' }, undefined, {
    pauldronAsym: 1,
  });
  assert(
    walkerPose.bladeTip.every((v, i) => Math.abs(v - bladeBase[i]) < 1e-9),
    'pauldron asym: weapon pose refs are untouched',
  );
}

// ── 24. SHIP WING PLANS: every plan rolls and builds distinct, a LOCKED
// roll is byte-identical, and the wingtip pose ref rides each plan's true
// tip (trails and the sweep shear stay welded to the geometry)
{
  const C = makePalette('ALLIANCE');
  const pose = { s: 1, t: 0, gear: 1, thrust: 0 };
  const bare = JSON.stringify(buildShip(C, pose));
  const bareTip = shipPose.wingtips[0].slice();
  assert(
    JSON.stringify(buildShip(C, pose, undefined, { wingPlan: 'LOCKED' })) === bare,
    'wing plans: a LOCKED roll is the authored ship byte-for-byte',
  );
  // Pins the wing VOCABULARY, not the distribution -- a plan that stops rolling, or an
  // option added to the pool without meaning to, both fail here. SWEPT joined 2026-07-19.
  const PLANS = ['LOCKED', 'SWEPT', 'CANARD', 'TRIFIN', 'LIFTBODY'];
  const seen = new Set();
  for (let s = 1; s < 300; s++) seen.add(generateMorphSpec(s).body.ship.topo.wingPlan);
  assert(
    seen.size === PLANS.length && PLANS.every((p) => seen.has(p)),
    `wing plans: all ${PLANS.length} plans roll`,
    [...seen].join(','),
  );
  for (const w of ['CANARD', 'TRIFIN', 'LIFTBODY']) {
    const f = JSON.stringify(buildShip(C, pose, undefined, { wingPlan: w }));
    assert(f !== bare, `wing plans: ${w} builds distinct`);
    const tip = shipPose.wingtips[0];
    assert(
      tip.some((v, i) => Math.abs(v - bareTip[i]) > 0.4),
      `wing plans: ${w} moves the wingtip pose ref to its own tip`,
      tip.map((v) => v.toFixed(1)).join(','),
    );
  }
}

// ── 25. SHIP ENGINES + TAILS: counts and architectures roll and build
// distinct, the nozzle pose array matches the count, and the singleton
// ghost is dead (a locked build after a quad truncates back to three)
{
  const C = makePalette('ALLIANCE');
  const pose = { s: 1, t: 3.1, gear: 0, thrust: 1 };
  const bare = JSON.stringify(buildShip(C, pose));
  const engs = new Set(),
    tails = new Set();
  for (let s = 1; s < 300; s++) {
    const t2 = generateMorphSpec(s).body.ship.topo;
    engs.add(t2.engines);
    tails.add(t2.tail);
  }
  assert(
    engs.size === 3 && tails.size === 3,
    'engines/tails: all counts + architectures roll',
    `${[...engs]} | ${[...tails]}`,
  );
  for (const n of [2, 4]) {
    const f = JSON.stringify(buildShip(C, pose, undefined, { engines: n }));
    assert(f !== bare, `engines: ${n}-count builds distinct`);
    assert(
      shipPose.nozzles.length === n,
      `engines: nozzle pose array carries ${n}`,
      String(shipPose.nozzles.length),
    );
  }
  for (const tt of ['VEE', 'HIGHBOOM'])
    assert(
      JSON.stringify(buildShip(C, pose, undefined, { tail: tt })) !== bare,
      `tails: ${tt} builds distinct`,
    );
  buildShip(C, pose, undefined, { engines: 4 });
  buildShip(C, pose);
  assert(
    shipPose.nozzles.length === 3,
    'engines: the singleton ghost is dead (locked after quad is three)',
    String(shipPose.nozzles.length),
  );
}

// ── 26. COPLANAR HYGIENE: no topology variant introduces overlapping
// coplanar face pairs beyond the locked baseline -- the geometric half of
// the flicker fix (the renderer's quantized stable sort is the other)
{
  const C = makePalette('ALLIANCE');
  const pose = { m: 1, phase: 0.3, mov: 1, t: 2.0 };
  const census = (f) => {
    const planes = [];
    for (const fc of f) {
      const ex = [0, 1, 2].map(
        (a) => Math.max(...fc.p.map((p) => p[a])) - Math.min(...fc.p.map((p) => p[a])),
      );
      const axis = ex.findIndex((e) => e < 1e-6);
      if (axis < 0) continue;
      const oth = [0, 1, 2].filter((a) => a !== axis);
      planes.push({
        axis,
        v: fc.p[0][axis],
        a: [Math.min(...fc.p.map((p) => p[oth[0]])), Math.max(...fc.p.map((p) => p[oth[0]]))],
        b: [Math.min(...fc.p.map((p) => p[oth[1]])), Math.max(...fc.p.map((p) => p[oth[1]]))],
      });
    }
    let n = 0;
    for (let i = 0; i < planes.length; i++)
      for (let j = i + 1; j < planes.length; j++) {
        const P = planes[i],
          Q = planes[j];
        if (P.axis !== Q.axis || Math.abs(P.v - Q.v) > 0.015) continue;
        if (
          Math.min(P.a[1], Q.a[1]) - Math.max(P.a[0], Q.a[0]) > 0.05 &&
          Math.min(P.b[1], Q.b[1]) - Math.max(P.b[0], Q.b[0]) > 0.05
        )
          n++;
      }
    return n;
  };
  const base = census(buildWalker(C, pose));
  for (const topo of [
    { head: 'DOME' },
    { head: 'SLAB' },
    { head: 'TWINHORN' },
    { head: 'HEADLESS' },
    { back: 'STACKS' },
    { back: 'HUMP' },
    { back: 'WINGPACK' },
    { pauldronAsym: 1 },
  ]) {
    const n = census(buildWalker(C, pose, undefined, topo));
    assert(
      n <= base + 1,
      `coplanar hygiene: ${JSON.stringify(topo)} stays at or near the locked baseline`,
      `${n} vs base ${base}`,
    );
  }
}

// ── 27. BOUNDS NORMALIZATION: the tail-fin band is an exact y-mirror
// (flipped sy() bounds once corrupted the -y side's tapers and inverted
// its normals -- Mac's missing fin backs). One authored single-sided
// greeble is the only permitted exception.
{
  const C = makePalette('ALLIANCE');
  const f = buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 });
  const key = (fc, sgn) =>
    fc.p
      .map((p) => [p[0].toFixed(4), (sgn * p[1]).toFixed(4), p[2].toFixed(4)].join(','))
      .sort()
      .join('|');
  const pos = [],
    neg = new Set();
  for (const fc of f) {
    const ys = fc.p.map((p) => p[1]),
      zs = fc.p.map((p) => p[2]);
    if (Math.max(...zs) < 5.5 || Math.abs(ys.reduce((a, b) => a + b) / ys.length) < 1.5) continue;
    if (ys[0] > 0) pos.push(fc);
    else neg.add(key(fc, -1));
  }
  let unmatched = 0;
  for (const fc of pos) if (!neg.has(key(fc, 1))) unmatched++;
  assert(unmatched <= 4, 'bounds: the fin band y-mirrors (one greeble allowed)', String(unmatched));
}

// ── 28. WING CONNECTION: every wing plan's assembly overlaps the hull's
// reach at the wing band -- across bare builds and real genome frames
// (the piecewise frame zones once opened gaps the constants couldn't see)
{
  const C = makePalette('ALLIANCE');
  const pose = { s: 1, t: 0, gear: 1, thrust: 0 };
  const gate = (dims, topo) => {
    const f = buildShip(C, pose, dims, topo);
    let hullY = 0,
      wingMinY = 99;
    for (const fc of f) {
      const ys = fc.p.map((p) => Math.abs(p[1])),
        xs = fc.p.map((p) => p[0]),
        zs = fc.p.map((p) => p[2]);
      const yM = Math.max(...ys),
        z0 = Math.min(...zs),
        z1 = Math.max(...zs);
      if (z0 > 1.8 && z1 < 4.6) {
        if (yM < 6.5 && Math.min(...xs) > -12 && Math.max(...xs) < 8) hullY = Math.max(hullY, yM);
        if (yM > 6.5) wingMinY = Math.min(wingMinY, Math.min(...fc.p.map((p) => Math.abs(p[1]))));
      }
    }
    return wingMinY === 99 || wingMinY <= hullY + 0.15;
  };
  for (const wp of ['LOCKED', 'CANARD', 'TRIFIN', 'LIFTBODY'])
    assert(gate(undefined, { wingPlan: wp }), `wings: bare ${wp} connected`);
  for (let seed = 1; seed <= 40; seed++) {
    const sp = generateMorphSpec(seed);
    assert(
      gate(sp.body.ship.dims, sp.body.ship.topo),
      `wings: seed ${seed} connected`,
      sp.body.ship.topo.wingPlan,
    );
  }
}

// ── 29. DETAIL SEATING: no single-sided tall piece off the centerline --
// the dorsal window once keyed off the global max z, and when the
// topology arc's fins outgrew the spine, dorsal details migrated onto ONE
// fin (a tall fin with no twin). Full pipeline, thirty seeds.
{
  const C = makePalette('ALLIANCE');
  for (let seed = 1; seed <= 30; seed++) {
    const sp = generateMorphSpec(seed);
    const f = buildShip(
      C,
      { s: 1, t: 0.7, gear: 1, thrust: 0 },
      sp.body.ship.dims,
      sp.body.ship.topo,
    );
    emitLivery(f, 'ship', sp, sp.palette);
    emitDetails(f, 'ship', sp);
    applyShape(f, sp, [shipPose.nozzles, shipPose.wingtips, shipPose.gear]);
    let p = 0,
      n = 0;
    for (const fc of f) {
      const ys = fc.p.map((v) => v[1]),
        zs = fc.p.map((v) => v[2]);
      const yMid = ys.reduce((a, b) => a + b) / ys.length;
      if (Math.max(...zs) > 14.5 && Math.abs(yMid) > 1.8) {
        if (yMid > 0) p++;
        else n++;
      }
    }
    assert(
      p > 0 === n > 0,
      `detail seating: seed ${seed} has no single-sided tall off-center piece`,
      `+y ${p} -y ${n}`,
    );
  }
}

// ── 30. THE STARTER LOCK (Mac's call, pre-integration): starterSpec()
// through the FULL pipeline (build + livery + details + shape) yields the
// authored builds BYTE-FOR-BYTE, and the pose-anchor exports come through
// untouched. The first morph the player begins with is the machine Mac
// tuned, and it can never drift.
{
  const C = makePalette('ALLIANCE');
  const sp = starterSpec();
  const J = JSON.stringify;
  const wPoses = [
    { m: 1, phase: 0, mov: 0, t: 0 },
    { m: 1, phase: 0.37, mov: 1, t: 2.2, run: 1 },
    { m: 1, phase: 0.2, mov: 0, t: 1, weapon: 'greatsword' },
  ];
  for (const p of wPoses) {
    const bare = J(buildWalker(C, p));
    const f = buildWalker(C, p, sp.body.bot.dims, sp.body.bot.topo);
    emitLivery(f, 'bot', sp, C);
    emitDetails(f, 'bot', sp);
    const refs = [
      walkerPose.feet,
      walkerPose.fists,
      walkerPose.bladeTip,
      walkerPose.bladeBase,
      walkerPose.muzzle,
      walkerPose.gunRear,
    ];
    const before = J(refs);
    applyShape(f, sp, refs);
    assert(J(f) === bare, 'starter: bot byte-identical through the full pipeline');
    assert(J(refs) === before, 'starter: bot pose refs untouched');
  }
  const sPoses = [
    { s: 1, t: 0, gear: 1, thrust: 0 },
    { s: 1, t: 3.1, gear: 0, thrust: 1 },
    { s: 0.5, t: 1.2, gear: 0.5, thrust: 0.3 },
  ];
  for (const p of sPoses) {
    const bare = J(buildShip(C, p));
    const f = buildShip(C, p, sp.body.ship.dims, sp.body.ship.topo);
    emitLivery(f, 'ship', sp, C);
    emitDetails(f, 'ship', sp);
    const refs = [shipPose.nozzles, shipPose.wingtips, shipPose.gear];
    const before = J(refs);
    applyShape(f, sp, refs);
    assert(J(f) === bare, 'starter: ship byte-identical through the full pipeline');
    assert(J(refs) === before, 'starter: ship pose refs untouched');
  }
  {
    const bare = J(buildRover(C));
    const f = buildRover(C);
    emitLivery(f, 'buggy', sp, C);
    emitDetails(f, 'buggy', sp);
    applyShape(f, sp, []);
    assert(J(f) === bare, 'starter: buggy bake byte-identical through the pipeline');
  }
}

// ── 31. BASE restore (MIRROR the editor's restore path) is byte-identical ──
{
  const RC = makePalette('ALLIANCE');
  const baseC = makePalette('ALLIANCE');
  const before = JSON.stringify(buildRover(RC));
  const sp = generateMorphSpec(31337, { tier: 'EXOTIC' });
  for (const k of Object.keys(baseC)) RC[k] = sp.palette[k];
  RC.plasma = sp.fx.plasma;
  RC.plasmaHot = sp.fx.plasmaHot;
  for (const k of Object.keys(baseC)) RC[k] = baseC[k];
  delete RC.plasma;
  delete RC.plasmaHot;
  assert(
    JSON.stringify(RC) === JSON.stringify(baseC) && JSON.stringify(buildRover(RC)) === before,
    'BASE: the restore path returns the locked baseline byte-for-byte',
  );
}

// ── 32. GENERATED-SPEC COMPOSITION (slice-2 lock): the editor's exact runtime
// pipeline composes against the renderer for GENERATED specs across every tier,
// producing well-formed faces — the static rover bake (buildProcBuggy →
// emitDetails → applyShape) and the per-form live dress (emitLivery →
// emitDetails → applyShape on the bot + ship). §30 proves the STARTER is
// byte-identical; this proves the VARIED specs the runtime will generate all
// compose cleanly (no throw, valid faces) before any wiring lands. ──
{
  const validFaces = (f) =>
    Array.isArray(f) &&
    f.length > 0 &&
    f.every((x) => Array.isArray(x.p) && x.p.length >= 3 && Array.isArray(x.b) && x.b.length === 3);
  let ok = true,
    why = '';
  for (const tier of TIER_IDS) {
    for (let i = 0; i < 40 && ok; i++) {
      const sp = generateMorphSpec((i * 2654435761 + 7) >>> 0, { tier });
      const C = sp.palette;
      try {
        const rf = buildProcBuggy(C, sp);
        emitDetails(rf, 'buggy', sp);
        applyShape(rf, sp);
        if (!validFaces(rf)) {
          ok = false;
          why = `buggy bake ${tier} #${i}`;
        }
        const bf = buildWalker(
          C,
          { m: 1, phase: 0, mov: 0, t: 0 },
          sp.body.bot.dims,
          sp.body.bot.topo,
        );
        emitLivery(bf, 'bot', sp, C);
        emitDetails(bf, 'bot', sp);
        applyShape(bf, sp, [
          walkerPose.feet,
          walkerPose.fists,
          walkerPose.bladeTip,
          walkerPose.bladeBase,
        ]);
        if (ok && !validFaces(bf)) {
          ok = false;
          why = `bot dress ${tier} #${i}`;
        }
        const sf = buildShip(
          C,
          { s: 1, t: 0, gear: 1, thrust: 0 },
          sp.body.ship.dims,
          sp.body.ship.topo,
        );
        emitLivery(sf, 'ship', sp, C);
        emitDetails(sf, 'ship', sp);
        applyShape(sf, sp, [shipPose.nozzles, shipPose.wingtips, shipPose.gear]);
        if (ok && !validFaces(sf)) {
          ok = false;
          why = `ship dress ${tier} #${i}`;
        }
      } catch (e) {
        ok = false;
        why = `${tier} #${i} threw: ${e.message}`;
      }
    }
  }
  assert(ok, 'generated specs compose through the full pipeline (all tiers, all forms)', why);
}

console.log(`\nmorphgen: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
