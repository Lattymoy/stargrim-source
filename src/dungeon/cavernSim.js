// ── THE CAVERN'S SIMULATION ──────────────────────────────────────────────────────────────
// Movement, combat, encounter lifecycle and camera state. Shared surface primitives own the
// rules wherever one exists; this module only composes them against a cavern field and navmesh.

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
  spawnBolt,
  updateBolts,
  BOLT_SPEED,
  BOLT_HITSTOP,
  STOP_SPEED,
  ENEMY_R,
} from '../space/combatCore.js';
import { RW, ZV } from './cavernTerrain.js';
import { confineToArena } from '../space/encounterZones.js';
import { enemyHit, weaponSwing, playerHit, setCombatActive } from '../audio/combatAudio.js';
import { startCombatMusic, stopCombatMusic, setCombatIntensity } from '../audio/combatMusic.js';
import { dropsForKill, updateDrops, startVacuum } from '../space/combatDrops.js';
import { makeFloater, updateFloaters, HURT_COLOUR } from '../space/combatFloaters.js';
import { componentAt } from './encounters.js';
import { makeFoe, updateFoe, updateShot, hitFoe, killFoe } from './foes.js';
import { makeCrewCombo } from './crewWeapons.js';
import { findDungeonPath, dungeonNavWalkable, WALK_T } from './dungeonNav.js';

export const CAM_BACK = 0;
export const CAVERN_FOOT_SPEED = 112;
export const CAVERN_GAIT_SCALE = 2.2;
const DEFEAT_S = 1.4;
const DEFEAT_FLASH_S = 0.6;

// The dungeon uses the surface weapon strings but draws at a larger world-to-screen scale.
// One constant owns both hit testing and the reach indicator, so the ring cannot lie.
export const PLAYER_REACH_SCALE = 0.8;

export function createCavernSim({
  field,
  crew = null,
  onHint = (_text) => {},
  onCleared = () => {},
  onDowned = () => {},
  // ── THE VERDICT (Grade Arc S7) ── called when the defeat beat elapses;
  // the scene rolls the injury law against the pilot and answers whether
  // the run continues down here. Default: the old respawn (headless rigs).
  onPilotDown = () => ({ respawn: true }),
}) {
  // ── THE PILOTED CREW (Grade Arc S4) ── caverns are crew-only: the sim's
  // combatant IS the active crew member. Hitpoints (1-7) are the pool -- one
  // foe hit costs exactly 1, whatever the foe's DMG says. Speed rides the
  // crew curve over the 112 base. The weapon is the fixed-for-life roll:
  // class + its own grade, turned into a live string by makeCrewCombo. A
  // missing record reads as the E floor -- the law, not a convenience.
  const cw = (crew && crew.weapon) || { cls: 'rifle', grade: 'E' };
  const crewHpMax = Math.max(1, (crew && crew.hitpoints) | 0 || 1);
  const crewSpeed = (CAVERN_FOOT_SPEED * ((crew && crew.speedPct) || 95)) / 100;
  const W = { comp: null, nav: null, encRoll: null, zone: null };
  const panFor = (wx) => Math.max(-1, Math.min(1, (wx - S.camX) / (RW / ZV / 2)));
  const S = {
    player: { x: 0, y: 0, heading: 0, mov: 0, run: 0, phase: 0 },
    foes: [],
    shots: [],
    enc: null,
    gateFade: 0,
    hp: crewHpMax,
    hpMax: crewHpMax,
    downs: 0,
    defeatT: 0,
    defeatFlash: 0,
    shake: 0,
    waveSize: 0,
    shakeX: 0,
    shoot: 0,
    hpFlash: 0,
    pilotDead: false,
    camX: 0,
    camY: 0,
    t: 0,
    lastT: 0,
    smash: 0,
    wantSmash: false,
    smashFlash: 0,
    requestSmash() {
      // NO SMASH ON FOOT (On-Foot Starfarer Arc, Mac, LOCKED; enforced audit
      // 2026-07-24c): caverns are crew-only, so the coup does not exist down
      // here. The ring stays a state read; the ability is gone.
    },
    hitPlayer(dmg, knock = 0, nx = 0, ny = 0) {
      onPlayerHit(dmg, knock, nx, ny);
    },
    weapon: cw.cls,
    weaponGrade: cw.grade,
    combo: makeCrewCombo(cw.cls, cw.grade),
    bolts: [],
    floaters: [],
    drops: [],
    banked: [],
    comboActive: false,
    comboT: 0,
    comboPrevT: 0,
    comboGraceT: 0,
    combatFace: 0,
    hitstopT: 0,
    figPhase: 0,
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
      S.camX = x;
      S.camY = y + CAM_BACK;
    },
  };

  function step(dt, mxIn, myIn) {
    let mx = mxIn,
      my = myIn;
    const magnitude = Math.hypot(mx, my);
    if (magnitude > 1) {
      mx /= magnitude;
      my /= magnitude;
    }

    const speedNow = driveFoot(
      S.player,
      mx,
      my,
      dt,
      (x, y) => field.walkable(x, y),
      crewSpeed,
      CAVERN_GAIT_SCALE,
    );
    if (S.enc && S.enc.arena) {
      const a = S.enc.arena;
      const confined = confineToArena(S.player.x, S.player.y, a.x, a.y, a.radius);
      S.player.x = confined.x;
      S.player.y = confined.y;
    }

    updateFight();

    // Auto-string: movement is survival, standing still in reach is damage.
    {
      const commanding = mx !== 0 || my !== 0;
      const stopped = speedNow < STOP_SPEED && !commanding;
      let nearest = null,
        nearestD2 = 1e9;
      for (const foe of S.foes) {
        if (foe.dead || foe.phased) continue;
        const d2 = (foe.x - S.player.x) ** 2 + (foe.y - S.player.y) ** 2;
        if (d2 < nearestD2) {
          nearestD2 = d2;
          nearest = foe;
        }
      }
      const inReach = !!nearest && Math.sqrt(nearestD2) < comboReach(S.combo) * PLAYER_REACH_SCALE;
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
        if (nearest) {
          S.combatFace = Math.atan2(nearest.y - S.player.y, nearest.x - S.player.x);
          S.player.heading = turnToward(S.player.heading, S.combatFace, 12, dt);
          if (!animNow.idle) {
            const advance = stepInAdvance(animNow.step, animNow.at, Math.sqrt(nearestD2), dt);
            if (advance > 0) {
              const nx = S.player.x + Math.cos(S.combatFace) * advance,
                ny = S.player.y + Math.sin(S.combatFace) * advance;
              if (field.walkable(nx, S.player.y)) S.player.x = nx;
              if (field.walkable(S.player.x, ny)) S.player.y = ny;
            }
          }
        }

        for (const strike of strikesInWindow(S.combo, S.comboPrevT, S.comboT)) {
          // The step's OWN gun flag decides the branch (audit 2026-07-24c):
          // keying on weapon names sent the PISTOL down the melee branch --
          // whoosh, cone-hit, no round ever fired. The string declares itself.
          const ranged = !!strike.gun;
          if (!ranged) weaponSwing('melee', strike.heavy);
          if (ranged) {
            let mark = null,
              markD2 = 1e9;
            for (const foe of S.foes) {
              if (foe.dead || foe.phased) continue;
              const ex = foe.x - S.player.x,
                ey = foe.y - S.player.y;
              if (!inStrikeCone(ex, ey, strike.range, S.combatFace, strike.arc)) continue;
              const d2 = ex * ex + ey * ey;
              if (d2 < markD2) {
                markD2 = d2;
                mark = foe;
              }
            }
            let dx = Math.cos(S.combatFace),
              dy = Math.sin(S.combatFace);
            if (mark) {
              const tof = Math.sqrt(markD2) / BOLT_SPEED;
              const ax = mark.x + (mark.vx || 0) * tof - S.player.x,
                ay = mark.y + (mark.vy || 0) * tof - S.player.y;
              const len = Math.hypot(ax, ay) || 1;
              dx = ax / len;
              dy = ay / len;
            }
            weaponSwing('gun', strike.lob);
            S.bolts.push(spawnBolt(S.player.x, S.player.y, dx, dy, strike));
            continue;
          }

          for (const foe of S.foes) {
            if (foe.dead || foe.phased) continue;
            const ex = foe.x - S.player.x,
              ey = foe.y - S.player.y;
            if (
              !inStrikeCone(
                ex,
                ey,
                strike.range * PLAYER_REACH_SCALE + ENEMY_R,
                S.combatFace,
                strike.arc,
              )
            )
              continue;
            const len = Math.hypot(ex, ey) || 1;
            if (hitFoe(foe, strike.dmg, ex / len, ey / len, strike.knock)) {
              for (const drop of dropsForKill(foe.x, foe.y)) S.drops.push(drop);
            }
            S.hitstopT = hitstopFor(strike);
            S.shake = Math.min(4, S.shake + 0.6);
            enemyHit(panFor(foe.x), strike.heavy ? 1.4 : 1, 'plasma');
            S.floaters.push(makeFloater(foe.x, foe.y, (foe.z || 0) + 14, strike.dmg));
          }
        }
      } else {
        S.comboActive = false;
        S.comboT = S.comboPrevT = 0;
      }
    }

    const boltOut = updateBolts(S.bolts, dt, S.foes, (target) => target.phased, true);
    if (boltOut.impacts.length) S.hitstopT = Math.max(S.hitstopT, BOLT_HITSTOP);
    for (const impact of boltOut.impacts) {
      const target = impact.target;
      S.floaters.push(makeFloater(target.x, target.y, (target.z || 0) + 14, impact.bolt.dmg));
      enemyHit(panFor(target.x), 1, 'bolt');
    }
    for (const impact of boltOut.impacts)
      if (killFoe(impact.target)) {
        for (const drop of dropsForKill(impact.target.x, impact.target.y)) S.drops.push(drop);
      }

    if (S.smashFlash > 0) S.smashFlash -= dt;
    S.wantSmash = false;

    if (S.enc && S.waveSize > 0) {
      const alive = S.foes.filter((foe) => !foe.dead).length;
      setCombatIntensity(0.5 + 0.45 * (1 - alive / S.waveSize));
    }
    for (const drop of updateDrops(S.drops, dt, S.player.x, S.player.y)) S.banked.push(drop);
    updateFloaters(S.floaters, dt);
    S.shoot += ((S.enc && S.weapon === 'rifle' ? 1 : 0) - S.shoot) * Math.min(1, dt * 6);
    S.figMov = S.player.mov;
    S.figRun = S.player.run;
    S.figPhase = S.player.phase;
    S.figHeading = S.player.heading;
    S.gateFade += ((S.enc ? 1 : 0) - S.gateFade) * (1 - Math.exp(-dt / 0.22));
    S.camX = S.player.x;
    S.camY = S.player.y + CAM_BACK;
  }

  function spawnWave(spawn) {
    for (const spec of spawn.wave.spawns)
      S.foes.push(makeFoe(spec.x, spec.y, spec.kind, spawn.waveI));
    S.waveSize = spawn.wave.spawns.length;
  }

  function onPlayerHit(dmg, knock, nx, ny) {
    // ONE HIT = ONE HITPOINT (Grade System, cavern balance): the foe's DMG
    // number retires down here -- any hit costs exactly 1 of the 1-7 pool.
    void dmg;
    S.hp = Math.max(0, S.hp - 1);
    S.hpFlash = 1;
    S.shake = Math.min(4, S.shake + 0.8);
    playerHit();
    S.floaters.push(makeFloater(S.player.x, S.player.y, 22, 1, HURT_COLOUR));
    const kx = S.player.x + nx * knock * 0.08,
      ky = S.player.y + ny * knock * 0.08;
    if (field.walkable(kx, S.player.y)) S.player.x = kx;
    if (field.walkable(S.player.x, ky)) S.player.y = ky;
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
    S.shake *= Math.exp(-dt * 9);
    S.shakeX = (Math.random() - 0.5) * 2 * S.shake;

    if (S.defeatT > 0) {
      S.defeatT -= dt;
      if (S.defeatT <= 0) {
        if (W.zone) W.zone.clearActive();
        S.drops.length = 0;
        S.enc = null;
        S.foes.length = 0;
        S.bolts.length = 0;
        S.shots.length = 0;
        S.comboActive = false;
        S.downs++;
        setCombatActive(false);
        stopCombatMusic();
        onDowned(); // the stash drops either way -- going down costs the pockets
        const verdict = onPilotDown() || { respawn: true };
        if (verdict.respawn) {
          S.hp = S.hpMax;
        } else {
          // the pilot did not get up: the sim freezes its combatant and the
          // scene carries the body out (the cave exit transition)
          S.pilotDead = true;
        }
      }
      return;
    }
    if (!W.zone || !W.encRoll) return;

    if (!S.enc && !S.pilotDead) {
      // the carry-out walks through rooms; a dead pilot seals nothing
      const componentId = componentAt(W.encRoll.componentGrid, W.comp, S.player.x, S.player.y);
      const encounter = W.zone.tryEnter(componentId);
      if (encounter) {
        S.enc = encounter;
        const spawn = W.zone.takeSpawn();
        if (spawn) spawnWave(spawn);
        S.shake = Math.min(4, S.shake + 2.2);
        setCombatActive(true);
        startCombatMusic();
        onHint('SEALED -- wave 1/' + encounter.waves.length);
      }
    }

    const shotBlocked = (x, y) => field.hfAt(x, y) >= WALK_T;
    const ctx = {
      player: { x: S.player.x, y: S.player.y },
      dt,
      findPath: (a, b) => findDungeonPath(W.nav, a, b),
      repathS: 0.5,
      walkable: (x, y) =>
        field.walkable(x, y) &&
        (!S.enc ||
          !S.enc.arena ||
          Math.hypot(x - S.enc.arena.x, y - S.enc.arena.y) <= S.enc.arena.radius - ENEMY_R),
      navWalkable: (x, y) => dungeonNavWalkable(W.nav, x, y),
      shotBlocked,
      spawnShot: (shot) => S.shots.push(shot),
      onPlayerHit,
    };

    let living = 0,
      fading = 0;
    for (const foe of S.foes) {
      updateFoe(foe, ctx);
      if (S.enc && S.enc.arena) {
        const a = S.enc.arena;
        const bounced = bounceInArena(
          foe.x,
          foe.y,
          foe.vx || 0,
          foe.vy || 0,
          a.x,
          a.y,
          a.radius,
          0.55,
          ENEMY_R,
        );
        if (bounced.hit) {
          foe.x = bounced.x;
          foe.y = bounced.y;
          if (foe.vx || foe.vy) {
            foe.vx = bounced.vx;
            foe.vy = bounced.vy;
          }
        }
      }
      if (foe.dead) {
        if (foe.fade > 0 && (!W.zone.active || foe.waveI === W.zone.waveI)) fading++;
        continue;
      }
      if (W.zone.active && foe.waveI === W.zone.waveI) living++;
    }

    for (const foe of S.foes) {
      if (foe._lastAtk !== foe.atk) {
        foe._lastAtk = foe.atk;
        foe._atkT0 = S.t;
      }
    }
    S.foes = S.foes.filter((foe) => !foe.dead || foe.fade > 0);
    const shotCtx = {
      dt,
      player: { x: S.player.x, y: S.player.y },
      shotBlocked,
      onPlayerHit,
    };
    S.shots = S.shots.filter((shot) => updateShot(shot, shotCtx));

    if (W.zone.active) {
      const result = W.zone.tick(living, fading);
      if (result === 'wave') {
        const spawn = W.zone.takeSpawn();
        if (spawn) spawnWave(spawn);
        onHint('SEALED -- wave ' + (W.zone.waveI + 1) + '/' + S.enc.waves.length);
      } else if (result === 'cleared') {
        S.enc = null;
        onHint('CLEARED -- the seal lifts.');
        startVacuum(S.drops, S.player.x, S.player.y);
        setCombatActive(false);
        stopCombatMusic();
        onCleared();
      }
    }
  }

  S.step = step;
  return S;
}
