// ─────────────────────────────────────────────────────────────
// SystemScene — the in-system view, designed as a 3D scene (Vessel
// Integration take 3, 2026-06-12, Quasimorph reference). NOT the
// top-down orbital map (take 1), NOT the FlightScene chase-cam (take 2).
//
// THE VISION (Mac, verbatim): "the ship in 3d, orbiting the planet, you
// select, and you see your ship travel to the next and lock into the next
// body orbit. You can freely rotate the 3d model, zoom in and out
// slightly, but it's all seamless with no visual snapping."
//
// WHAT THE CODE GIVES US (reviewed, not guessed):
//   - The orbital DATA is a flat plane: computeOrbits emits worldX/worldY
//     only (no z). So the plane is the substrate; 3D is the presentation.
//   - The VESSEL is true 3D geometry: renderVesselInto rotates real faces
//     (yaw/pitch) through a per-pixel z-buffer. Free-rotate + slight-zoom +
//     sun-lighting are already native to it.
//
// THE DESIGN: one shared 3D-ish camera. The flat orbital plane is the
// ground (XY world → tilted + yawed into screen). Bodies are the existing
// celestial sprites, billboarded onto the plane and depth-sorted in the
// same camera. The vessel is its real geometry, placed at its plane
// position, its model-yaw fed the camera yaw so it turns WITH the view.
// The camera orbits (drag) + zooms slightly (pinch/wheel), continuous.
// Selecting a body flies the vessel along the plane to the target's LIVE
// orbit and locks in — one eased motion, the camera following, no snap.
// ─────────────────────────────────────────────────────────────

import { Scene } from '../game/Scene.js';
import { generateSystem } from './systemGenerator.js';
import { computeOrbits } from './orbitalMechanics.js';
import { renderBody } from './celestial/index.js';
import { worldRadius, scaleFor } from './scale.js';
import { renderVesselInto, applyPaint as applyVesselPaint } from '../vessel/vessel.js';

const SCALE_KEY = {
  gas_giant: 'gas',
  barren: 'rock',
  ice: 'ice',
  scorched: 'scorched',
  temperate: 'temperate',
};

// The camera. PITCH is how far the orbital plane tilts toward the viewer:
// 0 = edge-on, PI/2 = straight top-down. We sit between — a 3D-ish oblique
// look INTO the system, matching the vessel's own oblique turntable. YAW
// spins the whole plane (and the vessel with it). ZOOM rides a narrow band
// (Mac: "slightly").
const CAM = {
  PITCH: 1.06, // plane tilt (rad) — oblique, reads as depth not top-down
  YAW0: 0, // opening spin
  PERSP: 0.00035, // gentle perspective foreshortening with depth
  ROT_EASE: 6, // per-second ease toward the drag-target yaw
  ZOOM_EASE: 7,
  FOLLOW_EASE: 2.4, // camera centre chases the vessel
  ZOOM_MIN: 0.78,
  ZOOM_MAX: 1.55,
  FIT_PAD: 1.22,
};

// Vessel motion between orbits (the seamless flight). Speed sets duration
// from distance, clamped so a hop still reads as a journey and the far
// rim stays patient — tuned to the SCENE, not FlightScene's base speed.
const FLIGHT = {
  ORBIT_PAD: 2.1, // vessel ring = body radius * pad + floor (clears the sprite)
  ORBIT_MIN_R: 62,
  ORBIT_ANG_SPEED: 0.045, // rad/s parked drift around a body
  CRUISE: 520, // world units/sec
  MIN_S: 2.6,
  MAX_S: 7.5,
  DEPART_FRAC: 0.24, // burn ramps over the first part of the trip
  ARRIVE_FRAC: 0.28, // and eases over the last
};

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const smooth = (u) => u * u * (3 - 2 * u);

export class SystemScene extends Scene {
  constructor() {
    super('flight'); // the in-system key (map handoff + surface return unchanged)
    this._dpr = 1;
  }

  enter(game, ctx, W, H) {
    this.W = W;
    this.H = H;
    this._game = game;
    this._location = game && game.location ? { ...game.location } : null;
    const seed = (this._location && this._location.systemSeed) >>> 0;
    this._seed = seed;
    this._sys = generateSystem(seed);
    applyVesselPaint(seed);

    this._elapsed = 0;
    this._bodyRot = new Map();
    this._objs = computeOrbits(this._sys, 0);

    // start the vessel orbiting the body the location named, else the star
    const startId =
      this._location && this._location.bodyId && this._byId(this._location.bodyId)
        ? this._location.bodyId
        : this._sys.center.id;
    this._nav = this._makeOrbit(startId, 0);

    const fit = this._fitZoom();
    const v = this._vesselPlanePos();
    this._cam = {
      cx: v.x,
      cy: v.y,
      yaw: CAM.YAW0,
      yawTarget: CAM.YAW0,
      zoom: fit,
      zoomTarget: fit,
      fit,
      sunDeg: 52,
    };
    this._burn = 0;
    this._buildControls();
  }

  exit() {
    if (this._controls) {
      this._controls.remove();
      this._controls = null;
    }
  }

  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  // ── body lookups + sizing (world units on the flat plane) ──
  _byId(id) {
    return (this._objs || []).find((o) => o.id === id) || null;
  }
  _scaleEntry(o) {
    if (o.type === 'planet') return scaleFor(SCALE_KEY[o.planetType] || 'rock');
    if (o.type === 'moon') return scaleFor('moon');
    if (o.type === 'star') return scaleFor('star', o.class);
    if (o.type === 'station') return scaleFor('station');
    return null;
  }
  _bodyR(o) {
    const e = this._scaleEntry(o);
    let r = e ? worldRadius(e) : o.size || 4;
    if (o.type === 'station') r = Math.max(r, 8);
    return r;
  }
  _orbitR(o) {
    return Math.max(FLIGHT.ORBIT_MIN_R, this._bodyR(o) * FLIGHT.ORBIT_PAD);
  }

  // ── the vessel's nav state machine (orbit ⇄ seamless flight) ──
  _makeOrbit(bodyId, tSec) {
    return { mode: 'orbit', bodyId, ang: (tSec * 0.13) % (Math.PI * 2) };
  }
  // where the vessel sits on the flat plane this instant (world XY + heading)
  _vesselPlanePos() {
    const nav = this._nav;
    if (!nav) return { x: 0, y: 0, heading: 0, burn: 0 };
    if (nav.mode === 'orbit') {
      const b = this._byId(nav.bodyId) || { worldX: 0, worldY: 0 };
      const r = this._orbitR(b);
      return {
        x: b.worldX + Math.cos(nav.ang) * r,
        y: b.worldY + Math.sin(nav.ang) * r,
        heading: nav.ang + Math.PI / 2, // tangent drift
        burn: 0,
      };
    }
    // flight: eased lerp from frozen departure point to the LIVE target ring
    const dest = this._byId(nav.toId);
    const ring = this._ringPoint(dest, nav.x0, nav.y0);
    const u = Math.max(0, Math.min(1, nav.t / nav.dur));
    const e = smooth(u);
    const x = nav.x0 + (ring.x - nav.x0) * e;
    const y = nav.y0 + (ring.y - nav.y0) * e;
    const heading = Math.atan2(ring.y - nav.y0, ring.x - nav.x0);
    let burn;
    if (u < FLIGHT.DEPART_FRAC) burn = u / FLIGHT.DEPART_FRAC;
    else if (u > 1 - FLIGHT.ARRIVE_FRAC) burn = Math.max(0, (1 - u) / FLIGHT.ARRIVE_FRAC);
    else burn = 1;
    return { x, y, heading, burn };
  }
  // the point on dest's orbit ring nearest an approach from (ax,ay)
  _ringPoint(dest, ax, ay) {
    const r = this._orbitR(dest);
    const dx = ax - dest.worldX,
      dy = ay - dest.worldY;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dest.worldX + (dx / d) * r, y: dest.worldY + (dy / d) * r };
  }
  // select a destination → begin the seamless flight from the CURRENT pose
  _selectBody(id) {
    const nav = this._nav;
    if (!nav) return;
    if (nav.mode === 'orbit' && nav.bodyId === id) return;
    if (nav.mode === 'flight' && nav.toId === id) return;
    const dest = this._byId(id);
    if (!dest) return;
    const here = this._vesselPlanePos();
    const ring = this._ringPoint(dest, here.x, here.y);
    const dist = Math.hypot(ring.x - here.x, ring.y - here.y);
    const dur = Math.max(FLIGHT.MIN_S, Math.min(FLIGHT.MAX_S, dist / FLIGHT.CRUISE));
    this._nav = {
      mode: 'flight',
      fromId: nav.mode === 'orbit' ? nav.bodyId : nav.fromId,
      toId: id,
      t: 0,
      dur,
      x0: here.x,
      y0: here.y,
    };
  }

  update(dt, game) {
    void game;
    const s = (dt > 50 ? 50 : dt) / 1000;
    this._elapsed += s;
    this._objs = computeOrbits(this._sys, this._elapsed);

    const nav = this._nav;
    if (nav.mode === 'orbit') {
      nav.ang += FLIGHT.ORBIT_ANG_SPEED * s;
    } else {
      nav.t += s;
      if (nav.t >= nav.dur) {
        // arrived → lock into the target's orbit at the approach bearing
        const dest = this._byId(nav.toId);
        const ring = this._ringPoint(dest, nav.x0, nav.y0);
        const ang = Math.atan2(ring.y - dest.worldY, ring.x - dest.worldX);
        this._nav = { mode: 'orbit', bodyId: nav.toId, ang };
      }
    }

    const pose = this._vesselPlanePos();
    this._pose = pose;
    this._burn += (pose.burn - this._burn) * Math.min(1, s * 6);

    for (const o of this._objs) {
      if (o.type === 'asteroid') continue;
      this._bodyRot.set(o.id, (this._bodyRot.get(o.id) || 0) + s * 0.25);
    }

    const cam = this._cam;
    cam.cx += (pose.x - cam.cx) * Math.min(1, s * CAM.FOLLOW_EASE);
    cam.cy += (pose.y - cam.cy) * Math.min(1, s * CAM.FOLLOW_EASE);
    cam.yaw += (cam.yawTarget - cam.yaw) * Math.min(1, s * CAM.ROT_EASE);
    cam.zoom += (cam.zoomTarget - cam.zoom) * Math.min(1, s * CAM.ZOOM_EASE);

    this._refreshStatus();
  }

  _fitZoom() {
    const outer =
      this._sys.planets.length > 0
        ? this._sys.planets[this._sys.planets.length - 1].orbitRadius
        : 400;
    const span = outer * 2 * CAM.FIT_PAD;
    return Math.min(this.W, this.H / Math.sin(CAM.PITCH)) / span;
  }

  // ── the shared camera: flat world (wx,wy) on the plane → screen.
  // Yaw spins the plane about the camera centre; PITCH tilts it toward the
  // viewer (y-foreshorten); a gentle perspective scales nearer points up.
  // Returns [sx, sy, depth, pscale] — depth/pscale drive sprite sort + size. ──
  _project(wx, wy) {
    const cam = this._cam;
    const dx = (wx - cam.cx) * cam.zoom;
    const dy = (wy - cam.cy) * cam.zoom;
    const c = Math.cos(cam.yaw),
      sn = Math.sin(cam.yaw);
    const rx = dx * c - dy * sn;
    const ry = dx * sn + dy * c;
    // tilt: ry is "into the screen", foreshortened by sin(pitch); depth is ry
    const depth = ry; // + = farther back on the plane
    const persp = 1 / (1 + depth * CAM.PERSP);
    const sx = this.W / 2 + rx * persp;
    const sy = this.H / 2 + ry * Math.cos(CAM.PITCH) * persp;
    return [sx, sy, depth, persp];
  }

  render(ctx, W, H, game) {
    void game;
    this.W = W;
    this.H = H;
    const cam = this._cam;

    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, W, H);
    this._drawStars(ctx, W, H);

    // orbit rings on the plane (faint), so the layout reads in 3D
    ctx.save();
    ctx.strokeStyle = 'rgba(120,150,190,0.10)';
    ctx.lineWidth = 1;
    for (const p of this._sys.planets) this._strokeOrbit(ctx, p.orbitRadius);
    ctx.restore();

    // assemble bodies + the vessel into ONE depth-sorted draw list, so the
    // vessel and a planet genuinely occlude by their plane depth.
    const star = this._objs.find((o) => o.type === 'star');
    const starScr = star ? this._project(star.worldX, star.worldY) : [W / 2, H / 2, 0, 1];
    const items = [];
    for (const o of this._objs) {
      const [sx, sy, depth, ps] = this._project(o.worldX, o.worldY);
      if (o.type === 'asteroid') {
        if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) continue;
        items.push({ kind: 'asteroid', sx, sy, depth });
        continue;
      }
      const d = Math.max(2, this._bodyR(o) * 2 * cam.zoom * ps);
      if (sx + d < 0 || sx - d > W || sy + d < 0 || sy - d > H) continue;
      items.push({ kind: 'body', o, sx, sy, d, depth, ps, starScr });
    }
    // the vessel as an item at its plane depth
    const pose = this._pose;
    if (pose) {
      const [vx, vy, vdepth] = this._project(pose.x, pose.y);
      items.push({ kind: 'vessel', sx: vx, sy: vy, depth: vdepth });
    }
    items.sort((a, b) => b.depth - a.depth); // far (large depth) first

    for (const it of items) {
      if (it.kind === 'asteroid') {
        ctx.fillStyle = 'rgba(150,140,125,0.75)';
        ctx.fillRect(Math.floor(it.sx), Math.floor(it.sy), 1, 1);
      } else if (it.kind === 'body') {
        const lightAngle =
          it.o.type === 'star'
            ? null
            : (Math.atan2(it.starScr[1] - it.sy, it.starScr[0] - it.sx) * 180) / Math.PI;
        const res = renderBody(this._bodySpec(it.o, lightAngle));
        if (res && res.canvas)
          ctx.drawImage(
            res.canvas,
            Math.round(it.sx - it.d / 2),
            Math.round(it.sy - it.d / 2),
            it.d,
            it.d,
          );
      } else {
        this._drawVessel(ctx, W, H, it.sx, it.sy);
      }
    }
  }

  _bodySpec(o, lightAngle) {
    const spec = {
      type: o.type,
      seed: hashStr(`${this._seed >>> 0}|${o.id || o.type}`),
      rotation: this._bodyRot.get(o.id) || 0,
    };
    spec.time = (spec.rotation || 0) * 30;
    if (lightAngle != null) spec.lightAngle = lightAngle;
    if (o.type === 'planet') spec.planetType = o.planetType;
    if (o.type === 'star') spec.classId = o.class;
    return spec;
  }

  _strokeOrbit(ctx, radius) {
    const cx = this._sys.center.x,
      cy = this._sys.center.y;
    ctx.beginPath();
    const STEPS = 72;
    for (let i = 0; i <= STEPS; i++) {
      const a = (i / STEPS) * Math.PI * 2;
      const [sx, sy] = this._project(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }

  _drawStars(ctx, W, H) {
    let s = (this._seed ^ 0x9e3779b9) >>> 0;
    const rnd = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 170; i++) {
      const sx = rnd() * W,
        sy = rnd() * H,
        b = 40 + rnd() * 130;
      ctx.fillStyle = `rgb(${b | 0},${b | 0},${(b * 1.1) | 0})`;
      ctx.fillRect(sx | 0, sy | 0, rnd() < 0.15 ? 2 : 1, 1);
    }
  }

  _ensureVesselBuf(W, H) {
    if (!this._vbuf || this._vbuf.width !== W || this._vbuf.height !== H) {
      this._vbuf = (typeof document !== 'undefined' && document.createElement('canvas')) || null;
      if (!this._vbuf) return false;
      this._vbuf.width = W;
      this._vbuf.height = H;
      this._vbctx = this._vbuf.getContext('2d');
      this._vbctx.imageSmoothingEnabled = false;
      this._vid = this._vbctx.createImageData(W, H);
      this._vzbuf = new Float32Array(W * H);
    }
    return !!this._vbuf;
  }

  _drawVessel(ctx, W, H, sx, sy) {
    const pose = this._pose;
    if (!pose || !this._ensureVesselBuf(W, H)) return;
    this._vid.data.fill(0);
    this._vzbuf.fill(0);
    // The vessel's model +Y is the nose; its `yaw` spins it about its own
    // vertical. Feeding the raw plane-heading there spun it flat (side-on) as
    // it drifted. Instead we hold a steady HERO 3/4 (so the detailed model
    // always reads) and let heading only BANK it a little — the nose tips
    // toward travel without the hull ever going edge-on. The camera yaw adds
    // in so the ship turns WITH the view when you rotate.
    const headRel = pose.heading - this._cam.yaw; // travel dir relative to view
    const HERO = -0.6; // the standing 3/4 presentation angle (radians)
    const bank = Math.sin(headRel) * 0.5; // ±~0.5 rad lean toward travel
    const yaw = HERO + bank + this._cam.yaw * 0.15;
    // a touch of pitch so we look slightly DOWN onto the deck (3/4 from above),
    // leaning a bit more into the turn for a banked feel
    const pitch = 0.22 + Math.cos(headRel) * 0.05;
    const vesselScale = 0.46 * (0.9 + 0.1 * (this._cam.zoom / this._cam.fit));
    // lift the vessel a little off its plane point so it floats clear of the
    // body it orbits rather than intersecting the sprite
    const lift = 16 * this._cam.zoom;
    renderVesselInto(
      { bctx: this._vbctx, id: this._vid, zbuf: this._vzbuf, BW: W, BH: H },
      {
        yawRad: yaw,
        pitchRad: pitch,
        scale: vesselScale,
        sunAngleDeg: this._cam.sunDeg,
        cx: sx,
        cy: sy - lift,
      },
      this._elapsed,
      this._burn,
    );
    ctx.drawImage(this._vbuf, 0, 0);
  }

  // ── input: drag = rotate the view (yaw); wheel/pinch = slight zoom; tap a
  // body = select → seamless flight. No free piloting. ──
  pointerDown(id, x, y) {
    void id;
    this._drag = { x, y, moved: 0, downX: x, downY: y };
    this._lastPt = { x, y };
  }
  pointerMove(id, x, y) {
    void id;
    this._lastPt = { x, y };
    if (!this._drag) return;
    const dx = (x - this._drag.x) * this._dpr;
    this._drag.moved += Math.abs(dx) + Math.abs((y - this._drag.y) * this._dpr);
    this._cam.yawTarget += dx * 0.005;
    this._drag.x = x;
    this._drag.y = y;
  }
  pointerUp() {
    const drag = this._drag;
    this._drag = null;
    if (!drag) return;
    if (drag.moved < 8) {
      const pt = this._lastPt || { x: drag.downX, y: drag.downY };
      const hit = this._bodyAtScreen(pt.x, pt.y);
      if (hit) this._selectBody(hit.id);
    }
  }
  wheel(deltaY) {
    const cam = this._cam;
    const z = cam.zoomTarget * (1 - deltaY * 0.0012);
    cam.zoomTarget = Math.max(cam.fit * CAM.ZOOM_MIN, Math.min(cam.fit * CAM.ZOOM_MAX, z));
  }

  _bodyAtScreen(cx, cy) {
    const bx = cx * this._dpr,
      by = cy * this._dpr;
    let best = null,
      bestD = 1e9;
    for (const o of this._objs || []) {
      if (o.type === 'asteroid') continue;
      const [sx, sy, , ps] = this._project(o.worldX, o.worldY);
      const r = Math.max(15, this._bodyR(o) * this._cam.zoom * ps);
      const d = Math.hypot(sx - bx, sy - by);
      if (d < r && d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  _buildControls() {
    const wrap = document.createElement('div');
    wrap.id = 'system-controls';
    const style = document.createElement('style');
    style.textContent = `
      #system-controls{position:absolute;inset:0;z-index:6;pointer-events:none;}
      #system-status{position:absolute;top:max(16px,env(safe-area-inset-top));left:0;right:0;text-align:center;font:600 13px monospace;letter-spacing:1px;color:#bfe0ff;text-shadow:0 1px 3px #000;}
      #system-warp{position:absolute;right:16px;bottom:max(20px,env(safe-area-inset-bottom));font:700 14px monospace;letter-spacing:1px;padding:12px 24px;min-height:46px;border-radius:8px;pointer-events:auto;background:#3a1d63ee;color:#e9dfff;border:1px solid #6e4aa5;}
      #system-warp:active{background:#4a2580ee;}`;
    wrap.appendChild(style);
    const status = document.createElement('div');
    status.id = 'system-status';
    wrap.appendChild(status);
    this._status = status;
    const warp = document.createElement('button');
    warp.id = 'system-warp';
    warp.textContent = 'WARP ⇲';
    warp.addEventListener('click', (e) => {
      e.stopPropagation();
      this.requestTransition({ to: 'map', location: this._location || undefined, effect: 'warp' });
    });
    wrap.appendChild(warp);
    document.body.appendChild(wrap);
    this._controls = wrap;
  }

  _refreshStatus() {
    if (!this._status || !this._nav) return;
    const nm = (id) => {
      const o = this._byId(id);
      return o ? (o.name || o.type).toUpperCase() : '';
    };
    this._status.textContent =
      this._nav.mode === 'orbit' ? `ORBITING ${nm(this._nav.bodyId)}` : `→ ${nm(this._nav.toId)}`;
  }
}
