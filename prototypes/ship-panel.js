/**
 * Ship panel — the expandable menu that opens from the cockpit HUD's SHIP bay.
 *
 * It renders the MODULAR managed ship (prototypes/vessel.js — decoupled from the
 * flying mothership) as an amber schematic inside a luminous console panel that
 * grows up out of the bar's top edge. No engine / exhaust is drawn: just the
 * structured modules + a glowing hull outline. Everything in the cockpit HUD's
 * amber theme (shared PALETTE) so the panel reads as the same console expanding.
 *
 * Amber-monochrome: modules differ by intensity tier (systems brightest, support
 * mid, structural dim), never by hue. Pure renderer; tuned alongside the HUD.
 */

import { PALETTE } from './cockpit-hud.js';
import { MODULES, occupancy, hasCell, GRID_COLS, GRID_ROWS } from './vessel.js';
import { drawText, measureText, GLYPH_H } from '../src/ui/pixelText.js';
import { drawRoomInterior } from './ship-rooms.js';
import { buildFigure, FIGURE_H } from './figure.js';
import { renderRoverSprite } from '../src/morph/rover.js';

// the actual crew figure (voxel soldier) — warm jumpsuit so it reads in the ship
const CREW_PAL = {
  suit: [170, 140, 94],
  suitD: [122, 99, 64],
  gear: [82, 94, 114],
  boot: [54, 50, 44],
  helm: [192, 160, 112],
  visor: [110, 205, 220],
  skin: [206, 168, 140],
};
const CREW_SUN = 55;

// render the voxel figure: small sprite upscaled nearest (PIXELIZE), feet at footY
function blitFigure(ctx, faces, heading, gx, footY, sc, pix) {
  pix = Math.max(1, pix || 1);
  const rsc = sc / pix;
  const N = Math.ceil(FIGURE_H * rsc) + 8;
  const b = document.createElement('canvas');
  b.width = N;
  b.height = N;
  renderRoverSprite(b, faces, CREW_PAL, { heading, scale: rsc, sun: CREW_SUN, anchorY: N - 2 });
  ctx.drawImage(
    b,
    0,
    0,
    N,
    N,
    Math.round(gx - (N * pix) / 2),
    Math.round(footY - (N - 2) * pix),
    N * pix,
    N * pix,
  );
}

// per-lane amber intensity (same hue, different presence)
const TIER = { systems: 1, support: 0.74, structural: 0.46 };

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

// One module: the room shell + its detailed interior + a corner name tag.
function drawModule(ctx, m, cx, cy, cs, glow, t) {
  const def = MODULES[m.type];
  const tier = TIER[def.lane] != null ? TIER[def.lane] : 0.7;
  const x = cx(m.col),
    y = cy(m.row),
    w = cs * m.w,
    h = cs * m.h;

  if (m.type === 'lift') {
    // shaft: faint fill, side rails + rungs, all dim amber
    ctx.fillStyle = 'rgba(247,179,77,0.05)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = amber(0.42);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.3, y + 2);
    ctx.lineTo(x + w * 0.3, y + h - 2);
    ctx.moveTo(x + w * 0.7, y + 2);
    ctx.lineTo(x + w * 0.7, y + h - 2);
    for (let yy = y + cs * 0.4; yy < y + h - 2; yy += cs * 0.4) {
      ctx.moveTo(x + w * 0.3, yy);
      ctx.lineTo(x + w * 0.7, yy);
    }
    ctx.stroke();
    return;
  }

  // interior wash so the room sits above the panel ground
  const ig = ctx.createLinearGradient(0, y, 0, y + h);
  ig.addColorStop(0, 'rgba(247,179,77,' + (0.06 * tier).toFixed(3) + ')');
  ig.addColorStop(1, 'rgba(247,179,77,0.015)');
  ctx.fillStyle = ig;
  ctx.fillRect(x, y, w, h);

  // detailed equipment + a tinkering crew member
  drawRoomInterior(ctx, m.type, x, y, w, h, t);

  // room border + lit top accent
  ctx.strokeStyle = amber(0.34 + 0.28 * tier);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  if (glow > 0) {
    ctx.strokeStyle = amber(0.28 * tier * glow);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 1, y + 1.5);
    ctx.lineTo(x + w - 1, y + 1.5);
    ctx.stroke();
  }
  ctx.strokeStyle = amberB(0.55 + 0.4 * tier);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 1, y + 1);
  ctx.lineTo(x + w - 1, y + 1);
  ctx.stroke();

  // small corner name tag (over a dark backing so it stays legible)
  if (m.w >= 2 || m.h >= 2) {
    const tw = measureText(def.name, { scale: 1, tracking: 1 }).w;
    if (tw + 5 <= w - 6) {
      ctx.fillStyle = 'rgba(10,7,3,0.74)';
      ctx.fillRect(x + 3, y + 4, tw + 5, GLYPH_H + 4);
      drawText(ctx, def.name, x + 5, y + 6, {
        scale: 1,
        color: amberB(0.85),
        align: 'left',
        baseline: 'top',
        tracking: 1,
      });
    }
  }
}

// Glowing amber hull outline traced around the emergent silhouette.
function drawHull(ctx, ship, occ, cx, cy, glow, t) {
  const edges = [];
  for (const m of ship)
    for (let c = m.col; c < m.col + m.w; c++)
      for (let r = m.row; r < m.row + m.h; r++) {
        if (!hasCell(occ, c, r - 1)) edges.push([cx(c), cy(r), cx(c + 1), cy(r)]);
        if (!hasCell(occ, c, r + 1)) edges.push([cx(c), cy(r + 1), cx(c + 1), cy(r + 1)]);
        if (!hasCell(occ, c - 1, r)) edges.push([cx(c), cy(r), cx(c), cy(r + 1)]);
        if (!hasCell(occ, c + 1, r)) edges.push([cx(c + 1), cy(r), cx(c + 1), cy(r + 1)]);
      }
  const strokeAll = (col, wd) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = wd;
    ctx.beginPath();
    for (const e of edges) {
      ctx.moveTo(e[0], e[1]);
      ctx.lineTo(e[2], e[3]);
    }
    ctx.stroke();
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (glow > 0) {
    ctx.globalAlpha = 0.16 * glow;
    strokeAll(PALETTE.accent, 6);
    ctx.globalAlpha = 0.28 * glow;
    strokeAll(PALETTE.accent, 3);
    ctx.globalAlpha = 1;
  }
  strokeAll(PALETTE.edge, 2);
  // energy coursing: a bright wave travels around the hull perimeter
  for (const e of edges) {
    const mx = (e[0] + e[2]) / 2,
      my = (e[1] + e[3]) / 2;
    const b = Math.sin((mx + my) * 0.025 - t * 3);
    if (b > 0.45) {
      ctx.globalAlpha = (b - 0.45) * 1.6;
      ctx.strokeStyle = amberB(1);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(e[0], e[1]);
      ctx.lineTo(e[2], e[3]);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

// The live, selected NPC: a highlighted crew figure that can be carried + walks
// a path. Drawn in the content viewport (pans/clips with the ship).
function drawNpc(ctx, npc, cx, cy, cs, t) {
  const inset = cs * 0.16;
  const facing = npc.facing || 1;
  let fx, footY;
  const carried = npc.state === 'carried';
  if (carried) {
    fx = cx(npc.px);
    footY = cy(npc.py) - cs * 0.35;
  } else {
    fx = cx(npc.ccol + 0.5);
    footY = cy(npc.crow + 1) - inset;
  }

  // planned route while walking + a destination ring
  if (npc.state === 'walking' && npc.path) {
    const start = npc.pi < 0 ? 0 : npc.pi;
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = amberB(0.5);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(fx, footY);
    for (let i = start + 1; i < npc.path.length; i++) {
      const p = npc.path[i];
      ctx.lineTo(cx(p.col + 0.5), cy(p.row + 1) - inset);
    }
    ctx.stroke();
    ctx.restore();
    const tg = npc.path[npc.path.length - 1];
    ctx.strokeStyle = amberB(0.7);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx(tg.col + 0.5), cy(tg.row + 1) - inset, cs * 0.3, cs * 0.12, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // floor highlight (selected) or carry shadow
  if (npc.state === 'carried') {
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(fx, cy(npc.py + 1) - inset, cs * 0.22, cs * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const f = 0.5 + 0.5 * Math.sin(t * 4);
    const g = ctx.createRadialGradient(fx, footY, 1, fx, footY, cs * 0.55);
    g.addColorStop(0, 'rgba(255,213,132,' + (0.22 * f).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,213,132,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(fx, footY, cs * 0.55, cs * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = amberB(0.4 + 0.45 * f);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(fx, footY, cs * 0.3, cs * 0.12, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // the actual crew figure (voxel soldier), animated by phase
  const ph = npc.phase || 0;
  let faces;
  if (npc.state === 'walking') faces = buildFigure(CREW_PAL, { mov: 1, phase: ph });
  else if (npc.pose) faces = buildFigure(CREW_PAL, { [npc.pose]: 1, t: ph });
  else faces = buildFigure(CREW_PAL, { t: ph });
  const heading = facing > 0 ? -Math.PI / 2 : Math.PI / 2;
  blitFigure(ctx, faces, heading, fx, footY, cs * (carried ? 0.105 : 0.088), 3);

  // selected chevron above the head
  const top = footY - cs * 1.55;
  const bob = Math.sin(t * 4) * cs * 0.03;
  ctx.fillStyle = amberB(0.85);
  ctx.beginPath();
  ctx.moveTo(fx, top + cs * 0.11 + bob);
  ctx.lineTo(fx - cs * 0.07, top + bob);
  ctx.lineTo(fx + cs * 0.07, top + bob);
  ctx.closePath();
  ctx.fill();
}

/**
 * Render the ship panel growing up from the bar's top edge to fill the screen.
 * The schematic is drawn at a fixed readable cell size and can be PANNED (clamped)
 * so a larger assembly scrolls within the viewport. opts.view {x,y} is clamped
 * in place each frame.
 * @param {object} cfg    a cockpit-HUD device profile (uses barH, glow, accentW, labelScale)
 * @param {Array}  ship   modules [{type,col,row,w,h}] (prototypes/vessel.js model)
 * @param {object} opts   { progress: 0..1, title, view:{x,y} }
 */
export function renderShipPanel(ctx, W, H, cfg, ship, opts = {}) {
  const prog = clamp01(opts.progress != null ? opts.progress : 1);
  if (prog <= 0.001) return;
  const P = PALETTE;
  const glow = cfg.glow != null ? cfg.glow : 1;
  const eased = smooth(prog);
  const ls = cfg.labelScale || 1;
  const aw = Math.max(1, cfg.accentW || 1.5);
  const view = opts.view || (opts.view = { x: 0, y: 0 });
  const t = opts.t || 0;

  // full-screen panel geometry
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

  // content viewport (full layout coords — translated with the rise below)
  const padX = Math.round(w * 0.05);
  const cvX0 = x0 + padX;
  const cvW = w - padX * 2;
  const cvY0 = panelTopFull + headerH + Math.max(10, Math.round(H * 0.012));
  const cvY1 = barEdge - Math.max(10, Math.round(H * 0.012));
  const cvH = cvY1 - cvY0;

  // fixed, readable cell size
  const cs = Math.max(28, Math.min(cvW / 9, 52));

  // The whole BUILD GRID is the canvas (freedom to build everywhere): centre it
  // in the viewport, pan over it clamped to the grid bounds + a cell of margin.
  const gridPxW = GRID_COLS * cs;
  const gridPxH = GRID_ROWS * cs;
  const mg = cs;
  const limX = Math.max(0, (gridPxW - cvW) / 2) + mg;
  const limY = Math.max(0, (gridPxH - cvH) / 2) + mg;
  view.x = Math.max(-limX, Math.min(limX, view.x || 0));
  view.y = Math.max(-limY, Math.min(limY, view.y || 0));

  const baseX = cvX0 + (cvW - gridPxW) / 2 + view.x; // cell 0 x
  const baseY = cvY0 + (cvH - gridPxH) / 2 + view.y; // cell 0 y
  const cx = (c) => baseX + c * cs;
  const cy = (r) => baseY + r * cs;

  // hand the layout back so the host can map pointer ↔ cell + hit-test rooms
  opts.layout = { baseX, baseY, cs, x0, w, cvY0, cvY1, cvH, panelTop, panelTopFull };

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

  // ── header: title + module count + lit divider ──
  const hx = x0 + Math.round(w * 0.045);
  const hxR = x0 + w - Math.round(w * 0.045);
  const hy = panelTopFull + topPad;
  drawText(ctx, opts.title || 'SHIP', hx, hy, {
    scale: titleScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  const count = ship.filter((m) => MODULES[m.type].lane !== 'structural').length + ' MODULES';
  drawText(ctx, count, hxR, hy + Math.round(cap * 0.18), {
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

  // ── schematic, clipped to the content viewport, pannable ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 2, cvY0, w - 4, cvH);
  ctx.clip();

  // build grid — spans the whole viewport so the buildable space reads as open
  ctx.strokeStyle = amber(0.08);
  ctx.lineWidth = 1;
  ctx.beginPath();
  const vx0 = x0 + 2,
    vx1 = x0 + w - 2;
  const c0 = Math.floor((vx0 - baseX) / cs),
    c1 = Math.ceil((vx1 - baseX) / cs);
  for (let c = c0; c <= c1; c++) {
    const X = baseX + c * cs;
    ctx.moveTo(X, cvY0);
    ctx.lineTo(X, cvY1);
  }
  const r0 = Math.floor((cvY0 - baseY) / cs),
    r1 = Math.ceil((cvY1 - baseY) / cs);
  for (let r = r0; r <= r1; r++) {
    const Y = baseY + r * cs;
    ctx.moveTo(vx0, Y);
    ctx.lineTo(vx1, Y);
  }
  ctx.stroke();

  const occ = occupancy(ship);
  for (const m of ship) drawModule(ctx, m, cx, cy, cs, glow, t);
  drawHull(ctx, ship, occ, cx, cy, glow, t);

  // ambient dust drifting in the amber haze (twinkling, slow upward drift)
  for (let i = 0; i < 40; i++) {
    const bx = (i * 73.13) % 1;
    const by = (i * 49.71) % 1;
    const sp = 0.5 + (i % 5) * 0.15;
    const px = x0 + 2 + ((((bx + Math.sin(t * 0.2 + i) * 0.012) % 1) + 1) % 1) * (w - 4);
    const py = cvY0 + ((((by - t * 0.01 * sp) % 1) + 1) % 1) * cvH;
    const sz = i % 8 === 0 ? 2 : 1;
    ctx.fillStyle = amberB((0.05 + (i % 4) * 0.035) * (0.55 + 0.45 * Math.sin(t * 1.8 + i)));
    ctx.fillRect(px, py, sz, sz);
  }

  // the live selected NPC (on top of the rooms, under the edge fades)
  if (opts.npc) drawNpc(ctx, opts.npc, cx, cy, cs, t);

  // edge fades hint that the ship pans beyond the viewport
  const fadeW = Math.round(cvW * 0.08);
  if (gridPxW > cvW) {
    const lf = ctx.createLinearGradient(x0 + 2, 0, x0 + 2 + fadeW, 0);
    lf.addColorStop(0, P.panelTop);
    lf.addColorStop(1, 'rgba(28,20,9,0)');
    ctx.fillStyle = lf;
    ctx.fillRect(x0 + 2, cvY0, fadeW, cvH);
    const rf = ctx.createLinearGradient(x0 + w - 2 - fadeW, 0, x0 + w - 2, 0);
    rf.addColorStop(0, 'rgba(28,20,9,0)');
    rf.addColorStop(1, P.panelTop);
    ctx.fillStyle = rf;
    ctx.fillRect(x0 + w - 2 - fadeW, cvY0, fadeW, cvH);
  }
  ctx.restore(); // content viewport clip

  ctx.restore(); // panel clip + translate + alpha

  // ── lit top edge + corner brackets (crisp, over the clip) ──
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
  // side rails fading down into the bar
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
  // top corner brackets (bright)
  const bl = Math.max(10, Math.round(cap * 0.7));
  bracket(ctx, x0 + rad - 2, panelTop + rad - 2, bl, 1, 1, P.accentBright, aw);
  bracket(ctx, x0 + w - rad + 2, panelTop + rad - 2, bl, -1, 1, P.accentBright, aw);
  ctx.globalAlpha = 1;

  ctx.restore();
}
