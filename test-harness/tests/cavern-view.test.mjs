// CAVERN VIEW SIZING contract. Run: node test-harness/tests/cavern-view.test.mjs
//
// Mac, 2026-07-22: "the screen view is too small, it doesn't utilize the full screen ...
// utilize the way the surface works." The cavern's view was fixed at RW=270 RH=480 -- a
// portrait keyhole -- so on any larger or wider display it rendered a small box and the
// world scrolled through a narrow window (which also made movement feel tiny). The view
// now tracks the display via resizeCavernView(W, H), exactly as the surface's sizeBuffers
// does. This gate holds that contract: the view dimensions follow the canvas, the derived
// lo-buffer dims follow the view, and the projection reference width follows too, so a
// regression back to a fixed box fails here.
// resizeCavernView mutates live module bindings; read them through the namespace import so
// each assertion sees the current value, not an import-time snapshot.
import * as view from '../../src/dungeon/cavernTerrain.js';

let pass = 0;
let fail = 0;
function ok(name, cond, detail = '') {
  if (cond) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}${detail ? ' -- ' + detail : ''}`);
  }
}

// 1. a landscape display: the view must become that size, not stay 270x480.
{
  const changed = view.resizeCavernView(884, 568);
  ok('a new size reports changed', changed === true);
  ok('RW tracks the display width', view.RW === 884, `RW=${view.RW}`);
  ok('RH tracks the display height', view.RH === 568, `RH=${view.RH}`);
  ok(
    'the projection origin tracks the vertical centre',
    view.HORIZON === Math.round(view.RH / 2),
    `HORIZON=${view.HORIZON}`,
  );
  ok(
    'the low-resolution projection origin tracks the centred horizon',
    view.HL === Math.round(view.HORIZON / view.PIX),
    `HL=${view.HL}`,
  );
  // lo dims are the view over PIX, plus the one-pixel sub-pixel margin
  ok('RWL is RW/PIX', view.RWL === Math.round(884 / view.PIX), `RWL=${view.RWL}`);
  ok('RHL is RH/PIX', view.RHL === Math.round(568 / view.PIX), `RHL=${view.RHL}`);
  ok('BW is RWL + 1 margin', view.BW === view.RWL + 1, `BW=${view.BW}`);
  ok('BH is RHL + 1 margin', view.BH === view.RHL + 1, `BH=${view.BH}`);
}

// 2. a different aspect (portrait): the view follows again, proving it is not tuned to one
//    shape. This is the shape the cavern was born at, so it must still work.
{
  view.resizeCavernView(320, 720);
  ok('RW follows a portrait width', view.RW === 320, `RW=${view.RW}`);
  ok('RH follows a portrait height', view.RH === 720, `RH=${view.RH}`);
  ok('BW follows portrait', view.BW === Math.round(320 / view.PIX) + 1, `BW=${view.BW}`);
}

// 3. the same size twice is a no-op (the render path calls this every frame; it must not
//    rebuild buffers when nothing changed).
{
  view.resizeCavernView(1024, 640);
  const again = view.resizeCavernView(1024, 640);
  ok('an unchanged size reports no change', again === false);
}

// 4. the view is never degenerate, even for a zero/negative request.
{
  view.resizeCavernView(0, 0);
  ok('width floors at 1', view.RW >= 1, `RW=${view.RW}`);
  ok('height floors at 1', view.RH >= 1, `RH=${view.RH}`);
}

// reset to the default so import order does not leak a size into other suites
view.resizeCavernView(270, 480);

console.log(`cavern-view: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
