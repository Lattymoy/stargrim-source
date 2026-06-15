/**
 * Cargo panel — the slot inventory that opens from the cockpit HUD's CARGO bay.
 *
 * Same luminous amber console as the ship panel (shared PALETTE): a full-screen
 * panel growing up from the bar edge, a header (CARGO + slot count), then:
 *   • two LARGE equipment slots pinned at the top — equipped MORPH + WEAPON,
 *   • a uniform grid of EQUAL slots below that PANS VERTICALLY.
 * Every item occupies exactly one slot (no footprints); empties read as open
 * slots. Item cells are tiered by kind (weapons brightest → materials dim).
 *
 * Chrome mirrors ship-panel.js so the two consoles read identically — a future
 * refactor could share it.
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

// One inventory slot (square): empty frame, or a filled item cell with the item
// NAME (largest scale that fits) and a stack badge when count > 1.
function drawSlot(ctx, x, y, s, entry, glow, maxLabel) {
  // empty slot ground
  ctx.fillStyle = amber(0.025);
  ctx.fillRect(x + 1.5, y + 1.5, s - 3, s - 3);
  ctx.strokeStyle = amber(0.15);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 1.5, y + 1.5, s - 3, s - 3);
  if (!entry) return;

  const it = entry.item;
  const tier = KIND_TIER[it.kind] != null ? KIND_TIER[it.kind] : 0.7;

  // filled interior wash
  const ig = ctx.createLinearGradient(0, y, 0, y + s);
  ig.addColorStop(0, amber(0.12 * tier + 0.03));
  ig.addColorStop(1, amber(0.04));
  ctx.fillStyle = ig;
  ctx.fillRect(x + 1.5, y + 1.5, s - 3, s - 3);

  // border (brighter for filled)
  ctx.strokeStyle = amber(0.34 + 0.32 * tier);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 1.5, y + 1.5, s - 3, s - 3);

  // lit top accent (glow + crisp)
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

  // name — largest scale (<= maxLabel) that fits the slot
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

  // stack badge bottom-right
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

  // lit top accent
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

  // corner brackets (equipped = important)
  const bl = Math.max(8, Math.round(h * 0.16));
  bracket(ctx, x + 3, y + 3, bl, 1, 1, PALETTE.accentBright, aw);
  bracket(ctx, x + w - 3, y + 3, bl, -1, 1, PALETTE.accentBright, aw);
  bracket(ctx, x + 3, y + h - 3, bl, 1, -1, PALETTE.accentBright, aw);
  bracket(ctx, x + w - 3, y + h - 3, bl, -1, -1, PALETTE.accentBright, aw);

  // label (top-left, small dim)
  drawText(ctx, label, Math.round(x + bl + 4), Math.round(y + 6), {
    scale: 1,
    color: PALETTE.accent,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });

  // equipped name (centred, large) or EMPTY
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

/**
 * Render the cargo panel growing up from the bar's top edge to fill the screen.
 * Two large equipped slots (morph + weapon) are pinned at the top; below, a
 * uniform slot grid PANS VERTICALLY (opts.view.y, clamped). One item per slot.
 * @param {object} cfg   a cockpit-HUD device profile (barH, glow, accentW, labelScale)
 * @param {object} inv   { morph:{name,sub}, weapon:{name,sub}, items:[{item,count}], capacity }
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
  const items = inv.items || [];
  const capacity = inv.capacity || Math.max(48, items.length);

  // full-screen panel geometry (mirror ship-panel)
  const barEdge = Math.round(H - cfg.barH);
  const x0 = Math.round(W * 0.03);
  const w = W - x0 * 2;
  const rad = 9;
  const panelTopFull = Math.round(H * 0.06);
  const panelH = barEdge - panelTopFull;
  const panelTop = Math.round(barEdge - panelH * eased);

  // header metrics
  const titleScale = ls + 1;
  const cap = GLYPH_H * titleScale;
  const topPad = Math.max(10, Math.round(cap * 0.7));
  const divGap = Math.max(8, Math.round(cap * 0.5));
  const headerH = topPad + cap + divGap;

  // content area
  const padX = Math.round(w * 0.05);
  const cvX0 = x0 + padX;
  const cvW = w - padX * 2;
  const cvY0 = panelTopFull + headerH + Math.max(10, Math.round(H * 0.012));
  const cvY1 = barEdge - Math.max(10, Math.round(H * 0.012));

  // equal slots: fill the width up to a cap (centred), 3–8 columns
  const cols = Math.max(3, Math.min(8, Math.floor(cvW / 84)));
  const slot = Math.min(cvW / cols, 104);
  const gridW = cols * slot;
  const gx0 = cvX0 + Math.round((cvW - gridW) / 2);

  // equipment row (pinned) — two large slots spanning the grid width
  const eqGap = Math.round(slot * 0.16);
  const eqW = (gridW - eqGap) / 2;
  const eqH = Math.round(slot * 1.55);
  const eqY = cvY0;

  // stash scroll viewport (below the equipment row + a label strip)
  const stashLabelY = eqY + eqH + Math.max(8, Math.round(slot * 0.22));
  const stashTop = stashLabelY + GLYPH_H + Math.max(6, Math.round(slot * 0.16));
  const stashViewH = cvY1 - stashTop;
  const rows = Math.ceil(capacity / cols);
  const gridPxH = rows * slot;
  const maxScroll = Math.max(0, gridPxH - stashViewH);
  view.y = Math.max(0, Math.min(maxScroll, view.y || 0));
  const baseY = stashTop - view.y;
  const maxLabel = ls + 1;

  ctx.save();

  // ── console panel: warm material fill ──
  roundTopRect(ctx, x0, panelTop, w, barEdge - panelTop + 2, rad);
  const pgrad = ctx.createLinearGradient(0, panelTop, 0, barEdge);
  pgrad.addColorStop(0, P.panelTop);
  pgrad.addColorStop(1, P.panelBot);
  ctx.fillStyle = pgrad;
  ctx.fill();

  // clip to the panel, shift with the rise, fade in
  ctx.save();
  roundTopRect(ctx, x0, panelTop, w, barEdge - panelTop + 2, rad);
  ctx.clip();
  ctx.translate(0, panelTop - panelTopFull);
  ctx.globalAlpha = eased;

  // ── header: CARGO + slot count + lit divider ──
  const hx = x0 + Math.round(w * 0.045);
  const hxR = x0 + w - Math.round(w * 0.045);
  const hy = panelTopFull + topPad;
  drawText(ctx, opts.title || 'CARGO', hx, hy, {
    scale: titleScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  drawText(ctx, items.length + ' / ' + capacity, hxR, hy + Math.round(cap * 0.18), {
    scale: ls,
    color: P.accent,
    align: 'right',
    baseline: 'top',
    tracking: 2,
  });
  const divY = hy + cap + divGap;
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
  drawEquipSlot(ctx, gx0, eqY, eqW, eqH, 'MORPH', morph.name, morph.sub, glow, ls, aw);
  drawEquipSlot(ctx, gx0 + eqW + eqGap, eqY, eqW, eqH, 'WEAPON', weapon.name, weapon.sub, glow, ls, aw);

  // stash section label
  drawText(ctx, 'HOLD', gx0, stashLabelY, {
    scale: 1,
    color: P.accent,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(gx0 + measureText('HOLD', { scale: 1, tracking: 2 }).w + 8, stashLabelY + GLYPH_H / 2);
  ctx.lineTo(gx0 + gridW, stashLabelY + GLYPH_H / 2);
  ctx.stroke();

  // ── slot grid, clipped to its viewport, pannable (vertical) ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(gx0 - 2, stashTop, gridW + 4, stashViewH);
  ctx.clip();
  for (let idx = 0; idx < capacity; idx++) {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const sx = gx0 + col * slot;
    const sy = baseY + row * slot;
    if (sy + slot < stashTop || sy > cvY1) continue;
    drawSlot(ctx, sx, sy, slot, items[idx] || null, glow, maxLabel);
  }
  // top / bottom edge fades hint the vertical scroll
  const fadeH = Math.round(stashViewH * 0.08);
  if (view.y > 1) {
    const tf = ctx.createLinearGradient(0, stashTop, 0, stashTop + fadeH);
    tf.addColorStop(0, P.panelTop);
    tf.addColorStop(1, 'rgba(28,20,9,0)');
    ctx.fillStyle = tf;
    ctx.fillRect(gx0 - 2, stashTop, gridW + 4, fadeH);
  }
  if (view.y < maxScroll - 1) {
    const bf = ctx.createLinearGradient(0, cvY1 - fadeH, 0, cvY1);
    bf.addColorStop(0, 'rgba(28,20,9,0)');
    bf.addColorStop(1, P.panelTop);
    ctx.fillStyle = bf;
    ctx.fillRect(gx0 - 2, cvY1 - fadeH, gridW + 4, fadeH);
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
  const rail = ctx.createLinearGradient(0, panelTop, 0, barEdge);
  rail.addColorStop(0, P.edgeDim);
  rail.addColorStop(1, 'rgba(170,116,52,0)');
  ctx.strokeStyle = rail;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, panelTop + rad);
  ctx.lineTo(x0 + 0.5, barEdge);
  ctx.moveTo(x0 + w - 0.5, panelTop + rad);
  ctx.lineTo(x0 + w - 0.5, barEdge);
  ctx.stroke();
  const bl = Math.max(10, Math.round(cap * 0.7));
  bracket(ctx, x0 + rad - 2, panelTop + rad - 2, bl, 1, 1, P.accentBright, aw);
  bracket(ctx, x0 + w - rad + 2, panelTop + rad - 2, bl, -1, 1, P.accentBright, aw);
  ctx.globalAlpha = 1;

  ctx.restore();
}
