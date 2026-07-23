// Surface action-button visual contract. The button must advertise the action a
// tap will perform, then switch to a live morph rail while it is held and dragged.

import { readFileSync } from 'fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const scene = stripCode(readFileSync(join(root, 'src', 'space', 'surfaceSceneVisual.js'), 'utf8'));
const visual = stripCode(readFileSync(join(root, 'src', 'ui', 'surfaceActionVisual.js'), 'utf8'));
const boot = stripCode(readFileSync(join(root, 'src', 'game', 'startRuntime.js'), 'utf8'));

const t = harness('surface-action-visual');
const ok = t.ok;

ok('the runtime registers the visual surface scene', () =>
  /from ['"]\.\.\/space\/surfaceSceneVisual\.js['"]/.test(boot),
);
ok('the visual scene preserves the base HUD before adding state', () =>
  /super\._renderHud\(ctx, W, H, resolved\)/.test(scene),
);
ok('takeoff has its own visual mode', () =>
  /if \(takeoff\) mode = ['"]takeoff['"]/.test(scene) && /mode === ['"]takeoff['"]/.test(visual),
);
ok('extraction actions have distinct deploy, next, and recall modes -- deploy walker-gated', () =>
  // 'extract' returned 2026-07-23 with Mac's clarification (the begin button
  // stays, walker-only): the producer must gate on the shared walker predicate
  /isGroundedWalker\(\) && inDepositZone\(\)\) mode = ['"]extract['"]/.test(scene) &&
  /mode = extractor\.wave >= extractor\.waves \? ['"]recall['"] : ['"]next['"]/.test(scene) &&
  /mode === ['"]extract['"]/.test(visual) &&
  /mode === ['"]recall['"]/.test(visual) &&
  /mode === ['"]next['"]/.test(visual),
);
ok('holding the button switches to the morph rail', () =>
  /const action = this\._actionGesture/.test(scene) &&
  /active: true/.test(scene) &&
  /drawMorphRail\(ctx, cx, cy, R, P, gesture\)/.test(visual),
);
ok('the live selector follows vertical drag', () =>
  /action\.y - action\.y0/.test(scene) && /const knobY = cy \+ drag \* rail/.test(visual),
);
ok('non-foot forms advertise vertical morph dragging', () =>
  /canMorph: !onFoot/.test(scene) && /drawMorphAffordance/.test(visual),
);
ok('the visual layer stays canvas-only and palette-bound', () =>
  /import \{ PALETTE \}/.test(visual) &&
  !/document\.|createElement|innerHTML|<svg|SVG/.test(visual),
);

t.done();
