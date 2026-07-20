// ─────────────────────────────────────────────────────────────
// GalaxyMap — the interactive galaxy nav map, as a mountable
// component (no DOM-by-id, no RAF, no canvas ownership).
//
// One tier now: the galaxy view -> inside one galaxy (selectable systems);
// zoom floors at Z_CROSS (the full-galaxy frame) -- you cannot zoom out.
// The old universe browse tier was removed (the Core Descent direction): the
// galactic-core black hole now drops you into a fresh galaxy (mapScene's
// _descendThroughCore -> bindStandaloneGalaxy), not a navigable universe.
// `mode` is retained (always 'galaxy') only because mapScene reads it.
//
// Both the standalone overworld prototype and the flight prototype mount this,
// so there is one source of truth. The host owns the canvas + sizing + loop and
// calls: render(ctx, W, H) each frame, and forwards pointer/wheel events.
// See [[Space Map Arc]] + [[Core Descent Arc]].
// ─────────────────────────────────────────────────────────────

import { generateGalaxy, GALAXY_TYPES } from './galaxyGen.js';
import { applyGateOverlay } from '../neutronGates.js';
import { renderGalaxy, GALAXY_RENDER_TUNING } from './galaxyRender.js';
import { renderBlackHoleField } from '../celestial/blackHoleField.js';
import { queryUniverse, CHUNK } from './universeGen.js';
import { universeLocation, withGalaxy, withSystem } from './cosmosSpine.js';
import { drawGalaxyBackdrop } from './mapBackdrop.js';
import { STAR_RAMPS, hexRgb } from '../celestial/palette.js';
import { renderBody } from '../celestial/index.js';
import { drawText } from '../../ui/pixelText.js';

export const GALAXY_MAP_TUNING = {
  UNIVERSE_SEED: 0x5eed,
  Z_CROSS: 0.6, // galaxy zoom floors here; the universe (below) is warp-only
  Z_MIN: 0.04, // most-zoomed-out (universe)
  Z_MAX: 6,
  // Universe-zoom scale (sizes the universe galaxy-sprites): uZoom = cam.zoom * UZK.
  // Originally tuned so the home galaxy ~filled the view at the Z_CROSS zoom handoff;
  // that handoff was removed 2026-06-18 (universe is warp-only), but the scale still
  // sets the sprite sizes.
  UZK: 33,
  HAZE_N: 96, // low-res unified-field resolution (height); upscaled smooth
  // Neutron-star map feature: neutron-system nodes render as a large prominent sprite
  // (the redesigned neutron render) like the black-hole core -- not a plain dot. Sized
  // off the view scale (zoom-aware, consistent with the core), cranked large.
  NEUTRON_SIZE: 0.42, // sprite diameter as a fraction of viewScale
  NEUTRON_CAP: 190, // px cap so high zoom doesn't blow it up
};

// Neutron-star map sprites are STATIC (rendered once per seed at the cap size, then
// reused) so a galaxy with several neutron nodes never thrashes the live throttled
// render -- and, crucially, continuous pinch/wheel zoom never re-renders them (the
// caller scales the cached sprite to the live zoom size on draw). Cached module-wide,
// keyed by system seed; LRU-evicted.
const _neutronMapCache = new Map();
function neutronMapSprite(seed) {
  let c = _neutronMapCache.get(seed);
  if (!c) {
    const res = renderBody({
      type: 'star',
      classId: 'neutron_star',
      seed,
      rotation: 0.35,
      drawPx: GALAXY_MAP_TUNING.NEUTRON_CAP,
    });
    c = document.createElement('canvas');
    c.width = res.canvas.width;
    c.height = res.canvas.height;
    c.getContext('2d').drawImage(res.canvas, 0, 0);
    _neutronMapCache.set(seed, c);
    if (_neutronMapCache.size > 24) _neutronMapCache.delete(_neutronMapCache.keys().next().value);
  }
  return c;
}

export class GalaxyMap {
  /**
   * @param {object} [opts]
   *   opts.universeSeed   — universe field seed (default GALAXY_MAP_TUNING.UNIVERSE_SEED)
   *   opts.onSelect(node) — called when a system is selected/deselected (node|null)
   *   opts.onTravel(node) — called when the host's TRAVEL action fires on a selection
   */
  constructor(opts = {}) {
    const T = GALAXY_MAP_TUNING;
    this.universeSeed = (opts.universeSeed ?? T.UNIVERSE_SEED) >>> 0;
    this.onSelect = opts.onSelect || null;
    this.onTravel = opts.onTravel || null;
    // NEUTRON GATES: a getter for the run's gate state, injected the same way the
    // callbacks are so the map stays decoupled from game state. Every galaxy this
    // map binds is overlaid through it, so the ONLY neutron stars drawn (and the
    // only ones galaxyField reads for regional influence) are real gates.
    this.gatesOf = opts.gatesOf || (() => null);

    this.seed = 0x51a2b;
    this.typeIdx = -1;
    this.galaxy = null;
    this.cam = { panX: 0, panY: 0, zoom: 1 };
    this.selectedId = null;

    this.mode = 'galaxy'; // always 'galaxy' now (universe view removed); mapScene reads it
    this.home = null; // { galaxySeed, wx, wy, r, type }

    // input state
    this._pointers = new Map();
    this._pinchDist = 0;
    this._drag = { active: false, id: null, lastX: 0, lastY: 0, moved: 0, downX: 0, downY: 0 };

    // galaxy-field texture cache
    this._galaxyTex = null;
    this._texKey = '';

    // last render size (for client→buffer scaling of pointer coords)
    this._W = 0;
    this._H = 0;
    this._dpr = 1; // buffer px per client px (host sets via setViewport)
  }

  // ── Home-galaxy binding ─────────────────────────────────────────────────
  // The query window must exceed the galaxy spacing (~CHUNK) or it can find none.
  pickHomeNear(wx, wy) {
    const cands = queryUniverse(
      this.universeSeed,
      wx - CHUNK,
      wy - CHUNK,
      wx + CHUNK,
      wy + CHUNK,
      1,
    );
    let best = null;
    let bd = 1e9;
    for (const n of cands) {
      const d = (n.x - wx) ** 2 + (n.y - wy) ** 2;
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  // The ONE choke point every galaxy bind passes through: rewrite node classes so
  // the only neutron stars present are the run's gates. Pure over the run state,
  // so re-binding the same galaxy always yields the same map.
  _overlayGates(galaxy) {
    return applyGateOverlay(galaxy, this.seed >>> 0, this.gatesOf());
  }

  buildGalaxy() {
    if (!this.home) this.home = this.pickHomeNear(0, 0);
    if (this.home) {
      this.seed = this.home.galaxySeed >>> 0;
      this.galaxy = this._overlayGates(generateGalaxy(this.seed, null));
    } else {
      const forceType = this.typeIdx >= 0 ? GALAXY_TYPES[this.typeIdx] : null;
      this.galaxy = this._overlayGates(generateGalaxy(this.seed >>> 0, forceType));
    }
    this.cam.panX = 0;
    this.cam.panY = 0;
    this.cam.zoom = 1;
    this.mode = 'galaxy';
    this.selectedId = null;
    this._texKey = '';
    this._emitSelect();
  }

  /** Bind to a specific galaxy seed, positioning home at the universe node that
   *  carries it if present near the seed's implied location (used by the flight
   *  handoff: the system's galaxy). Falls back to a standalone galaxy. */
  setHomeBySeed(galaxySeed, galaxyX, galaxyY) {
    const gs = galaxySeed >>> 0;
    if (galaxyX != null && galaxyY != null) {
      // position carried in the location (a universe galaxy; locationOf always stashes it) -> bind there
      this.home = { galaxySeed: gs, wx: galaxyX, wy: galaxyY };
    } else {
      // no position -> a descended/standalone galaxy. The only caller (mapScene.enter) passes
      // null galaxyX/Y solely for these now (universe galaxies carry their position, the initial
      // location has no galaxySeed so it binds via buildGalaxy). Bind standalone directly; the old
      // universe-node search always missed here (a descended seed is not a universe node).
      this.home = { galaxySeed: gs, wx: null, wy: null };
    }
    this.buildGalaxy();
  }

  /** Bind home to the nearest universe galaxy around a world point. */
  setHomeNear(wx, wy) {
    const h = this.pickHomeNear(wx, wy);
    if (h) this.home = { galaxySeed: h.galaxySeed, wx: h.x, wy: h.y, r: h.radius, type: h.type };
    this.buildGalaxy();
  }

  // ── Host-facing actions (NEW / TYPE buttons) ────────────────────────────
  newRandomGalaxy() {
    const wx = (Math.random() * 2 - 1) * 200;
    const wy = (Math.random() * 2 - 1) * 200;
    this.setHomeNear(wx, wy);
  }

  cycleType() {
    this.typeIdx = (this.typeIdx + 1) % GALAXY_TYPES.length;
    const want = GALAXY_TYPES[this.typeIdx];
    const cx = this.home ? (this.home.wx != null ? this.home.wx : this.home.x) : 0;
    const cy = this.home ? (this.home.wy != null ? this.home.wy : this.home.y) : 0;
    const cands = queryUniverse(this.universeSeed, cx - 40, cy - 40, cx + 40, cy + 40, 1).filter(
      (n) => n.type === want,
    );
    if (cands.length) {
      let best = cands[0];
      let bd = 1e9;
      for (const n of cands) {
        const d = (n.x - cx) ** 2 + (n.y - cy) ** 2;
        if (d < bd) {
          bd = d;
          best = n;
        }
      }
      this.home = {
        galaxySeed: best.galaxySeed,
        wx: best.x,
        wy: best.y,
        r: best.radius,
        type: best.type,
      };
    }
    this.buildGalaxy();
  }

  /** The full cosmos location of a system node: this map's universe + current
   *  galaxy (a real universe node) + the node's systemSeed. So a host (the flight
   *  scene) gets the real place, never re-deriving the galaxy from the system. */
  locationOf(node) {
    // stash the galaxy's universe position so a re-entry (warp back) skips the node search
    const gx = this.home && this.home.wx != null ? this.home.wx : null;
    const gy = this.home && this.home.wy != null ? this.home.wy : null;
    const loc = withGalaxy(universeLocation(this.universeSeed), this.seed >>> 0, gx, gy);
    return node ? withSystem(loc, node.systemSeed) : loc;
  }

  triggerTravel() {
    if (this.selectedId == null || !this.onTravel) return;
    const node = this.nodeById(this.selectedId);
    this.onTravel(node, this.locationOf(node));
  }

  // ── Identity / projection helpers ───────────────────────────────────────
  nodeKey(n) {
    return n.systemSeed >>> 0;
  }
  nodeById(id) {
    return this.galaxy ? this.galaxy.nodes.find((n) => this.nodeKey(n) === id) : null;
  }
  systemName(n) {
    return 'SYS-' + (n.systemSeed >>> 0).toString(36).toUpperCase().slice(0, 5);
  }
  selectedNode() {
    return this.selectedId != null ? this.nodeById(this.selectedId) : null;
  }

  _viewScale() {
    return (this._H / 2) * this.cam.zoom;
  }
  // ── THE DISPLAY CAMERA (Pixel Lock, phase 2) ───────────────────────────
  // The smooth pan, snapped to whole SCREEN pixels. Everything that draws a
  // world-anchored thing projects through this and nothing through the raw pan,
  // because the dungeon's crawl turned out not to be either camera on its own —
  // it was a terrain camera and an overlay camera sliding AGAINST each other.
  // Two individually well-behaved cameras still shimmer. There is one here.
  _displayPan() {
    const s = this._viewScale() || 1;
    return [Math.round(this.cam.panX * s) / s, Math.round(this.cam.panY * s) / s];
  }
  /**
   * World -> screen, on the pixel grid. Rounded on the way out as well as
   * snapped on the way in: the snap stops the camera sliding under everything,
   * and the round stops each thing landing on a fraction of its own. Both are
   * needed — either alone still leaves sub-pixel motion in the frame.
   */
  project(gx, gy) {
    const s = this._viewScale();
    const [pX, pY] = this._displayPan();
    return [Math.round(this._W / 2 + (gx - pX) * s), Math.round(this._H / 2 + (gy - pY) * s)];
  }
  /** Screen -> world. Uses the SAME display pan, so a tap lands where the eye
   *  says it does rather than where the un-snapped camera thinks it is. */
  unproject(px, py) {
    const s = this._viewScale();
    const [pX, pY] = this._displayPan();
    return [(px - this._W / 2) / s + pX, (py - this._H / 2) / s + pY];
  }

  _emitSelect() {
    if (this.onSelect) this.onSelect(this.selectedNode());
  }

  // ── Input ───────────────────────────────────────────────────────────────
  // The host forwards pointer events with BUFFER-space coords already scaled,
  // plus a dpr for delta conversion. To keep the API simple we accept client
  // coords + a dpr (buffer px per client px) and do the scaling internally.
  setViewport(W, H, dpr) {
    this._W = W;
    this._H = H;
    if (dpr) this._dpr = dpr;
  }

  applyZoom(factor) {
    const T = GALAXY_MAP_TUNING;
    // The galaxy view bottoms out at the full-galaxy frame (Z_CROSS): you cannot zoom out.
    const zMin = T.Z_CROSS;
    this.cam.zoom = Math.max(zMin, Math.min(T.Z_MAX, this.cam.zoom * factor));
    this._clampCam();
  }

  _twoFingerDist() {
    const pts = [...this._pointers.values()];
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  pointerDown(id, clientX, clientY) {
    this._pointers.set(id, { x: clientX, y: clientY });
    if (this._pointers.size === 2) {
      this._drag.active = false;
      this._pinchDist = this._twoFingerDist();
    } else if (this._pointers.size === 1) {
      const d = this._drag;
      d.active = true;
      d.id = id;
      d.lastX = clientX;
      d.lastY = clientY;
      d.downX = clientX;
      d.downY = clientY;
      d.moved = 0;
    }
  }

  pointerMove(id, clientX, clientY) {
    if (this._pointers.has(id)) this._pointers.set(id, { x: clientX, y: clientY });
    if (this._pointers.size === 2) {
      const d = this._twoFingerDist();
      if (this._pinchDist > 0 && d > 0) this.applyZoom(d / this._pinchDist);
      this._pinchDist = d;
      return;
    }
    const drag = this._drag;
    if (!drag.active || id !== drag.id) return;
    const dx = (clientX - drag.lastX) * this._dpr;
    const dy = (clientY - drag.lastY) * this._dpr;
    drag.lastX = clientX;
    drag.lastY = clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    {
      const s = this._viewScale();
      this.cam.panX -= dx / s;
      this.cam.panY -= dy / s;
      this._clampCam();
    }
  }

  pointerUp(id) {
    this._pointers.delete(id);
    if (this._pointers.size < 2) this._pinchDist = 0;
    if (this._pointers.size === 1) {
      const [pid, p] = [...this._pointers.entries()][0];
      const d = this._drag;
      d.active = true;
      d.id = pid;
      d.lastX = p.x;
      d.lastY = p.y;
      d.moved = 999; // not a tap
      return;
    }
    const drag = this._drag;
    if (!drag.active || id !== drag.id) return;
    drag.active = false;
    if (drag.moved < 6) this._selectAt(drag.downX * this._dpr, drag.downY * this._dpr);
    drag.id = null;
  }

  // Black-hole-core descent: drop into a fresh STANDALONE galaxy (the new direction —
  // no universe browse). No universe node, no position search: a new galaxy you fell
  // into. Camera positioning (the outer-rim arrival) is the caller's (mapScene).
  bindStandaloneGalaxy(seed) {
    const gs = seed >>> 0;
    this.home = { galaxySeed: gs, wx: null, wy: null };
    this.seed = gs;
    this.galaxy = this._overlayGates(generateGalaxy(gs, null));
    this.cam.panX = 0;
    this.cam.panY = 0;
    this.cam.zoom = 1;
    this.mode = 'galaxy';
    this.selectedId = null;
    this._texKey = '';
    this._emitSelect();
  }

  _clampCam() {
    const m = 1.1;
    this.cam.panX = Math.max(-m, Math.min(m, this.cam.panX));
    this.cam.panY = Math.max(-m, Math.min(m, this.cam.panY));
  }

  _selectAt(px, py) {
    if (!this.galaxy) return;
    const [gx, gy] = this.unproject(px, py);
    let best = null;
    let bestD = 1e9;
    for (const n of this.galaxy.nodes) {
      const d = Math.hypot(n.x - gx, n.y - gy);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    this.selectedId = best && bestD < 0.06 / this.cam.zoom ? this.nodeKey(best) : null;
    this._emitSelect();
  }

  // ── Render ──────────────────────────────────────────────────────────────
  _ensureGalaxyTex() {
    const T = GALAXY_MAP_TUNING;
    const c = this.cam;
    const key = `${this.seed}:${this.typeIdx}:${c.panX.toFixed(3)}:${c.panY.toFixed(3)}:${c.zoom.toFixed(3)}:${this._W}x${this._H}`;
    if (key === this._texKey && this._galaxyTex) return;
    const hazeW = Math.round(T.HAZE_N * (this._W / this._H));
    const res = renderGalaxy({
      galaxy: this.galaxy,
      seed: this.seed >>> 0,
      galaxyX: this.home ? this.home.wx : null,
      galaxyY: this.home ? this.home.wy : null,
      zoom: c.zoom,
      panX: c.panX,
      panY: c.panY,
      rotation: 0,
      backdrop: true,
      tuning: {
        ...GALAXY_RENDER_TUNING,
        NATIVE: T.HAZE_N,
        NATIVE_W: hazeW,
        BG_HALO: 0,
        POINTS: 0,
      },
    });
    if (!this._galaxyTex) this._galaxyTex = document.createElement('canvas');
    this._galaxyTex.width = res.canvas.width;
    this._galaxyTex.height = res.canvas.height;
    const g2 = this._galaxyTex.getContext('2d');
    g2.clearRect(0, 0, this._galaxyTex.width, this._galaxyTex.height);
    g2.drawImage(res.canvas, 0, 0);
    this._texKey = key;
  }

  /** Draw the map for the current camera. Host calls this each frame.
   *  @param {boolean} [hud=true] draw the text overlay (host may suppress). */
  render(ctx, W, H, hud = true) {
    this.setViewport(W, H);
    if (!this.galaxy) this.buildGalaxy();

    this._ensureGalaxyTex();
    ctx.fillStyle = '#03040b';
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this._galaxyTex, 0, 0, W, H);
    drawGalaxyBackdrop(ctx, H, {
      seed: this.seed >>> 0,
      // the backdrop rides the DISPLAY pan too: give it the raw one and it
      // slides against every node on top of it, which is precisely the
      // two-camera fault this phase exists to remove
      panX: this._displayPan()[0],
      panY: this._displayPan()[1],
      zoom: this.cam.zoom,
      rot: 0,
      w: W,
      h: H,
      tuning: { ...GALAXY_RENDER_TUNING, BG_HALO: 0 },
      fillBase: false,
    });
    ctx.imageSmoothingEnabled = false;
    // route links (the warp graph): a faint continuous lane with crisp pixel
    // "travel" pips marching along it — a star-chart hyperlane, not a plain line.
    if (this.galaxy.edges) {
      ctx.globalCompositeOperation = 'lighter';
      const gnodes = this.galaxy.nodes;
      const PIP_GAP = 6; // px between pips
      for (let e = 0; e < this.galaxy.edges.length; e++) {
        const ed = this.galaxy.edges[e];
        const a = gnodes[ed[0]];
        const b = gnodes[ed[1]];
        const [ax, ay] = this.project(a.x, a.y);
        const [bx, by] = this.project(b.x, b.y);
        if ((ax < 0 && bx < 0) || (ax > W && bx > W) || (ay < 0 && by < 0) || (ay > H && by > H))
          continue;
        // faint continuous lane (just enough to read as connected)
        ctx.strokeStyle = 'rgba(110,140,205,0.07)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        // crisp pixel pips along the lane (skip the star endpoints)
        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.hypot(dx, dy);
        const steps = Math.floor(len / PIP_GAP);
        ctx.fillStyle = 'rgba(150,195,245,0.62)';
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          ctx.fillRect((ax + dx * t) | 0, (ay + dy * t) | 0, 1, 1);
        }
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    const baseGlow = Math.max(3, Math.round(2 + this.cam.zoom * 1.5));
    const coreNode = this.galaxy.hasBlackHole ? this.galaxy.nodes[0] : null;
    for (const n of this.galaxy.nodes) {
      if (n === coreNode) continue; // the core renders as its black hole, drawn below
      const [px, py] = this.project(n.x, n.y);
      // neutron-star systems render as a large prominent sprite (the redesigned render),
      // like the black-hole core -- a findable feature, not a plain dot.
      if (n.starClass === 'neutron_star') {
        const npx = Math.min(
          GALAXY_MAP_TUNING.NEUTRON_CAP,
          Math.round(GALAXY_MAP_TUNING.NEUTRON_SIZE * this._viewScale()),
        );
        if (px >= -npx && px <= W + npx && py >= -npx && py <= H + npx) {
          const spr = neutronMapSprite(n.systemSeed >>> 0); // rendered once; scaled here
          ctx.globalCompositeOperation = 'source-over'; // sprite carries its own alpha
          ctx.imageSmoothingEnabled = true; // smooth the scale to the live zoom size
          ctx.drawImage(spr, px - npx / 2, py - npx / 2, npx, npx);
          ctx.imageSmoothingEnabled = false;
          ctx.globalCompositeOperation = 'lighter'; // restore additive for the dots
        }
        continue;
      }
      const glow = baseGlow * (0.7 + 0.6 * n.mag);
      if (px < -glow || px > W + glow || py < -glow || py > H + glow) continue;
      const ramp = STAR_RAMPS[n.starClass];
      const col = ramp ? hexRgb(ramp[4]) : [200, 200, 255];
      const a = 0.55 + 0.45 * n.mag;
      const grd = ctx.createRadialGradient(px, py, 0, px, py, glow);
      grd.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${a})`);
      grd.addColorStop(0.4, `rgba(${col[0]},${col[1]},${col[2]},${a * 0.5})`);
      grd.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(px, py, glow, 0, Math.PI * 2);
      ctx.fill();
      const cs = Math.max(1, Math.round(glow * 0.32));
      ctx.fillStyle = `rgba(${(col[0] + 255) >> 1},${(col[1] + 255) >> 1},${(col[2] + 255) >> 1},0.95)`;
      ctx.beginPath();
      ctx.arc(px, py, cs, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // the galactic core is the galaxy-exit gate -- render it as the SAME live
    // black-hole field the player sees in-system (blackHoleField.js), not a star.
    // Its void occludes the bright bulge; the disk/ring/flares add light.
    if (coreNode) {
      const [bx, by] = this.project(coreNode.x, coreNode.y);
      // The black-hole core renders DISKLESS in the galaxy map: just the dark void
      // (the shadow) + the photon ring, so it reads as a clean dark sphere ringed with
      // light that blends into the galaxy (no accretion disc competing with the bulge).
      // Sized off the carve metric (coreRadius * VOID * viewScale) so the void + ring
      // sit inside the carved dark centre, well within the bulge ring; scales with the
      // carve at any zoom. galaxyDensity / node layout are untouched (render-only).
      const coreR = Math.max(0.05, this.galaxy.params.coreRadius || 0.12);
      const voidR = Math.max(
        4,
        Math.round(coreR * GALAXY_RENDER_TUNING.VOID * this._viewScale() * 0.4),
      );
      const reach = voidR * 7;
      if (bx > -reach && bx < W + reach && by > -reach && by < H + reach) {
        const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
        renderBlackHoleField(ctx, bx, by, voidR, t, { diskless: true });
      }
    }

    if (this.selectedId != null) {
      const n = this.nodeById(this.selectedId);
      if (n) {
        const [sx, sy] = this.project(n.x, n.y);
        ctx.strokeStyle = '#7df2c0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, 8, 0, Math.PI * 2);
        ctx.stroke();
        drawText(ctx, this.systemName(n), Math.round(sx) + 11, Math.round(sy) - 3, {
          scale: 1,
          color: '#7df2c0',
        });
      }
    }

    if (hud) {
      const sc = W < 360 ? 1 : 2;
      drawText(
        ctx,
        `GALAXY ${this.galaxy.name}  ${this.galaxy.type.toUpperCase()}  ${this.galaxy.nodes.length} SYSTEMS`,
        4,
        4,
        { scale: sc, color: '#9cc8f0' },
      );
      const occSys = this.selectedNode();
      drawText(
        ctx,
        `IN: ${this.galaxy.name}` + (occSys ? ` > ${this.systemName(occSys)}` : ' > (no system)'),
        4,
        4 + (sc === 2 ? 16 : 10),
        { scale: 1, color: '#7df2c0' },
      );
      drawText(ctx, 'DRAG scroll  SCROLL zoom  TAP a system', 4, H - 14, {
        scale: 1,
        color: '#5a708a',
      });
    }
  }
}
