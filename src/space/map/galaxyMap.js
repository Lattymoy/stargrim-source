// ─────────────────────────────────────────────────────────────
// GalaxyMap — the interactive galaxy + universe nav map, as a
// mountable component (no DOM-by-id, no RAF, no canvas ownership).
//
// One continuous zoom spans both tiers:
//   zoom >= Z_CROSS  -> galaxy view (inside one galaxy; selectable systems)
//   zoom <  Z_CROSS  -> universe view (the endless galaxy field)
// The galaxy you're inside ("home") is a real node in the universe, so zooming
// out shrinks it to exactly its universe sprite (seamless). Hard cut at the
// crossover (mode flips), so the galaxy field and the universe sprite are never
// shown together.
//
// Both the standalone overworld prototype and the flight prototype mount this,
// so there is one source of truth. The host owns the canvas + sizing + loop and
// calls: render(ctx, W, H) each frame, and forwards pointer/wheel events.
// See [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import { generateGalaxy, GALAXY_TYPES } from './galaxyGen.js';
import { renderGalaxy, GALAXY_RENDER_TUNING } from './galaxyRender.js';
import { renderBlackHole } from '../celestial/blackHole.js';
import { renderUniverse, UNIVERSE_RENDER_TUNING } from './universeRender.js';
import { queryUniverse, CHUNK } from './universeGen.js';
import { universeLocation, withGalaxy, withSystem } from './cosmosSpine.js';
import { drawGalaxyBackdrop } from './mapBackdrop.js';
import { STAR_RAMPS, hexRgb } from '../celestial/palette.js';
import { drawText } from '../../ui/pixelText.js';

export const GALAXY_MAP_TUNING = {
  UNIVERSE_SEED: 0x5eed,
  Z_CROSS: 0.6, // galaxy view bottoms out here; below = universe
  Z_MIN: 0.04, // most-zoomed-out (universe)
  Z_MAX: 6,
  // Universe-zoom scale: at zoom == Z_CROSS the home galaxy (~0.3 world diameter)
  // ~fills the view, so the handoff is continuous (no jump to a dense dot-field).
  UZK: 33,
  HAZE_N: 96, // low-res unified-field resolution (height); upscaled smooth
};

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

    this.seed = 0x51a2b;
    this.typeIdx = -1;
    this.galaxy = null;
    this.cam = { panX: 0, panY: 0, zoom: 1 };
    this.selectedId = null;

    this.mode = 'galaxy'; // 'galaxy' | 'universe'
    this.home = null; // { galaxySeed, wx, wy, r, type }
    this.uni = { panX: 0, panY: 0, zoom: 1 };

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

  uZoomOf(z) {
    return z * GALAXY_MAP_TUNING.UZK;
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

  buildGalaxy() {
    if (!this.home) this.home = this.pickHomeNear(0, 0);
    if (this.home) {
      this.seed = this.home.galaxySeed >>> 0;
      this.galaxy = generateGalaxy(this.seed, null);
      this.uni.panX = this.home.wx != null ? this.home.wx : this.home.x;
      this.uni.panY = this.home.wy != null ? this.home.wy : this.home.y;
    } else {
      const forceType = this.typeIdx >= 0 ? GALAXY_TYPES[this.typeIdx] : null;
      this.galaxy = generateGalaxy(this.seed >>> 0, forceType);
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
      // position carried in the location (the descend + boot start stash it) -> no search
      this.home = { galaxySeed: gs, wx: galaxyX, wy: galaxyY };
    } else {
      // else find this galaxy as a universe node within a wide search so the tiers stay
      // coherent; failing that, bind a standalone galaxy at origin.
      const found = this._findUniverseNodeForSeed(gs);
      if (found) {
        this.home = { galaxySeed: gs, wx: found.x, wy: found.y, r: found.radius, type: found.type };
      } else {
        this.home = { galaxySeed: gs, wx: 0, wy: 0, r: 0.18, type: null };
      }
    }
    this.buildGalaxy();
  }

  /** Bind home to the nearest universe galaxy around a world point. */
  setHomeNear(wx, wy) {
    const h = this.pickHomeNear(wx, wy);
    if (h) this.home = { galaxySeed: h.galaxySeed, wx: h.x, wy: h.y, r: h.radius, type: h.type };
    this.buildGalaxy();
  }

  // search a band of chunks for a node matching the seed (best-effort)
  _findUniverseNodeForSeed(gs) {
    const span = 60;
    const ns = queryUniverse(this.universeSeed, -span, -span, span, span, 1);
    for (const n of ns) if (n.galaxySeed >>> 0 === gs) return n;
    return null;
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
  project(gx, gy) {
    const s = this._viewScale();
    return [this._W / 2 + (gx - this.cam.panX) * s, this._H / 2 + (gy - this.cam.panY) * s];
  }
  unproject(px, py) {
    const s = this._viewScale();
    return [(px - this._W / 2) / s + this.cam.panX, (py - this._H / 2) / s + this.cam.panY];
  }

  // Project a universe-world point to viewport (screen) space via the universe camera
  // (uni.pan + the zoom-mapped pixels-per-unit). Mirrors the universe render mapping;
  // galaxy-mode project() above uses cam. Lets a host tell when the home galaxy has
  // been panned off-centre.
  universeProject(wx, wy) {
    const span = UNIVERSE_RENDER_TUNING.SPAN || 6;
    const ppu = (this._H * this.uZoomOf(this.cam.zoom)) / span;
    return [this._W / 2 + (wx - this.uni.panX) * ppu, this._H / 2 + (wy - this.uni.panY) * ppu];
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
    this.cam.zoom = Math.max(T.Z_MIN, Math.min(T.Z_MAX, this.cam.zoom * factor));
    this._updateMode();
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
    if (this.mode === 'universe') {
      const span = UNIVERSE_RENDER_TUNING.SPAN || 6;
      const ppu = (this._H * this.uZoomOf(this.cam.zoom)) / span;
      this.uni.panX -= dx / ppu;
      this.uni.panY -= dy / ppu;
    } else {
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

  _updateMode() {
    const Z_CROSS = GALAXY_MAP_TUNING.Z_CROSS;
    if (this.mode === 'galaxy' && this.cam.zoom < Z_CROSS) {
      this.mode = 'universe';
      this.uni.panX = this.home ? (this.home.wx != null ? this.home.wx : this.home.x) : 0;
      this.uni.panY = this.home ? (this.home.wy != null ? this.home.wy : this.home.y) : 0;
      this.uni.zoom = this.cam.zoom;
    } else if (this.mode === 'universe' && this.cam.zoom >= Z_CROSS) {
      // Zoom-out is VIEW-ONLY: zooming back in always returns to the home galaxy and
      // never adopts whatever galaxy was panned over (that free galaxy-switch was the
      // bug). Inter-galaxy travel is the black-hole-core warp, not a zoom-in.
      this.mode = 'galaxy';
      this.cam.panX = 0;
      this.cam.panY = 0;
    }
    if (this.mode === 'universe') this.uni.zoom = this.cam.zoom;
  }

  // Black-hole-core warp: jump to the universe view centred on the home galaxy. The
  // ship is not drawn at the universe tier (that, plus inter-galaxy travel, is piece 4);
  // this opens the universe view as the gateway out of the galaxy.
  enterUniverse() {
    this.mode = 'universe';
    this.cam.zoom = GALAXY_MAP_TUNING.Z_CROSS * 0.5; // clearly into the universe view
    this.uni.zoom = this.cam.zoom;
    this.uni.panX = this.home ? (this.home.wx != null ? this.home.wx : this.home.x) : 0;
    this.uni.panY = this.home ? (this.home.wy != null ? this.home.wy : this.home.y) : 0;
  }

  // Render + cache the core's black-hole sprite (the galaxy-exit gate). renderBlackHole
  // reuses a shared canvas, so copy into a dedicated one and rebuild only when the
  // galaxy (seed) changes.
  _ensureCoreBh() {
    const seed = this.seed >>> 0;
    if (this._coreBhSeed === seed && this._coreBhTex) return;
    const bh = renderBlackHole({ seed, rotation: 0.6 });
    if (!this._coreBhTex) this._coreBhTex = document.createElement('canvas');
    this._coreBhTex.width = bh.canvas.width;
    this._coreBhTex.height = bh.canvas.height;
    const c = this._coreBhTex.getContext('2d');
    c.clearRect(0, 0, this._coreBhTex.width, this._coreBhTex.height);
    c.drawImage(bh.canvas, 0, 0);
    this._coreBhSeed = seed;
  }

  _clampCam() {
    if (this.mode === 'universe') return; // endless field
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
      zoom: c.zoom,
      panX: c.panX,
      panY: c.panY,
      rotation: 0,
      backdrop: true,
      tuning: {
        ...GALAXY_RENDER_TUNING,
        NATIVE: T.HAZE_N,
        NATIVE_W: hazeW,
        BH_SIZE: 0,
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

  _renderUniverse(ctx) {
    const W = this._W;
    const H = this._H;
    const nh = Math.max(220, Math.round(H * 0.5));
    const nw = Math.round((nh * W) / H);
    const res = renderUniverse({
      seed: this.universeSeed,
      zoom: this.uZoomOf(this.cam.zoom),
      panX: this.uni.panX,
      panY: this.uni.panY,
      tuning: { ...UNIVERSE_RENDER_TUNING, NATIVE: nh, NATIVE_W: nw },
    });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(res.canvas, 0, 0, W, H);
  }

  /** Draw the map for the current camera. Host calls this each frame.
   *  @param {boolean} [hud=true] draw the text overlay (host may suppress). */
  render(ctx, W, H, hud = true) {
    this.setViewport(W, H);
    if (!this.galaxy) this.buildGalaxy();

    if (this.mode === 'universe') {
      this._renderUniverse(ctx);
      if (hud) {
        const sc = W < 360 ? 1 : 2;
        drawText(ctx, 'UNIVERSE  —  galaxies', 4, 4, { scale: sc, color: '#9cc8f0' });
        drawText(ctx, `IN: ${this.galaxy.name} (home galaxy)`, 4, 4 + (sc === 2 ? 16 : 10), {
          scale: 1,
          color: '#7df2c0',
        });
        drawText(ctx, 'DRAG pan  SCROLL zoom  (zoom in to enter a galaxy)', 4, H - 14, {
          scale: 1,
          color: '#5a708a',
        });
      }
      return;
    }

    this._ensureGalaxyTex();
    ctx.fillStyle = '#03040b';
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this._galaxyTex, 0, 0, W, H);
    drawGalaxyBackdrop(ctx, H, {
      seed: this.seed >>> 0,
      panX: this.cam.panX,
      panY: this.cam.panY,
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

    // the galactic core is the galaxy-exit gate -- render it as its black hole, not a star
    if (coreNode) {
      this._ensureCoreBh();
      const [bx, by] = this.project(coreNode.x, coreNode.y);
      const bs = Math.max(40, Math.round(this.cam.zoom * 10));
      if (bx > -bs && bx < W + bs && by > -bs && by < H + bs) {
        // suppress the bright galactic bulge under the hole so the shadow reads dark
        const vr = bs * 0.6;
        const grd = ctx.createRadialGradient(bx, by, 0, bx, by, vr);
        grd.addColorStop(0, 'rgba(3,3,8,1)');
        grd.addColorStop(0.7, 'rgba(3,3,8,0.92)');
        grd.addColorStop(1, 'rgba(3,3,8,0)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(bx, by, vr, 0, Math.PI * 2);
        ctx.fill();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(this._coreBhTex, bx - bs / 2, by - bs / 2, bs, bs);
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
