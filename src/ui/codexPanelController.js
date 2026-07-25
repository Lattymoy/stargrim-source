// ─────────────────────────────────────────────────────────────
// THE CODEX CONTROLLER (Codex Arc S1).
//
// Owns which section is expanded, the open entry card, and the tap routing --
// headless and testable, the same shape the ship and cargo panels use. The
// renderer hands back its hit rects each frame; this reads them.
//
// The gesture matches the ship panel's, deliberately: a single tap on a
// material row does nothing, a DOUBLE tap opens its entry (Mac's brief), and
// any tap dismisses an open entry rather than trapping the player.
// ─────────────────────────────────────────────────────────────
import { renderCodexPanel, codexEntry, CODEX_SECTIONS } from './codexPanel.js';
import { playUiOpen, playUiTap, playUiError } from '../audio/uiAudio.js';

// How long after a tap a second one still counts as a DOUBLE tap.
// MEASURED, not guessed (bug 2026-07-24, Mac: "double tap isn't working for
// anything"): the first value here was 0.32s, and an end-to-end sweep of the
// real HUD showed 150ms and 250ms opening the card while 350ms and slower
// silently did NOTHING. A natural double-tap runs 300-500ms, so most real
// attempts fell outside the window and the gesture looked broken everywhere it
// was wired. 0.5s is the usual upper bound for double-tap recognition and
// still leaves two deliberate taps distinct.
const DOUBLE_TAP_S = 0.5;

export class CodexPanelController {
  constructor(game) {
    this._game = game || null;
    this.active = false;
    this._progress = 0;
    this._t = 0;
    this._last = 0;
    this.open = 'MATERIALS'; // the one built section starts expanded
    this.entry = null;
    this._rects = null;
    this._tapAt = { id: null, t: -1 };
  }

  toggle() {
    this.active ? this.close() : this.openPanel();
  }

  openPanel() {
    if (this.active) return;
    this.active = true;
    playUiOpen();
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.entry = null;
    this._rects = null;
    this._tapAt = { id: null, t: -1 };
    playUiTap();
  }

  /** Expand one section and collapse the rest (an accordion, never two lists). */
  expand(id) {
    const sec = CODEX_SECTIONS.find((s) => s.id === id);
    if (!sec) return false;
    this.open = this.open === id ? null : id;
    this.entry = null;
    playUiTap();
    return true;
  }

  /** Open a material's full entry (double tap). */
  openEntry(id) {
    const e = codexEntry(id);
    if (!e) {
      playUiError();
      return null;
    }
    this.entry = e;
    playUiOpen();
    return e;
  }

  closeEntry() {
    if (!this.entry) return;
    this.entry = null;
    playUiTap();
  }

  render(ctx, W, H, cfg) {
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const dt = this._last ? Math.min(0.05, now - this._last) : 0;
    this._last = now;
    this._t += dt;
    const target = this.active ? 1 : 0;
    const sp = dt * 6;
    if (this._progress < target) this._progress = Math.min(target, this._progress + sp);
    else if (this._progress > target) this._progress = Math.max(target, this._progress - sp);
    if (this._progress <= 0.001 && !this.active) return;

    this._rects = renderCodexPanel(ctx, W, H, cfg, {
      progress: this._progress,
      t: this._t,
      game: this._game,
      open: this.open,
      entry: this.entry,
    });
  }

  /**
   * The panel family's shared interface. The codex resolves everything on the
   * way DOWN, so there is nothing to settle here -- but it exists because the
   * HUD forwards pointerUp to every live panel, and a missing method made that
   * forwarding a defensive guard instead of a contract (bug 2026-07-24).
   */
  pointerUp() {
    return false;
  }

  pointerDown(bx, by) {
    if (!this.active) return false;
    // an open entry owns the frame: any tap puts it away
    if (this.entry) {
      this.closeEntry();
      return true;
    }
    const r = this._rects;
    if (!r) return true;
    const hit = (a) => a && bx >= a.x && bx <= a.x + a.w && by >= a.y && by <= a.y + a.h;

    for (const h of r.headers) {
      if (hit(h)) {
        this.expand(h.id);
        return true;
      }
    }
    for (const row of r.rows) {
      if (!hit(row)) continue;
      const isDouble = this._tapAt.id === row.id && this._t - this._tapAt.t <= DOUBLE_TAP_S;
      if (isDouble) {
        this.openEntry(row.id);
        this._tapAt = { id: null, t: -1 };
      } else {
        this._tapAt = { id: row.id, t: this._t };
      }
      return true;
    }
    return true; // the panel owns its own area either way
  }
}
