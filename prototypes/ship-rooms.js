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

import { PALETTE } from './cockpit-hud.js';

const P = PALETTE;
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

// a glowing read-out panel (wall console screen) with a travelling scanline
function screen(ctx, x, y, w, h, t, seed) {
  const f = 0.4 + 0.6 * pulse(t, 3.1, seed);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, AB(0.42 * f));
  g.addColorStop(1, A(0.16 * f));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = AB(0.7);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  const ly = y + 1 + ((t * 18 + seed * 11) % Math.max(1, h - 2));
  ctx.strokeStyle = AB(0.5 * f);
  ctx.beginPath();
  ctx.moveTo(x + 1, ly);
  ctx.lineTo(x + w - 1, ly);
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

// the amber schematic crew figure. pose: 'tinker' (default) | 'idle' | 'walk'
export function drawCrew(ctx, x, fy, H, t, seed, facing, pose) {
  facing = facing || 1;
  pose = pose || 'tinker';
  const tick = t * 5.5 + seed * 1.9;
  const bob = Math.sin(tick) * H * (pose === 'walk' ? 0.04 : 0.025);
  const hipY = fy - H * 0.42 + bob;
  const shY = fy - H * 0.72 + bob;
  const headR = H * 0.16;
  const headY = shY - headR * 1.25;
  const lw = Math.max(1.2, H * 0.075);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = AB(0.92);
  ctx.lineWidth = lw;

  // legs
  if (pose === 'walk') {
    const stride = Math.sin(tick) * H * 0.16;
    ctx.beginPath();
    ctx.moveTo(x + stride, fy);
    ctx.lineTo(x, hipY);
    ctx.moveTo(x - stride, fy);
    ctx.lineTo(x, hipY);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(x - H * 0.11, fy);
    ctx.lineTo(x - H * 0.02, hipY);
    ctx.moveTo(x + H * 0.11, fy);
    ctx.lineTo(x + H * 0.02, hipY);
    ctx.stroke();
  }
  // torso
  ctx.beginPath();
  ctx.moveTo(x, hipY);
  ctx.lineTo(x, shY);
  ctx.stroke();

  // arms
  if (pose === 'tinker') {
    ctx.beginPath();
    ctx.moveTo(x, shY + H * 0.04);
    ctx.lineTo(x - facing * H * 0.11, shY + H * 0.24);
    ctx.stroke();
    const wob = Math.sin(tick * 1.8) * H * 0.06;
    const hx = x + facing * H * 0.32;
    const hy = shY + H * 0.2 + wob;
    ctx.beginPath();
    ctx.moveTo(x, shY + H * 0.04);
    ctx.lineTo(x + facing * H * 0.17, shY + H * 0.15);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    if (Math.sin(tick * 1.8) > 0.7) {
      ctx.fillStyle = AB(0.9);
      ctx.beginPath();
      ctx.arc(hx + facing * 1.5, hy, Math.max(0.8, H * 0.05), 0, TAU);
      ctx.fill();
    }
  } else if (pose === 'walk') {
    const swing = Math.sin(tick) * H * 0.12;
    ctx.beginPath();
    ctx.moveTo(x, shY + H * 0.05);
    ctx.lineTo(x + swing, shY + H * 0.26);
    ctx.moveTo(x, shY + H * 0.05);
    ctx.lineTo(x - swing, shY + H * 0.26);
    ctx.stroke();
  } else {
    const sway = Math.sin(t * 1.5 + seed) * H * 0.03;
    ctx.beginPath();
    ctx.moveTo(x, shY + H * 0.05);
    ctx.lineTo(x - H * 0.09 + sway, shY + H * 0.28);
    ctx.moveTo(x, shY + H * 0.05);
    ctx.lineTo(x + H * 0.09 + sway, shY + H * 0.28);
    ctx.stroke();
  }
  // head (dark fill, amber rim)
  ctx.fillStyle = warm(0.95);
  ctx.beginPath();
  ctx.arc(x, headY, headR, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = AB(0.92);
  ctx.lineWidth = Math.max(1, H * 0.06);
  ctx.beginPath();
  ctx.arc(x, headY, headR, 0, TAU);
  ctx.stroke();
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
  // central core with a pulsing bloom + containment rings
  const cxp = x + w * 0.42;
  const cyp = y + h * 0.5;
  const R = Math.min(w, h) * 0.26;
  const f = pulse(t, 2.2, 0);
  const g = ctx.createRadialGradient(cxp, cyp, 1, cxp, cyp, R * 2.1);
  g.addColorStop(0, AB(0.5 + 0.4 * f));
  g.addColorStop(0.5, A(0.32 * (0.6 + 0.4 * f)));
  g.addColorStop(1, A(0));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = AB(0.7 + 0.3 * f);
  ctx.beginPath();
  ctx.arc(cxp, cyp, R * (0.55 + 0.06 * f), 0, TAU);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = A(0.5 - i * 0.1);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cxp, cyp, R * (1 + i * 0.34), 0, TAU);
    ctx.stroke();
  }
  // conduits down to the deck
  ctx.strokeStyle = A(0.45);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cxp - R, cyp + R * 0.6);
  ctx.lineTo(cxp - R, fy);
  ctx.moveTo(cxp + R, cyp + R * 0.6);
  ctx.lineTo(cxp + R, fy);
  ctx.stroke();
  deck(ctx, x, fy, w);
  floorGlow(ctx, cxp, fy, R * 1.7, 1, t, 0);
  console2(ctx, x + w * 0.74, fy, w * 0.2, h * 0.22, t, 3);
  drawCrew(ctx, x + w * 0.18, fy, h * 0.36, t, 11, 1, 'idle');
  drawCrew(ctx, x + w * 0.64, fy, h * 0.42, t, 7, 1);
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
  drawCrew(ctx, x + w * 0.68, fy, h * 0.42, t, 2, 1);
}

function rCommand(ctx, x, y, w, h, fy, t) {
  // viewport strip with drifting stars
  const vy = y + h * 0.12;
  const vh = h * 0.22;
  ctx.fillStyle = warm(0.85);
  ctx.fillRect(x + w * 0.1, vy, w * 0.8, vh);
  ctx.strokeStyle = A(0.5);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + w * 0.1 + 0.5, vy + 0.5, w * 0.8 - 1, vh - 1);
  for (let i = 0; i < 7; i++) {
    const sx = x + w * 0.12 + ((i * 53.3 + t * 8) % (w * 0.76));
    const sy = vy + 3 + ((i * 31.7) % (vh - 6));
    ctx.fillStyle = AB(0.5 + 0.4 * pulse(t, 5, i));
    ctx.fillRect(sx, sy, 1.4, 1.4);
  }
  deck(ctx, x, fy, w);
  // captain's console
  const conY = fy - h * 0.18;
  ctx.fillStyle = warm(0.8);
  ctx.fillRect(x + w * 0.16, conY, w * 0.34, h * 0.18);
  ctx.strokeStyle = A(0.6);
  ctx.strokeRect(x + w * 0.16 + 0.5, conY + 0.5, w * 0.34 - 1, h * 0.18 - 1);
  screen(ctx, x + w * 0.19, conY - h * 0.16, w * 0.28, h * 0.15, t, 2);
  // captain's chair (high back) facing the console
  const chx = x + w * 0.68;
  ctx.strokeStyle = AB(0.8);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(chx + w * 0.1, fy);
  ctx.lineTo(chx + w * 0.1, fy - h * 0.4); // back
  ctx.lineTo(chx, fy - h * 0.4);
  ctx.lineTo(chx, fy - h * 0.22); // headrest underside
  ctx.moveTo(chx, fy - h * 0.22);
  ctx.lineTo(chx - w * 0.1, fy - h * 0.2); // seat
  ctx.lineTo(chx - w * 0.1, fy);
  ctx.stroke();
  floorGlow(ctx, x + w * 0.33, fy, w * 0.2, 0.8, t, 2);
  drawCrew(ctx, x + w * 0.58, fy, h * 0.4, t, 4, -1);
}

function rQuarters(ctx, x, y, w, h, fy, t) {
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
  drawCrew(ctx, x + w * 0.68, fy, h * 0.34, t, 9, 1);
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

  // crew at the breech (between rack and mount), loading the gun
  drawCrew(ctx, x + w * 0.3, fy, h * 0.4, t, 1, 1);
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
  drawCrew(ctx, x + w * 0.62, fy, h * 0.42, t, 5, 1);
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
  drawCrew(ctx, x + w * 0.72, fy, h * 0.4, t, 3, -1);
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
  drawCrew(ctx, x + w * 0.52, fy, h * 0.4, t, 8, -1);
}

function rCargo(ctx, x, y, w, h, fy, t) {
  deck(ctx, x, fy, w);
  // stacked crates with X-bracing
  const crate = (cx0, cy0, s) => {
    ctx.fillStyle = warm(0.65);
    ctx.fillRect(cx0, cy0, s, s);
    ctx.strokeStyle = A(0.6);
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx0 + 0.5, cy0 + 0.5, s - 1, s - 1);
    ctx.strokeStyle = A(0.32);
    ctx.beginPath();
    ctx.moveTo(cx0, cy0);
    ctx.lineTo(cx0 + s, cy0 + s);
    ctx.moveTo(cx0 + s, cy0);
    ctx.lineTo(cx0, cy0 + s);
    ctx.stroke();
  };
  const s = Math.min(w, h) * 0.26;
  crate(x + w * 0.1, fy - s, s);
  crate(x + w * 0.1 + s + 3, fy - s, s);
  crate(x + w * 0.1 + s * 0.5 + 1.5, fy - s * 2 - 3, s);
  const bl = pulse(t, 3, 1);
  ctx.fillStyle = AB(0.4 + 0.5 * bl);
  ctx.fillRect(x + w * 0.1 + s * 0.5 + 1.5 + s * 0.4, fy - s * 2 - 3 + s * 0.4, 2, 2);
  drawCrew(ctx, x + w * 0.78, fy, h * 0.4, t, 6, -1);
}

function rMorph(ctx, x, y, w, h, fy, t) {
  deck(ctx, x, fy, w);
  // a docking cradle holding a morph (the vehicle), overhead service arm
  const dx = x + w * 0.18;
  const dw = w * 0.52;
  ctx.strokeStyle = A(0.55);
  ctx.lineWidth = 1.4;
  // cradle arms
  ctx.beginPath();
  ctx.moveTo(dx, fy);
  ctx.lineTo(dx, fy - h * 0.12);
  ctx.lineTo(dx + dw * 0.18, fy - h * 0.2);
  ctx.moveTo(dx + dw, fy);
  ctx.lineTo(dx + dw, fy - h * 0.12);
  ctx.lineTo(dx + dw - dw * 0.18, fy - h * 0.2);
  ctx.stroke();
  // morph silhouette (a low pod/buggy)
  const f = pulse(t, 2, 0);
  ctx.fillStyle = A(0.14 + 0.1 * f);
  ctx.beginPath();
  ctx.moveTo(dx + dw * 0.12, fy - h * 0.2);
  ctx.lineTo(dx + dw * 0.3, fy - h * 0.36);
  ctx.lineTo(dx + dw * 0.7, fy - h * 0.36);
  ctx.lineTo(dx + dw * 0.88, fy - h * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = AB(0.7);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = AB(0.4 + 0.4 * f);
  ctx.fillRect(dx + dw * 0.34, fy - h * 0.32, dw * 0.32, h * 0.08); // canopy glow
  // overhead service arm (jointed)
  const aa = Math.sin(t * 1.2) * 0.3;
  ctx.strokeStyle = AB(0.7);
  ctx.lineWidth = 1.6;
  ctx.save();
  ctx.translate(dx + dw * 0.5, y + h * 0.1);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.rotate(0.4 + aa);
  ctx.lineTo(0, h * 0.16);
  ctx.stroke();
  ctx.translate(0, h * 0.16);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.rotate(-0.8 - aa);
  ctx.lineTo(0, h * 0.12);
  ctx.stroke();
  ctx.restore();
  drawCrew(ctx, x + w * 0.84, fy, h * 0.4, t, 2, -1);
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
  // a crew walking the corridor
  const ph = t * 0.7 + (x + y) * 0.01;
  const px = x + w * 0.5 + Math.sin(ph) * w * 0.26;
  const dir = Math.cos(ph) >= 0 ? 1 : -1;
  drawCrew(ctx, px, fy, Math.min(h * 0.5, w * 0.9), t, x + y, dir, 'walk');
}

const ROOMS = {
  reactor: rReactor,
  engine: rEngine,
  command: rCommand,
  quarters: rQuarters,
  gunnery: rGunnery,
  sensors: rSensors,
  galley: rGalley,
  medbay: rMedbay,
  cargo: rCargo,
  morphbay: rMorph,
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
