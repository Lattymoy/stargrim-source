// ─────────────────────────────────────────────────────────────
// CockpitHud — the PERSISTENT in-game HUD overlay.
//
// The runtime draws this on top of any scene that opts in (scene.hud === true)
// and routes pointer input to it FIRST. It renders the shared cockpit chrome in
// prototype order (scene → visor → popup → bar): renderVisorHud +
// renderDestinationPopup + renderCockpitHud from cockpitHudChrome.js.
//
// Each frame it asks the active scene for hudState():
//   { level:'system'|'galaxy'|'sector', name, sub,
//     active?: ''|'DOSSIER'|'CARGO'|'SHIP'|'CODEX'|'MENU',
//     dest?: { open, name, distance } | null }   // the destination popup
//
// CARGO, SHIP and CODEX own live panels here. DOSSIER is a visual bay only
// until its system lands: its tap is claimed by the HUD but dispatches no
// scene action. Bay identity comes from cockpitBayIcons.js, never from text.
// ─────────────────────────────────────────────────────────────

import {
  renderCockpitHud,
  renderVisorHud,
  renderDestinationPopup,
  cfgFor,
} from './cockpitHudChrome.js';
import { COCKPIT_LAYOUT, isDeferredCockpitBay } from './cockpitBayIcons.js';
import { renderDescendPanel } from './descendPanel.js';
import { StationPanelController } from './stationPanelController.js';
import { ShipPanelController } from './shipPanelController.js';
import { CargoPanelController } from './cargoPanelController.js';
import { CodexPanelController } from './codexPanelController.js';
import { getSchematicBundle } from '../space/map/schematicRender.js';
import { GLYPH_H } from './pixelText.js';
import { playUiOpen, playUiClose } from '../audio/uiAudio.js';

const ICON_FOR = { system: 'system', galaxy: 'galaxy', sector: 'sector', universe: 'sector' };

export class CockpitHud {
  constructor(game) {
    this._t = 0;
    this._W = 0;
    this._H = 0;
    this._press = null;
    this._popup = 0; // eased open/closed progress of the destination popup
    this._scale = 1; // HUD size scale (full-res scenes pass >1; see render)
    this._descend = 0; // eased open/closed progress of the descend (top-bar) panel
    this._descendSeed = null; // system seed the cached schematic bundle is built for
    this._descendIsCore = false; // is the descended system a galactic core (static readout)?
    this._descendBundle = null;
    this._descendAvailable = false; // is the top bar currently tappable to descend?
    this._descendOpen = false; // is the descend panel currently open?
    this._descendWasOpen = false; // previous frame's open state (for the open/close sound)
    this._descendPan = { x: 0, y: 0, field: null }; // schematic drag-to-pan state + field rect
    this._ship = new ShipPanelController(game); // the in-game SHIP menu (panel + BUILD)
    this._cargo = new CargoPanelController(game); // the CARGO panel (weapon swap)
    this._codex = new CodexPanelController(game); // the CODEX panel (Codex Arc S1)
    this._station = new StationPanelController(game); // the docked-station panel
  }

  _cfg(W, scale = 1) {
    return cfgFor(W, scale);
  }

  render(ctx, W, H, scene, scale = 1) {
    this._t += 0.016;
    this._W = W;
    this._H = H;
    this._scale = scale;
    const st = (scene.hudState && scene.hudState()) || { level: 'system', name: '', sub: '' };
    const cfg = this._cfg(W, scale);

    // ease the destination popup open/closed (prototype's curve, cockpit-hud.html)
    const dest = st.dest;
    const tgt = dest && dest.open ? 1 : 0;
    this._popup += (tgt - this._popup) * (1 - Math.exp(-0.016 / 0.07));
    if (Math.abs(this._popup - tgt) < 0.0008) this._popup = tgt;

    // ease the descend panel (the top bar expanding) open/closed; build (and
    // cache) the selected system's schematic bundle when it opens on a new seed.
    const desc = st.descend;
    this._descendIsCore = !!(desc && desc.isCore);
    const dtgt = desc && desc.open ? 1 : 0;
    this._descend += (dtgt - this._descend) * (1 - Math.exp(-0.016 / 0.09));
    if (Math.abs(this._descend - dtgt) < 0.0008) this._descend = dtgt;
    if (desc && desc.open) {
      const seed = (desc.seed || 0) >>> 0;
      if (seed !== this._descendSeed) {
        this._descendSeed = seed;
        this._descendBundle = getSchematicBundle(seed);
      }
    }
    // the top bar (visor) is tappable to descend whenever a system is in view
    // (selected) or already descended; tracked for _bayAt hit-testing. Scenes may
    // signal availability explicitly (flight is always in a system, even seed 0).
    this._descendAvailable = !!(
      desc && (desc.available != null ? desc.available : desc.open || desc.seed)
    );
    this._descendOpen = !!(desc && desc.open);
    // the descend panel is driven by the scene (a visor tap toggles desc.open),
    // so its open/close sound rides the state flip here rather than a tap site
    if (this._descendOpen !== this._descendWasOpen) {
      if (this._descendOpen) playUiOpen();
      else playUiClose();
      this._descendWasOpen = this._descendOpen;
    }

    // prototype order: visor (top) → destination popup → descend panel → bar (top)
    renderVisorHud(ctx, W, H, cfg, {
      icon: ICON_FOR[st.level] || 'system',
      name: st.name || '',
      sub: st.sub || '',
    });
    if (this._popup > 0.001 && dest) {
      renderDestinationPopup(ctx, W, H, cfg, {
        progress: this._popup,
        name: dest.name || '',
        distance: dest.distance || '',
      });
    }
    if (this._descend > 0.001 && this._descendBundle) {
      renderDescendPanel(ctx, W, H, cfg, {
        progress: this._descend,
        bundle: this._descendBundle,
        pan: this._descendPan,
        isCore: this._descendIsCore,
      });
    } else {
      // closed → reset the pan so each descend opens centred
      this._descendPan.x = 0;
      this._descendPan.y = 0;
      this._descendPan.field = null;
    }
    // the docked-station panel. Open/close is SCENE state (hudState.station), the
    // same way the descend panel is driven, so the HUD never owns whether you are
    // docked -- flying away closes it without the HUD being told.
    const stn = st.station || { open: false };
    if (stn.open) this._station.open(stn.id);
    else this._station.close();
    this._station.render(ctx, W, H, cfg, 0.016); // same fixed step the HUD clock uses

    // the SHIP menu (expandable panel) renders over the scene, beneath the bar
    this._ship.render(ctx, W, H, cfg);
    this._cargo.render(ctx, W, H, cfg);
    this._codex.render(ctx, W, H, cfg);
    const active = this._cargo.active
      ? 'CARGO'
      : this._ship.active
        ? 'SHIP'
        : this._codex.active
          ? 'CODEX'
          : st.active || '';
    renderCockpitHud(ctx, W, H, cfg, {
      active,
      context: st.context || 'other',
      t: this._t,
    });
  }

  // bar bay under a buffer-space point — geometry mirrors cockpitHudBar.drawWing
  _bayAt(bx, by) {
    const W = this._W;
    const H = this._H;
    const c = this._cfg(W, this._scale);
    const wingTopY = Math.round(H - c.barH);
    const cw = W * c.centerWidthFrac;
    const cStart = Math.round(W / 2 - cw / 2);
    const cEnd = Math.round(W / 2 + cw / 2);
    const ramp = Math.round(W * c.rampFrac);
    const lWingEnd = cStart - ramp;
    const rWingStart = cEnd + ramp;
    const centerTopY = Math.round(wingTopY - c.centerRise);
    const padX = c.padX;
    if (bx >= cStart && bx <= cEnd && by >= centerTopY) return COCKPIT_LAYOUT.center;
    // the top bar (visor / expanded descend panel) — tap to descend / retract
    if (this._descendAvailable) {
      const v = this._visorRegion(c);
      if (bx >= v.x0 && bx <= v.x1 && by >= v.y0 && by <= v.y1) return 'VISOR';
    }
    if (by < wingTopY) return null;
    if (bx >= padX && bx <= lWingEnd) {
      const w = (lWingEnd - padX) / COCKPIT_LAYOUT.left.length;
      return bx < padX + w ? COCKPIT_LAYOUT.left[0].id : COCKPIT_LAYOUT.left[1].id;
    }
    if (bx >= rWingStart && bx <= W - padX) {
      const w = (W - padX - rWingStart) / COCKPIT_LAYOUT.right.length;
      return bx < rWingStart + w ? COCKPIT_LAYOUT.right[0].id : COCKPIT_LAYOUT.right[1].id;
    }
    return 'BAR';
  }

  // The tappable top-bar region. Closed: the visor header band (brackets +
  // readout). Open: the whole expanded descend panel, so a tap anywhere on it
  // retracts. Geometry mirrors renderVisorHud / renderDescendPanel.
  _visorRegion(c) {
    const W = this._W;
    const H = this._H;
    const ts = c.labelScale || 1;
    const cap = GLYPH_H * ts;
    const pad = Math.max(8, Math.round(c.visorTop || 14));
    const fl = Math.max(18, Math.round(cap * 2.0));
    const x0 = pad;
    const x1 = W - pad;
    if (this._descendOpen) {
      const botFull = Math.round(H - c.barH) - 10; // = SCHEM_PANEL.botGap
      return { x0, x1, y0: 0, y1: botFull };
    }
    return { x0, x1, y0: 0, y1: pad + fl + Math.round(cap * 0.6) };
  }

  // returns true if the HUD claimed this press (so the runtime won't forward it)
  pointerDown(scene, bx, by) {
    // descend panel open + press inside the schematic field → drag-to-pan (a tap
    // without dragging still retracts, handled in pointerUp)
    const pf = this._descendPan.field;
    if (
      this._descendOpen &&
      pf &&
      bx >= pf.x &&
      bx <= pf.x + pf.w &&
      by >= pf.y &&
      by <= pf.y + pf.h
    ) {
      this._press = { id: 'PAN', x: bx, y: by, moved: 0 };
      return true;
    }
    const bay = this._bayAt(bx, by);
    if (bay) {
      this._press = { id: bay, x: bx, y: by, moved: 0 };
      return true; // the bar swallows the tap even on its dead zones (no scene pan)
    }
    // SHIP / CARGO menu open → it claims all non-bar input (pan / crew / build / stash)
    if (this._station.active) {
      this._lastBx = bx;
      if (this._station.pointerDown(bx, by)) return;
    }
    if (this._ship.active) {
      this._ship.pointerDown(bx, by);
      return true;
    }
    if (this._cargo.active) {
      this._cargo.pointerDown(bx, by);
      return true;
    }
    if (this._codex.active) {
      this._codex.pointerDown(bx, by);
      return true;
    }
    return false;
  }

  pointerMove(scene, bx, by) {
    if (this._press) {
      const dx = bx - this._press.x;
      const dy = by - this._press.y;
      this._press.moved += Math.abs(dx) + Math.abs(dy);
      if (this._press.id === 'PAN') {
        this._descendPan.x += dx;
        this._descendPan.y += dy;
      }
      this._press.x = bx;
      this._press.y = by;
      return;
    }
    if (this._station.active) {
      this._lastBx = bx; // pointerUp carries no coordinate; the strip's tap-vs-drag needs one
      this._station.pointerMove(bx);
    }
    if (this._ship.active) this._ship.pointerMove(bx, by);
    if (this._cargo.active) this._cargo.pointerMove(bx, by);
  }

  pointerUp(scene) {
    const p = this._press;
    this._press = null;
    if (p) {
      if (p.moved <= 8 && p.id !== 'BAR') {
        if (p.id === 'PAN') {
          // a tap (no drag) inside the panel retracts, like a visor tap
          if (scene && scene.hudAction) scene.hudAction('visor');
          return;
        }
        if (p.id === 'SHIP') {
          const wasOpen = this._ship.active;
          this._ship.toggle();
          if (!wasOpen) {
            this._cargo.close(); // SHIP, CARGO and CODEX panels are mutually exclusive
            this._codex.close();
          }
          return;
        }
        if (p.id === 'CARGO') {
          const wasOpen = this._cargo.active;
          this._cargo.toggle();
          if (!wasOpen) {
            this._ship.close(); // SHIP and CARGO panels are mutually exclusive
            this._codex.close();
          }
          return;
        }
        if (p.id === 'CODEX') {
          const wasOpen = this._codex.active;
          this._codex.toggle();
          if (!wasOpen) {
            this._ship.close();
            this._cargo.close();
          }
          return;
        }
        // THE CENTER MEDALLION IS THE CONTEXTUAL ACTION -- EMBARK / WARP / DOCK. The
        // 2026-07-23 bay-icons rework (d59e1a93) rebuilt the bar's hit ids and dispatched
        // only 'visor', so the medallion tap was claimed and DROPPED: embark died silently,
        // no error anywhere. The scene's hudAction('bay:menu') was waiting the whole time.
        if (p.id === 'MENU') {
          if (scene && scene.hudAction) scene.hudAction('bay:menu');
          return;
        }
        // Design-only bays: claim the tap so the world cannot pan through the bar,
        // but do not dispatch a hidden action before their systems exist.
        if (isDeferredCockpitBay(p.id)) return;
        if (scene && scene.hudAction && p.id === 'VISOR') {
          scene.hudAction('visor'); // descend/retract — sound rides the transition in render
        }
      }
      return;
    }
    if (this._station.active) this._station.pointerUp(this._lastBx || 0);
    if (this._ship.active) this._ship.pointerUp();
    if (this._cargo.active) this._cargo.pointerUp();
    if (this._codex.active) this._codex.pointerUp();
  }
}
