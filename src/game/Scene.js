// ─────────────────────────────────────────────────────────────
// Scene contract — the interface every gameplay scene implements so
// the runtime (Phase 1) can mount/update/render/swap it uniformly.
// Raw-canvas (NOT Phaser): a scene draws directly to the shared 2D
// context. See [[Shell Arc]] (Option A, the decided architecture).
//
// The runtime owns the canvas, the RAF loop, the input layer, and the
// persistent `game` state; a scene owns only its own transient state
// (enemies, particles, camera shake) and rebuilds anything seed-derived
// from `game.location` in enter().
//
// Lifecycle the runtime calls:
//   enter(game, ctx, W, H)  mount: build transient state from game + location
//   update(dt, game)        sim step (ms delta); no drawing
//   render(ctx, W, H, game) draw this frame to the shared buffer
//   exit(game)              teardown: persist anything needed back onto game
//
// Input the runtime forwards (all optional; coords are CLIENT px + a dpr
// = buffer-px-per-client-px for delta scaling, matching GalaxyMap):
//   pointerDown(id, x, y) / pointerMove(id, x, y) / pointerUp(id)
//   wheel(deltaY, x, y) / keyInput(type, code)
//
// A scene MAY request a transition by returning a request from update()
// (or calling a runtime-provided callback) — defined in Phase 1; the base
// class just declares the shape so scenes can be written against it now.
//
// `GalaxyMap` (src/space/map/galaxyMap.js) is the REFERENCE scene: it was
// built DOM/RAF/canvas-agnostic with exactly render()/pointer*/applyZoom/
// setViewport, so it adapts to this contract with a thin shim (Phase 1).
//
// Pure interface + safe no-op defaults. No DOM, no rendering here.
// ─────────────────────────────────────────────────────────────

/**
 * @typedef {object} TransitionRequest
 * @property {string} to                 target scene key ('map'|'flight'|'surface'|...)
 * @property {object} [location]         CosmosLocation to set before entering `to`
 * @property {string} [effect]           transition effect ('cut'|'fade'|'warp'); default 'cut'
 * @property {string} [warpMode]         warp pacing when effect is 'warp' ('full'|'condensed'); default 'full'
 * @property {object} [data]             scene-specific handoff data
 */

/**
 * Base scene. Subclass and override the lifecycle hooks you need; the rest
 * are safe no-ops so a minimal scene only implements render().
 */
export class Scene {
  /** @param {string} key stable scene key the runtime addresses it by */
  constructor(key) {
    this.key = key;
    /** set by the runtime each frame before update/render (buffer px) */
    this.W = 0;
    this.H = 0;
    /** a scene sets this to a TransitionRequest to ask the runtime to switch */
    this.pendingTransition = null;
  }

  // ── lifecycle ──
  // eslint-disable-next-line no-unused-vars
  enter(game, ctx, W, H) {}
  // eslint-disable-next-line no-unused-vars
  update(dt, game) {}
  // eslint-disable-next-line no-unused-vars
  render(ctx, W, H, game) {}
  // eslint-disable-next-line no-unused-vars
  exit(game) {}

  // ── input (optional; no-op defaults) ──
  // eslint-disable-next-line no-unused-vars
  pointerDown(id, x, y) {}
  // eslint-disable-next-line no-unused-vars
  pointerMove(id, x, y) {}
  // eslint-disable-next-line no-unused-vars
  pointerUp(id) {}
  // eslint-disable-next-line no-unused-vars
  wheel(deltaY, x, y) {}
  // eslint-disable-next-line no-unused-vars
  keyInput(type, code) {}

  /**
   * Request a transition to another scene. The runtime reads
   * `pendingTransition` after update() and performs the swap.
   * @param {TransitionRequest} req
   */
  requestTransition(req) {
    this.pendingTransition = req;
  }

  /** Runtime calls this after handling the request, to clear it. */
  clearTransition() {
    this.pendingTransition = null;
  }
}

/**
 * Duck-type check: does an object satisfy the minimum scene contract?
 * (render is the only hard requirement; everything else has a default.)
 * Used by the Phase 1 SceneManager to validate registered scenes early.
 * @param {object} s
 * @returns {boolean}
 */
export function isScene(s) {
  return !!s && typeof s.render === 'function' && typeof s.key === 'string';
}
