// ─────────────────────────────────────────────────────────────────────────
// DESCENT — continuous orbit → atmosphere → surface, with a per-biome
// atmospheric flight view (reused later for atmospheric combat).
//
// The whole thing hangs off ONE descent parameter t (0 = top-down orbit, 1 =
// side-on surface). A pitch-driven horizon rotates the camera continuously from
// looking straight down at the planet to looking across its surface, so the
// real top-down space view and the real side-on surface view are bridged by a
// single move instead of a cut. The atmosphere (sky, cloud, ground, light,
// particles) is keyed per planet type.
//
// This pass builds the perspective spine + the biome atmosphere model. Countdown,
// launch, audio, and the real-asset swap layer on after the camera is locked.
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
// Each planet type owns its full atmospheric look. This is the model that gets
// reused for atmospheric combat: sky band, ground band, cloud character, light,
// and per-type particles (embers, snow, dust, thin-air stars).
const BIOMES = {
  temperate: {
    label: 'TEMPERATE',
    disc: [74, 132, 150], // planet seen from orbit
    discLand: [92, 150, 96],
    skyHigh: [42, 92, 168],
    skyLow: [150, 200, 238],
    haze: [186, 212, 234],
    groundFar: [128, 156, 120],
    groundNear: [60, 84, 52],
    cloud: [242, 248, 255],
    cloudDensity: 0.8,
    cloudSoft: 1.0,
    light: [255, 246, 220],
    heat: [255, 150, 70],
    particle: null,
    star: false,
  },
  scorched: {
    label: 'SCORCHED',
    disc: [150, 72, 46],
    discLand: [120, 56, 38],
    skyHigh: [54, 18, 26],
    skyLow: [204, 92, 50],
    haze: [232, 138, 78],
    groundFar: [120, 60, 40],
    groundNear: [38, 18, 14],
    cloud: [126, 74, 62],
    cloudDensity: 0.55,
    cloudSoft: 0.7,
    light: [255, 198, 138],
    heat: [255, 110, 36],
    particle: 'ember',
    star: false,
  },
  ice: {
    label: 'ICE',
    disc: [150, 182, 206],
    discLand: [196, 214, 230],
    skyHigh: [110, 146, 190],
    skyLow: [212, 230, 242],
    haze: [228, 238, 248],
    groundFar: [202, 216, 232],
    groundNear: [146, 168, 196],
    cloud: [236, 244, 252],
    cloudDensity: 0.7,
    cloudSoft: 1.3,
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
    skyLow: [22, 24, 34],
    haze: [54, 56, 68],
    groundFar: [96, 96, 104],
    groundNear: [42, 42, 50],
    cloud: [70, 70, 80],
    cloudDensity: 0.06, // almost no atmosphere
    cloudSoft: 0.5,
    light: [240, 240, 248],
    heat: [120, 120, 150],
    particle: 'dust',
    star: true, // stars stay visible through the thin air
  },
};

const STATE = {
  t: 0,
  playing: false,
  scroll: 0,
  biome: 'temperate',
  muted: false,
  time: 0,
};

// ════════════════════════════ starfield ════════════════════════════
let stars = [];
function initStars() {
  stars = [];
  for (let i = 0; i < 160; i++)
    stars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.2 + 0.3 });
}
function drawStars(c, alpha, maxY) {
  for (const s of stars) {
    if (maxY != null && s.y > maxY) continue;
    const tw = 0.6 + 0.4 * Math.sin(STATE.time * 3 + s.x);
    c.globalAlpha = alpha * tw * 0.8;
    c.fillStyle = '#dce8ff';
    c.fillRect(s.x, s.y, s.r, s.r);
  }
  c.globalAlpha = 1;
}

// ════════════════════════════ space / orbit (top-down) ════════════════════════════
// The real framing: star + orbit rings on the left, the planet on its ring, the
// vessel beside it. As the dive begins we zoom toward the planet until its disc
// fills the screen and the atmosphere takes over.
function drawSpace(c, B, zoomK, t) {
  drawStars(c, 1 - zoomK * 0.5);
  const sunA = 1 - ease(clamp01(zoomK * 1.4));
  // star + orbit rings (fade as we dive)
  if (sunA > 0.01) {
    c.save();
    c.globalAlpha = sunA;
    const sx = W * 0.14,
      sy = H * 0.52;
    c.strokeStyle = 'rgba(120,130,150,0.3)';
    c.lineWidth = 1;
    for (let r = 1; r <= 2; r++) {
      c.beginPath();
      c.ellipse(sx, sy, 230 * r * 0.7, 150 * r * 0.7, 0, 0, Math.PI * 2);
      c.stroke();
    }
    const sg = c.createRadialGradient(sx, sy, 0, sx, sy, 64);
    sg.addColorStop(0, '#fff2c0');
    sg.addColorStop(0.5, '#f4a72a');
    sg.addColorStop(1, 'rgba(244,120,30,0)');
    c.fillStyle = sg;
    c.beginPath();
    c.arc(sx, sy, 64, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  // the planet disc — grows + recentres as we zoom in
  const px = lerp(W * 0.62, W * 0.5, zoomK);
  const py = lerp(H * 0.52, H * 0.5, zoomK);
  const pr = lerp(30, H * 1.0, easeIn(zoomK));
  drawDisc(c, B, px, py, pr, zoomK);
  // vessel beside the planet, diving toward it
  const vA = 1 - ease(clamp01((zoomK - 0.3) / 0.4));
  if (vA > 0.01) {
    const vx = lerp(W * 0.5, px, clamp01(zoomK * 1.5));
    const vy = lerp(H * 0.49, py - pr * 0.4, clamp01(zoomK * 1.5));
    c.save();
    c.globalAlpha = vA;
    drawVessel(c, vx, vy, lerp(1, 0.5, zoomK));
    c.restore();
  }
  // ORBITING label at the very top of the descent
  if (zoomK < 0.2) {
    c.save();
    c.globalAlpha = (1 - zoomK / 0.2) * 0.85;
    c.textAlign = 'center';
    c.font = '700 15px ui-monospace, monospace';
    c.fillStyle = '#9fd0ff';
    c.fillText('O R B I T I N G   ' + B.label, W / 2, H * 0.08);
    c.textAlign = 'left';
    c.restore();
  }
}
function drawDisc(c, B, cx, cy, r, zoomK) {
  // lit sphere in the biome's orbital colour, with an atmosphere limb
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
  // surface mottling
  c.globalAlpha = 0.4;
  const step = Math.max(4, r * 0.02);
  for (let y = cy - r; y < cy + r; y += step)
    for (let x = cx - r; x < cx + r; x += step) {
      const n = fbm(x * 0.02 + STATE.scroll * 0.02, y * 0.02, 3);
      if (n > 0.62) {
        c.fillStyle = rgba(mix(B.discLand, B.groundNear, 0.5), (n - 0.62) * 1.5);
        c.fillRect(x, y, step, step);
      }
    }
  c.globalAlpha = 1;
  c.restore();
  // atmosphere limb
  if (zoomK < 0.85) {
    c.save();
    c.globalAlpha = 1 - zoomK / 0.85;
    c.lineWidth = Math.max(2, r * 0.012);
    c.strokeStyle = rgba(mix(B.skyLow, [255, 255, 255], 0.4), 0.7);
    c.beginPath();
    c.arc(cx, cy, r + 1, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }
}

// ════════════════════════════ sky (side-on, per biome) ════════════════════════════
function drawSky(c, B, horizonY, heat) {
  const hy = Math.max(0, horizonY);
  if (hy > 0) {
    const g = c.createLinearGradient(0, 0, 0, hy);
    g.addColorStop(0, rgb(B.skyHigh));
    g.addColorStop(1, rgb(B.skyLow));
    c.fillStyle = g;
    c.fillRect(0, 0, W, hy);
    if (B.star) drawStars(c, 0.5, hy * 0.7);
  }
  // haze hugging the horizon
  if (horizonY > -40 && horizonY < H) {
    const hg = c.createLinearGradient(0, horizonY - 70, 0, horizonY + 6);
    hg.addColorStop(0, rgba(B.haze, 0));
    hg.addColorStop(1, rgba(B.haze, 0.85));
    c.fillStyle = hg;
    c.fillRect(0, Math.max(0, horizonY - 70), W, 80);
  }
  // entry heat wash at the top as we punch through
  if (heat > 0) {
    const g = c.createLinearGradient(0, 0, 0, H * 0.55);
    g.addColorStop(0, rgba(B.heat, 0.6 * heat));
    g.addColorStop(1, rgba(B.heat, 0));
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = g;
    c.fillRect(0, 0, W, H * 0.55);
    c.restore();
  }
}

// ════════════════════════════ ground (Mode-7-ish, receding) ════════════════════════════
function drawRidge(c, B, baseY, off, h, col, fillDown) {
  c.fillStyle = rgb(col);
  c.beginPath();
  c.moveTo(0, baseY);
  for (let x = 0; x <= W; x += 6) {
    const n = fbm((x + off) * 0.012, 7.3, 3);
    c.lineTo(x, baseY - n * h);
  }
  c.lineTo(W, baseY + fillDown);
  c.lineTo(0, baseY + fillDown);
  c.closePath();
  c.fill();
}
function drawGround(c, B, horizonY, camH, scroll, descK) {
  if (horizonY >= H) return;
  const top = Math.max(0, Math.floor(horizonY));
  const g = c.createLinearGradient(0, Math.max(horizonY, 0), 0, H);
  g.addColorStop(0, rgb(mix(B.groundFar, B.haze, 0.55)));
  g.addColorStop(0.4, rgb(B.groundFar));
  g.addColorStop(1, rgb(B.groundNear));
  c.fillStyle = g;
  c.fillRect(0, top, W, H - top);
  // mountain ridgelines at the horizon (matches the surface view's wavy skyline)
  if (horizonY > -20 && horizonY < H - 4) {
    drawRidge(c, B, horizonY + 2, scroll * 0.15, 16, mix(B.groundFar, B.haze, 0.35), 26);
    drawRidge(c, B, horizonY + 26, scroll * 0.32, 13, mix(B.groundFar, B.groundNear, 0.5), 40);
  }
  // scrolling surface relief, denser + larger toward the bottom (perspective)
  if (descK > 0.05 && horizonY < H) {
    const FOCAL = 200;
    c.globalAlpha = 0.5;
    for (let i = 0; i < 90; i++) {
      let dz = ((((i * 26 - scroll) % 1400) + 1400) % 1400) + 16;
      const py = (camH * FOCAL) / dz;
      const yy = horizonY + py;
      if (yy < horizonY + 4 || yy > H) continue;
      const sp = clamp01(py / (H - horizonY));
      const x = hash(i, 2) * W;
      const n = fbm(x * 0.02, dz * 0.01, 2);
      c.fillStyle = rgba(mix(B.groundFar, B.groundNear, sp), n * 0.5 * sp);
      c.fillRect(x - sp * 4, yy, 3 + sp * 10, 1 + sp * 4);
    }
    c.globalAlpha = 1;
  }
}

// ════════════════════════════ clouds (per biome) ════════════════════════════
let clouds = [];
function initClouds() {
  clouds = [];
  for (let i = 0; i < 46; i++)
    clouds.push({
      lx: Math.random() * 2 - 1,
      ly: Math.random() * 2 - 1,
      zp: Math.random(),
      s: Math.random() * 0.7 + 0.55,
      seed: Math.random() * 1000,
    });
}
function cloudBlob(c, x, y, r, alpha, tint, lit) {
  for (let i = 0; i < 4; i++) {
    const ox = Math.cos(i * 1.9) * r * 0.45,
      oy = Math.sin(i * 2.4) * r * 0.3;
    const rr = r * (0.45 + 0.5 * hash(i, (x | 0) + i));
    const g = c.createRadialGradient(x + ox + rr * 0.2, y + oy - rr * 0.25, 0, x + ox, y + oy, rr);
    g.addColorStop(0, rgba(lit, alpha * 0.75));
    g.addColorStop(0.5, rgba(tint, alpha * 0.4));
    g.addColorStop(1, rgba(tint, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(x + ox, y + oy, rr, 0, Math.PI * 2);
    c.fill();
  }
}
function drawClouds(c, B, pitchK, descK, heat) {
  const presence = ease(clamp01(pitchK * 1.4)) * B.cloudDensity;
  if (presence < 0.02) return;
  const vpx = W * 0.5,
    vpy = lerp(-H * 0.2, H * 0.34, pitchK);
  const speed = 0.12 + 0.34 * descK;
  const tint = mix(B.cloud, B.skyLow, 0.25);
  const lit = mix(B.cloud, B.heat, heat * 0.4);
  const drawn = clouds
    .map((p) => ({ p, z: (p.zp + STATE.time * speed) % 1 }))
    .sort((a, b) => a.z - b.z);
  for (const { p, z } of drawn) {
    const ez = z * z * z;
    const scale = lerp(0.15, 5.2, ez) * p.s * B.cloudSoft;
    const px = vpx + p.lx * W * lerp(0.15, 2.1, ez);
    const py = vpy + p.ly * H * 0.45 * lerp(0.25, 2.3, ez) + ez * H * 0.28;
    const fade = Math.sin(clamp01(z) * Math.PI);
    cloudBlob(c, px, py, 64 * scale, fade * lerp(0.3, 0.78, z) * presence, tint, lit);
  }
  // biome particles streaming past
  drawParticles(c, B, descK);
}
function drawParticles(c, B, descK) {
  if (!B.particle) return;
  c.save();
  if (B.particle === 'ember') c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 36; i++) {
    const x = (((hash(i, 1) + STATE.time * (0.05 + hash(i, 4) * 0.1)) % 1) * W + W) % W;
    const fall = B.particle === 'ember' ? -1 : 1;
    const y = (((hash(i, 2) + STATE.time * (0.5 + descK) * fall) % 1.2) * H + H) % H;
    if (B.particle === 'ember') {
      c.fillStyle = rgba(mix([255, 180, 80], [255, 90, 40], hash(i, 3)), 0.6);
      c.fillRect(x, y, 1.6, 1.6);
    } else if (B.particle === 'snow') {
      c.fillStyle = rgba([235, 244, 252], 0.7);
      c.fillRect(x, y, 1.8, 1.8);
    } else {
      c.fillStyle = rgba([150, 145, 130], 0.4);
      c.fillRect(x, y, 1.4, 1.4);
    }
  }
  c.restore();
}

// ════════════════════════════ descender craft ════════════════════════════
function drawCraft(c, x, y, scale, angle, heat) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scale, scale);
  if (heat > 0) {
    const cap = c.createRadialGradient(0, -8, 0, 0, -2, 24);
    cap.addColorStop(0, rgba([255, 255, 245], 0.9 * heat));
    cap.addColorStop(0.4, rgba([255, 206, 150], 0.7 * heat));
    cap.addColorStop(1, rgba([255, 150, 70], 0));
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = cap;
    c.beginPath();
    c.ellipse(0, -6, 16 * (0.8 + 0.4 * heat), 21 * (0.8 + 0.5 * heat), 0, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = 'source-over';
  }
  const eg = c.createRadialGradient(0, 9, 0, 0, 9, 14);
  eg.addColorStop(0, 'rgba(255,246,220,0.8)');
  eg.addColorStop(0.5, 'rgba(255,200,120,0.4)');
  eg.addColorStop(1, 'rgba(255,170,80,0)');
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = eg;
  c.beginPath();
  c.arc(0, 9, 14, 0, Math.PI * 2);
  c.fill();
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#1a2740';
  c.beginPath();
  c.moveTo(0, -13);
  c.lineTo(7, 7);
  c.lineTo(3, 10);
  c.lineTo(-3, 10);
  c.lineTo(-7, 7);
  c.closePath();
  c.fill();
  c.fillStyle = '#3a5a78';
  c.beginPath();
  c.moveTo(0, -13);
  c.lineTo(7, 7);
  c.lineTo(0, 5);
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(150,210,255,0.9)';
  c.fillRect(-1, -6, 2, 4);
  c.restore();
}
function drawVessel(c, x, y, scale) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.fillStyle = '#27374f';
  c.beginPath();
  c.moveTo(-16, 0);
  c.lineTo(10, -4);
  c.lineTo(18, 0);
  c.lineTo(10, 4);
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(150,210,255,0.85)';
  for (let i = 0; i < 4; i++) c.fillRect(-10 + i * 5, -1, 1.5, 1.5);
  c.restore();
}
function drawDescender(c, B, t, pitchK, descK, heat) {
  // pod fired in space, descends through the atmosphere, settles near the surface
  if (t < 0.16) return;
  const k = clamp01((t - 0.16) / 0.84);
  const bank = Math.sin(STATE.time * 1.3) * 0.06 * ease(pitchK);
  const x = W * 0.5 + Math.sin(STATE.time * 0.7) * 24 * ease(pitchK);
  const y = lerp(H * 0.4, H * 0.56, ease(pitchK));
  const sc = lerp(0.8, 1.5, descK);
  drawCraft(c, x, y, sc, bank, heat);
  void k;
}

// ════════════════════════════ overlays ════════════════════════════
function vignette(c) {
  const v = c.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.5, H * 0.78);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.5)');
  c.fillStyle = v;
  c.fillRect(0, 0, W, H);
}

// ════════════════════════════ master render ════════════════════════════
function phaseName(t) {
  if (t < 0.12) return 'orbit';
  if (t < 0.4) return 'descent';
  if (t < 0.49) return 'atmospheric entry';
  if (t < 0.74) return 'entering atmosphere';
  if (t < 0.9) return 'atmospheric flight';
  return 'surface';
}
function render(t) {
  const B = BIOMES[STATE.biome];
  const zoomK = ease(clamp01((t - 0.12) / 0.28));
  const pitchK = ease(clamp01((t - 0.49) / 0.25));
  const descK = ease(clamp01((t - 0.62) / 0.38));
  const horizonY = lerp(-H * 0.18, H * 0.3, pitchK);
  const camH = lerp(1200, 90, descK);
  const heat = clamp01(1 - Math.abs(t - 0.44) / 0.14);
  const spaceA = 1 - ease(clamp01((t - 0.4) / 0.07));
  const atmoA = ease(clamp01((t - 0.42) / 0.07));

  ctx.fillStyle = '#03040a';
  ctx.fillRect(0, 0, W, H);

  if (atmoA > 0.01) {
    ctx.save();
    ctx.globalAlpha = atmoA;
    drawSky(ctx, B, horizonY, heat);
    drawGround(ctx, B, horizonY, camH, STATE.scroll, descK);
    drawClouds(ctx, B, pitchK, descK, heat);
    ctx.restore();
  }
  if (spaceA > 0.01) {
    ctx.save();
    ctx.globalAlpha = spaceA;
    drawSpace(ctx, B, zoomK, t);
    ctx.restore();
  }
  drawDescender(ctx, B, t, pitchK, descK, heat);

  const flash = clamp01(1 - Math.abs(t - 0.44) / 0.08);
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
  STATE.scroll += dt * (0.04 + 0.5 * ease(clamp01((STATE.t - 0.5) / 0.5)));
  if (STATE.playing) {
    STATE.t = Math.min(1, STATE.t + dt / 11000);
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
    [...biomesRow.children].forEach((c) => c.classList.remove('on'));
    b.classList.add('on');
    initClouds();
  });
  biomesRow.appendChild(b);
}

initStars();
initClouds();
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
