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
import { isCoreSystem } from './galaxyGen.js';

export class MapScene extends Scene {
  constructor() {
    super('map');
    this.hud = true; // the persistent cockpit HUD (bar + visor) rides the map too
    this.fullRes = true; // the map fills the whole viewport (not the virtual buffer)
    this.map = null;
    this._dpr = 1;
    this._descend = false; // descend (top-bar schematic) open?
    this._selectedName = null;
  }

  enter(game, ctx, W, H) {
    this.map = new GalaxyMap({
      onSelect: (node) => {
        // WARP affordance shows only when a system is selected; opening the
        // schematic (DESCEND) is the bar's contextual center, not a DOM button.
        if (this._warpBtn) this._warpBtn.classList.toggle('hidden', !node);
        // remember the selected system's location so DESCEND can open its schematic
        this._selectedLocation = node && this.map ? this.map.locationOf(node) : null;
        this._selectedIsCore = this._selectedLocation
          ? isCoreSystem(this._selectedLocation.galaxySeed, this._selectedLocation.systemSeed)
          : false;
        this._selectedName = node && this.map ? this.map.systemName(node) : null;
        this._descend = false; // a new/cleared selection retracts the descend panel
      },
      onTravel: (node, location) => {
        // in-memory transition to flight at the picked system (real galaxy+system)
        if (this._warpBtn) this._warpBtn.textContent = 'WARPING…';
        this.requestTransition({ to: 'flight', location, effect: 'warp', warpMode: 'condensed' });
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

  // Ship-less galaxy backdrop + a streak starfield for the cinematic warp the
  // runtime plays on descend (map -> flight). The galaxy map carries no ship, so
  // the warp module supplies the lancing vessel; this hands it the galaxy view
  // (at the warp's render size) plus a dense star layer for the FTL streaks. No
  // large bodies to mask at galaxy scale, so bodies is empty.
  warpContext(W, H) {
    if (!this.map) return null;
    if (!this._wcBuf || this._wcBuf.width !== W || this._wcBuf.height !== H) {
      this._wcBuf = document.createElement('canvas');
      this._wcBuf.width = W;
      this._wcBuf.height = H;
    }
    const bctx = this._wcBuf.getContext('2d');
    bctx.imageSmoothingEnabled = false;
    // render the galaxy at the warp size, then restore the live viewport (the map
    // is torn down right after a descend, but keep it coherent regardless).
    const sw = this.map._W;
    const sh = this.map._H;
    this.map.render(bctx, W, H, false);
    this.map.setViewport(sw, sh);
    // a seeded star layer for the streaks (stable per galaxy). The galaxy's own
    // dots ride in the backdrop; this is the dense FTL field the streaks stretch.
    let t = this.map.seed >>> 0 || 0x9e3779b9;
    const rnd = () => {
      t += 0x6d2b79f5;
      let x = t;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
    const stars = [];
    for (let i = 0; i < 170; i++) {
      stars.push({ x: rnd() * W, y: rnd() * H, b: 0.25 + rnd() * 0.7 });
    }
    return { backdrop: this._wcBuf, stars, bodies: [] };
  }

  // ── persistent cockpit HUD hooks. The visor shows the occupied galaxy. With a
  // system selected, the bar's center becomes DESCEND (open the schematic viewer);
  // otherwise it's MENU. WARP (fly to the system) stays its own control. ──
  hudState() {
    const g = this.map && this.map.galaxy;
    const sel = this._selectedLocation;
    const seed = sel ? sel.systemSeed >>> 0 : 0;
    // Descend is driven by tapping the top bar (the visor), not a bottom button,
    // so the center stays MENU. While descended the visor reads the system.
    if (this._descend && sel) {
      return {
        level: 'system',
        name: this._selectedName || '',
        sub: null,
        context: 'other',
        dest: { open: false },
        descend: { open: true, seed, isCore: !!this._selectedIsCore },
      };
    }
    return {
      level: 'galaxy',
      name: g ? g.name : '',
      sub: null,
      context: 'other',
      dest: { open: false },
      descend: { open: false, seed },
    };
  }

  hudAction(id) {
    // tap the top bar (visor) to descend into / retract from the selected system
    if (id === 'visor' && this._selectedLocation) {
      this._descend = !this._descend;
    }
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

  // ── DOM control: WARP, shown when a system is selected — flies to that system
  // (warp is unchanged; only the label is WARP now). Opening the schematic is the
  // bar's DESCEND center, not a button. Built on enter, removed on exit.
  _buildControls() {
    if (typeof document === 'undefined' || this._controls) return;
    if (!document.getElementById('map-scene-style')) {
      const st = document.createElement('style');
      st.id = 'map-scene-style';
      st.textContent = `
        #map-controls{position:absolute;left:50%;bottom:max(86px,calc(env(safe-area-inset-bottom) + 74px));transform:translateX(-50%);z-index:6;display:flex;gap:10px;}
        #map-controls button{font:600 15px monospace;letter-spacing:1px;padding:12px 26px;min-height:48px;background:#1d3c63ee;color:#dff1ff;border:1px solid #3a6ea5;border-radius:8px;}
        #map-controls button.hidden{display:none;}`;
      document.head.appendChild(st);
    }
    const wrap = document.createElement('div');
    wrap.id = 'map-controls';
    const warp = document.createElement('button');
    warp.textContent = 'WARP';
    warp.classList.add('hidden');
    warp.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.map) this.map.triggerTravel();
    });
    wrap.appendChild(warp);
    document.body.appendChild(wrap);
    this._controls = wrap;
    this._warpBtn = warp;
  }

  _teardownControls() {
    if (this._controls && this._controls.parentNode)
      this._controls.parentNode.removeChild(this._controls);
    this._controls = null;
    this._warpBtn = null;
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
