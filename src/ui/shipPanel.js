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

import { PALETTE } from './cockpitHud.js';
import { MODULES, occupancy, hasCell, GRID_COLS, GRID_ROWS } from '../vessel/moduleModel.js';
import { drawText, measureText, GLYPH_H } from './pixelText.js';
import { drawRoomInterior } from './shipRooms.js';
// the ten graded types, mirrored for the palette's LOCKED read (moduleEffects
// owns the list; importing it here would drag vessel logic into the painter)
const GRADED_TYPES_UI = [
  'command',
  'engine',
  'reactor',
  'gunnery',
  'sensors',
  'quarters',
  'galley',
  'workshop',
  'cargo',
  'hangar',
];
import { drawCrewFigure, drawCarriedFigure } from './vesselCrew.js';
import {
  clamp01,
  amber,
  amberB,
  consoleLayout,
  beginConsolePanel,
  endConsolePanel,
} from './consolePanel.js';

// per-lane amber intensity (same hue, different presence)
const TIER = { systems: 1, support: 0.74, structural: 0.46 };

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
      // the grade rides the tag (Grade Arc S5): the module's rung, always on
      if (m.grade) {
        drawText(ctx, '[' + m.grade + ']', x + 5 + tw + 8, y + 6, {
          scale: 1,
          color: amberB(0.6),
          align: 'left',
          baseline: 'top',
          tracking: 1,
        });
      }
    }
  }
}

// Glowing amber hull outline traced around the emergent silhouette.
function drawHull(ctx, ship, occ, cx, cy, glow, t, crew) {
  // connector doors open as a crew walks through: each bottom-corner door recedes
  // UP by how close the nearest WALKING crew is to that corner, shut otherwise.
  // Stationed / idle crew don't trigger it.
  const walkers = (crew || []).filter((k) => k.state === 'walk' && !k.stored);
  const doorAt = (col, row) => {
    let o = 0;
    for (const k of walkers) {
      const d = Math.hypot(k.cc - col, k.cr - row);
      if (d < 1.3) o = Math.max(o, 1 - d / 1.3);
    }
    return o;
  };
  const edges = [];
  for (const m of ship) {
    // every module gets connector doors: the hull recedes UP at the bottom-left +
    // bottom-right corners (side walls only) to open. The bottom border is untouched.
    const csz = cx(m.col + 1) - cx(m.col);
    const dh = Math.min(cy(m.row + m.h) - cy(m.row) - 2, csz * 1.35);
    const botR = m.row + m.h - 1;
    const dyL = doorAt(m.col, botR) * dh; // bottom-left door
    const dyR = doorAt(m.col + m.w, botR) * dh; // bottom-right door
    const leftDoor = (c, r) => r === botR && c === m.col;
    const rightDoor = (c, r) => r === botR && c === m.col + m.w - 1;
    for (let c = m.col; c < m.col + m.w; c++)
      for (let r = m.row; r < m.row + m.h; r++) {
        if (!hasCell(occ, c, r - 1)) edges.push([cx(c), cy(r), cx(c + 1), cy(r)]);
        if (!hasCell(occ, c, r + 1)) edges.push([cx(c), cy(r + 1), cx(c + 1), cy(r + 1)]);
        if (!hasCell(occ, c - 1, r)) {
          const yb = leftDoor(c, r) ? cy(r + 1) - dyL : cy(r + 1);
          edges.push([cx(c), cy(r), cx(c), yb]);
        }
        if (!hasCell(occ, c + 1, r)) {
          const yb = rightDoor(c, r) ? cy(r + 1) - dyR : cy(r + 1);
          edges.push([cx(c + 1), cy(r), cx(c + 1), yb]);
        }
      }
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

// The crew that live in the ship — rendered the same way as the npc-editor's
// crew view: every station manned by the real figure, a drop-target highlight on
// the module a carried crew will be sent to, and the carried one at the pointer.
function drawCrewLayer(ctx, ship, opts, cx, cy, cs) {
  const crew = opts.crew;
  if (!crew || !crew.length) return;
  const inset = cs * 0.16;
  const carry = opts.carry ?? -1;
  const dropMod = opts.dropMod ?? -1;

  // drop-target highlight on the module the carried crew will be sent to
  if (carry >= 0 && dropMod >= 0) {
    const m = ship[dropMod];
    ctx.strokeStyle = '#5fcf8a';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cx(m.col) + 1, cy(m.row) + 1, cs * m.w - 2, cs * m.h - 2);
  }

  // every crew at its station (skip the carried one + stored ones in the menu)
  for (let i = 0; i < crew.length; i++) {
    if (i === carry || crew[i].stored) continue;
    const k = crew[i];
    const m = ship[k.home];
    if (m && m.type === 'command' && k.state === 'work') {
      // COMMAND, AT STATION: stand the operator CENTERED on the raised platform,
      // BACK-ON to the viewscreen. platTop mirrors rCommand (0.79 of room height).
      // In transit (state 'walk') the figure falls through to the deck route below.
      const fx = cx(m.col + m.w / 2);
      const platTop = cy(m.row) + m.h * cs * 0.79;
      drawCrewFigure(ctx, { ...k, heading: 0 }, fx, platTop, cs * 0.088, 2);
    } else if (m && m.type === 'reactor' && k.state === 'work') {
      // REACTOR, AT STATION: back-on at the console, lifted onto the small dais
      // (platTop mirrors rReactor's 0.8) so the walkway/deck stays clear.
      const fx = cx(m.col + m.w / 2);
      const platTop = cy(m.row) + m.h * cs * 0.8;
      drawCrewFigure(ctx, { ...k, heading: 0 }, fx, platTop, cs * 0.088, 2);
    } else {
      drawCrewFigure(ctx, k, cx(k.cc), cy(k.cr + 1) - inset, cs * 0.088, 2);
    }
  }

  // carried crew: held by the crown, swaying into the drag, springing upright
  if (carry >= 0 && opts.carryLift) {
    const L = opts.carryLift;
    drawCarriedFigure(ctx, cx(L.x), cy(L.y), cs * 0.105, L.sway, L.strug, L.t, 2);
  }
}

// ── bottom portrait strip ────────────────────────────────────────────────────
// a horizontally-scrolling row of starfarer (crew/NPC) slots docked at the foot
// of the panel. The portraits ARE the NPCs: drag one up into a module to deploy
// it; drag a crew figure down here to store it. A deployed slot shows the module
// it's manning. Portraits aren't authored yet, so each slot is a placeholder
// head-and-shoulders silhouette. Host drives:
//   opts.portraits     = [{ callsign, placed, moduleName, injured }]  (index-aligned with crew)
//   opts.portraitScroll = px        (clamped here; range handed back via layout)
//   opts.storeHint     = bool       (a carried crew is hovering the strip)
function drawPortraitStrip(ctx, L, opts, stripY, stripH) {
  const { x0, w } = L;
  const list = opts.portraits || [];
  const x = x0 + 2,
    sw = w - 4;

  // recessed dock backing + top separator (brightens when a crew can be stored)
  ctx.fillStyle = opts.storeHint ? 'rgba(24,17,5,0.7)' : 'rgba(8,6,3,0.62)';
  ctx.fillRect(x, stripY, sw, stripH);
  ctx.strokeStyle = opts.storeHint ? '#5fcf8a' : amber(0.32);
  ctx.lineWidth = opts.storeHint ? 2 : 1;
  ctx.beginPath();
  ctx.moveTo(x, stripY + 0.5);
  ctx.lineTo(x + sw, stripY + 0.5);
  ctx.stroke();

  // slot geometry
  const padY = 7;
  const labelH = GLYPH_H + 3;
  const iconH = stripH - padY * 2 - labelH;
  const iconW = Math.round(iconH * 0.82);
  const gap = 10;
  const padX = 12;
  const pitch = iconW + gap;
  const contentW = padX * 2 + (list.length ? list.length * pitch - gap : 0);
  const viewW = sw;
  const maxScroll = Math.max(0, contentW - viewW);
  const scroll = Math.max(0, Math.min(maxScroll, opts.portraitScroll || 0));
  opts.portraitScroll = scroll; // clamp back so the host stays in range

  // hand strip bounds + slot geometry + scroll range back for hit-testing
  opts.layout.strip = {
    x,
    y: stripY,
    w: sw,
    h: stripH,
    contentW,
    viewW,
    padX,
    pitch,
    iconW,
    scroll,
    count: list.length,
  };

  // clip slots to the dock, draw each (culling off-screen ones)
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, stripY, sw, stripH);
  ctx.clip();
  const top = stripY + padY;
  for (let i = 0; i < list.length; i++) {
    const ix = x + padX - scroll + i * pitch;
    if (ix + iconW < x || ix > x + sw) continue;
    drawPortraitSlot(ctx, ix, top, iconW, iconH, list[i]);
  }
  ctx.restore();

  // edge fades hint there's more to scroll
  if (contentW > viewW) {
    const fw = 22;
    const lf = ctx.createLinearGradient(x, 0, x + fw, 0);
    lf.addColorStop(0, 'rgba(8,6,3,0.92)');
    lf.addColorStop(1, 'rgba(8,6,3,0)');
    ctx.fillStyle = lf;
    ctx.fillRect(x, stripY + 1, fw, stripH - 1);
    const rf = ctx.createLinearGradient(x + sw - fw, 0, x + sw, 0);
    rf.addColorStop(0, 'rgba(8,6,3,0)');
    rf.addColorStop(1, 'rgba(8,6,3,0.92)');
    ctx.fillStyle = rf;
    ctx.fillRect(x + sw - fw, stripY + 1, fw, stripH - 1);
  }
}

// one portrait slot. Placed → bright frame + silhouette, label = the module it
// mans. Stored → dim (available), label = the starfarer's callsign.
function drawPortraitSlot(ctx, ix, iy, iw, ih, entry) {
  const placed = !!entry.placed;
  if (placed) {
    ctx.fillStyle = 'rgba(60,42,12,0.5)';
    ctx.fillRect(ix, iy, iw, ih);
  } else {
    ctx.fillStyle = 'rgba(20,14,5,0.85)';
    ctx.fillRect(ix, iy, iw, ih);
  }
  // AN INJURED HAND READS AS INJURED wherever they stand (Unification S3):
  // the frame burns the hurt red the cavern pips use, so the strip answers
  // "who is hurt" at a glance -- the next zero is death for them, no roll.
  ctx.strokeStyle = entry.injured ? 'rgba(255,90,74,0.85)' : amber(placed ? 0.72 : 0.32);
  ctx.lineWidth = placed || entry.injured ? 1.5 : 1;
  ctx.strokeRect(ix + 0.5, iy + 0.5, iw - 1, ih - 1);

  const cx = ix + iw / 2;
  if (entry.portrait) {
    // real portrait: drawn at the slot's muted key (dim idle, brighter when placed)
    ctx.save();
    ctx.beginPath();
    ctx.rect(ix, iy, iw, ih);
    ctx.clip();
    ctx.globalAlpha = placed ? 0.9 : 0.6;
    const pimg = entry.portrait;
    const pscale = Math.max(iw / pimg.width, ih / pimg.height); // cover, keep aspect ratio
    const pdw = pimg.width * pscale,
      pdh = pimg.height * pscale;
    ctx.drawImage(pimg, ix + (iw - pdw) / 2, iy + (ih - pdh) * 0.3, pdw, pdh); // bias to keep the head
    ctx.restore();
  } else {
    const sil = placed ? 0.6 : 0.3;
    const headR = ih * 0.19;
    const headY = iy + ih * 0.4;
    ctx.fillStyle = amberB(sil);
    ctx.beginPath();
    ctx.arc(cx, headY, headR, 0, Math.PI * 2);
    ctx.fill();
    const shY = headY + headR * 1.05;
    const shW = iw * 0.66;
    ctx.beginPath();
    ctx.moveTo(cx - shW * 0.24, shY);
    ctx.lineTo(cx + shW * 0.24, shY);
    ctx.lineTo(cx + shW * 0.5, iy + ih - 1);
    ctx.lineTo(cx - shW * 0.5, iy + ih - 1);
    ctx.closePath();
    ctx.fill();
  }

  const label = placed ? entry.moduleName || '' : entry.callsign || '';
  if (label) {
    const lw = measureText(label, { scale: 1, tracking: 1 }).w;
    drawText(ctx, label, Math.round(cx - lw / 2), iy + ih + 2, {
      scale: 1,
      color: entry.injured ? '#ff5a4a' : amberB(placed ? 0.88 : 0.5),
      align: 'left',
      baseline: 'top',
      tracking: 1,
    });
  }
}

// ── BUILD subtab: CREW/BUILD toggle, module palette, placement ghost ──────────

// CREW | BUILD pill toggle, pinned at the top of the content viewport. Hands its
// hit-rects back via opts.layout.tabs so the host can switch on tap.
function drawTabToggle(ctx, L, opts, tab) {
  const pillW = 72,
    pillH = 22,
    gap = 6;
  const x = L.cvX0 + (L.cvW - (pillW * 2 + gap)) / 2;
  const y = L.cvY0 + 6;
  opts.layout.tabs = {
    crew: { x, y, w: pillW, h: pillH },
    build: { x: x + pillW + gap, y, w: pillW, h: pillH },
  };
  const pill = (label, px, on) => {
    ctx.fillStyle = on ? amberB(0.18) : 'rgba(8,6,3,0.72)';
    ctx.fillRect(px, y, pillW, pillH);
    ctx.strokeStyle = on ? amberB(0.85) : amber(0.32);
    ctx.lineWidth = on ? 1.5 : 1;
    ctx.strokeRect(px + 0.5, y + 0.5, pillW - 1, pillH - 1);
    drawText(ctx, label, px + pillW / 2, y + (pillH - GLYPH_H) / 2, {
      scale: 1,
      align: 'center',
      color: on ? amberB(0.95) : amber(0.6),
    });
  };
  pill('CREW', x, tab !== 'BUILD');
  pill('BUILD', x + pillW + gap, tab === 'BUILD');
}

// the placement ghost: translucent footprint at the snapped cell, green=valid,
// red=invalid. ghost = { col, row, w, h, valid }.
function drawBuildGhost(ctx, ghost, cx, cy, cs) {
  if (!ghost) return;
  const x = cx(ghost.col),
    y = cy(ghost.row);
  const w = cs * ghost.w,
    h = cs * ghost.h;
  ctx.fillStyle = ghost.valid ? 'rgba(95,207,138,0.22)' : 'rgba(224,90,90,0.22)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = ghost.valid ? '#5fcf8a' : '#e05a5a';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
}

// the BUILD palette: a horizontally-scrolling row of module chips at the foot,
// one per catalog type. Amber-monochrome by lane tier (never hue, matching the
// schematic). Hands its geometry back via opts.layout.palette for the host.
function drawBuildPalette(ctx, L, opts, bandY, bandH) {
  const { x0, w } = L;
  const x = x0 + 2,
    sw = w - 4;
  const types = Object.keys(MODULES);

  ctx.fillStyle = opts.removeHint ? 'rgba(40,14,14,0.8)' : 'rgba(8,6,3,0.72)';
  ctx.fillRect(x, bandY, sw, bandH);
  ctx.strokeStyle = opts.removeHint ? '#e05a5a' : amber(0.32);
  ctx.lineWidth = opts.removeHint ? 2 : 1;
  ctx.beginPath();
  ctx.moveTo(x, bandY + 0.5);
  ctx.lineTo(x + sw, bandY + 0.5);
  ctx.stroke();

  const padY = 7;
  const labelH = GLYPH_H + 3;
  const chipH = bandH - padY * 2 - labelH;
  const chipW = Math.round(chipH * 1.15);
  const gap = 10;
  const padX = 12;
  const pitch = chipW + gap;
  const contentW = padX * 2 + types.length * pitch - gap;
  const viewW = sw;
  const maxScroll = Math.max(0, contentW - viewW);
  const scroll = Math.max(0, Math.min(maxScroll, opts.buildScroll || 0));
  opts.buildScroll = scroll;

  opts.layout.palette = {
    x,
    y: bandY,
    w: sw,
    h: bandH,
    contentW,
    viewW,
    padX,
    pitch,
    chipW,
    scroll,
    count: types.length,
    types,
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, bandY, sw, bandH);
  ctx.clip();
  const top = bandY + padY;
  for (let i = 0; i < types.length; i++) {
    const ix = x + padX - scroll + i * pitch;
    if (ix + chipW < x || ix > x + sw) continue;
    const def = MODULES[types[i]];
    const tier = TIER[def.lane] || 0.6;
    // a PLACED graded module's chip changes job (Grade Arc S5): its grade
    // letter fills the face and a plain tap UPGRADES it -- free for now
    // (Mac, Q11); structural chips keep stacking.
    // ── THE CHIP WEARS THE MODULE (Module Unlock Arc S3, Mac) ──────────────
    // The face draws the REAL room interior, the same renderer the ship grid
    // uses, so a chip looks like the thing it builds instead of a letter. The
    // GRADE sits top-left. A LOCKED type is drawn dark and unlit with its
    // unlock price, because it is not yet yours.
    const type = types[i];
    const owned = opts.unlocks ? opts.unlocks[type] : null;
    const locked = GRADED_TYPES_UI.includes(type) && !owned;
    ctx.fillStyle = amberB(0.1 * tier + 0.04);
    ctx.fillRect(ix, top, chipW, chipH);
    ctx.save();
    ctx.globalAlpha = locked ? 0.22 : 1;
    drawRoomInterior(ctx, type, ix, top, chipW, chipH, opts.t || 0);
    ctx.restore();
    ctx.strokeStyle = locked ? 'rgba(150,108,58,0.35)' : amberB(0.6 * tier + 0.2);
    ctx.lineWidth = 1;
    ctx.strokeRect(ix + 0.5, top + 0.5, chipW - 1, chipH - 1);
    if (owned) {
      // the grade, top-left, over its own plate so the room art cannot eat it
      const gw = measureText(String(owned), { scale: 1, tracking: 1 }).w;
      ctx.fillStyle = 'rgba(12,8,3,0.78)';
      ctx.fillRect(ix + 1, top + 1, gw + 5, GLYPH_H + 4);
      drawText(ctx, String(owned), ix + 3, top + 3, {
        scale: 1,
        color: amberB(0.95),
        align: 'left',
        baseline: 'top',
        tracking: 1,
      });
    } else if (locked) {
      const cost = opts.nextCost ? opts.nextCost[type] : null;
      if (cost) {
        const label = cost.qty + ' ' + String(cost.id).toUpperCase();
        const lw = measureText(label, { scale: 1, tracking: 1 }).w;
        drawText(ctx, label, Math.round(ix + chipW / 2 - lw / 2), top + chipH / 2 - GLYPH_H / 2, {
          scale: 1,
          color: amber(0.66),
          align: 'left',
          baseline: 'top',
          tracking: 1,
        });
      }
    }
    drawText(ctx, def.name, ix + chipW / 2, top + chipH + 2, {
      scale: 1,
      align: 'center',
      color: amber(0.62),
    });
  }
  ctx.restore();

  if (contentW > viewW) {
    const fw = 22;
    const lf = ctx.createLinearGradient(x, 0, x + fw, 0);
    lf.addColorStop(0, 'rgba(8,6,3,0.92)');
    lf.addColorStop(1, 'rgba(8,6,3,0)');
    ctx.fillStyle = lf;
    ctx.fillRect(x, bandY + 1, fw, bandH - 1);
    const rf = ctx.createLinearGradient(x + sw - fw, 0, x + sw, 0);
    rf.addColorStop(0, 'rgba(8,6,3,0)');
    rf.addColorStop(1, 'rgba(8,6,3,0.92)');
    ctx.fillStyle = rf;
    ctx.fillRect(x + sw - fw, bandY + 1, fw, bandH - 1);
  }
}

/**
 * The schematic is drawn at a fixed readable cell size and can be PANNED (clamped)
 * so a larger assembly scrolls within the viewport. opts.view {x,y} is clamped
 * in place each frame.
 * @param {object} cfg    a cockpit-HUD device profile (uses barH, glow, accentW, labelScale)
 * @param {Array}  ship   modules [{type,col,row,w,h}] (prototypes/vessel.js model)
 * @param {object} opts   { progress: 0..1, title, view:{x,y} }
 */
export function renderShipPanel(ctx, W, H, cfg, ship, opts = {}) {
  const prog = opts.progress != null ? opts.progress : 1;
  if (clamp01(prog) <= 0.001) return;
  const P = PALETTE;
  const view = opts.view || (opts.view = { x: 0, y: 0 });
  const t = opts.t || 0;
  const tab = opts.tab || 'CREW';
  const L = consoleLayout(W, H, cfg, prog);
  const { x0, w, cvX0, cvW, cvY0, cvY1, cvH, glow, panelTop, panelTopFull } = L;

  // reserve a band at the foot of the content for the scrolling portrait strip;
  // the schematic centres + clips to the area above it.
  const hasStrip = (opts.portraits && opts.portraits.length) || opts.showPortraits;
  const wantBand = tab === 'BUILD' || hasStrip;
  const stripH = wantBand ? Math.round(Math.min(108, Math.max(76, cvH * 0.17))) : 0;
  const schemH = cvH - stripH;
  const schemY1 = cvY0 + schemH;

  // fixed, readable cell size
  const cs = Math.max(28, Math.min(cvW / 9, 52));

  // The whole BUILD GRID is the canvas (freedom to build everywhere): centre it
  // in the viewport, pan over it clamped to the grid bounds + a cell of margin.
  const gridPxW = GRID_COLS * cs;
  const gridPxH = GRID_ROWS * cs;
  const mg = cs;
  const limX = Math.max(0, (gridPxW - cvW) / 2) + mg;
  const limY = Math.max(0, (gridPxH - schemH) / 2) + mg;
  view.x = Math.max(-limX, Math.min(limX, view.x || 0));
  view.y = Math.max(-limY, Math.min(limY, view.y || 0));

  const baseX = cvX0 + (cvW - gridPxW) / 2 + view.x; // cell 0 x
  const baseY = cvY0 + (schemH - gridPxH) / 2 + view.y; // cell 0 y
  const cx = (c) => baseX + c * cs;
  const cy = (r) => baseY + r * cs;

  // hand the layout back so the host can map pointer ↔ cell + hit-test rooms
  opts.layout = { baseX, baseY, cs, x0, w, cvY0, cvY1, cvH, panelTop, panelTopFull };

  const count = ship.filter((m) => MODULES[m.type].lane !== 'structural').length + ' MODULES';
  beginConsolePanel(ctx, L, { title: opts.title || 'SHIP', rightLabel: count });

  // ── schematic, clipped to the content viewport, pannable ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 2, cvY0, w - 4, schemH);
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
  drawHull(ctx, ship, occ, cx, cy, glow, t, opts.crew);
  if (tab === 'BUILD') drawBuildGhost(ctx, opts.buildGhost, cx, cy, cs);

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

  // the crew that live in the ship (on top of the rooms, under the edge fades)
  if (tab === 'CREW' && opts.crew) drawCrewLayer(ctx, ship, opts, cx, cy, cs);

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

  if (stripH > 0) {
    if (tab === 'BUILD') drawBuildPalette(ctx, L, opts, schemY1, stripH);
    else drawPortraitStrip(ctx, L, opts, schemY1, stripH);
  }
  // the info popup is an OVERLAY, drawn last over whatever the panel shows --
  // never a replacement for the strip beneath it
  if (opts.info) drawModuleInfo(ctx, L, opts.info);

  drawTabToggle(ctx, L, opts, tab);

  endConsolePanel(ctx, L);
}

// ── THE MODULE INFO POPUP (Module Unlock Arc S3) ─────────────────────────────
// Opened by DOUBLE-tapping a chip. Says what the module is, what this run owns
// of it, what the next step costs, and whether anybody is working it. Any tap
// dismisses it, so it never traps the player.
function drawModuleInfo(ctx, L, info) {
  const w = Math.min(190, L.w - 24),
    h = 92;
  const x = Math.round(L.x + (L.w - w) / 2),
    y = Math.round(L.y + (L.h - h) / 2);
  ctx.fillStyle = 'rgba(8,5,2,0.93)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = amberB(0.7);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  drawText(ctx, info.name, x + 8, y + 8, {
    scale: 2,
    color: amberB(0.95),
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });
  const lines = info.structural
    ? ['STRUCTURAL', 'ALWAYS AVAILABLE', 'NO SEAT, NO GRADE']
    : [
        info.grade ? 'GRADE ' + info.grade : 'LOCKED',
        info.next
          ? (info.grade ? 'NEXT ' + info.next.grade : 'UNLOCK') +
            ': ' +
            info.next.qty +
            ' ' +
            String(info.next.id).toUpperCase()
          : 'AT THE CEILING',
        info.placed ? (info.seated ? 'MANNED' : 'INSTALLED, UNMANNED') : 'NOT INSTALLED',
      ];
  let ly = y + 8 + GLYPH_H * 2 + 6;
  for (const line of lines) {
    drawText(ctx, line, x + 8, ly, {
      scale: 1,
      color: amber(0.72),
      align: 'left',
      baseline: 'top',
      tracking: 1,
    });
    ly += GLYPH_H + 4;
  }
}
