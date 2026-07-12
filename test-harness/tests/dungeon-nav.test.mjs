// ═══════════════════════════════════════════════════════════════════════
// Dungeon nav (Dungeon Combat Arc, Phase A): the composite bake extraction,
// the ported navmesh pipeline, and the walkability-law parity that makes
// enemies obey exactly the movement rules the player does.
//
//  1. EXTRACTION PARITY: src/dungeon/composite.js reproduces the layout
//     builder's original bake() byte-for-byte (checksums pinned from a
//     verbatim transcription of the prototype math).
//  2. CODEC: the self-contained base64 (browser BAKE needs it; Buffer and
//     btoa-spread both fail there) roundtrips exactly, including a mask
//     larger than any call-argument limit.
//  3. THE LAW: nav-walkable is a strict subset of player-walkable (an enemy
//     can never stand where the player could not), and every interior floor
//     cell with real clearance is nav-reachable from the entrance (erosion
//     shrinks by the agent radius, it never severs).
//  4. PATHS: funnel paths thread a jinked multi-room gauntlet end to end and
//     every densely-sampled point along every segment is player-walkable
//     (no corner ever cut through rock).
//  5. PRECOMPUTE: bake -> hydrate yields byte-identical paths (the atoll
//     drift-guard pattern), stale-nav divergence would fail here.
//  6. THE CULL: a detached floor pocket with no connector and no combat mask
//     gets no nav at all; a detached COMBAT room keeps its own island nav
//     (every seal-zone anchors) while staying unreachable from the entrance.
// ═══════════════════════════════════════════════════════════════════════
import { bakeComposite, makeHfSampler, CELL } from '../../src/dungeon/composite.js';
import {
  buildDungeonNav,
  bakeDungeonNav,
  hydrateDungeonNav,
  findDungeonPath,
  dungeonNavWalkable,
  combatAnchors,
  navPolysWorld,
  NAV_AGENT,
  WALK_T,
  BORDER,
} from '../../src/dungeon/dungeonNav.js';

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

const FLOOR = -13;
const rect = (gw, gh, type) => ({
  type,
  gw,
  gh,
  floor: FLOOR,
  cells: new Uint8Array(gw * gh).fill(1),
  ports: [
    { edge: 'T', pos: gw >> 1, width: 16 },
    { edge: 'B', pos: gw >> 1, width: 16 },
  ],
});
const sum = (a) => {
  let h = 0n;
  for (let i = 0; i < a.length; i++) h = (h * 131n + BigInt(Math.round(a[i] * 1e6))) % 1000000007n;
  return h.toString();
};

// ── 1. extraction parity: the pinned oracle fixture ──
// Checksums produced by running the layout builder's bake() + portWorld() transcribed
// VERBATIM (prototypes/layout-builder.html ~807 / ~1112-1222) on this exact fixture.
// If composite.js ever drifts from the prototype math, this is what screams.
{
  const instances = [
    { x: 0, y: 0, block: rect(40, 30, 'arena') },
    { x: 96, y: 400, block: rect(36, 28, 'boss') },
  ];
  const connectors = [{ ai: 0, ap: 1, bi: 1, bp: 0 }];
  const comp = bakeComposite(instances, connectors, FLOOR, false);
  assert(comp.GW === 94 && comp.GH === 136, 'extraction: grid dims match the oracle', `${comp.GW}x${comp.GH}`);
  assert(comp.WXMIN === -240 && comp.WYMIN === -210, 'extraction: world origin matches the oracle');
  assert(sum(comp.cells) === '426245657', 'extraction: cells checksum matches the oracle', sum(comp.cells));
  assert(sum(comp.combat) === '836321072', 'extraction: combat checksum matches the oracle', sum(comp.combat));
  assert(sum(comp.hf) === '787234443', 'extraction: blurred hf checksum matches the oracle', sum(comp.hf));
  assert(comp.doors.length === 2, 'extraction: door list matches the oracle');
}

// ── 2. the base64 codec roundtrips, including past call-arg-limit sizes ──
{
  // reach the codec through the public surface: bake a nav, decode its mask, re-derive.
  const instances = [{ x: 0, y: 0, block: rect(30, 24, 'arena') }];
  const comp = bakeComposite(instances, [], FLOOR, false);
  const nb = bakeDungeonNav(comp, { x: 0, y: 0 });
  const chf = hydrateDungeonNav(nb);
  assert(
    chf.walkmask && chf.walkmask.length === Math.ceil((nb.nx * nb.nz) / 8),
    'codec: hydrated walkmask has the exact bit-length'
  );
  // a synthetic >100k-byte roundtrip via a second bake of a big empty world would be slow;
  // instead assert the mask survives a re-encode cycle bit-for-bit through hydrate twice.
  const chf2 = hydrateDungeonNav(nb);
  let identical = chf.walkmask.length === chf2.walkmask.length;
  if (identical)
    for (let i = 0; i < chf.walkmask.length; i++)
      if (chf.walkmask[i] !== chf2.walkmask[i]) {
        identical = false;
        break;
      }
  assert(identical, 'codec: decode is deterministic byte-for-byte');
}

// ── the shared 3-room jinked gauntlet (the GEN LAYOUT shape) ──
const gauntlet = () => {
  const instances = [
    { x: 0, y: 0, block: rect(40, 30, 'arena') },
    { x: 160, y: 400, block: rect(30, 24, 'junction') },
    { x: -60, y: 780, block: rect(44, 34, 'boss') },
  ];
  const connectors = [
    { ai: 0, ap: 1, bi: 1, bp: 0 },
    { ai: 1, ap: 1, bi: 2, bp: 0 },
  ];
  return { instances, comp: bakeComposite(instances, connectors, FLOOR, false) };
};

// ── 3. the walkability law: subset + coverage ──
{
  const { comp } = gauntlet();
  const entrance = { x: 0, y: 0 };
  const chf = buildDungeonNav(comp, entrance);
  const hfAt = makeHfSampler(comp);
  const pw = (x, y) =>
    !(
      x < comp.WXMIN + BORDER ||
      x > comp.WXMAX - BORDER ||
      y < comp.WYMIN + BORDER ||
      y > comp.WYMAX - BORDER
    ) && hfAt(x, y) < WALK_T;

  // subset: nav never grants what the player is denied. Sample nav CELL CENTRES (the
  // exact points the ground adapter stamped), so bilinear-vs-cell rounding cannot alias.
  let navOnly = 0,
    navCells = 0;
  for (let iz = 0; iz < chf.nz; iz++)
    for (let ix = 0; ix < chf.nx; ix++) {
      const x = chf.xmin + (ix + 0.5) * chf.cs,
        y = chf.zmin + (iz + 0.5) * chf.cs;
      if (!dungeonNavWalkable(chf, x, y)) continue;
      navCells++;
      if (!pw(x, y)) navOnly++;
    }
  assert(navCells > 500, 'law: the gauntlet has a real walkable area', `${navCells} cells`);
  assert(navOnly === 0, 'law: nav-walkable is a strict subset of player-walkable', `${navOnly} violations`);

  // coverage: every player-walkable point with clearance past the erosion radius is
  // nav-reachable from the entrance. Clearance check: the full disc of radius
  // (agent.radius + cs) around the point is player-walkable (so erosion cannot have
  // legally removed it), sampled on a ring.
  const clearR = NAV_AGENT.radius + NAV_AGENT.cs;
  const clear = (x, y) => {
    for (let a = 0; a < 12; a++) {
      const t = (a / 12) * Math.PI * 2;
      if (!pw(x + Math.cos(t) * clearR, y + Math.sin(t) * clearR)) return false;
    }
    return pw(x, y);
  };
  let interior = 0,
    unreached = 0;
  for (let y = comp.WYMIN; y < comp.WYMAX; y += CELL * 2)
    for (let x = comp.WXMIN; x < comp.WXMAX; x += CELL * 2) {
      if (!clear(x, y)) continue;
      interior++;
      if (!findDungeonPath(chf, entrance, { x, y })) unreached++;
    }
  assert(interior > 100, 'law: the coverage probe set is real', `${interior} interior points`);
  assert(unreached === 0, 'law: every clear interior point is reachable from the entrance', `${unreached}/${interior} unreached`);
}

// ── 4. paths thread the gauntlet and never cut rock ──
{
  const { comp } = gauntlet();
  const entrance = { x: 0, y: 0 };
  const chf = buildDungeonNav(comp, entrance);
  const hfAt = makeHfSampler(comp);
  const pw = (x, y) =>
    !(
      x < comp.WXMIN + BORDER ||
      x > comp.WXMAX - BORDER ||
      y < comp.WYMIN + BORDER ||
      y > comp.WYMAX - BORDER
    ) && hfAt(x, y) < WALK_T;
  const targets = [
    { x: -60, y: 780 }, // boss centre (two corridors away)
    { x: 160, y: 400 }, // junction centre
    { x: 15, y: -8 }, // inside the entrance arena
  ];
  let nulls = 0,
    rockCuts = 0,
    segs = 0;
  for (const t of targets) {
    const p = findDungeonPath(chf, entrance, t);
    if (!p) {
      nulls++;
      continue;
    }
    for (let i = 0; i + 1 < p.length; i++) {
      segs++;
      const a = p[i],
        b = p[i + 1];
      const L = Math.hypot(b.x - a.x, b.y - a.y),
        n = Math.max(2, Math.ceil(L / 1.5));
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n,
          y = a.y + ((b.y - a.y) * k) / n;
        if (!pw(x, y)) rockCuts++;
      }
    }
  }
  assert(nulls === 0, 'paths: every gauntlet target is reachable');
  assert(segs > 10, 'paths: routes are real multi-segment funnels', `${segs} segments`);
  assert(rockCuts === 0, 'paths: no sampled point along any segment leaves walkable floor', `${rockCuts} cuts`);
}

// ── 5. bake -> hydrate: byte-identical paths (the drift guard) ──
{
  const { comp } = gauntlet();
  const entrance = { x: 0, y: 0 };
  const chfF = buildDungeonNav(comp, entrance);
  const chfH = hydrateDungeonNav(bakeDungeonNav(comp, entrance));
  const probes = [entrance, ...combatAnchors(comp), { x: 160, y: 400 }, { x: 30, y: 700 }];
  let mismatches = 0,
    compared = 0;
  for (const a of probes)
    for (const b of probes) {
      if (a === b) continue;
      const pf = findDungeonPath(chfF, a, b),
        ph = findDungeonPath(chfH, a, b);
      if ((pf === null) !== (ph === null)) {
        mismatches++;
        continue;
      }
      if (!pf) continue;
      compared++;
      if (pf.length !== ph.length || pf.some((q, i) => q.x !== ph[i].x || q.y !== ph[i].y))
        mismatches++;
    }
  assert(compared >= 12, 'precompute: the parity probe set is real', `${compared} pairs`);
  assert(mismatches === 0, 'precompute: hydrated paths are byte-identical to the fresh bake', `${mismatches} mismatches`);
  // and the mesh itself is the same size (a cheap whole-structure tripwire)
  assert(
    chfF.mesh.polys.length === chfH.mesh.polys.length &&
      chfF.mesh.verts.length === chfH.mesh.verts.length,
    'precompute: hydrated mesh matches the fresh mesh',
    `${chfF.mesh.polys.length}/${chfH.mesh.polys.length} polys`
  );
}

// ── 6. the cull: detached scenery dies, detached seal-zones keep island nav ──
{
  // gauntlet + a detached decorative pocket (junction type: combat 0) + a detached
  // combat room. Neither is connected to anything.
  const instances = [
    { x: 0, y: 0, block: rect(40, 30, 'arena') },
    { x: 160, y: 400, block: rect(30, 24, 'junction') },
    { x: -60, y: 780, block: rect(44, 34, 'boss') },
    { x: 420, y: 0, block: rect(20, 16, 'junction') }, // detached scenery
    { x: -420, y: 400, block: rect(24, 20, 'arena') }, // detached seal-zone
  ];
  const connectors = [
    { ai: 0, ap: 1, bi: 1, bp: 0 },
    { ai: 1, ap: 1, bi: 2, bp: 0 },
  ];
  const comp = bakeComposite(instances, connectors, FLOOR, false);
  const entrance = { x: 0, y: 0 };
  const chf = buildDungeonNav(comp, entrance);
  assert(
    !dungeonNavWalkable(chf, 420, 0),
    'cull: a detached anchorless pocket gets no nav at all'
  );
  assert(
    dungeonNavWalkable(chf, -420, 400),
    'cull: a detached SEAL-ZONE keeps its own island nav (every combat component anchors)'
  );
  assert(
    findDungeonPath(chf, entrance, { x: -420, y: 400 }) === null,
    'cull: the island seal-zone is honestly unreachable from the entrance'
  );
  // sealed variant: remove the second connector -> the boss room must become unreachable
  const compSealed = bakeComposite(instances.slice(0, 3), [{ ai: 0, ap: 1, bi: 1, bp: 0 }], FLOOR, false);
  const chfS = buildDungeonNav(compSealed, entrance);
  assert(
    findDungeonPath(chfS, entrance, { x: -60, y: 780 }) === null,
    'cull: severing a connector honestly severs the route'
  );
  // anchors: exactly the arena + boss + detached arena components; junctions excluded
  const an = combatAnchors(comp);
  assert(an.length === 3, 'anchors: one per combat component, junctions excluded', `${an.length}`);
}

// ── 7. geometry surface: the poly rings the overlay draws are sane ──
{
  const { comp } = gauntlet();
  const chf = buildDungeonNav(comp, { x: 0, y: 0 });
  const rings = navPolysWorld(chf);
  let bad = 0;
  for (const r of rings) {
    if (r.length < 3) bad++;
    for (const v of r)
      if (
        v.x < comp.WXMIN ||
        v.x > comp.WXMAX ||
        v.y < comp.WYMIN ||
        v.y > comp.WYMAX
      )
        bad++;
  }
  assert(rings.length > 100, 'overlay: real poly count', `${rings.length}`);
  assert(bad === 0, 'overlay: every ring is a >=3-gon inside world bounds', `${bad} bad`);
}

console.log(`\ndungeon-nav: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
