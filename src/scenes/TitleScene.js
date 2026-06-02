// ─────────────────────────────────────────────────────────────
// TitleScene
//
// Placeholder title screen for first-deploy pipeline verification.
// Uses Phaser's built-in text since the Fight Life bitmap font
// port is deferred (see Dashboard "open decisions" — font source
// path from project-fist).
//
// When the bitmap font lands, replace the placeholder text below
// with FightLifeFont.drawText() (or whatever the ported API is)
// and remove the [PLACEHOLDER] markers.
//
// Per Critical Rules:
//   - cameras.main.fadeIn() called in create() because Boot fadeTo'd in.
//   - init() resets guarded refs.
//   - shutdown() cleans up.
// ─────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import { SceneTransitionRenderer } from '../rendering/sceneTransition.js';

export class TitleScene extends Phaser.Scene {
  constructor() {
    super({ key: 'TitleScene' });
  }

  init() {
    this._titleText = null;
    this._hintText = null;
  }

  create() {
    // REQUIRED by Critical Rules: every fadeTo target calls fadeIn() in create().
    this.cameras.main.fadeIn(400);

    const w = this.scale.width;
    const h = this.scale.height;

    // [PLACEHOLDER] — Phaser built-in text. Replace with Fight Life
    // bitmap font once ported. Color, position, scale all provisional.
    this._titleText = this.add
      .text(w / 2, h / 2 - 40, 'PROJECT PACE', {
        fontFamily: 'monospace',
        fontSize: '24px',
        color: '#ffffff',
      })
      .setOrigin(0.5);

    this._hintText = this.add
      .text(w / 2, h / 2 + 40, 'tap to start', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#7fd4ff',
      })
      .setOrigin(0.5);

    // Phaser Title → raw-canvas runtime handoff. A tap anywhere tears down
    // Phaser and boots the runtime (main.js owns __startRuntime). Guarded so a
    // double-tap during the fade can't fire it twice.
    this._handedOff = false;
    this.input.once('pointerdown', () => {
      if (this._handedOff) return;
      this._handedOff = true;
      const start = /** @type {any} */ (window).__startRuntime;
      if (typeof start === 'function') {
        this.cameras.main.fadeOut(260);
        this.cameras.main.once('camerafadeoutcomplete', () => start());
      }
    });
  }

  shutdown() {
    SceneTransitionRenderer.cleanup(this);
  }
}
