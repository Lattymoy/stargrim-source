// Surface action-input contract. Run: node test-harness/tests/surface-action-input.test.mjs
//
// Morphing and atmosphere exit used to share canvas-wide vertical flick detection.
// The action button now owns both without conflating them: tap performs the current
// interaction (TAKE OFF confirmation in ship flight), while hold + vertical drag morphs.
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = readFileSync(join(root, 'src', 'space', 'surfaceScene.js'), 'utf8');
const code = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let result = false;
  let error = null;
  try {
    result = fn();
  } catch (e) {
    error = e;
  }
  if (result === true) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}${error ? ' -- ' + error.message : ''}`);
  }
}

function method(name, nextName) {
  const start = code.indexOf(`  ${name}(`);
  const end = nextName ? code.indexOf(`  ${nextName}(`, start + 1) : code.length;
  return start >= 0 && end > start ? code.slice(start, end) : '';
}

const down = method('pointerDown', 'pointerMove');
const move = method('pointerMove', 'pointerUp');
const up = method('pointerUp', '_tryActionMorph');
const morph = method('_tryActionMorph', '_openExitConfirm');
const action = method('_onActionButton', '_onMenuItem');

ok('canvas-wide swipe state is gone', () => !/\b_swipes\b/.test(code));
ok('the action button starts a deferred gesture instead of firing on pointer down', () =>
  /inRect\(this\._btnHit\)[\s\S]*this\._actionGesture\s*=/.test(down) &&
  !/inRect\(this\._btnHit\)[\s\S]{0,200}this\._onActionButton\(/.test(down),
);
ok('only action-button movement attempts a morph', () =>
  /action\.id\s*===\s*id[\s\S]*this\._tryActionMorph\(\)/.test(move),
);
ok('hold and vertical dominance gate the morph command', () =>
  /held\s*<\s*ACTION_DRAG_HOLD_MS/.test(morph) &&
  /Math\.abs\(dy\)\s*<\s*ACTION_DRAG_MIN_PX/.test(morph) &&
  /ACTION_DRAG_DOMINANCE\s*\*\s*Math\.abs\(dx\)/.test(morph),
);
ok('vertical action drag maps directly to up or down morph input', () =>
  /morphInput\(dy\s*<\s*0\s*\?\s*'up'\s*:\s*'down'\)/.test(morph),
);
ok('release performs a tap only when the gesture did not morph', () =>
  /this\._tryActionMorph\(\)[\s\S]*!action\.morphed[\s\S]*this\._onActionButton\(\)/.test(up),
);
ok('ship-flight action tap opens TAKE OFF confirmation before other interactions', () =>
  /if\s*\(canTakeOff\(\)\)\s*{\s*this\._openExitConfirm\(\);\s*return;/.test(action),
);
ok('pointer release no longer contains direct swipe morph routing', () => !/morphInput\(/.test(up));

console.log(`surface-action-input: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
