// ── THE CAVERN SCENE ─────────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, the close. The nine extracted modules composed into a
// Scene the runtime can hold: enter / update / render / exit, the shape SurfaceScene and
// VesselScene already use.
//
// It owns nothing of its own beyond the composition. A cavern is:
//
//   field    a baked composite plus the four questions the renderer asks of it
//   surface  the shading pipeline, handed its world per frame
//   terrain  the march, the scroll cache, the sub-pixel blit -- and the display camera
//   overlay  the projection, the opening painted on wall, the arena ring
//   bodies   the roster's telegraphs, billboards and volleys
//   morph    the player's machine, on the pixel grid
//   sim      the step: drive, confinement, the string, the seal lifecycle, the camera
//
// The only thing this file adds is the wiring between them and the runtime's lifecycle,
// which is the point of the whole phase: everything that draws or steps a cavern already
// lives in a module the game can import, and the prototype imports the same ones.
//
// WHAT IT DOES NOT DO YET (Phase A onward, deliberately): it does not choose WHERE it is.
// A cavern's seed will derive from the pair of surface mouths it connects, and until those
// exist the scene takes a bake from its caller.
import { Scene } from '../game/Scene.js';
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
import { FLOOR } from './modules.js'; // the painted floor depth: one source, the room library's
import { buildDungeonNav } from './dungeonNav.js';
import { rollEncounters, DungeonZoneRuntime } from './encounters.js';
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
import { markCleared, leaveCavern } from './cavernProgress.js';
import { todFor, sunElFor, dayAmtFor } from './cavernDay.js';
import { GREATSWORD_COMBO, comboAnim, ENEMY_R } from '../space/combatCore.js';
import {
  distantTerrainLabel,
  getGraphicsSettings,
  nextDistantTerrain,
  nextSurfaceResolution,
  setGraphicsSettings,
  surfaceResolutionLabel,
} from '../game/graphicsSettings.js';

const CLIMB_PAD = 26; // how far from an opening the climb is offered: you stand AT it

export class CavernScene extends Scene {
  constructor() {
    super('cavern');
    this._built = false;
    this._joy = { x: 0, y: 0 };
    this._touchId = null;
    this._jx0 = 0;
    this._jy0 = 0;
    this._keys = Object.create(null);
    this._dpr = 1; // buffer px per client px; the runtime pushes it before each pointer event
    this._barHit = null; // hit rects the pointer router reads, as SurfaceScene keeps them
    this._btnHit = null;
    this._hudTouch = null; // a finger that landed on the HUD, not the world
    this._ctx = null; // the render context, kept so caveContext can snapshot the frame
    this._game = null;
    this._openingInReach = null; // the opening the button would climb
    this._climbing = false; // one transition per climb
    this._ring = makeRing(); // the attack-reach indicator's eased state
    // the top bar's dropdowns, on the surface's own eases. A cavern had none of this: no way
    // to open settings, see what you were carrying, or leave the game from underground.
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
    this._caveMouth = null; // where that opening sat on screen
    this._tod = null; // null = run the day on the clock; a number pins it
    this._t = 0;
  }

  /**
   * Mount. `game.cavern` carries the descent: { instances, connectors, biome, seed } --
   * the layout to bake and the palette to wear. Until Phase C binds a cavern to a pair of
   * surface mouths, the caller supplies it.
   */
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
    if (!spec) return; // nothing to build; render() will no-op
    const station = spec.biome && spec.biome.type === 'STATION';
    const comp = bakeComposite(spec.instances, spec.connectors, FLOOR, station);
    const nav = buildDungeonNav(comp, { x: spec.instances[0].x, y: spec.instances[0].y });
    const roll = rollEncounters(comp, nav, spec.seed >>> 0 || 1, {
      excludeAt: { x: spec.instances[0].x, y: spec.instances[0].y },
    });

    const field = createCavernField();
    field.setComposite(comp);
    const surface = createCavernSurface({
      elev: (x, y) => field.elev(x, y),
      combatAt: (x, y) => field.combatAt(x, y),
      bounds: field,
      showZones: false, // the zone wash is an editor affordance; it never ships
    });
    const terrain = createCavernTerrain({ field, surface });
    terrain.setBackdrop(this._backdrop());
    const overlay = createCavernOverlay({ field });
    const bodies = createFoeRender({ field, view: overlay });
    const morph = createPlayerRender({ field, view: overlay, combo: GREATSWORD_COMBO });
    const sim = createCavernSim({
      field,
      combo: GREATSWORD_COMBO,
      // PHASE D: a cleared cavern stays cleared. The address is the cavern's SEED, which the
      // mouth pair already decides -- so both ends of a through route agree it is done.
      // a knockout costs the on-person stash, exactly as it does on the surface
      onDowned: () => {
        if (this._game) this._game.surfaceInv = [];
      },
      onCleared: () => {
        const g = this._game;
        if (g && g.caverns) {
          const body = String((g.location && g.location.bodyId) || 'body');
          markCleared(g.caverns, body, spec.seed >>> 0);
        }
      },
    });
    sim.setWorld({ comp, nav, encRoll: roll, zone: new DungeonZoneRuntime(roll.encounters) });
    // ON FOOT, YOU CARRY THE RIFLE (Mac 2026-07-22). The ship's weapon (greatsword /
    // heavybolt) belongs to the MACHINE, which is parked on the surface -- walking into a
    // hole leaves it and its loadout behind, so the cavern is always the rifle, never the
    // ship's. (This line used to seed the ship weapon, from when the cavern player WAS the
    // machine; on foot that would hand the figure a greatsword it has no pose for.)
    sim.setWeapon('rifle');
    sim.place(spec.instances[0].x, spec.instances[0].y);

    // the foe atlas is fetched once, from wherever this build is served
    // the foe atlases are no longer fetched: bodies are buildFigure figures now, so this
    // pulled several sprite sheets over the wire for a path that never draws. loadFoeAtlas
    // is still exported from cavernBodies and public/foes/ is untouched -- re-wiring is one
    // line if Mac wants the billboards back.

    this._w = { comp, field, surface, terrain, overlay, bodies, morph, sim };
    this._biome = spec.biome;
    this._built = true;
    this.W = W;
    this.H = H;
  }

  /** the backdrop table: a banded gradient down the frame, world-independent */
  _backdrop() {
    // BW/BH/RHL come from the terrain itself rather than being re-derived here: the buffer
    // carries a sub-pixel margin, and a backdrop sized by arithmetic would drift from it the
    // moment that margin changed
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
    const s = dt / 1000; // the runtime steps in ms; everything below runs in seconds
    this._t += s;
    const k = this._keys;
    let mx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    let my = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
    mx += this._joy.x;
    my += this._joy.y;
    const { sim } = this._w;
    // hitstop: a landed blade stops the world for a beat, as it does on the surface
    let step = s;
    if (sim.hitstopT > 0) {
      sim.hitstopT -= s;
      step = 0;
    }
    sim.t = this._t;
    sim.step(step, mx, my);
    // the ring EASES here, where the delta lives; render only draws it. Model in update,
    // picture in render -- the same split every other part of this scene keeps.
    const anim = sim.comboActive ? comboAnim(sim.combo, sim.comboT) : null;
    // Same scale the melee hit test uses, so the ring keeps its promise. The
    // heavybolt is NOT scaled: it draws a firing lane, and its target marking
    // still uses the full range -- shrinking the lane alone would misreport it.
    stepRing(
      this._ring,
      sim.combo,
      anim,
      ENEMY_R,
      s,
      sim.weapon === 'heavybolt' ? 1 : PLAYER_REACH_SCALE,
    );

    // The shared top-bar panels use the surface's rates and never overlap.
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
    const itgt = this._invOpen ? 1 : 0;
    this._invProg += (itgt - this._invProg) * Math.min(1, s * 12);
    if (Math.abs(itgt - this._invProg) < 0.01) this._invProg = itgt;
    const gtgt = this._graphicsOpen ? 1 : 0;
    this._graphicsProg += (gtgt - this._graphicsProg) * Math.min(1, s * 12);
    if (Math.abs(gtgt - this._graphicsProg) < 0.01) this._graphicsProg = gtgt;

    // WHAT THE SWEEP DELIVERED goes to the on-person stash, exactly as the surface stows it:
    // glint and cores are the same items in the same list, so loot found underground is loot
    // when you climb out. The sim hands it over and forgets it -- it has no idea what a stash
    // is, which is the same split it has with save state.
    if (sim.banked.length && this._game) {
      const inv = (this._game.surfaceInv ||= []);
      for (const d of sim.banked) {
        const id = d.kind === 'core' ? 'warpcore' : 'glint';
        const row = inv.find((r) => r.id === id);
        if (row) row.qty += d.amt;
        else inv.push({ id, qty: d.amt });
      }
      sim.banked.length = 0;
    }

    // ── STANDING AT AN OPENING ──────────────────────────────────────────────────────
    // The same shape the surface uses for its mouths: proximity, not collision. You cannot
    // walk THROUGH one -- the wall is solid, the opening is painted on it -- so the only way
    // out is to stand at it and press the button, which is exactly how you got in.
    this._openingInReach = null;
    if (!sim.enc) {
      // never while sealed: the seal is the promise that you finish the fight
      for (const o of this._w.comp.openings) {
        if (o.dy > 0) continue; // faces away from this camera; you cannot see or reach it
        const d = Math.hypot(sim.player.x - o.x, sim.player.y - o.y);
        if (d <= o.w * 0.5 + CLIMB_PAD) {
          this._openingInReach = o;
          break;
        }
      }
    }
    void game;
  }

  render(ctx, W, H, game) {
    if (!this._built) return;
    // Track the display size like the surface. Resize the terrain's buffers FIRST (this
    // updates RW/RH and rebuilds the lo buffers, zero-filling the backdrop to stay in
    // bounds), THEN re-set the backdrop at the new size -- order matters, a backdrop set
    // before the buffer rebuild would be discarded by it.
    const { terrain } = this._w;
    if (terrain.resize(W, H)) {
      terrain.setBackdrop(this._backdrop());
    }
    const { field, surface, overlay, bodies, morph, sim } = this._w;
    const tod = todFor(this._t, this._tod);
    const el = sunElFor(tod),
      day = dayAmtFor(el);
    // the shading pipeline's frame
    surface.biome = this._biome;
    surface.openings = this._w.comp.openings;
    surface.doors = this._w.comp.doors;
    surface.t = this._t;
    surface.el = el;
    surface.day = day;
    // the aperture's geometry: the mouth is painted BY THE MARCH now, so the surface needs
    // one floor reference at the opening (both jambs rise from it equally) and how tall it
    // stands. Missing these is what the standalone smoke test caught after the mouth moved
    // out of the overlay -- the scene had been calling a drawOpenings that no longer existed.
    const ops = this._w.comp.openings;
    if (ops.length) {
      const o0 = ops[0];
      surface.apBase = field.hfAt(o0.x - o0.dx * 5, o0.y - o0.dy * 5);
      surface.apHeight = (ROCK - surface.apBase) * MOUTH_H;
    }
    // the overlays ride the TRUE camera; the terrain hands back the snapped one it drew at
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
    morph.player = sim.player;
    morph.figPhase = sim.figPhase;
    morph.figMov = sim.figMov;
    morph.figRun = sim.figRun;
    morph.figHeading = sim.figHeading;
    morph.comboActive = sim.comboActive;
    morph.comboT = sim.comboT;
    morph.weapon = sim.weapon;
    morph.rifleCarry = sim.weapon === 'rifle' ? 1 : 0;
    morph.shoot = sim.shoot; // combat raises the carried rifle from low-ready to the sights
    morph.t = this._t;

    // the shake rides the CAMERA, not the drawing: the whole frame moves together, which is
    // what the surface does (camShX is added to its camera, not to each sprite)
    terrain.render(ctx, sim.camX + (sim.shakeX || 0), sim.camY, W, H);
    overlay.drawArena(ctx);
    bodies.draw(ctx);
    morph.draw(ctx);
    // THE ATTACK-REACH RING, shared with the surface: it tracks the LIVE combo step so an
    // enemy inside it is never whiffed at, and the heavybolt draws its firing lane instead of
    // a circle. Only in a fight, which is when the surface draws it too.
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
    // THE NUMBERS. The model is shared (src/space/combatFloaters.js); the projection is this
    // scene's, because the surface has its own camera and the cavern has the march's.
    for (const f of sim.floaters) {
      drawFloater(ctx, f, overlay.projX(f.x), overlay.projY(f.y, field.hfAt(f.x, f.y)) - f.z);
    }
    this._renderHud(ctx, W, H);
    void W;
    void H;
    void game;
  }

  exit(game) {
    // leaving by any route: no longer underground
    if (game && game.caverns) leaveCavern(game.caverns);
    // the fight state is transient by design; what persists is where the player stood
    if (this._built && game) {
      game.cavernAt = { x: this._w.sim.player.x, y: this._w.sim.player.y };
    }
    this._built = false;
    this._w = null;
  }

  /**
   * THE SURFACE'S HUD, from the surface's own module (Mac 2026-07-21: "cavern should have the
   * same hud as the surface"). Not a copy of its look -- the same renderSurfaceTopBar,
   * renderFloatingStick and renderActionButton, taking the same config and the same shapes,
   * so a change to the surface's HUD is a change to this one.
   *
   * What differs is only what a cavern KNOWS. The top bar names where you are: underground
   * that is the cavern's biome rather than a planet's, and there is no hazard reading because
   * a cavern has no weather. Everything else -- the gauge, the weapon, the charge ring -- is
   * the same data in the same slots, which is why combatHud() returns getCombatHud's shape.
   */
  _renderHud(ctx, W, H) {
    const portrait = W < H;
    const cfg = portrait ? SURFACE_HUD_CFG.mobile : SURFACE_HUD_CFG.desktop;
    const b = this._biome || {};
    this._barHit = renderSurfaceTopBar(ctx, W, H, cfg, {
      name: b.name || 'CAVERN',
      type: `${b.typeName || 'CAVERN'} — UNDERGROUND`,
      hazard: null, // no weather underground; the slot stays, empty
    });

    if (this._touchId !== null) {
      const d = this._dpr || 1;
      renderFloatingStick(ctx, cfg, this._jx0 * d, this._jy0 * d, this._joy.x, this._joy.y);
    }

    const c = this.combatHud();
    const bx = W - (portrait ? 58 : 74);
    const by = H - (portrait ? 96 : 88);
    const tapR = cfg.btnR + 8;
    this._btnHit = { x: bx - tapR, y: by - tapR, w: tapR * 2, h: tapR * 2 };
    renderActionButton(ctx, cfg, bx, by, {
      mode: c.inCombat ? 'combat' : 'idle',
      charge: c.smash,
      weapon: c.weapon,
      onFoot: true, // you are always on foot down here -- the machine stays at the mouth
      extract: null, // no deposit rings, no wrecks: the slot has nothing to say underground
    });

    if (this._menuProg > 0.001) {
      const res = renderSettingsMenu(ctx, W, H, cfg, { progress: this._menuProg });
      this._menuItems = res ? res.items : null;
    } else {
      this._menuItems = null;
    }
    if (this._graphicsProg > 0.001) {
      const graphics = getGraphicsSettings();
      const res = renderGraphicsSettings(ctx, W, H, cfg, {
        progress: this._graphicsProg,
        resolution: surfaceResolutionLabel(graphics.surfaceResolution),
        distant: distantTerrainLabel(graphics.distantTerrain),
      });
      this._graphicsItems = res ? res.items : null;
    } else {
      this._graphicsItems = null;
    }
    if (this._invProg > 0.001) {
      renderInventoryDropdown(ctx, W, H, cfg, {
        progress: this._invProg,
        items: (this._game && this._game.surfaceInv) || [],
      });
    }
  }

  /** A shared menu row was chosen; child panels wait for the menu to close. */
  _onMenuItem(id) {
    if (id === 'inventory') {
      this._graphicsPending = false;
      this._invPending = true;
    } else if (id === 'settings') {
      this._invPending = false;
      this._graphicsPending = true;
    }
  }

  /**
   * The action button. In a sealed fight it is the charged COUP, exactly as it is on the
   * surface -- there the button becomes the ability the moment combat starts, and the same
   * gauge decides whether anything happens.
   */
  action() {
    if (!this._built) return;
    const { sim } = this._w;
    // In a sealed fight the button is the coup -- the seal has to be cleared before the
    // cavern lets you leave, which is the whole point of a seal.
    if (sim.enc) {
      sim.requestSmash();
      return;
    }
    if (this._openingInReach) this._climbOut();
  }

  /**
   * THE WAY OUT (Cavern Integration Arc, Phase B). Standing at an opening, the button climbs.
   * The transition is the descent's own beat with `outward: true` -- the same module, run the
   * same way, because arriving and leaving through one hole should not be two effects.
   */
  _climbOut() {
    if (this._climbing) return;
    this._climbing = true;
    const o = this._openingInReach;
    const { overlay, field } = this._w;
    // where the opening is on THIS screen, for the aperture to close onto
    this._caveMouth = {
      x: overlay.projX(o.x),
      y: overlay.projY(o.y, field.hfAt(o.x, o.y)),
      r: Math.max(12, o.w * 0.4),
    };
    // WHICH END YOU CLIMB OUT OF DECIDES WHERE YOU SURFACE (Phase C). The entrance returns
    // you to the mouth you came in by; the EXIT puts you out at its partner, which is what
    // makes a cavern a route through terrain rather than a pocket. A dead end has no partner,
    // and both of its openings come back to the one mouth.
    const g = this._game;
    if (g && o.kind === 'exit' && g.cavernExit) g.cavernReturn = g.cavernExit;
    this.requestTransition({
      to: 'surface',
      location: { ...(g && g.location) },
      effect: 'cave',
    });
  }

  /** the cave transition's context, from this side: the frame, the hole, and the direction */
  caveContext(W, H) {
    const snap = document.createElement('canvas');
    snap.width = W;
    snap.height = H;
    if (this._ctx) snap.getContext('2d').drawImage(this._ctx.canvas, 0, 0, W, H);
    return {
      backdrop: snap,
      mouth: this._caveMouth || { x: W / 2, y: H * 0.5, r: 40 },
      outward: true, // climbing: the light above, not the dark below
    };
  }

  /** what a HUD needs to draw the gauge: the surface's getCombatHud, in miniature */
  combatHud() {
    if (!this._built) return { inCombat: false, hp: 100, smash: 0, weapon: 'greatsword' };
    const { sim } = this._w;
    return { inCombat: !!sim.enc, hp: sim.hp, smash: sim.smash, weapon: sim.weapon };
  }

  // ── input the runtime forwards ──
  // the runtime pushes buffer-px-per-client-px before each pointer event; the HUD renders in
  // buffer space, so taps convert client -> buffer with this (SurfaceScene's own contract)
  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  keyInput(type, code) {
    this._keys[code] = type === 'down';
  }

  pointerDown(id, x, y) {
    // THE BUTTON GETS FIRST REFUSAL, as it does on the surface: the joystick claims anywhere
    // on the canvas, so without this the action button would be a joystick that happens to
    // have a ring drawn on it. Hit rects are in BUFFER space, which is what _dpr converts to.
    const d = this._dpr || 1;
    const bx = x * d,
      by = y * d;
    const hit = (r) => r && bx >= r.x && bx <= r.x + r.w && by >= r.y && by <= r.y + r.h;
    // THE DROPDOWNS GET THE TAP FIRST, in the surface's own order: an open child panel
    // owns the tap; an open menu selects a row or closes; the top bar opens the menu. Only
    // then does the action button, and only then the joystick.
    if (this._graphicsOpen) {
      const row = (this._graphicsItems || []).find(
        (it) => bx >= it.x && bx <= it.x + it.w && by >= it.y && by <= it.y + it.h,
      );
      if (row) {
        const current = getGraphicsSettings();
        if (row.id === 'resolution')
          setGraphicsSettings({
            surfaceResolution: nextSurfaceResolution(current.surfaceResolution),
          });
        else if (row.id === 'distant')
          setGraphicsSettings({ distantTerrain: nextDistantTerrain(current.distantTerrain) });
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
        (it) => bx >= it.x && bx <= it.x + it.w && by >= it.y && by <= it.y + it.h,
      );
      if (row) {
        playUiTap();
        this._onMenuItem(row.id);
      } else {
        playUiClose();
      }
      this._menuOpen = false;
      this._hudTouch = id;
      return;
    }
    if (hit(this._barHit)) {
      this._menuOpen = true;
      playUiOpen();
      this._invPending = false; // reopening the menu cancels deferred child panels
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
    // The surface joystick contract: same throw, deadzone and post-deadzone remap.
    // Input direction now means exactly the same thing above and below ground.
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
