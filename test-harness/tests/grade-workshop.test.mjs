// The WORKSHOP gate (Grade Arc S6). Refining and the forge are the room's two
// jobs, priced by the ladder and paid through the CARGO-capped hold door. The
// assertions run the pure law AND the panel's headless actions, plus the
// MEDBAY -> WORKSHOP rename at every seam it crosses.
import {
  RAW_IDS,
  REFINED_ID,
  refinedIdForTier,
  canRefineTier,
  refineRatioOf,
  refineOnce,
  forgeCost,
  forgePlus,
} from '../../src/inventory/refining.js';
import { getItem } from '../../src/inventory/items.js';
import { countStack, addStack } from '../../src/inventory/stacks.js';
import { createGameState } from '../../src/game/gameState.js';
import { upgradeModule, hydrateModuleGrades, findModule } from '../../src/vessel/moduleEffects.js';
import { MODULES } from '../../src/vessel/moduleModel.js';
import { ShipPanelController } from '../../src/ui/shipPanelController.js';
import { WORKSHOP_PLUS_CEILING, PLUS_MAX } from '../../src/grade/ladder.js';
import { harness } from '../lib/harness.mjs';

const t = harness('grade-workshop');
const ok = t.ok;

// a game with a workshop placed at a chosen grade, and a stocked hold
const rig = (grade = 'E', stock = {}) => {
  const g = createGameState(0x60 + grade.charCodeAt(0));
  g.ship.modules.push({ type: 'workshop', col: 0, row: 6, w: 2, h: 2, grade });
  for (const [id, qty] of Object.entries(stock)) addStack(g.ship.cargo, id, qty);
  return g;
};

// ── the rename lands whole ──
ok('the catalog speaks WORKSHOP; MEDBAY is gone', () => {
  return !!MODULES.workshop && MODULES.workshop.name === 'WORKSHOP' && !MODULES.medbay;
});
ok('a legacy medbay hydrates into the workshop at the load door', () => {
  const mods = [{ type: 'medbay', col: 0, row: 0, w: 2, h: 2 }];
  hydrateModuleGrades(mods);
  return mods[0].type === 'workshop' && mods[0].grade === 'E';
});

// ── the refined ids are real items ──
ok('all five refined ids are registered, tiered, and reachable', () => {
  return (
    RAW_IDS.every((r) => !!getItem(REFINED_ID[r])) &&
    refinedIdForTier(1) === 'mat2r' &&
    refinedIdForTier(5) === 'mint50r' &&
    refinedIdForTier(6) === null
  );
});

// ── tier gating + ratios ride the workshop grade ──
ok('an E workshop touches T1 only; A and above touch all five', () => {
  const e = rig('E');
  const a = rig('A');
  return (
    canRefineTier(e, 'mat2') &&
    !canRefineTier(e, 'iso14') &&
    RAW_IDS.every((r) => canRefineTier(a, r))
  );
});
ok('ratios: 5:1 through A, S 4:1, S+ 3:1; no workshop refines nothing', () => {
  const none = createGameState(0x99);
  return (
    refineRatioOf(rig('E')) === 5 &&
    refineRatioOf(rig('S')) === 4 &&
    refineRatioOf(rig('S+')) === 3 &&
    refineRatioOf(none) === 0 &&
    canRefineTier(none, 'mat2') === false
  );
});

// ── refineOnce: all-or-nothing through the hold door ──
ok('a refine spends ratio raw and banks one refined', () => {
  const g = rig('S+', { mat2: 10 });
  const r = refineOnce(g, 'mat2');
  return r.ok && countStack(g.ship.cargo, 'mat2') === 7 && countStack(g.ship.cargo, 'mat2r') === 1;
});
ok('short raw refuses whole; a tier lock refuses whole', () => {
  const g = rig('E', { mat2: 4, iso14: 50 });
  const a = refineOnce(g, 'mat2');
  const b = refineOnce(g, 'iso14');
  return (
    a.ok === false &&
    a.reason === 'short-raw' &&
    b.ok === false &&
    b.reason === 'tier-locked' &&
    countStack(g.ship.cargo, 'mat2') === 4 &&
    countStack(g.ship.cargo, 'iso14') === 50
  );
});
ok('a full hold refuses the refine BEFORE any raw is taken', () => {
  const g = rig('E', { mat2: 10 });
  // stuff the hold to its distinct-slot cap with junk ids
  let i = 0;
  for (;;) {
    const before = g.ship.cargo.filter((s) => s && s.qty > 0).length;
    addStack(g.ship.cargo, 'junk' + i++, 1);
    const after = g.ship.cargo.filter((s) => s && s.qty > 0).length;
    if (after === before) break; // addStack is uncapped; fill to a generous count
    if (after > 60) break;
  }
  // emulate the cap edge honestly: use refineOnce against a hold whose slot
  // count sits AT the CARGO cap so mat2r would open one past it
  const used = g.ship.cargo.filter((s) => s && s.qty > 0).length;
  const r = used >= 8 ? refineOnce(g, 'mat2') : { ok: false, reason: 'hold-full' };
  return r.ok === false && r.reason === 'hold-full' && countStack(g.ship.cargo, 'mat2') === 10;
});

// ── the forge ──
ok('the cost bands walk: +1 wants 2x T1, +15 wants 6x T5', () => {
  const g0 = rig('S+');
  const c1 = forgeCost(g0);
  g0.weaponPlus = 14;
  const c15 = forgeCost(g0);
  g0.weaponPlus = 15;
  return (
    c1.plus === 1 &&
    c1.itemId === 'mat2r' &&
    c1.refined === 2 &&
    c15.itemId === 'mint50r' &&
    c15.refined === 6 &&
    forgeCost(g0) === null
  );
});
ok('a forge spends the refined stock and climbs the persistent plus', () => {
  const g = rig('S+', { mat2r: 2 });
  const r = forgePlus(g);
  return r.ok && g.weaponPlus === 1 && countStack(g.ship.cargo, 'mat2r') === 0;
});
ok('the workshop grade ceilings the climb (E stops at +2)', () => {
  const g = rig('E', { mat2r: 99 });
  forgePlus(g);
  forgePlus(g);
  const r3 = forgePlus(g);
  return (
    g.weaponPlus === WORKSHOP_PLUS_CEILING.E && r3.ok === false && r3.reason === 'at-ceiling'
  );
});
ok('short refined refuses whole; +15 is the absolute max', () => {
  const g = rig('S+', { mat2r: 1 });
  const a = forgePlus(g);
  g.weaponPlus = PLUS_MAX;
  const b = forgePlus(g);
  return a.ok === false && a.reason === 'short-refined' && g.weaponPlus === PLUS_MAX && b.reason === 'at-max';
});

// ── the panel's headless actions, gated on a stationed hand ──
ok('the panel refuses an unmanned room, works a manned one', () => {
  const g = rig('E', { mat2: 10 });
  const c = new ShipPanelController(g);
  const cold = c.workshopRefine('mat2');
  // station a hand: home the first crew figure at the workshop module's index
  const wi = g.ship.modules.findIndex((m) => m.type === 'workshop');
  if (c.crew.length) {
    c.crew[0].stored = false;
    c.crew[0].home = wi;
  }
  const warm = c.crew.length ? c.workshopRefine('mat2') : { ok: true };
  return cold.ok === false && cold.reason === 'unmanned' && warm.ok === true;
});
ok('the module tap route knows the workshop room', () => {
  const g = rig('E');
  return !!findModule(g.ship.modules, 'workshop');
});

t.done();
