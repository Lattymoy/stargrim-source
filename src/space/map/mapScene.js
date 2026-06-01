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
    this.fullRes = true; // the map fills the whole viewport (not the virtual buffer)
    this.map = null;
    this._dpr = 1;
  }

  enter(game, ctx, W, H) {
    this.map = new GalaxyMap({
      onTravel: (node, location) => {
        // in-memory transition to flight at the picked system (real galaxy+system)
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
    this.map.render(ctx, W, H);
    void game;
  }

  exit(game) {
    // persist the galaxy the map ended on (so a later return is coherent)
    if (this.map && this.map.home && this.map.home.galaxySeed != null && game.location) {
      game.location = {
        ...game.location,
        galaxySeed: this.map.home.galaxySeed >>> 0,
      };
    }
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
