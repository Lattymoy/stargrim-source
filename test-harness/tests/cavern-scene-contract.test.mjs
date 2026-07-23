// THE SCENE'S CONTRACT WITH ITS PARTS.
//
// CavernScene composes seven modules and calls into them by name. When the mouth moved out of
// the overlay and into the march, `drawOpenings` was deleted -- and the scene went on calling
// it. Nothing caught that: the frame oracle drives the PROTOTYPE, and the scene's own smoke
// test needs a browser, so it does not run in test:fast. The scene was broken in main for a
// commit and only turned up when the smoke test was next run by hand.
//
// So this checks the join statically, with no browser: every `x.method(` the scene calls on a
// collaborator must actually be defined on the factory that builds it. It is a shape test,
// not a behaviour test, and that is the point -- it costs nothing and it catches the exact
// class of break that a renaming or a removal causes on the other side of a seam.
import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => stripCode(readFileSync(join(root, p), 'utf8'));

let pass = 0,
  fail = 0;
function assert(ok, what, got) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL:', what, got !== undefined ? '-- ' + got : '');
  }
}

const scene = read('src/dungeon/cavernScene.js');

// the local name the scene gives each collaborator -> the module that builds it
const PARTS = {
  field: 'src/dungeon/cavernField.js',
  surface: 'src/dungeon/cavernSurface.js',
  terrain: 'src/dungeon/cavernTerrain.js',
  overlay: 'src/dungeon/cavernOverlay.js',
  bodies: 'src/dungeon/cavernBodies.js',
  morph: 'src/dungeon/cavernPlayer.js',
  sim: 'src/dungeon/cavernSim.js',
};

// what a factory module defines: `name(args) {`, `name: value`, `name,` in its returned
// object, or `X.name = ...` assigned onto it afterwards.
function membersOf(src) {
  const out = new Set();
  for (const m of src.matchAll(/^\s{2,6}([A-Za-z_$][\w$]*)\s*\(/gm)) out.add(m[1]);
  for (const m of src.matchAll(/^\s{2,6}([A-Za-z_$][\w$]*)\s*:/gm)) out.add(m[1]);
  for (const m of src.matchAll(/^\s{2,6}(?:get|set)\s+([A-Za-z_$][\w$]*)\s*\(/gm)) out.add(m[1]);
  for (const m of src.matchAll(/\b[A-Z]\.([A-Za-z_$][\w$]*)\s*=/g)) out.add(m[1]);
  for (const m of src.matchAll(/^\s{2,6}([A-Za-z_$][\w$]*),\s*$/gm)) out.add(m[1]);
  return out;
}

let checked = 0;
for (const [local, path] of Object.entries(PARTS)) {
  const members = membersOf(read(path));
  assert(members.size > 0, `contract: ${path} exposes something`, String(members.size));
  // every method the scene calls on this part, and every field it assigns
  const calls = new Set(
    [...scene.matchAll(new RegExp(`\\b${local}\\.([A-Za-z_$][\\w$]*)\\s*\\(`, 'g'))].map(
      (m) => m[1],
    ),
  );
  const sets = new Set(
    [...scene.matchAll(new RegExp(`\\b${local}\\.([A-Za-z_$][\\w$]*)\\s*=[^=]`, 'g'))].map(
      (m) => m[1],
    ),
  );
  for (const c of calls) {
    checked++;
    assert(members.has(c), `contract: ${local}.${c}() exists on ${path}`);
  }
  for (const f of sets) {
    checked++;
    assert(members.has(f), `contract: ${local}.${f} is a field of ${path}`);
  }
}

assert(checked > 20, 'contract: the scene actually wires its parts', `${checked} joins checked`);

// ── THE HUD IS THE SURFACE'S, NOT A LOOKALIKE ──
// Mac asked for the same HUD, which means the same MODULE -- a second implementation that
// happens to look similar is exactly what "1 to 1" has meant every other time this session,
// and it drifts the first time either side is touched.
{
  const hud = read('src/ui/surfaceHud.js');
  const surf = read('src/space/surfaceScene.js');
  for (const fn of [
    'renderSurfaceTopBar',
    'renderFloatingStick',
    'renderActionButton',
    'renderGraphicsSettings',
  ]) {
    assert(new RegExp(`export function ${fn}`).test(hud), `hud: ${fn} is the shared module's`);
    assert(new RegExp(`\\b${fn}\\b`).test(scene), `hud: the cavern calls ${fn}`);
    assert(new RegExp(`\\b${fn}\\b`).test(surf), `hud: and so does the surface`);
  }
  assert(/from '\.\.\/ui\/surfaceHud\.js'/.test(scene), 'hud: imported, not reimplemented');
  assert(/SURFACE_HUD_CFG/.test(scene), 'hud: on the surface config, so sizes cannot diverge');
  // the button must get the tap before the joystick, which claims the whole canvas
  const pd = scene.slice(scene.indexOf('pointerDown('), scene.indexOf('pointerMove('));
  assert(/_btnHit/.test(pd), 'hud: the action button gets first refusal on a pointer');
  assert(
    pd.indexOf('_btnHit') < pd.indexOf('this._touchId = id'),
    'hud: BEFORE the joystick claims it -- otherwise the button is just more joystick',
  );
}

// ── THE TOP BAR'S DROPDOWNS ──
// A cavern had no menus at all: no settings, no way to see what you were carrying, no way to
// leave the game from underground. They are the surface's own modules, on its own eases and
// its own tap order -- an open inventory closes on any tap, an open menu selects a row or
// closes, the bar opens the menu, and only then does the action button see the pointer.
{
  for (const fn of ['renderSettingsMenu', 'renderGraphicsSettings', 'renderInventoryDropdown']) {
    assert(new RegExp(`\\b${fn}\\b`).test(scene), `menus: the cavern draws ${fn}`);
    assert(
      new RegExp(`\\b${fn}\\b`).test(read('src/ui/surfaceHud.js')),
      `menus: from the shared HUD`,
    );
  }
  const pd = scene.slice(scene.indexOf('pointerDown('), scene.indexOf('pointerMove('));
  assert(pd.length > 200, 'menus: the pointer router is where the test thinks it is');
  const iGraphics = pd.indexOf('_graphicsOpen'),
    iInv = pd.indexOf('_invOpen'),
    iMenu = pd.indexOf('_menuOpen'),
    iBar = pd.indexOf('_barHit'),
    iBtn = pd.indexOf('_btnHit'),
    iJoy = pd.indexOf('this._touchId = id');
  assert(
    iGraphics >= 0 && iInv >= 0 && iMenu >= 0 && iBar >= 0,
    'menus: all shared panels are routed',
  );
  assert(
    iGraphics < iInv && iInv < iMenu && iMenu < iBar && iBar < iBtn && iBtn < iJoy,
    'menus: in the surface order -- graphics, inventory, menu, bar, button, joystick',
  );
  assert(/_invPending/.test(scene), 'menus: INVENTORY defers until the menu has closed');
  assert(/_graphicsPending/.test(scene), 'menus: SETTINGS defers until the menu has closed');
  assert(/setGraphicsSettings/.test(scene), 'menus: SETTINGS writes the persistent store');
}

// and the runtime holds it: a scene nothing registers is dead however well it renders
const runtime = read('src/game/startRuntime.js');
assert(
  /new CavernScene\(\)/.test(runtime) && /cavernScene\.js/.test(runtime),
  'contract: the runtime registers CavernScene',
);

console.log(`\ncavern-scene-contract: ${pass} passed, ${fail} failed  (${checked} joins)`);
if (fail) process.exit(1);
