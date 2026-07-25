// END-TO-END GESTURES THROUGH THE REAL HUD (bug fix 2026-07-24).
//
// Mac: "double tap to open the popup isn't working for anything." Every
// controller-level gate was green, because they all drove the panels directly
// and set their own clocks. This suite drives the COCKPIT HUD instead -- real
// render, real hit rects, real pointer dispatch -- and pauses between taps the
// way a hand does. That is what caught it: the window was 0.32s, and anything
// slower than a 320ms tap cadence silently did nothing.
//
// The canvas stub is a plain object carrying every 2d method the painters
// touch, which is enough for the panels to lay out and hand back hit rects.
import { CockpitHud } from '../../src/ui/cockpitHudController.js';
import { createGameState } from '../../src/game/gameState.js';
import { addStack } from '../../src/inventory/stacks.js';
import { harness } from '../lib/harness.mjs';

const t = harness('hud-gestures-e2e');
const ok = t.ok;

const makeCtx = () => {
  const c = { canvas: { width: 390, height: 780 } };
  const methods = [
    'save','restore','beginPath','closePath','moveTo','lineTo','arc','arcTo','rect','fill',
    'stroke','clip','fillRect','strokeRect','clearRect','translate','rotate','scale',
    'setTransform','resetTransform','drawImage','ellipse','quadraticCurveTo','bezierCurveTo',
    'setLineDash','fillText','strokeText','putImageData','createImageData',
  ];
  for (const m of methods) c[m] = () => {};
  c.measureText = () => ({ width: 10 });
  c.createLinearGradient = () => ({ addColorStop: () => {} });
  c.createRadialGradient = () => ({ addColorStop: () => {} });
  c.createPattern = () => null;
  c.getImageData = () => ({ data: new Uint8ClampedArray(4) });
  return c;
};
const scene = {
  hudState: () => ({ level: 'system', name: 'X', active: '' }),
  hudAction: () => {},
};

/** an open CODEX, rendered, with its real hit rects in hand */
const codexRig = (seed = 1) => {
  const g = createGameState(seed);
  addStack(g.ship.cargo, 'mat2', 999);
  const hud = new CockpitHud(g);
  const ctx = makeCtx();
  hud._codex.openPanel();
  for (let i = 0; i < 3; i++) hud.render(ctx, 390, 780, scene);
  hud._codex._progress = 1;
  hud.render(ctx, 390, 780, scene);
  return { g, hud, ctx };
};

ok('the CODEX lays out through the real HUD and hands back its rects', () => {
  const { hud } = codexRig();
  const r = hud._codex._rects;
  return !!r && r.headers.length === 3 && r.rows.length === 12;
});

ok('a material row is NOT swallowed by the cockpit bar', () => {
  const { hud } = codexRig();
  const row = hud._codex._rects.rows[0];
  return hud._bayAt(row.x + 4, row.y + 4) === null;
});

// ── THE BUG ── the window must survive a HUMAN double-tap cadence
const tapTwice = (gapSeconds) => {
  const { hud } = codexRig(2);
  const row = hud._codex._rects.rows[0];
  const px = row.x + 4,
    py = row.y + 4;
  hud.pointerDown(scene, px, py);
  hud.pointerUp(scene);
  hud._codex._t += gapSeconds;
  hud.pointerDown(scene, px, py);
  hud.pointerUp(scene);
  return hud._codex.entry;
};

ok('a QUICK double-tap opens the entry (150ms, 250ms)', () => {
  return !!tapTwice(0.15) && !!tapTwice(0.25);
});

ok('a NATURAL double-tap opens it too -- 350ms and 450ms, which 0.32s ate', () => {
  return !!tapTwice(0.35) && !!tapTwice(0.45);
});

ok('two taps a second apart are still two separate taps, not a double', () => {
  return tapTwice(1.0) === null;
});

ok('the HUD forwards pointerUp to every live panel, the codex included', () => {
  const { hud } = codexRig(3);
  let seen = false;
  hud._codex.pointerUp = () => {
    seen = true;
  };
  hud.pointerDown(scene, hud._codex._rects.rows[0].x + 4, hud._codex._rects.rows[0].y + 4);
  hud.pointerUp(scene);
  return seen;
});

t.done();
