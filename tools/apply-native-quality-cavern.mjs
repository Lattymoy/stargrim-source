import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');
const write = (path, content) => writeFileSync(path, content);

function replaceOne(content, from, to, label) {
  const first = content.indexOf(from);
  if (first < 0) throw new Error(`missing patch anchor: ${label}`);
  if (content.indexOf(from, first + from.length) >= 0)
    throw new Error(`duplicate patch anchor: ${label}`);
  return content.slice(0, first) + to + content.slice(first + from.length);
}

{
  const path = 'src/space/surfaceScene.js';
  let s = read(path);
  s = replaceOne(
    s,
    `    // when a selection has queued the inventory, tuck the menu away fast so the\n    // dropdown follows promptly -- no dead pause between the two\n    const menuRate = this._invPending ? dts * 24 : dts * 12;`,
    `    // When a selection has queued either child panel, tuck the menu away fast so\n    // the dropdown follows promptly -- no dead pause between the two.\n    const menuRate = this._invPending || this._graphicsPending ? dts * 24 : dts * 12;`,
    'surface child-panel close rate',
  );
  write(path, s);
}

{
  const path = 'src/dungeon/cavernScene.js';
  let s = read(path);

  s = replaceOne(
    s,
    `  renderSettingsMenu,\n  renderInventoryDropdown,`,
    `  renderSettingsMenu,\n  renderGraphicsSettings,\n  renderInventoryDropdown,`,
    'cavern graphics HUD import',
  );
  s = replaceOne(
    s,
    `import { GREATSWORD_COMBO, comboAnim, ENEMY_R } from '../space/combatCore.js';`,
    `import { GREATSWORD_COMBO, comboAnim, ENEMY_R } from '../space/combatCore.js';\nimport {\n  distantTerrainLabel,\n  getGraphicsSettings,\n  nextDistantTerrain,\n  nextSurfaceResolution,\n  setGraphicsSettings,\n  surfaceResolutionLabel,\n} from '../game/graphicsSettings.js';`,
    'cavern graphics setting import',
  );
  s = replaceOne(
    s,
    `    this._invOpen = false;\n    this._invProg = 0;\n    this._invPending = false;\n    this._caveMouth = null;`,
    `    this._invOpen = false;\n    this._invProg = 0;\n    this._invPending = false;\n    this._graphicsOpen = false;\n    this._graphicsProg = 0;\n    this._graphicsPending = false;\n    this._graphicsItems = null;\n    this._caveMouth = null;`,
    'cavern graphics state',
  );
  s = replaceOne(
    s,
    `    this._ctx = ctx;\n    this._game = game;\n    this._climbing = false;`,
    `    this._ctx = ctx;\n    this._game = game;\n    this._climbing = false;\n    this._menuOpen = false;\n    this._menuProg = 0;\n    this._menuItems = null;\n    this._invOpen = false;\n    this._invProg = 0;\n    this._invPending = false;\n    this._graphicsOpen = false;\n    this._graphicsProg = 0;\n    this._graphicsPending = false;\n    this._graphicsItems = null;`,
    'cavern entry dropdown reset',
  );
  s = replaceOne(
    s,
    `    // the dropdowns' eases, the surface's rates exactly: the menu tucks away FAST when a\n    // selection has queued the inventory, so the two never render over each other\n    const target = this._menuOpen ? 1 : 0;\n    const menuRate = this._invPending ? s * 24 : s * 12;\n    this._menuProg += (target - this._menuProg) * Math.min(1, menuRate);\n    if (Math.abs(target - this._menuProg) < 0.01) this._menuProg = target;\n    if (this._invPending && this._menuProg <= 0.001) {\n      this._invOpen = true;\n      this._invPending = false;\n    }\n    const itgt = this._invOpen ? 1 : 0;\n    this._invProg += (itgt - this._invProg) * Math.min(1, s * 12);\n    if (Math.abs(itgt - this._invProg) < 0.01) this._invProg = itgt;`,
    `    // The shared top-bar panels use the surface's rates and never overlap.\n    const target = this._menuOpen ? 1 : 0;\n    const menuRate = this._invPending || this._graphicsPending ? s * 24 : s * 12;\n    this._menuProg += (target - this._menuProg) * Math.min(1, menuRate);\n    if (Math.abs(target - this._menuProg) < 0.01) this._menuProg = target;\n    if (this._invPending && this._menuProg <= 0.001) {\n      this._invOpen = true;\n      this._invPending = false;\n    }\n    if (this._graphicsPending && this._menuProg <= 0.001) {\n      this._graphicsOpen = true;\n      this._graphicsPending = false;\n    }\n    const itgt = this._invOpen ? 1 : 0;\n    this._invProg += (itgt - this._invProg) * Math.min(1, s * 12);\n    if (Math.abs(itgt - this._invProg) < 0.01) this._invProg = itgt;\n    const gtgt = this._graphicsOpen ? 1 : 0;\n    this._graphicsProg += (gtgt - this._graphicsProg) * Math.min(1, s * 12);\n    if (Math.abs(gtgt - this._graphicsProg) < 0.01) this._graphicsProg = gtgt;`,
    'cavern dropdown animation',
  );
  s = replaceOne(
    s,
    `    if (this._invProg > 0.001) {\n      renderInventoryDropdown(ctx, W, H, cfg, {`,
    `    if (this._graphicsProg > 0.001) {\n      const graphics = getGraphicsSettings();\n      const res = renderGraphicsSettings(ctx, W, H, cfg, {\n        progress: this._graphicsProg,\n        resolution: surfaceResolutionLabel(graphics.surfaceResolution),\n        distant: distantTerrainLabel(graphics.distantTerrain),\n      });\n      this._graphicsItems = res ? res.items : null;\n    } else {\n      this._graphicsItems = null;\n    }\n    if (this._invProg > 0.001) {\n      renderInventoryDropdown(ctx, W, H, cfg, {`,
    'cavern graphics render',
  );
  s = replaceOne(
    s,
    `  /** a menu row was chosen: INVENTORY defers until the menu has closed, as on the surface */\n  _onMenuItem(id) {\n    if (id === 'inventory') this._invPending = true;\n  }`,
    `  /** A shared menu row was chosen; child panels wait for the menu to close. */\n  _onMenuItem(id) {\n    if (id === 'inventory') {\n      this._graphicsPending = false;\n      this._invPending = true;\n    } else if (id === 'settings') {\n      this._invPending = false;\n      this._graphicsPending = true;\n    }\n  }`,
    'cavern settings action',
  );
  s = replaceOne(
    s,
    `    // THE DROPDOWNS GET THE TAP FIRST, in the surface's own order: an open inventory closes\n    // on any tap; an open menu selects a row or closes; the top bar opens the menu. Only then\n    // does the action button, and only then the joystick.\n    if (this._invOpen) {`,
    `    // THE DROPDOWNS GET THE TAP FIRST, in the surface's own order: an open child panel\n    // owns the tap; an open menu selects a row or closes; the top bar opens the menu. Only\n    // then does the action button, and only then the joystick.\n    if (this._graphicsOpen) {\n      const row = (this._graphicsItems || []).find(\n        (it) => bx >= it.x && bx <= it.x + it.w && by >= it.y && by <= it.y + it.h,\n      );\n      if (row) {\n        const current = getGraphicsSettings();\n        if (row.id === 'resolution')\n          setGraphicsSettings({\n            surfaceResolution: nextSurfaceResolution(current.surfaceResolution),\n          });\n        else if (row.id === 'distant')\n          setGraphicsSettings({ distantTerrain: nextDistantTerrain(current.distantTerrain) });\n        playUiTap();\n      } else {\n        this._graphicsOpen = false;\n        playUiClose();\n      }\n      this._hudTouch = id;\n      return;\n    }\n    if (this._invOpen) {`,
    'cavern graphics pointer routing',
  );
  s = replaceOne(
    s,
    `      this._invPending = false; // reopening the menu cancels a deferred inventory open`,
    `      this._invPending = false; // reopening the menu cancels deferred child panels\n      this._graphicsPending = false;`,
    'cavern bar cancellation',
  );

  write(path, s);
}

{
  const path = 'test-harness/tests/cavern-scene-contract.test.mjs';
  let s = read(path);
  s = replaceOne(
    s,
    `  for (const fn of ['renderSurfaceTopBar', 'renderFloatingStick', 'renderActionButton']) {`,
    `  for (const fn of [\n    'renderSurfaceTopBar',\n    'renderFloatingStick',\n    'renderActionButton',\n    'renderGraphicsSettings',\n  ]) {`,
    'shared cavern graphics HUD contract',
  );
  s = replaceOne(
    s,
    `  for (const fn of ['renderSettingsMenu', 'renderInventoryDropdown']) {`,
    `  for (const fn of ['renderSettingsMenu', 'renderGraphicsSettings', 'renderInventoryDropdown']) {`,
    'cavern menu module contract',
  );
  s = replaceOne(
    s,
    `  const iInv = pd.indexOf('_invOpen'),\n    iMenu = pd.indexOf('_menuOpen'),\n    iBar = pd.indexOf('_barHit'),\n    iBtn = pd.indexOf('_btnHit'),\n    iJoy = pd.indexOf('this._touchId = id');\n  assert(iInv >= 0 && iMenu >= 0 && iBar >= 0, 'menus: all three are routed');\n  assert(\n    iInv < iMenu && iMenu < iBar && iBar < iBtn && iBtn < iJoy,\n    'menus: in the surface order -- inventory, menu, bar, button, joystick',\n  );\n  assert(/_invPending/.test(scene), 'menus: INVENTORY defers until the menu has closed');`,
    `  const iGraphics = pd.indexOf('_graphicsOpen'),\n    iInv = pd.indexOf('_invOpen'),\n    iMenu = pd.indexOf('_menuOpen'),\n    iBar = pd.indexOf('_barHit'),\n    iBtn = pd.indexOf('_btnHit'),\n    iJoy = pd.indexOf('this._touchId = id');\n  assert(\n    iGraphics >= 0 && iInv >= 0 && iMenu >= 0 && iBar >= 0,\n    'menus: all shared panels are routed',\n  );\n  assert(\n    iGraphics < iInv && iInv < iMenu && iMenu < iBar && iBar < iBtn && iBtn < iJoy,\n    'menus: in the surface order -- graphics, inventory, menu, bar, button, joystick',\n  );\n  assert(/_invPending/.test(scene), 'menus: INVENTORY defers until the menu has closed');\n  assert(/_graphicsPending/.test(scene), 'menus: SETTINGS defers until the menu has closed');\n  assert(/setGraphicsSettings/.test(scene), 'menus: SETTINGS writes the persistent store');`,
    'cavern pointer order contract',
  );
  write(path, s);
}

{
  const path = 'test-harness/tests/surface-quality-contract.test.mjs';
  let s = read(path);
  s = replaceOne(
    s,
    `const scene = read('src/space/surfaceScene.js');\nconst hud = read('src/ui/surfaceHud.js');`,
    `const scene = read('src/space/surfaceScene.js');\nconst cavern = read('src/dungeon/cavernScene.js');\nconst hud = read('src/ui/surfaceHud.js');`,
    'quality contract cavern source',
  );
  s = replaceOne(
    s,
    `assert(/setGraphicsSettings/.test(scene), 'graphics taps write the persistent store');`,
    `assert(/setGraphicsSettings/.test(scene), 'surface graphics taps write the persistent store');\nassert(/renderGraphicsSettings/.test(cavern), 'cavern uses the same graphics panel');\nassert(/setGraphicsSettings/.test(cavern), 'cavern graphics taps write the persistent store');`,
    'quality contract shared settings',
  );
  write(path, s);
}

console.log('native quality cavern integration applied');
