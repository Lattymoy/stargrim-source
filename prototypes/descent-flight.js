import {
  createSurface,
  renderSurface,
  updateMorph,
  isArriving,
} from '../src/space/surfaceWorld.js';
import { BIOME_VARIANTS } from '../src/space/biomePalettes.js';

// ─────────────────────────────────────────────────────────────────────────
// DESCENT — vessel to surface.
//
// Flow (to the original scope):
//   1. Top-down orbit. DESCENT ENGAGED + 3·2·1, vessel + screen shake.
//   2. The morph fires from the vessel as a SPECK, arcing into the planet on a
//      flaming trail. No zoom. The speck hits the planet -> screen flash.
//   3. Atmosphere + surface are ONE side-on plane. The morph is a profile ship
//      descending through haze and cloud (no horizon-vista sky), and it keeps
//      descending in that same plane until the cloud breaks onto the ground and
//      the surface UI slides in.
//
// Atmosphere is per-biome (sky, ground, cloud, light, particles) so each planet
// type reads differently and the view is reusable for atmospheric combat.
// ─────────────────────────────────────────────────────────────────────────

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d', { alpha: false });
const W = 450,
  H = 800;
cv.width = W;
cv.height = H;

const scrub = document.getElementById('scrub');
const playBtn = document.getElementById('play');
const muteBtn = document.getElementById('mute');
const phaseLbl = document.getElementById('phaseLbl');
const biomesRow = document.getElementById('biomes');

// ════════════════════════════ utils ════════════════════════════
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);
const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
function hash(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function noise2(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const xf = x - xi,
    yf = y - yi;
  const u = ease(xf),
    v = ease(yf);
  return lerp(
    lerp(hash(xi, yi), hash(xi + 1, yi), u),
    lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u),
    v,
  );
}
function fbm(x, y, o = 4) {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < o; i++) {
    s += a * noise2(x * f, y * f);
    f *= 2;
    a *= 0.5;
  }
  return s;
}

// ════════════════════════════ biome atmospheres ════════════════════════════
const BIOMES = {
  temperate: {
    label: 'TEMPERATE',
    disc: [74, 132, 150],
    discLand: [92, 150, 96],
    skyHigh: [60, 116, 186],
    skyLow: [156, 200, 236],
    haze: [196, 218, 236],
    groundFar: [120, 150, 116],
    groundNear: [58, 82, 50],
    cloud: [244, 249, 255],
    cloudDensity: 1.0,
    light: [255, 246, 220],
    heat: [255, 150, 70],
    particle: null,
    star: false,
  },
  scorched: {
    label: 'SCORCHED',
    disc: [150, 72, 46],
    discLand: [120, 56, 38],
    skyHigh: [48, 16, 22],
    skyLow: [196, 92, 52],
    haze: [226, 134, 76],
    groundFar: [118, 58, 38],
    groundNear: [36, 17, 13],
    cloud: [150, 92, 74],
    cloudDensity: 0.8,
    light: [255, 198, 138],
    heat: [255, 110, 36],
    particle: 'ember',
    star: false,
  },
  ice: {
    label: 'ICE',
    disc: [150, 182, 206],
    discLand: [196, 214, 230],
    skyHigh: [120, 156, 196],
    skyLow: [216, 232, 244],
    haze: [230, 240, 248],
    groundFar: [200, 214, 230],
    groundNear: [142, 164, 192],
    cloud: [238, 245, 252],
    cloudDensity: 0.95,
    light: [228, 240, 255],
    heat: [188, 206, 255],
    particle: 'snow',
    star: false,
  },
  lunar: {
    label: 'LUNAR',
    disc: [120, 120, 128],
    discLand: [96, 96, 104],
    skyHigh: [2, 3, 9],
    skyLow: [26, 28, 40],
    haze: [60, 62, 76],
    groundFar: [98, 98, 108],
    groundNear: [40, 40, 48],
    cloud: [70, 70, 80],
    cloudDensity: 0.12,
    light: [240, 240, 248],
    heat: [120, 120, 150],
    particle: 'dust',
    star: true,
  },
};

const STATE = {
  t: 0,
  playing: false,
  scroll: 0,
  cloudRise: 0,
  biome: 'temperate',
  muted: false,
  time: 0,
};

// after the speck-into-planet flash, the surface portion drives the REAL surfaceWorld arrival:
// the actual morpher ship descending from altitude into the real surface, camera following.
const GAME_BIOME = { temperate: 'VERDANT', scorched: 'SCORCHED', ice: 'ICE', lunar: 'LUNAR' };
const FLASH_T = 0.45; // handoff point: speck enters planet -> surface arrival
const SPACE_DUR = 9000; // ms to play the space intro (orbit -> speck -> flash)
let arrivalMode = false;
let transFlash = 0; // white flash fading out as the surface arrival takes over
let hudT = 0; // HUD ramp once the ship is down
let arrivalBiome = null;
function seedArrival() {
  const gb = GAME_BIOME[STATE.biome] || 'VERDANT';
  try {
    createSurface(gb, BIOME_VARIANTS[gb][0], true); // arrival ON: spawn descending in the ship
    arrivalBiome = STATE.biome;
  } catch (e) {
    console.warn('arrival seed failed', e);
  }
}

// ════════════════════════════ starfield ════════════════════════════
let stars = [];
function initStars() {
  stars = [];
  for (let i = 0; i < 170; i++)
    stars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.2 + 0.3 });
}
function drawStars(c, alpha, maxY) {
  if (alpha <= 0) return;
  for (const s of stars) {
    if (maxY != null && s.y > maxY) continue;
    const tw = 0.6 + 0.4 * Math.sin(STATE.time * 3 + s.x);
    c.globalAlpha = alpha * tw * 0.85;
    c.fillStyle = '#dce8ff';
    c.fillRect(s.x, s.y, s.r, s.r);
  }
  c.globalAlpha = 1;
}

// ════════════════════════════ top-down orbit (the real framing) ════════════════════════════
const ORBIT = { px: W * 0.6, py: H * 0.5, pr: 34, vx: W * 0.46, vy: H * 0.485 };
function drawOrbit(c, B, t) {
  drawStars(c, 1);
  // star + orbit rings on the left
  const sx = W * 0.13,
    sy = H * 0.52;
  c.strokeStyle = 'rgba(120,130,150,0.28)';
  c.lineWidth = 1;
  for (let r = 1; r <= 2; r++) {
    c.beginPath();
    c.ellipse(sx, sy, 220 * r * 0.7, 150 * r * 0.7, 0, 0, Math.PI * 2);
    c.stroke();
  }
  const sg = c.createRadialGradient(sx, sy, 0, sx, sy, 60);
  sg.addColorStop(0, '#fff2c0');
  sg.addColorStop(0.5, '#f4a72a');
  sg.addColorStop(1, 'rgba(244,120,30,0)');
  c.fillStyle = sg;
  c.beginPath();
  c.arc(sx, sy, 60, 0, Math.PI * 2);
  c.fill();
  // the planet on its ring
  drawDisc(c, B, ORBIT.px, ORBIT.py, ORBIT.pr);
  // the vessel beside it (recoils slightly as it fires the morph)
  const launchK = clamp01((t - 0.3) / 0.15);
  const recoil = Math.sin(launchK * Math.PI) * 3;
  drawVessel(c, ORBIT.vx - recoil * 0.6, ORBIT.vy - recoil, 1);
  // ORBITING label
  if (t < 0.3) {
    c.save();
    c.globalAlpha = 0.85;
    c.textAlign = 'center';
    c.font = '700 15px ui-monospace, monospace';
    c.fillStyle = '#9fd0ff';
    c.fillText('O R B I T I N G   ' + B.label, W / 2, H * 0.085);
    c.textAlign = 'left';
    c.restore();
  }
}
function drawDisc(c, B, cx, cy, r) {
  const lx = cx + r * 0.45,
    ly = cy - r * 0.5;
  const g = c.createRadialGradient(lx, ly, r * 0.05, cx, cy, r * 1.2);
  g.addColorStop(0, rgb(mix(B.discLand, [255, 255, 255], 0.4)));
  g.addColorStop(0.5, rgb(B.disc));
  g.addColorStop(1, rgb(mix(B.disc, [4, 8, 16], 0.8)));
  c.save();
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.clip();
  c.fillStyle = g;
  c.fillRect(cx - r, cy - r, r * 2, r * 2);
  c.globalAlpha = 0.4;
  for (let y = cy - r; y < cy + r; y += 4)
    for (let x = cx - r; x < cx + r; x += 4) {
      const n = fbm(x * 0.04 + STATE.scroll * 0.01, y * 0.04, 3);
      if (n > 0.62) {
        c.fillStyle = rgba(mix(B.discLand, B.groundNear, 0.5), (n - 0.62) * 1.4);
        c.fillRect(x, y, 4, 4);
      }
    }
  c.globalAlpha = 1;
  c.restore();
  c.lineWidth = 1.5;
  c.strokeStyle = rgba(mix(B.skyLow, [255, 255, 255], 0.4), 0.7);
  c.beginPath();
  c.arc(cx, cy, r + 1, 0, Math.PI * 2);
  c.stroke();
}
function drawVessel(c, x, y, scale) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.fillStyle = '#2b3c56';
  c.beginPath();
  c.moveTo(-16, 0);
  c.lineTo(10, -4);
  c.lineTo(18, 0);
  c.lineTo(10, 4);
  c.closePath();
  c.fill();
  c.fillStyle = '#43608a';
  c.beginPath();
  c.moveTo(-16, 0);
  c.lineTo(10, -4);
  c.lineTo(18, 0);
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(150,210,255,0.85)';
  for (let i = 0; i < 4; i++) c.fillRect(-10 + i * 5, -1, 1.5, 1.5);
  c.restore();
}

// the morph fired as a speck from the vessel into the planet (top-down), on a trail
let speckTrail = [];
function drawSpeck(c, B, t) {
  if (t < 0.3) {
    speckTrail = [];
    return;
  }
  const k = ease(clamp01((t - 0.3) / 0.15));
  // from the vessel toward the planet centre
  const x = lerp(ORBIT.vx, ORBIT.px, k);
  const y = lerp(ORBIT.vy, ORBIT.py, k);
  speckTrail.unshift({ x, y });
  if (speckTrail.length > 22) speckTrail.pop();
  // flaming trail
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = speckTrail.length - 1; i > 0; i--) {
    const f = i / speckTrail.length;
    const p = speckTrail[i],
      q = speckTrail[i - 1];
    c.strokeStyle = rgba(mix([255, 240, 200], B.heat, f), (1 - f) * 0.7);
    c.lineWidth = (1 - f) * 3 + 0.5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(q.x, q.y);
    c.stroke();
  }
  // the speck itself, shrinking into the planet
  const sz = lerp(2.6, 0.6, k);
  const hg = c.createRadialGradient(x, y, 0, x, y, sz * 3);
  hg.addColorStop(0, 'rgba(255,255,245,0.95)');
  hg.addColorStop(0.5, rgba(B.heat, 0.5));
  hg.addColorStop(1, rgba(B.heat, 0));
  c.fillStyle = hg;
  c.beginPath();
  c.arc(x, y, sz * 3, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(x, y, sz, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

// ════════════════════════════ surface HUD (slides in) ════════════════════════════
function drawHUD(c, slide) {
  if (slide <= 0) return;
  const off = (1 - slide) * 60;
  c.save();
  c.globalAlpha = slide;
  c.fillStyle = 'rgba(10,16,26,0.62)';
  roundRect(c, 14, 18 - off, 150, 40, 7);
  c.fill();
  c.fillStyle = '#ffce8a';
  c.font = '700 11px ui-monospace, monospace';
  c.fillText('STARFARER', 24, 33 - off);
  c.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(c, 24, 40 - off, 130, 6, 3);
  c.fill();
  c.fillStyle = '#ffb347';
  roundRect(c, 24, 40 - off, 130 * 0.78, 6, 3);
  c.fill();
  c.fillStyle = 'rgba(10,16,26,0.62)';
  roundRect(c, W - 78, 18 - off, 60, 60, 8);
  c.fill();
  c.strokeStyle = 'rgba(255,179,71,0.5)';
  c.lineWidth = 1;
  c.stroke();
  c.fillStyle = '#ffb347';
  c.beginPath();
  c.arc(W - 48, 48 - off, 3, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(255,179,71,0.9)';
  c.beginPath();
  c.arc(W - 52, H - 70 + off, 30, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#05070e';
  c.font = '700 10px ui-monospace, monospace';
  c.textAlign = 'center';
  c.fillText('EXIT', W - 52, H - 66 + off);
  c.textAlign = 'left';
  c.restore();
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// ════════════════════════════ titles + overlays ════════════════════════════
function drawTitle(c, str, y, size, alpha, col) {
  c.save();
  c.globalAlpha = alpha;
  c.textAlign = 'center';
  c.font = `700 ${size}px ui-monospace, monospace`;
  c.shadowColor = rgba(col, 0.8);
  c.shadowBlur = size * 0.6;
  c.fillStyle = rgb(col);
  c.fillText(str.split('').join('\u200a'), W / 2, y);
  c.shadowBlur = 0;
  c.textAlign = 'left';
  c.restore();
}
function vignette(c) {
  const v = c.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.5, H * 0.78);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.5)');
  c.fillStyle = v;
  c.fillRect(0, 0, W, H);
}

// ════════════════════════════ master render ════════════════════════════
function phaseName(t) {
  if (t < 0.3) return 'orbit';
  if (t < 0.45) return 'launch';
  if (t < 0.86) return 'atmosphere';
  return 'surface';
}
function shakeAmt(t) {
  if (t >= 0.3 && t < 0.45) return 4.2 * (1 - (t - 0.3) / 0.15); // launch kick
  if (t >= 0.44 && t < 0.5) return 6 * (1 - (t - 0.44) / 0.06); // entry
  if (t >= 0.97) return 3 * (1 - (t - 0.97) / 0.03); // touchdown
  return 0;
}
function render(t) {
  // SPACE intro only: orbit -> the morph fires as a speck into the planet -> flash.
  const B = BIOMES[STATE.biome];
  const sa = shakeAmt(t);
  const sx = sa ? (Math.random() - 0.5) * sa : 0;
  const sy = sa ? (Math.random() - 0.5) * sa : 0;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = '#03040a';
  ctx.fillRect(-12, -12, W + 24, H + 24);
  drawOrbit(ctx, B, t);
  drawSpeck(ctx, B, t);
  ctx.restore();
  const flash = clamp01(1 - Math.abs(t - 0.45) / 0.05);
  if (flash > 0) {
    ctx.fillStyle = rgba([255, 252, 245], flash * 0.85);
    ctx.fillRect(0, 0, W, H);
  }
  vignette(ctx);
}

// SURFACE arrival: the REAL surfaceWorld render, ship descending from altitude into the world.
function renderArrival(dt) {
  renderSurface(ctx, W, H, { time: STATE.time * 1000 });
  if (transFlash > 0) {
    ctx.fillStyle = rgba([255, 252, 245], transFlash * 0.85);
    ctx.fillRect(0, 0, W, H);
    transFlash -= dt / 1000 / 0.45;
  }
  drawHUD(ctx, clamp01(hudT / 0.5)); // surface HUD slides in once the ship is down
  vignette(ctx);
}

// ════════════════════════════ loop + controls ════════════════════════════
let last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last);
  last = now;
  STATE.time += dt / 1000;
  // mode handoff at the flash: space intro -> real surface arrival
  if (STATE.t >= FLASH_T && !arrivalMode) {
    arrivalMode = true;
    transFlash = 1;
    hudT = 0;
    seedArrival();
  } else if (STATE.t < FLASH_T && arrivalMode) {
    arrivalMode = false;
  }
  if (arrivalMode) {
    if (STATE.biome !== arrivalBiome) seedArrival(); // re-seed if biome switched
    updateMorph(dt / 1000, { x: 0, y: 0 });
    if (!isArriving()) hudT += dt / 1000;
    renderArrival(dt);
    phaseLbl.textContent = isArriving() ? 'descending' : 'surface';
  } else {
    if (STATE.playing) {
      STATE.t = Math.min(FLASH_T, STATE.t + dt / SPACE_DUR);
      scrub.value = String((STATE.t * 1000) | 0);
    }
    render(STATE.t);
    phaseLbl.textContent = phaseName(STATE.t);
  }
  requestAnimationFrame(frame);
}
scrub.addEventListener('input', () => {
  STATE.t = +scrub.value / 1000;
  STATE.playing = false;
  playBtn.textContent = 'Play';
});
playBtn.addEventListener('click', () => {
  if (arrivalMode) {
    STATE.t = 0;
    arrivalMode = false;
    STATE.playing = true;
  } else {
    if (STATE.t >= FLASH_T) STATE.t = 0;
    STATE.playing = !STATE.playing;
  }
  playBtn.textContent = STATE.playing ? 'Pause' : 'Play';
});
muteBtn.addEventListener('click', () => {
  STATE.muted = !STATE.muted;
  muteBtn.textContent = STATE.muted ? 'Sound off' : 'Sound on';
});
for (const key of Object.keys(BIOMES)) {
  const b = document.createElement('button');
  b.textContent = BIOMES[key].label;
  if (key === STATE.biome) b.classList.add('on');
  b.addEventListener('click', () => {
    STATE.biome = key;
    [...biomesRow.children].forEach((c) => c.classList.remove('on'));
    b.classList.add('on');
  });
  biomesRow.appendChild(b);
}

initStars();
requestAnimationFrame(frame);
window.__descent = {
  set(t, biome) {
    STATE.t = t;
    if (biome) STATE.biome = biome;
    STATE.time = 2;
    if (t < FLASH_T) arrivalMode = false;
  },
  STATE,
};
window.__ready = true;
