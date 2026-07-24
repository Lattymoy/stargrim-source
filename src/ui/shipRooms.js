/**
 * Ship-room interiors — the detail layer for the SHIP panel.
 *
 * Each module type gets a distinctive side-view cutaway drawn in the cockpit
 * HUD's amber theme: real equipment (a pulsing reactor core, an engine turbine,
 * a captain's console + viewport, bunks, a cannon, a radar scope, a galley
 * range, a med bed with vitals, cargo crates, a morph cradle) and a little amber
 * crew figure tinkering at the station. Everything animates off a shared clock
 * `t` (seconds) so the ship reads as alive and manned.
 *
 * Pure drawing, scaled to the room rect. Amber-monochrome — distinction comes
 * from silhouette + motion, never hue. Dispatched from ship-panel.js drawModule.
 */

import { PALETTE } from './cockpitHud.js';
import { makePalette, buildWalker, renderRoverSprite } from '../morph/rover.js';

const _P = PALETTE;
const TAU = Math.PI * 2;
function A(a) {
  return 'rgba(247,179,77,' + a.toFixed(3) + ')';
}
function AB(a) {
  return 'rgba(255,213,132,' + a.toFixed(3) + ')';
}
function warm(a) {
  return 'rgba(18,13,6,' + a.toFixed(3) + ')';
}
function pulse(t, sp, ph) {
  return 0.5 + 0.5 * Math.sin(t * sp + ph);
}

// ── shared primitives ─────────────────────────────────────────────────────

function deck(ctx, x, fy, w) {
  ctx.strokeStyle = AB(0.55);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, fy);
  ctx.lineTo(x + w, fy);
  ctx.stroke();
  ctx.strokeStyle = A(0.18);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, fy + 2);
  ctx.lineTo(x + w, fy + 2);
  ctx.stroke();
}

// a small floor console box (the workstation the crew leans into)
function console2(ctx, x, fy, w, h, t, seed) {
  ctx.fillStyle = warm(0.8);
  ctx.fillRect(x, fy - h, w, h);
  ctx.strokeStyle = A(0.6);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, fy - h + 0.5, w - 1, h - 1);
  // angled lit top
  ctx.fillStyle = AB(0.3 + 0.4 * pulse(t, 4, seed));
  ctx.beginPath();
  ctx.moveTo(x, fy - h);
  ctx.lineTo(x + w, fy - h);
  ctx.lineTo(x + w - h * 0.5, fy - h - h * 0.45);
  ctx.lineTo(x + h * 0.3, fy - h - h * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = AB(0.6);
  ctx.stroke();
}

// a proper control console (centred at cx, base at baseY): cabinet, two lit
// readout panels flanking the operator, a slanted control surface, indicator lights
function consolePro(ctx, cx, baseY, w, h, t) {
  const l = cx - w / 2;
  const top = baseY - h;
  // cabinet body
  ctx.fillStyle = warm(0.85);
  ctx.fillRect(l, top, w, h);
  ctx.strokeStyle = A(0.5);
  ctx.lineWidth = 1;
  ctx.strokeRect(l + 0.5, top + 0.5, w - 1, h - 1);
  // two lit readout panels on the front, flanking where the operator stands
  const pw = w * 0.22;
  const ph = h * 0.5;
  const py = top + h * 0.22;
  for (const px of [l + w * 0.06, l + w * 0.72]) {
    const g = ctx.createLinearGradient(0, py, 0, py + ph);
    g.addColorStop(0, AB(0.45 + 0.3 * pulse(t, 3, px)));
    g.addColorStop(1, A(0.16));
    ctx.fillStyle = g;
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = AB(0.55);
    ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    const ly = py + 1 + ((t * 12 + px) % Math.max(1, ph - 2));
    ctx.strokeStyle = AB(0.4);
    ctx.beginPath();
    ctx.moveTo(px + 1, ly);
    ctx.lineTo(px + pw - 1, ly);
    ctx.stroke();
  }
  // slanted lit control surface across the top
  ctx.fillStyle = AB(0.3 + 0.3 * pulse(t, 4, 2));
  ctx.beginPath();
  ctx.moveTo(l, top);
  ctx.lineTo(l + w, top);
  ctx.lineTo(l + w - 3, top - h * 0.3);
  ctx.lineTo(l + 3, top - h * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = AB(0.55);
  ctx.stroke();
  // indicator lights along the control surface
  for (let d = 0; d < 5; d++) {
    ctx.fillStyle = AB(0.35 + 0.5 * pulse(t, 5, d * 1.3));
    ctx.fillRect(l + 3 + d * ((w - 6) / 5), top - h * 0.22, 2, 2);
  }
}

// a soft light pool cast on the deck by a glowing fixture
function floorGlow(ctx, cxp, floorY, rw, intensity, t, seed) {
  const f = 0.55 + 0.45 * pulse(t, 3, seed);
  const g = ctx.createRadialGradient(cxp, floorY, 1, cxp, floorY, rw);
  g.addColorStop(0, A(0.22 * intensity * f));
  g.addColorStop(1, A(0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cxp, floorY, rw, rw * 0.4, 0, 0, TAU);
  ctx.fill();
}

// ── room interiors ────────────────────────────────────────────────────────

function rReactor(ctx, x, y, w, h, fy, t) {
  const cxp = x + w * 0.5;
  const cyp = y + h * 0.4;
  const R = Math.min(w, h) * 0.26;
  const f = pulse(t, 1.8, 0);
  const HOT = (a) => 'rgba(255,247,228,' + a.toFixed(3) + ')';

  // room bloom thrown by the core
  const bg = ctx.createRadialGradient(cxp, cyp, 1, cxp, cyp, R * 3);
  bg.addColorStop(0, AB(0.5 + 0.3 * f));
  bg.addColorStop(0.5, A(0.22 * (0.6 + 0.4 * f)));
  bg.addColorStop(1, A(0));
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // mount — braces from the ceiling corners to the ring, a stem to the console
  ctx.strokeStyle = A(0.5);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.14, y + h * 0.12);
  ctx.lineTo(cxp - R * 0.62, cyp - R * 0.95);
  ctx.moveTo(x + w * 0.86, y + h * 0.12);
  ctx.lineTo(cxp + R * 0.62, cyp - R * 0.95);
  ctx.stroke();
  const stemTop = cyp + R * 1.05;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cxp, stemTop);
  ctx.lineTo(cxp, fy);
  ctx.stroke();
  for (let p = 0; p < 4; p++) {
    const fr = (t * 0.7 + p / 4) % 1;
    const py = stemTop + fr * (fy - stemTop);
    ctx.fillStyle = HOT(0.85 * (1 - fr * 0.5));
    ctx.fillRect(cxp - 2, py, 4, 5);
  }

  // core body — a glowing orb
  const core = ctx.createRadialGradient(cxp, cyp, 1, cxp, cyp, R);
  core.addColorStop(0, AB(0.92));
  core.addColorStop(0.55, A(0.6));
  core.addColorStop(1, A(0.38));
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cxp, cyp, R, 0, TAU);
  ctx.fill();
  // corona striations (rotating, flicker)
  const NUM = 24;
  for (let i = 0; i < NUM; i++) {
    const a = (i / NUM) * TAU + t * 0.12;
    const len = R * (0.5 + 0.45 * pulse(t, 1.1, i * 1.7));
    ctx.strokeStyle = AB(0.6 * (0.4 + 0.6 * pulse(t, 0.9, i)));
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cxp + Math.cos(a) * R * 0.34, cyp + Math.sin(a) * R * 0.34);
    ctx.lineTo(cxp + Math.cos(a) * len, cyp + Math.sin(a) * len);
    ctx.stroke();
  }
  // searing hot centre (concentrated)
  const hot = ctx.createRadialGradient(cxp, cyp, 0.5, cxp, cyp, R * 0.48);
  hot.addColorStop(0, HOT(1));
  hot.addColorStop(0.4, AB(0.95));
  hot.addColorStop(1, A(0));
  ctx.fillStyle = hot;
  ctx.beginPath();
  ctx.arc(cxp, cyp, R * 0.48, 0, TAU);
  ctx.fill();

  // heavy containment ring (segmented torus) around the core
  const RR = R * 1.1;
  const SEG = 8;
  ctx.lineWidth = R * 0.22;
  ctx.strokeStyle = warm(0.82);
  for (let s = 0; s < SEG; s++) {
    const a0 = (s / SEG) * TAU + 0.09;
    const a1 = ((s + 1) / SEG) * TAU - 0.09;
    ctx.beginPath();
    ctx.arc(cxp, cyp, RR, a0, a1);
    ctx.stroke();
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = AB(0.4);
  for (let s = 0; s < SEG; s++) {
    const a0 = (s / SEG) * TAU + 0.12;
    const a1 = ((s + 1) / SEG) * TAU - 0.12;
    ctx.beginPath();
    ctx.arc(cxp, cyp, RR - R * 0.1, a0, a1);
    ctx.stroke();
  }
  ctx.fillStyle = AB(0.7);
  for (let s = 0; s < SEG; s++) {
    const a = (s / SEG) * TAU;
    ctx.beginPath();
    ctx.arc(cxp + Math.cos(a) * RR, cyp + Math.sin(a) * RR, 1.7, 0, TAU);
    ctx.fill();
  }

  // crackling arcs bridging the core rim across the ring (flicker) — on top
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    if (pulse(t, 0.32 + i * 0.08, i * 4.3) < 0.55) continue;
    const a = (i / 8) * TAU + t * 0.25;
    const r0 = R * 0.9;
    const r1 = RR + R * 0.06;
    const x0 = cxp + Math.cos(a) * r0;
    const y0 = cyp + Math.sin(a) * r0;
    const x1 = cxp + Math.cos(a) * r1;
    const y1 = cyp + Math.sin(a) * r1;
    const xm = (x0 + x1) * 0.5 + Math.cos(a + 1.5) * 3.5;
    const ym = (y0 + y1) * 0.5 + Math.sin(a + 1.5) * 3.5;
    ctx.strokeStyle = HOT(0.9);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(xm, ym);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  deck(ctx, x, fy, w);

  // a small raised dais keeps the operator off the walkway; the control console
  // sits on it. The operator stands on the lit top (lifted in drawCrewLayer).
  const platTop = y + h * 0.8;
  const ptw = w * 0.44;
  const pl = cxp - ptw / 2;
  const pr = cxp + ptw / 2;
  ctx.fillStyle = warm(0.85);
  ctx.fillRect(pl, platTop, ptw, fy - platTop);
  ctx.strokeStyle = A(0.5);
  ctx.lineWidth = 1;
  ctx.strokeRect(pl + 0.5, platTop + 0.5, ptw - 1, fy - platTop - 1);
  const stepH = h * 0.04;
  ctx.fillStyle = warm(0.82);
  ctx.fillRect(pl - w * 0.05, fy - stepH, ptw + w * 0.1, stepH);
  ctx.strokeStyle = AB(0.4);
  ctx.beginPath();
  ctx.moveTo(pl - w * 0.05, fy - stepH + 0.5);
  ctx.lineTo(pr + w * 0.05, fy - stepH + 0.5);
  ctx.stroke();
  ctx.strokeStyle = AB(0.78);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(pl - 2, platTop);
  ctx.lineTo(pr + 2, platTop);
  ctx.stroke();
  floorGlow(ctx, cxp, fy, w * 0.38, 0.7, t, 3);
  consolePro(ctx, cxp, platTop, ptw * 0.92, h * 0.12, t);
}

function rEngine(ctx, x, y, w, h, fy, t) {
  deck(ctx, x, fy, w);
  // turbine drum (left, compact)
  const dx = x + w * 0.07;
  const dw = w * 0.26;
  const dy = fy - h * 0.36;
  const dh = h * 0.4;
  ctx.fillStyle = warm(0.7);
  ctx.fillRect(dx, dy, dw, dh);
  ctx.strokeStyle = A(0.6);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1);
  for (let i = 1; i < 4; i++) {
    ctx.strokeStyle = A(0.3);
    ctx.beginPath();
    ctx.moveTo(dx + (dw / 4) * i, dy + 2);
    ctx.lineTo(dx + (dw / 4) * i, dy + dh - 2);
    ctx.stroke();
  }
  // coolant pipes from the drum top up to the ceiling (clear of the crew)
  ctx.strokeStyle = A(0.42);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(dx + dw * 0.35, dy);
  ctx.lineTo(dx + dw * 0.35, y + h * 0.14);
  ctx.moveTo(dx + dw * 0.7, dy);
  ctx.lineTo(dx + dw * 0.7, y + h * 0.14);
  ctx.stroke();
  // spinning fan at the drum's aft face
  const fcx = dx + dw + h * 0.16;
  const fcy = dy + dh * 0.5;
  const fr = Math.min(dh * 0.48, h * 0.14);
  ctx.save();
  ctx.translate(fcx, fcy);
  ctx.rotate(t * 3.2);
  ctx.strokeStyle = AB(0.7);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 5; i++) {
    ctx.rotate(TAU / 5);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(fr, fr * 0.34);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = A(0.5);
  ctx.beginPath();
  ctx.arc(fcx, fcy, fr, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = A(0.45 + 0.4 * pulse(t, 6, 1));
  ctx.beginPath();
  ctx.arc(fcx, fcy, fr * 0.22, 0, TAU); // hub
  ctx.fill();
  // console + crew on the right, clear of the fan
  console2(ctx, x + w * 0.78, fy, w * 0.18, h * 0.2, t, 5);
}

function rCommand(ctx, x, y, w, h, fy, t) {
  // LARGE forward viewscreen — the bridge's window on space (the dominant back wall)
  const svx = x + w * 0.09,
    svy = y + h * 0.08;
  const svw = w * 0.82,
    svh = h * 0.46;
  ctx.fillStyle = warm(0.9); // dark screen well
  ctx.fillRect(svx, svy, svw, svh);
  // drifting starfield inside the screen
  for (let i = 0; i < 16; i++) {
    const sx = svx + 3 + ((i * 73.7 + t * 7) % (svw - 6));
    const sy = svy + 3 + ((i * 41.3) % (svh - 6));
    ctx.fillStyle = AB(0.35 + 0.45 * pulse(t, 5, i));
    ctx.fillRect(sx, sy, 1.4, 1.4);
  }
  // a faint horizon/planet-limb glow low in the screen
  ctx.fillStyle = AB(0.08);
  ctx.fillRect(svx, svy + svh * 0.72, svw, svh * 0.28);
  // screen frame + inner scan line
  ctx.strokeStyle = A(0.6);
  ctx.lineWidth = 1;
  ctx.strokeRect(svx + 0.5, svy + 0.5, svw - 1, svh - 1);
  ctx.strokeStyle = AB(0.45);
  ctx.strokeRect(svx + 2.5, svy + 2.5, svw - 5, svh - 5);

  deck(ctx, x, fy, w);

  // RAISED COMMAND PLATFORM (dais) — centered; the operator stands on the top
  // surface (feet land at platTop; drawCrewLayer lifts the COMMAND figure to match).
  const platTop = y + h * 0.79;
  const pcx = x + w * 0.5;
  const ptw = w * 0.5;
  const pl = pcx - ptw / 2,
    pr = pcx + ptw / 2;
  // main riser (front face of the raised platform)
  ctx.fillStyle = warm(0.8);
  ctx.fillRect(pl, platTop, ptw, fy - platTop);
  ctx.strokeStyle = A(0.55);
  ctx.lineWidth = 1;
  ctx.strokeRect(pl + 0.5, platTop + 0.5, ptw - 1, fy - platTop - 1);
  // a lower step at the base (two-tier dais)
  const stepH = h * 0.05;
  ctx.fillStyle = warm(0.82);
  ctx.fillRect(pl - w * 0.07, fy - stepH, ptw + w * 0.14, stepH);
  ctx.strokeStyle = AB(0.45);
  ctx.beginPath();
  ctx.moveTo(pl - w * 0.07, fy - stepH + 0.5);
  ctx.lineTo(pr + w * 0.07, fy - stepH + 0.5);
  ctx.stroke();
  // lit platform top surface (the line the operator stands on)
  ctx.strokeStyle = AB(0.78);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(pl - 2, platTop);
  ctx.lineTo(pr + 2, platTop);
  ctx.stroke();
  // platform underglow
  floorGlow(ctx, pcx, fy, w * 0.4, 0.7, t, 3);
}

function rQuarters(ctx, x, y, w, h, fy, _t) {
  deck(ctx, x, fy, w);
  // stacked bunks
  const bx = x + w * 0.12;
  const bw = w * 0.5;
  ctx.strokeStyle = A(0.6);
  ctx.lineWidth = 1.3;
  for (let k = 0; k < 2; k++) {
    const by = fy - h * (0.2 + k * 0.34);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + bw, by);
    ctx.stroke();
    // mattress + pillow
    ctx.fillStyle = A(0.12);
    ctx.fillRect(bx, by - h * 0.1, bw, h * 0.1);
    ctx.strokeStyle = AB(0.55);
    ctx.beginPath();
    ctx.moveTo(bx + 2, by - h * 0.05);
    ctx.lineTo(bx + bw * 0.22, by - h * 0.05);
    ctx.stroke();
    ctx.strokeStyle = A(0.6);
  }
  // bunk frame posts
  ctx.beginPath();
  ctx.moveTo(bx, fy);
  ctx.lineTo(bx, fy - h * 0.56);
  ctx.moveTo(bx + bw, fy);
  ctx.lineTo(bx + bw, fy - h * 0.56);
  ctx.stroke();
  // a locker
  ctx.strokeRect(x + w * 0.74, fy - h * 0.4, w * 0.16, h * 0.4);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.82, fy - h * 0.4);
  ctx.lineTo(x + w * 0.82, fy);
  ctx.stroke();
}

function rGunnery(ctx, x, y, w, h, fy, t) {
  deck(ctx, x, fy, w);
  // shell rack (far left): clean rounded-tip rounds in a rack
  ctx.lineWidth = 1.1;
  const rackX = x + w * 0.06;
  for (let i = 0; i < 3; i++) {
    const sx = rackX + i * w * 0.055;
    const sw = w * 0.032;
    ctx.fillStyle = warm(0.6);
    ctx.fillRect(sx, fy - h * 0.13, sw, h * 0.13);
    ctx.strokeStyle = AB(0.6);
    ctx.beginPath();
    ctx.moveTo(sx, fy);
    ctx.lineTo(sx, fy - h * 0.13);
    ctx.lineTo(sx + sw / 2, fy - h * 0.18);
    ctx.lineTo(sx + sw, fy - h * 0.13);
    ctx.lineTo(sx + sw, fy);
    ctx.stroke();
  }
  ctx.strokeStyle = A(0.4);
  ctx.beginPath();
  ctx.moveTo(rackX - w * 0.02, fy - h * 0.13);
  ctx.lineTo(rackX + w * 0.19, fy - h * 0.13);
  ctx.stroke();

  // mount pedestal at the pivot
  const px = x + w * 0.52;
  const py = fy - h * 0.26;
  ctx.strokeStyle = A(0.55);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(px - w * 0.09, fy);
  ctx.lineTo(px - w * 0.045, py);
  ctx.lineTo(px + w * 0.045, py);
  ctx.lineTo(px + w * 0.09, fy);
  ctx.stroke();

  // cannon (breech → barrel → muzzle) as one assembly, rotated about the pivot,
  // pointing up to open space so it never crosses the crew
  const recoil = Math.sin(t * 0.8) > 0.95 ? (Math.sin(t * 0.8) - 0.95) * 70 : 0;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-0.42);
  ctx.translate(-recoil, 0);
  const bt = h * 0.11;
  const bl = w * 0.34;
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = AB(0.7);
  ctx.fillStyle = warm(0.72);
  ctx.fillRect(-w * 0.07, -bt * 0.7, w * 0.1, bt * 1.4); // breech
  ctx.strokeRect(-w * 0.07, -bt * 0.7, w * 0.1, bt * 1.4);
  ctx.fillStyle = warm(0.6);
  ctx.fillRect(w * 0.03, -bt / 2, bl, bt); // barrel
  ctx.strokeRect(w * 0.03, -bt / 2, bl, bt);
  ctx.fillStyle = warm(0.72);
  ctx.fillRect(w * 0.03 + bl - w * 0.015, -bt * 0.78, w * 0.035, bt * 1.56); // muzzle
  ctx.strokeRect(w * 0.03 + bl - w * 0.015, -bt * 0.78, w * 0.035, bt * 1.56);
  if (recoil > 4) {
    ctx.fillStyle = AB(0.85);
    ctx.beginPath();
    ctx.arc(w * 0.03 + bl + w * 0.05, 0, bt * 0.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function rSensors(ctx, x, y, w, h, fy, t) {
  // radar scope with a sweeping line
  const cxp = x + w * 0.34;
  const cyp = y + h * 0.42;
  const R = Math.min(w, h) * 0.26;
  ctx.fillStyle = warm(0.7);
  ctx.beginPath();
  ctx.arc(cxp, cyp, R, 0, TAU);
  ctx.fill();
  for (let i = 1; i <= 2; i++) {
    ctx.strokeStyle = A(0.4);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cxp, cyp, (R / 2) * i, 0, TAU);
    ctx.stroke();
  }
  ctx.strokeStyle = AB(0.7);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cxp, cyp, R, 0, TAU);
  ctx.stroke();
  const ang = (t * 1.6) % TAU;
  const sg = ctx.createLinearGradient(cxp, cyp, cxp + Math.cos(ang) * R, cyp + Math.sin(ang) * R);
  sg.addColorStop(0, AB(0.6));
  sg.addColorStop(1, A(0));
  ctx.strokeStyle = sg;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cxp, cyp);
  ctx.lineTo(cxp + Math.cos(ang) * R, cyp + Math.sin(ang) * R);
  ctx.stroke();
  // a blip
  const bl = pulse(t, 3, 0);
  ctx.fillStyle = AB(bl);
  ctx.beginPath();
  ctx.arc(cxp + R * 0.4, cyp - R * 0.3, 1.6, 0, TAU);
  ctx.fill();
  deck(ctx, x, fy, w);
  floorGlow(ctx, cxp, fy, R * 1.5, 0.7, t, 1);
  console2(ctx, x + w * 0.68, fy, w * 0.24, h * 0.22, t, 6);
}

function rGalley(ctx, x, y, w, h, fy, t) {
  deck(ctx, x, fy, w);
  // counter + range
  const cx0 = x + w * 0.12;
  const cw = w * 0.5;
  const cy0 = fy - h * 0.22;
  ctx.fillStyle = warm(0.8);
  ctx.fillRect(cx0, cy0, cw, h * 0.22);
  ctx.strokeStyle = A(0.6);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(cx0 + 0.5, cy0 + 0.5, cw - 1, h * 0.22 - 1);
  // hotplate glow
  const hx = cx0 + cw * 0.85;
  ctx.fillStyle = A(0.3 + 0.4 * pulse(t, 4, 0));
  ctx.beginPath();
  ctx.ellipse(hx, cy0, cw * 0.12, h * 0.02, 0, 0, TAU);
  ctx.fill();
  // pot + steam
  ctx.strokeStyle = AB(0.7);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(hx - cw * 0.1, cy0 - h * 0.1, cw * 0.2, h * 0.1);
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.8 + i * 0.4) % 1;
    ctx.strokeStyle = A(0.5 * (1 - ph));
    ctx.beginPath();
    ctx.moveTo(hx + (i - 1) * cw * 0.05, cy0 - h * 0.1 - ph * h * 0.18);
    ctx.lineTo(
      hx + (i - 1) * cw * 0.05 + Math.sin(ph * 6) * 3,
      cy0 - h * 0.1 - ph * h * 0.18 - h * 0.05,
    );
    ctx.stroke();
  }
  // overhead cabinets
  ctx.strokeStyle = A(0.5);
  ctx.strokeRect(cx0, y + h * 0.12, cw, h * 0.12);
  ctx.beginPath();
  ctx.moveTo(cx0 + cw * 0.5, y + h * 0.12);
  ctx.lineTo(cx0 + cw * 0.5, y + h * 0.24);
  ctx.stroke();
  floorGlow(ctx, hx, fy, cw * 0.4, 0.7, t, 0);
}

function rMedbay(ctx, x, y, w, h, fy, t) {
  deck(ctx, x, fy, w);
  // med bed
  const bx = x + w * 0.1;
  const bw = w * 0.46;
  const by = fy - h * 0.24;
  ctx.fillStyle = A(0.1);
  ctx.fillRect(bx, by - h * 0.06, bw, h * 0.06);
  ctx.strokeStyle = AB(0.7);
  ctx.lineWidth = 1.3;
  ctx.strokeRect(bx, by - h * 0.06, bw, h * 0.06);
  ctx.strokeStyle = A(0.6);
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx, fy);
  ctx.moveTo(bx + bw, by);
  ctx.lineTo(bx + bw, fy);
  ctx.stroke();
  // vitals monitor with a heartbeat
  const sx = x + w * 0.62;
  const sw = w * 0.28;
  const sy = y + h * 0.16;
  const sh = h * 0.22;
  ctx.fillStyle = warm(0.85);
  ctx.fillRect(sx, sy, sw, sh);
  ctx.strokeStyle = AB(0.7);
  ctx.lineWidth = 1;
  ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
  ctx.strokeStyle = AB(0.85);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  const my = sy + sh * 0.55;
  for (let i = 0; i <= sw - 2; i++) {
    const u = (i / (sw - 2) + t * 0.5) % 1;
    let yy = 0;
    if (u > 0.45 && u < 0.6) yy = -Math.sin(((u - 0.45) / 0.15) * Math.PI) * sh * 0.32;
    if (i === 0) ctx.moveTo(sx + 1 + i, my + yy);
    else ctx.lineTo(sx + 1 + i, my + yy);
  }
  ctx.stroke();
  // a red-cross-like mark (amber) on the bed post
  ctx.strokeStyle = AB(0.6);
  ctx.beginPath();
  ctx.moveTo(bx + bw * 0.5, fy - h * 0.04);
  ctx.lineTo(bx + bw * 0.5, fy - h * 0.16);
  ctx.moveTo(bx + bw * 0.5 - h * 0.06, fy - h * 0.1);
  ctx.lineTo(bx + bw * 0.5 + h * 0.06, fy - h * 0.1);
  ctx.stroke();
  floorGlow(ctx, sx + sw * 0.5, fy, sw * 0.7, 0.6, t, 3);
}

// CARGO — the vessel's storage hold. A capacity-only module (no seat): a packed
// shelf rack of labeled containers. Build multiple to add storage capacity.
// Walkable, so it keeps the crew-driven hull doors.
function rCargo(ctx, x, y, w, h, fy, t) {
  deck(ctx, x, fy, w);
  const rl = x + w * 0.14;
  const rr = x + w * 0.86;
  const rw = rr - rl;
  const top = y + h * 0.2;
  const shelves = 3;
  const sh = (fy - top) / shelves;
  // rack uprights
  ctx.strokeStyle = warm(0.7);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rl, top);
  ctx.lineTo(rl, fy);
  ctx.moveTo(rr, top);
  ctx.lineTo(rr, fy);
  ctx.stroke();
  // shelves packed with labeled containers
  for (let s = 0; s < shelves; s++) {
    const sy = top + s * sh;
    ctx.strokeStyle = A(0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rl, sy + sh);
    ctx.lineTo(rr, sy + sh);
    ctx.stroke();
    const n = 3;
    const cw = (rw - 4) / n;
    for (let i = 0; i < n; i++) {
      const bx = rl + 2 + i * cw;
      const bh = sh * 0.72;
      ctx.fillStyle = warm(0.6);
      ctx.fillRect(bx, sy + sh - bh, cw - 2, bh);
      ctx.strokeStyle = A(0.5);
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, sy + sh - bh + 0.5, cw - 3, bh - 1);
      ctx.fillStyle = AB(0.25 + 0.35 * pulse(t, 4, s * 3 + i));
      ctx.fillRect(bx + 2, sy + sh - bh + 2, cw - 6, 1.5);
    }
  }
}

// ── morph forms shown in the HANGAR (the actual sprites, in CRT amber) ──
// Rendered with the same amber phosphor + bloom + scanline treatment as the crew
// NPCs (buildCrtSprite), so a stored morph reads on the same CRT as everything
// else. Generic over the form's faces, so future shape variations drop in.
function amberize(c) {
  const L = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  const k = Math.min(1, 0.32 + 0.78 * L);
  return [Math.round(255 * k), Math.round(213 * k), Math.round(132 * k)];
}
let _amberPal = null;
function amberPal() {
  if (_amberPal) return _amberPal;
  const base = makePalette('ALLIANCE');
  const p = {};
  for (const k in base) p[k] = amberize(base[k]);
  if (p.light) p.light = [255, 236, 182]; // glow stays bright
  _amberPal = p;
  return _amberPal;
}
let _scanPat = null;
function scanPattern(ctx) {
  if (_scanPat) return _scanPat;
  const sc = document.createElement('canvas');
  sc.width = 1;
  sc.height = 2;
  const s = sc.getContext('2d');
  s.fillStyle = 'rgba(0,0,0,0.34)';
  s.fillRect(0, 1, 1, 1);
  _scanPat = ctx.createPattern(sc, 'repeat');
  return _scanPat;
}
// amber bloom halo + sharp phosphor + masked scanlines — matches crew buildCrtSprite
function crtPost(b, N, pix) {
  const W = N * pix;
  const o = document.createElement('canvas');
  o.width = W;
  o.height = W;
  const ox = o.getContext('2d');
  ox.imageSmoothingEnabled = true;
  ox.globalCompositeOperation = 'lighter';
  ox.globalAlpha = 0.5;
  ox.filter = `blur(${(pix * 1.3).toFixed(1)}px)`;
  ox.drawImage(b, 0, 0, N, N, 0, 0, W, W);
  ox.filter = 'none';
  ox.globalAlpha = 1;
  ox.globalCompositeOperation = 'source-over';
  ox.imageSmoothingEnabled = false;
  ox.drawImage(b, 0, 0, N, N, 0, 0, W, W);
  ox.globalCompositeOperation = 'source-atop';
  ox.fillStyle = scanPattern(ox);
  ox.fillRect(0, 0, W, W);
  ox.globalCompositeOperation = 'source-over';
  return o;
}
// build + cache a CRT-amber morph sprite, cropped tight to its content
const _morphCache = new Map();
function crtMorphSprite(key, makeFaces, heading, scale, pix) {
  let s = _morphCache.get(key);
  if (s) return s;
  const C = amberPal();
  const faces = makeFaces(C);
  const N = Math.ceil(58 * scale) + 16;
  const b = document.createElement('canvas');
  b.width = N;
  b.height = N;
  renderRoverSprite(b, faces, C, { heading, scale, sun: 55, anchorY: N - 8 });
  const post = crtPost(b, N, pix);
  const W = N * pix;
  const id = post.getContext('2d').getImageData(0, 0, W, W).data;
  let x0 = W,
    y0 = W,
    x1 = 0,
    y1 = 0;
  for (let py = 0; py < W; py++)
    for (let px = 0; px < W; px++)
      if (id[(py * W + px) * 4 + 3] > 8) {
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (py < y0) y0 = py;
        if (py > y1) y1 = py;
      }
  const cw = Math.max(1, x1 - x0 + 1);
  const ch = Math.max(1, y1 - y0 + 1);
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  c.getContext('2d').drawImage(post, x0, y0, cw, ch, 0, 0, cw, ch);
  s = { canvas: c, w: cw, h: ch };
  _morphCache.set(key, s);
  return s;
}
// draw a cached morph sprite centred on cx; anchor its 'top' / 'center' / bottom at y
function drawMorph(ctx, s, cx, y, anchor) {
  ctx.imageSmoothingEnabled = false;
  const dx = Math.round(cx - s.w / 2);
  const dy =
    anchor === 'top'
      ? Math.round(y)
      : anchor === 'center'
        ? Math.round(y - s.h / 2)
        : Math.round(y - s.h);
  ctx.drawImage(s.canvas, dx, dy);
}
const botFaces = (C) => buildWalker(C, { m: 1, mov: 0, phase: 0, t: 0 });

// a flat, front-on control terminal (no faked 3/4 top) — cabinet + lit screen
// with readout bars + a blinking cursor + a button row, all square to the viewer
// so it sits in the same elevation as the front-facing bots.
function hangarConsole(ctx, cx, fy, w, h, t, seed) {
  const top = fy - h;
  ctx.fillStyle = warm(0.88);
  ctx.fillRect(cx - w / 2, top, w, h);
  ctx.strokeStyle = A(0.5);
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - w / 2 + 0.5, top + 0.5, w - 1, h - 1);
  // screen
  const sw = w * 0.78;
  const sh = h * 0.5;
  const sx = cx - sw / 2;
  const sy = top + h * 0.1;
  ctx.fillStyle = 'rgba(12,9,4,0.96)';
  ctx.fillRect(sx, sy, sw, sh);
  ctx.strokeStyle = AB(0.4);
  ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx + 1, sy + 1, sw - 2, sh - 2);
  ctx.clip();
  const rows = 4;
  for (let i = 0; i < rows; i++) {
    const ly = sy + 2 + i * ((sh - 3) / rows);
    ctx.fillStyle = A(0.45);
    ctx.fillRect(sx + 2, ly, (sw - 4) * (0.35 + 0.5 * pulse(t, 1.5 + i * 0.6, seed + i)), 1);
  }
  if (Math.sin(t * 3 + seed) > 0) {
    ctx.fillStyle = AB(0.8);
    ctx.fillRect(sx + sw - 4, sy + sh - 4, 2, 2);
  }
  ctx.restore();
  // button row under the screen
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = AB(0.3 + 0.5 * pulse(t, 2.5, seed + i * 2));
    ctx.fillRect(cx - w * 0.28 + i * w * 0.26, top + h * 0.72, w * 0.16, 2);
  }
}

function rHangar(ctx, x, y, w, h, fy, t) {
  // two crane rows of three holstered bots each (6 stored, front-facing)
  const botS = crtMorphSprite('bot', botFaces, Math.PI / 2, 1.5, 2);
  for (let row = 0; row < 2; row++) {
    const railY = y + h * (0.11 + row * 0.36);
    ctx.fillStyle = warm(0.7);
    ctx.fillRect(x + w * 0.05, railY - 2, w * 0.9, 4);
    ctx.strokeStyle = A(0.5);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + w * 0.05, railY - 2, w * 0.9, 4);
    for (let i = 0; i < 3; i++) {
      const bx = x + w * (0.24 + i * 0.26);
      ctx.strokeStyle = AB(0.5);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bx, railY + 2);
      ctx.lineTo(bx, railY + h * 0.03);
      ctx.stroke();
      ctx.fillStyle = warm(0.8);
      ctx.fillRect(bx - 5, railY + h * 0.03, 10, 4); // clamp
      drawMorph(ctx, botS, bx, railY + h * 0.03 + 3, 'top');
    }
  }
  deck(ctx, x, fy, w);
  // a console on each side (front-on terminals) for the tech to work + walk between
  hangarConsole(ctx, x + w * 0.3, fy, w * 0.16, h * 0.14, t, 0);
  hangarConsole(ctx, x + w * 0.7, fy, w * 0.16, h * 0.14, t, 3);
}

function rCorridor(ctx, x, y, w, h, fy, t) {
  deck(ctx, x, fy, w);
  // conduits along the ceiling + a light pool
  ctx.strokeStyle = A(0.4);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + 2, y + h * 0.24);
  ctx.lineTo(x + w - 2, y + h * 0.24);
  ctx.moveTo(x + 2, y + h * 0.32);
  ctx.lineTo(x + w - 2, y + h * 0.32);
  ctx.stroke();
  const f = 0.4 + 0.5 * pulse(t, 2.5, 0);
  const lg = ctx.createRadialGradient(x + w * 0.5, y + h * 0.3, 1, x + w * 0.5, fy, h * 0.7);
  lg.addColorStop(0, A(0.18 * f));
  lg.addColorStop(1, A(0));
  ctx.fillStyle = lg;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = AB(0.6 * f);
  ctx.fillRect(x + w * 0.46, y + h * 0.28, w * 0.08, 2);
}

const ROOMS = {
  reactor: rReactor,
  engine: rEngine,
  command: rCommand,
  quarters: rQuarters,
  gunnery: rGunnery,
  sensors: rSensors,
  galley: rGalley,
  workshop: rMedbay, // the room render survives the rename (S6)
  cargo: rCargo,
  hangar: rHangar,
  corridor: rCorridor,
};

/**
 * Draw a module's detailed interior, clipped to the room rect.
 * @param {string} type  module type key
 * @param {number} t      shared clock (seconds) for animation
 */
export function drawRoomInterior(ctx, type, x, y, w, h, t) {
  const fn = ROOMS[type];
  if (!fn) return;
  const fy = y + h - Math.max(3, h * 0.08);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 1.5, y + 1.5, w - 3, h - 3);
  ctx.clip();
  fn(ctx, x, y, w, h, fy, t);
  ctx.restore();
}
