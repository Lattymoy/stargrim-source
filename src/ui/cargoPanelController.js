// cargoPanelController — drives the cockpit HUD's CARGO panel. Mirrors
// shipPanelController: eases the panel open/closed each frame, builds the
// inventory view from the live gameState (the equipped weapon fills the WEAPON
// slot; the rest of the ship's cargo fills the pannable stash), renders it via
// renderCargoPanel, and on a tap EQUIPS the tapped stash weapon into the WEAPON
// slot by writing game.ship.weapon. The surface scene seeds setPlayerWeapon from
// that field on the next landing, so the swap takes effect in combat.
//
// Buffer-space pointer coords (clientX*dpr) arrive from cockpitHudController,
// matching renderCargoPanel's W/H space, so cargoHitTest uses them directly.

import { renderCargoPanel, cargoHitTest } from './cargoPanel.js';
import { getItem } from '../inventory/items.js';
import { equippedSpec } from '../game/morphRoster.js';
import { ICON_FORMS } from './morphIcon.js';
import { playUiOpen, playUiClose, playUiConfirm, playUiTap } from '../audio/uiAudio.js';

// a short stat line under the equipped weapon name (display only)
function weaponSub(item) {
  const bits = [];
  if (item.damage != null) bits.push(item.damage + ' DMG');
  if (item.range != null) bits.push(item.range + ' RNG');
  return bits.join('  /  ');
}

export class CargoPanelController {
  constructor(game) {
    this._morphForm = 'bot'; // Mac's default: the icon reads in BOT form first
    this.game = game; // the live persistent gameState (ship.weapon + ship.cargo)
    this._open = false; // target state (toggled by the CARGO bay)
    this._progress = 0; // eased 0..1 open amount
    this._t = 0; // animation clock (seconds)
    this._last = 0; // perf timestamp for dt
    this.view = { x: 0, y: 0 }; // stash vertical pan
    this._press = null; // active press { x, y, sy, moved }
    this._opts = { progress: 0, view: this.view };
    this._W = 0;
    this._H = 0;
    this._cfg = null;
  }

  get active() {
    return this._open || this._progress > 0.001;
  }
  open() {
    if (this._open) return;
    this._open = true;
    playUiOpen();
  }
  close() {
    const was = this._open;
    this._open = false;
    this._press = null;
    if (was) playUiClose();
  }
  toggle() {
    if (this._open) this.close();
    else this.open();
  }

  // build the inventory view the panel renders, from the live gameState. The
  // equipped weapon sits in the WEAPON slot, so it is excluded from the stash.
  _inv() {
    const ship = (this.game && this.game.ship) || {};
    const equippedId = ship.weapon || 'greatsword';
    const equipped = getItem(equippedId);
    const cargo = ship.cargo || [];
    const items = cargo
      .filter((e) => e.id !== equippedId)
      .map((e) => ({ item: getItem(e.id), count: e.qty || 1 }))
      .filter((e) => e.item);
    return {
      // THE MORPH SLOT IS LIVE (Mac 2026-07-23): the equipped machine's own name, its
      // procedural icon in the chosen form, and the form itself -- tapping the slot morphs
      // the ICON through bot -> buggy -> ship. The DISPLAY morphs, deliberately: this panel
      // rides scene.hud, which only the vessel scene sets, so there is no body here to
      // re-form. A field morph-button would live on the surface HUD, which already morphs
      // on swipe -- a separate call, recorded on the Dashboard.
      morph: this._morphSlot(),
      weapon: equipped
        ? { name: equipped.name, sub: weaponSub(equipped), item: equipped }
        : { name: 'NONE' },
      items,
      capacity: Math.max(24, items.length), // grow to fit -- never hide overflow past a fixed count
    };
  }

  render(ctx, W, H, cfg) {
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const dt = this._last ? Math.min(0.05, now - this._last) : 0;
    this._last = now;
    this._t += dt;

    // ease open/closed (same curve as shipPanelController)
    const target = this._open ? 1 : 0;
    const sp = dt * 6;
    if (this._progress < target) this._progress = Math.min(target, this._progress + sp);
    else if (this._progress > target) this._progress = Math.max(target, this._progress - sp);

    if (this._progress <= 0.001 && !this._open) return; // fully closed — nothing to draw

    this._W = W;
    this._H = H;
    this._cfg = cfg;
    this._opts.progress = this._progress;
    this._opts.view = this.view;
    renderCargoPanel(ctx, W, H, cfg, this._inv(), this._opts);
  }

  _morphSlot() {
    const roster = this.game && this.game.morphs;
    const spec = roster ? equippedSpec(roster) : null;
    return {
      name: spec && spec.name ? spec.name : 'MORPH',
      sub: this._morphForm.toUpperCase() + ' FORM - TAP TO MORPH',
      spec,
      form: this._morphForm,
    };
  }

  /** Cycle the icon's form: bot -> buggy -> ship. The tap's whole job, testable headlessly. */
  cycleMorphForm() {
    const i = ICON_FORMS.indexOf(this._morphForm);
    this._morphForm = ICON_FORMS[(i + 1) % ICON_FORMS.length];
    playUiTap();
    return this._morphForm;
  }

  pointerDown(bx, by) {
    this._press = { x: bx, y: by, sy: this.view.y, moved: 0 };
  }
  pointerMove(bx, by) {
    const p = this._press;
    if (!p) return;
    p.moved = Math.max(p.moved, Math.hypot(bx - p.x, by - p.y));
    this.view.y = p.sy - (by - p.y); // vertical pan (renderCargoPanel clamps for layout)
  }
  pointerUp() {
    const p = this._press;
    this._press = null;
    if (!p || p.moved > 6 || !this._cfg) return; // a pan/drag, not a tap

    const inv = this._inv();
    const hit = cargoHitTest(this._W, this._H, this._cfg, inv, this._opts, p.x, p.y);
    if (hit && hit.key === 'morph') {
      this.cycleMorphForm();
      return;
    }
    if (!hit || !hit.key || hit.key.indexOf('item:') !== 0) return;
    const idx = +hit.key.slice(5);
    const entry = inv.items[idx];
    // EQUIP: tapping a stash weapon moves it into the WEAPON slot
    if (entry && entry.item && entry.item.kind === 'weapon' && this.game && this.game.ship) {
      this.game.ship.weapon = entry.item.id;
      playUiConfirm();
    }
  }
}
