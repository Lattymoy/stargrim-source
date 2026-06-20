/**
 * Cargo panel — the slot inventory that opens from the cockpit HUD's CARGO bay.
 *
 * Uses the shared console shell (console-panel.js) for the chrome — a full-screen
 * panel growing up from the bar edge, header (CARGO + slot count), lit edge +
 * brackets. Content: two LARGE equipped slots pinned at the top (MORPH + WEAPON)
 * and a uniform grid of EQUAL slots below that PANS VERTICALLY. Every item is one
 * slot (no footprints); empties read as open slots.
 *
 * Tapping a filled slot (cargoHitTest) opens an item-detail card (renderItemDetail)
 * with a description + kind-appropriate stats. All detail content is STUBBED —
 * UI scaffolding, not the real item/combat systems.
 */

import { PALETTE } from './cockpitHud.js';
import { drawText, measureText, GLYPH_H } from './pixelText.js';
import {
  clamp01,
  smooth,
  amber,
  amberB,
  bracket,
  consoleLayout,
  beginConsolePanel,
  endConsolePanel,
} from './consolePanel.js';

// kind → amber intensity (same hue, different presence)
const KIND_TIER = {
  weapon: 1,
  melee: 1,
  suit: 0.82,
  backpack: 0.82,
  ammo: 0.6,
  consumable: 0.6,
  material: 0.46,
  warpcore: 0.9,
  glint: 0.95,
};
const KIND_LABEL = {
  weapon: 'WEAPON',
  melee: 'MELEE',
  suit: 'SUIT',
  backpack: 'PACK',
  ammo: 'AMMO',
  consumable: 'CONSUMABLE',
  material: 'MATERIAL',
  morph: 'MORPH',
  warpcore: 'WARP CORE',
  glint: 'GLINT',
};
// stub flavour copy (placeholder — real descriptions come later)
const STUB_DESC = {
  weapon: 'Kinetic firearm rated for vacuum and pressure extremes. Field-stripped in seconds.',
  melee: 'Close-quarters blade. Silent, dependable, never short of charge.',
  suit: 'Sealed exo-layer regulating against vacuum, radiation and thermal load.',
  backpack: 'Load-bearing rig that expands your field carry capacity.',
  ammo: 'Munitions feed for compatible weapons. Pulled from the magazine on reload.',
  consumable: 'Single-use field item with an immediate effect when applied.',
  material: 'Salvage stock — traded at outposts or refined into components.',
  warpcore: 'Charged singularity cell. Folds space between linked systems; one core per jump.',
  glint:
    'Refined stellar glint -- the galaxy-wide salvage standard, prised from anything that falls.',
  morph: 'Combat chassis defining your frame, armour and gait in the field.',
};
const STAT_LABELS = {
  damage: 'DAMAGE',
  fireRate: 'FIRE RATE',
  range: 'RANGE',
  magSize: 'MAGAZINE',
  swingSpeed: 'SWING SPEED',
  effect: 'EFFECT',
  envRating: 'ENV RATING',
  defense: 'DEFENSE',
  value: 'VALUE',
  stack: 'STACK',
};

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Greedy word-wrap into lines that fit maxW at a given scale.
function wrapText(text, scale, tracking, maxW) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const word of words) {
    const test = cur ? cur + ' ' + word : word;
    if (measureText(test, { scale, tracking }).w <= maxW) cur = test;
    else {
      if (cur) lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ── stub item-detail subjects ───────────────────────────────────────────────
function statsOf(item) {
  const keys = [
    'damage',
    'fireRate',
    'range',
    'magSize',
    'swingSpeed',
    'effect',
    'envRating',
    'defense',
    'value',
    'stack',
  ];
  const out = [];
  for (const k of keys) {
    let v = item[k];
    if (v == null) continue;
    if (k === 'stack' && v <= 1) continue;
    if (typeof v === 'string') v = v.toUpperCase();
    out.push([STAT_LABELS[k], String(v)]);
  }
  return out;
}
function subjectFromItem(item) {
  return {
    title: item.name.toUpperCase(),
    kind: KIND_LABEL[item.kind] || 'ITEM',
    tier: KIND_TIER[item.kind] != null ? KIND_TIER[item.kind] : 0.7,
    desc: STUB_DESC[item.kind] || 'Field item.',
    stats: statsOf(item),
  };
}
function morphSubject(inv) {
  const m = inv.morph || {};
  const d = m.detail || {};
  return {
    title: (m.name || 'MORPH').toUpperCase(),
    kind: 'MORPH',
    tier: 1,
    desc: d.desc || STUB_DESC.morph,
    stats: d.stats || [],
  };
}
function weaponSubject(inv) {
  const wpn = inv.weapon || {};
  if (wpn.item) return subjectFromItem(wpn.item);
  return {
    title: (wpn.name || 'WEAPON').toUpperCase(),
    kind: 'WEAPON',
    tier: 1,
    desc: STUB_DESC.weapon,
    stats: wpn.stats || [],
  };
}

// One inventory slot (square): empty frame, or a filled item cell with name +
// stack badge.
function drawSlot(ctx, x, y, s, entry, glow, maxLabel) {
  ctx.fillStyle = amber(0.025);
  ctx.fillRect(x + 1.5, y + 1.5, s - 3, s - 3);
  ctx.strokeStyle = amber(0.15);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 1.5, y + 1.5, s - 3, s - 3);
  if (!entry) return;

  const it = entry.item;
  const tier = KIND_TIER[it.kind] != null ? KIND_TIER[it.kind] : 0.7;

  const ig = ctx.createLinearGradient(0, y, 0, y + s);
  ig.addColorStop(0, amber(0.12 * tier + 0.03));
  ig.addColorStop(1, amber(0.04));
  ctx.fillStyle = ig;
  ctx.fillRect(x + 1.5, y + 1.5, s - 3, s - 3);

  ctx.strokeStyle = amber(0.34 + 0.32 * tier);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 1.5, y + 1.5, s - 3, s - 3);

  if (glow > 0) {
    ctx.strokeStyle = amber(0.3 * tier * glow);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 2.5, y + 3);
    ctx.lineTo(x + s - 2.5, y + 3);
    ctx.stroke();
  }
  ctx.strokeStyle = amberB(0.5 + 0.4 * tier);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 2.5, y + 2.5);
  ctx.lineTo(x + s - 2.5, y + 2.5);
  ctx.stroke();

  const name = it.name.toUpperCase();
  let sc = 0;
  for (let z = maxLabel; z >= 1; z--) {
    if (measureText(name, { scale: z, tracking: 1 }).w <= s - 8) {
      sc = z;
      break;
    }
  }
  if (sc > 0) {
    const lcap = GLYPH_H * sc;
    drawText(ctx, name, Math.round(x + s / 2), Math.round(y + s / 2 - lcap / 2), {
      scale: sc,
      color: tier >= 1 ? PALETTE.labelActive : PALETTE.label,
      align: 'center',
      baseline: 'top',
      tracking: 1,
    });
  }

  if (entry.count > 1) {
    drawText(ctx, '' + entry.count, Math.round(x + s - 4), Math.round(y + s - 4 - GLYPH_H), {
      scale: 1,
      color: PALETTE.accentBright,
      align: 'right',
      baseline: 'top',
      tracking: 1,
    });
  }
}

// A large equipped-gear slot: a corner-bracketed amber bay with a top-left label
// (MORPH / WEAPON), the equipped NAME centred large, and an optional stat line.
function drawEquipSlot(ctx, x, y, w, h, label, name, sub, glow, ls, aw) {
  const bg = ctx.createLinearGradient(0, y, 0, y + h);
  bg.addColorStop(0, amber(0.09));
  bg.addColorStop(1, amber(0.02));
  ctx.fillStyle = bg;
  ctx.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);

  ctx.strokeStyle = amber(0.42);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);

  if (glow > 0) {
    ctx.strokeStyle = amber(0.34 * glow);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 3, y + 3);
    ctx.lineTo(x + w - 3, y + 3);
    ctx.stroke();
  }
  ctx.strokeStyle = amberB(0.7);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 3, y + 2.5);
  ctx.lineTo(x + w - 3, y + 2.5);
  ctx.stroke();

  const bl = Math.max(8, Math.round(h * 0.16));
  bracket(ctx, x + 3, y + 3, bl, 1, 1, PALETTE.accentBright, aw);
  bracket(ctx, x + w - 3, y + 3, bl, -1, 1, PALETTE.accentBright, aw);
  bracket(ctx, x + 3, y + h - 3, bl, 1, -1, PALETTE.accentBright, aw);
  bracket(ctx, x + w - 3, y + h - 3, bl, -1, -1, PALETTE.accentBright, aw);

  drawText(ctx, label, Math.round(x + bl + 4), Math.round(y + 6), {
    scale: 1,
    color: PALETTE.accent,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });

  const cy = y + Math.round(h * 0.52);
  if (name) {
    let sc = 1;
    for (let z = ls + 2; z >= 1; z--) {
      if (measureText(name, { scale: z, tracking: 1 }).w <= w - 16) {
        sc = z;
        break;
      }
    }
    const cap = GLYPH_H * sc;
    drawText(ctx, name, Math.round(x + w / 2), Math.round(cy - cap / 2), {
      scale: sc,
      color: PALETTE.labelActive,
      align: 'center',
      baseline: 'top',
      tracking: 1,
    });
    if (sub) {
      drawText(ctx, sub, Math.round(x + w / 2), Math.round(y + h - 6 - GLYPH_H), {
        scale: 1,
        color: PALETTE.accent,
        align: 'center',
        baseline: 'top',
        tracking: 1,
      });
    }
  } else {
    const cap = GLYPH_H * ls;
    drawText(ctx, 'EMPTY', Math.round(x + w / 2), Math.round(cy - cap / 2), {
      scale: ls,
      color: PALETTE.label,
      align: 'center',
      baseline: 'top',
      tracking: 2,
    });
  }
}

// Cargo-specific geometry on top of a console layout L. Clamps view.y in place.
function cargoGrid(L, inv, view) {
  const items = inv.items || [];
  const capacity = inv.capacity || Math.max(48, items.length);
  const cols = Math.max(3, Math.min(8, Math.floor(L.cvW / 84)));
  const slot = Math.min(L.cvW / cols, 104);
  const gridW = cols * slot;
  const gx0 = L.cvX0 + Math.round((L.cvW - gridW) / 2);
  const eqGap = Math.round(slot * 0.16);
  const eqW = (gridW - eqGap) / 2;
  const eqH = Math.round(slot * 1.55);
  const eqY = L.cvY0;
  const stashLabelY = eqY + eqH + Math.max(8, Math.round(slot * 0.22));
  const stashTop = stashLabelY + GLYPH_H + Math.max(6, Math.round(slot * 0.16));
  const stashViewH = L.cvY1 - stashTop;
  const rows = Math.ceil(capacity / cols);
  const gridPxH = rows * slot;
  const maxScroll = Math.max(0, gridPxH - stashViewH);
  const vy = Math.max(0, Math.min(maxScroll, (view && view.y) || 0));
  if (view) view.y = vy;
  const baseY = stashTop - vy;
  return {
    items,
    capacity,
    cols,
    slot,
    gridW,
    gx0,
    eqGap,
    eqW,
    eqH,
    eqY,
    stashLabelY,
    stashTop,
    stashViewH,
    maxScroll,
    baseY,
  };
}

/**
 * Render the cargo panel. Two large equipped slots (morph + weapon) pinned at the
 * top; below, a uniform slot grid that PANS VERTICALLY (opts.view.y, clamped).
 * @param {object} cfg   a cockpit-HUD device profile (barH, glow, accentW, labelScale)
 * @param {object} inv   { morph:{name,sub,detail}, weapon:{name,sub,item}, items:[{item,count}], capacity }
 * @param {object} opts  { progress: 0..1, title, view:{y} }
 */
export function renderCargoPanel(ctx, W, H, cfg, inv, opts = {}) {
  const prog = opts.progress != null ? opts.progress : 1;
  if (clamp01(prog) <= 0.001) return;
  const P = PALETTE;
  const view = opts.view || (opts.view = { y: 0 });
  const L = consoleLayout(W, H, cfg, prog, { fromTop: opts.fromTop });
  const G = cargoGrid(L, inv, view);
  const items = inv.items || [];
  const maxLabel = L.ls + 1;

  beginConsolePanel(ctx, L, {
    title: opts.title || 'CARGO',
    rightLabel: items.length + ' / ' + G.capacity,
  });

  // ── equipped gear (pinned): morph + weapon ──
  const morph = inv.morph || {};
  const weapon = inv.weapon || {};
  drawEquipSlot(
    ctx,
    G.gx0,
    G.eqY,
    G.eqW,
    G.eqH,
    'MORPH',
    morph.name,
    morph.sub,
    L.glow,
    L.ls,
    L.aw,
  );
  drawEquipSlot(
    ctx,
    G.gx0 + G.eqW + G.eqGap,
    G.eqY,
    G.eqW,
    G.eqH,
    'WEAPON',
    weapon.name,
    weapon.sub,
    L.glow,
    L.ls,
    L.aw,
  );

  // stash section label + divider
  drawText(ctx, 'HOLD', G.gx0, G.stashLabelY, {
    scale: 1,
    color: P.accent,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(
    G.gx0 + measureText('HOLD', { scale: 1, tracking: 2 }).w + 8,
    G.stashLabelY + GLYPH_H / 2,
  );
  ctx.lineTo(G.gx0 + G.gridW, G.stashLabelY + GLYPH_H / 2);
  ctx.stroke();

  // ── slot grid, clipped to its viewport, pannable (vertical) ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(G.gx0 - 2, G.stashTop, G.gridW + 4, G.stashViewH);
  ctx.clip();
  for (let idx = 0; idx < G.capacity; idx++) {
    const col = idx % G.cols;
    const row = Math.floor(idx / G.cols);
    const sx = G.gx0 + col * G.slot;
    const sy = G.baseY + row * G.slot;
    if (sy + G.slot < G.stashTop || sy > L.cvY1) continue;
    drawSlot(ctx, sx, sy, G.slot, items[idx] || null, L.glow, maxLabel);
  }
  const fadeH = Math.round(G.stashViewH * 0.08);
  if (view.y > 1) {
    const tf = ctx.createLinearGradient(0, G.stashTop, 0, G.stashTop + fadeH);
    tf.addColorStop(0, P.panelTop);
    tf.addColorStop(1, 'rgba(28,20,9,0)');
    ctx.fillStyle = tf;
    ctx.fillRect(G.gx0 - 2, G.stashTop, G.gridW + 4, fadeH);
  }
  if (view.y < G.maxScroll - 1) {
    const bf = ctx.createLinearGradient(0, L.cvY1 - fadeH, 0, L.cvY1);
    bf.addColorStop(0, 'rgba(28,20,9,0)');
    bf.addColorStop(1, P.panelTop);
    ctx.fillStyle = bf;
    ctx.fillRect(G.gx0 - 2, L.cvY1 - fadeH, G.gridW + 4, fadeH);
  }
  ctx.restore(); // slot grid clip

  endConsolePanel(ctx, L);
}

/**
 * Hit-test a tap against the cargo panel (assumes fully open). Returns the thing
 * under (px,py) as { key, subject } for the detail card, or null for empties /
 * outside. key is stable ('morph' | 'weapon' | 'item:N') so taps can toggle.
 */
export function cargoHitTest(W, H, cfg, inv, opts, px, py) {
  const prog = opts && opts.progress != null ? opts.progress : 1;
  const L = consoleLayout(W, H, cfg, prog, { fromTop: opts && opts.fromTop });
  // while the panel is growing, its content is drawn translated down by
  // (panelTop - panelTopFull); map the screen tap back into content space so a
  // tap mid-animation lands on the slot under the finger
  py -= L.panelTop - L.panelTopFull;
  const G = cargoGrid(L, inv, (opts && opts.view) || { y: 0 });
  if (py >= G.eqY && py <= G.eqY + G.eqH) {
    if (px >= G.gx0 && px <= G.gx0 + G.eqW) return { key: 'morph', subject: morphSubject(inv) };
    if (px >= G.gx0 + G.eqW + G.eqGap && px <= G.gx0 + G.gridW)
      return { key: 'weapon', subject: weaponSubject(inv) };
  }
  if (py >= G.stashTop && py <= L.cvY1 && px >= G.gx0 && px <= G.gx0 + G.gridW) {
    const col = Math.floor((px - G.gx0) / G.slot);
    const row = Math.floor((py - G.baseY) / G.slot);
    if (col >= 0 && col < G.cols && row >= 0) {
      const idx = row * G.cols + col;
      const entry = G.items[idx];
      if (entry && idx < G.capacity)
        return { key: 'item:' + idx, subject: subjectFromItem(entry.item) };
    }
  }
  return null;
}

/**
 * Item-detail card — a centred amber console modal over a dim backdrop, showing
 * the selected item's name, kind, description and stats. Scales/fades in with
 * prog (0..1). All content is stubbed; this is UI scaffolding.
 */
export function renderItemDetail(ctx, W, H, cfg, subject, prog) {
  prog = clamp01(prog);
  if (prog <= 0.001 || !subject) return;
  const P = PALETTE;
  const glow = cfg.glow != null ? cfg.glow : 1;
  const ls = cfg.labelScale || 1;
  const aw = Math.max(1, cfg.accentW || 1.5);
  const eased = smooth(prog);

  // dim backdrop
  ctx.fillStyle = 'rgba(4,5,10,' + (0.6 * eased).toFixed(3) + ')';
  ctx.fillRect(0, 0, W, H);

  // metrics
  const titleScale = ls + 1;
  const cap = GLYPH_H * titleScale;
  const pad = Math.round(cap * 0.85);
  const rad = 9;
  const cw = Math.min(Math.round(W * 0.88), 480);
  const innerW = cw - pad * 2;
  const tagCap = GLYPH_H;
  const descScale = ls;
  const descCap = GLYPH_H * descScale;
  const descLineH = descCap + Math.round(descCap * 0.55);
  const rowCap = GLYPH_H * Math.max(1, ls - 0);
  const rowH = rowCap + Math.round(rowCap * 0.55);
  const sectionGap = Math.round(cap * 0.6);

  const descLines = wrapText(subject.desc || '', descScale, 1, innerW);
  const stats = subject.stats || [];

  // height
  let ch = pad;
  ch += tagCap + 3;
  ch += cap;
  ch += sectionGap;
  ch += 1 + sectionGap;
  ch += descLines.length * descLineH;
  ch += sectionGap;
  ch += GLYPH_H + Math.round(GLYPH_H * 0.5);
  ch += stats.length * rowH;
  ch += sectionGap;
  ch += GLYPH_H;
  ch += pad;

  const cx0 = Math.round((W - cw) / 2);
  const cy0 = Math.round((H - ch) / 2);

  ctx.save();
  const sc = 0.93 + 0.07 * eased;
  ctx.translate(W / 2, H / 2);
  ctx.scale(sc, sc);
  ctx.translate(-W / 2, -H / 2);
  ctx.globalAlpha = eased;

  // card fill
  roundRect(ctx, cx0, cy0, cw, ch, rad);
  const cg = ctx.createLinearGradient(0, cy0, 0, cy0 + ch);
  cg.addColorStop(0, P.panelTop);
  cg.addColorStop(1, P.panelBot);
  ctx.fillStyle = cg;
  ctx.fill();

  // lit edge
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (glow > 0) {
    roundRect(ctx, cx0, cy0, cw, ch, rad);
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = eased * 0.18 * glow;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.globalAlpha = eased;
  }
  roundRect(ctx, cx0, cy0, cw, ch, rad);
  ctx.strokeStyle = P.edge;
  ctx.lineWidth = aw;
  ctx.stroke();
  const bl = Math.max(10, Math.round(cap * 0.7));
  bracket(ctx, cx0 + rad - 1, cy0 + rad - 1, bl, 1, 1, P.accentBright, aw);
  bracket(ctx, cx0 + cw - rad + 1, cy0 + rad - 1, bl, -1, 1, P.accentBright, aw);
  bracket(ctx, cx0 + rad - 1, cy0 + ch - rad + 1, bl, 1, -1, P.accentBright, aw);
  bracket(ctx, cx0 + cw - rad + 1, cy0 + ch - rad + 1, bl, -1, -1, P.accentBright, aw);

  let y = cy0 + pad;
  drawText(ctx, subject.kind || 'ITEM', cx0 + pad, y, {
    scale: 1,
    color: P.accent,
    align: 'left',
    baseline: 'top',
    tracking: 3,
  });
  const xs = Math.round(GLYPH_H * 1.1);
  const xx = cx0 + cw - pad - xs;
  ctx.strokeStyle = P.accent;
  ctx.lineWidth = aw;
  ctx.beginPath();
  ctx.moveTo(xx, y);
  ctx.lineTo(xx + xs, y + xs);
  ctx.moveTo(xx + xs, y);
  ctx.lineTo(xx, y + xs);
  ctx.stroke();
  y += tagCap + 3;
  drawText(ctx, subject.title || '', cx0 + pad, y, {
    scale: titleScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });
  y += cap + sectionGap;
  if (glow > 0) {
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = eased * 0.3 * glow;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx0 + pad, y);
    ctx.lineTo(cx0 + cw - pad, y);
    ctx.stroke();
    ctx.globalAlpha = eased;
  }
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx0 + pad, y);
  ctx.lineTo(cx0 + cw - pad, y);
  ctx.stroke();
  y += sectionGap;
  for (const line of descLines) {
    drawText(ctx, line, cx0 + pad, y, {
      scale: descScale,
      color: P.label,
      align: 'left',
      baseline: 'top',
      tracking: 1,
    });
    y += descLineH;
  }
  y += sectionGap;
  drawText(ctx, 'STATS', cx0 + pad, y, {
    scale: 1,
    color: P.accent,
    align: 'left',
    baseline: 'top',
    tracking: 3,
  });
  y += GLYPH_H + Math.round(GLYPH_H * 0.5);
  for (const [label, value] of stats) {
    drawText(ctx, label, cx0 + pad, y, {
      scale: Math.max(1, ls),
      color: P.label,
      align: 'left',
      baseline: 'top',
      tracking: 1,
    });
    drawText(ctx, value, cx0 + cw - pad, y, {
      scale: Math.max(1, ls),
      color: P.labelActive,
      align: 'right',
      baseline: 'top',
      tracking: 1,
    });
    y += rowH;
  }
  y += sectionGap;
  drawText(ctx, 'placeholder data', cx0 + pad, y, {
    scale: 1,
    color: P.edgeDim,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });

  ctx.restore();
}
