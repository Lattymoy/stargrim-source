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

// the model: four bays, THREE live, one deferred, MENU at the center.
// CODEX went live with the Codex Arc S1 (its MATERIALS section), leaving
// DOSSIER as the last design-only bay.
assert.deepEqual(Object.keys(COCKPIT_BAYS), ['DOSSIER', 'CARGO', 'SHIP', 'CODEX']);
assert.equal(COCKPIT_LAYOUT.center, 'MENU');
assert.equal(isDeferredCockpitBay('DOSSIER'), true);
assert.equal(
  isDeferredCockpitBay('CARGO') || isDeferredCockpitBay('SHIP') || isDeferredCockpitBay('CODEX'),
  false,
);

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
  hud._press = { id: 'DOSSIER', x: 0, y: 0, moved: 0 };
  let leaked = null;
  hud.pointerUp({ hudAction: (id) => (leaked = id) });
  assert.equal(leaked, null, 'deferred bays still swallow their taps');
}
console.log('cockpit-bays: model, naming paint, medallion dispatch — OK');

// ── THE MOBILE FIT LAW (2026-07-24, Mac: "trying to have it not overlap on
// mobile") ──────────────────────────────────────────────────────────────────
// The bay ID is drawn verbatim as the label, centred in its wing slot, with NO
// truncation or auto-shrink anywhere in the bar. So a long name silently
// overflows across the divider into its neighbour -- which is exactly what
// DISCOVERIES did: 65px of label in a 54px slot at 320px wide, ~5px spilling
// each side. Renaming to CODEX/DOSSIER fixed it; this keeps it fixed.
import { measureText } from '../../src/ui/pixelText.js';
import { DEFAULT_CFG } from '../../src/ui/cockpitHudLegacy.js';

const NARROWEST = 320; // the smallest phone the HUD is expected to serve
const m = DEFAULT_CFG.mobile;
const cw = NARROWEST * m.centerWidthFrac;
const cStart = Math.round(NARROWEST / 2 - cw / 2);
const ramp = Math.round(NARROWEST * m.rampFrac);
const lWingEnd = cStart - ramp;
// each wing holds two bays; both wings are the same width by symmetry
const slot = (lWingEnd - m.padX) / COCKPIT_LAYOUT.left.length;

for (const bay of [...COCKPIT_LAYOUT.left, ...COCKPIT_LAYOUT.right]) {
  const w = measureText(bay.id, { scale: m.labelScale, tracking: 1 }).w;
  assert.ok(
    w <= slot,
    `bay label ${bay.id} is ${w}px in a ${slot.toFixed(1)}px slot at ${NARROWEST}px wide -- it will overlap its neighbour`,
  );
}
