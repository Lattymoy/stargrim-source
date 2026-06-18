import { createSurface, renderSurface, updateMorph } from '../src/space/surfaceWorld.js';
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
const easeIn = (k) => k * k;
const easeOut = (k) => 1 - (1 - k) * (1 - k);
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

// the real top-down surface, rendered to an offscreen buffer (atmosphere sits over it)
const GAME_BIOME = { temperate: 'VERDANT', scorched: 'SCORCHED', ice: 'ICE', lunar: 'LUNAR' };
const surfBuf = document.createElement('canvas');
surfBuf.width = W;
surfBuf.height = H;
const surfCtx = surfBuf.getContext('2d');
let surfReady = false;
function buildSurface(biome) {
  const gb = GAME_BIOME[biome] || 'VERDANT';
  try {
    createSurface(gb, BIOME_VARIANTS[gb][0]);
    for (let i = 0; i < 40; i++) updateMorph(16.7, {});
    renderSurface(surfCtx, W, H, { time: 1200 });
    surfReady = true;
  } catch (e) {
    surfReady = false;
    console.warn('surface build failed', e);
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

// ════════════════════════════ side-on world (atmosphere == surface plane) ════════════════════════════
// alt: 1 = high in the atmosphere (in cloud), 0 = on the surface. As we descend the
// cloud thins and the ground rises into the same view.
function drawWorld(c, B, alt, scroll, heat) {
  const clear = ease(1 - alt); // 0 = socked-in cloud, 1 = clear surface
  const horizonY = lerp(H * 1.32, H * 0.46, clear);

  // sky (biome) — full screen behind
  const top = mix(B.skyHigh, B.skyLow, clear * 0.35);
  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, rgb(top));
  sky.addColorStop(1, rgb(mix(B.skyLow, B.haze, 0.35)));
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  if (B.star) drawStars(c, 0.45 * alt, Math.min(H, horizonY));

  // entry heat wash near the top as we punch in
  if (heat > 0) {
    const g = c.createLinearGradient(0, 0, 0, H * 0.6);
    g.addColorStop(0, rgba(B.heat, 0.6 * heat));
    g.addColorStop(1, rgba(B.heat, 0));
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = g;
    c.fillRect(0, 0, W, H * 0.6);
    c.restore();
  }

  // cloud layers behind the morph (far drifts, mid streams faster)
  drawCloudLayer(c, B, alt, 0.3);
  drawCloudLayer(c, B, alt, 0.62);

  // the ground, risen into view as we descend
  if (horizonY < H) drawGroundSide(c, B, horizonY, scroll, clear);
}
function cloudPuff(c, x, y, r, alpha, tint, lit) {
  for (let i = 0; i < 4; i++) {
    const ox = Math.cos(i * 1.9) * r * 0.5,
      oy = Math.sin(i * 2.3) * r * 0.28;
    const rr = r * (0.5 + 0.5 * hash(i, (x | 0) + i));
    const g = c.createRadialGradient(x + ox + rr * 0.2, y + oy - rr * 0.22, 0, x + ox, y + oy, rr);
    g.addColorStop(0, rgba(lit, alpha * 0.8));
    g.addColorStop(0.5, rgba(tint, alpha * 0.42));
    g.addColorStop(1, rgba(tint, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(x + ox, y + oy, rr, 0, Math.PI * 2);
    c.fill();
  }
}
function drawCloudLayer(c, B, alt, depth, front) {
  const presence = B.cloudDensity * (0.15 + 0.85 * alt); // thick high, breaks low
  if (presence < 0.02) return;
  const n = Math.round(11 * B.cloudDensity * (0.7 + depth));
  const tint = mix(B.cloud, B.skyLow, 0.22);
  const lit = mix(B.cloud, [255, 255, 255], 0.3);
  const SPAN = H * 1.6;
  const vp = STATE.cloudRise * (0.25 + depth * depth * 1.5); // clouds stream UP past us, near = fast
  const hp = STATE.scroll * 0.012 * (0.3 + depth); // horizontal parallax
  for (let i = 0; i < n; i++) {
    let fx = (hash(i, (depth * 97) | 0) * 1.6 - hp) % 1.6;
    fx = ((fx % 1.6) + 1.6) % 1.6;
    const x = fx * (W * 1.5) - W * 0.25;
    let y = ((((hash(i, 7 + ((depth * 13) | 0)) * SPAN - vp) % SPAN) + SPAN) % SPAN) - H * 0.3;
    const r = lerp(40, 155, depth) * (0.5 + hash(i, 3) * 0.8);
    cloudPuff(c, x, y, r, presence * lerp(0.32, 0.92, depth), tint, lit);
  }
  if (front) drawParticles(c, B, 1 - alt);
}
function drawGroundSide(c, B, horizonY, scroll, clear) {
  const top = Math.max(0, Math.floor(horizonY));
  // distant haze line at the horizon
  c.fillStyle = rgba(B.haze, 0.7);
  c.fillRect(0, Math.max(0, horizonY - 4), W, 8);
  const g = c.createLinearGradient(0, Math.max(horizonY, 0), 0, H);
  g.addColorStop(0, rgb(mix(B.groundFar, B.haze, 0.5)));
  g.addColorStop(0.45, rgb(B.groundFar));
  g.addColorStop(1, rgb(B.groundNear));
  c.fillStyle = g;
  c.fillRect(0, top, W, H - top);
  // mountain skyline (parallax), matching the surface view's wavy ridge
  drawRidge(c, horizonY + 1, scroll * 0.06, 16, mix(B.groundFar, B.haze, 0.4));
  drawRidge(c, horizonY + 22, scroll * 0.12, 13, mix(B.groundFar, B.groundNear, 0.45));
  // near-ground relief, growing as we settle in
  if (clear > 0.4) {
    c.globalAlpha = (clear - 0.4) / 0.6;
    for (let i = 0; i < 80; i++) {
      const x = (((hash(i, 2) * W - scroll * 0.5) % W) + W) % W;
      const y = horizonY + 40 + hash(i, 5) * (H - horizonY - 40);
      const sp = clamp01((y - horizonY) / (H - horizonY));
      const nn = fbm(x * 0.03, y * 0.03, 2);
      c.fillStyle = rgba(mix(B.groundFar, B.groundNear, sp), nn * 0.5 * sp);
      c.fillRect(x, y, 3 + sp * 8, 1 + sp * 3);
    }
    c.globalAlpha = 1;
  }
}
function drawRidge(c, baseY, off, h, col) {
  if (baseY < -10 || baseY > H) return;
  c.fillStyle = rgb(col);
  c.beginPath();
  c.moveTo(0, baseY);
  for (let x = 0; x <= W; x += 6) c.lineTo(x, baseY - fbm((x + off) * 0.012, 7.3, 3) * h);
  c.lineTo(W, baseY + 34);
  c.lineTo(0, baseY + 34);
  c.closePath();
  c.fill();
}
function drawParticles(c, B, descK) {
  if (!B.particle) return;
  c.save();
  if (B.particle === 'ember') c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 34; i++) {
    const x = (((hash(i, 1) - STATE.scroll * 0.004 * (0.5 + hash(i, 8))) % 1) * W + W) % W;
    const dir = B.particle === 'ember' ? -1 : 1;
    const y = (((hash(i, 2) + STATE.time * (0.5 + descK) * dir) % 1.2) * H + H) % H;
    if (B.particle === 'ember')
      c.fillStyle = rgba(mix([255, 180, 80], [255, 90, 40], hash(i, 3)), 0.6);
    else if (B.particle === 'snow') c.fillStyle = 'rgba(235,244,252,0.7)';
    else c.fillStyle = 'rgba(150,145,130,0.4)';
    c.fillRect(x, y, 1.7, 1.7);
  }
  c.restore();
}

// ════════════════════════════ the morph, in profile ════════════════════════════
let morphTrail = [];
function drawMorphTrail(c, B, pts, heat, land) {
  if (pts.length < 2 || land >= 1) return;
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = pts.length - 1; i > 0; i--) {
    const f = i / pts.length;
    const p = pts[i],
      q = pts[i - 1];
    const col = heat > 0.3 ? mix([255, 240, 210], B.heat, f) : [236, 244, 252];
    c.strokeStyle = rgba(col, (1 - f) * (0.35 + heat * 0.45) * (1 - land));
    c.lineWidth = (1 - f) * (4 + heat * 5) + 0.5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(q.x, q.y);
    c.stroke();
  }
  c.restore();
}
function drawMorph(c, x, y, scale, angle, glow, heat, retro) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scale, scale);
  // entry plasma cap ahead of the nose
  if (heat > 0) {
    const cap = c.createRadialGradient(16, 0, 0, 20, 0, 22);
    cap.addColorStop(0, rgba([255, 255, 245], 0.9 * heat));
    cap.addColorStop(0.4, rgba([255, 206, 150], 0.7 * heat));
    cap.addColorStop(1, rgba([255, 150, 70], 0));
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = cap;
    c.beginPath();
    c.ellipse(18, 0, 20 * (0.8 + 0.4 * heat), 15 * (0.8 + 0.4 * heat), 0, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = 'source-over';
  }
  // engine bloom at the back
  if (glow > 0) {
    const eg = c.createRadialGradient(-16, 0, 0, -16, 0, 16);
    eg.addColorStop(0, rgba([255, 246, 220], 0.85 * glow));
    eg.addColorStop(0.5, rgba([255, 200, 120], 0.4 * glow));
    eg.addColorStop(1, rgba([255, 170, 80], 0));
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = eg;
    c.beginPath();
    c.arc(-16, 0, 16, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = 'source-over';
  }
  // swept wing (behind)
  c.fillStyle = '#1c2942';
  c.beginPath();
  c.moveTo(-2, 2);
  c.lineTo(-13, 12);
  c.lineTo(-17, 12);
  c.lineTo(-9, 1);
  c.closePath();
  c.fill();
  // hull
  c.fillStyle = '#28384f';
  c.beginPath();
  c.moveTo(17, 0);
  c.lineTo(2, -5);
  c.lineTo(-14, -4);
  c.lineTo(-16, 0);
  c.lineTo(-14, 4);
  c.lineTo(3, 4);
  c.closePath();
  c.fill();
  // lit top facet
  c.fillStyle = '#4a6488';
  c.beginPath();
  c.moveTo(17, 0);
  c.lineTo(2, -5);
  c.lineTo(-14, -4);
  c.lineTo(-11, -1);
  c.closePath();
  c.fill();
  // cockpit
  c.fillStyle = 'rgba(150,210,255,0.9)';
  c.beginPath();
  c.ellipse(6, -2, 3, 1.8, 0, 0, Math.PI * 2);
  c.fill();
  // engine nozzle
  c.fillStyle = glow > 0 ? 'rgba(255,230,170,0.95)' : '#0c1322';
  c.fillRect(-17, -2.5, 3, 5);
  // retro burn (downward) for the landing
  if (retro > 0) {
    const rg = c.createRadialGradient(0, 8, 0, 0, 14, 18);
    rg.addColorStop(0, rgba([190, 224, 255], 0.85 * retro));
    rg.addColorStop(0.4, rgba([120, 180, 255], 0.4 * retro));
    rg.addColorStop(1, rgba([90, 150, 255], 0));
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = rg;
    c.beginPath();
    c.ellipse(0, 14, 9, 18, 0, 0, Math.PI * 2);
    c.fill();
  }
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
function drawCountdown(c, digit, k) {
  c.save();
  c.translate(W / 2, H * 0.36);
  c.scale(lerp(1.5, 0.85, easeOut(k)), lerp(1.5, 0.85, easeOut(k)));
  c.globalAlpha = 1 - easeIn(k) * 0.6;
  c.textAlign = 'center';
  c.font = '800 86px ui-monospace, monospace';
  c.shadowColor = 'rgba(255,206,150,0.9)';
  c.shadowBlur = 38;
  c.fillStyle = '#fff3df';
  c.fillText(String(digit), 0, 30);
  c.shadowBlur = 0;
  c.globalAlpha = (1 - k) * 0.6;
  c.strokeStyle = 'rgba(255,206,150,0.8)';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(0, 0, 58 + k * 56, 0, Math.PI * 2);
  c.stroke();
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
function drawTopMorph(c, x, y, scale, heat, alpha) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.globalAlpha = alpha;
  c.globalCompositeOperation = 'lighter';
  // engine glow at the tail
  const eg = c.createRadialGradient(0, 12, 0, 0, 12, 13);
  eg.addColorStop(0, 'rgba(255,246,220,0.9)');
  eg.addColorStop(0.5, 'rgba(255,200,120,0.4)');
  eg.addColorStop(1, 'rgba(255,170,80,0)');
  c.fillStyle = eg;
  c.beginPath();
  c.arc(0, 12, 13, 0, Math.PI * 2);
  c.fill();
  // entry plasma at the nose when hot
  if (heat > 0) {
    const cap = c.createRadialGradient(0, -16, 0, 0, -18, 16);
    cap.addColorStop(0, rgba([255, 255, 245], 0.9 * heat));
    cap.addColorStop(0.5, rgba([255, 206, 150], 0.6 * heat));
    cap.addColorStop(1, rgba([255, 150, 70], 0));
    c.fillStyle = cap;
    c.beginPath();
    c.ellipse(0, -16, 14 * (0.8 + 0.4 * heat), 16 * (0.8 + 0.4 * heat), 0, 0, Math.PI * 2);
    c.fill();
  }
  c.globalCompositeOperation = 'source-over';
  // hull (top-down: nose up, swept wings)
  c.fillStyle = '#283a52';
  c.beginPath();
  c.moveTo(0, -17);
  c.lineTo(6, -2);
  c.lineTo(14, 10);
  c.lineTo(5, 8);
  c.lineTo(3, 14);
  c.lineTo(-3, 14);
  c.lineTo(-5, 8);
  c.lineTo(-14, 10);
  c.lineTo(-6, -2);
  c.closePath();
  c.fill();
  // lit spine
  c.fillStyle = '#4a6488';
  c.beginPath();
  c.moveTo(0, -17);
  c.lineTo(3, 6);
  c.lineTo(-3, 6);
  c.closePath();
  c.fill();
  // cockpit
  c.fillStyle = 'rgba(150,210,255,0.9)';
  c.beginPath();
  c.ellipse(0, -6, 2.4, 4, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
function drawCloudDeck(c, B, alt, scroll) {
  const tint = mix(B.cloud, B.skyLow, 0.12);
  const lit = mix(B.cloud, [255, 255, 255], 0.3);
  if (B.cloudDensity > 0.05) {
    const n = Math.round(18 * B.cloudDensity);
    for (let i = 0; i < n; i++) {
      const sp = 0.5 + hash(i, 3);
      let fx = (hash(i, 11) * 1.6 - scroll * 0.018 * sp) % 1.6;
      fx = ((fx % 1.6) + 1.6) % 1.6;
      const x = fx * (W * 1.5) - W * 0.25;
      let fy = (hash(i, 17) * 1.6 - scroll * 0.01 * sp) % 1.6;
      fy = ((fy % 1.6) + 1.6) % 1.6;
      const y = fy * (H * 1.4) - H * 0.2;
      const r = lerp(45, 150, hash(i, 5));
      cloudPuff(c, x, y, r, alt * (0.35 + 0.5 * hash(i, 7)), tint, lit);
    }
  }
  const deck = alt * alt; // socked-in high, clears as we descend
  if (deck > 0.01) {
    c.fillStyle = rgba(mix(B.cloud, B.haze, 0.4), deck * 0.6);
    c.fillRect(0, 0, W, H);
  }
  drawParticles(c, B, 1 - alt);
}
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
  const B = BIOMES[STATE.biome];
  const sa = shakeAmt(t);
  const sx = sa ? (Math.random() - 0.5) * sa : 0;
  const sy = sa ? (Math.random() - 0.5) * sa : 0;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = '#03040a';
  ctx.fillRect(-12, -12, W + 24, H + 24);

  if (t < 0.45) {
    // ── top-down regime: orbit, then the morph fires as a speck into the planet ──
    drawOrbit(ctx, B, t);
    drawSpeck(ctx, B, t);
  } else {
    // ── top-down regime: the atmosphere is a higher layer over the surface scene ──
    const alt = 1 - ease(clamp01((t - 0.45) / 0.55)); // 1 = high in cloud, 0 = on the ground
    const heat = clamp01(1 - (t - 0.45) / 0.14);
    const land = ease(clamp01((t - 0.9) / 0.1));

    // GROUND: the real top-down surface, with a slight approach zoom as we drop
    if (surfReady) {
      const zoom = lerp(0.9, 1, 1 - alt);
      const dw = W * zoom,
        dh = H * zoom;
      ctx.drawImage(surfBuf, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, rgb(B.groundFar));
      g.addColorStop(1, rgb(B.groundNear));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // haze tint over the ground, heavy high
    ctx.fillStyle = rgba(B.haze, 0.4 * alt);
    ctx.fillRect(0, 0, W, H);

    // the morph descending onto the surface (top-down): shadow converges, hull grows.
    // fades into the rover that's already in the surface render at touchdown.
    const cx = W * 0.5,
      cy = H * 0.46;
    const mscale = lerp(0.42, 0.95, 1 - alt);
    const fade = 1 - ease(clamp01((t - 0.92) / 0.05));
    if (fade > 0) {
      const shX = cx + alt * 26,
        shY = cy + alt * 18;
      ctx.save();
      ctx.globalAlpha = fade * (0.12 + 0.45 * (1 - alt));
      ctx.fillStyle = '#05070c';
      ctx.beginPath();
      ctx.ellipse(shX, shY, 13 * mscale, 6.5 * mscale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      drawTopMorph(ctx, cx, cy, mscale, heat, fade);
    }
    // touchdown dust ring
    if (land > 0) {
      for (let i = 0; i < 14; i++) {
        const a2 = (i / 14) * Math.PI * 2 + hash(i, 2);
        const dist = lerp(8, 70, easeOut(land)) * (0.6 + hash(i, 3) * 0.5);
        const dx = Math.cos(a2) * dist,
          dy = Math.sin(a2) * dist;
        const r = lerp(6, 22, easeOut(land)) * (0.6 + hash(i, 4) * 0.5);
        const gg = ctx.createRadialGradient(cx + dx, cy + dy, 0, cx + dx, cy + dy, r);
        gg.addColorStop(0, rgba(mix(B.groundNear, [220, 210, 180], 0.5), 0.45 * (1 - land)));
        gg.addColorStop(1, rgba(B.groundNear, 0));
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // CLOUD DECK above us: socked-in high, parts as we descend, puffs streaming past
    drawCloudDeck(ctx, B, alt, STATE.scroll);
    // surface HUD slides in at the end
    drawHUD(ctx, land);
  }

  ctx.restore();

  // entry flash where the speck enters the planet
  const flash = clamp01(1 - Math.abs(t - 0.45) / 0.05);
  if (flash > 0) {
    ctx.fillStyle = rgba([255, 252, 245], flash * 0.85);
    ctx.fillRect(0, 0, W, H);
  }
  vignette(ctx);
}

// ════════════════════════════ loop + controls ════════════════════════════
let last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last);
  last = now;
  STATE.time += dt / 1000;
  // forward motion through the atmosphere (drives cloud + ground scroll)
  STATE.scroll += dt * (0.05 + 1.4 * ease(clamp01((STATE.t - 0.45) / 0.45)));
  STATE.cloudRise += dt * (0.06 + 0.9 * ease(clamp01((STATE.t - 0.45) / 0.5)));
  if (STATE.playing) {
    STATE.t = Math.min(1, STATE.t + dt / 12000);
    scrub.value = String((STATE.t * 1000) | 0);
    if (STATE.t >= 1) {
      STATE.playing = false;
      playBtn.textContent = 'Replay';
    }
  }
  phaseLbl.textContent = phaseName(STATE.t);
  render(STATE.t);
  requestAnimationFrame(frame);
}
scrub.addEventListener('input', () => {
  STATE.t = +scrub.value / 1000;
  STATE.playing = false;
  playBtn.textContent = 'Play';
});
playBtn.addEventListener('click', () => {
  if (STATE.t >= 1) STATE.t = 0;
  STATE.playing = !STATE.playing;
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
    buildSurface(key);
    [...biomesRow.children].forEach((c) => c.classList.remove('on'));
    b.classList.add('on');
  });
  biomesRow.appendChild(b);
}

initStars();
buildSurface(STATE.biome);
requestAnimationFrame(frame);
window.__descent = {
  set(t, biome) {
    STATE.t = t;
    if (biome) STATE.biome = biome;
    STATE.time = 2;
  },
  STATE,
};
window.__ready = true;
