// COCKPIT BAYS: the interaction model that survived the icons (Mac 2026-07-23: "lets just
// go back to naming" -- three icon passes declined, the pixel art deleted). What this suite
// protects is everything behavior hangs on: bay IDs, the deferred swallow, the bar painting
// NAMES, and the MENU medallion dispatch -- the regression that once killed embark silently.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
import {
  COCKPIT_BAYS,
  COCKPIT_LAYOUT,
  isDeferredCockpitBay,
} from '../../src/ui/cockpitBayIcons.js';
import { CockpitHud } from '../../src/ui/cockpitHudController.js';
import { createGameState } from '../../src/game/gameState.js';

// the model: four bays, two live, two deferred, MENU at the center
assert.deepEqual(Object.keys(COCKPIT_BAYS), ['FACTIONS', 'CARGO', 'SHIP', 'DISCOVERIES']);
assert.equal(COCKPIT_LAYOUT.center, 'MENU');
assert.equal(isDeferredCockpitBay('FACTIONS') && isDeferredCockpitBay('DISCOVERIES'), true);
assert.equal(isDeferredCockpitBay('CARGO') || isDeferredCockpitBay('SHIP'), false);

// the bar paints NAMES: bay.id through drawText, and no icon drawer exists anywhere
const bar = stripCode(readFileSync('src/ui/cockpitHudBar.js', 'utf8'));
assert.ok(bar.includes('drawText(ctx, bay.id'), 'the wing draws the bay NAME');
assert.ok(!bar.includes('drawCockpitBayIcon'), 'the icon drawer is gone from the bar');
const icons = stripCode(readFileSync('src/ui/cockpitBayIcons.js', 'utf8'));
assert.ok(!icons.includes('ICON_PIXELS'), 'the pixel grids left with the decision');

// the MENU medallion DISPATCHES (regression: d59e1a93 dropped it and embark died)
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
console.log('cockpit-bays: model, naming paint, medallion dispatch — OK');
