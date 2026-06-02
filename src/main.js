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
  // Locked by project instructions (type/pixelArt/clearBeforeRender + no background).
  // NOTE: backgroundColor:null crashes Phaser's Config (ValueToColor -> ObjectToColor(null)
  // reads .r on null). The intended "no background" is expressed with transparent:true,
  // which is the correct Phaser flag for a see-through canvas (the game paints its own bg).
  type: Phaser.CANVAS,
  pixelArt: true,
  clearBeforeRender: false,
  transparent: true,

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

// ── Phaser Title → raw-canvas runtime handoff (Shell Arc Phase 4) ──
// The title is Phaser; gameplay is the raw-canvas runtime. When the player
// starts, tear down Phaser entirely and boot the runtime on a fresh canvas in
// the same #game container. TitleScene calls window.__startRuntime on tap.
let _runtimeStarted = false;
/** @type {any} */ (window).__startRuntime = async () => {
  if (_runtimeStarted) return;
  _runtimeStarted = true;
  const parent = document.getElementById('game');
  // Destroy the Phaser game (removeCanvas=true clears its <canvas> from #game).
  game.destroy(true);
  // Fresh full-viewport canvas for the runtime.
  const canvas = document.createElement('canvas');
  canvas.id = 'stage';
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.imageRendering = 'pixelated';
  canvas.style.background = '#06080c';
  canvas.style.touchAction = 'none';
  if (parent) parent.appendChild(canvas);
  else document.body.appendChild(canvas);
  const { startRuntime } = await import('./game/startRuntime.js');
  // A new game opens on the starfarer pick (stargaze); choosing seeds the
  // roster and transitions into the map. See src/game/stargazeScene.js.
  startRuntime(canvas, { start: 'stargaze' });
};
