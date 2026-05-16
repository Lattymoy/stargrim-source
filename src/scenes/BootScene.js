// ─────────────────────────────────────────────────────────────
// BootScene
//
// Entry point. Currently does nothing but immediately transition
// to TitleScene — placeholder until real preload (Fight Life font
// from project-fist, atlases, audio) lands.
//
// Per Critical Rules:
//   - init() nulls every guarded ref (none yet, but pattern in place).
//   - shutdown() calls SceneTransitionRenderer.cleanup(this).
//   - scene.start() is replaced by SceneTransitionRenderer.fadeTo()
//     which does cleanup + start internally.
//   - validateTransition() called before fadeTo.
// ─────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import { SceneTransitionRenderer } from '../rendering/sceneTransition.js';
import { validateTransition } from './SceneContracts.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  init() {
    // Reset every guarded ref here when guards are introduced.
    // Currently none. Pattern reserved per Critical Rules.
  }

  preload() {
    // TODO: preload Fight Life font atlas (port from project-fist).
    // TODO: preload any sprite atlases.
  }

  create() {
    // BootScene is the entry — no fade-in needed, just hand off.
    const data = {};
    validateTransition('TitleScene', data);
    SceneTransitionRenderer.fadeTo(this, 'TitleScene', data, { duration: 200 });
  }

  shutdown() {
    SceneTransitionRenderer.cleanup(this);
  }
}
