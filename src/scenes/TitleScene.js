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
      .text(w / 2, h / 2 + 40, '[placeholder — pipeline check]', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#888888',
      })
      .setOrigin(0.5);
  }

  shutdown() {
    SceneTransitionRenderer.cleanup(this);
  }
}
