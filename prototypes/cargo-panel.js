/**
 * Cargo panel — the slot inventory that opens from the cockpit HUD's CARGO bay.
 *
 * Same luminous amber console as the ship panel (shared PALETTE): a full-screen
 * panel growing up from the bar edge, a header (CARGO + slot count), then:
 *   • two LARGE equipment slots pinned at the top — equipped MORPH + WEAPON,
 *   • a uniform grid of EQUAL slots below that PANS VERTICALLY.
 * Every item occupies one slot (no footprints); empties read as open slots.
 *
 * Tapping a filled slot (cargoHitTest) selects it and opens an item-detail card
 * (renderItemDetail) with a description + kind-appropriate stats. All detail
 * content is STUBBED — this is UI scaffolding, not the real item/combat systems.
 *
 * Chrome mirrors ship-panel.js so the two consoles read identically.
 */

import { PALETTE } from './cockpit-hud.js';
import { drawText, measureText, GLYPH_H } from '../src/ui/pixelText.js';

// kind → amber intensity (same hue, different presence)
const KIND_TIER = {
  weapon: 1,
  melee: 1,
  suit: 0.82,
  backpack: 0.82,
  ammo: 0.6,
  consumable: 0.6,
  material: 0.46,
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

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function smooth(t) {
  return t * t * (3 - 2 * t);
}
function amber(a) {
  return 'rgba(247,179,77,' + a.toFixed(3) + ')';
}
function amberB(a) {
  return 'rgba(255,213,132,' + a.toFixed(3) + ')';
}

function roundTopRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}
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

// L-shaped corner bracket (one corner). sx/sy are the inward directions.
function bracket(ctx, x, y, len, sx, sy, color, lw) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + sy * len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + sx * len, y);
  ctx.stroke();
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

// Shared geometry for the cargo panel at full-open, used by render + hit-test.
function cargoLayout(W, H, cfg, inv, view) {
  const ls = cfg.labelScale || 1;
  const items = inv.items || [];
  const capacity = inv.capacity || Math.max(48, items.length);
  const barEdge = Math.round(H - cfg.barH);
  const x0 = Math.round(W * 0.03);
  const w = W - x0 * 2;
  const rad = 9;
  const panelTopFull = Math.round(H * 0.06);
  const titleScale = ls + 1;
  const cap = GLYPH_H * titleScale;
  const topPad = Math.max(10, Math.round(cap * 0.7));
  const divGap = Math.max(8, Math.round(cap * 0.5));
  const headerH = topPad + cap + divGap;
  const padX = Math.round(w * 0.05);
  const cvX0 = x0 + padX;
  const cvW = w - padX * 2;
  const cvY0 = panelTopFull + headerH + Math.max(10, Math.round(H * 0.012));
  const cvY1 = barEdge - Math.max(10, Math.round(H * 0.012));
  const cols = Math.max(3, Math.min(8, Math.floor(cvW / 84)));
  const slot = Math.min(cvW / cols, 104);
  const gridW = cols * slot;
  const gx0 = cvX0 + Math.round((cvW - gridW) / 2);
  const eqGap = Math.round(slot * 0.16);
  const eqW = (gridW - eqGap) / 2;
  const eqH = Math.round(slot * 1.55);
  const eqY = cvY0;
  const stashLabelY = eqY + eqH + Math.max(8, Math.round(slot * 0.22));
  const stashTop = stashLabelY + GLYPH_H + Math.max(6, Math.round(slot * 0.16));
  const stashViewH = cvY1 - stashTop;
  const rows = Math.ceil(capacity / cols);
  const gridPxH = rows * slot;
  const maxScroll = Math.max(0, gridPxH - stashViewH);
  const vy = Math.max(0, Math.min(maxScroll, (view && view.y) || 0));
  if (view) view.y = vy;
  const baseY = stashTop - vy;
  return {
    ls, items, capacity, barEdge, x0, w, rad, panelTopFull, titleScale, cap, topPad, divGap,
    cvX0, cvW, cvY0, cvY1, cols, slot, gridW, gx0, eqGap, eqW, eqH, eqY, stashLabelY, stashTop,
    stashViewH, maxScroll, baseY,
  };
}

/**
 * Render the cargo panel growing up from the bar's top edge to fill the screen.
 * Two large equipped slots (morph + weapon) are pinned at the top; below, a
 * uniform slot grid PANS VERTICALLY (opts.view.y, clamped). One item per slot.
 * @param {object} cfg   a cockpit-HUD device profile (barH, glow, accentW, labelScale)
 * @param {object} inv   { morph:{name,sub,detail}, weapon:{name,sub,item}, items:[{item,count}], capacity }
 * @param {object} opts  { progress: 0..1, title, view:{y} }
 */
export function renderCargoPanel(ctx, W, H, cfg, inv, opts = {}) {
  const prog = clamp01(opts.progress != null ? opts.progress : 1);
  if (prog <= 0.001) return;
  const P = PALETTE;
  const glow = cfg.glow != null ? cfg.glow : 1;
  const eased = smooth(prog);
  const ls = cfg.labelScale || 1;
  const aw = Math.max(1, cfg.accentW || 1.5);
  const view = opts.view || (opts.view = { y: 0 });
  const L = cargoLayout(W, H, cfg, inv, view);

  const panelTop = Math.round(L.barEdge - (L.barEdge - L.panelTopFull) * eased);
  const x0 = L.x0;
  const w = L.w;
  const rad = L.rad;
  const cap = L.cap;
  const maxLabel = ls + 1;

  ctx.save();

  // ── console panel: warm material fill ──
  roundTopRect(ctx, x0, panelTop, w, L.barEdge - panelTop + 2, rad);
  const pgrad = ctx.createLinearGradient(0, panelTop, 0, L.barEdge);
  pgrad.addColorStop(0, P.panelTop);
  pgrad.addColorStop(1, P.panelBot);
  ctx.fillStyle = pgrad;
  ctx.fill();

  // clip to the panel, shift with the rise, fade in
  ctx.save();
  roundTopRect(ctx, x0, panelTop, w, L.barEdge - panelTop + 2, rad);
  ctx.clip();
  ctx.translate(0, panelTop - L.panelTopFull);
  ctx.globalAlpha = eased;

  // ── header: CARGO + slot count + lit divider ──
  const hx = x0 + Math.round(w * 0.045);
  const hxR = x0 + w - Math.round(w * 0.045);
  const hy = L.panelTopFull + L.topPad;
  drawText(ctx, opts.title || 'CARGO', hx, hy, {
    scale: L.titleScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  drawText(ctx, L.items.length + ' / ' + L.capacity, hxR, hy + Math.round(cap * 0.18), {
    scale: ls,
    color: P.accent,
    align: 'right',
    baseline: 'top',
    tracking: 2,
  });
  const divY = hy + cap + L.divGap;
  if (glow > 0) {
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = eased * 0.32 * glow;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx, divY);
    ctx.lineTo(hxR, divY);
    ctx.stroke();
    ctx.globalAlpha = eased;
  }
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(hx, divY);
  ctx.lineTo(hxR, divY);
  ctx.stroke();

  // ── equipped gear (pinned): morph + weapon ──
  const morph = inv.morph || {};
  const weapon = inv.weapon || {};
  drawEquipSlot(ctx, L.gx0, L.eqY, L.eqW, L.eqH, 'MORPH', morph.name, morph.sub, glow, ls, aw);
  drawEquipSlot(
    ctx, L.gx0 + L.eqW + L.eqGap, L.eqY, L.eqW, L.eqH, 'WEAPON', weapon.name, weapon.sub, glow, ls, aw,
  );

  // stash section label
  drawText(ctx, 'HOLD', L.gx0, L.stashLabelY, {
    scale: 1,
    color: P.accent,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(L.gx0 + measureText('HOLD', { scale: 1, tracking: 2 }).w + 8, L.stashLabelY + GLYPH_H / 2);
  ctx.lineTo(L.gx0 + L.gridW, L.stashLabelY + GLYPH_H / 2);
  ctx.stroke();

  // ── slot grid, clipped to its viewport, pannable (vertical) ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(L.gx0 - 2, L.stashTop, L.gridW + 4, L.stashViewH);
  ctx.clip();
  for (let idx = 0; idx < L.capacity; idx++) {
    const col = idx % L.cols;
    const row = Math.floor(idx / L.cols);
    const sx = L.gx0 + col * L.slot;
    const sy = L.baseY + row * L.slot;
    if (sy + L.slot < L.stashTop || sy > L.cvY1) continue;
    drawSlot(ctx, sx, sy, L.slot, L.items[idx] || null, glow, maxLabel);
  }
  const fadeH = Math.round(L.stashViewH * 0.08);
  if (view.y > 1) {
    const tf = ctx.createLinearGradient(0, L.stashTop, 0, L.stashTop + fadeH);
    tf.addColorStop(0, P.panelTop);
    tf.addColorStop(1, 'rgba(28,20,9,0)');
    ctx.fillStyle = tf;
    ctx.fillRect(L.gx0 - 2, L.stashTop, L.gridW + 4, fadeH);
  }
  if (view.y < L.maxScroll - 1) {
    const bf = ctx.createLinearGradient(0, L.cvY1 - fadeH, 0, L.cvY1);
    bf.addColorStop(0, 'rgba(28,20,9,0)');
    bf.addColorStop(1, P.panelTop);
    ctx.fillStyle = bf;
    ctx.fillRect(L.gx0 - 2, L.cvY1 - fadeH, L.gridW + 4, fadeH);
  }
  ctx.restore(); // slot grid clip

  ctx.restore(); // panel clip + translate + alpha

  // ── lit top edge + corner brackets + side rails (mirror ship-panel) ──
  const edgePath = () => {
    ctx.beginPath();
    ctx.moveTo(x0, panelTop + rad);
    ctx.arcTo(x0, panelTop, x0 + rad, panelTop, rad);
    ctx.lineTo(x0 + w - rad, panelTop);
    ctx.arcTo(x0 + w, panelTop, x0 + w, panelTop + rad, rad);
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (glow > 0) {
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = eased * 0.14 * glow;
    ctx.lineWidth = 7;
    edgePath();
    ctx.stroke();
    ctx.globalAlpha = eased * 0.24 * glow;
    ctx.lineWidth = 3;
    edgePath();
    ctx.stroke();
  }
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edge;
  ctx.lineWidth = aw;
  edgePath();
  ctx.stroke();
  const rail = ctx.createLinearGradient(0, panelTop, 0, L.barEdge);
  rail.addColorStop(0, P.edgeDim);
  rail.addColorStop(1, 'rgba(170,116,52,0)');
  ctx.strokeStyle = rail;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, panelTop + rad);
  ctx.lineTo(x0 + 0.5, L.barEdge);
  ctx.moveTo(x0 + w - 0.5, panelTop + rad);
  ctx.lineTo(x0 + w - 0.5, L.barEdge);
  ctx.stroke();
  const bl = Math.max(10, Math.round(cap * 0.7));
  bracket(ctx, x0 + rad - 2, panelTop + rad - 2, bl, 1, 1, P.accentBright, aw);
  bracket(ctx, x0 + w - rad + 2, panelTop + rad - 2, bl, -1, 1, P.accentBright, aw);
  ctx.globalAlpha = 1;

  ctx.restore();
}

/**
 * Hit-test a tap against the cargo panel (assumes fully open). Returns the thing
 * under (px,py) as { key, subject } for the detail card, or null for empties /
 * outside. key is stable ('morph' | 'weapon' | 'item:N') so taps can toggle.
 */
export function cargoHitTest(W, H, cfg, inv, opts, px, py) {
  const L = cargoLayout(W, H, cfg, inv, (opts && opts.view) || { y: 0 });
  if (py >= L.eqY && py <= L.eqY + L.eqH) {
    if (px >= L.gx0 && px <= L.gx0 + L.eqW) return { key: 'morph', subject: morphSubject(inv) };
    if (px >= L.gx0 + L.eqW + L.eqGap && px <= L.gx0 + L.gridW)
      return { key: 'weapon', subject: weaponSubject(inv) };
  }
  if (py >= L.stashTop && py <= L.cvY1 && px >= L.gx0 && px <= L.gx0 + L.gridW) {
    const col = Math.floor((px - L.gx0) / L.slot);
    const row = Math.floor((py - L.baseY) / L.slot);
    if (col >= 0 && col < L.cols && row >= 0) {
      const idx = row * L.cols + col;
      const entry = L.items[idx];
      if (entry && idx < L.capacity) return { key: 'item:' + idx, subject: subjectFromItem(entry.item) };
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
  ch += tagCap + 3; // kind tag
  ch += cap; // title
  ch += sectionGap; // before divider
  ch += 1 + sectionGap; // divider + gap
  ch += descLines.length * descLineH;
  ch += sectionGap;
  ch += GLYPH_H + Math.round(GLYPH_H * 0.5); // STATS label
  ch += stats.length * rowH;
  ch += sectionGap;
  ch += GLYPH_H; // footer note
  ch += pad;

  const cx0 = Math.round((W - cw) / 2);
  const cy0 = Math.round((H - ch) / 2);

  ctx.save();
  // scale-in about centre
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
  // corner brackets
  const bl = Math.max(10, Math.round(cap * 0.7));
  bracket(ctx, cx0 + rad - 1, cy0 + rad - 1, bl, 1, 1, P.accentBright, aw);
  bracket(ctx, cx0 + cw - rad + 1, cy0 + rad - 1, bl, -1, 1, P.accentBright, aw);
  bracket(ctx, cx0 + rad - 1, cy0 + ch - rad + 1, bl, 1, -1, P.accentBright, aw);
  bracket(ctx, cx0 + cw - rad + 1, cy0 + ch - rad + 1, bl, -1, -1, P.accentBright, aw);

  let y = cy0 + pad;
  // kind tag
  drawText(ctx, subject.kind || 'ITEM', cx0 + pad, y, {
    scale: 1,
    color: P.accent,
    align: 'left',
    baseline: 'top',
    tracking: 3,
  });
  // close ×
  const xs = Math.round(GLYPH_H * 1.1);
  const xx = cx0 + cw - pad - xs;
  const xy = y;
  ctx.strokeStyle = P.accent;
  ctx.lineWidth = aw;
  ctx.beginPath();
  ctx.moveTo(xx, xy);
  ctx.lineTo(xx + xs, xy + xs);
  ctx.moveTo(xx + xs, xy);
  ctx.lineTo(xx, xy + xs);
  ctx.stroke();
  y += tagCap + 3;
  // title
  drawText(ctx, subject.title || '', cx0 + pad, y, {
    scale: titleScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });
  y += cap + sectionGap;
  // divider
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
  // description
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
  // STATS label
  drawText(ctx, 'STATS', cx0 + pad, y, {
    scale: 1,
    color: P.accent,
    align: 'left',
    baseline: 'top',
    tracking: 3,
  });
  y += GLYPH_H + Math.round(GLYPH_H * 0.5);
  // stat rows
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
  // footer note (honest: stub)
  drawText(ctx, 'placeholder data', cx0 + pad, y, {
    scale: 1,
    color: P.edgeDim,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });

  ctx.restore();
}
