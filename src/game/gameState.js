// ─────────────────────────────────────────────────────────────
// Game state — the single persistent object the runtime owns and
// passes to every scene. The discipline (see [[Shell Arc]]):
//
//   PERSISTENT  -> lives here, survives every scene transition
//                  (ship condition, crew, progress, current location)
//   SEED-DERIVED -> NOT stored; rebuilt by a scene from game.location +
//                  the generators (the cosmos, a system, a surface)
//   TRANSIENT   -> lives in the scene, discarded on exit
//                  (enemy positions, plume particles, camera shake)
//
// This is why the runtime shell beats navigate-by-URL: persistent state
// (hull, fuel, crew health, what you've found) crosses scene boundaries
// in memory instead of being serialized to a query string and rehydrated
// at every reload. Seed-derived things still cost nothing — a scene
// regenerates them from game.location, which is the cosmos spine address.
//
// Pure data + small helpers. No DOM, no rendering, no scene logic.
// References real modules (ship spec, crew roster, cosmos spine) rather
// than inventing fields. See [[Shell Arc]], [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import {
  universeLocation,
  withGalaxy,
  withSystem,
  withBody,
  DEFAULT_UNIVERSE_SEED,
} from '../space/map/cosmosSpine.js';
import { randomShipSpec, sanitizeSpec } from '../sprite/ship/index.js';
import { createGateState } from '../space/neutronGates.js';
import { createCavernState } from '../dungeon/cavernProgress.js';
import { createRoster } from './morphRoster.js';
import { starterSpec } from '../morph/morphgen.js';
import { startingShip } from '../vessel/moduleModel.js';
import { rollStarterCandidates } from '../starfarer/roster.js';

/**
 * @typedef {object} GameState
 * @property {import('../space/map/cosmosSpine.js').CosmosLocation} location
 *   where the player is in the cosmos (the spine address). The active scene
 *   is implied by how deep this is (galaxy -> map, system -> flight, body ->
 *   surface), but `scene` is tracked explicitly for the runtime.
 * @property {string} scene   current scene key ('map' | 'flight' | 'surface' | ...)
 * @property {{instances: object[], connectors: object[], seed: number, biome: object}|null} [cavern]
 *   transient generated cavern specification while the registered CavernScene is active or
 *   debug-booted; persistent cavern progress remains in `caverns` below
 * @property {{id: string, qty: number}[]} surfaceInv on-person surface loot (stacking items), stored to cargo at the vessel + lost on death
 * @property {object} ship    persistent ship: { spec, hull, fuel, cargo, weapon }
 * @property {object} crew    persistent crew roster (from starfarer/roster)
 * @property {Object<string,{claimed:(string|number)[],looted:(string|number)[],wrecks:object[]}>} surfaces
 *   per-body verdicts (Persistence Arc S2): claimed/looted site keys + dynamic wrecks, keyed galaxy/system/body
 * @property {{greatsword: string, heavybolt: string}} weapons
 *   per-weapon grades on the seven-tier ladder (Grade Arc S3); the E start seeds both at 'E'
 * @property {number} weaponPlus the persistent forge level (+0..+15), player-side, carries across weapons
 * @property {{slots: object[], equipped: number}} morphs
 *   what the player owns, bounded by the hangar (src/game/morphRoster.js). Seeded with
 *   starterSpec() in slot 0, equipped, since 2026-07-23: the starter IS a morph. An
 *   empty roster with equipped = -1 is now only the defensive fallback, and hydrates to
 *   buildRover's issued hero.
 * @property {object} gates   the neutron-gate network: { home, field, lastWarp, traversals }
 * @property {object} caverns what the player did underground: { found, cleared, inside }
 *   -- where the return valves are and the bookmark home sends you back to
 *   (src/space/neutronGates.js). Persistent: placement IS run state, not terrain.
 * @property {object} progress persistent run progress (discovered, missions, flags)
 * @property {number} rootSeed the seed the whole save was born from (for resets)
 */

/**
 * Create a fresh game state for a new run. Deterministic from `rootSeed`:
 * the same root yields the same starting ship and universe.
 * Ship spec comes from its real generator; the crew starts EMPTY and is seeded
 * by StargazeScene when the player picks their starter (rolled deterministically
 * from `rootSeed`). Location is a bare universe address (a scene descends it).
 * @param {number} [rootSeed]
 * @returns {GameState}
 */
/**
 * THE STARTING CREW (Module Unlock Arc S2, Mac): a run begins with ONE random
 * crew member, already STATIONED at COMMAND -- the only module the vessel
 * owns. They are rolled through rollStarterCandidates, so THE E START's floor
 * applies to them and their weapon exactly as it does to any starter.
 */
function startingCrew(seed) {
  const sf = rollStarterCandidates(seed, 1)[0];
  sf.seat = 'command';
  return { starfarers: [sf], activeId: sf.id };
}

export function createGameState(rootSeed = (Math.random() * 0xffffffff) >>> 0) {
  const seed = rootSeed >>> 0;
  return {
    rootSeed: seed,
    location: universeLocation(DEFAULT_UNIVERSE_SEED),
    scene: 'map',
    surfaceInv: [], // on-person surface loot (stacking items); stored to cargo at the vessel, lost on death
    ship: {
      spec: sanitizeSpec(randomShipSpec(seed)),
      hull: 1, // 0..1 fraction; persistent damage
      fuel: 1, // 0..1 fraction
      cargo: [
        { id: 'greatsword', qty: 1 },
        { id: 'heavybolt', qty: 1 },
        { id: 'warpcore', qty: 3 },
      ], // [{ id, qty }] — weapons (one equipped, one stashed) plus a starting Warp Core stash; see Economy & Loot
      weapon: 'greatsword', // equipped weapon id (greatsword | heavybolt); swapped by the cockpit cargo panel
      // The MOTHERSHIP's chosen look (station mechanic, see [[Station Arc]]).
      // null = whatever startRuntime picked off the root seed; once the player
      // visits a mechanic these hold their choice so it survives a warp, which
      // otherwise repaints in vesselScene._buildSystem().
      design: null, // a DESIGNS id, or null for the seeded pick
      // The vessel's module layout (src/vessel/moduleModel.js shapes). RUN STATE since
      // 2026-07-23: it lived as a private array inside ShipPanelController, born empty --
      // startingShip() had ZERO callers -- so the layout died with the session and nothing
      // outside the panel could read it. The hangar wire (morph slots) needs to.
      modules: startingShip(),
      // THE UNLOCK LEDGER (Module Unlock Arc): every module is always in the
      // palette; this records which types the vessel actually OWNS and at what
      // grade. COMMAND is the only one a run begins with.
      unlocks: { command: 'E' },
      paintSeed: null, // a paint seed, or null for the authored base coat
    },
    gates: createGateState(), // NEUTRON GATES: the return-valve network's placement + bookmark (see src/space/neutronGates.js)
    // CAVERNS: what the player DID underground -- mouths stood at, caverns cleared, and where
    // they are if the session ends down there. Nothing about a cavern's CONTENT is stored;
    // that all derives from the planet's seed and the mouth's cell (see [[Cavern Integration Arc]]).
    caverns: createCavernState(),
    crew: startingCrew(seed),
    // MORPHS: what the player owns, bounded by the hangar. Starts EMPTY with nothing
    // equipped, which is the issued machine -- surfaceWorld's playerSpec is null until a
    // morph is claimed, and null there means buildRover's hand-built hero. See
    // [[Morph Design]] and src/game/morphRoster.js.
    // THE STARTER IS A MORPH (Mac 2026-07-23). It used to be an absence -- an empty roster
    // with equipped -1, which surfaceWorld read as null and drew as buildRover's hand-built
    // hero. That is why a claimed morph never survived a reload and why swapping had nothing
    // to hand back. starterSpec() is Mac's pre-integration lock: it runs the full proc
    // pipeline and yields the authored builds byte-for-byte, so the issued machine looks
    // exactly as it always has while now being a real spec that can be stored, swapped and
    // flown off like any other.
    morphs: createRoster(starterSpec()),
    // ── THE E START (Grade Arc S3) ── the issued arsenal begins at the
    // ladder's floor; the forge plus is the PLAYER's persistent value and
    // carries across every morph weapon found (Grade System, locked).
    weapons: { greatsword: 'E', heavybolt: 'E' },
    weaponPlus: 0,
    // PER-BODY SURFACE VERDICTS (Persistence Arc S2): what the player DID on each surface --
    // claimed sites, looted sites, and the machines they left behind -- keyed by
    // galaxy/system/body. Loaded into the live module Sets on surface entry, stored back on
    // exit; before this, every landing wiped them (resetMorphState cleared on entry), so a
    // wreck claimed on planet A was claimable again after one trip to orbit.
    surfaces: {},
    progress: {
      systemsVisited: 0, // the TRAVEL CLOCK: crew wages are denominated in this
      discovered: {}, // keyed by galaxySeed/systemSeed -> true
      missions: [],
      flags: {},
    },
  };
}

/** Set the player's location (the spine address). Pure: returns the same
 *  game object for chaining; mutates `location`. Use the cosmos-spine
 *  builders to construct `loc` so the downward invariant is enforced. */
export function setLocation(game, loc) {
  game.location = loc;
  return game;
}

/** Descend the player's location to a galaxy (a real universe node seed). */
export function enterGalaxy(game, galaxySeed) {
  game.location = withGalaxy(
    game.location.universeSeed != null ? game.location : universeLocation(DEFAULT_UNIVERSE_SEED),
    galaxySeed,
  );
  return game;
}

/** Descend to a system (requires the location already carry a galaxy). */
export function enterSystem(game, systemSeed) {
  game.location = withSystem(game.location, systemSeed);
  return game;
}

/** Descend to a body within the current system. */
export function enterBody(game, bodyId) {
  game.location = withBody(game.location, bodyId);
  return game;
}

/** Mark a place discovered (idempotent). Keyed by the deepest set tier. */
export function markDiscovered(game, key) {
  game.progress.discovered[String(key)] = true;
  return game;
}

/** Has this place been discovered? */
export function isDiscovered(game, key) {
  return !!game.progress.discovered[String(key)];
}
