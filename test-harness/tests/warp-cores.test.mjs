// ═══════════════════════════════════════════════════════════════════════
// Warp cores (Mac 2026-07-19): the cost of lateral travel, built to the
// model [[Warp & Travel]] locked in 2026-06-20 and never wired.
//
//  1. THE PURSE: cores are counted off ship.cargo, across split stacks.
//  2. ALL OR NOTHING: a short purse changes nothing at all -- no partial
//     charge can ever leave the ship half-paid.
//  3. THE HOP IS THE UNIT: a route is charged per leg, so a purse that
//     cannot cover the whole route carries you as far as it reaches.
//  4. STACK HYGIENE: a spent stack is removed, never left at qty 0.
//  5. THE START: a new game can afford its first jumps (the locked ~3).
//  6. FREE JUMPS: the black-hole descent and the gate warp cost nothing (Mac).
// ═══════════════════════════════════════════════════════════════════════
import { createGameState } from '../../src/game/gameState.js';
import {
  coresHeld,
  canAffordWarp,
  spendCores,
  WARP_CORE_ID,
  CORES_PER_HOP,
} from '../../src/space/warpCores.js';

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

const shipWith = (cargo) => ({ ship: { cargo } });

// ── 1. THE PURSE ──────────────────────────────────────────────────────────
{
  assert(coresHeld(null) === 0, 'no game, no cores');
  assert(coresHeld({}) === 0, 'no ship, no cores');
  assert(coresHeld(shipWith([])) === 0, 'empty cargo, no cores');
  assert(coresHeld(shipWith([{ id: 'glint', qty: 40 }])) === 0, 'other cargo is not cores');
  assert(coresHeld(shipWith([{ id: WARP_CORE_ID, qty: 5 }])) === 5, 'a single stack counts');
  assert(
    coresHeld(
      shipWith([
        { id: WARP_CORE_ID, qty: 2 },
        { id: 'glint', qty: 9 },
        { id: WARP_CORE_ID, qty: 3 },
      ])
    ) === 5,
    'split stacks are summed'
  );
}

// ── 2. ALL OR NOTHING ─────────────────────────────────────────────────────
{
  const g = shipWith([{ id: WARP_CORE_ID, qty: 1 }]);
  assert(!canAffordWarp(g, 2), 'a short purse cannot afford the jump');
  assert(spendCores(g, 2) === false, 'and the spend refuses');
  assert(coresHeld(g) === 1, 'refusing changes NOTHING (no half-charge)', `${coresHeld(g)}`);

  const empty = shipWith([]);
  assert(spendCores(empty) === false, 'an empty purse refuses');
  assert(spendCores(g, 0) === true, 'a free jump always succeeds');
  assert(coresHeld(g) === 1, 'and a free jump costs nothing');
}

// ── 3. THE HOP IS THE UNIT ────────────────────────────────────────────────
{
  const g = shipWith([{ id: WARP_CORE_ID, qty: 3 }]);
  let hops = 0;
  while (spendCores(g, CORES_PER_HOP)) hops++;
  assert(hops === 3, 'three cores buy exactly three hops', `${hops}`);
  assert(coresHeld(g) === 0, 'and the purse ends empty');
  assert(CORES_PER_HOP === 1, 'the locked MVP is flat 1 per hop');
}

// ── 4. STACK HYGIENE ──────────────────────────────────────────────────────
{
  const cargo = [
    { id: WARP_CORE_ID, qty: 1 },
    { id: 'glint', qty: 7 },
    { id: WARP_CORE_ID, qty: 1 },
  ];
  const g = shipWith(cargo);
  assert(spendCores(g, 2) === true, 'a spend can drain across stacks');
  assert(coresHeld(g) === 0, 'the purse is empty');
  assert(
    cargo.every((s) => s.id !== WARP_CORE_ID),
    'emptied core stacks are removed, never left at qty 0'
  );
  assert(
    cargo.length === 1 && cargo[0].id === 'glint' && cargo[0].qty === 7,
    'unrelated cargo is untouched'
  );
}

// ── 5. THE START ──────────────────────────────────────────────────────────
{
  const g = createGameState(1234);
  const held = coresHeld(g);
  assert(held >= 3, 'a new game starts with the locked stash', `${held}`);
  assert(canAffordWarp(g), 'so the first jump is affordable');
}

// ── 6. THE FREE JUMPS ─────────────────────────────────────────────────────
{
  // A broke ship must still be able to fall through a black hole and to take
  // the rope home: neither route consults the purse at all.
  const broke = shipWith([]);
  assert(coresHeld(broke) === 0, 'the ship is broke');
  assert(spendCores(broke, 0) === true, 'a zero-cost jump succeeds on an empty purse');
}

console.log(`\nwarp-cores: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
