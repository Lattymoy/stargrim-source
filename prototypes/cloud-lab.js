// ─────────────────────────────────────────────────────────────────────────────
// CLOUD LAB — tuning rig for the arrival atmosphere.
//
// The arrival clouds rendered the way the surface scene actually sees the world:
// NOISE-SHAPED cloud masses on HORIZONTAL PLANES at real world altitudes, warped
// onto the screen through surfaceWorld's AFFINE oblique projection. Descending
// (the altitude scrub) slides each plane past eye level; you look down on lit
// tops, white out passing through, then look up at shaded undersides. Lit by a
// sun direction, colour-graded space -> biome sky by altitude, posterized for the
// pixel-art read.
//
// This is a standalone TUNER. Dial the look here (sliders + biome presets + the
// altitude scrub + COPY TUNING), then the locked params port into
// surfaceWorld.renderArrivalAtmo. Nothing here is wired into the game.
// ─────────────────────────────────────────────────────────────────────────────

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');

// virtual render size (portrait, matches the surface scene's feel)
let W = 360;
let H = 640;

// ── projection (replicated EXACTLY from surfaceWorld; affine: projX(wx), projY(wy,wz)) ──
const ZV = 1.25; // vertical+horizontal projection scale (rover form)
const TILT = 0.92; // TILT_EXPLORE
const T_CT = Math.cos(TILT); // depth -> screen-y compression (~0.606)
const T_HS = 1.25; // height -> screen-y lift
let HORIZON = Math.round(H * 0.62);
const BW = () => W;

// ── noise (matches surfaceWorld hash/vnoise/fbm so the port is seamless) ──
function hash(x, y, s) {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + (s | 0) * 144124211;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  const a = hash(x0, y0, s),
    b = hash(x0 + 1, y0, s),
    c = hash(x0, y0 + 1, s),
    d = hash(x0 + 1, y0 + 1, s);
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}
// 5-octave fbm for cloud detail (more octaves than the terrain's 3 for billow)
function fbmC(x, y, s, oct) {
  let v = 0,
    amp = 0.55,
    f = 1,
    norm = 0;
  for (let i = 0; i < oct; i++) {
    v += vnoise(x * f, y * f, s + i * 7) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.07;
  }
  return v / norm;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, k) => a + (b - a) * k;
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = clamp01(t);
  return t * t * (3 - 2 * t);
};

// ── biome presets: sky grade (space top -> biome sky bottom) + cloud tint ──
// matched in intent to surfaceWorld SUN.skyCol per feature; tuned live here.
const BIOMES = {
  temperate: {
    skyTop: [10, 14, 28],
    skyBot: [150, 174, 208],
    cloud: [240, 246, 252],
    whiteMix: 0.6,
  },
  ice: { skyTop: [14, 22, 36], skyBot: [184, 204, 224], cloud: [234, 242, 250], whiteMix: 0.72 },
  lava: { skyTop: [22, 10, 8], skyBot: [128, 60, 38], cloud: [214, 150, 120], whiteMix: 0.22 },
  barren: { skyTop: [16, 14, 16], skyBot: [120, 104, 96], cloud: [214, 200, 188], whiteMix: 0.4 },
};

// ── tunables (COPY TUNING emits these) ──
const P = {
  biome: 'temperate',
  camAlt: 470, // altitude scrub (descent height above the ground)
  layers: 4, // cloud planes
  topAlt: 560, // highest plane altitude
  botAlt: 70, // lowest plane altitude
  span: 900, // world span of each cloud patch (covers the screen at altitude)
  noiseScale: 360, // larger = bigger cloud forms (world units per noise cell)
  coverage: 0.5, // cloud vs clear (noise threshold; higher = more cloud)
  softness: 0.16, // edge softness
  posterize: 5, // opacity bands (pixel-art read; 0 = off)
  octaves: 5, // fbm detail
  windX: 7, // scroll (world u/s)
  windY: 2,
  parallax: 0.45, // per-layer scroll spread (closer = faster)
  band: 64, // whiteout half-thickness (passing through a plane)
  fade: 320, // altitude distance over which a passed plane fades out
  sunAz: 50, // sun azimuth (deg; 0 = right, sweeps the lit side)
  sunEl: 42, // sun elevation (deg; lower = longer shadow-side falloff)
  light: 0.55, // sun light strength on the tops
  underShade: 0.5, // how much darker undersides read
  haze: 0.34, // overall atmospheric haze fill at altitude
  res: 220, // cloud texture buffer resolution (lower = chunkier pixels)
};

// ── per-layer cloud texture (built once per param change; alpha = cloud mass) ──
let layers = [];
function buildLayerTex(seed) {
  const res = Math.max(64, Math.min(384, P.res | 0));
  const buf = document.createElement('canvas');
  buf.width = res;
  buf.height = res;
  const bx = buf.getContext('2d');
  const img = bx.createImageData(res, res);
  const dat = img.data;
  const cell = res / (P.span / P.noiseScale); // texels per noise cell
  const cov = P.coverage;
  const soft = P.softness;
  const steps = Math.max(2, P.posterize | 0 || 4); // cel-shade levels (pixel-art read)

  // pass 1: density field (treated as cloud thickness for the lighting normal)
  const dn = new Float32Array(res * res);
  for (let py = 0; py < res; py++) {
    for (let px = 0; px < res; px++) {
      const nx = px / cell;
      const ny = py / cell;
      let d = fbmC(nx, ny, seed, P.octaves);
      // a larger-scale mass opens big gaps between cloud banks
      const macro = fbmC(nx * 0.45, ny * 0.45, seed + 51, 3);
      d = d * 0.7 + macro * 0.55 - 0.12;
      dn[py * res + px] = d;
    }
  }

  // sun in texture space: azimuth -> 2D light vector, biased to come from above
  const az = (P.sunAz * Math.PI) / 180;
  let lx = Math.cos(az);
  let ly = -Math.abs(Math.sin(az)) - 0.35;
  const llen = Math.hypot(lx, ly) || 1;
  lx /= llen;
  ly /= llen;

  // pass 2: soft mass (alpha) + baked cel shading from the billow normal
  for (let py = 0; py < res; py++) {
    for (let px = 0; px < res; px++) {
      const i = py * res + px;
      const d = dn[i];
      let mass = ss(cov - soft, cov + soft, d);
      // border fade to clear so a scrolling patch shows sky at its edges, no seam
      const ex = Math.min(px, res - px) / (res * 0.14);
      const ey = Math.min(py, res - py) / (res * 0.14);
      mass *= clamp01(ex) * clamp01(ey);
      // density gradient -> pseudo-normal of the billow surface; light it
      const xm = dn[py * res + Math.max(0, px - 1)];
      const xp = dn[py * res + Math.min(res - 1, px + 1)];
      const ym = dn[Math.max(0, py - 1) * res + px];
      const yp = dn[Math.min(res - 1, py + 1) * res + px];
      const gx = xp - xm;
      const gy = yp - ym;
      let shade = 0.6 - (gx * lx + gy * ly) * 5.5 + (d - cov) * 0.5;
      shade = clamp01(shade);
      shade = Math.round(shade * steps) / steps; // cel steps
      // ramp: white lit billows -> blue-grey shadowed crevices
      const o = i * 4;
      dat[o] = (150 + 105 * shade) | 0;
      dat[o + 1] = (158 + 97 * shade) | 0;
      dat[o + 2] = (172 + 83 * shade) | 0;
      dat[o + 3] = (clamp01(mass) * 255) | 0;
    }
  }
  bx.putImageData(img, 0, 0);
  return buf;
}

function rebuild() {
  const n = Math.max(1, P.layers | 0);
  layers = [];
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0.5 : i / (n - 1);
    const alt = lerp(P.botAlt, P.topAlt, k);
    layers.push({
      alt,
      tex: buildLayerTex(100 + i * 13),
      par: lerp(1.3, 0.55, k), // lower planes scroll a touch faster (parallax)
      seed: 100 + i * 13,
    });
  }
}

// ── a tiny morpher silhouette for scale (camera-locked centre, descends with you) ──
function drawShip(camAlt) {
  const x = W * 0.5;
  const y = H * 0.5 + 6;
  const s = 1.15;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#2f3a55';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(4, 6);
  ctx.lineTo(10, 9);
  ctx.lineTo(2, 10);
  ctx.lineTo(0, 13);
  ctx.lineTo(-2, 10);
  ctx.lineTo(-10, 9);
  ctx.lineTo(-4, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8fa6c8';
  ctx.fillRect(-1.5, -8, 3, 12);
  // retro glow when low (near touchdown)
  const retro = clamp01(1 - camAlt / 120);
  if (retro > 0) {
    const g = ctx.createRadialGradient(0, 14, 0, 0, 14, 10);
    g.addColorStop(0, `rgba(120,200,255,${0.5 * retro})`);
    g.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-10, 8, 20, 16);
  }
  ctx.restore();
}

// ── sky grade: vertical space->biome gradient, deepening with altitude ──
function drawSky(camAlt) {
  const B = BIOMES[P.biome];
  const hi = ss(40, 520, camAlt); // 0 near ground .. 1 high up
  const top = mix(B.skyBot, B.skyTop, hi);
  const bot = mix(B.skyBot, mix(B.skyBot, B.skyTop, 0.4), hi);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgb(${top.map((v) => v | 0).join(',')})`);
  g.addColorStop(1, `rgb(${bot.map((v) => v | 0).join(',')})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

// ── one cloud plane: affine-warp the texture into the scene, light + grade + whiteout ──
const tmp = document.createElement('canvas');
const tmpCtx = tmp.getContext('2d');
function drawLayer(L, camAlt, t) {
  if (tmp.width !== W || tmp.height !== H) {
    tmp.width = W;
    tmp.height = H;
  }
  const dZ = L.alt - camAlt; // + = plane is above the camera
  const above = camAlt > L.alt; // looking down on lit tops
  const dist = Math.abs(dZ);

  let op = 1;
  if (!above) op *= clamp01(1 - (dist - P.band) / P.fade); // passed above us, recede out
  op *= clamp01(1.18 - dist / (P.fade * 1.7)); // general distance falloff
  const inside = clamp01(1 - dist / P.band); // 1 = dead inside the plane (whiteout)
  if (op <= 0.003 && inside <= 0.003) return;

  const B = BIOMES[P.biome];
  const span = P.span;
  const texelW = span / L.tex.width;
  const a = ZV * texelW;
  const d = T_CT * ZV * texelW;
  const sx = P.windX * t * L.par;
  const sy = P.windY * t * L.par;
  const e = BW() / 2 + ZV * (sx - span / 2);
  const f = HORIZON - dZ * T_HS * ZV + T_CT * ZV * (sy - span / 2);
  const onScreen = f + d * L.tex.height > -30 && f < H + 30;

  if (onScreen) {
    tmpCtx.setTransform(1, 0, 0, 1, 0, 0);
    tmpCtx.clearRect(0, 0, W, H);
    tmpCtx.imageSmoothingEnabled = false;
    tmpCtx.setTransform(a, 0, 0, d, e, f);
    tmpCtx.drawImage(L.tex, 0, 0);
    tmpCtx.setTransform(1, 0, 0, 1, 0, 0);
    tmpCtx.globalCompositeOperation = 'source-atop';

    // atmospheric perspective: higher/farther planes wash toward the sky colour
    const hi = ss(40, 540, L.alt);
    const sky = mix(B.skyBot, B.skyTop, hi * 0.55);
    const atmo = clamp01(0.1 + hi * 0.38 + P.haze * 0.25);
    tmpCtx.fillStyle = `rgba(${sky.map((v) => v | 0).join(',')},${atmo.toFixed(3)})`;
    tmpCtx.fillRect(0, 0, W, H);

    if (!above) {
      // undersides: darker, cooler when looking up at them
      const us = mix(B.skyTop, [22, 28, 46], 0.4);
      tmpCtx.fillStyle = `rgba(${us.map((v) => v | 0).join(',')},${(P.underShade * 0.72).toFixed(3)})`;
      tmpCtx.fillRect(0, 0, W, H);
    } else {
      // lit tops: a breath of sun warmth
      tmpCtx.fillStyle = `rgba(255,238,210,${(P.light * 0.28).toFixed(3)})`;
      tmpCtx.fillRect(0, 0, W, H);
    }
    tmpCtx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.globalAlpha = clamp01(op);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
  }

  // whiteout veil when inside the plane band (you're in the cloud)
  if (inside > 0.01) {
    const wc = mix([246, 249, 252], B.cloud, 0.18);
    ctx.save();
    ctx.fillStyle = `rgba(${wc.map((v) => v | 0).join(',')},${(inside * 0.92).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

// ── overall atmospheric haze fill, densest high (sits over the planes) ──
function drawHaze(camAlt) {
  const B = BIOMES[P.biome];
  const k = ss(30, 560, camAlt);
  if (k <= 0.01 || P.haze <= 0.01) return;
  const hz = mix(B.skyBot, B.cloud, 0.4);
  ctx.fillStyle = `rgba(${hz.map((v) => v | 0).join(',')},${(P.haze * k).toFixed(3)})`;
  ctx.fillRect(0, 0, W, H);
}

let startT = performance.now();
function render() {
  HORIZON = Math.round(H * 0.62);
  const camAlt = P.camAlt;
  const t = (performance.now() - startT) / 1000;
  drawSky(camAlt);
  // planes far -> near (highest altitude difference first so nearer planes draw on top)
  const order = layers
    .map((L, i) => ({ L, i, d: Math.abs(L.alt - camAlt) }))
    .sort((x, y) => y.d - x.d);
  for (const { L } of order) drawLayer(L, camAlt, t);
  drawHaze(camAlt);
  drawShip(camAlt);
}

// ── descent autoplay ──
let playing = false;
let playT = 0;
function tick() {
  if (playing) {
    playT += 1 / 60;
    const k = Math.min(1, playT / 5.2);
    const ke = k * k * k * (k * (k * 6 - 15) + 10); // smootherstep (matches arrival)
    P.camAlt = lerp(P.topAlt + 60, 8, ke);
    syncSlider('camAlt');
    if (k >= 1) {
      playing = false;
      const b = document.getElementById('btn-play');
      if (b) b.textContent = 'Play descent';
    }
  }
  render();
  requestAnimationFrame(tick);
}

// ─────────────────────────────────────────────────────────────────────────────
// UI (mobile-first): sliders + biome presets + altitude scrub + play + COPY TUNING
// ─────────────────────────────────────────────────────────────────────────────
const SLIDERS = [
  ['camAlt', 0, 660, 1, 'altitude (scrub the descent)'],
  ['layers', 1, 6, 1, 'cloud planes'],
  ['topAlt', 200, 660, 5, 'highest plane'],
  ['botAlt', 0, 200, 5, 'lowest plane'],
  ['span', 400, 1600, 20, 'patch world span'],
  ['noiseScale', 120, 700, 10, 'cloud form size'],
  ['coverage', 0.2, 0.8, 0.01, 'coverage'],
  ['softness', 0.04, 0.4, 0.01, 'edge softness'],
  ['posterize', 0, 8, 1, 'opacity bands'],
  ['octaves', 2, 6, 1, 'detail octaves'],
  ['windX', 0, 24, 0.5, 'wind X'],
  ['windY', 0, 12, 0.5, 'wind Y'],
  ['parallax', 0, 1, 0.05, 'parallax spread'],
  ['band', 20, 160, 2, 'whiteout thickness'],
  ['fade', 120, 600, 10, 'plane fade range'],
  ['sunAz', 0, 360, 1, 'sun azimuth'],
  ['sunEl', 5, 90, 1, 'sun elevation'],
  ['light', 0, 1, 0.02, 'sun light'],
  ['underShade', 0, 0.9, 0.02, 'underside shade'],
  ['haze', 0, 0.8, 0.01, 'haze'],
  ['res', 80, 360, 10, 'texture res (pixel size)'],
];
// params that require rebuilding the cloud textures
const REBUILD_KEYS = new Set([
  'layers',
  'topAlt',
  'botAlt',
  'span',
  'noiseScale',
  'coverage',
  'softness',
  'posterize',
  'octaves',
  'res',
]);

function syncSlider(key) {
  const el = document.getElementById('sl-' + key);
  const val = document.getElementById('val-' + key);
  if (el) el.value = String(P[key]);
  if (val) val.textContent = String(typeof P[key] === 'number' ? +P[key].toFixed(3) : P[key]);
}

function buildUI() {
  const panel = document.getElementById('panel');
  // biome presets
  const row = document.createElement('div');
  row.className = 'btnrow';
  for (const name of Object.keys(BIOMES)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => {
      P.biome = name;
      [...row.children].forEach((c) => c.classList.remove('on'));
      b.classList.add('on');
    };
    if (name === P.biome) b.classList.add('on');
    row.appendChild(b);
  }
  panel.appendChild(row);

  // action buttons
  const arow = document.createElement('div');
  arow.className = 'btnrow';
  const play = document.createElement('button');
  play.id = 'btn-play';
  play.textContent = 'Play descent';
  play.onclick = () => {
    playing = !playing;
    if (playing) playT = 0;
    play.textContent = playing ? 'Pause' : 'Play descent';
  };
  arow.appendChild(play);
  const copy = document.createElement('button');
  copy.textContent = 'COPY TUNING';
  copy.onclick = () => {
    const out = JSON.stringify(P, null, 2);
    if (navigator.clipboard) navigator.clipboard.writeText(out).catch(() => {});
    window.prompt('tuning', out);
  };
  arow.appendChild(copy);
  panel.appendChild(arow);

  // sliders
  for (const [key, min, max, step, label] of SLIDERS) {
    const wrap = document.createElement('div');
    wrap.className = 'slwrap';
    const lab = document.createElement('label');
    lab.innerHTML = `${label} <span class="val" id="val-${key}">${P[key]}</span>`;
    const sl = document.createElement('input');
    sl.type = 'range';
    sl.id = 'sl-' + key;
    sl.min = String(min);
    sl.max = String(max);
    sl.step = String(step);
    sl.value = String(P[key]);
    sl.oninput = () => {
      P[key] = step >= 1 ? parseInt(sl.value, 10) : parseFloat(sl.value);
      syncSlider(key);
      if (REBUILD_KEYS.has(key)) rebuild();
    };
    wrap.appendChild(lab);
    wrap.appendChild(sl);
    panel.appendChild(wrap);
  }
}

// ── headless hook (capture at altitude/biome) ──
window.__lab = {
  set(camAlt, biome) {
    if (camAlt != null) {
      P.camAlt = camAlt;
      syncSlider('camAlt');
    }
    if (biome) P.biome = biome;
  },
  P,
};

function resize() {
  const dpr = window.devicePixelRatio || 1;
  let dispW, dispH;
  if (window.innerWidth >= 760) {
    // desktop: cap by height so the tall portrait canvas fits the viewport
    dispH = Math.min(window.innerHeight - 40, 840);
    dispW = dispH * (W / H);
  } else {
    // mobile: fill the stage width
    const stage = document.getElementById('stage');
    dispW = stage.clientWidth - 12;
    dispH = dispW * (H / W);
  }
  cv.style.width = dispW + 'px';
  cv.style.height = dispH + 'px';
  cv.width = Math.round(dispW * dpr);
  cv.height = Math.round(dispH * dpr);
  ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  ctx.imageSmoothingEnabled = false;
}
window.addEventListener('resize', resize);

buildUI();
rebuild();
resize();
requestAnimationFrame(tick);
window.__ready = true;
