// ON-FOOT CAVERN COMBAT contract. Run: node test-harness/tests/cavern-onfoot.test.mjs
//
// Mac, 2026-07-22: "I want dungeon combat to be on foot only. So you can't take your morph
// into a cavern ... the player character using the same combat system ... we have a rifle
// and pistol state." Underground the player is the FIGURE (not the machine), and the
// descent dismounts -- those legs stand. SUPERSEDED 2026-07-24 (Grade Arc S4, crew-only
// caverns): the rifle HARDCODE gave way to the crew's fixed-for-life roll -- Melee,
// Pistol or Rifle at the weapon's own grade, built by makeCrewCombo; the rifle remains
// the E-floor fallback when no record exists. This gate holds the updated three: the
// crew roll arms the sim, the cavern player renders the figure, the descent dismounts.
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RIFLE_COMBO, spawnBolt, BOLT_SPEED } from '../../src/space/combatCore.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => stripCode(readFileSync(join(root, p), 'utf8'));

const t = harness('cavern-onfoot');
const ok = (name, cond, detail = '') => t.assert(cond, detail ? name + ' -- ' + detail : name);

// ── 1. THE RIFLE WEAPON exists and is a fast ranged single-shot ────────────────
ok('RIFLE_COMBO exists', !!RIFLE_COMBO && Array.isArray(RIFLE_COMBO.steps));
ok(
  'the rifle is a single repeating step',
  RIFLE_COMBO.steps.length === 1,
  `${RIFLE_COMBO.steps.length} steps`,
);
{
  const s = RIFLE_COMBO.steps[0];
  ok('the rifle step fires (gun), does not swing', s.gun === true && !s.heavy);
  // fast cadence: a rifle round every ~0.15s, far quicker than the heavybolt's 0.55s step
  ok('the rifle cadence is fast', s.dur <= 0.2, `dur ${s.dur}`);
  // rifle-shaped numbers: reaches further than the cannon, hits lighter, nudges not slams
  ok('the rifle reaches far', s.range >= 120, `range ${s.range}`);
  ok('a rifle round hits light', s.dmg <= 12, `dmg ${s.dmg}`);
  ok('a rifle round nudges, not slams', s.knock <= 80, `knock ${s.knock}`);
  ok(
    'the rifle holds the trigger (no rest beat)',
    RIFLE_COMBO.rest === 0,
    `rest ${RIFLE_COMBO.rest}`,
  );
  // a fired round is an ordinary projectile through the shared pipeline
  const round = spawnBolt(0, 0, 1, 0, s);
  ok(
    'a rifle round is a shared projectile',
    round.sp === BOLT_SPEED && round.dmg === s.dmg && round.range > 0,
  );
}

// ── 2. THE CAVERN PLAYER IS THE FIGURE, not the machine ────────────────────────
{
  const player = read('src/dungeon/cavernPlayer.js');
  ok('the cavern player builds the FIGURE', /buildFigure\(/.test(player), 'no buildFigure call');
  ok('the cavern player uses the figure palette', /figurePalette\(/.test(player));
  ok(
    'the cavern player does NOT build the walker',
    !/buildWalker\(/.test(player),
    'still builds the walker',
  );
  ok('the cavern player carries the rifle', /weapon:\s*'rifle'/.test(player));
  ok('the cavern player drives the shoot pose', /shoot:\s*P\.shoot/.test(player));
}

// ── 3. THE SIM fires the rifle and drives the shoot pose ───────────────────────
{
  const sim = read('src/dungeon/cavernSim.js');
  ok('the sim arms the crew roll (weapon: cw.cls)', /weapon:\s*cw\.cls/.test(sim));
  ok(
    'the E-floor fallback is the rifle when no record exists',
    /cls:\s*'rifle',\s*grade:\s*'E'/.test(sim),
  );
  ok('the sim builds the crew string (makeCrewCombo)', /combo:\s*makeCrewCombo\(/.test(sim));
  ok("ranged is the step's OWN gun flag (the pistol fires)", /ranged = !!strike\.gun/.test(sim));
  ok('NO SMASH ON FOOT: the coup does not exist underground', !/hp -= 130/.test(sim));
  // ranged branch: rifle fires a round like the heavybolt (both spawnBolt)
  ok(
    'the rifle is treated as ranged and fires rounds',
    /S\.weapon === 'rifle'/.test(sim) && /spawnBolt\(/.test(sim),
  );
  ok('the sim eases the shoot pose up in a fight', /S\.shoot \+=/.test(sim));
  // the dead cannon-raise is gone (the figure has no cannon)
  ok('the machine gunAim is gone from the cavern sim', !/gunAim/.test(sim), 'gunAim still present');
}

// ── 4. THE SCENE bridges the shoot pose to the player ──────────────────────────
{
  const scene = read('src/dungeon/cavernScene.js');
  ok('the scene bridges shoot to the player', /morph\.shoot = sim\.shoot/.test(scene));
  // entry must set the rifle, NOT seed the ship's morph weapon -- the machine and its
  // greatsword/heavybolt are parked on the surface, and the figure has no pose for them.
  ok('cavern entry pilots the ACTIVE crew record', /getActive\(/.test(scene) && /crew:\s*pilot/.test(scene));
  ok(
    'cavern entry does NOT seed the ship morph weapon',
    !/setWeapon\(\(game[^)]*ship[^)]*weapon/.test(scene),
    'still seeds the ship weapon on entry',
  );
}

// ── 5. DESCENT dismounts the morph (on foot only underground) ──────────────────
{
  const world = read('src/space/surfaceWorld.js');
  ok(
    'surfaceWorld exposes a forced dismount',
    /function forceDismount\(/.test(world) && /\bforceDismount,/.test(world),
  );
  const scene = read('src/space/surfaceScene.js');
  ok(
    'the cavern descent forces a dismount',
    /forceDismount\(\)/.test(scene) && /_enterCaveMouth/.test(scene),
  );
}

t.done();
