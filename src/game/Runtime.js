// ─────────────────────────────────────────────────────────────
// Runtime — the raw-canvas shell core (Shell Arc Phase 1, Option A).
//
// Owns the ONE canvas, the ONE RAF loop, the ONE input layer, and the
// persistent `game` state. Scenes (Scene-contract objects) are registered
// by key and mounted/swapped here; only one scene is active at a time.
// This replaces the per-prototype copy-pasted buffer/loop/input and the
// navigate-by-URL-reload pattern — transitions happen in memory.
//
// Display: one responsive virtual buffer (VIRTUAL_H fixed, width tracks the
// viewport aspect — the model extracted from the flight/combat prototypes),
// with a per-scene full-res opt-out (the map wants full vw×vh). The runtime
// passes BUFFER-space W,H to scenes and CLIENT coords + a dpr (buffer px per
// client px) to input hooks, matching what GalaxyMap already expects.
//
// Transitions: a scene sets pendingTransition (or calls requestTransition);
// after update() the runtime swaps scenes (exit old -> set location -> enter
// new). Effects ('cut'|'fade'|'warp') are applied by the runtime; this core
// ships 'cut' and 'fade' — 'warp' (the stargate) is a scene/runtime effect
// added when flight lands (Phase 2).
//
// No Phaser. See [[Shell Arc]], src/game/Scene.js, src/game/gameState.js.
// ─────────────────────────────────────────────────────────────

import { isScene } from './Scene.js';
import { setLocation } from './gameState.js';
import { advanceTravel } from './travelClock.js';
import { CockpitHud } from '../ui/cockpitHudController.js';
import { saveToStorage } from './saveGame.js';
import { gameClock } from '../space/gameClock.js';
import {
  startWarp,
  tickWarp,
  renderWarp,
  warpDone,
  warpWidthFor,
  WARP_REF_H,
  preloadWarpAudio,
} from '../space/warp/warpTransition.js';
import {
  startDescent,
  tickDescent,
  renderDescent,
  descentDone,
} from '../space/descentTransition.js';
import { startCave, tickCave, renderCave, caveDone } from '../space/caveTransition.js';
import { startAscent, tickAscent, renderAscent, ascentDone } from '../space/ascentTransition.js';
import {
  onScene as setAmbienceScene,
  resumeAmbience,
  setMovement,
  setBoost,
  fadeOutBed,
  playSfx,
  startMusic,
  stopMusic,
} from '../audio/ambience.js';

export const RUNTIME_TUNING = {
  VIRTUAL_H: 568, // fixed virtual height (matches flight/combat); width tracks aspect
  MIN_W: 180, // floor so an ultra-tall window still has play width
  FADE_MS: 260, // cross-fade duration for effect:'fade'
  WARP_MS: 620, // galaxy-expand duration for effect:'warp' (the gate opening)
};

/**
 * THE PRESENTATION GEOMETRY ([[Cavern Scroll Distortion]], 2026-07-23). Pure, so it can be
 * driven by a gate without a DOM.
 *
 * The buffer used to be pinned to VIRTUAL_H and stretched to the viewport by CSS, which put
 * a fractional number of device pixels on every buffer pixel (1400/568 = 2.4648 on a common
 * phone) -- so a 3-pixel terrain block landed as 7 device pixels or 8 depending on phase, and
 * the phase moved when the world scrolled. That was the distortion.
 *
 * Now the buffer DERIVES from the device: take the whole number of device pixels per buffer
 * pixel that lands nearest the design height, and present at exactly that. The canvas ends a
 * sub-pixel short of the viewport where k cannot divide the device height; the black page
 * behind absorbs it.
 *
 * HYSTERESIS on k, and it is not optional. k is a ROUNDED ratio, so there are device
 * heights where one pixel flips it -- at 710 css px on a dpr-2 phone the buffer would jump
 * 709 -> 473, a third of the framing, on a 1px change. The iPhone 14 sits EIGHT css px from
 * such a threshold, and a mobile URL bar hiding moves the viewport far more than that: the
 * world would visibly leap while the player did nothing. So once a k is chosen it is KEPT
 * while it still yields a sane buffer, and only recomputed when it does not -- a rotate
 * changes the height enough to fall out of the band, a URL bar never does.
 *
 * @param {number} [prevK] the k currently in use, if any
 * @returns {{W:number,H:number,cssW:number,cssH:number,k:number}}
 */
export function integerPresentation(vw, vh, dpr = 1, prevK = 0) {
  const d = dpr > 0 ? dpr : 1;
  const devH = Math.max(1, Math.round(vh * d));
  const devW = Math.max(1, Math.round(vw * d));
  const VH = RUNTIME_TUNING.VIRTUAL_H;
  let k = Math.max(1, Math.round(devH / VH));
  if (prevK >= 1) {
    const held = devH / prevK;
    if (held >= VH * 0.72 && held <= VH * 1.4) k = prevK; // the old scale still frames sanely
  }
  // FLOOR, not round: rounding up makes W * k exceed the device width and the canvas is
  // then presented larger than the viewport it sits in (caught by the gate on a 2.625-dpr
  // profile, where 1082/4 rounded to 271 and presented 412.95 css px into 412).
  const H = Math.max(1, Math.floor(devH / k));
  const W = Math.max(RUNTIME_TUNING.MIN_W, Math.floor(devW / k));
  return { W, H, k, cssW: (W * k) / d, cssH: (H * k) / d };
}

export class Runtime {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} game  the persistent game state (createGameState)
   */
  constructor(canvas, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = game;
    this.scenes = new Map(); // key -> Scene
    this.active = null; // current Scene
    this.W = 0;
    this.H = 0;
    this._running = false;
    this._last = 0;
    this._raf = 0;

    // the persistent cockpit HUD overlay, drawn on top of any scene that opts
    // in (scene.hud === true); _hudPointers tracks pointers the HUD claimed so
    // their move/up route to the HUD, not the scene.
    this._hud = new CockpitHud(this.game);
    this._hudPointers = new Set();

    // transition state
    this._fade = null; // { from: canvas, t, dur } during a fade
    this._warp = null; // { from: canvas, t, dur } during a stargate warp-in
    this._warpModule = false; // true while the cinematic warp module owns the frame
    this._descentModule = false; // true while the descent launch module owns the frame
    this._ascentModule = false; // true while the ascent return module owns the frame

    // input: forward client coords + dpr to the active scene
    this._boundResize = () => this.resize();
    this._installInput();
  }

  /** buffer px per client px (delta scaling for scene input) */
  _dpr() {
    // AGAINST THE CANVAS, not the window. Integer presentation (see resize) makes the
    // canvas a sub-pixel narrower than the viewport on devices whose height the scale
    // cannot divide, and dividing by innerWidth there would skew every touch delta.
    const cssW = this.canvas.clientWidth || parseFloat(this.canvas.style.width) || 0;
    return this.canvas.width / Math.max(1, cssW || window.innerWidth);
  }

  // ── scene registry ──
  register(scene) {
    if (!isScene(scene)) throw new Error('Runtime.register: not a valid Scene');
    this.scenes.set(scene.key, scene);
    return this;
  }

  /**
   * Switch to a registered scene. Persists the outgoing scene (exit), optionally
   * sets the player's location on `game`, then mounts the incoming scene (enter).
   * @param {string} key
   * @param {object} [opts]  { location?, effect?:'cut'|'fade', data? }
   */
  goto(key, opts = {}) {
    const next = this.scenes.get(key);
    if (!next) throw new Error(`Runtime.goto: no scene "${key}"`);
    const prev = this.active;
    // viewport dims for a warp: invariant across the scene swap + resize below,
    // so warpContext (pre-resize) and startWarp (post-resize) derive the SAME
    // render width instead of drifting a pixel through double-rounding.
    const vpW = window.innerWidth || 1;
    const vpH = window.innerHeight || 1;

    // effect setup BEFORE teardown
    this._fade = null;
    this._warp = null;
    this._descentModule = false;
    this._ascentModule = false;
    let warpCtx = null;
    let warpFromHud = null;
    let landCtx = null;
    let caveCtx = null;
    let ascentFrom = null; // the surface exit frame, snapshot for the ascent's blast (phase 1)
    if (opts.effect === 'fade' && prev) {
      const snap = document.createElement('canvas');
      snap.width = this.canvas.width;
      snap.height = this.canvas.height;
      snap.getContext('2d').drawImage(this.canvas, 0, 0);
      this._fade = { from: snap, t: 0, dur: RUNTIME_TUNING.FADE_MS };
    } else if (opts.effect === 'descent' && prev && prev.landContext) {
      // the launch: capture the parked vessel frame + the ship's screen pose + the
      // orbited body's screen position, so the pod fires from where the ship is.
      landCtx = prev.landContext(this.W, this.H);
    } else if (opts.effect === 'cave' && prev) {
      // WALKING INTO A HOLE (Cavern Integration Arc, Phase B). The outgoing scene hands over
      // where on screen the mouth is -- it drew it, so it knows -- and the frame it is
      // leaving. Entry used to ask for 'descent', whose branch needs a landContext the
      // surface has never had, so it fell through and the swap was an instant CUT.
      caveCtx = prev.caveContext ? prev.caveContext(this.W, this.H) : null;
      if (!caveCtx) {
        const snap = document.createElement('canvas');
        snap.width = this.W;
        snap.height = this.H;
        snap.getContext('2d').drawImage(this.canvas, 0, 0, this.W, this.H);
        // no context: fall back to the frame's centre rather than to no transition at all
        caveCtx = { backdrop: snap, mouth: { x: this.W / 2, y: this.H * 0.55, r: 40 } };
      }
    } else if (opts.effect === 'ascent') {
      // the return: snapshot the surface exit frame now (it flares white in the blast); the
      // vessel frame + dock/body positions come from the destination scene after it mounts.
      const snap = document.createElement('canvas');
      snap.width = this.W;
      snap.height = this.H;
      snap.getContext('2d').drawImage(this.canvas, 0, 0, this.W, this.H);
      ascentFrom = snap;
    } else if (opts.effect === 'warp' && prev) {
      if (prev.warpContext) {
        // the cinematic warp: capture the origin (ship-less) + its star and body
        // screen positions at the warp's render size, BEFORE the scene tears down.
        warpCtx = prev.warpContext(warpWidthFor(vpW, vpH), WARP_REF_H);
        warpFromHud = prev.hudState ? prev.hudState() : null;
      } else {
        // fallback: the galaxy-expand gate (scenes without a warp context). The
        // new scene scales up from a bright point as the outgoing frame fades.
        const snap = document.createElement('canvas');
        snap.width = this.canvas.width;
        snap.height = this.canvas.height;
        snap.getContext('2d').drawImage(this.canvas, 0, 0);
        this._warp = { from: snap, t: 0, dur: RUNTIME_TUNING.WARP_MS };
      }
    }

    if (prev) prev.exit(this.game);
    // The travel clock ticks here because this is the ONE place a location is
    // committed. Read the old system before the move, advance after, so arriving
    // somewhere new charges the payroll that has come due.
    const prevSystem = this.game && this.game.location ? this.game.location.systemSeed : null;
    if (opts.location) setLocation(this.game, opts.location);
    if (opts.location) {
      const report = advanceTravel(this.game, prevSystem);
      if (report && report.departed.length) this._payrollReport = report;
    }
    this.game.scene = key;
    // a scene switch is a settled moment -- the autosave rides it (Persistence Arc S1)
    saveToStorage(this.game);
    this.active = next;
    this.resize(); // size the buffer for this scene (full-res opt-out honoured)
    next.enter(this.game, this.ctx, this.W, this.H);
    // warp-capable scenes (those exposing warpContext) can warp out; preload the
    // warp audio now so the first warp's charge buildup is not silent.
    if (next.warpContext) preloadWarpAudio();
    // swap the atmosphere bed for the new scene. On the cinematic warp, defer this to
    // the warp's onComplete (below) so the destination music -- e.g. the galaxy map's
    // -- fades in AFTER the warp lands, not under it. Every other swap is immediate.
    const swapBed = () => {
      setAmbienceScene(key, { biome: next.ambienceBiome ? next.ambienceBiome() : null });
      // procedural music is a surface-only breathing layer (see ambience.js); gate it here
      // so it follows the bed's swap timing, including the deferred warp case below.
      if (key === 'surface') startMusic();
      else stopMusic();
    };
    if (!warpCtx) swapBed();

    if (warpCtx) {
      // capture the destination frame (live size; the module scales it uniformly,
      // same aspect) and launch the cinematic warp through to it.
      if (!this._warpDest) this._warpDest = document.createElement('canvas');
      this._warpDest.width = this.W;
      this._warpDest.height = this.H;
      next.render(this._warpDest.getContext('2d'), this.W, this.H, this.game);
      const warpToHud = next.hudState ? next.hudState() : null;
      startWarp({
        fromBackdrop: warpCtx.backdrop,
        stars: warpCtx.stars,
        bodies: warpCtx.bodies,
        shipStart: warpCtx.shipStart || null,
        toFrame: this._warpDest,
        mode: opts.warpMode === 'condensed' ? 'condensed' : 'full',
        viewW: vpW,
        viewH: vpH,
        // the warp renders its chrome at WARP_REF_H; the live HUD is sized for VIRTUAL_H.
        // hand the warp the ratio + the destination buffer width so its cockpit HUD matches the
        // live overlay's on-screen size AND its mobile/desktop profile.
        chromeScale: WARP_REF_H / RUNTIME_TUNING.VIRTUAL_H,
        chromeW: this.W,
        fromLoc: warpFromHud
          ? { icon: warpFromHud.level, name: warpFromHud.name, sub: warpFromHud.sub }
          : null,
        toLoc: warpToHud
          ? { icon: warpToHud.level, name: warpToHud.name, sub: warpToHud.sub }
          : null,
        onArrive: (sec) => fadeOutBed(sec), // outgoing bed (e.g. Wonder) fades out as the warp settles
        onComplete: () => {
          this._warpModule = false;
          swapBed(); // destination bed (e.g. the galaxy music) fades in now the warp has landed
        },
      });
      this._warpModule = true;
    }

    if (caveCtx) {
      // the cavern's first frame, rendered now so the aperture opens onto the real thing
      if (!this._caveDest) this._caveDest = document.createElement('canvas');
      this._caveDest.width = this.W;
      this._caveDest.height = this.H;
      next.render(this._caveDest.getContext('2d'), this.W, this.H, this.game);
      startCave({
        backdrop: caveCtx.backdrop,
        mouth: caveCtx.mouth,
        toFrame: this._caveDest,
        outward: !!caveCtx.outward,
        viewW: this.W,
        viewH: this.H,
      });
      this._caveModule = true;
    }

    if (landCtx) {
      // capture the surface scene's first (arrival) frame, then launch the descent;
      // the flash masks this swap and the surface plays the descent once revealed.
      if (!this._descentDest) this._descentDest = document.createElement('canvas');
      this._descentDest.width = this.W;
      this._descentDest.height = this.H;
      next.render(this._descentDest.getContext('2d'), this.W, this.H, this.game);
      startDescent({
        backdrop: landCtx.backdrop,
        shipStart: landCtx.shipStart,
        target: landCtx.target,
        toFrame: this._descentDest,
        viewW: this.W,
        viewH: this.H,
      });
      playSfx('pod-fire'); // pod-fire one-shot, timed to the launch streak
      this._descentModule = true;
    }

    if (ascentFrom && next.landContext) {
      // the destination is the vessel scene: its landContext gives the parked-mothership frame
      // (toFrame, the docked state) + the dock (shipStart) and the body (target) screen positions.
      // The pod returns body -> dock, the reverse of the descent's pod-fire.
      const dock = next.landContext(this.W, this.H);
      startAscent({
        fromFrame: ascentFrom,
        toFrame: dock.backdrop,
        from: dock.target,
        to: dock.shipStart,
        viewW: this.W,
        viewH: this.H,
      });
      this._ascentModule = true;
    }
  }

  // ── display ──
  resize() {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    // full-res scenes (e.g. the map) want device-ish full buffer; others use the
    // fixed virtual height with aspect-tracked width.
    if (this.active && this.active.fullRes) {
      this.W = vw;
      this.H = vh;
      this.canvas.width = this.W;
      this.canvas.height = this.H;
      this.canvas.style.width = vw + 'px';
      this.canvas.style.height = vh + 'px';
    } else {
      // ── INTEGER PRESENTATION ([[Cavern Scroll Distortion]], Mac 2026-07-23) ──────────
      // The buffer used to be pinned to VIRTUAL_H and STRETCHED to the viewport by CSS.
      // At 390x700 dpr 2 that is 1400 device pixels over a 568 buffer = 2.4648 per buffer
      // pixel, so a 3-pixel terrain block landed as 7 device pixels or as 8 depending on
      // phase -- and the phase moves when the world scrolls, which is the distortion Mac
      // reported in the cavern. Measured before: 7px x1427 and 8px x865 in one frame.
      //
      // So the buffer now DERIVES from the device instead of being pinned: pick the whole
      // number of device pixels per buffer pixel that lands closest to the design height,
      // and present at EXACTLY that. The canvas is then a sub-pixel shorter than the
      // viewport (the remainder k cannot divide), which the black page behind it absorbs.
      // The HUD keeps its on-screen size for free -- `hudScale = H / VIRTUAL_H` was
      // already written for a buffer that is not VIRTUAL_H.
      const g = integerPresentation(vw, vh, window.devicePixelRatio || 1, this._presK || 0);
      this._presK = g.k;
      this.H = g.H;
      this.W = g.W;
      this.canvas.width = this.W;
      this.canvas.height = this.H;
      this.canvas.style.width = g.cssW + 'px';
      this.canvas.style.height = g.cssH + 'px';
    }
    this.ctx.imageSmoothingEnabled = false;
  }

  // ── loop ──
  start() {
    if (this._running) return;
    this._running = true;
    this._last = 0; // set from the first frame's timestamp
    const frame = (now) => {
      if (!this._running) return;
      let dt = this._last ? now - this._last : 0;
      this._last = now;
      if (dt > 50) dt = 50; // clamp long stalls / first frame
      // the travel clock ticks HERE. Audit #4 found it had ZERO advance() callers -- a
      // Phaser-era port whose driver never came across -- so S2's snapshot/restore was
      // faithfully persisting a stopped clock. Wages and travel time now have real seconds.
      gameClock.update(dt);
      this._tick(dt);
      this._raf = requestAnimationFrame(frame);
    };
    this._raf = requestAnimationFrame(frame);
  }

  stop() {
    this._running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
  }

  _tick(dt) {
    const s = this.active;
    if (!s) return;

    // A warp transition owns the frame: freeze the scene underneath it (no
    // update, no input-driven transition) until it completes. Without this the
    // destination scene stays live for the whole transition and a tap could fire
    // a transition mid-warp, or queue a stale one that lands the instant it ends.
    if (!this._warpModule && !this._warp && !this._descentModule && !this._ascentModule) {
      s.W = this.W;
      s.H = this.H;
      s.update(dt, this.game);

      // movement-audio drive: the active ship's engine, tuned to its motion (gain +
      // pitch). Cheap per-frame -- ambience only re-eases when the intensity moves.
      const sm = s.shipMotion ? s.shipMotion() : null;
      setMovement(sm ? sm.ship : null, sm ? sm.intensity : 0, sm ? sm.grounded : true);
      // booster thrust: the live boost (boostHeat), exposed by the surface in every form
      setBoost(sm ? sm.boost || 0 : 0);

      // honour a transition the scene requested during update()
      if (s.pendingTransition) {
        const req = s.pendingTransition;
        s.clearTransition();
        // Guard a request for a scene that isn't registered (e.g. LAND while the
        // morph surface scene is mid-arc and not yet mounted): warn + ignore rather
        // than crash the loop. A direct goto() with a bad key still throws (dev guard).
        if (this.scenes.has(req.to)) {
          this.goto(req.to, {
            location: req.location,
            effect: req.effect,
            warpMode: req.warpMode,
            data: req.data,
          });
        } else {
          console.warn(`Runtime: ignoring transition to unregistered scene "${req.to}"`);
        }
        // render the freshly-entered scene this frame
      }
    }

    // Landing / takeoff: the space drive must not bleed into the descent cinematic
    // or onto the surface. The gate above skips the drive update while a descent or
    // ascent module owns the frame, so fade the drive out explicitly here.
    if (this._descentModule || this._ascentModule) {
      setMovement(null, 0);
      setBoost(0);
    }

    const active = this.active;

    // Cinematic warp transition (module-driven): owns the frame while running.
    if (this._warpModule) {
      tickWarp(dt);
      if (warpDone()) {
        // The warp completed on this tick: its phase is now 'idle', whose composite
        // redraws the ORIGIN frame (worldBuf). Rendering it here would flash the system
        // we just left for one frame, so skip renderWarp and fall through to the live
        // destination scene (active.render below) for a seamless handoff.
        this._warpModule = false;
      } else {
        renderWarp(this.ctx, this.W, this.H);
        return;
      }
    }

    // Descent launch (module-driven): owns the frame through the pod-fire + flash,
    // then reveals the surface arrival frame; the surface plays on once released.
    // The cave: the world outside the mouth going dark, then the cavern opening through it.
    if (this._caveModule) {
      tickCave(dt);
      renderCave(this.ctx, this.W, this.H);
      if (caveDone()) this._caveModule = false;
      return;
    }

    if (this._descentModule) {
      tickDescent(dt);
      renderDescent(this.ctx, this.W, this.H);
      if (descentDone()) this._descentModule = false;
      return;
    }

    // Ascent return (module-driven): the surface blast flash, then the vessel revealed with the
    // pod streaking back to the mothership + docking; the vessel scene plays on once released.
    if (this._ascentModule) {
      tickAscent(dt);
      renderAscent(this.ctx, this.W, this.H);
      if (ascentDone()) this._ascentModule = false;
      return;
    }

    // Warp-in (galaxy-expand): render the new scene to an offscreen buffer, then
    // blit it scaled up from a small bright point at centre while the outgoing
    // white frame fades — the stargate opening into the galaxy. Beat 3 of the warp.
    if (this._warp) {
      this._warp.t += dt;
      const k = Math.min(1, this._warp.t / this._warp.dur);
      const e = 1 - Math.pow(1 - k, 3); // ease-out: bursts open then settles
      if (!this._warpBuf) this._warpBuf = document.createElement('canvas');
      if (this._warpBuf.width !== this.W || this._warpBuf.height !== this.H) {
        this._warpBuf.width = this.W;
        this._warpBuf.height = this.H;
      }
      const bctx = this._warpBuf.getContext('2d');
      bctx.clearRect(0, 0, this.W, this.H);
      active.render(bctx, this.W, this.H, this.game);
      // scale the rendered scene up from ~8% to full, centred
      const s = 0.08 + 0.92 * e;
      this.ctx.fillStyle = '#dff1ff';
      this.ctx.fillRect(0, 0, this.W, this.H);
      this.ctx.save();
      this.ctx.translate(this.W / 2, this.H / 2);
      this.ctx.scale(s, s);
      this.ctx.translate(-this.W / 2, -this.H / 2);
      this.ctx.globalAlpha = e; // scene fades in as it expands
      this.ctx.drawImage(this._warpBuf, 0, 0);
      this.ctx.restore();
      // the white blooms away over the first half
      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, 1 - k * 2);
      this.ctx.drawImage(this._warp.from, 0, 0, this.W, this.H);
      this.ctx.restore();
      if (k >= 1) this._warp = null;
      return;
    }

    active.render(this.ctx, this.W, this.H, this.game);

    // the persistent cockpit HUD rides on top of any scene that opts in.
    // Full-res scenes (map/galaxy/universe) use the whole viewport buffer while
    // virtual-buffer scenes are fixed at VIRTUAL_H; scale the HUD by the buffer
    // height so it stays the same on-screen size everywhere (=1 for VIRTUAL_H).
    if (active && active.hud) {
      const hudScale = this.H / RUNTIME_TUNING.VIRTUAL_H;
      this._hud.render(this.ctx, this.W, this.H, active, hudScale);
    }

    // fade overlay (outgoing frame dissolving out over the new scene)
    if (this._fade) {
      this._fade.t += dt;
      const k = Math.min(1, this._fade.t / this._fade.dur);
      this.ctx.save();
      this.ctx.globalAlpha = 1 - k;
      this.ctx.drawImage(this._fade.from, 0, 0, this.W, this.H);
      this.ctx.restore();
      if (k >= 1) this._fade = null;
    }
  }

  // ── input ──
  // Scenes built GalaxyMap-style take (id, clientX, clientY) and scale deltas by a
  // dpr they read via setViewport; we push the current dpr to the scene before
  // dispatching so panning matches the buffer. setSceneDpr is optional.
  _installInput() {
    const c = this.canvas;
    const ensureDpr = () => {
      if (this.active && this.active.setSceneDpr) this.active.setSceneDpr(this._dpr());
    };
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      resumeAmbience(); // iOS: unlock / re-resume the audio context on any tap
      if (this._warpModule || this._warp || this._descentModule || this._ascentModule) return; // input frozen during a warp
      try {
        c.setPointerCapture(e.pointerId);
      } catch (err) {
        void err;
      }
      ensureDpr();
      // the persistent HUD gets first refusal; if it claims the press, the scene
      // does not see this pointer until it is released
      if (
        this.active &&
        this.active.hud &&
        this._hud.pointerDown(this.active, e.clientX * this._dpr(), e.clientY * this._dpr())
      ) {
        this._hudPointers.add(e.pointerId);
        return;
      }
      if (this.active && this.active.pointerDown) {
        this.active.pointerDown(e.pointerId, e.clientX, e.clientY);
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (this._warpModule || this._warp || this._descentModule || this._ascentModule) return;
      if (this._hudPointers.has(e.pointerId)) {
        this._hud.pointerMove(this.active, e.clientX * this._dpr(), e.clientY * this._dpr());
        return;
      }
      if (this.active && this.active.pointerMove)
        this.active.pointerMove(e.pointerId, e.clientX, e.clientY);
    });
    const up = (e) => {
      if (this._warpModule || this._warp || this._descentModule || this._ascentModule) return;
      if (this._hudPointers.has(e.pointerId)) {
        this._hudPointers.delete(e.pointerId);
        this._hud.pointerUp(this.active);
        return;
      }
      if (this.active && this.active.pointerUp) this.active.pointerUp(e.pointerId);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this._warpModule || this._warp || this._descentModule || this._ascentModule) return;
        if (this.active && this.active.wheel) {
          ensureDpr();
          this.active.wheel(e.deltaY, e.clientX, e.clientY);
        }
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => {
      if (this._warpModule || this._warp || this._descentModule || this._ascentModule) return;
      if (this.active && this.active.keyInput) this.active.keyInput('down', e.code);
    });
    window.addEventListener('keyup', (e) => {
      if (this._warpModule || this._warp || this._descentModule || this._ascentModule) return;
      if (this.active && this.active.keyInput) this.active.keyInput('up', e.code);
    });
    window.addEventListener('resize', this._boundResize);
  }
}
