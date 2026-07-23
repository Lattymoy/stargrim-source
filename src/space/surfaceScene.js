// ─────────────────────────────────────────────────────────────
// SurfaceScene: deterministic landed world, traversal, interactions and shared HUD.
// ─────────────────────────────────────────────────────────────

import { Scene } from '../game/Scene.js';
import { addStack } from '../inventory/stacks.js';
import { raiseDanger } from '../game/danger.js';
import { getSystem } from './systemRegistry.js';
import { computeOrbits } from './orbitalMechanics.js';
import { CELESTIAL_TO_BIOME, BIOME_VARIANTS, bodyVariant } from './biomePalettes.js';
import {
  createSurface,
  setPlayerWeapon,
  renderSurface,
  updateMorph,
  morphInput,
  requestSmash,
  getCombatHud,
  takePendingLoot,
  wreckInReach,
  lootWreck,
  wreckFloater,
  canEnterFoundMorph,
  enterFoundMorph,
  hydratePlayerMorph,
  isOnFoot,
  isFlying,
  forceWalker,
  forceDismount,
  inDepositZone,
  placeExtractor,
  enteredMouth,
  mouthScreenPos,
  placeAtMouth,
  cavernForMouth,
  recallExtractor,
  nextExtractionWave,
  extractorState,
  isArriving,
  canTakeOff,
  isExiting,
  startSurfaceExit,
  exitMorph,
  enterMorph,
  shipFlightMotion,
  primeArrivalClouds,
} from './surfaceWorld.js';
import { layoutFromSeed } from '../dungeon/cavernLayout.js';
import { enterCavern, leaveCavern } from '../dungeon/cavernProgress.js';
import { biomeForRolls } from '../dungeon/cavernBiomes.js';
import {
  SURFACE_HUD_CFG,
  deriveHazard,
  renderSurfaceTopBar,
  renderFloatingStick,
  renderActionButton,
  renderSettingsMenu,
  renderGraphicsSettings,
  renderInventoryDropdown,
  renderExitConfirm,
} from '../ui/surfaceHud.js';
import {
  playUiTap,
  playUiConfirm,
  playUiCancel,
  playUiOpen,
  playUiClose,
} from '../audio/uiAudio.js';
import { createRoster, hangarCapacity, claimOutcome, claim } from '../game/morphRoster.js';
import { generateMorphSpec } from '../morph/morphgen.js';
import {
  distantTerrainLabel,
  getGraphicsSettings,
  nextDistantTerrain,
  nextSurfaceResolution,
  setGraphicsSettings,
  surfaceResolutionLabel,
} from '../game/graphicsSettings.js';

const ACTION_DRAG_HOLD_MS = 100;
const ACTION_DRAG_MIN_PX = 34;
const ACTION_DRAG_DOMINANCE = 1.35;

const surfaceEndpoint = (mouth) => ({ x: mouth.x, y: mouth.y, w: mouth.w });

export class SurfaceScene extends Scene {
  constructor() {
    super('surface');
    this._resolved = null;
    this._ctx = null;
    this._caveMouth = null;
    this._mouthInReach = null;
    this._wreckInReach = null;
    this._wreckConfirm = null;
    this._descending = false;
    this._t = 0;
    this._joy = { x: 0, y: 0 };
    this._touchId = null;
    this._jx0 = 0;
    this._jy0 = 0;
    this._pointers = new Map();
    this._actionGesture = null;
    this._dpr = 1;
    this._menuOpen = false;
    this._menuProg = 0;
    this._invOpen = false;
    this._invProg = 0;
    this._invPending = false;
    this._graphicsOpen = false;
    this._graphicsProg = 0;
    this._graphicsPending = false;
    this._graphicsItems = null;
    this._hudClaimed = new Set();
    this._barHit = null;
    this._btnHit = null;
    this._menuItems = null;
    this._exitConfirm = false;
    this._exitProg = 0;
    this._exitRect = null;
    this._wasExiting = false;
    this._wreckProg = 0;
    this._wreckRect = null;
    this._wreckLost = null;
  }

  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  ambienceBiome() {
    return this._resolved ? this._resolved.biome : null;
  }

  shipMotion() {
    const motion = shipFlightMotion();
    const boost = motion.boost;
    if (motion.flying)
      return { ship: 'starship', intensity: Math.min(1, motion.speed / 200), boost };
    if (motion.rover)
      return {
        ship: 'rover',
        intensity: Math.min(1, motion.speed / 130),
        grounded: motion.grounded,
        boost,
      };
    return { ship: null, boost };
  }

  _resolveBody(game) {
    const loc = (game && game.location) || {};
    const systemSeed = (loc.systemSeed != null ? loc.systemSeed : 0) >>> 0;
    const bodyId = loc.bodyId != null ? loc.bodyId : null;
    let body = null,
      hostile = false;
    if (bodyId != null) {
      const system = getSystem(systemSeed);
      hostile = !!(system && system.star && system.star.hostile);
      const bodies = computeOrbits(system, 0);
      body = bodies.find((candidate) => candidate.id === bodyId) || null;
    }
    const celestialKey = body ? (body.type === 'moon' ? 'moon' : body.planetType) : null;
    const biome = celestialKey ? CELESTIAL_TO_BIOME[celestialKey] : null;
    const variantIdx = biome ? bodyVariant(systemSeed, bodyId, biome) : 0;
    const variant = biome && BIOME_VARIANTS[biome] ? BIOME_VARIANTS[biome][variantIdx] : null;
    return { systemSeed, bodyId, body, biome, variantIdx, variant, hostile, celestialKey };
  }

  enter(game, ctx, W, H) {
    const returningFromCavern = !!(game && game.cavernReturn);
    this._ctx = ctx;
    this._game = game;
    this._t = 0;
    this._descending = false;
    this._touchId = null;
    this._pointers.clear();
    this._actionGesture = null;
    this._joy.x = 0;
    this._joy.y = 0;
    this._menuOpen = false;
    this._menuProg = 0;
    this._invOpen = false;
    this._invProg = 0;
    this._invPending = false;
    this._graphicsOpen = false;
    this._graphicsProg = 0;
    this._graphicsPending = false;
    this._graphicsItems = null;
    this._exitConfirm = false;
    this._exitProg = 0;
    this._wreckConfirm = null;
    this._wreckProg = 0;
    this._wreckLost = null;
    this._wasExiting = false;
    this._wasDowned = false;
    // A surface LANDING starts an excursion. A cavern return is the same excursion and keeps
    // the on-person stash that was carried down plus the loot earned underground.
    if (game && !returningFromCavern) game.surfaceInv = [];
    this._hudClaimed.clear();
    this._arrFade = 0;
    this._resolved = this._resolveBody(game);
    if (this._resolved.biome) {
      hydratePlayerMorph(this._game);
      createSurface(this._resolved.biome, this._resolved.variant);
      primeArrivalClouds();
    }
    setPlayerWeapon((game && game.ship && game.ship.weapon) || 'greatsword');

    if (game && game.caverns) leaveCavern(game.caverns);
    if (game && game.cavernReturn) {
      const destination = game.cavernReturn;
      placeAtMouth(destination.x, destination.y);
      this._caveMouth = mouthScreenPos({
        x: destination.x,
        y: destination.y,
        w: destination.w || 100,
      });
      game.cavernReturn = null;
      game.cavern = null;
      game.cavernEnds = null;
      game.cavernExit = null;
    }
    void W;
    void H;
  }

  exit() {
    this._touchId = null;
    this._pointers.clear();
    this._actionGesture = null;
    this._hudClaimed.clear();
    this._joy.x = 0;
    this._joy.y = 0;
  }

  caveContext(W, H) {
    const snap = document.createElement('canvas');
    snap.width = W;
    snap.height = H;
    if (this._ctx) snap.getContext('2d').drawImage(this._ctx.canvas, 0, 0, W, H);
    return { backdrop: snap, mouth: this._caveMouth || { x: W / 2, y: H * 0.55, r: 40 } };
  }

  update(dt) {
    const dts = (dt > 50 ? 50 : dt) / 1000;
    this._t += dts;
    if (this._resolved && this._resolved.biome) {
      updateMorph(dts, this._joy);
      const loot = takePendingLoot();
      if (loot && this._game) {
        const inv = this._game.surfaceInv || (this._game.surfaceInv = []);
        if (loot.glint) addStack(inv, 'glint', loot.glint);
        if (loot.cores) addStack(inv, 'warpcore', loot.cores);
        if (loot.stacks) for (const stack of loot.stacks) addStack(inv, stack.id, stack.qty);
        if (loot.material > 0 && loot.materialId) {
          addStack(inv, loot.materialId, loot.material);
          raiseDanger(this._game, loot.material);
        }
      }
      const downed = getCombatHud().dead;
      if (downed && !this._wasDowned && this._game) this._game.surfaceInv = [];
      this._wasDowned = downed;
    }

    this._arrFade = isArriving() || isExiting() ? 0 : Math.min(1, (this._arrFade || 0) + dts / 0.5);
    const target = this._menuOpen ? 1 : 0;
    const menuRate = this._invPending || this._graphicsPending ? dts * 24 : dts * 12;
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
    this._invProg += (invTarget - this._invProg) * Math.min(1, dts * 12);
    if (Math.abs(invTarget - this._invProg) < 0.01) this._invProg = invTarget;
    const graphicsTarget = this._graphicsOpen ? 1 : 0;
    this._graphicsProg += (graphicsTarget - this._graphicsProg) * Math.min(1, dts * 12);
    if (Math.abs(graphicsTarget - this._graphicsProg) < 0.01)
      this._graphicsProg = graphicsTarget;
    const exitTarget = this._exitConfirm ? 1 : 0;
    this._exitProg += (exitTarget - this._exitProg) * Math.min(1, dts * 12);
    if (Math.abs(exitTarget - this._exitProg) < 0.01) this._exitProg = exitTarget;
    const wreckTarget = this._wreckConfirm ? 1 : 0;
    this._wreckProg += (wreckTarget - this._wreckProg) * Math.min(1, dts * 12);
    if (Math.abs(wreckTarget - this._wreckProg) < 0.01) this._wreckProg = wreckTarget;

    this._mouthInReach = enteredMouth();
    this._wreckInReach = wreckInReach();
  }

  _actOnWreck() {
    const site = this._wreckInReach;
    if (!site || !this._game) return false;
    const spec = generateMorphSpec(site.morphSeed);
    if (site.state === 'FUNCTIONAL') {
      if (!canEnterFoundMorph(site)) return true;
      const roster = this._game.morphs || (this._game.morphs = createRoster());
      const cap = hangarCapacity((this._game.ship && this._game.ship.hangarLevel) || 0);
      const outcome = claimOutcome(roster, cap);
      if (outcome.needsConfirm) {
        this._openWreckConfirm(site, spec, outcome.forfeits, cap);
        return true;
      }
      const result = claim(roster, spec, cap, false);
      if (result.ok && enterFoundMorph(site, spec)) wreckFloater(site, 'CLAIMED', '150,220,255');
      return true;
    }
    const resolved = this._resolved || this._resolveBody(this._game);
    const yieldResult = lootWreck(site, spec, (resolved && resolved.celestialKey) || null);
    if (!yieldResult) return true;
    if (yieldResult.spill > 0)
      wreckFloater(site, `+${yieldResult.spill} CARGO`, '247,179,77');
    else wreckFloater(site, 'SALVAGED', '200,200,210');
    return true;
  }

  _confirmWreckClaim() {
    const pending = this._wreckConfirm;
    this._wreckConfirm = null;
    if (!pending || !this._game || !canEnterFoundMorph(pending.site)) return;
    const result = claim(this._game.morphs, pending.spec, pending.cap, true);
    if (result.ok && enterFoundMorph(pending.site, pending.spec))
      wreckFloater(pending.site, 'CLAIMED', '150,220,255');
  }

  _enterCaveMouth() {
    const mouth = this._mouthInReach;
    if (mouth && !this._descending) {
      this._descending = true;
      forceDismount();
      const cav = cavernForMouth(mouth);
      const layout = layoutFromSeed(cav.seed);
      const biome = biomeForRolls(layout.biomeRoll, layout.variantRoll);
      if (this._game) {
        const ends = {
          entrance: surfaceEndpoint(cav.ends.entrance),
          exit: surfaceEndpoint(cav.ends.exit),
        };
        this._game.cavern = {
          instances: layout.instances,
          connectors: layout.connectors,
          seed: cav.seed,
          biome,
          entryKind: cav.entryKind,
        };
        this._game.cavernEnds = ends;
        this._game.cavernReturn = { ...ends[cav.entryKind] };
        // Compatibility for older transition/tests; canonical routing reads cavernEnds.
        this._game.cavernExit = { ...ends.exit };
        if (this._game.caverns) {
          const body = String((this._game.location && this._game.location.bodyId) || 'body');
          enterCavern(this._game.caverns, body, mouth, cav.seed);
        }
      }
      this._caveMouth = mouthScreenPos(mouth);
      this.requestTransition({
        to: 'cavern',
        location: { ...(this._game && this._game.location) },
        effect: 'cave',
      });
    }

    // Existing surface-exit falling edge. Kept here unchanged by this cavern contract pass.
    const exiting = isExiting();
    if (this._wasExiting && !exiting) {
      const game = this._game;
      if (game && game.surfaceInv && game.surfaceInv.length && game.ship && game.ship.cargo) {
        for (const stack of game.surfaceInv) addStack(game.ship.cargo, stack.id, stack.qty);
        game.surfaceInv = [];
      }
      this.requestTransition({
        to: 'flight',
        location: {
          ...(this._game && this._game.location),
          systemSeed: this._resolved ? this._resolved.systemSeed : 0,
          bodyId: this._resolved ? this._resolved.bodyId : null,
          fromSurface: true,
        },
        effect: 'ascent',
      });
    }
    this._wasExiting = exiting;
  }

  pointerDown(id, x, y) {
    if (isArriving() || isExiting()) return;
    const d = this._dpr || 1;
    const bx = x * d,
      by = y * d;
    const inRect = (rect) =>
      rect && bx >= rect.x && bx <= rect.x + rect.w && by >= rect.y && by <= rect.y + rect.h;
    if (this._wreckConfirm) {
      const rect = this._wreckRect;
      if (rect && inRect(rect.confirm)) {
        playUiConfirm();
        this._confirmWreckClaim();
      } else {
        playUiCancel();
        this._wreckConfirm = null;
      }
      this._hudClaimed.add(id);
      return;
    }
    if (this._exitConfirm) {
      const rect = this._exitRect;
      if (rect && inRect(rect.confirm)) {
        playUiConfirm();
        startSurfaceExit();
      } else playUiCancel();
      this._exitConfirm = false;
      this._hudClaimed.add(id);
      return;
    }
    if (this._graphicsOpen) {
      const hit = (this._graphicsItems || []).find(
        (item) => bx >= item.x && bx <= item.x + item.w && by >= item.y && by <= item.y + item.h,
      );
      if (hit) {
        const current = getGraphicsSettings();
        if (hit.id === 'resolution')
          setGraphicsSettings({
            surfaceResolution: nextSurfaceResolution(current.surfaceResolution),
          });
        else if (hit.id === 'distant')
          setGraphicsSettings({ distantTerrain: nextDistantTerrain(current.distantTerrain) });
        playUiTap();
      } else {
        this._graphicsOpen = false;
        playUiClose();
      }
      this._hudClaimed.add(id);
      return;
    }
    if (this._invOpen) {
      this._invOpen = false;
      playUiClose();
      this._hudClaimed.add(id);
      return;
    }
    if (this._menuOpen) {
      const hit = (this._menuItems || []).find(
        (item) => bx >= item.x && bx <= item.x + item.w && by >= item.y && by <= item.y + item.h,
      );
      if (hit) {
        playUiTap();
        this._onMenuItem(hit.id);
      } else playUiClose();
      this._menuOpen = false;
      this._hudClaimed.add(id);
      return;
    }
    if (inRect(this._barHit)) {
      this._menuOpen = true;
      playUiOpen();
      this._invPending = false;
      this._graphicsPending = false;
      this._hudClaimed.add(id);
      return;
    }
    if (inRect(this._btnHit)) {
      this._actionGesture = { id, x0: x, y0: y, x, y, t0: Date.now(), morphed: false };
      this._hudClaimed.add(id);
      return;
    }
    this._pointers.set(id, { x, y });
    if (this._touchId === null) {
      this._touchId = id;
      this._jx0 = x;
      this._jy0 = y;
    }
  }

  pointerMove(id, x, y) {
    if (isArriving() || isExiting()) return;
    const action = this._actionGesture;
    if (action && action.id === id) {
      action.x = x;
      action.y = y;
      this._tryActionMorph();
      return;
    }
    if (this._hudClaimed.has(id)) return;
    const pointer = this._pointers.get(id);
    if (pointer) {
      pointer.x = x;
      pointer.y = y;
    }
    if (id !== this._touchId) return;
    const radius = 46;
    let nx = (x - this._jx0) / radius,
      ny = (y - this._jy0) / radius;
    const magnitude = Math.hypot(nx, ny);
    if (magnitude > 1) {
      nx /= magnitude;
      ny /= magnitude;
    }
    const deadzone = 0.12;
    if (magnitude < deadzone) {
      this._joy.x = 0;
      this._joy.y = 0;
    } else {
      const scale = Math.min(1, (magnitude - deadzone) / (1 - deadzone)) / magnitude;
      this._joy.x = nx * magnitude * scale;
      this._joy.y = ny * magnitude * scale;
    }
  }

  pointerUp(id) {
    const action = this._actionGesture;
    if (action && action.id === id) {
      this._tryActionMorph();
      if (!action.morphed && !isArriving() && !isExiting()) this._onActionButton();
      this._actionGesture = null;
      this._hudClaimed.delete(id);
      return;
    }
    if (isArriving() || isExiting()) {
      this._hudClaimed.delete(id);
      this._pointers.delete(id);
      return;
    }
    if (this._hudClaimed.has(id)) {
      this._hudClaimed.delete(id);
      return;
    }
    this._pointers.delete(id);
    if (id === this._touchId) {
      this._touchId = null;
      this._joy.x = 0;
      this._joy.y = 0;
      const next = this._pointers.entries().next();
      if (!next.done) {
        const [nextId, pointer] = next.value;
        this._touchId = nextId;
        this._jx0 = pointer.x;
        this._jy0 = pointer.y;
      }
    }
  }

  _tryActionMorph() {
    const action = this._actionGesture;
    if (!action || action.morphed) return false;
    const held = Date.now() - action.t0;
    const dx = action.x - action.x0;
    const dy = action.y - action.y0;
    const extractor = extractorState();
    if (extractor && extractor.state === 'between') {
      if (Math.hypot(dx, dy) >= ACTION_DRAG_MIN_PX && held >= ACTION_DRAG_HOLD_MS) {
        recallExtractor();
        action.morphed = true;
        return true;
      }
      return false;
    }
    if (
      held < ACTION_DRAG_HOLD_MS ||
      Math.abs(dy) < ACTION_DRAG_MIN_PX ||
      Math.abs(dy) < ACTION_DRAG_DOMINANCE * Math.abs(dx)
    )
      return false;
    morphInput(dy < 0 ? 'up' : 'down');
    action.morphed = true;
    return true;
  }

  _openWreckConfirm(site, spec, forfeits, cap) {
    this._wreckConfirm = { site, spec, forfeits, cap };
    this._wreckLost = forfeits && forfeits.name ? 'LOSE ' + forfeits.name : 'LOSE YOUR MORPH';
    playUiOpen();
    this._exitConfirm = false;
    this._menuOpen = false;
    this._joy.x = 0;
    this._joy.y = 0;
    this._touchId = null;
  }

  _openExitConfirm() {
    this._exitConfirm = true;
    playUiOpen();
    this._menuOpen = false;
    this._joy.x = 0;
    this._joy.y = 0;
    this._touchId = null;
  }

  render(ctx, W, H, game) {
    const resolved = this._resolved || this._resolveBody(game);
    if (resolved.biome) {
      renderSurface(ctx, W, H, { time: this._t * 1000 });
      const hudFade = this._arrFade == null ? 1 : this._arrFade;
      if (hudFade > 0.01) {
        ctx.save();
        ctx.globalAlpha = hudFade;
        this._renderHud(ctx, W, H, resolved);
        ctx.restore();
      }
      if (this._exitProg > 0.001) {
        const cfg = W < H ? SURFACE_HUD_CFG.mobile : SURFACE_HUD_CFG.desktop;
        this._exitRect = renderExitConfirm(ctx, W, H, cfg, { progress: this._exitProg });
      } else this._exitRect = null;
      if (this._wreckProg > 0.001) {
        const cfg = W < H ? SURFACE_HUD_CFG.mobile : SURFACE_HUD_CFG.desktop;
        this._wreckRect = renderExitConfirm(ctx, W, H, cfg, {
          progress: this._wreckProg,
          title: 'CLAIM MORPH',
          subtitle: this._wreckLost || 'LOSE YOUR MORPH',
        });
      } else this._wreckRect = null;
      return;
    }
    ctx.fillStyle = '#0a0a0e';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#c08080';
    ctx.font = '600 13px monospace';
    ctx.fillText('no body in location — land from flight', Math.round(W / 2), Math.round(H / 2) - 8);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  _renderHud(ctx, W, H, resolved) {
    const portrait = W < H;
    const cfg = portrait ? SURFACE_HUD_CFG.mobile : SURFACE_HUD_CFG.desktop;
    const body = resolved.body || {};
    const type =
      body.type === 'moon'
        ? 'MOON'
        : String(body.planetType || '')
            .replace(/_/g, ' ')
            .toUpperCase();
    this._barHit = renderSurfaceTopBar(ctx, W, H, cfg, {
      name: body.name || 'UNKNOWN',
      type,
      hazard: deriveHazard(resolved.biome, resolved.hostile),
    });
    if (this._touchId !== null) {
      const d = this._dpr || 1;
      renderFloatingStick(ctx, cfg, this._jx0 * d, this._jy0 * d, this._joy.x, this._joy.y);
    }
    const combat = getCombatHud();
    const bx = W - (portrait ? 58 : 74);
    const by = H - (portrait ? 96 : 88);
    const tapR = cfg.btnR + 8;
    this._btnHit = { x: bx - tapR, y: by - tapR, w: tapR * 2, h: tapR * 2 };
    const extractor = extractorState();
    renderActionButton(ctx, cfg, bx, by, {
      mode: combat.inCombat ? 'combat' : 'idle',
      charge: combat.smash,
      weapon: combat.weapon,
      onFoot: isOnFoot(),
      extract: this._mouthInReach
        ? 'ENTER CAVERN'
        : this._wreckInReach
          ? this._wreckInReach.state === 'FUNCTIONAL'
            ? 'FUNCTIONAL MORPH — TAKE IT'
            : this._wreckInReach.state === 'CRITICAL'
              ? 'BURNING WRECK — RECOVER CARGO'
              : 'HUSK — SALVAGE'
          : extractor
            ? extractor.state === 'between'
              ? extractor.wave >= extractor.waves
                ? 'SEAM SPENT — DRAG TO RECALL'
                : `WAVE ${extractor.wave}/${extractor.waves} — DRAG TO RECALL`
              : null
            : inDepositZone() && !isFlying()
              ? 'ACTIVATE EXTRACTION'
              : null,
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
        distant: distantTerrainLabel(graphics.distantTerrain),
      });
      this._graphicsItems = result ? result.items : null;
    } else this._graphicsItems = null;
    if (this._invProg > 0.001)
      renderInventoryDropdown(ctx, W, H, cfg, {
        progress: this._invProg,
        items: (this._game && this._game.surfaceInv) || [],
      });
  }

  _onActionButton() {
    if (canTakeOff()) {
      this._openExitConfirm();
      return;
    }
    const combat = getCombatHud();
    if (combat.inCombat) {
      if (!isOnFoot()) requestSmash();
      return;
    }
    if (this._mouthInReach) {
      this._enterCaveMouth();
      return;
    }
    if (inDepositZone() && !isFlying()) {
      forceWalker();
      placeExtractor();
      return;
    }
    const extractor = extractorState();
    if (extractor && extractor.state === 'between') {
      if (extractor.wave >= extractor.waves) recallExtractor();
      else nextExtractionWave();
      return;
    }
    if (this._wreckInReach && this._actOnWreck()) return;
    if (isOnFoot()) enterMorph();
    else exitMorph();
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
}
