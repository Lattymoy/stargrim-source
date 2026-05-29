// ─────────────────────────────────────────────────────────────
// GameClock
//
// Single source of truth for elapsed game time, in seconds.
// Drives orbital math, planet rotation, day/night, and any other
// time-based simulation. Persists across scenes as a module
// singleton; save/load through getElapsed / setElapsed.
//
// Update once per frame from the active gameplay scene.
// Pause / resume hooks exist for future menus, not yet wired.
//
// Ported from project-starfire engine/time/GameClock.js.
// ─────────────────────────────────────────────────────────────

class GameClock {
  constructor() {
    this._elapsed = 0; // seconds since save start
    this._paused = false;
  }

  /**
   * Advance the clock by a frame delta.
   * Ignores non-positive or absurd deltas (tab resume, OS
   * hibernation) - frames over 1 second are almost certainly not
   * real frames.
   * @param {number} deltaMs - milliseconds since the last frame
   */
  update(deltaMs) {
    if (this._paused) return;
    if (deltaMs <= 0 || deltaMs > 1000) return;
    this._elapsed += deltaMs / 1000;
  }

  /** @returns {number} elapsed game time in seconds */
  getElapsed() {
    return this._elapsed;
  }

  /**
   * Set elapsed time (save load).
   * @param {number} seconds
   */
  setElapsed(seconds) {
    this._elapsed = Math.max(0, seconds);
  }

  /** Reset to zero (new game). */
  reset() {
    this._elapsed = 0;
    this._paused = false;
  }

  pause() {
    this._paused = true;
  }
  resume() {
    this._paused = false;
  }
  isPaused() {
    return this._paused;
  }
}

// Module singleton - one instance shared across all imports.
export const gameClock = new GameClock();
