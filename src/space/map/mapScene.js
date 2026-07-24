// ─────────────────────────────────────────────────────────────
// MapScene -- the galaxy/universe map as a runtime Scene (Shell Arc).
//
// Thin adapter over GalaxyMap (src/space/map/galaxyMap.js), which was
// already built DOM/RAF/canvas-agnostic, so this forwards the Scene
// lifecycle/input to it. On top, it drives the galaxy ship-traversal:
// the vessel orbits a system and you tap to fly it between systems (the
// in-system transit.js core at galaxy scale). It:
//   - runs full-res (fullRes = true): the map wants the whole viewport
//   - on enter, binds the map to game.location's galaxy + spawns the
//     vessel orbiting that system (so warping out resolves into orbit)
//   - a tap in galaxy view flies the vessel to the nearest system; on
//     arrival it parks in orbit and that becomes the DESCEND target
//     (DESCEND = a condensed warp down into the orbited system)
//   - the universe tier (reached via the black-hole-core warp) carries no ship
//   - persists the player's current galaxy back onto game on exit
//
// See src/game/Scene.js, src/game/Runtime.js, [[Shell Arc]],
// [[Space Map Arc]] (Galaxy ship-traversal).
// ─────────────────────────────────────────────────────────────

import { Scene } from '../../game/Scene.js';
import { GalaxyMap } from './galaxyMap.js';
import { isCoreSystem } from './galaxyGen.js';
import { gateKindAt, resolveGateWarp } from '../neutronGates.js';
import { spendCores, canAffordWarp } from '../warpCores.js';
import { hopsWithin } from './linkGraph.js';
import { sensorsRadiusFor } from '../../vessel/moduleEffects.js';
import { isDiscovered } from '../../game/gameState.js';
import {
  startCollapse,
  tickCollapse,
  renderCollapse,
  collapseDone,
  preloadCollapseAudio,
  abortCollapse,
} from '../warp/collapseTransition.js';
import { shortestPath } from './linkGraph.js';
import {
  startOrbit,
  selectTarget,
  stepTransit,
  vesselPose,
  TRANSIT_TUNING,
} from '../../vessel/transit.js';
import { renderVesselInto, paintBaseFlame } from '../../vessel/vessel.js';

// galaxy-scale ship-traversal tuning, locked in prototypes/galaxy-traversal-lab.html.
// followEase 1 = camera pinned to the vessel; the galaxy drifts past it.
const TRAVERSAL = {
  ZOOM: 7.4,
  FOLLOW_EASE: 1,
  ORBIT_R: 0.01,
  ORBIT_SPEED: 0.05,
  CRUISE_SPEED: 0.2,
  SHIP_SCALE: 0.099, // real-ship size at galaxy scale (renderVesselInto cam.scale)
  SHIP_PITCH: 0.26, // view tilt (the in-system 3/4)
  SHIP_SUN: 45, // sun angle (the map carries no sun)
  SHIP_GLOW: 0.1, // glow opacity behind the ship (reads it against the haze)
};

// Warp-route PLANNING look (tuned in prototypes/warp-planner.html -> WARP_PLAN): the
// transparent ghost ship parked at the destination + the colored route over the lanes.
const PLAN = {
  GHOST_ALPHA: 0.4,
  GHOST_PULSE: 0.3,
  PATH_HUE: 200,
  PATH_SAT: 90,
  PATH_ALPHA: 0.8,
  PATH_WIDTH: 1.5,
  PATH_GLOW: 4,
  PIP_SPEED: 1.4,
  PIP_GAP: 8,
  PIP_SIZE: 1.4,
  TARGET_RING: 0.85,
  START_RING: 0.45,
};

// offscreen ship-render size; the ship is small (~35px at SHIP_SCALE) + always
// screen-centered, so a fixed small buffer beats a full-window one (esp. on desktop).
const SHIP_BUF = 256;

export class MapScene extends Scene {
  constructor() {
    super('map');
    this.hud = true; // the persistent cockpit HUD (bar + visor) rides the map too
    this._collapse = null; // the black-hole jump: { stage:'in'|'out', game }
    this._shot = null; // offscreen capture of the frame the jump eats / reveals
    this.fullRes = true; // the map fills the whole viewport (not the virtual buffer)
    this.map = null;
    this._dpr = 1;
    this._descend = false; // descend (top-bar schematic) open?
    this._selectedName = null;
    this._selectedGate = null; // 'home' | 'field' | null — a gate is never enterable
    // galaxy ship-traversal: the vessel orbits / flies between systems (transit.js)
    this._vessel = null;
    this._route = null; // queued multi-hop waypoints (node indices) for graph traversal
    this._plan = null; // { target, path }: the previewed warp route (ghost + lane), not flown
    this._pose = null;
    this._vHeading = null; // eased render heading (smooths the orbit handoff)
    this._vBurn = 0; // eased plume
    this._pd = null; // pointer tracker for tap-to-fly (down pos, move dist, multi-touch)
    // real-ship render: offscreen pixel/z buffer for renderVesselInto (the in-system
    // mothership rasterizer), composited at the vessel's screen spot.
    this._shipBuf = null;
    this._shipCtx = null;
    this._shipId = null;
    this._shipZ = null;
    this._shipSeed = 0; // the ship's livery seed (the orbited system); see _drawShip
  }

  enter(game, ctx, W, H) {
    this._game = game; // stashed so hudAction (no game arg) can drive the core descent
    // A scene instance is REUSED across entries, so a jump abandoned by leaving
    // the map would otherwise survive: `hud` stuck false and `_collapse` stuck
    // at stage 'in', which update() can never clear (it only clears on 'out').
    // The map would come back headless and frozen. Clear it on the way in.
    this._abandonJump();
    // Prime the jump's audio the moment the map OPENS, long before a core is
    // reached. Decoding nine stems at the instant DESCEND is pressed is what
    // made the first jump silent in game while the tuner always sounded.
    preloadCollapseAudio();
    // The vessel-traversal state (orbit / fly / descend) drives selection now, so
    // GalaxyMap needs no onSelect / onTravel callbacks: update() rewrites the descend
    // target + button from the orbit state every frame, and DESCEND calls
    // requestTransition directly. GalaxyMap's own tap-select still fires but is
    // overridden each frame, so it has no visible effect.
    this.map = new GalaxyMap({
      gatesOf: () => (this._game ? this._game.gates : null),
      // ── THE FOG (Grade Arc S5) ── SENSORS hop radius from the vessel's own
      // position, union everything ever discovered. null = no fog (an S+
      // sensors array sees the whole galaxy).
      visibleOf: () => this._visibleSet(),
    });
    this.map.setViewport(W, H, this._dpr);
    // bind to the galaxy the player is in, if the location carries one
    if (game.location && game.location.galaxySeed != null) {
      this.map.setHomeBySeed(
        game.location.galaxySeed >>> 0,
        game.location.galaxyX,
        game.location.galaxyY,
      );
    } else {
      this.map.buildGalaxy();
    }
    this._orbitSystem(this._currentSystemIdx(game));
    // the ship wears the orbited system's livery; the warp mutates the global coat, so
    // _drawShip repaints it every frame.
    this._shipSeed =
      game.location && game.location.systemSeed != null ? game.location.systemSeed >>> 0 : 0;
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
  /** The fog's visible node set for the CURRENT galaxy, cached per state. */
  _visibleSet() {
    const game = this._game;
    const g = this.map && this.map.galaxy;
    if (!game || !g || !g.adj || !g.nodes) return null;
    const radius = sensorsRadiusFor(
      game.ship && game.ship.modules,
      game.crew && game.crew.starfarers,
    );
    if (!(radius < Infinity)) return null; // whole-galaxy sight: no fog at all
    const curId = this._vessel ? this._vessel.bodyId : this._currentSystemIdx(game);
    const cur = typeof curId === 'number' ? curId : this._currentSystemIdx(game);
    const nDisc = game.progress ? Object.keys(game.progress.discovered || {}).length : 0;
    const key =
      (game.location && game.location.galaxySeed) + ':' + cur + ':' + radius + ':' + nDisc;
    if (this._visCache && this._visCache.key === key) return this._visCache.set;
    const set = hopsWithin(g.adj, cur, radius);
    const gal = game.location && game.location.galaxySeed;
    for (let i = 0; i < g.nodes.length; i++) {
      if (set.has(i)) continue;
      if (isDiscovered(game, gal + '/' + g.nodes[i].systemSeed)) set.add(i);
    }
    this._visCache = { key, set };
    return set;
  }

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

  // Black-hole-core descent (replaces the removed universe view): drop into a NEW random
  // galaxy and arrive at its OUTER RIM, orbiting the outermost system. One-way deeper; the
  // run KEEPs its accumulation. (Depth-ramped core influence + a cinematic gate come later.)
  // THE BLACK-HOLE JUMP (Mac 2026-07-19). The descent is not a scene change —
  // it is a rebind in place — so the transition lives HERE rather than in the
  // Runtime's goto dispatch. The sequence: capture the frame you are looking
  // at, collapse it into the hole where the hole actually IS on screen, swap
  // the galaxy while the screen is dead, then run the same sequence BACKWARDS
  // to reveal where you landed. The HUD dies with the picture (`hud = false`),
  // because a cockpit bar floating over a dead screen breaks the whole idea.
  // THE JUMP, shared. A black-hole descent and a neutron-gate warp are the same
  // move — the screen is eaten, the world is swapped while it is dead, and the
  // sequence runs backwards to reveal where you landed. Only the singularity's
  // position and what happens on the dead frame differ, so both are arguments.
  // (Mac 2026-07-19: "the neutron star should use the same warp.")
  _jumpThrough(game, hole, rebind) {
    if (this._collapse) return; // already falling
    preloadCollapseAudio();
    this._shot = this._capture();
    this.hud = false;
    startCollapse({
      fromFrame: this._shot,
      holeX: hole.x,
      holeY: hole.y,
      mode: 'in',
      onComplete: () => {
        // the screen is dead: the only moment the swap is invisible
        rebind();
        this._shot = this._capture();
        startCollapse({
          fromFrame: this._shot,
          holeX: 0.5,
          holeY: 0.5,
          mode: 'out',
          onComplete: () => {
            this._collapse = null;
            this.hud = true;
          },
        });
        this._collapse = { stage: 'out', game };
      },
    });
    this._collapse = { stage: 'in', game };
  }

  _descendThroughCore(game) {
    this._jumpThrough(game, this._corePoint(), () => this._rebindDeeper(game));
  }

  /** Drop any in-flight jump and put the scene back the way it was. */
  _abandonJump() {
    if (this._collapse) abortCollapse();
    this._collapse = null;
    this._capturing = false;
    this.hud = true;
  }

  /** Where a galaxy node sits on screen, 0..1 — so the picture is eaten by the
   *  object you are actually orbiting, whichever kind it is. */
  _nodePoint(idx) {
    const ns = this.map && this.map.galaxy ? this.map.galaxy.nodes : null;
    const W = this.map ? this.map._W || 0 : 0;
    const H = this.map ? this.map._H || 0 : 0;
    if (!ns || !ns[idx] || !W || !H) return { x: 0.5, y: 0.5 };
    const [px, py] = this.map.project(ns[idx].x, ns[idx].y);
    return {
      x: Math.max(0.08, Math.min(0.92, px / W)),
      y: Math.max(0.08, Math.min(0.92, py / H)),
    };
  }

  /** The core is node 0 of every galaxy, so its point is just the node point. */
  _corePoint() {
    return this._nodePoint(0);
  }

  /** Render the live map into an offscreen buffer at viewport size. */
  _capture() {
    const W = Math.max(1, this.map._W || 1);
    const H = Math.max(1, this.map._H || 1);
    const cv = this._shotCv || (this._shotCv = document.createElement('canvas'));
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const c = cv.getContext('2d');
    c.clearRect(0, 0, cv.width, cv.height);
    this._capturing = true;
    try {
      this.render(c, cv.width, cv.height, this._game);
    } finally {
      this._capturing = false;
    }
    return cv;
  }

  _rebindDeeper(game) {
    const newSeed = (Math.random() * 0xffffffff) >>> 0;
    this.map.bindStandaloneGalaxy(newSeed);
    const ns = this.map.galaxy.nodes;
    let rim = 0,
      rimR = -1; // outermost NON-neutron node (the arrival)
    let anyRim = 0,
      anyR = -1; // outermost node of ANY class (degenerate fallback)
    for (let i = 0; i < ns.length; i++) {
      const r = Math.hypot(ns[i].x, ns[i].y);
      if (r > anyR) {
        anyR = r;
        anyRim = i;
      }
      if (ns[i].starClass === 'neutron_star') continue; // never ARRIVE in a GATE (a neutron IS a gate now — see neutronGates.js)
      if (r > rimR) {
        rimR = r;
        rim = i;
      }
    }
    if (rimR < 0) rim = anyRim; // every node a gate (unreachable): outermost of ANY class, never the core (node 0)
    game.location = this.map.locationOf(ns[rim]); // standalone galaxy + the rim system
    this._orbitSystem(rim);
    this._shipSeed = ns[rim].systemSeed >>> 0;
    this._plan = null;
    this._descend = false;
  }

  // NEUTRON GATE warp (Mac 2026-07-19). A gate is not enterable: entering IS the
  // trip. A FIELD gate returns you to the system you started in and bookmarks
  // where you left; the HOME gate resumes that bookmark, dropping you back at
  // the gate in the deep. Same shape as the core descent — bind the destination
  // galaxy if it differs, seat the location, orbit it — so both warps arrive the
  // same way. Inert (no-op) when there is no trip to make.
  _warpThroughGate(game) {
    const here = this._selectedLocation;
    const gates = game && game.gates;
    const trip = resolveGateWarp(gates, this._selectedGate, here);
    if (!trip || !this.map) return;
    // the gate you are orbiting is the singularity the picture falls into
    const at = this._vessel ? this._vessel.bodyId : this._currentSystemIdx(game);
    this._jumpThrough(game, this._nodePoint(at), () => this._applyGateWarp(game, trip));
  }

  /** Land the gate trip. Runs on the DEAD frame, so the galaxy can change
   *  without anyone seeing it happen. */
  _applyGateWarp(game, trip) {
    const gates = game && game.gates;
    if (trip.bookmark && gates) gates.lastWarp = { ...trip.bookmark };
    const dest = trip.to;
    if (dest.galaxySeed != null && this.map.seed >>> 0 !== dest.galaxySeed >>> 0) {
      // a different galaxy: bind it (the overlay re-applies, so its gates hold)
      this.map.setHomeBySeed(dest.galaxySeed >>> 0, dest.galaxyX, dest.galaxyY);
    }
    if (!this.map.galaxy || !this.map.galaxy.nodes.length) return; // unbound: nothing to orbit
    game.location = { ...dest };
    this._orbitSystem(this._currentSystemIdx(game));
    this._shipSeed = (dest.systemSeed ?? 0) >>> 0;
    this._route = null;
    this._plan = null;
    this._descend = false;
  }

  // Movement-audio motion: the mothership's drive plays here (galaxy traversal),
  // idling between systems and swelling to full in transit. Read each frame by
  // the runtime -> ambience.setMovement.
  shipMotion() {
    if (!this._vessel) return null;
    return { ship: 'vessel', moving: this._vessel.mode === 'transit' };
  }

  update(dt, game) {
    if (this._collapse) {
      // the vessel, the orbit and the camera all hold still while the screen is
      // being eaten; only the transition advances
      tickCollapse(dt);
      // clear on ANY finished stage, not just 'out'. The 'in' stage normally
      // hands off to 'out' inside its own completion, but if that hand-off ever
      // fails to happen the scene must still recover rather than sit headless
      // and frozen forever.
      if (collapseDone() && this._collapse) {
        this._collapse = null;
        this.hud = true;
      }
      return;
    }
    void game;
    if (!this.map || !this._vessel) return;
    // dt arrives in ms; the transit core + the eases below are tuned in seconds (matches
    // vesselScene + the prototype). Without this the parked orbit spins ~60x too fast
    // (twirling) and the heading/plume eases clamp to 1 (snap on every frame).
    const s = (dt > 50 ? 50 : dt) / 1000;
    const T = this._gtune();
    const wasTransit = this._vessel.mode === 'transit';
    this._vessel = stepTransit(this._vessel, s, (id) => this._posOf(id), 0, T);
    // multi-hop routing: a hop just landed -> advance the queued route to the next
    // waypoint, so the ship walks the link graph instead of halting at the first hop.
    if (wasTransit && this._vessel.mode === 'orbit' && this._route && this._route.length) {
      // WARP CORES: pay for the next leg on arrival. Run dry and the route HALTS
      // here — you stop at the system you made, which is the honest end of range.
      if (spendCores(this._game)) {
        const next = this._route.shift();
        if (!this._route.length) this._route = null;
        this._vessel = selectTarget(this._vessel, next, (id) => this._posOf(id), 0, T, null);
      } else {
        this._route = null;
      }
    }
    const pose = vesselPose(this._vessel, (id) => this._posOf(id), 0, T);
    // ease the rendered heading + plume so the transit<->orbit handoff turns and
    // ramps smoothly instead of snapping (matches the system view).
    if (this._vHeading == null) this._vHeading = pose.heading;
    else {
      let dh = pose.heading - this._vHeading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      this._vHeading += dh * Math.min(1, s * 2.5);
    }
    this._vBurn += (pose.burn - this._vBurn) * Math.min(1, s * 6);
    // follow the vessel (galaxy view is the only view now)
    if (this.map.mode === 'galaxy') {
      this.map.cam.panX += (pose.x - this.map.cam.panX) * TRAVERSAL.FOLLOW_EASE;
      this.map.cam.panY += (pose.y - this.map.cam.panY) * TRAVERSAL.FOLLOW_EASE;
    }
    this._pose = pose;

    // descend affordance: while orbiting a system in galaxy view, that system is
    // the descend target (drives the visor + the MENU descend action). Transiting, or
    // in the universe view, there is nothing to descend into.
    if (this.map.mode === 'galaxy' && this._vessel.mode === 'orbit') {
      const n = this.map.galaxy ? this.map.galaxy.nodes[this._vessel.bodyId] : null;
      if (n) {
        this._selectedLocation = this.map.locationOf(n);
        this._selectedName = this.map.systemName(n);
        this._selectedIsCore = this._selectedLocation
          ? isCoreSystem(this._selectedLocation.galaxySeed, this._selectedLocation.systemSeed)
          : false;
        // NEUTRON GATES: a gate is not a place you can enter — entering IS the
        // warp, so the orbited system's gate kind drives both the button and
        // the action (see hudAction / _warpThroughGate).
        this._selectedGate = this._selectedLocation
          ? gateKindAt(
              this._game && this._game.gates,
              this._selectedLocation.galaxySeed,
              this._selectedLocation.systemSeed,
            )
          : null;
      }
    } else if (this.map.mode === 'galaxy') {
      this._selectedLocation = null;
      this._selectedGate = null;
    }
  }

  _ensureShipBuf() {
    if (this._shipBuf) return;
    this._shipBuf = document.createElement('canvas');
    this._shipBuf.width = SHIP_BUF;
    this._shipBuf.height = SHIP_BUF;
    this._shipCtx = this._shipBuf.getContext('2d');
    this._shipCtx.imageSmoothingEnabled = false;
    this._shipId = this._shipCtx.createImageData(SHIP_BUF, SHIP_BUF);
    this._shipZ = new Float32Array(SHIP_BUF * SHIP_BUF);
  }

  // the player vessel at galaxy scale: the real in-system mothership (renderVesselInto)
  // rasterized into the offscreen buffer + composited, with a faint glow so it reads
  // against the galaxy haze. heading turns the MODEL (nose +Y -> travel), not the camera.
  _drawShip(ctx, sx, sy, heading, burn, alpha = 1) {
    this._ensureShipBuf();
    // repaint every frame: paintBaseFlame mutates the global ship coat and the
    // warp resets it, so a paint-once flag would leave the ship wrong after a
    // warp. Base hull (no random livery) + a seed-random booster flame.
    paintBaseFlame(this._shipSeed);
    // a faint glow so the small ship reads against the galaxy haze (on the main canvas)
    const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, TRAVERSAL.SHIP_SCALE * 1100);
    gr.addColorStop(0, `rgba(150,210,255,${TRAVERSAL.SHIP_GLOW * alpha})`);
    gr.addColorStop(1, 'rgba(150,210,255,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(sx, sy, TRAVERSAL.SHIP_SCALE * 1100, 0, Math.PI * 2);
    ctx.fill();
    // rasterize the mothership into a small offscreen buffer (it is tiny + always
    // screen-centered, so a full-window buffer is wasteful), then blit it centered so
    // the ship's centre lands at (sx, sy).
    const h = SHIP_BUF / 2;
    this._shipId.data.fill(0);
    this._shipZ.fill(0);
    renderVesselInto(
      { bctx: this._shipCtx, id: this._shipId, zbuf: this._shipZ, BW: SHIP_BUF, BH: SHIP_BUF },
      {
        yawRad: 0, // fixed turntable; heading turns the model, not the camera
        headingRad: heading - Math.PI / 2, // nose +Y -> travel
        pitchRad: TRAVERSAL.SHIP_PITCH,
        scale: TRAVERSAL.SHIP_SCALE,
        sunAngleDeg: TRAVERSAL.SHIP_SUN,
        cx: h,
        cy: h,
      },
      performance.now() / 1000,
      burn,
    );
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(this._shipBuf, sx - h, sy - h);
    ctx.restore();
  }

  render(ctx, W, H, game) {
    if (!this.map) return;
    // While the jump runs it OWNS the frame — the map underneath is already
    // captured. `_capturing` guards the re-entry: _capture() calls render() to
    // take its own snapshot, and without the guard that would draw the collapse
    // into the very frame the collapse is about to eat.
    if (this._collapse && !this._capturing) {
      renderCollapse(ctx, W, H);
      return;
    }
    // hud=false: the cockpit visor (drawn by the runtime overlay) replaces
    // GalaxyMap's built-in top-left location text.
    this.map.render(ctx, W, H, false);
    if (this._vessel && this._pose && this.map.mode === 'galaxy') {
      if (this._plan && this._plan.path && this._plan.path.length >= 2) this._drawPlan(ctx);
      const [sx, sy] = this.map.project(this._pose.x, this._pose.y);
      const heading = this._vHeading != null ? this._vHeading : this._pose.heading;
      this._drawShip(ctx, sx, sy, heading, this._vBurn);
    }
    void game;
  }

  // Draw the previewed warp route: a colored lane over the path edges with pips
  // marching toward the target, rings on the parked + destination systems, and a
  // transparent ghost ship parked at the destination. Ported from warp-planner.html.
  _drawPlan(ctx) {
    const nodes = this.map.galaxy.nodes;
    const path = this._plan.path;
    const t = performance.now() / 1000;
    const pts = path.map((i) => this.map.project(nodes[i].x, nodes[i].y));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = PLAN.PATH_WIDTH;
    ctx.strokeStyle = `hsla(${PLAN.PATH_HUE}, ${PLAN.PATH_SAT}%, 62%, ${PLAN.PATH_ALPHA})`;
    if (PLAN.PATH_GLOW > 0) {
      ctx.shadowColor = `hsla(${PLAN.PATH_HUE}, ${PLAN.PATH_SAT}%, 62%, 0.9)`;
      ctx.shadowBlur = PLAN.PATH_GLOW;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // marching pips that flow from the parked node toward the target
    const gap = PLAN.PIP_GAP;
    const phase = gap > 0 ? (t * PLAN.PIP_SPEED * gap) % gap : 0;
    ctx.fillStyle = `hsla(${PLAN.PATH_HUE}, ${PLAN.PATH_SAT}%, 78%, 1)`;
    let g = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0],
        ay = pts[i][1],
        bx = pts[i + 1][0],
        by = pts[i + 1][1];
      const seg = Math.hypot(bx - ax, by - ay);
      if (seg < 0.001) continue;
      const ux = (bx - ax) / seg,
        uy = (by - ay) / seg;
      let local = (((phase - g) % gap) + gap) % gap;
      for (; local <= seg; local += gap) {
        ctx.beginPath();
        ctx.arc(ax + ux * local, ay + uy * local, PLAN.PIP_SIZE, 0, Math.PI * 2);
        ctx.fill();
      }
      g += seg;
    }
    ctx.restore();
    this._planRing(ctx, pts[0], 9, PLAN.START_RING);
    this._planRing(ctx, pts[pts.length - 1], 11, PLAN.TARGET_RING);
    // ghost ship parked at the destination, facing along the final hop
    const a = nodes[path[path.length - 2]];
    const b = nodes[this._plan.target];
    const gh = Math.atan2(b.y - a.y, b.x - a.x);
    const pulse = 1 - PLAN.GHOST_PULSE * 0.5 * (1 + Math.sin(t * 3));
    this._drawShip(
      ctx,
      pts[pts.length - 1][0],
      pts[pts.length - 1][1],
      gh,
      0,
      Math.max(0, PLAN.GHOST_ALPHA * pulse),
    );
  }

  _planRing(ctx, pt, rpx, intensity) {
    if (intensity <= 0) return;
    ctx.strokeStyle = `hsla(${PLAN.PATH_HUE}, ${PLAN.PATH_SAT}%, 66%, ${intensity})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(pt[0], pt[1], rpx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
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
    // the ship's screen pose at the warp render size (the map viewport is W,H here,
    // before the restore below), so the warp eases the ship from where it actually
    // sits on the map instead of snapping it to the launch anchor. Mirrors the live
    // render: project the pose, use the eased heading.
    let shipStart = null;
    if (this._vessel && this._pose && this.map.mode === 'galaxy') {
      const [psx, psy] = this.map.project(this._pose.x, this._pose.y);
      shipStart = {
        x: psx,
        y: psy,
        heading: this._vHeading != null ? this._vHeading : this._pose.heading,
      };
    }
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
    return { backdrop: this._wcBuf, stars, bodies: [], shipStart };
  }

  // ── persistent cockpit HUD hooks. The visor shows the occupied galaxy; tapping
  // it (hudAction) opens / retracts a schematic view of the system the vessel is
  // orbiting. Flying down INTO that system is the cockpit MENU action (a condensed
  // warp; see hudAction). ──
  hudState() {
    const g = this.map && this.map.galaxy;
    const sel = this._selectedLocation;
    const seed = sel ? sel.systemSeed >>> 0 : 0;
    // The center medallion: PLAN when a warp route is staged (tapping a node previews it -- the
    // button commits it), else EMBARK while a drop-into-system is available (orbiting a selected,
    // non-core system), else the generic MENU. Descend is driven by tapping the top bar (the visor).
    const canEmbark =
      !this._plan &&
      !!this._vessel &&
      this._vessel.mode === 'orbit' &&
      !!sel &&
      !this._selectedIsCore &&
      !this._selectedGate; // a gate has no interior to embark into
    // NEUTRON GATES: orbiting one offers the WARP instead — RETURN (a field gate
    // sends you home) or RESUME (home sends you back to the gate you left). A
    // home gate with no bookmark yet is inert, so it falls through to MENU.
    const atGate =
      !this._plan && !!this._vessel && this._vessel.mode === 'orbit' && !!this._selectedGate;
    const gateTrip = atGate
      ? resolveGateWarp(this._game && this._game.gates, this._selectedGate, sel)
      : null;
    // WARP CORES: a jump you cannot pay for is refused up front — the medallion
    // says NO CORES instead of PLAN / EMBARK-at-the-core, so the block is read
    // before it is pressed rather than a press that does nothing.
    const needsCore = !!this._plan; // only a lateral route is bought; the core jump is free
    const broke = needsCore && !canAffordWarp(this._game);
    // orbiting the core: the button IS the descent, so say so. It fired before
    // this and worked, but it read MENU — the one action the whole run is aimed
    // at was the least discoverable thing on the screen.
    const atCore =
      !this._plan && !!this._vessel && this._vessel.mode === 'orbit' && !!this._selectedIsCore;
    const ctx = broke
      ? 'no_cores'
      : atCore
        ? 'core_jump'
        : this._plan
          ? 'plan'
          : gateTrip
            ? this._selectedGate === 'field'
              ? 'gate_return'
              : 'gate_resume'
            : canEmbark
              ? 'view_system'
              : 'other';
    if (this._descend && sel) {
      return {
        level: 'system',
        name: this._selectedName || '',
        sub: null,
        context: ctx,
        dest: { open: false },
        descend: { open: true, seed, isCore: !!this._selectedIsCore },
      };
    }
    return {
      level: 'galaxy',
      name: g ? g.name : '',
      sub: null,
      context: ctx,
      dest: { open: false },
      descend: { open: false, seed },
    };
  }

  hudAction(id) {
    // tap the top bar (visor) to open / retract the system schematic
    if (id === 'visor' && this._selectedLocation) {
      this._descend = !this._descend;
      return;
    }
    // The cockpit MENU center button is the context action in the map: commit a
    // planned warp route if one is active, else drop into the orbited system (the
    // condensed warp -> flight). No separate WARP/DESCEND buttons.
    if (id === 'bay:menu') {
      if (this._plan) {
        this._flyRouteTo(this._plan.target);
        this._plan = null;
      } else if (this._vessel && this._vessel.mode === 'orbit' && this._selectedIsCore) {
        this._descendThroughCore(this._game); // black-hole-core warp -> drop into a new galaxy at its rim
      } else if (this._selectedGate && this._vessel && this._vessel.mode === 'orbit') {
        this._warpThroughGate(this._game); // NEUTRON GATE: entering IS the warp; there is no interior
      } else if (this._selectedLocation && this._vessel && this._vessel.mode === 'orbit') {
        this.requestTransition({
          to: 'flight',
          location: this._selectedLocation,
          effect: 'warp',
          warpMode: 'condensed',
        });
      }
    }
  }

  exit(game) {
    // leaving mid-jump: silence the schedule and drop the transition rather
    // than leaving voices playing over whatever scene comes next
    this._abandonJump();
    // persist the galaxy the map ended on (so a later return is coherent)
    if (this.map && this.map.home && this.map.home.galaxySeed != null && game.location) {
      game.location = {
        ...game.location,
        galaxySeed: this.map.home.galaxySeed >>> 0,
        galaxyX: this.map.home.wx,
        galaxyY: this.map.home.wy,
      };
    }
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
    const visTap = this._visibleSet();
    for (let i = 0; i < ns.length; i++) {
      if (visTap && !visTap.has(i)) continue; // the fog is not a target (S5)
      const d = Math.hypot(ns[i].x - wx, ns[i].y - wy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      this._descend = false; // planning a route retracts the schematic panel
      this._planTo(best);
    }
  }

  // Tapping a system PLANS a warp route (it does not fly): preview the shortest path
  // from the parked system with a ghost + colored lane. WARP commits it. Only while
  // orbiting -- taps are ignored mid-flight. Tapping the parked system clears the plan.
  _planTo(target) {
    if (!this._vessel || this._vessel.mode !== 'orbit') return;
    const cur = this._vessel.bodyId;
    const g = this.map.galaxy;
    if (target < 0 || target === cur || !g || !g.adj || !g.nodes) {
      this._plan = null;
      return;
    }
    const vis = this._visibleSet();
    if (vis && !vis.has(target)) {
      this._plan = null; // sight gates where you can go (S5)
      return;
    }
    const path = shortestPath(g.adj, g.nodes, cur, target);
    this._plan = path && path.length >= 2 ? { target, path } : null;
  }

  // Route the vessel to node `best` along the link graph (multi-hop) rather than a
  // straight cut: shortest path from where the ship is (orbiting) or is heading
  // (transiting), queue the hops, start the first. update() advances the queue on each
  // arrival. Falls back to a direct hop if the galaxy graph is somehow absent.
  _flyRouteTo(best) {
    const g = this.map.galaxy;
    const posOf = (id) => this._posOf(id);
    const T = this._gtune();
    const anchor = this._vessel.mode === 'orbit' ? this._vessel.bodyId : this._vessel.toId;
    const path = g && g.adj && g.nodes ? shortestPath(g.adj, g.nodes, anchor, best) : null;
    if (!path) {
      this._route = null; // no graph / unreachable -> direct hop (old behaviour)
      this._vessel = selectTarget(this._vessel, best, posOf, 0, T, null);
      return;
    }
    if (path.length < 2) {
      this._route = null; // already at the target
      return;
    }
    this._route = path.slice(1); // hops after the anchor: [w1, ..., best]
    if (this._vessel.mode === 'orbit') {
      // orbiting -> kick the first hop now; transiting -> the in-flight hop to `anchor`
      // (its toId) finishes first, then update() advances the queue.
      // WARP CORES: each hop is charged as it starts. Nothing to pay with = the
      // route never leaves (the button already reads NO CORES).
      if (!spendCores(this._game)) {
        this._route = null;
        return;
      }
      const next = this._route.shift();
      if (!this._route.length) this._route = null;
      this._vessel = selectTarget(this._vessel, next, posOf, 0, T, null);
    }
  }
}
