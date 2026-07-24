import assert from 'node:assert/strict';
import {
  COCKPIT_BAYS,
  COCKPIT_LAYOUT,
  drawCockpitBayIcon,
  isDeferredCockpitBay,
} from '../../src/ui/cockpitBayIcons.js';

function fakeContext() {
  const rects = [];
  return {
    rects,
    fillStyle: '',
    imageSmoothingEnabled: true,
    save() {},
    restore() {},
    fillRect(x, y, w, h) {
      rects.push({ x, y, w, h, color: this.fillStyle });
    },
  };
}

assert.deepEqual(
  COCKPIT_LAYOUT.left.map((b) => b.id),
  ['FACTIONS', 'CARGO'],
  'left wing order is Factions then Cargo',
);
assert.deepEqual(
  COCKPIT_LAYOUT.right.map((b) => b.id),
  ['SHIP', 'DISCOVERIES'],
  'right wing order is Ship then Discoveries',
);
assert.equal(COCKPIT_LAYOUT.center, 'MENU');
assert.equal(isDeferredCockpitBay('FACTIONS'), true);
assert.equal(isDeferredCockpitBay('discoveries'), true);
assert.equal(isDeferredCockpitBay('CARGO'), false);
assert.equal(isDeferredCockpitBay('SHIP'), false);

const signatures = new Set();
for (const bay of Object.values(COCKPIT_BAYS)) {
  const mobile = fakeContext();
  const mr = drawCockpitBayIcon(mobile, bay.icon, 20, 20, 14, 10, '#bright', '#dim');
  assert.deepEqual(
    { w: mr.w, h: mr.h, unit: mr.unit },
    { w: 14, h: 10, unit: 1 },
    `${bay.id} keeps the authored mobile grid`,
  );
  assert.ok(mobile.rects.length >= 30, `${bay.id} has enough authored detail`);
  assert.ok(
    mobile.rects.every(
      (r) =>
        Number.isInteger(r.x) &&
        Number.isInteger(r.y) &&
        r.w === 1 &&
        r.h === 1 &&
        (r.color === '#bright' || r.color === '#dim'),
    ),
    `${bay.id} is integer-pixel amber only`,
  );
  signatures.add(mobile.rects.map((r) => `${r.x},${r.y},${r.color}`).join('|'));

  const desktop = fakeContext();
  const dr = drawCockpitBayIcon(desktop, bay.icon, 40, 40, 28, 20, '#bright', '#dim');
  assert.deepEqual(
    { w: dr.w, h: dr.h, unit: dr.unit },
    { w: 28, h: 20, unit: 2 },
    `${bay.id} doubles cleanly for desktop`,
  );
  assert.ok(
    desktop.rects.every((r) => r.w === 2 && r.h === 2),
    `${bay.id} desktop pixels remain unsmoothed 2x blocks`,
  );
}

assert.equal(signatures.size, 4, 'all four bay glyphs are visually distinct');
console.log('cockpit bay icons: 4 glyphs, mobile/desktop pixel scale, deferred contracts — OK');

// ── the center medallion DISPATCHES (regression: d59e1a93 dropped it and embark died) ────
import { CockpitHud } from '../../src/ui/cockpitHudController.js';
import { createGameState } from '../../src/game/gameState.js';

{
  const hud = new CockpitHud(createGameState(0x1234));
  let got = null;
  hud._press = { id: 'MENU', x: 0, y: 0, moved: 0 };
  hud.pointerUp({ hudAction: (id) => (got = id) });
  assert.equal(got, 'bay:menu', 'a MENU tap must reach the scene as bay:menu');
  hud._press = { id: 'FACTIONS', x: 0, y: 0, moved: 0 };
  let leaked = null;
  hud.pointerUp({ hudAction: (id) => (leaked = id) });
  assert.equal(leaked, null, 'deferred bays still swallow their taps');
}
console.log('cockpit-bay-icons: center-dispatch asserts passed');
