// ─────────────────────────────────────────────────────────────
// SurfaceScene: the ground you land on (Surface Integration Arc).
//
// FlightScene's LAND fires requestTransition({to:'surface'}) carrying
// game.location (systemSeed + bodyId); the runtime swaps to this scene, which
// REBUILDS the body from that spine address (nothing about the surface is
// persisted, it is regenerated from location every landing). Resolution mirrors
// FlightScene.loadSystem: getSystem(systemSeed) -> computeOrbits -> find the body
// by id -> its biome (moon type, else planetType) via CELESTIAL_TO_BIOME ->
// bodyVariant(systemSeed, bodyId, biome) into BIOME_VARIANTS. That variant's
// palette is what the terrain paints with.
//
// AS-BUILT: the faithful top-down terrain render (ported from
// prototypes/surface-view.html) fills the screen (renderSurface), the landed
// morph drives over it via the floating joystick, and the action button owns
// morphing (hold + vertical drag) plus contextual interactions (tap). The amber
// surface HUD renders on top (top bar, joystick visual, action button, settings
// menu; see [[Surface HUD]]). The runtime owns the canvas, loop, and input; this
// scene owns the render + the pointer routing. Leaving the atmosphere is an
// action-button tap in ship flight, followed by the TAKE OFF confirmation.
//
// See src/game/Scene.js, src/game/Runtime.js, src/space/flightScene.js,
// src/space/surfaceWorld.js, src/ui/surfaceHud.js, [[Surface Integration Arc]].
// ─────────────────────────────────────────────────────────────

import { Scene } from '../game/Scene.js';
import { addStack } from '../inventory/stacks.js';
import { ITEMS } from '../inventory/items.js';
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
  launchMorphDeparture,
  forfeitMorphWreck,
  surfaceKey,
  loadSurfaceVerdicts,
  storeSurfaceVerdicts,
  isOnFoot,
  forceDismount,
  enteredMouth,
  mouthScreenPos,
  placeAtMouth,
  cavernForMouth,
  recallExtractor,
  nextExtractionWave,
  extractorState,
  isArriving,
  canTakeOff,
  inDepositZone,
  isGroundedWalker,
  placeExtractor,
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
import { createRoster, claimOutcome, claim, equippedSpec } from '../game/morphRoster.js';
import { hangarSlotsFor, rollShiftK } from '../vessel/moduleEffects.js';
import { setWreckSessionTilt, wreckSpecOf } from './wreckSpec.js';
import { holdAdd } from '../inventory/hold.js';
import {
  getGraphicsSettings,
  nextSurfaceResolution,
  setGraphicsSettings,
  surfaceResolutionLabel,
} from '../game/graphicsSettings.js';

const ACTION_DRAG_HOLD_MS = 100;
const ACTION_DRAG_MIN_PX = 34;
const ACTION_DRAG_DOMINANCE = 1.35;

// merge a stack into an inventory list ([{ id, qty }]): bump the qty if present (capped), else push
export class SurfaceScene extends Scene {
  constructor() {
    super('surface');
    this._resolved = null; // { systemSeed, bodyId, body, biome, variantIdx, variant }
    this._ctx = null; // the render context, kept so caveContext can snapshot the frame
    this._caveMouth = null; // where the entered mouth sat on screen, for the transition
    this._mouthInReach = null; // the mouth the interact button would descend into
    this._wreckInReach = null; // the wreck site the interact button would act on
    this._wreckConfirm = null; // pending "this costs you the morph you are driving" prompt
    this._descending = false; // one transition per entry
    this._t = 0; // scene clock (seconds) — terrain/morph animation hangs off this next
    // floating joystick: drag anywhere on the canvas to drive (ported from the prototype)
    this._joy = { x: 0, y: 0 };
    this._touchId = null; // the ONE pointer bound to the joystick (first finger down)
    this._jx0 = 0;
    this._jy0 = 0;
    // Active non-HUD pointers are retained only so joystick ownership can hand off cleanly
    // when the driving finger lifts. Morph input no longer listens to canvas-wide swipes.
    this._pointers = new Map();
    // The action button owns one press at a time. A tap performs its contextual action;
    // holding and dragging vertically commits one morph command before release.
    this._actionGesture = null;
    // amber HUD: dpr (set by the runtime), the settings-menu state, and the
    // last-frame hit rects (buffer space) the pointer handlers route taps against.
    this._dpr = 1;
    this._menuOpen = false;
    this._menuProg = 0;
    this._invOpen = false; // inventory dropdown (on-person stash)
    this._invProg = 0;
    this._invPending = false; // INVENTORY selected: open after the menu finishes closing
    this._graphicsOpen = false; // persistent graphics settings dropdown
    this._graphicsProg = 0;
    this._graphicsPending = false; // SETTINGS selected: open after the menu closes
    this._graphicsItems = null;
    this._hudClaimed = new Set();
    this._barHit = null;
    this._btnHit = null;
    this._menuItems = null;
    // TAKE OFF confirm modal: armed by tapping the action button in ship flight. _exitRect
    // holds the last-frame CONFIRM/CANCEL hit rects (buffer space); _wasExiting edge-detects
    // the ascent finishing so the scene hands back to orbit.
    this._exitConfirm = false;
    this._exitProg = 0;
    this._exitRect = null;
    this._wasExiting = false;
    // WRECK CLAIM confirm modal, same shape as TAKE OFF above. _wreckConfirm holds the pending
    // { site, spec, forfeits, cap }; _wreckProg is its fade; _wreckRect the last-frame hit rects.
    this._wreckProg = 0;
    this._wreckRect = null;
    this._wreckLost = null;
  }

  // the runtime pushes buffer-px-per-client-px before each pointer event; the HUD
  // renders in buffer space, so taps convert client -> buffer with this.
  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  // Rebuild the landed body from game.location (the spine address). Pure + deterministic:
  // The biome of the body currently landed on, for the surface atmosphere bed
  // (read by the runtime when it swaps ambience). Null before enter() resolves.
  ambienceBiome() {
    return this._resolved ? this._resolved.biome : null;
  }

  // The movement-audio motion for this scene. The ROVER (ground form) and the STARSHIP
  // (flight form, morphS > 0.5) each get their own drive; the walker and on-foot have no
  // vehicle drive. Each tunes to SPEED (gain + rev), idling low when slow. Read each
  // frame by the runtime -> setMovement.
  shipMotion() {
    const m = shipFlightMotion();
    const boost = m.boost; // the booster level, in every form (rover blue flame, walker jets)
    // flight: full rev at ~200 u/s (cap 235), so it tops out just before absolute max
    if (m.flying) return { ship: 'starship', intensity: Math.min(1, m.speed / 200), boost };
    // rover: full rev at ~130 u/s (ground cap 150); 0 = at rest
    if (m.rover)
      return { ship: 'rover', intensity: Math.min(1, m.speed / 130), grounded: m.grounded, boost };
    return { ship: null, boost }; // walker / on-foot: no drive, but the booster still fires
  }

  // the same location always yields the same biome/variant, so nothing needs persisting.
  _resolveBody(game) {
    const loc = (game && game.location) || {};
    const systemSeed = (loc.systemSeed != null ? loc.systemSeed : 0) >>> 0;
    const bodyId = loc.bodyId != null ? loc.bodyId : null;
    let body = null;
    let hostile = false;
    if (bodyId != null) {
      const system = getSystem(systemSeed);
      hostile = !!(system && system.star && system.star.hostile);
      const bodies = computeOrbits(system, 0);
      body = bodies.find((b) => b.id === bodyId) || null;
    }
    // moon is a body type, not a planetType; everything else keys off planetType.
    const celestialKey = body ? (body.type === 'moon' ? 'moon' : body.planetType) : null;
    const biome = celestialKey ? CELESTIAL_TO_BIOME[celestialKey] : null;
    const variantIdx = biome ? bodyVariant(systemSeed, bodyId, biome) : 0;
    const variant = biome && BIOME_VARIANTS[biome] ? BIOME_VARIANTS[biome][variantIdx] : null;
    return { systemSeed, bodyId, body, biome, variantIdx, variant, hostile, celestialKey };
  }

  // ── Scene lifecycle ──
  enter(game, ctx, W, H) {
    this._ctx = ctx;
    this._game = game;
    // ── THE SESSION'S TILT (Grade Arc S8) ── the ENGINE + danger shift is
    // fixed at ENTRY: every wreck spec born this surface session rolls the
    // same world (wreckSpec.js owns the one birth). Danger ratcheting
    // mid-session moves the NEXT landing; an unclaimed wreck found again
    // after the galaxy hardened may roll higher -- the world moved on.
    const loc = (game && game.location) || {};
    setWreckSessionTilt(rollShiftK(game), loc.galaxySeed + '/' + loc.systemSeed + '/' + loc.bodyId);
    this._t = 0;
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
    if (game) game.surfaceInv = []; // each excursion starts with an empty on-person stash
    this._hudClaimed.clear();
    this._arrFade = 0; // HUD held back until the arrival descent completes
    this._resolved = this._resolveBody(game);
    if (this._resolved.biome) {
      // the equipped morph IS the body: hydrate before the surface builds its buffers, so
      // sizeMorphBuffers sees the right spec the first time rather than baking the issued
      // hero and being invalidated a frame later
      hydratePlayerMorph(this._game);
      createSurface(this._resolved.biome, this._resolved.variant);
      // AFTER createSurface: its resetMorphState clears exactly what this loads (S2)
      loadSurfaceVerdicts(this._game, surfaceKey(this._game && this._game.location));
      // Build the arrival cloud textures HERE, in the scene's enter(), rather than letting
      // them build lazily on the descent's first frame. Six-octave fbm at 220x220, three
      // textures on a normal world and ten on a gas giant, is a synchronous stall -- and the
      // descent is the one stretch of the game that is pure authored animation, so it is the
      // worst possible place to spend it. enter() is already a transition.
      primeArrivalClouds();
    }
    setPlayerWeapon((game.ship && game.ship.weapon) || 'greatsword'); // seed combat weapon from the persisted loadout
    // CLIMBING OUT: a cavern hands back the mouth it was entered by, and the player arrives
    // standing beside it on foot. Consumed here, so a later landing is a normal landing.
    // climbing out: no longer underground, whichever end was used
    if (game.caverns) leaveCavern(game.caverns);
    if (game.cavernReturn) {
      placeAtMouth(game.cavernReturn.x, game.cavernReturn.y);
      this._caveMouth = mouthScreenPos({
        x: game.cavernReturn.x,
        y: game.cavernReturn.y,
        w: game.cavernReturn.w || 100,
      });
      game.cavernReturn = null;
    }
    void ctx;
    void W;
    void H;
  }

  exit(game) {
    // the verdicts ride the game tree home before Runtime's scene-switch autosave fires,
    // which runs right after this returns -- the ordering is the whole persistence (S2)
    storeSurfaceVerdicts(game || this._game, surfaceKey((game || this._game || {}).location));
    this._touchId = null;
    this._pointers.clear();
    this._actionGesture = null;
    this._hudClaimed.clear();
    this._joy.x = 0;
    this._joy.y = 0;
  }

  /**
   * What the cave transition opens from: the frame being left, and where the mouth is in it.
   * The Runtime asks BEFORE teardown, and the position is captured at the moment of entry
   * rather than recomputed here -- by then the camera may already have moved off it.
   */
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
      // bank loot the wave-clear vacuum has swept to the player (surfaceWorld buffers it)
      const loot = takePendingLoot();
      if (loot && this._game) {
        // loot lands in the on-person stash (surfaceInv); stored to cargo back at the vessel
        const inv = this._game.surfaceInv || (this._game.surfaceInv = []);
        if (loot.glint) addStack(inv, 'glint', loot.glint);
        if (loot.cores) addStack(inv, 'warpcore', loot.cores);
        // whole stacks: wreck salvage arrives as items, not as a running count
        if (loot.stacks) for (const st of loot.stacks) addStack(inv, st.id, st.qty);
        // MATERIAL now comes from the EXTRACTOR, not from clearing any wave --
        // surfaceWorld pays out on a survived extraction wave and reports it here.
        // Ore comes out of the ground, so a worked-out seam yields nothing however
        // many fights happen on top of it.
        if (loot.material > 0 && loot.materialId) {
          addStack(inv, loot.materialId, loot.material);
          // Taking ore RATCHETS the danger meter for the whole galaxy. Nothing
          // brings it down but leaving, so every unit makes the rest of the galaxy
          // harder -- the greed dial.
          raiseDanger(this._game, loot.material);
        }
      }
      // going down drops the loot carried on your person -- the on-person stash is lost
      const downed = getCombatHud().dead;
      if (downed && !this._wasDowned && this._game) this._game.surfaceInv = [];
      this._wasDowned = downed;
    }
    // the surface HUD is held back through the arrival descent AND the exit ascent, then fades in
    this._arrFade = isArriving() || isExiting() ? 0 : Math.min(1, (this._arrFade || 0) + dts / 0.5);
    const target = this._menuOpen ? 1 : 0;
    // When a selection has queued either child panel, tuck the menu away fast so
    // the dropdown follows promptly -- no dead pause between the two.
    const menuRate = this._invPending || this._graphicsPending ? dts * 24 : dts * 12;
    this._menuProg += (target - this._menuProg) * Math.min(1, menuRate);
    if (Math.abs(target - this._menuProg) < 0.01) this._menuProg = target;
    // a menu selection that opens the inventory waits for the menu to finish
    // closing first, so the two top-bar dropdowns never render over each other
    if (this._invPending && this._menuProg <= 0.001) {
      this._invOpen = true;
      this._invPending = false;
    }
    if (this._graphicsPending && this._menuProg <= 0.001) {
      this._graphicsOpen = true;
      this._graphicsPending = false;
    }
    const itgt = this._invOpen ? 1 : 0;
    this._invProg += (itgt - this._invProg) * Math.min(1, dts * 12);
    if (Math.abs(itgt - this._invProg) < 0.01) this._invProg = itgt;
    const gtgt = this._graphicsOpen ? 1 : 0;
    this._graphicsProg += (gtgt - this._graphicsProg) * Math.min(1, dts * 12);
    if (Math.abs(gtgt - this._graphicsProg) < 0.01) this._graphicsProg = gtgt;
    // TAKE OFF confirm modal fade
    const etgt = this._exitConfirm ? 1 : 0;
    this._exitProg += (etgt - this._exitProg) * Math.min(1, dts * 12);
    if (Math.abs(etgt - this._exitProg) < 0.01) this._exitProg = etgt;
    // WRECK CLAIM confirm modal fade -- the same ease, so both modals feel like one thing
    const wtgt = this._wreckConfirm ? 1 : 0;
    this._wreckProg += (wtgt - this._wreckProg) * Math.min(1, dts * 12);
    if (Math.abs(wtgt - this._wreckProg) < 0.01) this._wreckProg = wtgt;
    // the surface ascent finishing (isExiting() falling edge) hands back to orbit, carrying the
    // landed body so the vessel re-parks where it left.
    // ── WALKING INTO A CAVE MOUTH (Cavern Integration Arc, Phase A) ─────────────────
    // The world answers whether the player is standing in an opening; the decision to
    // change scene is the scene's. A mouth carries the seed of the cavern behind it, so
    // the same hillside is the same place every time -- and layoutFromSeed turns that
    // number into rooms without anything being stored between visits.
    // the mouth in reach, if any: the BUTTON acts on it (Mac 2026-07-21, "use the interact
    // button for entering if within distance"). Walking in used to fire this automatically,
    // which meant a rule nobody could see -- in the rover it silently did nothing.
    this._mouthInReach = enteredMouth();
    // A wreck in reach, resolved the same way and on the same terms: on foot, at the
    // site, acted on by the BUTTON rather than by walking. See _onActionButton for why
    // it takes precedence over climbing back into your own machine.
    this._wreckInReach = wreckInReach();
    void 0;
  }

  /**
   * The interact button's WRECK job. Q6 splits a site three ways and so does this.
   *
   * Returns true if it consumed the press, so the caller can fall through to the normal
   * morph toggle when there is nothing here to act on.
   */
  _actOnWreck() {
    const site = this._wreckInReach;
    if (!site || !this._game) return false;
    // Born ONCE per site at the session seam (Grade Arc S8) so render, claim
    // and confirm all see the same machine under the same tilt.
    const spec = wreckSpecOf(site);

    // ── FUNCTIONAL: you take the MACHINE ────────────────────────────────────
    if (site.state === 'FUNCTIONAL') {
      // Validate before claim() mutates the roster. Claim + mount are synchronous and
      // no frame can observe the new identity while the old parked morph remains active.
      if (!canEnterFoundMorph(site)) return true;
      const roster = this._game.morphs || (this._game.morphs = createRoster());
      // capacity derives from the vessel's installed HANGAR modules. ship.hangarLevel --
      // the field this used to read -- was written NOWHERE, so capacity was permanently the
      // base and the module in the catalog bought nothing.
      const cap = hangarSlotsFor(
        this._game.ship && this._game.ship.modules,
        this._game.crew && this._game.crew.starfarers,
      );
      const outcome = claimOutcome(roster, cap);
      if (outcome.needsConfirm) {
        // A FULL ROSTER DOES NOT BLOCK THE CLAIM, IT PRICES IT -- and the price is the
        // machine being driven. That has to be asked, not assumed: a player can spend a
        // run acquiring a morph, and losing it to a button press they did not read is
        // unrecoverable. claim() refuses without `confirmed` for the same reason.
        this._openWreckConfirm(site, spec, outcome.forfeits, cap);
        return true;
      }
      // THE FREE-SLOT SWAP: the machine being left is STORED, not lost, so it extracts
      // itself -- flight form, off the surface, under its own power (Morph Design, the
      // 2026-07-23 supersession). Captured BEFORE claim() re-equips the roster, launched
      // BEFORE enterFoundMorph repoints the park to the claimed site: the departure flies
      // from where the old machine actually stands. The forfeit path in _confirmWreckClaim
      // deliberately does NOT launch -- a machine you lost has no self to extract.
      const leaving = equippedSpec(roster);
      const res = claim(roster, spec, cap, false);
      if (res.ok) {
        launchMorphDeparture(leaving);
        if (enterFoundMorph(site, spec)) wreckFloater(site, 'CLAIMED', '150,220,255');
      }
      return true;
    }

    // ── CRITICAL and HUSK: you take what is left ────────────────────────────
    // celestialKey is the body TYPE (moon / barren / scorched / ice / temperate), which
    // is what decides the material a hold was carrying. Resolve it rather than defaulting
    // to {}: a wreck on a body with no material spills nothing, and that should be
    // because the body has none, not because the lookup missed.
    // The `|| {}` fallback typed this as {} and lost celestialKey. _resolveBody always
    // returns the shape, so let it.
    const r = this._resolved || this._resolveBody(this._game);
    const y = lootWreck(site, spec, (r && r.celestialKey) || null);
    if (!y) return true; // already stripped; the press is still consumed
    // The two read differently on purpose. A husk gives you scrap. A critical wreck
    // gives you what it was CARRYING, which is where stats.storage stops being a number
    // on a sheet and becomes a pile on the ground.
    // NAME WHAT YOU TOOK (2026-07-24, Mac: a husk shows no loot popup). The
    // stacks were banking into the stash in silence -- 'SALVAGED' told you the
    // press had registered, not what came out of it, so a husk read as empty
    // even when it paid. wreckYield's own note is that the COMPOSITION carries
    // the story, so the floater says the composition.
    const took = (y.stacks || [])
      .filter((st) => st.qty > 0)
      .map((st) => `+${st.qty} ${((ITEMS[st.id] && ITEMS[st.id].name) || st.id).toUpperCase()}`);
    if (y.spill > 0) wreckFloater(site, `+${y.spill} CARGO`, '247,179,77');
    else if (took.length) wreckFloater(site, took.join('  '), '200,200,210');
    else wreckFloater(site, 'SALVAGED', '200,200,210');
    return true;
  }

  /** Confirmed: take the found machine and leave the one being driven behind. */
  _confirmWreckClaim() {
    const c = this._wreckConfirm;
    this._wreckConfirm = null;
    if (!c || !this._game || !canEnterFoundMorph(c.site)) return;
    const res = claim(this._game.morphs, c.spec, c.cap, true);
    if (res.ok) {
      // THE FORFEITED MACHINE STAYS PUT, like all the other wreckages (Mac). Before
      // enterFoundMorph repoints the park: the wreck stands where the machine stood.
      // FUNCTIONAL and claimable again -- at the same price as any other find, which is
      // the machine you are now driving. The free path launches a departure instead;
      // a lost machine has no self to extract, so this one stays.
      forfeitMorphWreck(c.forfeits);
      if (enterFoundMorph(c.site, c.spec)) wreckFloater(c.site, 'CLAIMED', '150,220,255');
    }
  }

  /** the interact button's cave job: descend into the mouth being stood at */
  _enterCaveMouth() {
    const mouth = this._mouthInReach;
    if (mouth && !this._descending) {
      this._descending = true;
      // ON FOOT ONLY UNDERGROUND (Mac 2026-07-22): the descent forces you out of the
      // morph. The machine parks at the mouth and waits; you climb down and fight the
      // cavern on foot with the rifle, and placeAtMouth puts you back on foot beside the
      // parked machine when you climb out. A no-op if already on foot.
      forceDismount();
      // PHASE C: the cavern is the one BETWEEN this mouth and its partner, so walking in
      // from either end finds the same place. An unpaired mouth opens its own dead end.
      const cav = cavernForMouth(mouth);
      const lay = layoutFromSeed(cav.seed);
      const biome = biomeForRolls(lay.biomeRoll, lay.variantRoll);
      if (this._game) {
        this._game.cavern = {
          instances: lay.instances,
          connectors: lay.connectors,
          seed: mouth.cavernSeed,
          biome,
        };
        // where to put the player back when they climb out again
        // where each end comes out: the entrance returns you here, the exit at the partner
        this._game.cavernReturn = { x: mouth.x, y: mouth.y, w: mouth.w };
        // PHASE D: what the player DID. The mouth is now found, and this cavern is where
        // they are -- so a session that ends underground resumes underground.
        if (this._game.caverns) {
          const body = String((this._game.location && this._game.location.bodyId) || 'body');
          enterCavern(this._game.caverns, body, mouth, cav.seed);
        }
        this._game.cavernExit = cav.partner
          ? { x: cav.partner.x, y: cav.partner.y, w: cav.partner.w }
          : null; // a dead end: both openings come back to the mouth you entered
      }
      // the mouth's screen position, captured NOW: the transition opens from where the
      // sinkhole actually is, and by the time the Runtime asks the camera may have moved.
      this._caveMouth = mouthScreenPos(mouth);
      this.requestTransition({
        to: 'cavern',
        location: { ...(this._game && this._game.location) },
        effect: 'cave',
      });
    }
    const exiting = isExiting();
    if (this._wasExiting && !exiting) {
      // returned to the vessel: stow the on-person stash into the ship cargo
      // through the HOLD DOOR (Grade Arc S5) -- the CARGO grade caps distinct
      // slots; whatever the hold refuses stays on-person, still droppable on
      // a down, so a small hold is a real constraint rather than a silent
      // eat.
      const g = this._game;
      if (g && g.surfaceInv && g.surfaceInv.length && g.ship && g.ship.cargo) {
        g.surfaceInv = g.surfaceInv.filter((s) => !holdAdd(g, s.id, s.qty));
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

  // ── floating joystick: first finger/cursor owns the stick; drag vector (radius 46 client
  //    px, magnitude-clamped, deadzone 0.12) -> joy in [-1,1]. Verbatim from the prototype. ──
  pointerDown(id, x, y) {
    if (isArriving() || isExiting()) return; // no control during the descent or the exit ascent
    // HUD presses (buffer-space hit rects from the last frame) are claimed before the
    // joystick, so touching the bar/button/menu never also drives the walker.
    const d = this._dpr || 1;
    const bx = x * d;
    const by = y * d;
    const inRect = (rc) => rc && bx >= rc.x && bx <= rc.x + rc.w && by >= rc.y && by <= rc.y + rc.h;
    if (this._wreckConfirm) {
      // the claim modal owns every tap: CONFIRM takes the machine, anything else backs out and
      // leaves the one being driven exactly where it is
      const r = this._wreckRect;
      if (r && inRect(r.confirm)) {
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
      // the TAKE OFF modal owns every tap: CONFIRM starts the exit, anything else dismisses it
      const r = this._exitRect;
      if (r && inRect(r.confirm)) {
        playUiConfirm();
        startSurfaceExit();
      } else {
        playUiCancel();
      }
      this._exitConfirm = false;
      this._hudClaimed.add(id);
      return;
    }
    if (this._graphicsOpen) {
      const hit = (this._graphicsItems || []).find(
        (it) => bx >= it.x && bx <= it.x + it.w && by >= it.y && by <= it.y + it.h,
      );
      if (hit) {
        const current = getGraphicsSettings();
        if (hit.id === 'resolution')
          setGraphicsSettings({
            surfaceResolution: nextSurfaceResolution(current.surfaceResolution),
          });
        playUiTap();
      } else {
        this._graphicsOpen = false;
        playUiClose();
      }
      this._hudClaimed.add(id);
      return;
    }
    if (this._invOpen) {
      // the inventory dropdown is read-only; any tap dismisses it
      this._invOpen = false;
      playUiClose();
      this._hudClaimed.add(id);
      return;
    }
    if (this._menuOpen) {
      // a tap on a row selects it; any tap closes the menu
      const hit = (this._menuItems || []).find(
        (it) => bx >= it.x && bx <= it.x + it.w && by >= it.y && by <= it.y + it.h,
      );
      if (hit) {
        playUiTap();
        this._onMenuItem(hit.id);
      } else {
        playUiClose();
      }
      this._menuOpen = false;
      this._hudClaimed.add(id);
      return;
    }
    if (inRect(this._barHit)) {
      this._menuOpen = true;
      playUiOpen();
      this._invPending = false; // reopening the menu cancels deferred dropdowns
      this._graphicsPending = false;
      this._hudClaimed.add(id);
      return;
    }
    if (inRect(this._btnHit)) {
      // Defer the contextual action until release. Movement while held is measured only
      // from this button press; a qualifying vertical drag transforms instead of tapping.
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
    if (id !== this._touchId) return; // only the bound finger drives the joystick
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
    const action = this._actionGesture;
    if (action && action.id === id) {
      // Re-check on release in case the finger crossed the drag threshold immediately
      // before lifting and no final pointerMove was delivered.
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
      // the driving finger lifted: drop the joystick. If another finger is still
      // down, hand driving to it so motion continues without a stutter.
      this._touchId = null;
      this._joy.x = 0;
      this._joy.y = 0;
      const next = this._pointers.entries().next();
      if (!next.done) {
        const [nextId, pointer] = next.value;
        this._touchId = nextId;
        this._jx0 = pointer.x; // re-anchor to the takeover finger so the stick doesn't jolt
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
    // RECALL IS A DRAG, NOT A TAP. Between waves the button still reads NEXT WAVE
    // and a tap still takes it; pulling off it recalls. The two share one control
    // at the moment the player is least composed -- right after a payout -- and
    // only one of them should be possible by accident. Pushing deeper is the cheap
    // gesture; leaving is the deliberate one, which is the right way round for a
    // mechanic whose whole tension is greed.
    //
    // Takes precedence over the morph drag: while an extractor is down and waiting,
    // a pull on this button can only sensibly mean "bring it home".
    const ex = extractorState();
    if (ex && ex.state === 'between') {
      if (Math.hypot(dx, dy) >= ACTION_DRAG_MIN_PX && held >= ACTION_DRAG_HOLD_MS) {
        recallExtractor();
        action.morphed = true; // consume the gesture so release is not also a tap
        return true;
      }
      return false; // no morphing mid-extraction; the drag belongs to recall
    }
    if (
      held < ACTION_DRAG_HOLD_MS ||
      Math.abs(dy) < ACTION_DRAG_MIN_PX ||
      Math.abs(dy) < ACTION_DRAG_DOMINANCE * Math.abs(dx)
    ) {
      return false;
    }
    morphInput(dy < 0 ? 'up' : 'down');
    action.morphed = true;
    return true;
  }

  /**
   * Arm the claim confirmation. Mirrors _openExitConfirm, because a modal that owns the frame
   * has to own it the same way every time: drop the stick, close the menu, and make sure the
   * other modal is not left standing behind this one.
   */
  _openWreckConfirm(site, spec, forfeits, cap) {
    this._wreckConfirm = { site, spec, forfeits, cap };
    // The subtitle is captured HERE and held for the whole fade. It used to be read off
    // _wreckConfirm at draw time, and _confirmWreckClaim nulls that the instant CONFIRM is
    // pressed -- so for the ~330ms the panel spends easing out, every dismissal swapped the
    // forfeited machine's NAME for the generic fallback, in front of the player, every time.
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
    this._menuOpen = false; // the modal owns the frame; never leave the settings menu behind it
    this._joy.x = 0; // drop the stick -- the modal owns the frame, nothing drifts into the ascent
    this._joy.y = 0;
    this._touchId = null;
  }

  render(ctx, W, H, game) {
    const r = this._resolved || this._resolveBody(game);
    if (r.biome) {
      // faithful voxel terrain (height + render layers in surfaceWorld). Camera is the
      // module's establishing default until the traversal slice adds drive controls.
      renderSurface(ctx, W, H, { time: this._t * 1000 });
      const hf = this._arrFade == null ? 1 : this._arrFade; // hidden through arrival, fades in
      if (hf > 0.01) {
        ctx.save();
        ctx.globalAlpha = hf;
        this._renderHud(ctx, W, H, r);
        ctx.restore();
      }
      // the TAKE OFF confirm modal renders above the HUD at full alpha (it owns the frame while open)
      if (this._exitProg > 0.001) {
        const cfg = W < H ? SURFACE_HUD_CFG.mobile : SURFACE_HUD_CFG.desktop;
        this._exitRect = renderExitConfirm(ctx, W, H, cfg, { progress: this._exitProg });
      } else {
        this._exitRect = null;
      }
      // THE CLAIM CONFIRMATION. Same renderer, same frame ownership: a full hangar does not
      // block the claim, it PRICES it, and the price has to be said out loud before it is
      // paid. The machine being forfeited is named, because "your current morph" is not an
      // answer when the roster holds several and you are standing on foot beside a wreck.
      if (this._wreckProg > 0.001) {
        const cfg = W < H ? SURFACE_HUD_CFG.mobile : SURFACE_HUD_CFG.desktop;
        this._wreckRect = renderExitConfirm(ctx, W, H, cfg, {
          progress: this._wreckProg,
          title: 'CLAIM MORPH',
          subtitle: this._wreckLost || 'LOSE YOUR MORPH',
        });
      } else {
        this._wreckRect = null;
      }
    } else {
      ctx.fillStyle = '#0a0a0e';
      ctx.fillRect(0, 0, W, H);
      const cx = Math.round(W / 2);
      const cy = Math.round(H / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#c08080';
      ctx.font = '600 13px monospace';
      ctx.fillText('no body in location — land from flight', cx, cy - 8);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
  }

  // ── amber surface HUD: top bar (taps open the settings menu), the floating
  //    joystick drawn at the live touch point, and the bottom-right action button
  //    (combat charge ring / idle). Hit rects are stashed for the pointer router. ──
  _renderHud(ctx, W, H, r) {
    const portrait = W < H;
    const cfg = portrait ? SURFACE_HUD_CFG.mobile : SURFACE_HUD_CFG.desktop;
    const body = r.body || {};
    const type =
      body.type === 'moon'
        ? 'MOON'
        : String(body.planetType || '')
            .replace(/_/g, ' ')
            .toUpperCase();
    const info = { name: body.name || 'UNKNOWN', type, readout: deriveHazard(r.biome, r.hostile) };

    this._barHit = renderSurfaceTopBar(ctx, W, H, cfg, info);

    if (this._touchId !== null) {
      const d = this._dpr || 1;
      renderFloatingStick(ctx, cfg, this._jx0 * d, this._jy0 * d, this._joy.x, this._joy.y);
    }

    const c = getCombatHud();
    const bx = W - (portrait ? 58 : 74);
    const by = H - (portrait ? 96 : 88);
    const tapR = cfg.btnR + 8;
    this._btnHit = { x: bx - tapR, y: by - tapR, w: tapR * 2, h: tapR * 2 };
    const exs = extractorState();
    renderActionButton(ctx, cfg, bx, by, {
      mode: c.inCombat ? 'combat' : 'idle',
      charge: c.smash,
      weapon: c.weapon,
      onFoot: isOnFoot(),
      // between waves the button pushes on; the DRAG recalls. A gesture hidden on a
      // control that already does something else would never be found, so it is
      // stated whenever it is available.
      // The wreck prompt rides the extraction label slot. They share one control and can
      // never be live together -- one needs a deposit ring underfoot, the other a
      // derelict within reach -- and the alternative is a second text line competing for
      // the same few pixels. The state IS the prompt, because the state is the promise:
      // Q6 makes reading it on approach the decision the player is being asked to make.
      // ENTER CAVERN is checked FIRST, matching _onActionButton's precedence: at a mouth
      // the button descends before any other job, so its prompt has to win the slot too.
      // Any form -- a machine at the rim enters the same as on foot, because it cannot
      // drive in. A label the handler contradicts is worse than no label.
      extract: this._mouthInReach
        ? 'ENTER CAVERN'
        : this._wreckInReach
          ? this._wreckInReach.state === 'FUNCTIONAL'
            ? 'FUNCTIONAL MORPH — TAKE IT'
            : this._wreckInReach.state === 'CRITICAL'
              ? 'BURNING WRECK — RECOVER CARGO'
              : 'HUSK — SALVAGE'
          : exs
            ? exs.state === 'between'
              ? exs.wave >= exs.waves
                ? 'SEAM SPENT — DRAG TO RECALL'
                : `WAVE ${exs.wave}/${exs.waves} — DRAG TO RECALL`
              : null
            : // the extraction prompt shows in the WALKER only (Mac, 2026-07-23:
              // "still wanted the begin extraction, just only prompt during walker
              // form") -- the same isGroundedWalker the encounter seal reads, so
              // the prompt can never offer what the seal would refuse. Rover,
              // ship, and foot see no prompt over a seam.
              inDepositZone() && isGroundedWalker()
              ? 'ACTIVATE EXTRACTION'
              : null,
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

  // action button tap: in ship flight, arm TAKE OFF confirmation. Otherwise perform the
  // current contextual interaction. Holding + dragging this same button is handled above
  // and morphs without firing the tap action on release.
  _onActionButton() {
    if (canTakeOff()) {
      this._openExitConfirm();
      return;
    }
    const c = getCombatHud();
    if (c.inCombat) {
      if (!isOnFoot()) requestSmash(); // morph-combat: the charged coup. On foot: no ability.
      return;
    }
    // AT A CAVE MOUTH, the button DESCENDS -- in any form, overriding the suit toggle
    // (Mac, 2026-07-21: "the interaction button should be used for entering. Overriding
    // the dismount"). This is checked before everything else on the ground because it is
    // the most deliberate act available and the rarest place to be standing: a machine
    // cannot drive into the hole, so the button is the only way through. enteredMouth
    // returns the mouth in reach regardless of form.
    if (this._mouthInReach) {
      this._enterCaveMouth();
      return;
    }
    // Standing in a deposit ring the button ACTIVATES EXTRACTION -- in the
    // WALKER form only (Mac, 2026-07-23), gated on the same isGroundedWalker
    // the encounter seal and the prompt read. This supersedes the 2026-07-21/22
    // any-ground-form + forceWalker design: you morph first, then begin; the
    // button never transitions the form for you.
    if (inDepositZone() && isGroundedWalker()) {
      placeExtractor();
      return;
    }
    // Between waves the button pushes on, or recalls once the seam is spent. It is
    // NOT offered during a wave -- there the button is the weapon, so leaving is
    // not refused with a message, it simply is not there.
    const ex = extractorState();
    if (ex && ex.state === 'between') {
      if (ex.wave >= ex.waves) recallExtractor();
      else nextExtractionWave();
      return;
    }
    // Standing at a wreck, on foot, the button acts on the WRECK. Same precedence
    // reasoning as the deposit ring above: it is the rarer, more deliberate act, and you
    // crossed open ground on foot to be here. Without this the default below would fire
    // instead, which on foot means climbing back into your own machine -- the exact
    // opposite of what standing next to a derelict asks for.
    if (this._wreckInReach && this._actOnWreck()) return;
    // out of combat: the morph <-> on-foot toggle (exit the suit / climb back in)
    if (isOnFoot()) enterMorph();
    else exitMorph();
  }

  // Top-bar rows. Dropdowns open only after the menu has animated closed, so
  // panels never overlap and the selected setting applies immediately.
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
