// ─────────────────────────────────────────────────────────────
// SceneTransitionRenderer
//
// Camera fades + cross-scene cleanup. The single chokepoint for
// every scene.start() in the codebase, per Critical Rules:
//
//   1. Every fadeTo scene MUST call cameras.main.fadeIn() in create().
//   2. Every scene.start() MUST be preceded by cleanup(this) +
//      validateTransition(target, data).
//   3. Every scene MUST have shutdown() that calls cleanup(this).
//
// Ported from vestige-gps client/rendering/sceneTransition.js.
// The cleanup() body is intentionally EMPTY for Project Pace —
// no pooled objects, occlusion, telegraph, etc. exist yet.
// Add destroy calls here as each system lands. Each line in
// vestige is its own try/catch so partial systems don't break
// the whole chain — keep that pattern when you add yours.
// ─────────────────────────────────────────────────────────────

export const SceneTransitionRenderer = {
  /**
   * Destroy game systems that hold scene-tied references.
   * Called by fadeTo() automatically, OR manually before
   * scene.start() when a scene uses a custom transition.
   *
   * SYSTEMS TO ADD AS THEY LAND (mirror vestige-gps pattern):
   *   try { ObjectPool.destroyScene(scene.scene.key); } catch (e) {}
   *   try { OcclusionManager.destroy(scene); } catch (e) {}
   *   try { InteractHighlight.destroy(scene); } catch (e) {}
   *   try { DynamicShadows.destroy(scene); } catch (e) {}
   *   try { TelegraphSystem.cancelAll(); } catch (e) {}
   *   try { PlayerStatusIcons.reset(); } catch (e) {}
   */
  cleanup(scene) {
    if (!scene || !scene.scene) return;
    // No systems registered yet. See header comment.
  },

  /**
   * Fade the camera out, clean up, then start the target scene.
   * The target scene is responsible for calling cameras.main.fadeIn()
   * in its create().
   */
  fadeTo(scene, targetScene, data, opts = {}) {
    if (!scene || !scene.cameras || !scene.cameras.main) return;
    const duration = opts.duration ?? 400;
    const color = opts.color ?? { r: 0, g: 0, b: 0 };

    scene.cameras.main.fade(duration, color.r, color.g, color.b);
    scene.time.delayedCall(duration, () => {
      SceneTransitionRenderer.cleanup(scene);
      scene.scene.start(targetScene, data);
    });
  },

  /**
   * Wrapper. Scenes can call cameras.main.fadeIn() directly too —
   * this exists for symmetry with fadeTo and for future hook points.
   */
  fadeIn(scene, duration) {
    if (!scene || !scene.cameras || !scene.cameras.main) return;
    scene.cameras.main.fadeIn(duration ?? 400);
  },
};
