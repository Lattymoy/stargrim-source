// ─────────────────────────────────────────────────────────────
// MapScene — the galaxy/universe map as a runtime Scene (Shell Arc).
//
// Thin adapter over GalaxyMap (src/space/map/galaxyMap.js), which was
// already built DOM/RAF/canvas-agnostic, so this mostly forwards the
// Scene lifecycle/input to it. It:
//   - runs full-res (fullRes = true) — the map wants the whole viewport
//   - on enter, binds the map to game.location's galaxy (so flying out to
//     the map shows the galaxy you're in), else its default home
//   - on a system TRAVEL, requests a transition to the flight scene with
//     the selected system's CosmosLocation (in-memory, no page reload)
//   - persists the player's current galaxy back onto game on exit
//
// See src/game/Scene.js, src/game/Runtime.js, [[Shell Arc]].
// ─────────────────────────────────────────────────────────────

import { Scene } from '../../game/Scene.js';
import { GalaxyMap } from './galaxyMap.js';

export class MapScene extends Scene {
  constructor() {
    super('map');
    this.hud = true; // the persistent cockpit HUD (bar + visor) rides the map too
    this.fullRes = true; // the map fills the whole viewport (not the virtual buffer)
    this.map = null;
    this._dpr = 1;
  }

  enter(game, ctx, W, H) {
    this.map = new GalaxyMap({
      onSelect: (node) => {
        // show TRAVEL + VIEW affordances only when a system is selected
        if (this._travelBtn) this._travelBtn.classList.toggle('hidden', !node);
        if (this._viewBtn) this._viewBtn.classList.toggle('hidden', !node);
        // remember the selected system's location so VIEW can open its schematic
        this._selectedLocation = node && this.map ? this.map.locationOf(node) : null;
      },
      onTravel: (node, location) => {
        // in-memory transition to flight at the picked system (real galaxy+system)
        if (this._travelBtn) this._travelBtn.textContent = 'TRAVELLING…';
        this.requestTransition({ to: 'flight', location, effect: 'warp' });
      },
    });
    this.map.setViewport(W, H, this._dpr);
    // bind to the galaxy the player is in, if the location carries one
    if (game.location && game.location.galaxySeed != null) {
      this.map.setHomeBySeed(game.location.galaxySeed >>> 0);
    } else {
      this.map.buildGalaxy();
    }
    this._buildControls();
  }

  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
    // re-push the dpr with the map's last known viewport (set in enter/render)
    if (this.map) this.map.setViewport(this.map._W, this.map._H, this._dpr);
  }

  update() {
    // the map has no time-based sim; rendering reflects camera state directly
  }

  render(ctx, W, H, game) {
    if (!this.map) return;
    // hud=false: the cockpit visor (drawn by the runtime overlay) replaces
    // GalaxyMap's built-in top-left location text.
    this.map.render(ctx, W, H, false);
    void game;
  }

  // ── persistent cockpit HUD hooks (src/ui/cockpitHudController). The visor
  // shows the occupied galaxy; the bar's center stays MENU (no orbit context on
  // the map). System TRAVEL/VIEW remain their own controls — the prototype HUD
  // has no galaxy-map travel/view affordance, so nothing is invented here. ──
  hudState() {
    const g = this.map && this.map.galaxy;
    return {
      level: 'galaxy',
      name: g ? g.name : '',
      sub: null,
      context: 'other',
      dest: { open: false },
    };
  }

  hudAction() {
    // bays inert on the map; navigation here is select-a-system + TRAVEL/VIEW
  }

  exit(game) {
    // persist the galaxy the map ended on (so a later return is coherent)
    if (this.map && this.map.home && this.map.home.galaxySeed != null && game.location) {
      game.location = {
        ...game.location,
        galaxySeed: this.map.home.galaxySeed >>> 0,
      };
    }
    this._teardownControls();
  }

  // ── DOM controls: TRAVEL + VIEW, shown when a system is selected. TRAVEL flies
  // to the system; VIEW opens its schematic (the star tier). Built on enter,
  // removed on exit (same lifecycle discipline as FlightScene).
  _buildControls() {
    if (typeof document === 'undefined' || this._controls) return;
    if (!document.getElementById('map-scene-style')) {
      const st = document.createElement('style');
      st.id = 'map-scene-style';
      st.textContent = `
        #map-controls{position:absolute;left:50%;bottom:max(86px,calc(env(safe-area-inset-bottom) + 74px));transform:translateX(-50%);z-index:6;display:flex;gap:10px;}
        #map-controls button{font:600 15px monospace;letter-spacing:1px;padding:12px 26px;min-height:48px;background:#1d3c63ee;color:#dff1ff;border:1px solid #3a6ea5;border-radius:8px;}
        #map-controls button.view{background:#232834ee;border-color:#3a4255;}
        #map-controls button.hidden{display:none;}`;
      document.head.appendChild(st);
    }
    const wrap = document.createElement('div');
    wrap.id = 'map-controls';
    const view = document.createElement('button');
    view.className = 'view';
    view.textContent = 'VIEW';
    view.classList.add('hidden');
    view.addEventListener('click', (e) => {
      e.stopPropagation();
      // open the schematic for the selected system (its star tier)
      if (this._selectedLocation)
        this.requestTransition({
          to: 'schematic',
          location: this._selectedLocation,
          effect: 'fade',
        });
    });
    const travel = document.createElement('button');
    travel.textContent = 'TRAVEL';
    travel.classList.add('hidden');
    travel.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.map) this.map.triggerTravel();
    });
    wrap.appendChild(view);
    wrap.appendChild(travel);
    document.body.appendChild(wrap);
    this._controls = wrap;
    this._travelBtn = travel;
    this._viewBtn = view;
  }

  _teardownControls() {
    if (this._controls && this._controls.parentNode)
      this._controls.parentNode.removeChild(this._controls);
    this._controls = null;
    this._travelBtn = null;
    this._viewBtn = null;
  }

  // ── input forwarding ──
  pointerDown(id, x, y) {
    if (this.map) this.map.pointerDown(id, x, y);
  }
  pointerMove(id, x, y) {
    if (this.map) this.map.pointerMove(id, x, y);
  }
  pointerUp(id) {
    if (this.map) this.map.pointerUp(id);
  }
  wheel(deltaY) {
    if (this.map) this.map.applyZoom(deltaY < 0 ? 1.12 : 1 / 1.12);
  }
}
