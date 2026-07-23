// ── THE CAVERN'S SIMULATION ──────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 9. The world's step, moved verbatim from the walk
// view: the drive, the arena confinement, the greatsword string, the gait, the seal
// lifecycle, the wave ladder, and the camera follow.
//
// Everything here is the SURFACE'S where the surface has one -- driveWalker from
// src/morph/drive.js, confineToArena from src/space/encounterZones.js, the whole combo out of
// src/space/combatCore.js -- so a machine handles and fights the same underground as it does
// above, from the same code rather than a copy of it.
//
// It needs a FIELD to walk on and a WORLD (the bake, its nav, the rolled encounters, the zone
// runtime) which arrives through setWorld and is replaced on every rebake. Input arrives as a
// vector, because keys and a touch stick are the caller's business.
//
// NOT COVERED BY THE FRAME ORACLE, which is worth saying plainly: its captures pin a static
// camera, so a broken drive or a dead combo would photograph identically. This slice is
// verified behaviourally instead -- the speed curve under held input, and a foe dying to a
// string that swings itself.
//
// (The first attempt at this slice was reverted. The regex pass that moved the eight before
// it renamed symbols inside COMMENTS too -- harmless where the words were rare, ruinous here,
// where the sim's prose is all "player" and "foes" and "the zone ladder". This pass
// substitutes on code only, and leaves the functions as declarations so no brace surgery is
// needed either.)
import { driveFoot } from '../morph/drive.js';
import {
  comboAnim,
  comboReach,
  strikesInWindow,
  inStrikeCone,
  holdsString,
  turnToward,
  stepInAdvance,
  hitstopFor,
  bounceInArena,
  addSmash,
  SMASH_PER_KILL,
  spawnBolt,
  updateBolts,
  GREATSWORD_COMBO,
  HEAVYBOLT_COMBO,
  RIFLE_COMBO,
  BOLT_SPEED,
  BOLT_HITSTOP,
  STOP_SPEED,
  ENEMY_R,
} from '../space/combatCore.js';
import { RW, ZV } from './cavernTerrain.js';
import { confineToArena } from '../space/encounterZones.js';
import {
  enemyHit,
  weaponSwing,
  playerHit,
  playerCoup,
  setCombatActive,
} from '../audio/combatAudio.js';
import { startCombatMusic, stopCombatMusic, setCombatIntensity } from '../audio/combatMusic.js';
import { dropsForKill, updateDrops, startVacuum } from '../space/combatDrops.js';
import { makeFloater, updateFloaters, HURT_COLOUR, CRIT_COLOUR } from '../space/combatFloaters.js';
import { componentAt } from './encounters.js';
import { makeFoe, updateFoe, updateShot, hitFoe, killFoe } from './foes.js';
import { findDungeonPath, dungeonNavWalkable, WALK_T } from './dungeonNav.js';

export const CAM_BACK = 0; // the player is the camera target, not a point 120u behind them
// Cavern modules are physically larger than surface traversal features. Preserve driveFoot's
// instant response, but make full-stick movement a committed sprint rather than a slow walk.
//
// THESE TWO ARE ONE DIAL. Gait phase advances on CAVERN_GAIT_SCALE while the body travels on
// CAVERN_FOOT_SPEED, so the ratio between them IS the stride length: how far the figure covers
// per cycle of the walk. Move the speed alone and the feet under-rotate -- the sprint turns
// into a skate, the legs no longer carrying the ground they cross. Mac locked the look at
// 84/1.65 by eye (2026-07-22); this raise to 112 holds that ratio to the digit
// (84/1.65 === 112/2.2 === 50.909...), so the figure covers more ground at the SAME stride,
// which is what "faster" should mean. Retuning the ratio itself is a look change and needs
// Mac's eye, not arithmetic.
export const CAVERN_FOOT_SPEED = 112;
export const CAVERN_GAIT_SCALE = 2.2;
const DEFEAT_S = 1.4; // the surface's freeze before release
const DEFEAT_FLASH_S = 0.6; // and its red wash

/**
 * @param {object} o
 * @param {object} o.field  the cavern field: walkable + hfAt over the bake
 * @param {object} o.combo  the player's combo definition (combatCore)
 * @param {(text: string) => void} [o.onHint]  narration, if the caller wants it
 * @param {() => void} [o.onDowned]  fired when a knockout releases: the scene empties the
 *   on-person stash, which is what a defeat costs above ground too
 * @param {() => void} [o.onCleared]  fired when a zone's last wave goes down. The sim knows
 *   nothing of save state: it reports, the scene records -- the same split the world/scene
 *   seam already uses for entry.
 */
// THE DUNGEON'S REACH. The combo definitions are SHARED with the surface, but the
// cavern renders at ZV 1.45 against the surface rover's 1.25, so the identical
// world reach drew ~16% bigger on screen and read as over-long. This trims the
// blade range in the dungeon only. It is applied to BOTH the hit test and the
// reach ring from this one constant, because the ring exists to promise that an
// enemy inside it is not whiffed at -- shrinking the drawing alone would make the
// ring lie. The enemy body radius is NOT scaled: that is the foe's size.
export const PLAYER_REACH_SCALE = 0.8;

export function createCavernSim({
  field,
  combo,
  onHint = (_text) => {},
  onCleared = () => {},
  onDowned = () => {},
}) {
  void combo; // the WEAPON decides the string now; setWeapon swaps both together
  const W = { comp: null, nav: null, encRoll: null, zone: null }; // replaced on a rebake
  // WHERE A SOUND IS, left to right. The surface asks panFromScreenX with a projected x; the
  // sim has no projection, so it works from the world offset to the camera over the view's own
  // half-width -- the same -1..1 the audio bus wants, arrived at without a renderer.
  // world units either side of centre, from the LIVE view (was a fixed 102 = 270/1.32/2,
  // which mispanned once the view started tracking the screen). RW/ZV are live bindings.
  const panFor = (wx) => Math.max(-1, Math.min(1, (wx - S.camX) / (RW / ZV / 2)));
  const S = {
    // the walking state driveFoot mutates: position, facing, and the gait it drives
    player: { x: 0, y: 0, heading: 0, mov: 0, run: 0, phase: 0 },
    foes: [],
    shots: [],
    enc: null, // the sealed encounter, or null
    gateFade: 0,
    hp: 100,
    downs: 0,
    defeatT: 0, // > 0 while DOWNED: freezes the fight, then releases
    defeatFlash: 0, // the red knockout wash, for the scene to draw
    shake: 0, // camera shake amplitude, on the surface's scale (capped at 4)
    waveSize: 0, // how many the current wave spawned, for the music's build
    shakeX: 0, // the per-frame sample the camera adds -- the scene reads this one
    shoot: 0, // the rifle-ready pose: eased toward 1 in a fight, back to 0 out of oney out of it
    hpFlash: 0,
    camX: 0,
    camY: 0,
    t: 0,
    lastT: 0,
    // THE WEAPON, exactly as the surface holds it: a name, the combo string that tracks it,
    // and the rounds in flight. setPlayerWeapon swaps the string and drops any half-run
    // combo; setWeapon does the same, because a blade string cannot finish as a bolt string.
    // THE SMASH METER, as the surface holds it: charged by kills, spent on the coup. The
    // button sets `wantSmash` and the step consumes it, so a tap during hitstop is not lost
    // and a held button does not fire twice.
    smash: 0, // 0..1
    wantSmash: false,
    smashFlash: 0, // the screen-clearing flash, for the scene to draw
    requestSmash() {
      S.wantSmash = true;
    },
    weapon: 'rifle', // on foot in the cavern the player carries the rifle (pistol deferred)
    combo: RIFLE_COMBO,
    bolts: [], // rifle rounds in flight (the shared projectile list)
    floaters: [], // damage numbers rising off struck bodies
    drops: [], // loot on the ground: what a kill leaves, swept up when the fight ends
    banked: [], // what the sweep has delivered, for the scene to stow
    setWeapon(w) {
      if (S.weapon === w) return;
      S.weapon = w;
      // rifle is the only on-foot weapon for now; the swap machinery is kept so pistol can
      // slot in beside it later without re-plumbing.
      S.combo =
        w === 'rifle' ? RIFLE_COMBO : w === 'heavybolt' ? HEAVYBOLT_COMBO : GREATSWORD_COMBO;
      S.comboActive = false;
      S.comboT = 0;
    },
    comboActive: false, // the greatsword string's own clock
    comboT: 0,
    comboPrevT: 0,
    comboGraceT: 0,
    combatFace: 0,
    hitstopT: 0,
    figPhase: 0, // the gait the morph reads -- driveFoot's own, so it matches the surface
    figMov: 0,
    figRun: 0,
    figHeading: 0,
    setWorld(w) {
      W.comp = w.comp;
      W.nav = w.nav;
      W.encRoll = w.encRoll;
      W.zone = w.zone;
      S.enc = null;
      S.foes.length = 0;
      S.shots.length = 0;
      S.bolts.length = 0;
      S.drops.length = 0;
      S.banked.length = 0;
      S.floaters.length = 0;
      S.smash = 0;
      S.wantSmash = false;
    },
    place(x, y) {
      S.player.x = x;
      S.player.y = y;
      // (no velocity to clear: driveFoot has none. A person stops when they stop, which is
      // why a teleport used to need this and no longer does.)
      S.camX = x;
      S.camY = y + CAM_BACK;
    },
  };

  function step(dt, mxIn, myIn) {
    // the INPUT arrives as a vector. Keys and the touch stick are the CALLER's surface -- a
    // scene reads them from the runtime, the prototype from its own listeners -- and the sim
    // only ever wanted the direction they add up to.
    let mx = mxIn,
      my = myIn;
    const m = Math.hypot(mx, my);
    if (m > 1) {
      mx /= m;
      my /= m;
    }
    // ── THE DRIVE IS THE SURFACE'S (Mac 2026-07-19: "combat, movement, etc should be
    // 1 to 1 from the surface") ──────────────────────────────────────────────────────
    // This moved the player at a flat SPEED_PS with no velocity at all: full speed on the
    // first frame of input and a dead stop on the last, and a heading that snapped to the
    // stick instantly. The surface's walker has acceleration, a magnitude-capped top
    // speed, friction that lightens while a direction is held, and a heading that EASES at
    // its own turn rate -- so the same machine handled like a different machine depending
    // on which scene it stood in. driveWalker is that drive, from src/morph/drive.js, and
    // the surface imports its numbers from the same module now.
    // THE SAME MOTION THE SURFACE WALKS ON. It used to be driveWalker -- the MORPH's drive,
    // capped at the foot speed -- which agreed with the surface on a top speed of 32 and on
    // nothing else: it ramped over ~200ms, coasted on release and eased its turn at 18, where
    // a person starts, stops and turns instantly. Same ceiling, different machine. driveFoot
    // IS the surface's on-foot motion, gait and all.
    const speedNow = driveFoot(
      S.player,
      mx,
      my,
      dt,
      (x, y) => field.walkable(x, y),
      CAVERN_FOOT_SPEED,
      CAVERN_GAIT_SCALE,
    );
    // THE ARENA CONFINES, exactly as it does on the surface: a hard clamp to the seal's
    // radius, applied after the move. No gates, no doors, nothing to leak through.
    if (S.enc && S.enc.arena) {
      const a = S.enc.arena;
      const c2 = confineToArena(S.player.x, S.player.y, a.x, a.y, a.radius);
      S.player.x = c2.x;
      S.player.y = c2.y;
    }
    updateFight();
    // morph-bot animation: mov 0..1 smooths, gait phase advances with movement,
    // heading tracks the travel direction
    // ── THE GREATSWORD STRING, run as the surface runs it ───────────────────────────
    // Stop with a mark in reach and the string swings itself -- there is no attack button
    // on the surface and there is none here. It advances only while stopped and in reach,
    // holds through a brief target gap so a finisher still lands, and resets the moment
    // you move. Every number is combatCore's: the reach, the cone, the step-in, the
    // hitstop, the turn rate the body tracks its mark at.
    {
      const commanding = mx !== 0 || my !== 0;
      const stopped = speedNow < STOP_SPEED && !commanding;
      let nearestE = null,
        nearD = 1e9;
      for (const f of S.foes) {
        if (f.dead || f.phased) continue;
        const dd = (f.x - S.player.x) ** 2 + (f.y - S.player.y) ** 2;
        if (dd < nearD) {
          nearD = dd;
          nearestE = f;
        }
      }
      // scaled with the hit test, or the string would keep holding for enemies the
      // shortened blade can no longer actually reach
      const inReach = !!nearestE && Math.sqrt(nearD) < comboReach(S.combo) * PLAYER_REACH_SCALE;
      const holdString = holdsString({
        stopped,
        blocked: false,
        inReach,
        active: S.comboActive,
        graceT: S.comboGraceT,
        grace: S.combo.grace,
      });
      if (holdString) {
        if (!S.comboActive) {
          S.comboActive = true;
          S.comboT = 0;
          S.comboPrevT = 0;
          S.comboGraceT = 0;
        }
        S.comboGraceT = inReach ? 0 : S.comboGraceT + dt;
        S.comboPrevT = S.comboT;
        S.comboT += dt;
        const animNow = comboAnim(S.combo, S.comboT);
        if (nearestE) {
          S.combatFace = Math.atan2(nearestE.y - S.player.y, nearestE.x - S.player.x);
          // the sword's weightier body turn (the surface's 12; the cannon's 30 is not here)
          S.player.heading = turnToward(S.player.heading, S.combatFace, 12, dt);
          // STEP-IN: a real stride through the wind-up, as a position nudge rather than
          // velocity, so the stop check stays true and the arena clamp still contains it
          if (!animNow.idle) {
            const adv = stepInAdvance(animNow.step, animNow.at, Math.sqrt(nearD), dt);
            if (adv > 0) {
              const lnx = S.player.x + Math.cos(S.combatFace) * adv,
                lny = S.player.y + Math.sin(S.combatFace) * adv;
              if (field.walkable(lnx, S.player.y)) S.player.x = lnx;
              if (field.walkable(S.player.x, lny)) S.player.y = lny;
            }
          }
        }
        // strikes whose contact instant crossed this frame
        for (const w of strikesInWindow(S.combo, S.comboPrevT, S.comboT)) {
          // RANGED weapons fire a round; only a melee weapon swings a cone. Rifle (on
          // foot) and heavybolt (the machine) are both ranged, so both fire; greatsword swings.
          const ranged = S.weapon === 'rifle' || S.weapon === 'heavybolt';
          if (!ranged) weaponSwing('melee', w.heavy); // the swing whoosh
          // ── HEAVYBOLT FIRES, IT DOES NOT SWING (the surface's own branch) ──────────
          // A bolt step spawns a round instead of resolving a cone: it takes the nearest
          // mark inside the cone and LEADS it by the round's time of flight, so a moving
          // body is aimed where it will be. Straight ahead when there is no mark.
          if (ranged) {
            let mark = null,
              md = 1e9;
            for (const f of S.foes) {
              if (f.dead || f.phased) continue;
              const ex = f.x - S.player.x,
                ey = f.y - S.player.y;
              if (!inStrikeCone(ex, ey, w.range, S.combatFace, w.arc)) continue;
              const dd = ex * ex + ey * ey;
              if (dd < md) {
                md = dd;
                mark = f;
              }
            }
            let dx = Math.cos(S.combatFace),
              dy = Math.sin(S.combatFace);
            if (mark) {
              const tof = Math.sqrt(md) / BOLT_SPEED;
              const ax = mark.x + (mark.vx || 0) * tof - S.player.x,
                ay = mark.y + (mark.vy || 0) * tof - S.player.y;
              const al = Math.hypot(ax, ay) || 1;
              dx = ax / al;
              dy = ay / al;
            }
            weaponSwing('gun', w.lob); // the muzzle report + the duck
            S.bolts.push(spawnBolt(S.player.x, S.player.y, dx, dy, w));
            continue;
          }
          for (const f of S.foes) {
            if (f.dead || f.phased) continue;
            const ex = f.x - S.player.x,
              ey = f.y - S.player.y;
            // reach is the blade tip PLUS the body radius, so an enemy inside the ring is
            // never slashed-at and missed (the surface's own dead-shell fix)
            if (!inStrikeCone(ex, ey, w.range * PLAYER_REACH_SCALE + ENEMY_R, S.combatFace, w.arc))
              continue;
            const dd = Math.hypot(ex, ey) || 1;
            // a kill charges the gauge, whatever landed it -- blade, bolt or coup
            if (hitFoe(f, w.dmg, ex / dd, ey / dd, w.knock)) {
              S.smash = addSmash(S.smash, SMASH_PER_KILL);
              for (const d of dropsForKill(f.x, f.y)) S.drops.push(d);
            }
            S.hitstopT = hitstopFor(w);
            S.shake = Math.min(4, S.shake + 0.6); // a landed blow rocks the frame
            enemyHit(panFor(f.x), w.heavy ? 1.4 : 1, 'plasma');
            S.floaters.push(makeFloater(f.x, f.y, (f.z || 0) + 14, w.dmg));
          }
        }
      } else {
        S.comboActive = false;
        S.comboT = S.comboPrevT = 0;
      }
    }
    // ── THE ROUNDS IN FLIGHT ───────────────────────────────────────────────────────────
    // In the STEP, not the fight update: that returns early without an active zone, so a
    // round fired as a wave ended would hang in the air forever. A round does not wait.
    // updateBolts is combatCore's single resolution -- it flies, hits the first body in its
    // path and applies damage through applyHit, knockOnlyOnKill as the surface passes.
    const boltOut = updateBolts(S.bolts, dt, S.foes, (t) => t.phased, true);
    if (boltOut.impacts.length) S.hitstopT = Math.max(S.hitstopT, BOLT_HITSTOP);
    // applyHit writes the hp; killFoe is what DEATH means to this roster and must run
    // whatever landed the blow. Without it a bolted body took damage past zero, was knocked
    // across the room and kept fighting -- melee got the bookkeeping, bolts never did.
    for (const im of boltOut.impacts) {
      const t = im.target;
      S.floaters.push(makeFloater(t.x, t.y, (t.z || 0) + 14, im.bolt.dmg));
      enemyHit(panFor(t.x), 1, 'bolt'); // a slug connected
    }
    for (const im of boltOut.impacts)
      if (killFoe(im.target)) {
        S.smash = addSmash(S.smash, SMASH_PER_KILL);
        for (const d of dropsForKill(im.target.x, im.target.y)) S.drops.push(d);
      }

    // ── THE COUP (the surface's own finisher) ────────────────────────────────────────
    // Spent only on a full gauge, and only out of a flash already running -- the same three
    // conditions the surface checks. Everything still standing takes 130 and is launched
    // outward at 380, which is what clears a room you are pinned in.
    if (S.wantSmash && S.smash >= 1 && S.smashFlash <= 0) {
      S.smash = 0;
      S.smashFlash = 0.55;
      S.hitstopT = 0.12;
      S.shake = 4; // the coup hits the whole room
      playerCoup();
      for (const f of S.foes) {
        if (f.dead || f.phased) continue;
        const ex = f.x - S.player.x,
          ey = f.y - S.player.y;
        const dd = Math.hypot(ex, ey) || 1;
        f.hp -= 130;
        f.hitT = 0.3;
        f.vx += (ex / dd) * 380;
        f.vy += (ey / dd) * 380;
        // NO CHARGE from a coup's own kills -- the surface passes killEnemy(e, false) here
        // for exactly this reason: a finisher that refilled its own gauge off the bodies it
        // made would hand back a fraction of itself every time it fired.
        // the coup drops loot like any other kill; it just does not recharge its own gauge
        S.floaters.push(makeFloater(f.x, f.y, (f.z || 0) + 16, 130, CRIT_COLOUR, true));
        if (killFoe(f)) for (const d of dropsForKill(f.x, f.y)) S.drops.push(d);
      }
    }
    if (S.smashFlash > 0) S.smashFlash -= dt;
    S.wantSmash = false;
    // THE MUSIC BUILDS AS THE WAVE THINS, on the surface's own curve: the fewer left
    // standing, the harder it drives. Reported from the sim because it is the sim that knows
    // how many are up.
    if (S.enc && S.waveSize > 0) {
      const alive = S.foes.filter((f) => !f.dead).length;
      setCombatIntensity(0.5 + 0.45 * (1 - alive / S.waveSize));
    }
    // the loot on the ground: it falls, settles and bobs, and the sweep delivers it
    for (const d of updateDrops(S.drops, dt, S.player.x, S.player.y)) S.banked.push(d);
    updateFloaters(S.floaters, dt);
    // the rifle levels into a fight and lowers after, at the same rate as the cannon
    S.shoot += ((S.enc && S.weapon === 'rifle' ? 1 : 0) - S.shoot) * Math.min(1, dt * 6);
    // THE GAIT IS THE SURFACE'S TOO. driveFoot computes mov, run and phase from the same
    // numbers the surface walks on, so this reads them rather than running a second model --
    // it had its own ease (0.047s) and its own phase rate against the surface's 5.4 rad/s,
    // which is two different walks at one speed.
    S.figMov = S.player.mov;
    S.figRun = S.player.run;
    S.figPhase = S.player.phase;
    S.figHeading = S.player.heading;
    void speedNow;
    // THE GATE BAND FADES (Mac 2026-07-19: "they should fade in and out"). One eased
    // scalar in time: it rises when a component seals and falls when it releases, and the
    // doors are held through the fade-out so the band can leave rather than vanish.
    S.gateFade += ((S.enc ? 1 : 0) - S.gateFade) * (1 - Math.exp(-dt / 0.22));
    // The terrain and every overlay project through this same target. Direct assignment
    // keeps the character centred during motion instead of allowing follow lag to reintroduce
    // the offset that CAM_BACK removed. Impact shake is added later by the scene.
    S.camX = S.player.x;
    S.camY = S.player.y + CAM_BACK;
  }
  // ── the fight sim (Phase C: foes.js framework owns every kind; the harness only
  // spawns, feeds context, applies player damage, and reports to the zone ladder).
  // Contact still "hits" foes (the player weapon is a later slice); husks take 3.

  function spawnWave(s) {
    for (const sp of s.wave.spawns) S.foes.push(makeFoe(sp.x, sp.y, sp.kind, s.waveI));
  }
  function onPlayerHit(dmg, knock, nx, ny) {
    S.hp -= dmg;
    S.hpFlash = 1;
    S.shake = Math.min(4, S.shake + 0.8); // taking one rocks the frame too
    playerHit();
    S.floaters.push(makeFloater(S.player.x, S.player.y, 22, dmg, HURT_COLOUR));
    // knock along the hit normal, wall + gate aware (the slammer's player-knock pattern)
    const free = (x, y) => field.walkable(x, y);
    const kx = S.player.x + nx * knock * 0.08,
      ky = S.player.y + ny * knock * 0.08;
    if (free(kx, S.player.y)) S.player.x = kx;
    if (free(S.player.x, ky)) S.player.y = ky;
    // ── GOING DOWN, on the surface's own rule (Mac 2026-07-21: "1 TO 1") ─────────────
    // This refilled the player to 100 in place and counted a "down". That was the PROTOTYPE
    // harness's convenience -- the walk view existed to tune enemies, so dying could not be
    // allowed to interrupt -- and Phase 0 carried it across intact because its discipline was
    // to change nothing. It was never a game rule.
    // The surface's rule: HP gone means DOWNED. The fight freezes for a beat and releases,
    // the seal lifts, the enemies go, and the unswept loot is lost -- defeat banks nothing.
    if (S.hp <= 0 && S.defeatT <= 0) {
      S.defeatT = DEFEAT_S;
      S.defeatFlash = DEFEAT_FLASH_S;
      S.hitstopT = 0.25;
      S.shake = 4;
    }
  }
  function updateFight() {
    const dt = Math.min(0.05, Math.max(0.001, S.t - S.lastT));
    S.lastT = S.t;
    if (S.hpFlash > 0) S.hpFlash -= dt * 3;
    if (S.defeatFlash > 0) S.defeatFlash -= dt;
    // the surface's own decay and resample: an amplitude that falls fast, sampled fresh each
    // frame so the picture judders rather than sliding
    S.shake *= Math.exp(-dt * 9);
    S.shakeX = (Math.random() - 0.5) * 2 * S.shake;
    // THE KNOCKOUT: freeze, then release. The seal lifts, the bodies go, the unswept loot is
    // lost -- what a defeat costs, which is exactly what it costs above ground.
    if (S.defeatT > 0) {
      S.defeatT -= dt;
      if (S.defeatT <= 0) {
        if (W.zone) W.zone.clearActive();
        S.drops.length = 0; // defeat banks nothing
        S.enc = null;
        S.foes.length = 0;
        S.bolts.length = 0;
        S.comboActive = false;
        S.hp = 100;
        S.downs++;
        setCombatActive(false); // fight lost -- cut any ringing enemy voices
        stopCombatMusic();
        onDowned(); // the scene empties the stash, as the surface does
      }
      return; // the fight is frozen while it runs
    }
    if (!W.zone || !W.encRoll) return;
    if (!S.enc) {
      const cid = componentAt(W.encRoll.componentGrid, W.comp, S.player.x, S.player.y);
      const enc = W.zone.tryEnter(cid);
      if (enc) {
        S.enc = enc;
        const s = W.zone.takeSpawn();
        if (s) spawnWave(s);
        S.shake = Math.min(4, S.shake + 2.2); // the seal SLAMS in
        setCombatActive(true); // pre-warm the enemy audio bus as the fight seals
        startCombatMusic(); // the driving loop takes over, exactly as it does above
        onHint('SEALED -- wave 1/' + enc.waves.length);
      }
    }
    const shotBlocked = (x, y) => field.hfAt(x, y) >= WALK_T; // the wall truth: lanes are honest
    const ctx = {
      player: { x: S.player.x, y: S.player.y },
      dt,
      findPath: (a, b) => findDungeonPath(W.nav, a, b),
      repathS: 0.5,
      // the enemies obey the same confinement the player does: the arena, not gates
      // the enemies obey the same confinement the player does -- padded by ENEMY_R, so a
      // body stops with its edge at the ring rather than its centre
      walkable: (x, y) =>
        field.walkable(x, y) &&
        (!S.enc ||
          !S.enc.arena ||
          Math.hypot(x - S.enc.arena.x, y - S.enc.arena.y) <= S.enc.arena.radius - ENEMY_R),
      navWalkable: (x, y) => dungeonNavWalkable(W.nav, x, y),
      shotBlocked,
      spawnShot: (s) => S.shots.push(s),
      onPlayerHit,
    };
    let living = 0,
      fading = 0;
    for (const f of S.foes) {
      updateFoe(f, ctx);
      // ── THE RING IS A WALL FOR THEM TOO, and it BOUNCES (the surface's own behaviour).
      // The walkable clause below refuses a step outside the arena, which holds a foe that
      // WALKS -- but a corpse carries the blow it died to and simply stopped dead against
      // the ring, and a living body straddled it because nothing accounted for its width.
      // bounceInArena is what the surface applies to its own pinballing enemies: pushed back
      // to radius - ENEMY_R, with the outward part of its motion reflected.
      if (S.enc && S.enc.arena) {
        const a = S.enc.arena;
        const bo = bounceInArena(f.x, f.y, f.vx || 0, f.vy || 0, a.x, a.y, a.radius, 0.55, ENEMY_R);
        if (bo.hit) {
          f.x = bo.x;
          f.y = bo.y;
          if (f.vx || f.vy) {
            f.vx = bo.vx;
            f.vy = bo.vy;
          }
        }
      }
      if (f.dead) {
        if (f.fade > 0 && (!W.zone.active || f.waveI === W.zone.waveI)) fading++;
        continue;
      }
      if (W.zone.active && f.waveI === W.zone.waveI) living++;
      // contact hit (the harness kill until the player weapon slice): ONE hit per
      // touch event -- you must separate past 12u before the next touch counts.
      const dx = S.player.x - f.x,
        dy = S.player.y - f.y,
        d2 = dx * dx + dy * dy;
      if (d2 < 49 && f.z < 6 && !f.phased) {
        if (!f._touched) {
          f._touched = true;
          hitFoe(f, 1);
        }
      } else if (d2 > 144) f._touched = false;
    }
    for (const f of S.foes) {
      if (f._lastAtk !== f.atk) {
        f._lastAtk = f.atk;
        f._atkT0 = S.t;
      }
    }
    S.foes = S.foes.filter((f) => !f.dead || f.fade > 0);
    // fly the volleys: walls stop rounds, the player wears them
    const sctx = { dt, player: { x: S.player.x, y: S.player.y }, shotBlocked, onPlayerHit };
    S.shots = S.shots.filter((s) => updateShot(s, sctx));
    if (W.zone.active) {
      const r = W.zone.tick(living, fading);
      if (r === 'wave') {
        const s = W.zone.takeSpawn();
        if (s) spawnWave(s);
        onHint('SEALED -- wave ' + (W.zone.waveI + 1) + '/' + S.enc.waves.length);
      } else if (r === 'cleared') {
        S.enc = null;
        onHint('CLEARED -- the seal lifts.');
        // THE ARENA SWEEPS. Walking a cleared room picking blobs up is a chore; the sweep
        // is what makes the same loot read as a reward, and is why the curve bows.
        startVacuum(S.drops, S.player.x, S.player.y);
        setCombatActive(false);
        stopCombatMusic(); // the seal lifts, so the cavern's own quiet returns
        onCleared(); // the scene writes it down; the sim knows nothing of save state
      }
    }
  }
  S.step = step;
  return S;
}
