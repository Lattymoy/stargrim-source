// Cavern contract repair: the cross-module laws that make a paired cavern one place.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { harness, stripCode } from '../lib/harness.mjs';
import {
  mouthForCell,
  partnerFor,
  cavernFor,
  sameMouthCell,
  MOUTH_CELL,
} from '../../src/space/caveMouths.js';
import { layoutFromSeed } from '../../src/dungeon/cavernLayout.js';
import { bakeComposite, makeHfSampler } from '../../src/dungeon/composite.js';
import { FLOOR } from '../../src/dungeon/modules.js';
import { resolveCavernEntry } from '../../src/dungeon/cavernEntry.js';
import { buildDungeonNav, WALK_T } from '../../src/dungeon/dungeonNav.js';
import { rollEncounters, DungeonZoneRuntime } from '../../src/dungeon/encounters.js';
import {
  makeFoe,
  updateFoe,
  SLAMMER,
  LANCER,
} from '../../src/dungeon/foes.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const t = harness('cavern-contract-repair');
const assert = (condition, message, got) =>
  t.assert(condition, got === undefined ? message : `${message} -- ${got}`);

// Both surface ends resolve one canonical seed, endpoint map and opposite entry kinds.
{
  const planetSeed = 4242;
  let mouth = null,
    partner = null;
  for (let ci = -30; ci <= 30 && !partner; ci++)
    for (let cj = -30; cj <= 30 && !partner; cj++) {
      const candidate = mouthForCell(ci, cj, MOUTH_CELL, planetSeed);
      if (!candidate) continue;
      const other = partnerFor(candidate, MOUTH_CELL, planetSeed, null);
      if (other) {
        mouth = candidate;
        partner = other;
      }
    }
  assert(!!mouth && !!partner, 'pair: found a through cavern fixture');
  const fromA = cavernFor(mouth, MOUTH_CELL, planetSeed, null);
  const fromB = cavernFor(partner, MOUTH_CELL, planetSeed, null);
  assert(fromA.seed === fromB.seed, 'pair: both ends own one canonical seed');
  assert(fromA.entryKind !== fromB.entryKind, 'pair: opposite surface ends own opposite openings');
  assert(
    sameMouthCell(fromA.ends.entrance, fromB.ends.entrance) &&
      sameMouthCell(fromA.ends.exit, fromB.ends.exit),
    'pair: both ends return the same canonical endpoint map',
  );
  assert(
    sameMouthCell(fromA.ends[fromA.entryKind], mouth) &&
      sameMouthCell(fromB.ends[fromB.entryKind], partner),
    'pair: each surface mouth names its actual cavern opening',
  );
}

// Entrance and exit both resolve to real walkable floor, then the entered component is safe.
{
  const seed = 42326501;
  const layout = layoutFromSeed(seed);
  const comp = bakeComposite(layout.instances, layout.connectors, FLOOR, false);
  const fallback = { x: layout.instances[0].x, y: layout.instances[0].y };
  const entrance = resolveCavernEntry(comp, 'entrance', fallback);
  const exit = resolveCavernEntry(comp, 'exit', fallback);
  const hfAt = makeHfSampler(comp);
  assert(entrance.kind === 'entrance', 'entry: entrance request resolves the entrance opening');
  assert(exit.kind === 'exit', 'entry: exit request resolves the exit opening');
  assert(hfAt(entrance.x, entrance.y) < WALK_T, 'entry: entrance spawn is walkable');
  assert(hfAt(exit.x, exit.y) < WALK_T, 'entry: exit spawn is walkable');
  assert(
    Math.hypot(entrance.x - exit.x, entrance.y - exit.y) > 100,
    'entry: opposite endpoints do not collapse to the same room',
  );

  const nav = buildDungeonNav(comp, entrance);
  const normal = rollEncounters(comp, nav, seed, { excludeAt: entrance });
  const cleared = rollEncounters(comp, nav, seed, { excludeAt: entrance, disabled: true });
  assert(normal.componentGrid.length === cleared.componentGrid.length, 'clear: component map survives');
  assert(cleared.encounters.length === 0, 'clear: a cleared cavern mounts no encounters');
}

// A cavern is marked complete only after every encounter is cleared; defeat releases for retry.
{
  const encounters = [
    { id: 1, waves: [{ spawns: [{ x: 0, y: 0, kind: 'slammer' }] }] },
    { id: 2, waves: [{ spawns: [{ x: 0, y: 0, kind: 'lancer' }] }] },
  ];
  const runtime = new DungeonZoneRuntime(encounters);
  assert(!runtime.allCleared(), 'clear: fresh runtime is not complete');
  assert(runtime.tryEnter(1)?.id === 1, 'clear: first zone seals');
  runtime.takeSpawn();
  assert(runtime.tick(0, 0) === 'cleared', 'clear: first zone clears');
  assert(!runtime.allCleared(), 'clear: one room is not the whole cavern');
  assert(runtime.tryEnter(2)?.id === 2, 'clear: second zone seals');
  runtime.takeSpawn();
  runtime.clearActive();
  assert(runtime.stateOf(2) === 'idle', 'defeat: active room returns to idle');
  assert(runtime.tryEnter(2)?.id === 2, 'defeat: released room can be retried');
  runtime.takeSpawn();
  runtime.tick(0, 0);
  assert(runtime.allCleared(), 'clear: final room completes the cavern');
}

const combatCtx = (player, dt, hits, shots = []) => ({
  player,
  dt,
  findPath: (a, b) => [a, b],
  repathS: 0.5,
  walkable: () => true,
  navWalkable: () => true,
  shotBlocked: () => false,
  spawnShot: (shot) => shots.push(shot),
  onPlayerHit: (dmg, knock, nx, ny) => hits.push({ dmg, knock, nx, ny }),
});

// The baseline slammer is a truthful locked circle, not contact damage.
{
  const player = { x: 10, y: 0 };
  const hits = [];
  const foe = makeFoe(0, 0, 'slammer', 0);
  const ctx = combatCtx(player, 1 / 60, hits);
  updateFoe(foe, ctx);
  assert(foe.atk === 'root' && foe.tele?.kind === 'circle', 'slammer: ignites a circle');
  const locked = { x: foe.tele.x, y: foe.tele.y };
  player.y = SLAMMER.RADIUS + 4;
  while (foe.atk === 'root') updateFoe(foe, ctx);
  assert(foe.tele === null && foe.atk === 'recover', 'slammer: resolves into rooted recovery');
  assert(hits.length === 0, 'slammer: clearing the locked circle costs zero');
  assert(locked.x === 10 && locked.y === 0, 'slammer: telegraph stamped at ignition');

  const standing = { x: 10, y: 0 };
  const standingHits = [];
  const second = makeFoe(0, 0, 'slammer', 0);
  const secondCtx = combatCtx(standing, 1 / 60, standingHits);
  while (second.atk !== 'recover') updateFoe(second, secondCtx);
  assert(
    standingHits.length === 1 && standingHits[0].dmg === SLAMMER.DMG,
    'slammer: standing inside takes one resolved hit',
  );
}

// The baseline Lancer is planted and fires the same locked-lane volley grammar as Ravager.
{
  const player = { x: 100, y: 0 };
  const hits = [],
    shots = [];
  const foe = makeFoe(0, 0, 'lancer', 0);
  const ctx = combatCtx(player, 1 / 60, hits, shots);
  updateFoe(foe, ctx);
  assert(foe.atk === 'root' && foe.tele?.kind === 'lane', 'lancer: ignites a locked lane');
  const bearing = { dx: foe.tele.dx, dy: foe.tele.dy };
  player.y = 80;
  for (let i = 0; i < 20; i++) updateFoe(foe, ctx);
  assert(
    foe.tele.dx === bearing.dx && foe.tele.dy === bearing.dy,
    'lancer: the lane never re-tracks',
  );
  while (foe.atk !== 'recover') updateFoe(foe, ctx);
  assert(foe.x === 0 && foe.y === 0, 'lancer: remains planted through the volley');
  assert(shots.length === LANCER.VOLLEY, 'lancer: fires the full baseline volley', String(shots.length));
}

// Wiring: the live scenes consume the contracts above instead of recreating them.
{
  const surface = stripCode(read('src/space/surfaceScene.js'));
  const cavern = stripCode(read('src/dungeon/cavernScene.js'));
  const sim = stripCode(read('src/dungeon/cavernSim.js'));
  const enterAt = surface.indexOf('enter(game, ctx, W, H)');
  const enterBody = enterAt < 0 ? '' : surface.slice(enterAt, enterAt + 2600);
  assert(enterBody.length > 1000, 'surface: enter body found');
  assert(/returningFromCavern/.test(enterBody), 'loot: return is distinguished from a landing');
  assert(
    /if \(game && !returningFromCavern\) game\.surfaceInv = \[\];/.test(enterBody),
    'loot: only a new excursion clears the stash',
  );
  assert(/this\._descending = false;/.test(enterBody), 'entry: the one-shot latch resets per mount');
  assert(/seed: cav\.seed/.test(surface), 'identity: surface hands off the canonical seed');
  assert(!/seed: mouth\.cavernSeed/.test(surface), 'identity: mouth-private seed is not handed off');
  assert(/entryKind: cav\.entryKind/.test(surface), 'identity: surface hands off endpoint orientation');
  assert(/cavernEnds/.test(surface), 'identity: canonical endpoint map crosses the scene seam');

  assert(/resolveCavernEntry\(comp, spec\.entryKind, fallback\)/.test(cavern), 'entry: scene resolves endpoint');
  assert(/buildDungeonNav\(comp, entry\)/.test(cavern), 'entry: nav anchors at the entered end');
  assert(/excludeAt: entry/.test(cavern), 'entry: the entered room is the safe room');
  assert(/sim\.place\(entry\.x, entry\.y\)/.test(cavern), 'entry: player spawns at the entered end');
  assert(/disabled: cleared/.test(cavern), 'clear: scene consumes persistent clear state');
  assert(/zone\.allCleared\(\)/.test(cavern), 'clear: scene records only whole-cavern completion');
  assert(/game\.cavernEnds\[opening\.kind\]/.test(cavern), 'exit: opening kind selects surface endpoint');
  assert(!/\.dy > 0/.test(cavern), 'exit: camera-facing heuristics cannot hide a valid endpoint');
  assert(!/_touched/.test(sim), 'combat: the obsolete contact-damage probe is gone');
}

if (t.tally().fail) t.done();
t.done();
