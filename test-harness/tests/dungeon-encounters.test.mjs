// ═══════════════════════════════════════════════════════════════════════
// Dungeon encounters (Dungeon Combat Arc, Phase B): seeded BAKE-time wave
// rolls, door gates, and the seal/clear lifecycle.
//
//  1. DETERMINISM (decision 5 as law): rollEncounters(comp, chf, seed) is a
//     pure function -- identical rolls every call, different seeds diverge.
//  2. SPAWN LEGALITY: every spawn sits on a NAV-walkable cell INSIDE its own
//     component, past the door standoff, with wave-internal min spacing.
//  3. DOORS: every connected combat room maps its ports; junction-side doors
//     map to no encounter; gate rects span their door's width.
//  4. THE LIFECYCLE (10k-op stress): random enter/kill/fade/tick hammering
//     with the invariants held throughout -- at most one sealed zone, cleared
//     never re-arms, waves advance only when living+fading are both zero,
//     the seal releases only off the final wave, spawn fires exactly once
//     per ladder step.
//  5. ROUTING: every rolled spawn can findPath to the room anchor (fights
//     can always reach the player).
// ═══════════════════════════════════════════════════════════════════════
import { bakeComposite, CELL } from '../../src/dungeon/composite.js';
import {
  buildDungeonNav,
  findDungeonPath,
  dungeonNavWalkable,
  combatComponents,
} from '../../src/dungeon/dungeonNav.js';
import {
  rollEncounters,
  gateRects,
  pointInGates,
  componentAt,
  DungeonZoneRuntime,
  mulberry32,
  SPAWN_SPACING,
  DOOR_STANDOFF,
  GATE_T,
  GATE_PAD,
} from '../../src/dungeon/encounters.js';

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
// arena -> junction -> boss gauntlet: two combat rooms, one junction between.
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

const { comp } = gauntlet();
const chf = buildDungeonNav(comp, { x: 0, y: 0 });

// ── 1. determinism ──
{
  const a = rollEncounters(comp, chf, 1337);
  const b = rollEncounters(comp, chf, 1337);
  assert(
    JSON.stringify(a.encounters) === JSON.stringify(b.encounters),
    'determinism: identical rolls for the same (comp, chf, seed)',
  );
  const c = rollEncounters(comp, chf, 1338);
  assert(
    JSON.stringify(a.encounters) !== JSON.stringify(c.encounters),
    'determinism: a different seed rolls different fights',
  );
  assert(
    a.encounters.length === 2,
    'determinism: one encounter per combat room',
    `${a.encounters.length}`,
  );
  // the entrance-room exclusion: the component under the spawn rolls nothing
  const ex = rollEncounters(comp, chf, 1337, { excludeAt: { x: 0, y: 0 } });
  assert(
    ex.encounters.length === 1 && ex.encounters[0].id !== componentAt(ex.componentGrid, comp, 0, 0),
    'determinism: the entrance component rolls no encounter (safe spawn room)',
    `${ex.encounters.length}`,
  );
  // stability across many seeds: every seed yields >= 1 wave with >= 1 spawn per room
  let thin = 0;
  for (let s = 1; s <= 40; s++) {
    const r = rollEncounters(comp, chf, s);
    for (const e of r.encounters) if (!e.waves.length || !e.waves[0].spawns.length) thin++;
  }
  assert(thin === 0, 'determinism: every seed rolls a real fight in every room', `${thin} thin`);
  // the locked husk appears in the mix at a sane rate (spice, not the meal)
  let kinds = { husk: 0, ravager: 0, idol: 0, flicker: 0, lancer: 0, slammer: 0 };
  for (let s = 1; s <= 40; s++)
    for (const e of rollEncounters(comp, chf, s).encounters)
      for (const w of e.waves) for (const sp of w.spawns) kinds[sp.kind]++;
  const tot =
    kinds.husk + kinds.ravager + kinds.idol + kinds.flicker + kinds.lancer + kinds.slammer;
  assert(
    kinds.husk > tot * 0.09 &&
      kinds.ravager > tot * 0.07 &&
      kinds.idol > tot * 0.03 &&
      kinds.flicker > tot * 0.05 &&
      kinds.slammer > kinds.husk,
    'mix: the locked four are the spice on the slammer baseline',
    JSON.stringify(kinds),
  );
}

// ── 2. spawn legality ──
{
  const { grid } = combatComponents(comp);
  let offMesh = 0,
    offComp = 0,
    nearDoor = 0,
    tooClose = 0,
    total = 0;
  for (let s = 1; s <= 25; s++) {
    const { encounters } = rollEncounters(comp, chf, s);
    for (const e of encounters)
      for (const w of e.waves) {
        for (let i = 0; i < w.spawns.length; i++) {
          const sp = w.spawns[i];
          total++;
          if (!dungeonNavWalkable(chf, sp.x, sp.y)) offMesh++;
          if (componentAt(grid, comp, sp.x, sp.y) !== e.id) offComp++;
          for (const d of e.doors) {
            const dx = sp.x - d.x,
              dy = sp.y - d.y;
            if (dx * dx + dy * dy < DOOR_STANDOFF * DOOR_STANDOFF) nearDoor++;
          }
          for (let k = i + 1; k < w.spawns.length; k++) {
            const dx = sp.x - w.spawns[k].x,
              dy = sp.y - w.spawns[k].y;
            if (dx * dx + dy * dy < SPAWN_SPACING * SPAWN_SPACING) tooClose++;
          }
        }
      }
  }
  assert(total > 300, 'spawns: the probe set is real', `${total} spawns`);
  assert(offMesh === 0, 'spawns: every spawn is nav-walkable', `${offMesh}`);
  assert(offComp === 0, 'spawns: every spawn is inside its own component', `${offComp}`);
  assert(nearDoor === 0, 'spawns: door standoff holds', `${nearDoor}`);
  assert(tooClose === 0, 'spawns: wave-internal spacing holds', `${tooClose}`);
}

// ── 3. doors + gates ──
{
  const { comps } = combatComponents(comp);
  // both combat rooms have exactly one connected port each in this gauntlet
  assert(
    comps.length === 2 && comps.every((c) => c.doors.length === 1),
    'doors: each combat room mapped its one connected port',
    comps.map((c) => c.doors.length).join(','),
  );
  // the junction's two door-ends map to NO combat component: 6 door records total
  // (2 per connector end x 2 connectors), 2 land on combat rooms.
  const mapped = comps.reduce((n, c) => n + c.doors.length, 0);
  assert(
    comp.doors.length === 4 && mapped === 2,
    'doors: junction-side doors map to no encounter',
    `${comp.doors.length} total, ${mapped} mapped`,
  );
  const { encounters, componentGrid: cg7 } = rollEncounters(comp, chf, 7);
  for (const e of encounters) {
    const gates = gateRects(e);
    // THE SEAL IS EXHAUSTIVE, and that is the only property worth asserting. The old test
    // checked each gate rect spanned its DOOR's width -- which a seal built from the door
    // list always satisfies, INCLUDING when the door list misses an opening entirely. It did:
    // flooding the walkable space from inside each seal with the gates as walls escaped in 32
    // of 52 zones, and the leaking ones were mostly those reporting zero or one door. So:
    // flood, and assert the flood never reaches another component.
    const seen = new Set([Math.round(e.anchor.x / CELL) + ',' + Math.round(e.anchor.y / CELL)]);
    const q = [[e.anchor.x, e.anchor.y]];
    let escaped = null,
      guard = 0;
    while (q.length && guard++ < 60000 && !escaped) {
      const cur = q.pop();
      for (const step of [
        [CELL, 0],
        [-CELL, 0],
        [0, CELL],
        [0, -CELL],
      ]) {
        const nx = cur[0] + step[0],
          ny = cur[1] + step[1];
        const k = Math.round(nx / CELL) + ',' + Math.round(ny / CELL);
        if (seen.has(k)) continue;
        if (!dungeonNavWalkable(chf, nx, ny)) continue;
        if (pointInGates(gates, nx, ny)) continue; // the seal is a wall
        seen.add(k);
        const cid = componentAt(cg7, comp, nx, ny);
        if (cid !== e.id && cid !== 0) {
          escaped = [nx, ny, cid];
          break;
        }
        q.push([nx, ny]);
      }
    }
    assert(
      !escaped,
      `gates: the seal holds -- no walkable route out of the zone (enc ${e.id})`,
      escaped ? `reached component ${escaped[2]} at ${escaped[0]},${escaped[1]}` : ''
    );
    assert(gates.length > 0, `gates: a sealed zone has at least one gate (enc ${e.id})`);
  }
}

// ── 4. the lifecycle: a 10k-op random hammer with invariants ──
{
  const rnd = mulberry32(42);
  let violations = [];
  for (let trial = 0; trial < 40 && !violations.length; trial++) {
    const { encounters, componentGrid } = rollEncounters(comp, chf, 100 + trial);
    const rt = new DungeonZoneRuntime(encounters);
    // a fake body table for the active fight
    let living = 0,
      fading = 0,
      spawnedSteps = new Set();
    for (let op = 0; op < 250; op++) {
      const roll = rnd();
      if (roll < 0.3) {
        // wander: try to enter a random component id (0..3)
        const id = Math.floor(rnd() * 4);
        const enc = rt.tryEnter(id);
        if (enc) {
          if (living || fading) violations.push('sealed with bodies still on the field');
          const s = rt.takeSpawn();
          if (!s) violations.push('seal without a wave-0 spawn');
          else {
            const key = s.encId + ':' + s.waveI;
            if (spawnedSteps.has(key)) violations.push('double spawn ' + key);
            spawnedSteps.add(key);
            living = s.wave.spawns.length;
          }
        }
      } else if (roll < 0.55 && living > 0) {
        living--;
        fading++;
      } else if (roll < 0.8 && fading > 0) {
        fading--;
      } else {
        const r = rt.tick(living, fading);
        if (r === 'wave') {
          if (living || fading) violations.push('wave advanced over bodies');
          const s = rt.takeSpawn();
          if (!s) violations.push('wave step without a spawn');
          else {
            const key = s.encId + ':' + s.waveI;
            if (spawnedSteps.has(key)) violations.push('double spawn ' + key);
            spawnedSteps.add(key);
            living = s.wave.spawns.length;
          }
        } else if (r === 'cleared') {
          if (living || fading) violations.push('released over bodies');
        }
      }
      // global invariants every op
      let sealed = 0;
      for (const e of encounters) if (rt.isSealed(e.id)) sealed++;
      if (sealed > 1) violations.push('two zones sealed at once');
      if (rt.active && !rt.isSealed(rt.active.id)) violations.push('active but not sealed');
      // spawning while pending must not tick the ladder
      if (rt.pendingSpawn && rt.tick(living, fading) !== null)
        violations.push('tick fired while a spawn was pending');
    }
    // cleared never re-arms: drain everything, then hammer re-entry
    for (const e of encounters) {
      if (rt.isCleared(e.id) && rt.tryEnter(e.id)) violations.push('cleared zone re-armed');
    }
  }
  assert(
    violations.length === 0,
    'lifecycle: 10k-op hammer holds every invariant',
    violations.slice(0, 3).join(' | '),
  );
}

// ── 5. clean full-run + routing ──
{
  const { encounters, componentGrid } = rollEncounters(comp, chf, 555);
  const rt = new DungeonZoneRuntime(encounters);
  const enc = encounters[0];
  // entry test through componentAt at the anchor
  const id = componentAt(componentGrid, comp, enc.anchor.x, enc.anchor.y);
  assert(id === enc.id, 'run: componentAt(anchor) resolves the encounter id');
  assert(rt.tryEnter(id) === enc, 'run: entering the room seals it');
  let waves = 0,
    spawnsSeen = 0;
  for (let guard = 0; guard < 100; guard++) {
    const s = rt.takeSpawn();
    if (s) {
      waves++;
      spawnsSeen += s.wave.spawns.length;
      // every spawn routes to the anchor (the player will be in the room)
      for (const sp of s.wave.spawns)
        if (!findDungeonPath(chf, sp, enc.anchor)) {
          assert(false, 'run: a spawn could not route to the anchor');
          break;
        }
      // kill + fade the whole wave, then tick
      const r = rt.tick(0, 0);
      if (r === 'cleared') break;
    }
  }
  assert(
    waves === enc.waves.length,
    'run: every rolled wave spawned once',
    `${waves}/${enc.waves.length}`,
  );
  assert(
    rt.isCleared(enc.id) && rt.active === null,
    'run: the seal released after the last faded wave',
  );
  assert(rt.tryEnter(id) === null, 'run: the cleared room never re-arms');
  assert(
    spawnsSeen >= enc.waves.length * 2,
    'run: waves carried real spawn counts',
    `${spawnsSeen}`,
  );
}

console.log(`\ndungeon-encounters: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
