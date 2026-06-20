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
import { consoleLayout } from './consolePanel.js';
import { getItem } from '../inventory/items.js';

// a short stat line under the equipped weapon name (display only)
function weaponSub(item) {
  const bits = [];
  if (item.damage != null) bits.push(item.damage + ' DMG');
  if (item.range != null) bits.push(item.range + ' RNG');
  return bits.join('  /  ');
}

export class CargoPanelController {
  constructor(game, opts = {}) {
    this.game = game; // the live persistent gameState (ship.weapon + ship.cargo)
    this._surface = !!opts.surface; // surface mode: show the on-person stash (surfaceInv), read-only
    this._open = false; // target state (toggled by the CARGO bay)
    this._progress = 0; // eased 0..1 open amount
    this._t = 0; // animation clock (seconds)
    this._last = 0; // perf timestamp for dt
    this.view = { x: 0, y: 0 }; // stash vertical pan
    this._press = null; // active press { x, y, sy, moved }
    this._opts = { progress: 0, view: this.view, fromTop: this._surface }; // surface unfurls from the top
    this._W = 0;
    this._H = 0;
    this._cfg = null;
  }

  get active() {
    return this._open || this._progress > 0.001;
  }
  open() {
    this._open = true;
  }
  close() {
    this._open = false;
    this._press = null;
  }

  // is a buffer-space point inside the panel's outer rect? used for tap-outside-to-close.
  // returns true (assume inside) before the first render sets bounds, to avoid a spurious close.
  contains(bx, by) {
    if (!this._cfg) return true;
    const L = consoleLayout(this._W, this._H, this._cfg, 1);
    return bx >= L.x0 && bx <= L.x0 + L.w && by >= L.panelTop && by <= L.barEdge;
  }
  toggle() {
    this._open = !this._open;
    if (!this._open) this._press = null;
  }

  // build the inventory view the panel renders, from the live gameState. The
  // equipped weapon sits in the WEAPON slot, so it is excluded from the stash.
  _inv() {
    const ship = (this.game && this.game.ship) || {};
    const equippedId = ship.weapon || 'greatsword';
    const equipped = getItem(equippedId);
    const source = this._surface ? (this.game && this.game.surfaceInv) || [] : ship.cargo || [];
    const items = source
      .filter((e) => e.id !== equippedId)
      .map((e) => ({ item: getItem(e.id), count: e.qty || 1 }))
      .filter((e) => e.item);
    return {
      morph: { name: 'MORPH' }, // display-only stub for now (morph equip is out of scope)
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
    if (!hit || !hit.key || hit.key.indexOf('item:') !== 0) return;
    const idx = +hit.key.slice(5);
    const entry = inv.items[idx];
    // EQUIP: tapping a stash weapon moves it into the WEAPON slot (vessel only, not on the surface)
    if (
      !this._surface &&
      entry &&
      entry.item &&
      entry.item.kind === 'weapon' &&
      this.game &&
      this.game.ship
    ) {
      this.game.ship.weapon = entry.item.id;
    }
  }
}
