// The morph roster. Run: node test-harness/tests/morph-roster.test.mjs
//
// Mac, 2026-07-20: two slots to start, and claiming past that warns the player because
// it costs them the morph they are driving.
//
// The assertion that matters most is the one about NOT being able to claim silently. A
// full roster does not block the claim -- it prices it -- and the price is a machine the
// player may have spent a run acquiring. Losing that without an explicit confirmation is
// the kind of fault that is unrecoverable for the player and invisible in a test that
// only checks the happy path.
import {
  HANGAR_BASE_SLOTS,
  createRoster,
  equippedSpec,
  claimOutcome,
  claim,
  equip,
  loseMorph,
} from '../../src/game/morphRoster.js';
import { hangarSlotsFor } from '../../src/vessel/moduleEffects.js';
import { harness } from '../lib/harness.mjs';

const t = harness('morph-roster');
const ok = t.ok;

const A = { id: 'A' };
const B = { id: 'B' };
const C = { id: 'C' };
const D = { id: 'D' };

// ── capacity ───────────────────────────────────────────────────────────────
// ONE slot now (Mac 2026-07-23), and the starter occupies it, so a fresh run is FULL and the
// first field swap is priced. Capacity is what the hangar module buys.
ok('a run starts with one slot', () => HANGAR_BASE_SLOTS === 1 && hangarSlotsFor([]) === 1);
ok('a seeded roster starts full, equipped, and holding the starter', () => {
  const starter = { seed: 0, name: 'MORPHER' };
  const r = createRoster(starter);
  return (
    r.slots.length === 1 &&
    r.equipped === 0 &&
    equippedSpec(r) === starter &&
    r.slots.length === hangarSlotsFor([])
  );
});
ok('an unseeded roster is still the old empty one', () => {
  const r = createRoster();
  return r.slots.length === 0 && r.equipped === -1 && equippedSpec(r) === null;
});
// relative to the base, not to a copy of it: the base is a dial Mac moves, and a gate that
// hardcodes today's number goes red on a retune that broke nothing
ok(
  'the hangar upgrade adds a slot per level',
  // Re-anchored (Vestige Retirement Arc S3): capacity climbs by GRADE now, not
  // by a count of installed hangars -- E grants nothing, C is the second slot.
  () =>
    hangarSlotsFor([{ type: 'hangar', grade: 'E' }]) === HANGAR_BASE_SLOTS &&
    hangarSlotsFor([{ type: 'hangar', grade: 'C' }]) === HANGAR_BASE_SLOTS + 1,
);
ok(
  'a negative or junk level cannot shrink below the base',
  () => hangarSlotsFor(null) === HANGAR_BASE_SLOTS,
);

// ── filling the first two ──────────────────────────────────────────────────
ok('an empty roster has nothing equipped', () => {
  const r = createRoster();
  return equippedSpec(r) === null && r.slots.length === 0;
});

ok('the first two claims need no confirmation', () => {
  const r = createRoster();
  if (claimOutcome(r, 2).needsConfirm) return false;
  claim(r, A, 2);
  if (claimOutcome(r, 2).needsConfirm) return false;
  claim(r, B, 2);
  return r.slots.length === 2;
});

ok('a claimed morph becomes the one you are driving', () => {
  const r = createRoster();
  claim(r, A, 2);
  return equippedSpec(r) === A;
});

// ── the third ──────────────────────────────────────────────────────────────
ok('the third claim asks for confirmation', () => {
  const r = createRoster();
  claim(r, A, 2);
  claim(r, B, 2);
  const o = claimOutcome(r, 2);
  return o.needsConfirm === true && o.reason === 'replaces-equipped';
});

ok('it names the machine that would be left behind', () => {
  const r = createRoster();
  claim(r, A, 2);
  claim(r, B, 2); // B is equipped
  return claimOutcome(r, 2).forfeits === B;
});

// THE ONE THAT MATTERS. An unconfirmed claim on a full roster must change nothing at
// all -- not the slots, not the equipped index, not by a partial write.
ok('an unconfirmed claim on a full roster is refused and changes nothing', () => {
  const r = createRoster();
  claim(r, A, 2);
  claim(r, B, 2);
  const before = JSON.stringify(r);
  const res = claim(r, C, 2); // confirmed omitted
  return res.ok === false && res.reason === 'needs-confirm' && JSON.stringify(r) === before;
});

ok('a confirmed claim takes the equipped slot and reports the loss', () => {
  const r = createRoster();
  claim(r, A, 2);
  claim(r, B, 2);
  const res = claim(r, C, 2, true);
  return (
    res.ok === true &&
    res.forfeited === B &&
    r.slots.length === 2 &&
    equippedSpec(r) === C &&
    r.slots.includes(A)
  );
});

// The hangar is safe. Only the machine in the field is at risk, which is the whole
// reason the equipped one is what gets evicted.
ok('the stored morph is never the one lost', () => {
  const r = createRoster();
  claim(r, A, 2);
  claim(r, B, 2);
  claim(r, C, 2, true);
  claim(r, D, 2, true);
  return r.slots.includes(A) && !r.slots.includes(B) && !r.slots.includes(C);
});

ok('a bigger hangar defers the confirmation', () => {
  const r = createRoster();
  claim(r, A, 3);
  claim(r, B, 3);
  if (claimOutcome(r, 3).needsConfirm) return false;
  claim(r, C, 3);
  return r.slots.length === 3 && claimOutcome(r, 3).needsConfirm === true;
});

// ── edges ──────────────────────────────────────────────────────────────────
ok('claiming nothing is refused', () => claim(createRoster(), null, 2).ok === false);

ok('a full roster with nothing equipped cannot resolve a claim', () => {
  const r = createRoster();
  claim(r, A, 2);
  claim(r, B, 2);
  r.equipped = -1; // on foot, hangar full
  const o = claimOutcome(r, 2);
  return o.reason === 'no-room' && claim(r, C, 2, true).ok === false;
});

ok('equip moves the active morph and rejects a bad index', () => {
  const r = createRoster();
  claim(r, A, 2);
  claim(r, B, 2);
  return equip(r, 0) && equippedSpec(r) === A && !equip(r, 9) && !equip(r, -1);
});

// Losing a morph must not leave the equipped index pointing at the wrong machine, which
// would silently swap what the player is driving.
ok('losing a morph keeps the equipped index honest', () => {
  const r = createRoster();
  claim(r, A, 3);
  claim(r, B, 3);
  claim(r, C, 3); // C equipped at index 2
  loseMorph(r, 0); // drop A; B and C shift down
  return equippedSpec(r) === C && r.slots.length === 2;
});

ok('losing the equipped morph falls back to a real slot', () => {
  const r = createRoster();
  claim(r, A, 2);
  claim(r, B, 2); // B equipped
  loseMorph(r, 1);
  return equippedSpec(r) === A;
});

ok('losing the last morph leaves nothing equipped, not a dangling index', () => {
  const r = createRoster();
  claim(r, A, 2);
  loseMorph(r, 0);
  return r.slots.length === 0 && r.equipped === -1 && equippedSpec(r) === null;
});

t.done();
