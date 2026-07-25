// ── THE CAVERN SCENE ─────────────────────────────────────────────────────────────────────
// Runtime composition for the baked field, renderer, player simulation and shared surface HUD.
// The surface supplies a canonical cavern seed plus the endpoint kind used to enter; this scene
// resolves that opening to actual walkable floor and uses it for every entry-owned subsystem.

import { Scene } from '../game/Scene.js';
import { cavernTitle } from './cavernNames.js';
import { loadFoeAtlas } from './cavernBodies.js';
import {
  SURFACE_HUD_CFG,
  renderSurfaceTopBar,
  renderFloatingStick,
  renderActionButton,
  renderSettingsMenu,
  renderGraphicsSettings,
  renderInventoryDropdown,
} from '../ui/surfaceHud.js';
import { bakeComposite, ROCK } from './composite.js';
import { FLOOR } from './modules.js';
import { buildDungeonNav } from './dungeonNav.js';
import { placeFormations, stampFormations, buildCrystalLight } from './cavernFormations.js';
import { createFormationRender } from './cavernFormationRender.js';
import { rollEncounters, DungeonZoneRuntime } from './encounters.js';
import { resolveCavernEntry } from './cavernEntry.js';
import { createCavernField } from './cavernField.js';
import { createCavernSurface, MOUTH_H } from './cavernSurface.js';
import { createCavernTerrain, BW, BH, RHL, ZV, T_CT } from './cavernTerrain.js';
import { createCavernOverlay } from './cavernOverlay.js';
import { createFoeRender } from './cavernBodies.js';
import { createPlayerRender } from './cavernPlayer.js';
import { createCavernSim, PLAYER_REACH_SCALE } from './cavernSim.js';
import { drawFloater } from '../space/combatFloaters.js';
import { stepRing, drawRing, makeRing } from '../space/combatRing.js';
import { playUiTap, playUiOpen, playUiClose } from '../audio/uiAudio.js';
import { isCleared, markCleared, leaveCavern } from './cavernProgress.js';
import { todFor, sunElFor, dayAmtFor } from './cavernDay.js';
import { comboAnim, ENEMY_R } from '../space/combatCore.js';
import { getActive, setActive } from '../starfarer/roster.js';
import { resolveZeroHitpoints, isInjured } from '../starfarer/injury.js';
import { kill } from '../starfarer/generator.js';
import {
  getGraphicsSettings,
  nextSurfaceResolution,
  setGraphicsSettings,
  surfaceResolutionLabel,
} from '../game/graphicsSettings.js';

const CLIMB_PAD = 26;

// Gated per-pass render profiler for the CAVERN, mirroring surfaceWorld's __perf.
// Off by default -> zero production cost (one branch per pass). Flip
// window.__cperf.on = true to sample, then read window.__cperf for smoothed ms.
//
// It exists because the cavern had NO perf measurement of any kind: the
// [[Cavern Prop Arc]] shipped formations, props and a horizon band into it and none
// of them were ever measured, so there was no number for anything to be over. The
// surface learned this lesson twice in one day -- GAS/jovian reported 0.00 on every
// column and passed by measuring nothing, and the composite present was being
// charged to the machine.
//
// props / foes / player are SEPARATED even though the scene draws them from ONE
// depth-sorted painter's list, because "the cavern is slow" is not actionable and
// "the props are slow" is. Separation costs a Set build per frame and is therefore
// only done while sampling.
const __cperf = {
  on: false,
  terrain: 0, // terrain.render -- the march, the bands, the far mass
  arena: 0, // the arena ring overlay
  decals: 0, // bodies.drawGround -- what lies ON the floor
  props: 0, // formation jobs (the Cavern Prop Arc's output)
  foes: 0, // foe body jobs
  player: 0, // the player morph job
  shots: 0, // volleys + floaters
  hud: 0,
  total: 0,
  n: 0,
};
if (typeof window !== 'undefined') window['__cperf'] = __cperf;

export class CavernScene extends Scene {
  constructor() {
    super('cavern');
    this._built = false;
    this._joy = { x: 0, y: 0 };
    this._touchId = null;
    this._jx0 = 0;
    this._jy0 = 0;
    this._keys = Object.create(null);
    this._dpr = 1;
    this._barHit = null;
    this._btnHit = null;
    this._hudTouch = null;
    this._ctx = null;
    this._game = null;
    this._openingInReach = null;
    this._climbing = false;
    this._ring = makeRing();
    this._menuOpen = false;
    this._menuProg = 0;
    this._menuItems = null;
    this._invOpen = false;
    this._invProg = 0;
    this._invPending = false;
    this._graphicsOpen = false;
    this._graphicsProg = 0;
    this._graphicsPending = false;
    this._graphicsItems = null;
    this._caveMouth = null;
    this._entryKind = 'entrance';
    this._tod = null;
    this._t = 0;
  }

  enter(game, ctx, W, H) {
    this._ctx = ctx;
    this._game = game;
    this._climbing = false;
    this._menuOpen = false;
    this._menuProg = 0;
    this._menuItems = null;
    this._invOpen = false;
    this._invProg = 0;
    this._invPending = false;
    this._graphicsOpen = false;
    this._graphicsProg = 0;
    this._graphicsPending = false;
    this._graphicsItems = null;

    const spec = (game && game.cavern) || null;
    if (!spec) return;
    // ── THE FORMATION ATLAS ([[Codebase Audit]] 2026-07-24) ──────────────────────────
    // loadFoeAtlas is the ONLY thing that populates SPRITES, and it was parked as dead on
    // 2026-07-23 with the verdict "dungeon bodies became buildFigure figures, so nothing
    // draws from the baked atlas". The foes had indeed gone procedural -- but the ROCK
    // FORMATIONS never did: cavernFormationRender reads SPRITES.img.cavern for its atlas.
    // So from that commit every cavern rendered with ZERO rocks, 148-325 props per cave,
    // silently, because ensureResolved() just returns null and jobs() returns [].
    // Fired here, once per entry; it is idempotent and the renderers degrade to nothing
    // until it lands, which is exactly what they did for the whole outage.
    loadFoeAtlas(['foes', './foes', '../public/foes']);
    // the place's identity, computed once at entry: name + designation from the cavern seed,
    // and the readout that replaces the dead hazard meter -- scale in pips, CLEARED when the
    // ledger says this one is done, so a revisit reads as a revisit.
    this._title = cavernTitle(spec.seed, spec.biome);
    // the scale is fixed for the visit; the CLEARED half is read live at draw time, because
    // markCleared fires DURING the visit (the moment the last zone falls) and a readout
    // computed once at entry would still say "N CHAMBERS" over a cleared cavern until you
    // left and came back. Caught by audit, on my own feature, the same day it shipped.
    this._chambers = (spec.instances || []).length;
    const station = spec.biome && spec.biome.type === 'STATION';
    const comp = bakeComposite(spec.instances, spec.connectors, FLOOR, station);
    const fallback = { x: spec.instances[0].x, y: spec.instances[0].y };
    const entry = resolveCavernEntry(comp, spec.entryKind, fallback);
    // [[Cavern Prop Arc]] S2a: the rock grows BEFORE the navmesh reads the
    // field. Blocking is a heightfield write, so nav, player collision and
    // foe pathing all obey the formations from this one stamp.
    const formations = placeFormations(comp, spec.seed >>> 0 || 1, { entry });
    stampFormations(comp, formations);
    const nav = buildDungeonNav(comp, entry);
    const body = String((game && game.location && game.location.bodyId) || 'body');
    const cleared = !!(game && game.caverns && isCleared(game.caverns, body, spec.seed));
    const roll = rollEncounters(comp, nav, spec.seed >>> 0 || 1, {
      excludeAt: entry,
      disabled: cleared,
    });
    const zone = new DungeonZoneRuntime(roll.encounters);

    const field = createCavernField();
    field.setComposite(comp);
    // the crystals' light is baked once onto the composite grid ([[Cavern
    // Prop Arc]] S2c) and sampled bilinearly by the per-pixel march
    field.setLight(buildCrystalLight(comp, formations));
    const surface = createCavernSurface({
      elev: (x, y) => field.elev(x, y),
      combatAt: (x, y) => field.combatAt(x, y),
      lightAt: (x, y) => field.lightAt(x, y),
      bounds: field,
      showZones: false,
    });
    const terrain = createCavernTerrain({ field, surface });
    terrain.setBackdrop(this._backdrop());
    const overlay = createCavernOverlay({ field });
    const rocks = createFormationRender({
      field,
      view: overlay,
      formations,
      biome: spec.biome,
    });
    const bodies = createFoeRender({ field, view: overlay });
    // ── CREW-ONLY CAVERNS (Grade Arc S4) ── the combatant is the ACTIVE crew
    // member: their Hitpoints, their speed curve, their fixed-for-life weapon
    // roll. The render keeps its historical `morph` binding name; it draws
    // the FIGURE and always has.
    const pilot = this._game && this._game.crew ? getActive(this._game.crew) : null;
    const morph = createPlayerRender({ field, view: overlay });
    this._pilot = pilot;
    const sim = createCavernSim({
      field,
      crew: pilot,
      onDowned: () => {
        if (this._game) this._game.surfaceInv = [];
      },
      // ── THE ZERO-HITPOINTS LAW (Grade Arc S7) ── the injury roll replaces
      // the interim respawn: grade-weighted survive-as-injured, else death;
      // an already-injured pilot dies with NO roll. Death carries the run
      // back to the surface -- the roster promotes a survivor, or the run
      // is over when none stands.
      onPilotDown: () => {
        const g = this._game;
        const sf = pilot;
        if (!g || !sf) return { respawn: true };
        const n = (g.progress && g.progress.systemsVisited) || 0;
        const verdict = resolveZeroHitpoints(sf, n);
        if (verdict === 'injured') return { respawn: true };
        // the record's own primitive stamps the death whole (diedAt, cause)
        kill(sf, { cause: 'cavern-hitpoints' });
        if (g.crew && g.crew.activeId === sf.id) {
          const next = (g.crew.starfarers || []).find((x) => x && x.alive);
          if (next) setActive(g.crew, next.id);
          else g.crew.activeId = null;
        }
        this._pilotLost = true;
        return { respawn: false };
      },
      onCleared: () => {
        const g = this._game;
        if (g && g.caverns && zone.allCleared()) markCleared(g.caverns, body, spec.seed >>> 0);
      },
    });
    sim.setWorld({ comp, nav, encRoll: roll, zone });
    sim.place(entry.x, entry.y);

    this._pilotLost = false;
    this._entryKind = entry.kind;
    this._w = { comp, field, surface, terrain, overlay, rocks, bodies, morph, sim, zone, entry };
    this._biome = spec.biome;
    this._built = true;
    this.W = W;
    this.H = H;
  }

  _backdrop() {
    const fill = new Uint8ClampedArray(BW * BH * 4);
    for (let yy = 0; yy < BH; yy++) {
      const tg = Math.round((yy / RHL) * 4) / 4;
      const cr = 52 + 18 * tg,
        cg = 49 + 17 * tg,
        cb = 64 + 21 * tg;
      for (let sx = 0; sx < BW; sx++) {
        const i = (yy * BW + sx) * 4;
        fill[i] = cr;
        fill[i + 1] = cg;
        fill[i + 2] = cb;
        fill[i + 3] = 255;
      }
    }
    return fill;
  }

  update(dt, game) {
    if (!this._built) return;
    const s = dt / 1000;
    this._t += s;
    const k = this._keys;
    let mx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    let my = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
    mx += this._joy.x;
    my += this._joy.y;
    const { sim } = this._w;
    let step = s;
    if (sim.hitstopT > 0) {
      sim.hitstopT -= s;
      step = 0;
    }
    sim.t = this._t;
    sim.step(step, mx, my);
    const anim = sim.comboActive ? comboAnim(sim.combo, sim.comboT) : null;
    stepRing(
      this._ring,
      sim.combo,
      anim,
      ENEMY_R,
      s,
      sim.weapon === 'melee' ? PLAYER_REACH_SCALE : 1,
    );

    const target = this._menuOpen ? 1 : 0;
    const menuRate = this._invPending || this._graphicsPending ? s * 24 : s * 12;
    this._menuProg += (target - this._menuProg) * Math.min(1, menuRate);
    if (Math.abs(target - this._menuProg) < 0.01) this._menuProg = target;
    if (this._invPending && this._menuProg <= 0.001) {
      this._invOpen = true;
      this._invPending = false;
    }
    if (this._graphicsPending && this._menuProg <= 0.001) {
      this._graphicsOpen = true;
      this._graphicsPending = false;
    }
    const invTarget = this._invOpen ? 1 : 0;
    this._invProg += (invTarget - this._invProg) * Math.min(1, s * 12);
    if (Math.abs(invTarget - this._invProg) < 0.01) this._invProg = invTarget;
    const graphicsTarget = this._graphicsOpen ? 1 : 0;
    this._graphicsProg += (graphicsTarget - this._graphicsProg) * Math.min(1, s * 12);
    if (Math.abs(graphicsTarget - this._graphicsProg) < 0.01) this._graphicsProg = graphicsTarget;

    if (sim.banked.length && this._game) {
      const inv = (this._game.surfaceInv ||= []);
      for (const drop of sim.banked) {
        const id = drop.kind === 'core' ? 'warpcore' : 'glint';
        const row = inv.find((item) => item.id === id);
        if (row) row.qty += drop.amt;
        else inv.push({ id, qty: drop.amt });
      }
      sim.banked.length = 0;
    }

    this._openingInReach = null;
    if (!sim.enc) {
      for (const opening of this._w.comp.openings) {
        const distance = Math.hypot(sim.player.x - opening.x, sim.player.y - opening.y);
        if (distance <= opening.w * 0.5 + CLIMB_PAD) {
          this._openingInReach = opening;
          break;
        }
      }
    }
    void game;
  }

  render(ctx, W, H, game) {
    if (!this._built) return;
    const { terrain } = this._w;
    if (terrain.resize(W, H)) terrain.setBackdrop(this._backdrop());
    const { field, surface, overlay, rocks, bodies, morph, sim } = this._w;
    const tod = todFor(this._t, this._tod);
    const el = sunElFor(tod),
      day = dayAmtFor(el);
    surface.biome = this._biome;
    surface.openings = this._w.comp.openings;
    surface.doors = this._w.comp.doors;
    surface.t = this._t;
    surface.el = el;
    surface.day = day;
    const openings = this._w.comp.openings;
    if (openings.length) {
      const opening = openings[0];
      surface.apBase = field.hfAt(opening.x - opening.dx * 5, opening.y - opening.dy * 5);
      surface.apHeight = (ROCK - surface.apBase) * MOUTH_H;
    }
    overlay.camX = sim.camX + (sim.shakeX || 0);
    overlay.camY = sim.camY;
    overlay.openings = this._w.comp.openings;
    overlay.doors = this._w.comp.doors;
    overlay.enc = sim.enc;
    overlay.fade = sim.gateFade;
    overlay.t = this._t;
    overlay.el = el;
    overlay.day = day;
    bodies.foes = sim.foes;
    bodies.shots = sim.shots;
    bodies.t = this._t;
    // a lost pilot leaves the cavern the moment the defeat beat settles --
    // through the arrival opening, the one exit every cavern owns
    if (sim.pilotDead && !this._climbing) {
      const ops = (this._w.comp && this._w.comp.openings) || [];
      this._openingInReach =
        this._openingInReach || ops.find((o) => o.kind === this._entryKind) || ops[0];
      if (this._openingInReach) this._climbOut();
    }
    morph.player = sim.player;
    morph.figPhase = sim.figPhase;
    morph.figMov = sim.figMov;
    morph.figRun = sim.figRun;
    morph.figHeading = sim.figHeading;
    morph.comboActive = sim.comboActive;
    morph.comboT = sim.comboT;
    morph.weapon = sim.weapon;
    morph.rifleCarry = sim.weapon === 'rifle' ? 1 : 0;
    morph.pistolCarry = sim.weapon === 'pistol' ? 1 : 0;
    // ── THE BLADE (correction, 2026-07-24) ── the figure has ALWAYS carried
    // the two-handed melee layer (figure.js: blade + slash, authored timing).
    // Melee crew wear it for real: carry up, and the SWING phase-locks to the
    // combo clock so the strike lands on the authored impact frame -- the
    // one-source-of-truth sync figureSlashPhase exists for.
    morph.bladeCarry = sim.weapon === 'melee' ? 1 : 0;
    morph.slash = sim.weapon === 'melee' && sim.comboActive ? 1 : 0;
    morph.shoot = sim.shoot;
    morph.t = sim.weapon === 'melee' && sim.comboActive ? sim.comboT : this._t;

    // the terrain returns the SNAPPED camera it rasterised at; the props need it
    // to snap in phase with the ground rather than against it (2026-07-25)
    const _cp = __cperf.on;
    const _cn = () => (window.performance ? window.performance.now() : Date.now());
    const _c0 = _cp ? _cn() : 0;
    // terrain first: it sets the ground lattice every sprite below snaps to
    terrain.render(ctx, sim.camX + (sim.shakeX || 0), sim.camY, W, H);
    const _cTer = _cp ? _cn() : 0;
    overlay.drawArena(ctx);
    const _cArena = _cp ? _cn() : 0;
    // ── ONE PAINTER'S LIST ([[Cavern Prop Arc]] S2d) ──────────────────────
    // The cavern had no depth sort at all: foes drew in array order and the
    // player drew last, always on top, so a body could stand behind a column
    // and be painted over it. S2b split the rock around the player as an
    // honest half-measure; this is the whole one. Ground decals first (they
    // lie ON the floor), then rock + foes + player merged and sorted by world
    // y so nearer things paint later, then the volleys, which read as
    // tracers over the scene rather than objects inside it.
    bodies.drawGround(ctx);
    const _cDecals = _cp ? _cn() : 0;
    const _rockJobs = rocks.jobs();
    const jobs = _rockJobs.concat(bodies.jobs());
    if (sim.player) jobs.push({ y: sim.player.y, kind: 'player', draw: (v) => morph.draw(v) });
    jobs.sort((a, b) => a.y - b.y);
    let _cProps = 0,
      _cFoes = 0,
      _cPlayer = 0;
    if (!_cp) {
      for (const j of jobs) j.draw(ctx);
    } else {
      // Source membership, not j.kind -- kind is the FORMATION or FOE type and cannot
      // tell props from bodies. Built only while sampling, so production pays nothing.
      const _rset = new Set(_rockJobs);
      for (const j of jobs) {
        const _t = _cn();
        j.draw(ctx);
        const _d = _cn() - _t;
        if (j.kind === 'player') _cPlayer += _d;
        else if (_rset.has(j)) _cProps += _d;
        else _cFoes += _d;
      }
    }
    const _cJobs = _cp ? _cn() : 0;
    bodies.drawShots(ctx);
    if (sim.enc) {
      drawRing(ctx, this._ring, {
        cx: overlay.projX(sim.player.x),
        cy: overlay.projY(sim.player.y, field.hfAt(sim.player.x, sim.player.y)),
        zv: ZV,
        tct: T_CT,
        heading: sim.player.heading,
        weapon: sim.weapon,
        firing: sim.comboActive,
      });
    }
    for (const floater of sim.floaters)
      drawFloater(
        ctx,
        floater,
        overlay.projX(floater.x),
        overlay.projY(floater.y, field.hfAt(floater.x, floater.y)) - floater.z,
      );
    const _cShots = _cp ? _cn() : 0;
    this._renderHud(ctx, W, H);
    if (_cp) {
      const _k = 0.1; // same smoothing the surface profiler uses
      const _end = _cn();
      __cperf.terrain += (_cTer - _c0 - __cperf.terrain) * _k;
      __cperf.arena += (_cArena - _cTer - __cperf.arena) * _k;
      __cperf.decals += (_cDecals - _cArena - __cperf.decals) * _k;
      __cperf.props += (_cProps - __cperf.props) * _k;
      __cperf.foes += (_cFoes - __cperf.foes) * _k;
      __cperf.player += (_cPlayer - __cperf.player) * _k;
      __cperf.shots += (_cShots - _cJobs - __cperf.shots) * _k;
      __cperf.hud += (_end - _cShots - __cperf.hud) * _k;
      __cperf.total += (_end - _c0 - __cperf.total) * _k;
      __cperf.n++;
    }
    void game;
  }

  exit(game) {
    if (game && game.caverns) leaveCavern(game.caverns);
    if (this._built && game) game.cavernAt = { x: this._w.sim.player.x, y: this._w.sim.player.y };
    this._built = false;
    this._w = null;
  }

  /** Scale in pips, and CLEARED the instant the ledger says so (read live, not cached). */
  _cavernReadout() {
    const spec = (this._game && this._game.cavern) || null;
    if (!spec) return { level: 0, label: 'UNSURVEYED' };
    const bodyId = String((this._game.location && this._game.location.bodyId) || 'body');
    const done = this._game.caverns
      ? isCleared(this._game.caverns, bodyId, spec.seed >>> 0)
      : false;
    const n = this._chambers || 0;
    return {
      level: Math.max(1, Math.min(5, Math.round(n / 6))),
      label: done ? 'CLEARED' : `${n} CHAMBERS`,
    };
  }

  _renderHud(ctx, W, H) {
    const portrait = W < H;
    const cfg = portrait ? SURFACE_HUD_CFG.mobile : SURFACE_HUD_CFG.desktop;
    const biome = this._biome || {};
    // THE CAVERN'S OWN NAME. It used to show the BIOME's name, so every cave under an ice
    // world read "Frostbound" and the twentieth was indistinguishable from the first. The
    // name is evocative and biome-flavoured; the designation beside the type is the seed
    // itself, so two caves that happen to share a name are still told apart.
    this._barHit = renderSurfaceTopBar(ctx, W, H, cfg, {
      name: this._title ? this._title.name : biome.name || 'CAVERN',
      type: `${biome.typeName || 'CAVERN'} — ${this._title ? this._title.designation : 'UNDERGROUND'}`,
      // the right meter was a dead SAFE/0-pip hazard down here. It now reads the cavern's
      // own scale, and says CLEARED once the ledger says so.
      readout: this._cavernReadout(),
    });
    if (this._touchId !== null) {
      const d = this._dpr || 1;
      renderFloatingStick(ctx, cfg, this._jx0 * d, this._jy0 * d, this._joy.x, this._joy.y);
    }
    const combat = this.combatHud();
    // ── HITPOINT PIPS (Grade Arc S4) ── a 1-7 pool is pips, not a bar: one
    // diamond per point, lit amber, spent ones hollow; the whole row pulses
    // red on the hit flash. Top-left, clear of the coord pill line.
    {
      const { sim } = this._w || {};
      const pilotInjured = this._w && isInjured(this._pilot);
      const px0 = 16,
        py0 = 54,
        pr = 5,
        gap = 16;
      for (let i = 0; i < combat.hpMax; i++) {
        const lit = i < combat.hp;
        const cx = px0 + pr + i * gap,
          cy = py0 + pr;
        ctx.beginPath();
        ctx.moveTo(cx, cy - pr);
        ctx.lineTo(cx + pr, cy);
        ctx.lineTo(cx, cy + pr);
        ctx.lineTo(cx - pr, cy);
        ctx.closePath();
        const flash = sim && sim.hpFlash > 0;
        if (lit) {
          // an INJURED pilot's pips burn red: the next zero is death, no roll
          ctx.fillStyle = flash || pilotInjured ? '#ff5a4a' : '#f7b34d';
          ctx.fill();
        } else {
          ctx.strokeStyle = 'rgba(247,179,77,0.45)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    }
    const bx = W - (portrait ? 58 : 74);
    const by = H - (portrait ? 96 : 88);
    const tapR = cfg.btnR + 8;
    this._btnHit = { x: bx - tapR, y: by - tapR, w: tapR * 2, h: tapR * 2 };
    renderActionButton(ctx, cfg, bx, by, {
      mode: combat.inCombat ? 'combat' : 'idle',
      // NO SMASH ON FOOT (locked; enforced audit 2026-07-24c): the ring is a
      // state read only -- no charge, no ability, caverns are crew-only.
      charge: 0,
      weapon: combat.weapon,
      onFoot: true,
      extract: null,
    });

    if (this._menuProg > 0.001) {
      const result = renderSettingsMenu(ctx, W, H, cfg, { progress: this._menuProg });
      this._menuItems = result ? result.items : null;
    } else this._menuItems = null;
    if (this._graphicsProg > 0.001) {
      const graphics = getGraphicsSettings();
      const result = renderGraphicsSettings(ctx, W, H, cfg, {
        progress: this._graphicsProg,
        resolution: surfaceResolutionLabel(graphics.surfaceResolution),
      });
      this._graphicsItems = result ? result.items : null;
    } else this._graphicsItems = null;
    if (this._invProg > 0.001)
      renderInventoryDropdown(ctx, W, H, cfg, {
        progress: this._invProg,
        items: (this._game && this._game.surfaceInv) || [],
      });
  }

  _onMenuItem(id) {
    if (id === 'inventory') {
      this._graphicsPending = false;
      this._invPending = true;
    } else if (id === 'settings') {
      this._invPending = false;
      this._graphicsPending = true;
    }
  }

  action() {
    if (!this._built) return;
    const { sim } = this._w;
    if (sim.enc) {
      sim.requestSmash();
      return;
    }
    if (this._openingInReach) this._climbOut();
  }

  _climbOut() {
    if (this._climbing) return;
    this._climbing = true;
    const opening = this._openingInReach;
    const { overlay, field } = this._w;
    this._caveMouth = {
      x: overlay.projX(opening.x),
      y: overlay.projY(opening.y, field.hfAt(opening.x, opening.y)),
      r: Math.max(12, opening.w * 0.4),
    };
    const game = this._game;
    if (game) {
      const endpoint = game.cavernEnds && game.cavernEnds[opening.kind];
      if (endpoint) game.cavernReturn = { x: endpoint.x, y: endpoint.y, w: endpoint.w };
      else if (opening.kind === 'exit' && game.cavernExit) game.cavernReturn = game.cavernExit;
    }
    this.requestTransition({
      to: 'surface',
      location: { ...(game && game.location) },
      effect: 'cave',
    });
  }

  caveContext(W, H) {
    const snap = document.createElement('canvas');
    snap.width = W;
    snap.height = H;
    if (this._ctx) snap.getContext('2d').drawImage(this._ctx.canvas, 0, 0, W, H);
    return {
      backdrop: snap,
      mouth: this._caveMouth || { x: W / 2, y: H * 0.5, r: 40 },
      outward: true,
    };
  }

  combatHud() {
    if (!this._built) return { inCombat: false, hp: 1, hpMax: 1, smash: 0, weapon: 'rifle' };
    const { sim } = this._w;
    return {
      inCombat: !!sim.enc,
      hp: sim.hp,
      hpMax: sim.hpMax,
      smash: sim.smash,
      weapon: sim.weapon,
    };
  }

  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  keyInput(type, code) {
    this._keys[code] = type === 'down';
  }

  pointerDown(id, x, y) {
    const d = this._dpr || 1;
    const bx = x * d,
      by = y * d;
    const hit = (rect) =>
      rect && bx >= rect.x && bx <= rect.x + rect.w && by >= rect.y && by <= rect.y + rect.h;
    if (this._graphicsOpen) {
      const row = (this._graphicsItems || []).find(
        (item) => bx >= item.x && bx <= item.x + item.w && by >= item.y && by <= item.y + item.h,
      );
      if (row) {
        const current = getGraphicsSettings();
        if (row.id === 'resolution')
          setGraphicsSettings({
            surfaceResolution: nextSurfaceResolution(current.surfaceResolution),
          });
        playUiTap();
      } else {
        this._graphicsOpen = false;
        playUiClose();
      }
      this._hudTouch = id;
      return;
    }
    if (this._invOpen) {
      this._invOpen = false;
      playUiClose();
      this._hudTouch = id;
      return;
    }
    if (this._menuOpen) {
      const row = (this._menuItems || []).find(
        (item) => bx >= item.x && bx <= item.x + item.w && by >= item.y && by <= item.y + item.h,
      );
      if (row) {
        playUiTap();
        this._onMenuItem(row.id);
      } else playUiClose();
      this._menuOpen = false;
      this._hudTouch = id;
      return;
    }
    if (hit(this._barHit)) {
      this._menuOpen = true;
      playUiOpen();
      this._invPending = false;
      this._graphicsPending = false;
      this._hudTouch = id;
      return;
    }
    if (hit(this._btnHit)) {
      this._hudTouch = id;
      this.action();
      return;
    }
    if (this._touchId !== null) return;
    this._touchId = id;
    this._jx0 = x;
    this._jy0 = y;
    this._joy = { x: 0, y: 0 };
  }

  pointerMove(id, x, y) {
    if (id !== this._touchId) return;
    const r = 46;
    let nx = (x - this._jx0) / r,
      ny = (y - this._jy0) / r;
    const m = Math.hypot(nx, ny);
    if (m > 1) {
      nx /= m;
      ny /= m;
    }
    const DZ = 0.12;
    if (m < DZ) {
      this._joy.x = 0;
      this._joy.y = 0;
    } else {
      const k = Math.min(1, (m - DZ) / (1 - DZ)) / m;
      this._joy.x = nx * m * k;
      this._joy.y = ny * m * k;
    }
  }

  pointerUp(id) {
    if (id === this._hudTouch) {
      this._hudTouch = null;
      return;
    }
    if (id !== this._touchId) return;
    this._touchId = null;
    this._joy = { x: 0, y: 0 };
  }
}
