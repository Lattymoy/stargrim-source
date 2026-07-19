// ═══════════════════════════════════════════════════════════════════════
// Neutron gates (Mac 2026-07-19): the return-valve network's PLACEMENT law.
//
//  1. ONE LAW: after the overlay, the only neutron stars in a galaxy are the
//     run's gates -- the generator's rolled 2% is gone, and a galaxy with no
//     gates carries no neutron at all.
//  2. THE HOME GATE: exactly one, in the starting galaxy, never the core and
//     never the system you start in.
//  3. SUBSTITUTION IS STABLE: a rolled-neutron node that is not a gate takes
//     the same replacement class on every re-bind (the overlay is idempotent,
//     so re-entering a galaxy never reshuffles its map).
//  4. THE SPAWN ROLL: deterministic per (galaxy, traversal count) so a run
//     replays identically; never lands on the core, the arrived system, or a
//     system already holding a gate.
//  5. THE DANGER FIELD FOLLOWS: galaxyField reads regional influence straight
//     off the overlaid nodes, so its neutron band tracks the real gates.
// ═══════════════════════════════════════════════════════════════════════
import { generateGalaxy } from '../../src/space/map/galaxyGen.js';
import { galaxyDanger } from '../../src/space/map/galaxyField.js';
import {
  createGateState,
  gateKey,
  gateKindAt,
  isGate,
  pickHomeGate,
  rollFieldGate,
  applyGateOverlay,
  substituteClass,
  NEUTRON_CLASS,
  FIELD_GATE_CHANCE,
} from '../../src/space/neutronGates.js';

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

const neutronsIn = (g) => g.nodes.filter((n) => n.starClass === NEUTRON_CLASS);
const SEEDS = [1, 7, 42, 913, 20260719];

// ── 1. ONE LAW: no gates -> no neutrons anywhere ──────────────────────────
{
  let rolledTotal = 0;
  let leftTotal = 0;
  for (const s of SEEDS) {
    const raw = generateGalaxy(s >>> 0, null);
    rolledTotal += neutronsIn(raw).length;
    const overlaid = applyGateOverlay(generateGalaxy(s >>> 0, null), s >>> 0, createGateState());
    leftTotal += neutronsIn(overlaid).length;
  }
  assert(rolledTotal > 0, 'the generator does roll neutrons (the law has something to suppress)', `${rolledTotal}`);
  assert(leftTotal === 0, 'gateless galaxies carry ZERO neutron stars after the overlay', `${leftTotal}`);
}

// ── 2. THE HOME GATE: exactly one, never the core, never the start ────────
{
  for (const s of SEEDS) {
    const nodes = generateGalaxy(s >>> 0, null).nodes;
    const start = nodes[Math.floor(nodes.length * 0.7)].systemSeed >>> 0;
    const home = pickHomeGate(nodes, start);
    assert(home != null, `home gate picked (seed ${s})`);
    assert(home !== start, `home gate is never the start system (seed ${s})`);
    assert(home !== (nodes[0].systemSeed >>> 0), `home gate is never the core (seed ${s})`);

    const gates = createGateState();
    gates.home = { galaxySeed: s >>> 0, systemSeed: home };
    const g = applyGateOverlay(generateGalaxy(s >>> 0, null), s >>> 0, gates);
    const neut = neutronsIn(g);
    assert(neut.length === 1, `the starting galaxy shows exactly ONE neutron (seed ${s})`, `${neut.length}`);
    assert(
      neut.length === 1 && (neut[0].systemSeed >>> 0) === home,
      `and it is the home gate (seed ${s})`
    );
    assert(gateKindAt(gates, s, home) === 'home', `gateKindAt names it home (seed ${s})`);
  }
}

// ── 3. SUBSTITUTION IS STABLE + IDEMPOTENT ────────────────────────────────
{
  const s = 7;
  const gates = createGateState();
  const nodes0 = generateGalaxy(s >>> 0, null).nodes;
  gates.home = { galaxySeed: s >>> 0, systemSeed: pickHomeGate(nodes0, nodes0[3].systemSeed >>> 0) };
  const a = applyGateOverlay(generateGalaxy(s >>> 0, null), s >>> 0, gates);
  const b = applyGateOverlay(generateGalaxy(s >>> 0, null), s >>> 0, gates);
  let diff = 0;
  for (let i = 0; i < a.nodes.length; i++) if (a.nodes[i].starClass !== b.nodes[i].starClass) diff++;
  assert(diff === 0, 're-binding the same galaxy yields identical classes', `${diff}`);

  // applying twice over the SAME object changes nothing further
  const c = applyGateOverlay(a, s >>> 0, gates);
  let diff2 = 0;
  for (let i = 0; i < a.nodes.length; i++) if (c.nodes[i].starClass !== b.nodes[i].starClass) diff2++;
  assert(diff2 === 0, 'the overlay is idempotent', `${diff2}`);
  assert(substituteClass(12345) === substituteClass(12345), 'substituteClass is pure');
  assert(substituteClass(12345) !== NEUTRON_CLASS, 'substituteClass never returns neutron');
}

// ── 4. THE SPAWN ROLL ─────────────────────────────────────────────────────
{
  const s = 42;
  const nodes = generateGalaxy(s >>> 0, null).nodes;
  const arrived = nodes[5].systemSeed >>> 0;

  // deterministic: the same run replays the same sequence
  const runA = createGateState();
  const runB = createGateState();
  const seqA = [];
  const seqB = [];
  for (let i = 0; i < 60; i++) {
    seqA.push(rollFieldGate(runA, s >>> 0, nodes, arrived));
    seqB.push(rollFieldGate(runB, s >>> 0, nodes, arrived));
  }
  assert(seqA.join(',') === seqB.join(','), 'the spawn sequence is deterministic per run');
  assert(runA.traversals === 60, 'every arrival counts as a traversal', `${runA.traversals}`);

  const hits = seqA.filter((x) => x != null).length;
  assert(hits > 0 && hits < 60, 'gates spawn sometimes, not always', `${hits}/60`);
  assert(
    Math.abs(hits / 60 - FIELD_GATE_CHANCE) < 0.18,
    'the hit rate sits near the configured chance',
    `${(hits / 60).toFixed(2)} vs ${FIELD_GATE_CHANCE}`
  );

  // never the core, never the arrived system, never a duplicate
  const core = nodes[0].systemSeed >>> 0;
  let bad = 0;
  const seen = new Set();
  for (const seed of seqA) {
    if (seed == null) continue;
    if (seed === core || seed === arrived || seen.has(seed)) bad++;
    seen.add(seed);
  }
  assert(bad === 0, 'a spawned gate is never the core, the arrived system, or a duplicate', `${bad}`);
  for (const seed of seen) assert(gateKindAt(runA, s, seed) === 'field', 'spawned gates read as field');
  assert(!isGate(runA, s >>> 0, core), 'the core is never a gate');
  assert(gateKey(3, 4) === '3:4', 'gateKey is stable');
}

// ── 5. THE DANGER FIELD FOLLOWS THE REAL GATES ────────────────────────────
{
  const s = 913;
  const gates = createGateState();
  const bare = applyGateOverlay(generateGalaxy(s >>> 0, null), s >>> 0, gates);
  const nodes = bare.nodes;
  const target = nodes[Math.floor(nodes.length / 2)];
  const before = galaxyDanger(target.x, target.y, bare);

  gates.field.push(gateKey(s >>> 0, target.systemSeed >>> 0));
  const withGate = applyGateOverlay(generateGalaxy(s >>> 0, null), s >>> 0, gates);
  const after = galaxyDanger(target.x, target.y, withGate);

  assert(neutronsIn(withGate).length === 1, 'the field gate is the galaxy\'s only neutron');
  assert(after > before, 'a gate raises the regional danger at its own node', `${before.toFixed(3)} -> ${after.toFixed(3)}`);
}

console.log(`\nneutron-gates: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
