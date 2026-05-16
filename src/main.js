// ─────────────────────────────────────────────────────────────
// Project Pace — entry point
//
// Phaser config locked by project instructions:
//   type: Phaser.CANVAS
//   pixelArt: true
//   clearBeforeRender: false
//   backgroundColor: null
//
// Other choices (scale mode, scene list, FPS) follow proven
// vestige-gps patterns adapted for mobile-first with PC fallback.
// ─────────────────────────────────────────────────────────────

import Phaser from 'phaser';

import { BootScene } from './scenes/BootScene.js';
import { TitleScene } from './scenes/TitleScene.js';

// Detect mobile for scale-mode and pointer-count choices.
const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

// Logical resolution. TODO: lock canonical mobile-portrait size with Mac.
// 360x640 is a placeholder safe default (9:16, fits classic mobile pixel-art).
const LOGICAL_WIDTH = 360;
const LOGICAL_HEIGHT = 640;

const config = {
  // Locked by project instructions:
  type: Phaser.CANVAS,
  pixelArt: true,
  clearBeforeRender: false,
  backgroundColor: null,

  parent: 'game',
  width: LOGICAL_WIDTH,
  height: LOGICAL_HEIGHT,

  // Pixel-art trio (roundPixels + antialias off is the standard with pixelArt:true).
  roundPixels: true,
  antialias: false,

  scale: {
    mode: isMobile ? Phaser.Scale.FIT : Phaser.Scale.NONE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },

  input: {
    activePointers: isMobile ? 3 : 1,
  },

  fps: {
    target: 60,
    forceSetTimeOut: false,
  },

  scene: [BootScene, TitleScene],
};

const game = new Phaser.Game(config);

// Expose for dev/debug. JSDoc cast keeps tsc --checkJs happy without a .d.ts.
/** @type {any} */ (window).game = game;

window.addEventListener('resize', () => {
  game.scale.refresh();
});
