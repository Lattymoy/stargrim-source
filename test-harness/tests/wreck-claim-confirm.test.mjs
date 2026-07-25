// THE FULL-ROSTER CLAIM CONFIRMATION, end to end through the real scene.
//
// This suite exists because of a live blocker. `claimOutcome` has always priced a full roster
// rather than blocking it -- needsConfirm + the machine you would forfeit -- and `claim()`
// refuses without `confirmed`, deliberately, so a morph can never be evicted by accident. But
// the confirmation itself was never built: `_confirmWreckClaim` sat uncalled and ledgered as
// "designed-pending", and `_wreckConfirm` was set, played a sound, and was never drawn. That
// was survivable while a run began with two slots and an EMPTY roster, because the first two
// claims took the free-slot branch and nobody reached the wall. The moment the starter became
// a real spec in the only slot (2026-07-23), a fresh run was FULL and the very first wreck
// could not be claimed at all.
//
// So the assertions drive the REAL scene against the REAL game constructor, per the lesson
// this session wrote into [[Gate Laws]]: an assertion that builds its own subject proves the
// constructor, not the system.
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { SurfaceScene } from '../../src/space/surfaceScene.js';
import { createGameState } from '../../src/game/gameState.js';
import { claimOutcome, equippedSpec } from '../../src/game/morphRoster.js';
import { hangarSlotsFor } from '../../src/vessel/moduleEffects.js';
import { addStack } from '../../src/inventory/stacks.js';
import { startingShip } from '../../src/vessel/moduleModel.js';
import { wrecksNear, WRECK_CELL } from '../../src/space/wreckSites.js';
import { starterSpec } from '../../src/morph/morphgen.js';
import { ShipPanelController } from '../../src/ui/shipPanelController.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import {
  forfeitMorphWreck,
  launchMorphDeparture,
  resetMorphState,
  setPlayerMorph,
  forceDismount,
  flightDebug,
  getPlayerMorph,
} from '../../src/space/surfaceWorld.js';

const t = harness('wreck-claim-confirm');

const freshSite = (key) => {
  const start = flightDebug();
  return { key, state: 'FUNCTIONAL', form: 'buggy', x: start.x + 3, y: start.y + 4, heading: 0.5 };
};

// ── the blocker, stated as a fact rather than a memory ────────────────────────────────────
t.ok('a fresh run is a FULL roster, so the first claim is priced', () => {
  const g = createGameState(0x1234);
  const cap = hangarSlotsFor(g.ship.modules); // the grade seam (S5): hangarless = 1
  const out = claimOutcome(g.morphs, cap);
  return (
    out.needsConfirm &&
    out.reason === 'replaces-equipped' &&
    out.forfeits === equippedSpec(g.morphs)
  );
});

// ── the confirmation exists, is reachable, and completes the claim ────────────────────────
t.ok('arming the confirmation stages the forfeit and takes the frame', () => {
  const sc = new SurfaceScene();
  const g = createGameState(0x1234);
  const lost = equippedSpec(g.morphs);
  sc._menuOpen = true;
  sc._joy = { x: 0.8, y: -0.4 };
  sc._openWreckConfirm(freshSite(910001), generateMorphSpec(0xbeef), lost, 1);
  return (
    !!sc._wreckConfirm &&
    sc._wreckConfirm.forfeits === lost &&
    // the modal owns the frame: menu closed, stick dropped, the other modal not left standing
    sc._menuOpen === false &&
    sc._joy.x === 0 &&
    sc._joy.y === 0 &&
    sc._exitConfirm === false
  );
});

t.ok('CONFIRM completes the claim: the found machine is taken and the old one forfeited', () => {
  resetMorphState();
  setPlayerMorph(null);
  forceDismount();
  const sc = new SurfaceScene();
  const g = createGameState(0x1234);
  sc._game = g;
  const lost = equippedSpec(g.morphs);
  const found = generateMorphSpec(0xbeef);
  sc._openWreckConfirm(freshSite(910002), found, lost, 1);
  sc._confirmWreckClaim();
  return (
    sc._wreckConfirm === null && // the modal closes
    equippedSpec(g.morphs) === found && // the roster now holds the found machine
    g.morphs.slots.length === 1 && // in the ONE slot, not beside it
    !g.morphs.slots.includes(lost) && // and the forfeited machine is genuinely gone
    getPlayerMorph() === found // and it is the body being rendered
  );
});

t.ok('CANCEL leaves the roster and the driven machine untouched', () => {
  resetMorphState();
  setPlayerMorph(null);
  forceDismount();
  const sc = new SurfaceScene();
  const g = createGameState(0x1234);
  sc._game = g;
  const lost = equippedSpec(g.morphs);
  sc._openWreckConfirm(freshSite(910003), generateMorphSpec(0xbeef), lost, 1);
  sc._wreckConfirm = null; // what the cancel branch does
  return equippedSpec(g.morphs) === lost && g.morphs.slots.length === 1;
});

// ── it is actually drawn, and the tap actually routes ─────────────────────────────────────
// The staging existed for months and none of it reached the screen, so "the state is set" is
// exactly the thing this suite must not accept as proof.
const sceneSrc = stripCode(readFileSync('src/space/surfaceScene.js', 'utf8'));

t.ok(
  'the modal is RENDERED, not merely staged',
  () =>
    sceneSrc.includes('this._wreckRect = renderExitConfirm(') &&
    sceneSrc.includes('_wreckProg > 0.001'),
);

t.ok('its fade is driven every frame like the take-off modal', () =>
  sceneSrc.includes('const wtgt = this._wreckConfirm ? 1 : 0'),
);

t.ok(
  'a tap on CONFIRM reaches the claim, and anything else backs out',
  () => sceneSrc.includes('inRect(r.confirm)') && sceneSrc.includes('this._confirmWreckClaim()'),
);

t.ok(
  'the claim modal is consulted BEFORE the take-off modal, so neither swallows the other',
  () => {
    const w = sceneSrc.indexOf('if (this._wreckConfirm) {');
    const e = sceneSrc.indexOf('if (this._exitConfirm) {');
    return w > 0 && e > 0 && w < e;
  },
);

t.ok(
  'entering a surface clears any modal left armed by the last one',
  // SCOPED TO THE RESET BLOCK. The first cut asked whether the FILE contained
  // `this._wreckConfirm = null;` anywhere -- which _confirmWreckClaim also contains, so
  // deleting the reset left it green. Hollow for the same reason as the two logged in
  // [[Gate Laws]] today: it matched a string, not the place the string had to be.
  () => {
    const i = sceneSrc.indexOf('this._wasDowned = false;');
    if (i < 0) return false;
    const resetBlock = sceneSrc.slice(Math.max(0, i - 700), i);
    return (
      resetBlock.includes('this._wreckConfirm = null;') &&
      resetBlock.includes('this._wreckProg = 0;')
    );
  },
);

// ── THE SUBTITLE SURVIVES THE FADE ───────────────────────────────────────────────────────
// It was read off _wreckConfirm at DRAW time, and _confirmWreckClaim nulls that the instant
// CONFIRM is pressed -- so for the ~330ms the panel eases out, every dismissal swapped the
// forfeited machine's name for the generic fallback, in front of the player, every time.
t.ok('the forfeited name is captured at arm time and held through the fade-out', () => {
  const sc = new SurfaceScene();
  const g = createGameState(0x1234);
  const lost = equippedSpec(g.morphs);
  sc._openWreckConfirm(freshSite(910004), generateMorphSpec(0xbeef), lost, 1);
  const armed = sc._wreckLost;
  sc._wreckConfirm = null; // what CONFIRM does, while _wreckProg is still easing down
  return armed === 'LOSE ' + lost.name && sc._wreckLost === armed;
});

t.ok(
  'the render reads the held name, not the modal state it outlives',
  () =>
    sceneSrc.includes('subtitle: this._wreckLost') &&
    !sceneSrc.includes('this._wreckConfirm.forfeits;'),
);

// ── S3: THE HANGAR MODULE BUYS THE SLOTS ─────────────────────────────────────────────────
// ship.hangarLevel was read in one place and written NOWHERE, so capacity was permanently the
// base and the HANGAR in the module catalog bought nothing. Capacity now derives from the
// installed modules' GRADE (Grade Arc S5); the count model's last limb `hangarLevel` left
// with the Vestige Retirement Arc S3 sweep, so these legs read the live seam.
t.ok('a fresh vessel is COMMAND ALONE, and holds exactly the starter morph', () => {
  // Re-anchored (Module Unlock Arc, Mac): a run begins with COMMAND only --
  // every other module sits LOCKED in the palette until its first upgrade
  // buys it at E. The ship you fly is the ship you built.
  const g = createGameState(0x1234);
  return (
    g.ship.modules.map((m) => m.type).join(',') === 'command' &&
    g.ship.unlocks.command === 'E' &&
    Object.keys(g.ship.unlocks).length === 1 &&
    hangarSlotsFor(g.ship.modules) === 1
  );
});

t.ok('a C-GRADE hangar turns the priced first claim into a free-slot claim', () => {
  // Re-anchored (Grade Arc S5): capacity is the HANGAR's GRADE, and an E
  // hangar grants nothing over hangarless BY LAW -- the second slot arrives
  // at C. Install at the floor, climb the ladder, watch the claim go free.
  // Re-anchored (Module Unlock Arc): the climb is BOUGHT now, through the
  // panel's one upgrade door, and the placed module wears what the ledger buys.
  const g = createGameState(0x1234);
  addStack(g.ship.cargo, 'mat2', 999);
  const before = claimOutcome(g.morphs, hangarSlotsFor(g.ship.modules));
  const c = new ShipPanelController(g);
  c.upgradeType('hangar'); // unlock at E
  g.ship.modules.push({ type: 'hangar', col: 0, row: 0, w: 6, h: 6, grade: 'E' });
  const capE = hangarSlotsFor(g.ship.modules);
  c.upgradeType('hangar'); // E -> D
  c.upgradeType('hangar'); // D -> C
  const capC = hangarSlotsFor(g.ship.modules);
  const after = claimOutcome(g.morphs, capC);
  return before.needsConfirm === true && capE === 1 && capC === 2 && after.needsConfirm === false;
});

t.ok('the BUILD tab writes RUN STATE: a controller push lands on game.ship.modules', () => {
  const g = createGameState(0x1234);
  const c = new ShipPanelController(g);
  c.ship.push({ type: 'hangar', col: 6, row: 0, w: 6, h: 6 });
  return (
    g.ship.modules.filter((m) => m.type === 'hangar').length === 1 &&
    new ShipPanelController().ship.length === 0
  );
});

t.ok(
  'the scene derives capacity from the modules, not the phantom hangarLevel field',
  // Re-anchored 2026-07-24 (Grade Arc S5): capacity is the HANGAR's GRADE
  // curve through the one module seam -- the count model is retired.
  () => sceneSrc.includes('hangarSlotsFor(') && !sceneSrc.includes('.hangarLevel)'),
);

// ── S4b: THE MACHINE YOU LEAVE FLIES ITSELF OFF ──────────────────────────────────────────
// Free slot: the old morph is STORED, so it extracts itself -- flight form, off the surface,
// under its own power. Forfeit: it is LOST, and a machine you lost has no self to extract.
import('../../src/space/surfaceWorld.js').then(() => {});
t.ok('launching a departure captures the leaving machine; a null spec launches nothing', () => {
  resetMorphState();
  return (
    launchMorphDeparture(null) === false && launchMorphDeparture(generateMorphSpec(0xbeef)) === true
  );
});

t.ok('the FREE-SLOT path launches the departure and the FORFEIT path does not', () => {
  // the free-slot branch: capture-before-claim, launch-before-enter
  const free = sceneSrc.slice(sceneSrc.indexOf('const leaving = equippedSpec(roster);'));
  const launch = free.indexOf('launchMorphDeparture(leaving)');
  const enter = free.indexOf('enterFoundMorph(site, spec)');
  // the forfeit path: _confirmWreckClaim must not contain a launch at all
  const forfeit = sceneSrc.slice(
    sceneSrc.indexOf('_confirmWreckClaim() {'),
    sceneSrc.indexOf('}', sceneSrc.indexOf("wreckFloater(c.site, 'CLAIMED'")),
  );
  return launch > -1 && enter > -1 && launch < enter && !forfeit.includes('launchMorphDeparture');
});

t.ok('a surface reset strands no mid-climb machine', () => {
  const driveSrc = stripCode(readFileSync('src/space/surfaceDrive.js', 'utf8'));
  const i = driveSrc.indexOf('claimedSites.clear();');
  return i > -1 && driveSrc.slice(i, i + 200).includes('departures.length = 0;');
});

t.ok('the departure flies the exit ascent, not a curve of its own', () => {
  const worldSrc2 = stripCode(readFileSync('src/space/surfaceWorld.js', 'utf8'));
  const dep = worldSrc2.slice(worldSrc2.indexOf('for (let i = departures.length - 1'));
  return (
    dep.includes('d.t / EXIT_DUR') &&
    dep.includes('ARRIVAL_SPEED * ge') &&
    dep.includes('(ARRIVAL_ALT - 30) * ge')
  );
});

// THE STEP LIVES IN THE RENDER, ON dtReal. Its first home was updateMorph, below the on-foot
// early-return -- so a departure froze mid-air the moment the player stepped out of the new
// machine, and the playtest caught it standing still. The render pass runs whatever the
// player's state; the on-foot freeze class is what this assertion exists to keep dead.
t.ok('the departure steps in the render pass, never in updateMorph', () => {
  const worldSrc2 = stripCode(readFileSync('src/space/surfaceWorld.js', 'utf8'));
  const driveSrc = stripCode(readFileSync('src/space/surfaceDrive.js', 'utf8'));
  const inRender = worldSrc2.indexOf('function renderMorphDepartures()');
  const step = worldSrc2.indexOf('for (let i = departures.length - 1');
  return (
    inRender > -1 &&
    step > inRender &&
    worldSrc2.slice(inRender, step + 200).includes('V.dtReal') &&
    !driveSrc.includes('departures.length - 1')
  );
});

// ── THE FORFEITED MACHINE STAYS PUT (Mac: "like all the other wreckages") ────────────────
t.ok('a forfeit leaves a FUNCTIONAL wreck carrying the machine itself', () => {
  resetMorphState();
  const site = forfeitMorphWreck(starterSpec());
  const seen = wrecksNear(site.x, site.y, WRECK_CELL, 42, null, 2).filter((w) => w.dynamic);
  const ok =
    site.state === 'FUNCTIONAL' && !!site.spec && seen.length === 1 && seen[0].key === site.key;
  resetMorphState();
  return ok && forfeitMorphWreck(null) === false;
});

t.ok('a dynamic key is a string and cannot collide with the cell-hash key space', () => {
  resetMorphState();
  const site = forfeitMorphWreck(starterSpec());
  const ok = typeof site.key === 'string';
  resetMorphState();
  return ok;
});

t.ok('the CONFIRM path leaves the wreck before entering; the FREE path never does', () => {
  const confirm = sceneSrc.slice(
    sceneSrc.indexOf('_confirmWreckClaim() {'),
    sceneSrc.indexOf("wreckFloater(c.site, 'CLAIMED'"),
  );
  // code anchors only: the first cut ended the slice at a COMMENT, which stripCode removes,
  // so the slice ran to -1 and swallowed the confirm path -- the assertion failed on its own
  // anchor, not on the code. The free branch precedes _confirmWreckClaim in the file.
  const free = sceneSrc.slice(
    sceneSrc.indexOf('const leaving = equippedSpec(roster);'),
    sceneSrc.indexOf('_confirmWreckClaim() {'),
  );
  return (
    confirm.indexOf('forfeitMorphWreck(c.forfeits)') > -1 &&
    confirm.indexOf('forfeitMorphWreck') < confirm.indexOf('enterFoundMorph(c.site') &&
    !free.includes('forfeitMorphWreck')
  );
});

t.ok('render and claim birth the machine through the ONE spec seam, never a reroll', () => {
  // Re-anchored (Grade Arc S8): wreckSpec.js owns the single birth -- a
  // carried spec returns as-is, a procedural one is cached per key under the
  // session tilt, so the two sides can never roll different machines.
  const wr = stripCode(readFileSync('src/space/wreckRender.js', 'utf8'));
  const ws = stripCode(readFileSync('src/space/wreckSpec.js', 'utf8'));
  return (
    wr.includes('wreckSpecOf(w)') &&
    sceneSrc.includes('wreckSpecOf(site)') &&
    ws.includes('if (w.spec) return w.spec;')
  );
});

t.ok('a dims-less forfeited buggy routes to the authored builder, not the throwing one', () => {
  const wr = stripCode(readFileSync('src/space/wreckRender.js', 'utf8'));
  const i = wr.indexOf('spec.body.buggy.family');
  // the routing law is the assert; the palette is the spec's own since morph-livery
  return i > -1 && wr.slice(i, i + 260).includes('buildRover(PAL)');
});

t.ok('a surface reset clears the machines left behind', () => {
  const driveSrc = stripCode(readFileSync('src/space/surfaceDrive.js', 'utf8'));
  const i = driveSrc.indexOf('departures.length = 0;');
  return i > -1 && driveSrc.slice(i, i + 260).includes('clearDynamicWrecks();');
});

t.done();
