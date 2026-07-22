from pathlib import Path


def replace_once(text, old, new, label):
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"{label}: expected one anchor, found {count}")
    return text.replace(old, new, 1)


world_path = Path("src/space/surfaceWorld.js")
world = world_path.read_text()

world = replace_once(
    world,
    "function setPlayerMorph(spec) {\n  playerSpec = spec || null;\n  roverFaces = null; // force the cached buggy geometry to rebuild against the new spec\n  return playerSpec;\n}",
    "function setPlayerMorph(spec) {\n  playerSpec = spec || null;\n  // Identity, geometry, atlas and suspension are one machine. Invalidating only the\n  // geometry left the old parked morph's runtime paired with the newly claimed spec,\n  // then renderMorph consumed `roverFaces = null` on re-entry.\n  roverFaces = null;\n  morphAtlas = null;\n  buggy.susp = wheelOffsets().map(() => 0);\n  return playerSpec;\n}",
    "setPlayerMorph",
)

world = replace_once(
    world,
    "function renderMorph() {\n  if (!roverBuf) sizeMorphBuffers();",
    "function renderMorph() {\n  // A claimed morph changes identity at runtime. Rebuild when either the buffers do\n  // not exist OR setPlayerMorph invalidated the geometry; a null face list is not a\n  // drawable fallback.\n  if (!roverBuf || !roverFaces) sizeMorphBuffers();",
    "renderMorph rebuild guard",
)

world = replace_once(
    world,
    "    if (lootedSites.has(w.key)) continue; // already stripped",
    "    if (lootedSites.has(w.key) || claimedSites.has(w.key)) continue; // already resolved",
    "wreck reach resolved gate",
)

world = replace_once(
    world,
    "const lootedSites = new Set();",
    """const lootedSites = new Set();
// Functional finds are resolved too. Keeping this separate from lootedSites preserves
// the design distinction (machine vs contents) while giving both one disappearance law.
const claimedSites = new Set();

// Validate the whole transaction BEFORE the roster mutates. The scene calls this
// immediately before claim(), synchronously, so a successful roster claim cannot be
// stranded on foot beside a machine the runtime never mounted.
function canEnterFoundMorph(site) {
  if (!site || site.state !== 'FUNCTIONAL' || arena || !onFoot) return false;
  if (claimedSites.has(site.key) || lootedSites.has(site.key)) return false;
  return Math.hypot(buggy.x - site.x, buggy.y - site.y) <= WRECK_REACH;
}

// Claiming a functional find is one world-state transaction: abandon the parked
// machine, install the new identity, consume the site, and put the pilot into the
// found machine in the form it was discovered. No frame may observe a new spec with
// the old parked morph still acting as the mount target.
function enterFoundMorph(site, spec) {
  if (!spec || !canEnterFoundMorph(site)) return false;

  setPlayerMorph(spec);
  claimedSites.add(site.key);
  onFoot = false;

  const heading = Number.isFinite(site.heading) ? site.heading : 0;
  const z = elevAt(site.x, site.y);
  parkX = site.x;
  parkY = site.y;
  parkHeading = heading;
  buggy.x = site.x;
  buggy.y = site.y;
  buggy.z = z;
  buggy.prevGz = z;
  buggy.vx = 0;
  buggy.vy = 0;
  buggy.vz = 0;
  buggy.air = false;
  buggy.lavaSink = 0;
  buggy.heading = heading;
  buggy.facing = Math.cos(heading) >= 0 ? 1 : -1;
  buggy.wheelRot = 0;
  buggy.pitch = 0;
  buggy.pitchOut = 0;
  buggy.roll = 0;
  buggy.rollOut = 0;
  buggy.sq = 0;
  buggy.prevSpeed = 0;
  buggy.prevHeading = heading;
  buggy.accSm = 0;
  buggy.accPitch = 0;
  buggy.turnRoll = 0;
  buggy.brake = 0;
  buggy.walkPh = 0;
  buggy.airAnim = 0;
  buggy.rollBoost = false;
  buggy.boostHeat = 0;
  buggy.morphRoute = null;

  const ship = site.form === 'ship';
  const bot = site.form === 'bot';
  buggy.form = bot ? 1 : 0;
  buggy.morph = bot ? 1 : 0;
  buggy.formS = ship ? 1 : 0;
  buggy.morphS = ship ? 1 : 0;
  buggy.flightFloor = ship ? z : null;
  buggy.hoverZ = 0;
  buggy.climbS = 0;
  buggy.bankS = 0;
  buggy.gearS = 1;
  buggy.susp = wheelOffsets().map(() => 0);
  buggy.wasAir = true;

  arrivalT = null;
  exitT = null;
  cam.x = site.x;
  cam.y = site.y;
  camZ = z;
  camVert = 0;
  camShX = 0;
  camBob = 0;
  camBobV = 0;
  camShakeAmp = 0;
  camKickX = 0;
  camKickY = 0;
  return true;
}""",
    "claimed sites and atomic entry",
)

world = replace_once(
    world,
    "  for (const w of near) {\n    if (!wreckSpotOk(w)) continue;\n    let gz = roverGroundH(w.x, w.y);",
    "  for (const w of near) {\n    if (claimedSites.has(w.key)) continue; // its machine is now the player, not a wreck beneath them\n    if (!wreckSpotOk(w)) continue;\n    let gz = roverGroundH(w.x, w.y);",
    "claimed wreck render gate",
)

world = replace_once(
    world,
    "function resetMorphState() {\n  onFoot = false; // always seed a fresh surface in the morph, never on foot\n  parkX = parkY = parkHeading = 0;",
    "function resetMorphState() {\n  onFoot = false; // always seed a fresh surface in the morph, never on foot\n  parkX = parkY = parkHeading = 0;\n  lootedSites.clear();\n  claimedSites.clear();",
    "surface excursion reset",
)

world = replace_once(
    world,
    "  exitMorph,\n  enterMorph,\n  shipFlightMotion,",
    "  exitMorph,\n  enterMorph,\n  canEnterFoundMorph,\n  enterFoundMorph,\n  shipFlightMotion,",
    "world exports",
)
world_path.write_text(world)

scene_path = Path("src/space/surfaceScene.js")
scene = scene_path.read_text()
scene = replace_once(
    scene,
    "  wreckFloater,\n  setPlayerMorph,\n  isOnFoot,",
    "  wreckFloater,\n  canEnterFoundMorph,\n  enterFoundMorph,\n  isOnFoot,",
    "scene imports",
)
scene = replace_once(
    scene,
    "    if (site.state === 'FUNCTIONAL') {\n      const roster = this._game.morphs || (this._game.morphs = createRoster());",
    "    if (site.state === 'FUNCTIONAL') {\n      // Validate before claim() mutates the roster. Claim + mount are synchronous and\n      // no frame can observe the new identity while the old parked morph remains active.\n      if (!canEnterFoundMorph(site)) return true;\n      const roster = this._game.morphs || (this._game.morphs = createRoster());",
    "functional preflight",
)
scene = replace_once(
    scene,
    "      const res = claim(roster, spec, cap, false);\n      if (res.ok) {\n        setPlayerMorph(spec);\n        wreckFloater(site, 'CLAIMED', '150,220,255');\n      }",
    "      const res = claim(roster, spec, cap, false);\n      if (res.ok && enterFoundMorph(site, spec)) {\n        wreckFloater(site, 'CLAIMED', '150,220,255');\n      }",
    "free-slot claim mount",
)
scene = replace_once(
    scene,
    "    if (!c || !this._game) return;\n    const res = claim(this._game.morphs, c.spec, c.cap, true);\n    if (res.ok) {\n      setPlayerMorph(c.spec);\n      wreckFloater(c.site, 'CLAIMED', '150,220,255');\n    }",
    "    if (!c || !this._game || !canEnterFoundMorph(c.site)) return;\n    const res = claim(this._game.morphs, c.spec, c.cap, true);\n    if (res.ok && enterFoundMorph(c.site, c.spec)) {\n      wreckFloater(c.site, 'CLAIMED', '150,220,255');\n    }",
    "confirmed claim mount",
)
scene_path.write_text(scene)

Path("test-harness/tests/found-morph-entry.test.mjs").write_text(
    """// Functional wreck claims are an atomic mount transaction.
import { readFileSync } from 'node:fs';
import { harness } from '../lib/harness.mjs';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import {
  resetMorphState,
  setPlayerMorph,
  getPlayerMorph,
  forceDismount,
  isOnFoot,
  canEnterFoundMorph,
  enterFoundMorph,
  enterMorph,
  flightDebug,
  shipFlightMotion,
} from '../../src/space/surfaceWorld.js';

const t = harness('found-morph-entry');

resetMorphState();
setPlayerMorph(null);
forceDismount();
const start = flightDebug();
const spec = generateMorphSpec(0x51a7);
const site = {
  key: 900001,
  state: 'FUNCTIONAL',
  form: 'buggy',
  x: start.x + 3,
  y: start.y + 4,
  heading: 0.75,
};

t.ok('a functional find in reach can be entered from on foot', () => canEnterFoundMorph(site));
t.ok('entering installs and mounts the found machine atomically', () => enterFoundMorph(site, spec));
t.ok('the pilot is no longer left on foot after TAKE IT', () => !isOnFoot());
t.ok('the active runtime identity is the claimed spec', () => getPlayerMorph() === spec);
t.ok('the machine occupies the found site, not the old parked target', () => {
  const d = flightDebug();
  return d.x === site.x && d.y === site.y;
});

t.ok('dismounting and re-entering returns to the claimed morph without changing identity', () => {
  if (!forceDismount() || !isOnFoot()) return false;
  if (!enterMorph()) return false;
  return !isOnFoot() && getPlayerMorph() === spec;
});

t.ok('the consumed functional site cannot be claimed a second time', () => {
  if (!forceDismount()) return false;
  return !canEnterFoundMorph(site) && !enterFoundMorph(site, spec);
});

resetMorphState();
setPlayerMorph(null);
forceDismount();
const shipSpec = generateMorphSpec(0x51a8);
const shipSite = {
  key: 900002,
  state: 'FUNCTIONAL',
  form: 'ship',
  x: 2,
  y: 2,
  heading: 0,
};
t.ok('a found ship is mounted in its discovered form', () => {
  if (!enterFoundMorph(shipSite, shipSpec)) return false;
  const motion = shipFlightMotion();
  return motion.flying && !motion.rover;
});

const worldSrc = readFileSync('src/space/surfaceWorld.js', 'utf8');
t.ok('render rebuilds invalidated morph geometry before drawing', () =>
  worldSrc.includes('if (!roverBuf || !roverFaces) sizeMorphBuffers();'),
);
const sceneSrc = readFileSync('src/space/surfaceScene.js', 'utf8');
t.ok('both scene claim paths mount through the atomic world transaction', () => {
  const mounts = sceneSrc.split('enterFoundMorph(').length - 1;
  return mounts >= 2 && !sceneSrc.includes('setPlayerMorph,');
});

t.done();
"""
)
