// Cross-module cavern laws: one pair identity, endpoint-correct entry/exit, persistent clear
// state, truthful baseline enemies, and one excursion inventory across the scene round-trip.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { harness, stripCode } from '../lib/harness.mjs';
import {
  cavernFor,
  mouthForCell,
  partnerFor,
  sameMouthCell,
  MOUTH_CELL,
} from '../../src/space/caveMouths.js';
import { layoutFromSeed } from '../../src/dungeon/cavernLayout.js';
import { bakeComposite, makeHfSampler } from '../../src/dungeon/composite.js';
import { FLOOR } from '../../src/dungeon/modules.js';
import { resolveCavernEntry } from '../../src/dungeon/cavernEntry.js';
import { buildDungeonNav, WALK_T } from '../../src/dungeon/dungeonNav.js';
import { DungeonZoneRuntime, rollEncounters } from '../../src/dungeon/encounters.js';
import { LANCER, SLAMMER, makeFoe, updateFoe } from '../../src/dungeon/foes.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const t = harness('cavern-contract-repair');

// Both surface ends must resolve the same place and opposite opening ownership.
{
  const planetSeed = 4242;
  let mouth = null;
  let partner = null;
  for (let ci = -50; ci <= 50 && !partner; ci++) {
    for (let cj = -50; cj <= 50 && !partner; cj++) {
      const candidate = mouthForCell(ci, cj, MOUTH_CELL, planetSeed);
      if (!candidate) continue;
      const other = partnerFor(candidate, MOUTH_CELL, planetSeed, null);
      if (other) {
        mouth = candidate;
        partner = other;
      }
    }
  }
  t.assert(!!mouth && !!partner, 'pair fixture exists');
  const fromA = cavernFor(mouth, MOUTH_CELL, planetSeed, null);
  const fromB = cavernFor(partner, MOUTH_CELL, planetSeed, null);
  t.assert(fromA.seed === fromB.seed, 'paired mouths own one seed');
  t.assert(fromA.entryKind !== fromB.entryKind, 'paired mouths own opposite openings');
  t.assert(
    sameMouthCell(fromA.ends.entrance, fromB.ends.entrance) &&
      sameMouthCell(fromA.ends.exit, fromB.ends.exit),
    'paired mouths return one canonical endpoint map',
  );
  t.assert(
    sameMouthCell(fromA.ends[fromA.entryKind], mouth) &&
      sameMouthCell(fromB.ends[fromB.entryKind], partner),
    'each mouth owns the opening it enters through',
  );
}

// Both composite openings resolve inward to real floor; clear state disables encounters only.
{
  const seed = 42326501;
  const layout = layoutFromSeed(seed);
  const comp = bakeComposite(layout.instances, layout.connectors, FLOOR, false);
  const fallback = { x: layout.instances[0].x, y: layout.instances[0].y };
  const entrance = resolveCavernEntry(comp, 'entrance', fallback);
  const exit = resolveCavernEntry(comp, 'exit', fallback);
  const hfAt = makeHfSampler(comp);
  t.assert(entrance.kind === 'entrance', 'entrance request resolves entrance opening');
  t.assert(exit.kind === 'exit', 'exit request resolves exit opening');
  t.assert(hfAt(entrance.x, entrance.y) < WALK_T, 'entrance spawn is walkable');
  t.assert(hfAt(exit.x, exit.y) < WALK_T, 'exit spawn is walkable');
  t.assert(
    Math.hypot(entrance.x - exit.x, entrance.y - exit.y) > 100,
    'opposite endpoints do not collapse to one room',
  );

  const nav = buildDungeonNav(comp, entrance);
  const normal = rollEncounters(comp, nav, seed, { excludeAt: entrance });
  const cleared = rollEncounters(comp, nav, seed, { excludeAt: entrance, disabled: true });
  t.assert(normal.encounters.length > 0, 'uncleared cavern rolls encounters');
  t.assert(cleared.encounters.length === 0, 'cleared cavern mounts no encounters');
  t.assert(
    cleared.componentGrid.length === normal.componentGrid.length,
    'cleared cavern retains its component map',
  );
}

// Completion is whole-cavern, while a defeat releases only the active room for retry.
{
  const defs = [
    { id: 1, waves: [{ spawns: [{ x: 0, y: 0, kind: 'slammer' }] }] },
    { id: 2, waves: [{ spawns: [{ x: 0, y: 0, kind: 'lancer' }] }] },
  ];
  const runtime = new DungeonZoneRuntime(defs);
  t.assert(!runtime.allCleared(), 'fresh runtime is not complete');
  runtime.tryEnter(1);
  runtime.takeSpawn();
  t.assert(runtime.tick(0, 0) === 'cleared', 'first room clears');
  t.assert(!runtime.allCleared(), 'one room is not the whole cavern');
  runtime.tryEnter(2);
  runtime.takeSpawn();
  runtime.clearActive();
  t.assert(runtime.stateOf(2) === 'idle', 'defeat returns the active room to idle');
  runtime.tryEnter(2);
  runtime.takeSpawn();
  runtime.tick(0, 0);
  t.assert(runtime.allCleared(), 'final room completes the cavern');
}

const combatContext = (player, hits, shots = []) => ({
  player,
  dt: 1 / 60,
  findPath: (from, to) => [from, to],
  repathS: 0.5,
  walkable: () => true,
  navWalkable: () => true,
  shotBlocked: () => false,
  spawnShot: (shot) => shots.push(shot),
  onPlayerHit: (dmg, knock, nx, ny) => hits.push({ dmg, knock, nx, ny }),
});

// Baseline slammer: locked circle and one resolve, never touch damage.
{
  const player = { x: 10, y: 0 };
  const hits = [];
  const foe = makeFoe(0, 0, 'slammer', 0);
  const ctx = combatContext(player, hits);
  updateFoe(foe, ctx);
  t.assert(foe.atk === 'root' && foe.tele?.kind === 'circle', 'slammer ignites a circle');
  const locked = { x: foe.tele.x, y: foe.tele.y };
  player.y = SLAMMER.RADIUS + 4;
  while (foe.atk === 'root') updateFoe(foe, ctx);
  t.assert(hits.length === 0, 'clearing the slammer circle avoids damage');
  t.assert(locked.x === 10 && locked.y === 0, 'slammer aim locks at ignition');

  const standingHits = [];
  const standing = makeFoe(0, 0, 'slammer', 0);
  const standingCtx = combatContext({ x: 10, y: 0 }, standingHits);
  while (standing.atk !== 'recover') updateFoe(standing, standingCtx);
  t.assert(
    standingHits.length === 1 && standingHits[0].dmg === SLAMMER.DMG,
    'standing inside takes one slammer resolve',
  );
}

// Baseline Lancer: planted, locked lane, complete volley.
{
  const player = { x: 100, y: 0 };
  const hits = [];
  const shots = [];
  const foe = makeFoe(0, 0, 'lancer', 0);
  const ctx = combatContext(player, hits, shots);
  updateFoe(foe, ctx);
  t.assert(foe.atk === 'root' && foe.tele?.kind === 'lane', 'lancer ignites a lane');
  const dx = foe.tele.dx;
  const dy = foe.tele.dy;
  player.y = 80;
  for (let i = 0; i < 20; i++) updateFoe(foe, ctx);
  t.assert(foe.tele.dx === dx && foe.tele.dy === dy, 'lancer lane never re-tracks');
  while (foe.atk !== 'recover') updateFoe(foe, ctx);
  t.assert(foe.x === 0 && foe.y === 0, 'lancer remains planted');
  t.assert(shots.length === LANCER.VOLLEY, 'lancer fires its full volley');
}

// Source joins: the integration extension owns the transaction; the cavern owns the result.
{
  const surface = stripCode(read('src/space/surfaceSceneVisual.js'));
  const cavern = stripCode(read('src/dungeon/cavernScene.js'));
  const sim = stripCode(read('src/dungeon/cavernSim.js'));
  const start = stripCode(read('src/game/startRuntime.js'));

  t.assert(/returningFromCavern/.test(surface), 'surface distinguishes return from landing');
  t.assert(/game\.surfaceInv = carried \|\| \[\]/.test(surface), 'cavern return restores stash');
  t.assert(/this\._descending = false/.test(surface), 'descent latch resets per surface mount');
  t.assert(/this\._game\.cavern\.seed = route\.seed/.test(surface), 'surface hands off canonical seed');
  t.assert(/entryKind = route\.entryKind/.test(surface), 'surface hands off opening orientation');
  t.assert(/bindCavernRoute/.test(surface), 'surface persists active route metadata');

  t.assert(/resolveCavernEntry\(comp, spec\.entryKind, fallback\)/.test(cavern), 'scene resolves endpoint floor');
  t.assert(/buildDungeonNav\(comp, entry\)/.test(cavern), 'nav anchors at entered endpoint');
  t.assert(/excludeAt: entry/.test(cavern), 'entered room is safe');
  t.assert(/disabled: cleared/.test(cavern), 'scene consumes clear state');
  t.assert(/zone\.allCleared\(\)/.test(cavern), 'scene records whole-cavern completion');
  t.assert(/game\.cavernEnds\[opening\.kind\]/.test(cavern), 'opening selects matching surface endpoint');
  t.assert(!/\.dy > 0/.test(cavern), 'camera facing cannot hide a valid exit');
  t.assert(!/_touched/.test(sim), 'obsolete contact-damage probe is absent');
  t.assert(/entryKind: inside\.entryKind \|\| 'entrance'/.test(start), 'resume restores opening orientation');
  t.assert(/game\.cavernEnds = inside\.ends \|\| null/.test(start), 'resume restores endpoint map');
}

t.done();
