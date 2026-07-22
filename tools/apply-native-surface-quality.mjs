import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

function read(path) {
  return readFileSync(path, 'utf8');
}
function write(path, content) {
  writeFileSync(path, content);
}
function replaceOne(content, from, to, label) {
  const first = content.indexOf(from);
  if (first < 0) throw new Error(`missing patch anchor: ${label}`);
  if (content.indexOf(from, first + from.length) >= 0) throw new Error(`duplicate patch anchor: ${label}`);
  return content.slice(0, first) + to + content.slice(first + from.length);
}
function replaceBetween(content, start, end, replacement, label) {
  const a = content.indexOf(start);
  if (a < 0) throw new Error(`missing start anchor: ${label}`);
  const b = content.indexOf(end, a + start.length);
  if (b < 0) throw new Error(`missing end anchor: ${label}`);
  if (content.indexOf(start, a + start.length) >= 0) throw new Error(`duplicate start anchor: ${label}`);
  return content.slice(0, a) + replacement + content.slice(b);
}
function appendOnce(path, marker, text) {
  const content = read(path);
  if (!content.includes(marker)) appendFileSync(path, `\n\n${text.trim()}\n`);
}

// ── renderer ownership ────────────────────────────────────────────────────────
{
  const path = 'src/space/surfaceWorld.js';
  let s = read(path);
  s = replaceOne(
    s,
    "import { stepRing, drawRing, makeRing } from './combatRing.js';",
    "import { stepRing, drawRing, makeRing } from './combatRing.js';\nimport {\n  getGraphicsSettings,\n  subscribeGraphicsSettings,\n  surfaceResolutionScale,\n} from '../game/graphicsSettings.js';",
    'surface graphics import',
  );

  s = replaceOne(
    s,
    `// Present the low-res terrain buffer with interpolation instead of nearest.\n// Costs nothing (the raster is unchanged) and trades blockiness for softness.\n// How far below the horizon the softened band reaches, as a fraction of the\n// distance from the horizon to the bottom of the screen. 0 disables it.\nconst HORIZON_SOFT_FRAC = 0.34;\nconst SMOOTH_TERRAIN =\n  typeof window !== 'undefined' &&\n  window.location &&\n  new URLSearchParams(window.location.search).get('smoothterrain') === '1';`,
    `// Optional far-band interpolation. This is a PLAYER setting, not a hidden\n// quality response: crisp is the default, smooth softens only the distant band.\nconst HORIZON_SOFT_FRAC = 0.34;`,
    'distant terrain flag',
  );

  s = replaceOne(
    s,
    `// Adaptive terrain render-scale (1/RS-res voxel pass, upscaled). Ported from the\n// prototype: pinned at RS_BASE on capable hardware (the tuned look), steps coarser\n// only under SUSTAINED load and returns toward baseline once there's clear\n// headroom. The wide dead band + cooldown keep capable devices at RS_BASE so the\n// look is unchanged there; only a struggling device coarsens.\n// The terrain rasters at 1/RS and upscales. RS_BASE 2 is the tuned look AND the\n// performance floor; \`?rs=N\` overrides it so the cost of turning the\n// pixelation off (RS 1 = full resolution) can be MEASURED rather than argued.\nconst RS_OVERRIDE = (() => {\n  if (typeof window === 'undefined' || !window.location) return 0;\n  const n = parseInt(new URLSearchParams(window.location.search).get('rs') || '', 10);\n  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : 0;\n})();\nconst RS_BASE = RS_OVERRIDE || 2,\n  RS_MAX = 5;\nlet RS = RS_BASE;\nlet dtEMA = 16.7, // smoothed wall-clock frame interval (ms) → detects dropped frames\n  renderEMA = 10, // smoothed render() cost (ms, not vsync-capped) → detects headroom\n  qCooldown = 120; // frames before the quality controller may act (let the EMAs settle)\nlet _lastRenderTime = 0; // wall-clock of the previous renderSurface call (for the dt EMA)`,
    `// Surface resolution is PLAYER-OWNED. RS 1 is native and is the default. No\n// movement, combat load, frame-time spike or device heuristic may rewrite it.\n// Query overrides remain developer tools and deliberately do not persist.\nconst RS_OVERRIDE = (() => {\n  if (typeof window === 'undefined' || !window.location) return 0;\n  const n = parseInt(new URLSearchParams(window.location.search).get('rs') || '', 10);\n  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : 0;\n})();\nconst DISTANT_OVERRIDE = (() => {\n  if (typeof window === 'undefined' || !window.location) return null;\n  const v = new URLSearchParams(window.location.search).get('smoothterrain');\n  return v === '1' ? true : v === '0' ? false : null;\n})();\nlet _surfaceGraphics = getGraphicsSettings();\nlet RS = RS_OVERRIDE || surfaceResolutionScale(_surfaceGraphics.surfaceResolution);\nlet SMOOTH_DISTANT_TERRAIN =\n  DISTANT_OVERRIDE !== null ? DISTANT_OVERRIDE : _surfaceGraphics.distantTerrain === 'smooth';\nlet dtEMA = 16.7, // diagnostics only; never writes visual quality\n  renderEMA = 10; // diagnostics only; never writes visual quality\nlet _lastRenderTime = 0; // wall-clock of the previous renderSurface call (for the dt EMA)\nsubscribeGraphicsSettings((next) => {\n  _surfaceGraphics = next;\n  const nextRS = RS_OVERRIDE || surfaceResolutionScale(next.surfaceResolution);\n  const nextSmooth =\n    DISTANT_OVERRIDE !== null ? DISTANT_OVERRIDE : next.distantTerrain === 'smooth';\n  if (nextRS !== RS) {\n    RS = nextRS;\n    workerInvalidate();\n    if (terBuf && BW > 0 && BH > 0) sizeBuffers(BW, BH);\n  }\n  SMOOTH_DISTANT_TERRAIN = nextSmooth;\n});`,
    'static surface resolution',
  );

  s = replaceOne(
    s,
    `  // adaptive render-scale controller (ported from the prototype's loop tail):\n  // smooth the wall-clock frame interval + the render cost, then coarsen/refine RS.`,
    `  // Frame timing remains observable for the profiler, but it is diagnostic only.\n  // Resolution is changed exclusively by the player settings store.`,
    'render timing ownership',
  );
  s = s.replace(
    '    // so the adaptive terrain render-scale controller is bypassed (RS stays at baseline).',
    '    // so no terrain buffer is presented; the selected resolution remains untouched.',
  );

  const terrainStart = '  // ── THE TERRAIN PRESENT ───────────────────────────────────────────────';
  const terrainEnd = '  const _ptBlit = _pp ? _now() : 0;';
  s = replaceBetween(
    s,
    terrainStart,
    terrainEnd,
    `  // ── THE TERRAIN PRESENT ───────────────────────────────────────────────\n  // Native resolution (RS 1) is the default and the whole terrain frame is\n  // presented 1:1. Lower resolutions are explicit player presets.\n  //\n  // Distant smoothing is a separate presentation choice. CRISP keeps nearest\n  // sampling everywhere. SMOOTH interpolates only the far band; the play area\n  // remains crisp and the terrain sample count is unchanged.\n  const splitY = SMOOTH_DISTANT_TERRAIN\n    ? Math.min(h, Math.max(0, Math.round(HORIZON + (h - HORIZON) * HORIZON_SOFT_FRAC)))\n    : 0;\n  const srcSplit = splitY > 0 ? Math.round((splitY / h) * terBuf.height) : 0;\n  if (srcSplit > 0) {\n    ctx.imageSmoothingEnabled = true;\n    ctx.imageSmoothingQuality = 'high';\n    ctx.drawImage(terBuf, 0, 0, terBuf.width, srcSplit, 0, 0, w, splitY);\n  }\n  ctx.imageSmoothingEnabled = false;\n  ctx.drawImage(\n    terBuf,\n    0,\n    srcSplit,\n    terBuf.width,\n    terBuf.height - srcSplit,\n    0,\n    splitY,\n    w,\n    h - splitY,\n  );\n  ctx.imageSmoothingEnabled = false;\n`,
    'terrain presentation',
  );

  s = replaceOne(
    s,
    `  if (USE_WORKER) {\n    // terrain raster is off-thread, so RS no longer affects the main-thread frame time: the\n    // res-vs-speed governor is moot. Hold the tuned RS_BASE; snap back in one step if a prior\n    // worker-off stretch left RS cranked (toggling the worker on at runtime).\n    if (RS !== RS_BASE) {\n      RS = RS_BASE;\n      sizeBuffers(BW, BH);\n    }\n  } else if (qCooldown > 0) {\n    qCooldown--;\n  } else if (dtEMA > 24 && RS < RS_MAX) {\n    RS++; // sustained <~42fps → coarsen\n    sizeBuffers(BW, BH);\n    qCooldown = 90;\n  } else if (RS > RS_BASE && renderEMA < 7) {\n    RS--; // clear headroom → refine toward baseline\n    sizeBuffers(BW, BH);\n    qCooldown = 90;\n  }`,
    `  // Quality is static until the player changes it. Frame timing never writes RS.`,
    'automatic governor',
  );

  s = replaceOne(
    s,
    `  // reset the adaptive render-scale controller for a fresh landing: baseline RS,\n  // settled EMAs, fresh cooldown so the EMAs settle before it may act.\n  RS = RS_BASE;\n  dtEMA = 16.7;\n  renderEMA = 10;\n  qCooldown = 120;\n  _lastRenderTime = 0;`,
    `  // Re-read the persistent player choice on every landing. This is a reset of\n  // diagnostics and buffers, not a quality decision.\n  _surfaceGraphics = getGraphicsSettings();\n  RS = RS_OVERRIDE || surfaceResolutionScale(_surfaceGraphics.surfaceResolution);\n  SMOOTH_DISTANT_TERRAIN =\n    DISTANT_OVERRIDE !== null ? DISTANT_OVERRIDE : _surfaceGraphics.distantTerrain === 'smooth';\n  dtEMA = 16.7;\n  renderEMA = 10;\n  _lastRenderTime = 0;`,
    'surface entry quality reset',
  );

  s = s.replace(
    'using\n// the dtEMA the quality controller already maintains. Not built yet',
    'using\n// a dedicated frame-budget signal. Not built yet',
  );
  s = s.replace(
    '// RS governor (which is gated on !USE_WORKER) is live again to trade resolution for frame\n// rate where it still needs to.',
    '// player-selected resolution remains fixed while the inline raster runs.',
  );

  for (const [name, re] of [
    ['RS_MAX', /\bRS_MAX\b/],
    ['qCooldown', /\bqCooldown\b/],
    ['RS increment', /\bRS\+\+/],
    ['RS decrement', /\bRS--/],
  ]) {
    if (re.test(s)) throw new Error(`automatic quality residue remains: ${name}`);
  }
  write(path, s);
}

// ── surface scene: make the existing SETTINGS row real ───────────────────────
{
  const path = 'src/space/surfaceScene.js';
  let s = read(path);
  s = replaceOne(
    s,
    `  renderSettingsMenu,\n  renderInventoryDropdown,`,
    `  renderSettingsMenu,\n  renderGraphicsSettings,\n  renderInventoryDropdown,`,
    'graphics HUD import',
  );
  s = replaceOne(
    s,
    `import { generateMorphSpec } from '../morph/morphgen.js';`,
    `import { generateMorphSpec } from '../morph/morphgen.js';\nimport {\n  distantTerrainLabel,\n  getGraphicsSettings,\n  nextDistantTerrain,\n  nextSurfaceResolution,\n  setGraphicsSettings,\n  surfaceResolutionLabel,\n} from '../game/graphicsSettings.js';`,
    'graphics setting import',
  );
  s = replaceOne(
    s,
    `    this._invOpen = false; // inventory dropdown (on-person stash)\n    this._invProg = 0;\n    this._invPending = false; // INVENTORY selected: open after the menu finishes closing`,
    `    this._invOpen = false; // inventory dropdown (on-person stash)\n    this._invProg = 0;\n    this._invPending = false; // INVENTORY selected: open after the menu finishes closing\n    this._graphicsOpen = false; // persistent graphics settings dropdown\n    this._graphicsProg = 0;\n    this._graphicsPending = false; // SETTINGS selected: open after the menu closes\n    this._graphicsItems = null;`,
    'graphics scene state',
  );
  s = replaceOne(
    s,
    `    this._invOpen = false;\n    this._invProg = 0;\n    this._invPending = false;`,
    `    this._invOpen = false;\n    this._invProg = 0;\n    this._invPending = false;\n    this._graphicsOpen = false;\n    this._graphicsProg = 0;\n    this._graphicsPending = false;\n    this._graphicsItems = null;`,
    'graphics entry reset',
  );
  s = replaceOne(
    s,
    `    if (this._invPending && this._menuProg <= 0.001) {\n      this._invOpen = true;\n      this._invPending = false;\n    }\n    const itgt = this._invOpen ? 1 : 0;\n    this._invProg += (itgt - this._invProg) * Math.min(1, dts * 12);\n    if (Math.abs(itgt - this._invProg) < 0.01) this._invProg = itgt;`,
    `    if (this._invPending && this._menuProg <= 0.001) {\n      this._invOpen = true;\n      this._invPending = false;\n    }\n    if (this._graphicsPending && this._menuProg <= 0.001) {\n      this._graphicsOpen = true;\n      this._graphicsPending = false;\n    }\n    const itgt = this._invOpen ? 1 : 0;\n    this._invProg += (itgt - this._invProg) * Math.min(1, dts * 12);\n    if (Math.abs(itgt - this._invProg) < 0.01) this._invProg = itgt;\n    const gtgt = this._graphicsOpen ? 1 : 0;\n    this._graphicsProg += (gtgt - this._graphicsProg) * Math.min(1, dts * 12);\n    if (Math.abs(gtgt - this._graphicsProg) < 0.01) this._graphicsProg = gtgt;`,
    'graphics panel animation',
  );
  s = replaceOne(
    s,
    `    if (this._invOpen) {\n      // the inventory dropdown is read-only; any tap dismisses it`,
    `    if (this._graphicsOpen) {\n      const hit = (this._graphicsItems || []).find(\n        (it) => bx >= it.x && bx <= it.x + it.w && by >= it.y && by <= it.y + it.h,\n      );\n      if (hit) {\n        const current = getGraphicsSettings();\n        if (hit.id === 'resolution')\n          setGraphicsSettings({\n            surfaceResolution: nextSurfaceResolution(current.surfaceResolution),\n          });\n        else if (hit.id === 'distant')\n          setGraphicsSettings({ distantTerrain: nextDistantTerrain(current.distantTerrain) });\n        playUiTap();\n      } else {\n        this._graphicsOpen = false;\n        playUiClose();\n      }\n      this._hudClaimed.add(id);\n      return;\n    }\n    if (this._invOpen) {\n      // the inventory dropdown is read-only; any tap dismisses it`,
    'graphics pointer routing',
  );
  s = replaceOne(
    s,
    `      this._invPending = false; // reopening the menu cancels a deferred inventory open`,
    `      this._invPending = false; // reopening the menu cancels deferred dropdowns\n      this._graphicsPending = false;`,
    'bar cancels graphics pending',
  );
  s = replaceOne(
    s,
    `    if (this._invProg > 0.001) {\n      renderInventoryDropdown(ctx, W, H, cfg, {`,
    `    if (this._graphicsProg > 0.001) {\n      const graphics = getGraphicsSettings();\n      const res = renderGraphicsSettings(ctx, W, H, cfg, {\n        progress: this._graphicsProg,\n        resolution: surfaceResolutionLabel(graphics.surfaceResolution),\n        distant: distantTerrainLabel(graphics.distantTerrain),\n      });\n      this._graphicsItems = res ? res.items : null;\n    } else {\n      this._graphicsItems = null;\n    }\n    if (this._invProg > 0.001) {\n      renderInventoryDropdown(ctx, W, H, cfg, {`,
    'graphics panel render',
  );
  s = replaceOne(
    s,
    `  // settings rows — INVENTORY opens the on-person inventory dropdown; SETTINGS + EXIT GAME are deferred stubs.\n  _onMenuItem(id) {\n    // defer the open until the menu has animated closed (see update)\n    if (id === 'inventory') this._invPending = true;\n  }`,
    `  // Top-bar rows. Dropdowns open only after the menu has animated closed, so\n  // panels never overlap and the selected setting applies immediately.\n  _onMenuItem(id) {\n    if (id === 'inventory') {\n      this._graphicsPending = false;\n      this._invPending = true;\n    } else if (id === 'settings') {\n      this._invPending = false;\n      this._graphicsPending = true;\n    }\n  }`,
    'settings menu action',
  );
  write(path, s);
}

// ── shared HUD graphics dropdown ──────────────────────────────────────────────
{
  const path = 'src/ui/surfaceHud.js';
  let s = read(path);
  s = replaceOne(
    s,
    `  { id: 'settings', label: 'SETTINGS', deferred: true },`,
    `  { id: 'settings', label: 'SETTINGS' },`,
    'activate settings row',
  );
  const anchor = `/**\n * Inventory dropdown — the on-person stash in the SAME top-bar dropdown as the`;
  const panel = `/**\n * Graphics settings dropdown. Quality is explicit and persistent: tapping a row\n * cycles its value, while tapping outside closes the panel. The caller owns state.\n *\n * @param {{ progress?: number, resolution?: string, distant?: string }} opts\n */\nexport function renderGraphicsSettings(ctx, W, H, cfg, opts = {}) {\n  const prog = opts.progress != null ? opts.progress : 1;\n  if (prog <= 0.001) return null;\n  const P = PALETTE;\n  const ts = cfg.labelScale || 1;\n  const cap = GLYPH_H * ts;\n  const pad = Math.max(8, Math.round(cfg.topPad || 14));\n  const aw = Math.max(1, cfg.accentW || 1.5);\n  const glow = cfg.glow != null ? cfg.glow : 1;\n  const trk = 2;\n  const eased = menuSmooth(menuClamp01(prog));\n  const rad = 9;\n  const fl = Math.max(18, Math.round(cap * 2.0));\n  const x0 = pad;\n  const w = W - pad * 2;\n  const topY = pad + fl;\n  const rows = [\n    { id: 'resolution', label: 'SURFACE RESOLUTION', value: opts.resolution || 'NATIVE' },\n    { id: 'distant', label: 'DISTANT TERRAIN', value: opts.distant || 'CRISP' },\n  ];\n  const rowH = Math.max(28, Math.round(cap * 2.7));\n  const fieldPadY = Math.round(cap * 0.5);\n  const fieldMargin = Math.round(cap * 0.7);\n  const fieldMarginX = Math.round(cap * 1.0);\n  const noteH = Math.max(18, Math.round(cap * 1.5));\n  const fieldH = rowH * rows.length + fieldPadY * 2 + noteH;\n  const dropH = fieldMargin * 2 + fieldH;\n  const botFull = topY + dropH;\n  const fieldX = x0 + fieldMarginX;\n  const fieldW = w - fieldMarginX * 2;\n  const fieldY = topY + fieldMargin;\n  const panelBot = Math.round(topY + (botFull - topY) * eased);\n  const items = [];\n\n  ctx.save();\n  ctx.lineJoin = 'round';\n  ctx.lineCap = 'round';\n  ctx.save();\n  roundBottomRect(ctx, x0, topY, w, panelBot - topY, rad);\n  ctx.clip();\n  ctx.translate(0, panelBot - botFull);\n  const fg = ctx.createLinearGradient(0, fieldY, 0, fieldY + fieldH);\n  fg.addColorStop(0, P.panelTop);\n  fg.addColorStop(1, P.panelBot);\n  ctx.globalAlpha = eased * 0.72;\n  ctx.fillStyle = MENU_VOID;\n  ctx.fillRect(fieldX, fieldY, fieldW, fieldH);\n  ctx.globalAlpha = eased * 0.6;\n  ctx.fillStyle = fg;\n  ctx.fillRect(fieldX, fieldY, fieldW, fieldH);\n  ctx.globalAlpha = eased;\n  ctx.strokeStyle = P.edgeDim;\n  ctx.lineWidth = 1;\n  ctx.strokeRect(fieldX + 0.5, fieldY + 0.5, fieldW - 1, fieldH - 1);\n\n  const padX = Math.round(cap * 1.0);\n  let y0 = fieldY + fieldPadY;\n  for (let i = 0; i < rows.length; i++) {\n    const row = rows[i];\n    const cy = Math.round(y0 + rowH / 2);\n    const ty = cy - Math.round(cap / 2);\n    drawText(ctx, row.label, fieldX + padX, ty, {\n      scale: ts,\n      color: P.labelActive,\n      align: 'left',\n      baseline: 'top',\n      tracking: trk,\n    });\n    drawText(ctx, row.value, fieldX + fieldW - padX, ty, {\n      scale: ts,\n      color: P.accentBright,\n      align: 'right',\n      baseline: 'top',\n      tracking: trk,\n    });\n    ctx.strokeStyle = P.divider;\n    ctx.globalAlpha = eased * 0.4;\n    ctx.beginPath();\n    ctx.moveTo(fieldX + padX, y0 + rowH + 0.5);\n    ctx.lineTo(fieldX + fieldW - padX, y0 + rowH + 0.5);\n    ctx.stroke();\n    ctx.globalAlpha = eased;\n    items.push({ id: row.id, x: fieldX, y: y0, w: fieldW, h: rowH });\n    y0 += rowH;\n  }\n  drawText(ctx, 'TAP A ROW TO CHANGE', fieldX + fieldW / 2, y0 + Math.round(noteH * 0.35), {\n    scale: ts,\n    color: P.edgeDim,\n    align: 'center',\n    baseline: 'top',\n    tracking: 1,\n  });\n  ctx.restore();\n\n  const botEdge = () => {\n    ctx.beginPath();\n    ctx.moveTo(x0, panelBot - rad);\n    ctx.arcTo(x0, panelBot, x0 + rad, panelBot, rad);\n    ctx.lineTo(x0 + w - rad, panelBot);\n    ctx.arcTo(x0 + w, panelBot, x0 + w, panelBot - rad, rad);\n  };\n  if (glow > 0) {\n    ctx.strokeStyle = P.accent;\n    ctx.globalAlpha = eased * 0.14 * glow;\n    ctx.lineWidth = 7;\n    botEdge();\n    ctx.stroke();\n    ctx.globalAlpha = eased * 0.24 * glow;\n    ctx.lineWidth = 3;\n    botEdge();\n    ctx.stroke();\n  }\n  ctx.globalAlpha = eased;\n  ctx.strokeStyle = P.edge;\n  ctx.lineWidth = aw;\n  botEdge();\n  ctx.stroke();\n  ctx.strokeStyle = P.edgeDim;\n  ctx.lineWidth = 1;\n  ctx.beginPath();\n  ctx.moveTo(x0 + 0.5, topY);\n  ctx.lineTo(x0 + 0.5, panelBot - rad);\n  ctx.moveTo(x0 + w - 0.5, topY);\n  ctx.lineTo(x0 + w - 0.5, panelBot - rad);\n  ctx.stroke();\n  ctx.globalAlpha = 1;\n  ctx.restore();\n  return { x: x0, y: topY, w, h: panelBot - topY, items };\n}\n\n`;
  s = replaceOne(s, anchor, panel + anchor, 'graphics HUD panel');
  write(path, s);
}

// ── Bible: supersede the old automatic-quality ownership ─────────────────────
appendOnce(
  'docs/bible/02-Roadmap/Renderer Performance Arc.md',
  '## 2026-07-22: quality belongs to the player',
  `## 2026-07-22: quality belongs to the player\n\nThe adaptive render-scale governor is removed. Surface resolution no longer changes because the player moves, combat becomes expensive, or a frame-time EMA crosses a threshold. The default is **Native (RS 1)**. **Classic (RS 2)**, **Performance (RS 3)**, and **Low (RS 4)** are explicit persistent in-game presets.\n\nDistant-terrain presentation is independent: **Crisp** is the default; **Smooth** interpolates only the far band. Perspective-aware march spacing remains because flattening it previously added about 50% raster cost without changing measured far- or mid-band output. Frame timing remains observable, but it has no authority over image quality.`,
);
appendOnce(
  'docs/bible/03-Systems/Surface Loop.md',
  '## Surface graphics quality (LOCKED 2026-07-22)',
  `## Surface graphics quality (LOCKED 2026-07-22)\n\nThe surface renders at the player's selected static resolution for the entire session. **Native (RS 1)** is the default. Movement, flight, combat, explosions, and low frame rate never reduce resolution automatically. The top-bar **SETTINGS** row opens the persistent graphics panel and changes take effect immediately.\n\nResolution presets are Native (1), Classic (2), Performance (3), and Low (4). Distant Terrain is a separate Crisp/Smooth presentation choice; Crisp is default. The perspective march LOD is retained because it maps sampling to output pixels and removing it was measured to cost substantially more without adding visible distant detail.`,
);
appendOnce(
  'docs/bible/02-Roadmap/Resolution Coherence Arc.md',
  '## 2026-07-22 follow-up: static native surface quality',
  `## 2026-07-22 follow-up: static native surface quality\n\nThis does not revive the reverted world-resolution-sprite experiment. It changes quality ownership instead: the terrain now defaults to native RS 1, the automatic resolution governor is gone, and any lower resolution or distant smoothing is an explicit persistent player setting. Sprites keep their existing render path.`,
);

console.log('native surface quality patch applied');
