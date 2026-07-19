// NEUTRON GATES — the return-valve network (Mac, 2026-07-19).
//
// Neutron systems are NOT terrain. They are the run's gate network, and this
// module is the ONE source of truth for where they are:
//
//   - The STARTING galaxy holds exactly ONE gate: HOME.
//   - Field gates SPAWN as you traverse — a chance rolled on each system you
//     reach — and they bring you home.
//   - Entering home returns you to the field gate you last warped from.
//
// The generator's rolled 2% neutron class is suppressed here at the overlay,
// so placement has one source of truth and the map, the danger field, and the
// gameplay can never disagree about where a gate is. The galaxy generator
// itself stays pure and deterministic (its suite is unaffected): this rewrites
// the class on the bound galaxy's nodes, and `galaxyField` picks the regional
// influence straight off those same nodes, so the danger band follows the real
// gates for free.
//
// Canon this fulfils: [[Universe Objects]] named the neutron system's
// RETURN-VALVE role ahead of the build ("orbit it -> warp home"); the startup
// spawn and the black-hole descent already refuse to place you inside one.
import { makeRng } from './rng.js';
import { childSeed } from './map/cosmosSeeds.js';
import { pickStarClass } from './systemGenerator.js';

export const NEUTRON_CLASS = 'neutron_star';

/** Chance that reaching a system spawns a field gate somewhere in the galaxy. */
export const FIELD_GATE_CHANCE = 0.18;
/** A field gate never lands inside this radius fraction of the galaxy's core. */
export const FIELD_GATE_MIN_R = 0.25;

/** @typedef {{ galaxySeed: number, systemSeed: number }} GateRef */

/**
 * The run-state block. Lives on `game.gates`; `home` + `origin` are set once
 * the start location is picked (startRuntime), `field` grows as you traverse.
 * @returns {{ home: GateRef|null, origin: object|null, field: string[], lastWarp: object|null, traversals: number }}
 */
export function createGateState() {
  return {
    home: null, // the ONE gate in the starting galaxy
    origin: null, // the system you started in — where a field gate returns you
    field: [], // gate keys spawned by traversal
    lastWarp: null, // the location the home gate returns you to (a full CosmosLocation)
    traversals: 0, // systems reached — drives the spawn roll's seed
  };
}

/** Stable key for a system. @returns {string} */
export function gateKey(galaxySeed, systemSeed) {
  return `${galaxySeed >>> 0}:${systemSeed >>> 0}`;
}

/**
 * Is this system a gate, and which kind?
 * @param {object|null} gates  run state (`game.gates`)
 * @returns {'home'|'field'|null}
 */
export function gateKindAt(gates, galaxySeed, systemSeed) {
  if (!gates || galaxySeed == null || systemSeed == null) return null;
  const g = gates.home;
  if (g && g.galaxySeed >>> 0 === galaxySeed >>> 0 && g.systemSeed >>> 0 === systemSeed >>> 0) {
    return 'home';
  }
  return gates.field.includes(gateKey(galaxySeed, systemSeed)) ? 'field' : null;
}

/** Convenience: is this system a gate at all (either kind)? */
export function isGate(gates, galaxySeed, systemSeed) {
  return gateKindAt(gates, galaxySeed, systemSeed) !== null;
}

/**
 * Pick the starting galaxy's ONE home gate. Placed where the generator would
 * naturally have put a neutron — the rolled-neutron node nearest the start
 * system — so the map reads honestly; if the galaxy rolled none (3 in 60
 * sampled galaxies roll zero), the nearest node outside the core radius takes
 * the role. Never the core (node 0), never the start system itself.
 * @param {Array<{x:number,y:number,systemSeed:number,starClass:string}>} nodes
 * @param {number} startSystemSeed
 * @returns {number|null} the chosen node's systemSeed
 */
export function pickHomeGate(nodes, startSystemSeed) {
  if (!nodes || nodes.length < 2) return null;
  const start = nodes.find((n) => n.systemSeed >>> 0 === startSystemSeed >>> 0) || nodes[0];
  let maxR = 0;
  for (const n of nodes) maxR = Math.max(maxR, Math.hypot(n.x, n.y));
  const minR = maxR * FIELD_GATE_MIN_R;
  let best = null;
  let bestD = Infinity;
  let fallback = null;
  let fallbackD = Infinity;
  for (let i = 1; i < nodes.length; i++) {
    // from 1: node 0 is the core
    const n = nodes[i];
    if (n.systemSeed >>> 0 === start.systemSeed >>> 0) continue;
    const d = Math.hypot(n.x - start.x, n.y - start.y);
    if (n.starClass === NEUTRON_CLASS && d < bestD) {
      bestD = d;
      best = n;
    }
    if (Math.hypot(n.x, n.y) >= minR && d < fallbackD) {
      fallbackD = d;
      fallback = n;
    }
  }
  const pick = best || fallback;
  return pick ? pick.systemSeed >>> 0 : null;
}

/**
 * Roll a field gate on arriving at a system. Deterministic per (galaxy,
 * traversal count), so a run replays identically; the count is bumped whether
 * or not the roll lands, which is what makes the sequence reproducible.
 *
 * Mutates `gates` (adds a key, bumps `traversals`) and returns the new gate's
 * systemSeed, or null when the roll misses or the galaxy has no room.
 * @param {object} gates
 * @param {number} galaxySeed
 * @param {Array<{x:number,y:number,systemSeed:number}>} nodes
 * @param {number} arrivedSystemSeed  never the gate (you would be standing in it)
 * @returns {number|null}
 */
export function rollFieldGate(gates, galaxySeed, nodes, arrivedSystemSeed) {
  if (!gates || !nodes || nodes.length < 3) return null;
  const n = gates.traversals >>> 0;
  gates.traversals = n + 1;
  const rng = makeRng(childSeed(galaxySeed >>> 0, 0x9a7e ^ n));
  if (rng() >= FIELD_GATE_CHANCE) return null;
  let maxR = 0;
  for (const nd of nodes) maxR = Math.max(maxR, Math.hypot(nd.x, nd.y));
  const minR = maxR * FIELD_GATE_MIN_R;
  const open = [];
  for (let i = 1; i < nodes.length; i++) {
    // from 1: never the core
    const nd = nodes[i];
    const seed = nd.systemSeed >>> 0;
    if (seed === arrivedSystemSeed >>> 0) continue;
    if (Math.hypot(nd.x, nd.y) < minR) continue;
    if (isGate(gates, galaxySeed, seed)) continue;
    open.push(seed);
  }
  if (!open.length) return null;
  const pick = open[Math.floor(rng() * open.length)];
  gates.field.push(gateKey(galaxySeed, pick));
  return pick;
}

/**
 * Where does entering this gate send you, and what does the trip record?
 *
 * The network is a two-ended rope, and each end does the opposite job:
 *   - a FIELD gate returns you to the system you started in, and bookmarks
 *     the gate you left from so you can come back to exactly here;
 *   - the HOME gate resumes that bookmark, putting you back at the gate in
 *     the deep. With no bookmark yet it is inert — there is nowhere to
 *     resume, so the action simply is not offered.
 *
 * Pure: it reads run state and returns the move, it never applies it.
 * @param {object|null} gates
 * @param {'home'|'field'|null} kind
 * @param {object|null} here  the location of the gate being entered
 * @returns {{to: object, bookmark: object|null}|null} null when there is no trip
 */
export function resolveGateWarp(gates, kind, here) {
  if (!gates || !kind) return null;
  if (kind === 'field') {
    if (!gates.origin) return null;
    return { to: gates.origin, bookmark: here || null };
  }
  if (!gates.lastWarp) return null; // home with no bookmark: inert
  return { to: gates.lastWarp, bookmark: null };
}

/**
 * Rewrite a bound galaxy's node classes so the ONLY neutron stars are the run's
 * gates. Nodes the generator rolled neutron but that are not gates re-roll to a
 * deterministic non-neutron class (from their own seed, so the substitute is
 * stable across every re-bind of the same galaxy).
 *
 * Idempotent: re-applying over an already-overlaid galaxy is a no-op, because
 * the substitute is a pure function of the node's seed.
 *
 * Typed as a PASSTHROUGH (the generic G): it hands back exactly the galaxy it
 * was given, so binding through it never narrows the caller's view of the
 * object (the nodes still carry x / y, the galaxy still carries adj).
 * @template {{nodes: Array<{systemSeed:number, starClass:string}>}} G
 * @param {G|null} galaxy
 * @param {number} galaxySeed
 * @param {object|null} gates
 * @returns {G|null}
 */
export function applyGateOverlay(galaxy, galaxySeed, gates) {
  if (!galaxy || !galaxy.nodes) return galaxy;
  for (const n of galaxy.nodes) {
    const gate = isGate(gates, galaxySeed, n.systemSeed);
    if (gate) {
      n.starClass = NEUTRON_CLASS;
    } else if (n.starClass === NEUTRON_CLASS) {
      n.starClass = substituteClass(n.systemSeed >>> 0);
    }
  }
  return galaxy;
}

/**
 * A stable non-neutron class for a node the generator rolled neutron. Re-rolls
 * off a salted seed and takes the first non-neutron draw (the weights make that
 * the first draw 98% of the time); the bounded loop can never hang.
 * @param {number} systemSeed
 * @returns {string}
 */
export function substituteClass(systemSeed) {
  for (let i = 0; i < 8; i++) {
    const c = pickStarClass(makeRng(childSeed(systemSeed >>> 0, 0x5b0 ^ i)));
    if (c !== NEUTRON_CLASS) return c;
  }
  return 'yellow_dwarf';
}
