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
import {
  startOrbit,
  selectTarget,
  stepTransit,
  vesselPose,
  TRANSIT_TUNING,
} from '../../vessel/transit.js';

// galaxy-scale ship-traversal tuning, locked in prototypes/galaxy-traversal-lab.html.
// followEase 1 = camera pinned to the vessel; the galaxy drifts past it.
const TRAVERSAL = {
  ZOOM: 7.5,
  FOLLOW_EASE: 1,
  ORBIT_R: 0.01,
  ORBIT_SPEED: 0.05,
  CRUISE_SPEED: 0.2,
  VESSEL_K: 9.5 / 694, // vessel px as a fraction of view height (matches the prototype)
};

export class MapScene extends Scene {
  constructor() {
    super('map');
    this.hud = true; // the persistent cockpit HUD (bar + visor) rides the map too
    this.fullRes = true; // the map fills the whole viewport (not the virtual buffer)
    this.map = null;
    this._dpr = 1;
    this._descend = false; // descend (top-bar schematic) open?
    this._selectedName = null;
    // galaxy ship-traversal: the vessel orbits / flies between systems (transit.js)
    this._vessel = null;
    this._pose = null;
    this._vHeading = null; // eased render heading (smooths the orbit handoff)
    this._vBurn = 0; // eased plume
    this._pd = null; // pointer tracker for tap-to-fly (down pos, move dist, multi-touch)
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
    this._orbitSystem(this._currentSystemIdx(game));
    this._buildControls();
  }

  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
    // re-push the dpr with the map's last known viewport (set in enter/render)
    if (this.map) this.map.setViewport(this.map._W, this.map._H, this._dpr);
  }

  // ── galaxy traversal ──────────────────────────────────────────────────────
  _gtune() {
    return {
      ...TRANSIT_TUNING,
      ORBIT_MIN_R: TRAVERSAL.ORBIT_R,
      ORBIT_ANG_SPEED: TRAVERSAL.ORBIT_SPEED,
      CRUISE_SPEED: TRAVERSAL.CRUISE_SPEED,
    };
  }
  // systems are addressed by node index; r = 0 -> orbit ring = ORBIT_MIN_R
  _posOf(id) {
    const ns = this.map && this.map.galaxy ? this.map.galaxy.nodes : null;
    const n = ns && ns[id];
    return n ? { x: n.x, y: n.y, r: 0 } : { x: 0, y: 0, r: 0 };
  }
  // the node the player is currently at (by systemSeed), else the one nearest centre
  _currentSystemIdx(game) {
    const ns = this.map && this.map.galaxy ? this.map.galaxy.nodes : null;
    if (!ns || !ns.length) return 0;
    const seed = game && game.location ? game.location.systemSeed : null;
    if (seed != null) {
      const i = ns.findIndex((n) => n.systemSeed >>> 0 === seed >>> 0);
      if (i >= 0) return i;
    }
    let best = 0;
    let bd = 1e9;
    for (let i = 0; i < ns.length; i++) {
      const d = Math.hypot(ns[i].x, ns[i].y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
  _orbitSystem(idx) {
    const T = this._gtune();
    this._vessel = startOrbit(idx, (id) => this._posOf(id), 0, T);
    this._pose = vesselPose(this._vessel, (id) => this._posOf(id), 0, T);
    this._vHeading = null;
    const n = this.map.galaxy.nodes[idx];
    if (n) {
      this.map.cam.panX = n.x;
      this.map.cam.panY = n.y;
    }
    this.map.cam.zoom = TRAVERSAL.ZOOM;
    this.map.mode = 'galaxy';
  }

  update(dt, game) {
    void game;
    if (!this.map || !this._vessel) return;
    const T = this._gtune();
    this._vessel = stepTransit(this._vessel, dt, (id) => this._posOf(id), 0, T);
    const pose = vesselPose(this._vessel, (id) => this._posOf(id), 0, T);
    // ease the rendered heading + plume so the transit<->orbit handoff turns and
    // ramps smoothly instead of snapping (matches the system view).
    if (this._vHeading == null) this._vHeading = pose.heading;
    else {
      let dh = pose.heading - this._vHeading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      this._vHeading += dh * Math.min(1, dt * 2.5);
    }
    this._vBurn += (pose.burn - this._vBurn) * Math.min(1, dt * 6);
    // follow the vessel while in galaxy view; universe view stays free-pan, no ship
    if (this.map.mode === 'galaxy') {
      this.map.cam.panX += (pose.x - this.map.cam.panX) * TRAVERSAL.FOLLOW_EASE;
      this.map.cam.panY += (pose.y - this.map.cam.panY) * TRAVERSAL.FOLLOW_EASE;
    }
    this._pose = pose;

    // descend affordance: while orbiting a system in galaxy view, that system is
    // the descend target (drives the visor + the DESCEND button). Transiting, or in
    // the universe view, there is nothing to descend into.
    if (this.map.mode === 'galaxy' && this._vessel.mode === 'orbit') {
      const n = this.map.galaxy ? this.map.galaxy.nodes[this._vessel.bodyId] : null;
      if (n) {
        this._selectedLocation = this.map.locationOf(n);
        this._selectedName = this.map.systemName(n);
        this._selectedIsCore = this._selectedLocation
          ? isCoreSystem(this._selectedLocation.galaxySeed, this._selectedLocation.systemSeed)
          : false;
      }
      if (this._warpBtn) this._warpBtn.classList.remove('hidden');
    } else {
      if (this.map.mode === 'galaxy') this._selectedLocation = null;
      if (this._warpBtn) this._warpBtn.classList.add('hidden');
    }
  }

  _drawVessel(c, x, y, heading, size, burn) {
    c.save();
    c.translate(x, y);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, size * 2.6);
    g.addColorStop(0, 'rgba(150,225,255,0.55)');
    g.addColorStop(1, 'rgba(150,225,255,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, size * 2.6, 0, Math.PI * 2);
    c.fill();
    c.rotate(heading);
    const plume = size * (0.45 + 1.8 * (burn || 0));
    const pg = c.createLinearGradient(-size * 0.5, 0, -size * 0.5 - plume * 2.4, 0);
    pg.addColorStop(0, 'rgba(150,210,255,0.85)');
    pg.addColorStop(1, 'rgba(150,210,255,0)');
    c.fillStyle = pg;
    c.beginPath();
    c.moveTo(-size * 0.5, -plume * 0.5);
    c.lineTo(-size * 0.5 - plume * 2.4, 0);
    c.lineTo(-size * 0.5, plume * 0.5);
    c.closePath();
    c.fill();
    c.fillStyle = '#eaf6ff';
    c.beginPath();
    c.moveTo(size, 0);
    c.lineTo(-size * 0.7, size * 0.62);
    c.lineTo(-size * 0.4, 0);
    c.lineTo(-size * 0.7, -size * 0.62);
    c.closePath();
    c.fill();
    c.restore();
  }

  render(ctx, W, H, game) {
    if (!this.map) return;
    // hud=false: the cockpit visor (drawn by the runtime overlay) replaces
    // GalaxyMap's built-in top-left location text.
    this.map.render(ctx, W, H, false);
    if (this._vessel && this._pose && this.map.mode === 'galaxy') {
      const [sx, sy] = this.map.project(this._pose.x, this._pose.y);
      const size = H * TRAVERSAL.VESSEL_K;
      const heading = this._vHeading != null ? this._vHeading : this._pose.heading;
      this._drawVessel(ctx, sx, sy, heading, size, this._vBurn);
    }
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
    warp.textContent = 'DESCEND';
    warp.classList.add('hidden');
    warp.addEventListener('click', (e) => {
      e.stopPropagation();
      // descend (condensed warp) into the system the vessel is orbiting
      if (!this._selectedLocation) return;
      warp.textContent = 'DESCENDING…';
      this.requestTransition({
        to: 'flight',
        location: this._selectedLocation,
        effect: 'warp',
        warpMode: 'condensed',
      });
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

  // ── input ── pointer events still drive GalaxyMap (pinch-zoom, the galaxy<->
  // universe crossover, pointer bookkeeping). Layered on top: a single-finger tap
  // in galaxy view flies the vessel to the nearest system (the traversal model).
  // GalaxyMap's own tap-select still fires but is overridden by the orbit-driven
  // state each frame, so it has no visible effect.
  pointerDown(id, x, y) {
    if (this.map) this.map.pointerDown(id, x, y);
    if (this._pd && this._pd.id != null) {
      this._pd.multi = true; // a second finger -> pinch, not a tap
      return;
    }
    this._pd = { id, downX: x, downY: y, lastX: x, lastY: y, moved: 0, multi: false };
  }
  pointerMove(id, x, y) {
    if (this.map) this.map.pointerMove(id, x, y);
    const pd = this._pd;
    if (pd && id === pd.id) {
      pd.moved += Math.hypot(x - pd.lastX, y - pd.lastY);
      pd.lastX = x;
      pd.lastY = y;
    }
  }
  pointerUp(id) {
    const pd = this._pd;
    const tap = !!pd && id === pd.id && !pd.multi && pd.moved < 8;
    const dx = pd ? pd.downX : 0;
    const dy = pd ? pd.downY : 0;
    if (this.map) this.map.pointerUp(id);
    if (pd && id === pd.id) {
      if (tap && this.map && this.map.mode === 'galaxy') this._flyToward(dx, dy);
      this._pd = null;
    }
  }
  wheel(deltaY) {
    if (this.map) this.map.applyZoom(deltaY < 0 ? 1.12 : 1 / 1.12);
  }

  // fly the vessel to the system nearest the tapped point. No radius gate, so taps
  // are forgiving; selectTarget no-ops if already orbiting / heading there. tSec is
  // 0 to match the rest of the scene (the orbit drifts via stepTransit, not clock).
  _flyToward(cx, cy) {
    const ns = this.map.galaxy ? this.map.galaxy.nodes : null;
    if (!ns || !ns.length || !this._vessel) return;
    const [wx, wy] = this.map.unproject(cx * (this._dpr || 1), cy * (this._dpr || 1));
    let best = -1;
    let bestD = 1e9;
    for (let i = 0; i < ns.length; i++) {
      const d = Math.hypot(ns[i].x - wx, ns[i].y - wy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      this._vessel = selectTarget(
        this._vessel,
        best,
        (id) => this._posOf(id),
        0,
        this._gtune(),
        null,
      );
    }
  }
}
