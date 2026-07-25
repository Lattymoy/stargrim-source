// shipPanelController — drives the in-game SHIP menu (the expandable panel that
// opens from the cockpit HUD's SHIP bay). This is the prototype host
// (prototypes/ship-panel.html) ported 1-to-1 into a controller the CockpitHud
// owns: it holds the modular ship + crew + view + the BUILD subtab state, steps
// the crew + open/close easing each frame, renders renderShipPanel, and consumes
// pointer input (pan / crew deploy-store / module place-move-remove).
//
// Pointer coords arrive already in canvas/device-px space (the Runtime passes
// clientX*dpr), matching renderShipPanel's W/H space — so hit-testing uses them
// directly against the layout renderShipPanel hands back.

import { renderShipPanel } from './shipPanel.js';
import { MODULES, hasSeat, moduleAt, placeValid, removeValid } from '../vessel/moduleModel.js';
import {
  syncCrewToRoster,
  stepCrew,
  stepCarry,
  crewAt,
  placeCrew,
  storeCrew,
} from './vesselCrew.js';
import { crewPortrait } from './crewPortrait.js';
import { renderHangarPanel } from './hangarPanel.js';
import { renderWorkshopPanel } from './workshopPanel.js';
import { refineOnce, forgePlus } from '../inventory/refining.js';
import { equip } from '../game/morphRoster.js';
import { spendStack } from '../inventory/stacks.js';

// How long after a tap a second one still counts as a DOUBLE tap.
// MEASURED, not guessed (bug 2026-07-24, Mac: "double tap isn't working for
// anything"): the first value here was 0.32s, and an end-to-end sweep of the
// real HUD showed 150ms and 250ms opening the card while 350ms and slower
// silently did NOTHING. A natural double-tap runs 300-500ms, so most real
// attempts fell outside the window and the gesture looked broken everywhere it
// was wired. 0.5s is the usual upper bound for double-tap recognition and
// still leaves two deliberate taps distinct.
const DOUBLE_TAP_S = 0.5;
import {
  hangarSlotsFor,
  canPlace,
  isUnlocked,
  nextUpgradeCost,
  findModule,
  GRADED_TYPES,
} from '../vessel/moduleEffects.js';
import {
  playUiOpen,
  playUiClose,
  playUiConfirm,
  playUiError,
  playUiTap,
} from '../audio/uiAudio.js';

const MODULE_KEYS = Object.keys(MODULES);

export class ShipPanelController {
  constructor(game) {
    // BOUND BY REFERENCE to game.ship.modules, so every push/splice the BUILD tab makes
    // lands in run state and the surface's hangar-capacity read sees it. This array was
    // private and born empty before 2026-07-23 -- the layout died with the session.
    // The bare-[] fallback keeps headless construction (tests) working.
    this.ship = (game && game.ship && game.ship.modules) || [];
    this._game = game || null; // the hangar view reads the roster off it (S6)
    // THE CREW ARE THE STARFARERS (Unification Arc S1): figures reconcile
    // against the roster, seats restored from each record's own `seat`.
    this.crew = syncCrewToRoster([], this.ship, this._roster());

    this._open = false; // target state (toggled by the SHIP bay)
    this._progress = 0; // eased 0..1 open amount
    this._t = 0; // animation clock (seconds)
    this._last = 0; // perf timestamp for dt

    this.view = { x: 0, y: 0 };

    // crew carry/deploy/store
    this.carry = -1;
    this.carryPt = null;
    this.carryLift = null;
    this.dropMod = -1;

    // BUILD subtab
    this.tab = 'CREW';
    this.buildDrag = null;
    this.buildGhost = null;
    this.palettePending = null;
    this.paletteDrag = null;
    this.removeHint = false;

    // strip (crew dock) scrolling
    this.stripPending = null;
    this.stripDrag = null;

    // pan
    this.drag = null;

    // last pointer in canvas px (pointerUp gets no coords)
    this._pt = { x: 0, y: 0 };

    // persistent opts so renderShipPanel hands the layout back for hit-testing
    this.opts = {
      progress: 0,
      title: 'SHIP',
      view: this.view,
      t: 0,
      crew: this.crew,
      carry: -1,
      carryPt: null,
      carryLift: null,
      dropMod: -1,
      tab: 'CREW',
      buildGhost: null,
      removeHint: false,
      buildScroll: 0,
      portraits: [],
      portraitScroll: 0,
      storeHint: false,
      layout: null,
    };
    // ── HANGAR VIEW (S6): the first module feature panel. `hangar` truthy while open;
    // `_hangarRects` the last-frame hit rects. Closed by BACK, tab switch, or panel close.
    this.hangar = false;
    this._hangarRects = null;
    // ── WORKSHOP VIEW (S6): the second feature panel, the hangar's sibling.
    this.workshop = false;
    this._workshopRects = null;
    // ── THE INFO POPUP (Module Unlock Arc S3, Mac) ── a DOUBLE tap on a chip
    // opens it; a single tap still buys the next step. `_tapAt` remembers the
    // last chip and when, so the second tap is recognised without swallowing
    // the first one's purchase.
    this.info = null;
    this._tapAt = { chip: -1, t: -1 };
  }

  // A crew member STATIONED at any hangar module. The gate on every hangar action: an
  // unmanned bay shows its slots and does nothing (Mac: "a crew member must be stationed
  // to access the hangar features").
  hangarCrewed() {
    return this.crew.some(
      (k) => !k.stored && this.ship[k.home] && this.ship[k.home].type === 'hangar',
    );
  }

  /**
   * Upgrade a placed graded module one rung -- FREE for now (Mac, Q11,
   * 2026-07-24). Pure action, headlessly testable: refuses an unplaced or
   * structural type and the S+ cap with the error tone, climbs with confirm.
   */
  /** Open the module information popup (double tap). */
  openInfo(type) {
    if (!MODULES[type]) return null;
    const unlocks = this._unlocks();
    // STRUCTURAL pieces are never graded, never locked and never bought --
    // saying "LOCKED / AT THE CEILING" about a corridor is nonsense (audit
    // 2026-07-24k). The popup says what they actually are.
    const structural = !GRADED_TYPES.includes(type);
    this.info = {
      type,
      structural,
      name: MODULES[type].name,
      grade: structural ? null : unlocks[type] || null,
      next: structural ? null : nextUpgradeCost(unlocks, type),
      placed: !!findModule(this.ship, type),
      seated: !!(this._roster() || []).find((sf) => sf && sf.alive && sf.seat === type),
    };
    playUiOpen();
    return this.info;
  }

  closeInfo() {
    if (!this.info) return;
    this.info = null;
    playUiTap();
  }

  /** The vessel's unlock ledger (which module types this run owns, and at what grade). */
  _unlocks() {
    const ship = this._game && this._game.ship;
    if (!ship) return {};
    if (!ship.unlocks) ship.unlocks = { command: 'E' };
    return ship.unlocks;
  }

  /**
   * THE ONE UPGRADE DOOR (Module Unlock Arc). A locked type's first purchase
   * UNLOCKS it at E -- which makes its chip draggable, it does not place it;
   * the player still chooses where it goes. Every step after climbs the
   * ladder. Costs are RAW materials, spent from the hold.
   * @returns {{ok: boolean, grade?: string, unlocked?: boolean, reason?: string}}
   */
  upgradeType(type) {
    const unlocks = this._unlocks();
    const cost = nextUpgradeCost(unlocks, type);
    if (!cost) {
      playUiError();
      return { ok: false, reason: unlocks[type] ? 'at-ceiling' : 'not-upgradable' };
    }
    const hold = (this._game && this._game.ship && this._game.ship.cargo) || [];
    if (!spendStack(hold, cost.id, cost.qty)) {
      playUiError();
      return { ok: false, reason: 'short-materials', grade: cost.grade };
    }
    const unlocking = !isUnlocked(unlocks, type);
    unlocks[type] = cost.grade;
    // a PLACED module wears the grade its ledger entry just bought
    const m = findModule(this.ship, type);
    if (m) m.grade = cost.grade;
    playUiConfirm();
    return { ok: true, grade: cost.grade, unlocked: unlocking };
  }

  workshopCrewed() {
    return this.crew.some(
      (k) => !k.stored && this.ship[k.home] && this.ship[k.home].type === 'workshop',
    );
  }

  openWorkshop() {
    if (this.workshop) return;
    this.workshop = true;
    playUiOpen();
  }

  closeWorkshop() {
    if (!this.workshop) return;
    this.workshop = false;
    this._workshopRects = null;
    // ── THE INFO POPUP (Module Unlock Arc S3, Mac) ── a DOUBLE tap on a chip
    // opens it; a single tap still buys the next step. `_tapAt` remembers the
    // last chip and when, so the second tap is recognised without swallowing
    // the first one's purchase.
    this.info = null;
    this._tapAt = { chip: -1, t: -1 };
    playUiTap();
  }

  /** Refine one unit of a raw material -- pure action, headlessly testable. */
  workshopRefine(rawId) {
    if (!this.workshopCrewed()) {
      playUiError();
      return { ok: false, reason: 'unmanned' };
    }
    const r = refineOnce(this._game, rawId);
    if (r.ok) playUiConfirm();
    else playUiError();
    return r;
  }

  /** Climb the forge one plus -- pure action, headlessly testable. */
  workshopForge() {
    if (!this.workshopCrewed()) {
      playUiError();
      return { ok: false, reason: 'unmanned' };
    }
    const r = forgePlus(this._game);
    if (r.ok) playUiConfirm();
    else playUiError();
    return r;
  }

  openHangar() {
    if (this.hangar) return;
    this.hangar = true;
    playUiOpen();
  }
  closeHangar() {
    if (!this.hangar) return;
    this.hangar = false;
    this._hangarRects = null;
    // ── WORKSHOP VIEW (S6): the second feature panel, the hangar's sibling.
    this.workshop = false;
    this._workshopRects = null;
    // ── THE INFO POPUP (Module Unlock Arc S3, Mac) ── a DOUBLE tap on a chip
    // opens it; a single tap still buys the next step. `_tapAt` remembers the
    // last chip and when, so the second tap is recognised without swallowing
    // the first one's purchase.
    this.info = null;
    this._tapAt = { chip: -1, t: -1 };
    playUiClose();
  }

  /**
   * Tap slot i in the hangar view. Pure action, headlessly testable: equips a FILLED slot
   * when the bay is crewed; everything else is a refusal with the error tone. Takes effect
   * on the next surface entry via hydratePlayerMorph -- the cockpit has no body to swap.
   * @returns {boolean} whether an equip happened
   */
  hangarTapSlot(i) {
    const roster = this._game && this._game.morphs;
    if (!roster) return false;
    if (!this.hangarCrewed() || i < 0 || i >= roster.slots.length) {
      playUiError();
      return false;
    }
    if (roster.equipped === i) {
      playUiTap(); // already equipped: acknowledged, not an error
      return false;
    }
    equip(roster, i);
    playUiConfirm();
    return true;
  }

  get active() {
    return this._open || this._progress > 0.001;
  }

  /** The living roster this panel draws its people from. */
  _roster() {
    return (this._game && this._game.crew && this._game.crew.starfarers) || [];
  }

  /** Re-reconcile figures with the roster (hires, deaths and injuries land here). */
  syncCrew() {
    this.crew = syncCrewToRoster(this.crew, this.ship, this._roster());
    if (this.carry >= this.crew.length) this.carry = -1;
    return this.crew;
  }

  open() {
    if (this._open) return;
    this._open = true;
    this.syncCrew();
    playUiOpen();
  }
  close() {
    if (!this._open) return;
    this._open = false;
    this.hangar = false;
    this._hangarRects = null;
    // ── WORKSHOP VIEW (S6): the second feature panel, the hangar's sibling.
    this.workshop = false;
    this._workshopRects = null;
    // ── THE INFO POPUP (Module Unlock Arc S3, Mac) ── a DOUBLE tap on a chip
    // opens it; a single tap still buys the next step. `_tapAt` remembers the
    // last chip and when, so the second tap is recognised without swallowing
    // the first one's purchase.
    this.info = null;
    this._tapAt = { chip: -1, t: -1 };
    playUiClose();
  }
  toggle() {
    if (this._open) this.close();
    else this.open();
  }

  // ── per-frame step + render (called by the CockpitHud controller) ──
  render(ctx, W, H, cfg) {
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const dt = this._last ? Math.min(0.05, now - this._last) : 0;
    this._last = now;
    this._t += dt;

    // ease open/closed
    const target = this._open ? 1 : 0;
    const sp = dt * 6;
    if (this._progress < target) this._progress = Math.min(target, this._progress + sp);
    else if (this._progress > target) this._progress = Math.max(target, this._progress - sp);

    if (this._progress <= 0.001 && !this._open) return; // fully closed — nothing to draw

    // crew animation (skip the carried one)
    stepCrew(this.crew, dt, this.carry);
    if (this.carry >= 0 && this.carryLift && this.carryPt)
      stepCarry(this.carryLift, this.carryPt.col, this.carryPt.row, dt, 1.0);

    const o = this.opts;
    o.progress = this._progress;
    o.t = this._t;
    o.view = this.view;
    o.crew = this.crew;
    o.carry = this.carry;
    o.carryPt = this.carryPt;
    o.carryLift = this.carryLift;
    o.dropMod = this.dropMod;
    o.tab = this.tab;
    // the palette needs to know which graded modules stand PLACED so a chip
    // can wear its grade and switch to the UPGRADE job (Grade Arc S5)
    o.placedByType = {};
    // the palette reads the LEDGER (what this run owns) and the live price of
    // each next step, so a locked chip can show what it would cost
    o.unlocks = this._unlocks();
    o.info = this.info;
    o.nextCost = {};
    for (const t of GRADED_TYPES) {
      const m = findModule(this.ship, t);
      if (m) o.placedByType[t] = m;
      const c = nextUpgradeCost(o.unlocks, t);
      if (c) o.nextCost[t] = c;
    }
    o.buildGhost = this.buildGhost;
    o.removeHint = this.removeHint;
    // ── THE PORTRAITS ARE THE CREW (2026-07-24, Mac) ────────────────────────
    // The original defect was real: shipPanel's painter reads `entry.portrait`
    // and this wrote `img: null`, so the real-portrait branch was unreachable
    // and every slot drew the generic silhouette.
    //
    // THE FIRST FIX WAS WRONG and is corrected here. It read faces AND
    // callsigns from game.crew.starfarers[i] -- but that roster holds ONE
    // starfarer (the seeded starter), while this.crew holds one
    // record per work-seat. So seat 0 got a face and every other seat got
    // null, and worse, it overwrote the numeric callsign the constructor
    // assigns ('01', '02', ...) with an empty string on every seat but the
    // first. It broke working labels to add faces that could not exist.
    //
    // A ship crew member is CREW, not a starfarer: identified by callsign, not
    // recruited. So the callsign is the record's own, and the face is
    // generated from that same callsign -- deterministic, distinct per seat,
    // and true to what the person actually is.
    o.portraits = this.crew.map((k) => {
      const sf = this._recordOf(k);
      return {
        placed: !k.stored,
        moduleName: k.stored ? null : MODULES[this.ship[k.home].type].name,
        callsign: k.callsign,
        // the RECORD is the person now: the portrait keys off it, and an
        // injured hand reads as injured wherever they are standing
        injured: !!(sf && sf.injured),
        // the record first (its sfId is the stable identity, and the station
        // resolves the same person to the same key); the crew record itself is
        // the fallback, which carries sfId too
        portrait: crewPortrait(sf || k),
      };
    });

    renderShipPanel(ctx, W, H, cfg, this.ship, o);
    if (this.workshop && this.tab === 'CREW') {
      this._workshopRects = renderWorkshopPanel(ctx, W, H, cfg, {
        progress: this._progress,
        t: o.t,
        game: this._game,
        crewed: this.workshopCrewed(),
      });
    }
    // the hangar view draws over the grid in the same chrome, and hands back its hit rects
    if (this.hangar && this.tab === 'CREW') {
      this._hangarRects = renderHangarPanel(ctx, W, H, cfg, {
        progress: this._progress,
        t: o.t,
        roster: (this._game && this._game.morphs) || { slots: [], equipped: -1 },
        cap: hangarSlotsFor(this.ship, this._roster()),
        crewed: this.hangarCrewed(),
      });
    } else {
      this._hangarRects = null;
    }
  }

  // ── hit-testing against the handed-back layout (canvas px) ──
  _cell(bx, by) {
    const L = this.opts.layout;
    if (!L) return null;
    const ty = L.panelTop - L.panelTopFull;
    return { col: (bx - L.baseX) / L.cs, row: (by - ty - L.baseY) / L.cs };
  }
  _inStrip(bx, by) {
    const L = this.opts.layout;
    if (!L || !L.strip) return false;
    const ty = L.panelTop - L.panelTopFull;
    const s = L.strip;
    const y = by - ty;
    return bx >= s.x && bx <= s.x + s.w && y >= s.y && y <= s.y + s.h;
  }
  _stripSlot(bx) {
    const s = this.opts.layout && this.opts.layout.strip;
    if (!s) return -1;
    const startX = s.x + s.padX - s.scroll;
    const i = Math.floor((bx - startX) / s.pitch);
    if (i < 0 || i >= s.count) return -1;
    const slotX = startX + i * s.pitch;
    return bx >= slotX && bx <= slotX + s.iconW ? i : -1;
  }
  _tabAt(bx, by) {
    const tabs = this.opts.layout && this.opts.layout.tabs;
    if (!tabs) return null;
    const ty = this.opts.layout.panelTop - this.opts.layout.panelTopFull;
    const y = by - ty;
    for (const k of ['crew', 'build']) {
      const r = tabs[k];
      if (bx >= r.x && bx <= r.x + r.w && y >= r.y && y <= r.y + r.h)
        return k === 'crew' ? 'CREW' : 'BUILD';
    }
    return null;
  }
  _inPalette(bx, by) {
    const pl = this.opts.layout && this.opts.layout.palette;
    if (!pl) return false;
    const ty = this.opts.layout.panelTop - this.opts.layout.panelTopFull;
    const y = by - ty;
    return bx >= pl.x && bx <= pl.x + pl.w && y >= pl.y && y <= pl.y + pl.h;
  }
  _paletteChip(bx) {
    const pl = this.opts.layout && this.opts.layout.palette;
    if (!pl) return -1;
    const startX = pl.x + pl.padX - pl.scroll;
    const i = Math.floor((bx - startX) / pl.pitch);
    if (i < 0 || i >= pl.count) return -1;
    const chipX = startX + i * pl.pitch;
    return bx >= chipX && bx <= chipX + pl.chipW ? i : -1;
  }
  _dropTarget(c) {
    const mi = moduleAt(this.ship, Math.floor(c.col), Math.floor(c.row));
    if (mi < 0) return -1;
    const m = this.ship[mi];
    // NO SEAT, NO OPERATOR: a module with no work pose is capacity-only, so
    // it cannot be manned -- and must not earn a stationed-hand bonus by
    // accepting one (audit 2026-07-24i: CARGO was taking a P5+ grade step
    // from a hand at a post that does not exist).
    if (!hasSeat(m.type)) return -1;
    const taken = this.crew.some((k, j) => j !== this.carry && !k.stored && k.home === mi);
    return taken ? -1 : mi;
  }
  /** The starfarer record behind a figure. */
  _recordOf(k) {
    return this._roster().find((sf) => sf && sf.id === k.sfId) || null;
  }

  /**
   * Seat a figure at a module AND stamp the record that owns the seat.
   * ONE HAND PER POST is enforced here, not just at the drop target: whoever
   * held this post is relieved first, so the invariant is true however the
   * seat was taken.
   */
  _seat(k, modIdx) {
    const m = this.ship[modIdx];
    if (!m || !hasSeat(m.type)) return false;
    for (const other of this.crew) {
      if (other !== k && !other.stored && other.home === modIdx) this._unseat(other);
    }
    placeCrew(k, this.ship, modIdx);
    const sf = this._recordOf(k);
    if (sf) sf.seat = m.type;
    return true;
  }

  /** Return a figure to the strip and clear its record's seat. */
  _unseat(k) {
    storeCrew(k);
    const sf = this._recordOf(k);
    if (sf) sf.seat = null;
  }

  _pickUp(i, c) {
    this.carry = i;
    this.carryPt = { col: c.col, row: c.row };
    this.carryLift = { x: c.col, y: c.row, sway: 0, strug: 0, t: 0 };
    this.dropMod = -1;
    this.opts.storeHint = false;
  }

  // ── pointer input (returns true when the menu consumes the press) ──
  pointerDown(bx, by) {
    this._pt = { x: bx, y: by };
    if (!this.active) return false;

    // The INFO popup owns the frame while it is up: ANY tap dismisses it,
    // above even the tab toggle, so it can never trap the player.
    if (this.info) {
      this.closeInfo();
      return true;
    }

    // subtab toggle (either mode)
    const tg = this._tabAt(bx, by);
    if (tg) {
      if (tg !== this.tab) playUiTap();
      this.tab = tg;
      this.hangar = false; // the focused room does not survive a tab change
      this._hangarRects = null;
      this.workshop = false;
      this._workshopRects = null;
      this.buildDrag = this.buildGhost = this.palettePending = this.paletteDrag = null;
      this.removeHint = false;
      this.carry = -1;
      this.carryPt = this.carryLift = null;
      this.dropMod = -1;
      return true;
    }

    if (this.tab === 'BUILD') {
      if (this._inPalette(bx, by)) {
        this.palettePending = {
          chip: this._paletteChip(bx),
          x: bx,
          y: by,
          scroll0: this.opts.buildScroll || 0,
        };
        return true;
      }
      const c = this._cell(bx, by);
      if (c) {
        const mi = moduleAt(this.ship, Math.floor(c.col), Math.floor(c.row));
        if (mi >= 0) {
          const m = this.ship[mi];
          this.buildDrag = { type: m.type, w: m.w, h: m.h, fromIdx: mi };
          return true;
        }
      }
      this.drag = { x: bx, y: by, vx: this.view.x, vy: this.view.y, moved: false };
      return true;
    }

    // A feature view OWNS every tap once open -- so the second half of a
    // double-tap would be swallowed by it. Caught here, above both views:
    // the card replaces the view the first tap opened.
    if ((this.hangar || this.workshop) && this._tapAt.chip >= 1000) {
      if (this._t - this._tapAt.t <= DOUBLE_TAP_S) {
        const mi = this._tapAt.chip - 1000;
        const m = this.ship[mi];
        this.hangar = false;
        this._hangarRects = null;
        this.workshop = false;
        this._workshopRects = null;
        this._tapAt = { chip: -1, t: -1 };
        if (m) this.openInfo(m.type);
        return true;
      }
      this._tapAt = { chip: -1, t: -1 }; // the window closed; the view keeps its taps
    }

    // WORKSHOP VIEW open: it owns every tap, exactly as the hangar's does.
    if (this.workshop) {
      const r = this._workshopRects;
      const hit = (a) => a && bx >= a.x && bx <= a.x + a.w && by >= a.y && by <= a.y + a.h;
      if (r && hit(r.back)) this.closeWorkshop();
      else if (r && r.rows) {
        const i = r.rows.findIndex((a) => hit(a));
        if (i >= 0) this.workshopRefine(['mat2', 'iso14', 'fo26', 'dex38', 'mint50'][i]);
        else if (r.forge && hit(r.forge)) this.workshopForge();
      }
      return true;
    }

    // HANGAR VIEW open: it owns every tap. Slots act, BACK closes, anywhere else is inert --
    // the drag/pickup flow beneath must not fire through the focused room.
    if (this.hangar) {
      const r = this._hangarRects;
      const hit = (a) => a && bx >= a.x && bx <= a.x + a.w && by >= a.y && by <= a.y + a.h;
      if (r && hit(r.back)) this.closeHangar();
      else if (r && r.slots) {
        const i = r.slots.findIndex((a) => hit(a));
        if (i >= 0) this.hangarTapSlot(i);
      }
      return true;
    }

    // CREW mode
    if (this._inStrip(bx, by)) {
      this.stripPending = {
        slot: this._stripSlot(bx),
        x: bx,
        y: by,
        scroll0: this.opts.portraitScroll || 0,
      };
      return true;
    }
    const c = this._cell(bx, by);
    if (c) {
      const i = crewAt(this.crew, c.col, c.row);
      if (i >= 0) {
        this._pickUp(i, c);
        return true;
      }
      // no crew under the finger: a tap on a HANGAR module opens its feature view. The
      // stationed worker's own cell still picks the worker up -- the room opens from its
      // floor, the person from their feet.
      const mi = moduleAt(this.ship, Math.floor(c.col), Math.floor(c.row));
      if (mi >= 0) {
        // ── DOUBLE-TAP A PLACED MODULE FOR ITS INFORMATION (Mac) ──────────
        // The same gesture the palette chips use, on the ship itself. A
        // module with a feature view (HANGAR, WORKSHOP) still OPENS on the
        // first tap so nothing gains a 0.32s delay; the second tap closes
        // that view again and shows the card instead.
        const type = this.ship[mi].type;
        const now = this._t;
        const key = 1000 + mi; // grid taps share the chip memory, keyed apart
        if (this._tapAt.chip === key && now - this._tapAt.t <= DOUBLE_TAP_S) {
          this.hangar = false;
          this._hangarRects = null;
          this.workshop = false;
          this._workshopRects = null;
          this.openInfo(type);
          this._tapAt = { chip: -1, t: -1 };
          return true;
        }
        this._tapAt = { chip: key, t: now };
        if (type === 'hangar') {
          this.openHangar();
          return true;
        }
        if (type === 'workshop') {
          this.openWorkshop();
          return true;
        }
        return true; // a placed module owns its tap even without a view
      }
    }
    this.drag = { x: bx, y: by, vx: this.view.x, vy: this.view.y, moved: false };
    return true;
  }

  pointerMove(bx, by) {
    this._pt = { x: bx, y: by };
    if (!this.active) return;

    // BUILD: settle a palette touch — drag up = pick to place; sideways = scroll
    if (this.palettePending) {
      const dx = bx - this.palettePending.x,
        dy = by - this.palettePending.y;
      if (-dy > 8 && -dy > Math.abs(dx)) {
        if (this.palettePending.chip >= 0) {
          const type = MODULE_KEYS[this.palettePending.chip];
          // BUILD ONCE (Grade Arc S5): a placed graded module cannot be
          // placed again -- its chip's job is now UPGRADE (a plain tap).
          // a LOCKED chip cannot be dragged: buy it first (Module Unlock Arc)
          if (!isUnlocked(this._unlocks(), type) || !canPlace(this.ship, type)) {
            playUiError();
          } else {
            const def = MODULES[type];
            this.buildDrag = {
              type,
              w: def.w || def.base,
              h: def.h || def.base,
              fromIdx: -1,
            };
          }
        }
        this.palettePending = null;
      } else if (Math.abs(dx) > 8) {
        this.paletteDrag = { x: this.palettePending.x, scroll0: this.palettePending.scroll0 };
        this.palettePending = null;
      } else return;
    }
    if (this.paletteDrag) {
      const dx = bx - this.paletteDrag.x;
      const pl = this.opts.layout && this.opts.layout.palette;
      const max = pl ? Math.max(0, pl.contentW - pl.viewW) : 0;
      this.opts.buildScroll = Math.max(0, Math.min(max, this.paletteDrag.scroll0 - dx));
      return;
    }
    if (this.buildDrag) {
      if (this.buildDrag.fromIdx >= 0 && this._inPalette(bx, by)) {
        this.buildGhost = null;
        this.removeHint = true;
        return;
      }
      this.removeHint = false;
      const c = this._cell(bx, by);
      if (c) {
        const gc = Math.round(c.col - this.buildDrag.w / 2);
        const gr = Math.round(c.row - this.buildDrag.h / 2);
        this.buildGhost = {
          col: gc,
          row: gr,
          w: this.buildDrag.w,
          h: this.buildDrag.h,
          valid: placeValid(
            this.ship,
            gc,
            gr,
            this.buildDrag.w,
            this.buildDrag.h,
            this.buildDrag.fromIdx,
          ),
        };
      }
      return;
    }

    // CREW strip settle / scroll
    if (this.stripPending) {
      const dx = bx - this.stripPending.x,
        dy = by - this.stripPending.y;
      if (-dy > 8 && -dy > Math.abs(dx)) {
        if (this.stripPending.slot >= 0)
          this._pickUp(this.stripPending.slot, this._cell(bx, by) || { col: 0, row: 0 });
        this.stripPending = null;
        return;
      } else if (Math.abs(dx) > 8) {
        this.stripDrag = { x: this.stripPending.x, scroll0: this.stripPending.scroll0 };
        this.stripPending = null;
      } else return;
    }
    if (this.stripDrag) {
      const dx = bx - this.stripDrag.x;
      const s = this.opts.layout && this.opts.layout.strip;
      const max = s ? Math.max(0, s.contentW - s.viewW) : 0;
      this.opts.portraitScroll = Math.max(0, Math.min(max, this.stripDrag.scroll0 - dx));
      return;
    }
    if (this.carry >= 0) {
      const c = this._cell(bx, by);
      if (c) {
        this.carryPt = { col: c.col, row: c.row };
        this.dropMod = this._dropTarget(c);
      }
      this.opts.storeHint = this._inStrip(bx, by);
      return;
    }
    if (!this.drag) return;
    const dx = bx - this.drag.x,
      dy = by - this.drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
    this.view.x = this.drag.vx + dx;
    this.view.y = this.drag.vy + dy;
  }

  pointerUp() {
    const bx = this._pt.x,
      by = this._pt.y;
    if (this.palettePending) {
      // A plain TAP (no drag) on a PLACED graded module's chip UPGRADES it --
      // free for now (Mac, Q11, 2026-07-24); the cost hook waits on his call.
      if (this.palettePending.chip >= 0) {
        const chip = this.palettePending.chip;
        const type = MODULE_KEYS[chip];
        const now = this._t;
        const isDouble = this._tapAt.chip === chip && now - this._tapAt.t <= DOUBLE_TAP_S;
        if (isDouble) {
          this.openInfo(type);
          this._tapAt = { chip: -1, t: -1 }; // a third tap starts fresh
        } else {
          // A plain TAP buys the next step: the unlock when locked, the next
          // rung when owned. Structural chips are never upgradable.
          if (GRADED_TYPES.includes(type)) this.upgradeType(type);
          this._tapAt = { chip, t: now };
        }
      }
      this.palettePending = null;
      return;
    }
    if (this.paletteDrag) {
      this.paletteDrag = null;
      return;
    }
    if (this.buildDrag) {
      // drop a placed module on the shelf → remove it (if the ship stays whole)
      if (this.buildDrag.fromIdx >= 0 && this._inPalette(bx, by)) {
        const idx = this.buildDrag.fromIdx;
        if (removeValid(this.ship, idx)) {
          this.ship.splice(idx, 1);
          for (const k of this.crew) {
            if (k.stored) continue;
            if (k.home === idx)
              this._unseat(k); // the post is gone; so is the seat
            else if (k.home > idx) k.home -= 1;
          }
          playUiConfirm();
        } else {
          playUiError(); // removing it would split the ship
        }
      } else if (this.buildGhost && this.buildGhost.valid) {
        if (this.buildDrag.fromIdx >= 0) {
          this.ship[this.buildDrag.fromIdx].col = this.buildGhost.col;
          this.ship[this.buildDrag.fromIdx].row = this.buildGhost.row;
        } else {
          this.ship.push({
            type: this.buildDrag.type,
            col: this.buildGhost.col,
            row: this.buildGhost.row,
            // THE LEDGER IS THE TRUTH (audit 2026-07-24k): a placed module
            // wears the grade this run OWNS, not the ladder's floor. Stamping
            // 'E' here silently voided every upgrade bought before the module
            // was dropped -- you paid for C and got E.
            grade: this._unlocks()[this.buildDrag.type] || 'E',
            w: this.buildDrag.w,
            h: this.buildDrag.h,
          });
        }
        playUiConfirm();
      } else if (this.buildGhost) {
        playUiError(); // a placement was attempted on an invalid cell
      }
      this.buildDrag = null;
      this.buildGhost = null;
      this.removeHint = false;
      return;
    }
    if (this.stripPending) {
      this.stripPending = null;
      return;
    }
    if (this.stripDrag) {
      this.stripDrag = null;
      return;
    }
    if (this.carry >= 0) {
      if (this.dropMod >= 0) {
        this._seat(this.crew[this.carry], this.dropMod);
        playUiTap();
      } else if (this._inStrip(bx, by)) {
        this._unseat(this.crew[this.carry]);
        playUiTap();
      }
      this.carry = -1;
      this.carryPt = null;
      this.carryLift = null;
      this.dropMod = -1;
      this.opts.storeHint = false;
      return;
    }
    // pan release — no open/close toggle here (the SHIP bay owns open/close)
    this.drag = null;
  }
}
