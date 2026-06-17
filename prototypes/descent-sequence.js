// ─────────────────────────────────────────────────────────────────────────
// DESCENT — vessel → surface transition cinematic.
//
// A self-contained homage to the planetary descent in Destiny 2: orbit, a
// countdown, the morpher fired from the mothership on a burning arc, atmospheric
// entry, the dive through the haze, and the surface revealing as its UI slides in.
//
// Adapts the phase-machine + trail technique from prototypes/warp-sequence.js.
// Procedural planet / atmosphere / ship so the whole cinematic is tunable; the
// real vessel + morph + surface get wired in once the beats are locked.
// ─────────────────────────────────────────────────────────────────────────

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d', { alpha: false });
const W = 450,
  H = 800;
cv.width = W;
cv.height = H;
ctx.imageSmoothingEnabled = true;

const goBtn = document.getElementById('go');
const replayBtn = document.getElementById('replay');
const muteBtn = document.getElementById('mute');
const rail = document.getElementById('rail');
const hint = document.getElementById('hint');

// ════════════════════════════ tuning ════════════════════════════
const TUNE = {
  // phase durations (ms)
  engageDur: 1500, // "DESCENT ENGAGED" rises, vessel charges + shakes
  cdTick: 720, // per countdown digit
  launchDur: 1700, // pod fires + arcs to the planet on a burning trail
  entryDur: 720, // flash + plasma bloom at atmospheric interface
  atmoDur: 4200, // the hero: dive through the haze (no UI)
  arriveDur: 2200, // surface resolves + UI slides in

  // feel
  shakeEngage: 1.6,
  shakeCountdown: 1.1,
  shakeLaunch: 5.0,
  shakeEntry: 7.0,
  shakeAtmo: 2.4,

  // planet / orbit
  planetTint: [86, 138, 168], // temperate world
  atmoColor: [120, 196, 255],
  cloudTint: [225, 240, 255],

  // entry heat
  heat: [255, 150, 70],
  plasma: [255, 206, 150],

  volume: 0.85,
};

const SEQ = ['orbit', 'engage', 'countdown', 'launch', 'entry', 'atmosphere', 'arrival', 'landed'];
const STATE = {
  phase: 'orbit',
  clock: 0, // ms into the current phase
  t: 0, // seconds, free-running
  lastTick: 0, // countdown digit last announced
  flash: 0, // white-flash energy 0..1, decays
  shake: 0, // current shake amplitude (px)
  touched: false, // arrival: has the ship touched down yet
  muted: false,
};

// ════════════════════════════ utils ════════════════════════════
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k); // smoothstep
const easeIn = (k) => k * k;
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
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
  const a = hash(xi, yi),
    b = hash(xi + 1, yi),
    c = hash(xi, yi + 1),
    d = hash(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, y, oct = 4) {
  let s = 0,
    amp = 0.5,
    f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * noise2(x * f, y * f);
    f *= 2;
    amp *= 0.5;
  }
  return s;
}

// ════════════════════════════ starfield ════════════════════════════
let stars = [];
function initStars() {
  stars = [];
  for (let i = 0; i < 180; i++) {
    stars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.3 + 0.3,
      a: Math.random() * 0.6 + 0.25,
      tw: Math.random() * 6 + 2,
    });
  }
}
function drawStars(c, dim) {
  for (const s of stars) {
    const tw = 0.7 + 0.3 * Math.sin(STATE.t * s.tw + s.x);
    c.globalAlpha = s.a * tw * dim;
    c.fillStyle = '#dce8ff';
    c.beginPath();
    c.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
}

// ════════════════════════════ planet (from orbit) ════════════════════════════
// A lit sphere whose top arc fills the lower screen, with a bright atmosphere
// limb on the lit edge and a soft outer halo. Cloud bands drift in longitude.
const PCY = H * 1.18; // centre well below screen
const PR = H * 0.98;
function drawPlanet(c, rot, atmoBoost) {
  const cx = W * 0.5;
  const ldir = [0.628, -0.778]; // light from upper-right
  // soft outer atmosphere halo (drawn before the disc)
  const halo = c.createRadialGradient(cx, PCY, PR * 0.97, cx, PCY, PR * 1.15);
  halo.addColorStop(0, rgba(TUNE.atmoColor, 0));
  halo.addColorStop(0.4, rgba(TUNE.atmoColor, 0.16 + 0.25 * atmoBoost));
  halo.addColorStop(1, rgba(TUNE.atmoColor, 0));
  c.fillStyle = halo;
  c.fillRect(0, 0, W, H);

  c.save();
  c.beginPath();
  c.arc(cx, PCY, PR, 0, Math.PI * 2);
  c.clip();

  // base sphere shading: light from upper-right
  const lx = cx + PR * 0.5,
    ly = PCY - PR * 0.62;
  const base = c.createRadialGradient(lx, ly, PR * 0.05, cx, PCY, PR * 1.25);
  const lit = mix(TUNE.planetTint, [255, 255, 255], 0.38);
  const dark = mix(TUNE.planetTint, [3, 6, 16], 0.82);
  base.addColorStop(0, `rgb(${lit.map(Math.round).join(',')})`);
  base.addColorStop(0.45, `rgb(${TUNE.planetTint.map(Math.round).join(',')})`);
  base.addColorStop(1, `rgb(${dark.map(Math.round).join(',')})`);
  c.fillStyle = base;
  c.fillRect(0, 0, W, H);

  // swirled cloud bands, lit only on the day side
  const step = 5;
  for (let y = PCY - PR; y < H + step; y += step) {
    if (y < -step) continue;
    for (let x = 0; x < W; x += step) {
      const dx = x - cx,
        dy = y - PCY,
        d = Math.hypot(dx, dy);
      if (d > PR) continue;
      const litf = clamp01((dx / d) * ldir[0] + (dy / d) * ldir[1] + 0.25);
      const wx = fbm(x * 0.006 + rot, y * 0.01, 2);
      const n = fbm((x + rot * 80) * 0.012 + wx * 2.5, y * 0.02 + wx * 1.6, 4);
      const band = fbm(x * 0.004 + 11, y * 0.03, 2);
      const cl = clamp01((n + band - 0.95) * 2.2);
      if (cl > 0.02) {
        c.fillStyle = rgba(TUNE.cloudTint, cl * 0.6 * litf);
        c.fillRect(x, y, step + 1, step + 1);
      }
    }
  }

  // night-side city lights on the shadowed hemisphere, twinkling
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 150; i++) {
    const px = hash(i, 1) * W;
    const py = PCY - PR + hash(i, 2) * (PR * 0.85);
    const dx = px - cx,
      dy = py - PCY,
      d = Math.hypot(dx, dy);
    if (d > PR * 0.992) continue;
    const lf = (dx / d) * ldir[0] + (dy / d) * ldir[1];
    if (lf > -0.04) continue; // dark side only
    const tw = 0.45 + 0.55 * Math.sin(STATE.t * (2 + hash(i, 4) * 4) + i * 1.7);
    const a = clamp01((-lf - 0.04) * 1.6) * Math.max(0, tw) * hash(i, 5) * 0.85;
    if (a < 0.02) continue;
    c.fillStyle = rgba([255, 206, 138], a);
    c.fillRect(px, py, 1.3, 1.3);
  }
  c.globalCompositeOperation = 'source-over';

  // terminator darkening on the far (lower-left) side
  const term = c.createLinearGradient(cx + PR * 0.4, PCY - PR * 0.4, cx - PR * 0.7, PCY + PR * 0.5);
  term.addColorStop(0, 'rgba(0,0,0,0)');
  term.addColorStop(0.55, 'rgba(0,0,0,0)');
  term.addColorStop(1, 'rgba(2,4,10,0.72)');
  c.fillStyle = term;
  c.fillRect(0, 0, W, H);
  c.restore();

  // atmosphere limb: graded bright on the sunward edge, fading into night
  c.save();
  const a0 = Math.PI * 1.12,
    a1 = Math.PI * 1.96,
    segs = 22;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs,
      t1 = (i + 1) / segs;
    const ang = a0 + (a1 - a0) * ((t0 + t1) / 2);
    const litf = clamp01(Math.cos(ang) * ldir[0] + Math.sin(ang) * ldir[1] + 0.45);
    c.strokeStyle = rgba(
      mix(TUNE.atmoColor, [255, 255, 255], 0.45),
      (0.32 + 0.5 * litf) * (0.7 + 0.3 * atmoBoost),
    );
    c.lineWidth = 2.4 + 2.4 * litf;
    c.beginPath();
    c.arc(cx, PCY, PR + 1, a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1);
    c.stroke();
    c.strokeStyle = rgba(TUNE.atmoColor, (0.12 + 0.28 * litf) * (0.7 + 0.3 * atmoBoost));
    c.lineWidth = 7 + 4 * litf;
    c.beginPath();
    c.arc(cx, PCY, PR + 4, a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1);
    c.stroke();
  }
  c.restore();
}

// ════════════════════════════ craft ════════════════════════════
// A sleek delta morpher. drawn pointing "up" (-Y) at unit scale, then rotated.
function drawCraft(c, x, y, scale, angle, opts = {}) {
  const glow = opts.glow || 0;
  const heat = opts.heat || 0; // atmospheric-entry envelope 0..1
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scale, scale);

  // entry plasma envelope (a hot shock cap ahead of the nose)
  if (heat > 0) {
    const cap = c.createRadialGradient(0, -8, 0, 0, -2, 26);
    cap.addColorStop(0, rgba([255, 255, 245], 0.9 * heat));
    cap.addColorStop(0.4, rgba(TUNE.plasma, 0.7 * heat));
    cap.addColorStop(1, rgba(TUNE.heat, 0));
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = cap;
    c.beginPath();
    c.ellipse(0, -7, 17 * (0.8 + 0.4 * heat), 22 * (0.8 + 0.5 * heat), 0, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = 'source-over';
  }

  // engine bloom
  if (glow > 0) {
    const eg = c.createRadialGradient(0, 9, 0, 0, 9, 16);
    eg.addColorStop(0, rgba([255, 246, 220], 0.8 * glow));
    eg.addColorStop(0.5, rgba([255, 200, 120], 0.4 * glow));
    eg.addColorStop(1, rgba([255, 170, 80, 0], 0));
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = eg;
    c.beginPath();
    c.arc(0, 9, 16, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = 'source-over';
  }

  // hull — a dark delta with a lit upper facet
  c.fillStyle = '#1a2740';
  c.beginPath();
  c.moveTo(0, -13);
  c.lineTo(7, 7);
  c.lineTo(3, 10);
  c.lineTo(-3, 10);
  c.lineTo(-7, 7);
  c.closePath();
  c.fill();
  // lit facet (light upper-right)
  c.fillStyle = '#3a5a78';
  c.beginPath();
  c.moveTo(0, -13);
  c.lineTo(7, 7);
  c.lineTo(0, 5);
  c.closePath();
  c.fill();
  // canopy spark
  c.fillStyle = rgba([150, 210, 255], 0.9);
  c.fillRect(-1, -6, 2, 4);
  // engine nozzles
  c.fillStyle = glow > 0 ? rgba([255, 230, 170], 0.95) : '#0c1322';
  c.fillRect(-4, 8, 2.4, 3);
  c.fillRect(1.6, 8, 2.4, 3);
  c.restore();
}

// ════════════════════════════ mothership (orbit) ════════════════════════════
// A larger carrier silhouette, broadside, drifting in the upper field.
function drawMothership(c, x, y, scale, charge) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  // hull
  c.fillStyle = '#27374f';
  c.beginPath();
  c.moveTo(-34, 0);
  c.lineTo(20, -7);
  c.lineTo(38, 0);
  c.lineTo(20, 7);
  c.closePath();
  c.fill();
  c.fillStyle = '#3c557a';
  c.beginPath();
  c.moveTo(-34, 0);
  c.lineTo(20, -7);
  c.lineTo(38, 0);
  c.closePath();
  c.fill();
  // spine + fin
  c.fillStyle = '#1a2740';
  c.fillRect(-10, -13, 16, 7);
  // window run
  c.fillStyle = rgba([150, 210, 255], 0.85);
  for (let i = 0; i < 6; i++) c.fillRect(-22 + i * 7, -2, 2, 2);
  // launch bay glow (charges before firing)
  if (charge > 0) {
    const bg = c.createRadialGradient(-34, 0, 0, -34, 0, 12 + 8 * charge);
    bg.addColorStop(0, rgba(TUNE.plasma, 0.9 * charge));
    bg.addColorStop(1, rgba(TUNE.heat, 0));
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = bg;
    c.beginPath();
    c.arc(-34, 0, 12 + 8 * charge, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

// ════════════════════════════ burning trail ════════════════════════════
// A comet tail trailing a moving point. pts = [{x,y}] newest first.
function drawTrail(c, pts, width, hot) {
  if (pts.length < 2) return;
  c.save();
  c.globalCompositeOperation = 'lighter';
  // soft heat bloom underlay (wide, faint)
  for (let i = pts.length - 1; i > 0; i--) {
    const f = i / pts.length;
    const p = pts[i],
      q = pts[i - 1];
    c.strokeStyle = rgba(mix(TUNE.plasma, TUNE.heat, f), (1 - f) * 0.18 * hot);
    c.lineWidth = (width * (1 - f) + 0.5) * 3.2;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(q.x, q.y);
    c.stroke();
  }
  // bright core
  for (let i = pts.length - 1; i > 0; i--) {
    const f = i / pts.length;
    const p = pts[i],
      q = pts[i - 1];
    c.strokeStyle = rgba(mix([255, 250, 235], TUNE.heat, f), (1 - f) * 0.7 * hot);
    c.lineWidth = width * (1 - f) + 0.5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(q.x, q.y);
    c.stroke();
  }
  // embers shedding off the burn
  for (let i = 1; i < pts.length; i++) {
    const f = i / pts.length;
    if (hash(i, (STATE.t * 30) | 0) > 0.45 - f * 0.3) continue;
    const p = pts[i];
    const jx = (hash(i, 7) - 0.5) * width * 3 * (0.4 + f);
    const jy = (hash(i, 13) - 0.5) * width * 2;
    const er = (0.7 + hash(i, 5) * 1.3) * (1 - f * 0.6);
    c.fillStyle = rgba(mix(TUNE.plasma, [255, 120, 50], f), (1 - f) * 0.9 * hot);
    c.beginPath();
    c.arc(p.x + jx, p.y + jy, er, 0, Math.PI * 2);
    c.fill();
  }
  // bright head
  const head = pts[0];
  const hg = c.createRadialGradient(head.x, head.y, 0, head.x, head.y, width * 2.0);
  hg.addColorStop(0, rgba([255, 255, 248], 0.95 * hot));
  hg.addColorStop(0.45, rgba(TUNE.plasma, 0.55 * hot));
  hg.addColorStop(1, rgba(TUNE.heat, 0));
  c.fillStyle = hg;
  c.beginPath();
  c.arc(head.x, head.y, width * 2.0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

// ════════════════════════════ atmosphere dive (hero) ════════════════════════════
// Layered haze + clouds rushing the camera as the craft descends. k = 0..1 dive
// progress. heat fades over the first third (entry burn cooling into cloud).
let cloudPuffs = [];
function initClouds() {
  cloudPuffs = [];
  for (let i = 0; i < 40; i++) {
    cloudPuffs.push({
      lx: Math.random() * 2 - 1, // lateral from the vanishing point
      ly: Math.random() * 2 - 1, // vertical spread
      zp: Math.random(), // depth phase 0..1
      s: Math.random() * 0.7 + 0.55, // size
      seed: Math.random() * 1000,
    });
  }
}
// a voluminous cloud: several offset soft lobes, lit from the sun side
function drawCloudBlob(c, x, y, r, alpha, tint, lit, seed) {
  for (let i = 0; i < 4; i++) {
    const a = seed * 0.7 + i * 1.9;
    const ox = Math.cos(a) * r * 0.45;
    const oy = Math.sin(a * 1.4) * r * 0.3;
    const rr = r * (0.45 + 0.55 * hash(seed, i));
    const g = c.createRadialGradient(x + ox + rr * 0.22, y + oy - rr * 0.26, 0, x + ox, y + oy, rr);
    g.addColorStop(0, rgba(lit, alpha * 0.7));
    g.addColorStop(0.5, rgba(tint, alpha * 0.4));
    g.addColorStop(1, rgba(tint, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(x + ox, y + oy, rr, 0, Math.PI * 2);
    c.fill();
  }
}
function drawAtmosphere(c, k, heat) {
  // sky gradient: entry-orange high -> blue -> pale haze low, lifting with k
  const topC = mix(TUNE.heat, [60, 110, 185], clamp01(k * 1.5));
  const midC = mix([72, 128, 196], [150, 196, 236], k);
  const lowC = mix([150, 196, 236], [210, 228, 242], k);
  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, `rgb(${topC.map(Math.round).join(',')})`);
  sky.addColorStop(0.5, `rgb(${midC.map(Math.round).join(',')})`);
  sky.addColorStop(1, `rgb(${lowC.map(Math.round).join(',')})`);
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);

  // volumetric god-rays from a sun upper-right
  const sunX = W * 0.78,
    sunY = H * 0.14;
  c.save();
  c.globalCompositeOperation = 'lighter';
  const sun = c.createRadialGradient(sunX, sunY, 0, sunX, sunY, H * 0.55);
  sun.addColorStop(0, rgba(mix([255, 240, 210], TUNE.heat, heat * 0.6), 0.5 * (1 - k * 0.3)));
  sun.addColorStop(1, rgba([255, 240, 210], 0));
  c.fillStyle = sun;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) {
    const ang = -2.4 + i * 0.16 + Math.sin(STATE.t * 0.3 + i) * 0.02;
    const a = (0.05 + 0.05 * Math.sin(STATE.t * 1.3 + i * 2)) * (1 - k * 0.4);
    c.strokeStyle = rgba([255, 238, 200], a);
    c.lineWidth = 8 + 14 * hash(i, 2);
    c.beginPath();
    c.moveTo(sunX, sunY);
    c.lineTo(sunX + Math.cos(ang) * H * 1.3, sunY + Math.sin(ang) * H * 1.3);
    c.stroke();
  }
  c.restore();

  // entry-heat wash at the top, cooling as we sink
  if (heat > 0) {
    const hot = c.createLinearGradient(0, 0, 0, H * 0.55);
    hot.addColorStop(0, rgba(TUNE.heat, 0.6 * heat));
    hot.addColorStop(1, rgba(TUNE.heat, 0));
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = hot;
    c.fillRect(0, 0, W, H * 0.55);
    c.globalCompositeOperation = 'source-over';
  }

  // clouds rushing PAST the camera: depth-sorted, parallax from a vanishing point
  const vpx = W * 0.5,
    vpy = H * 0.38;
  const speed = 0.1 + 0.3 * k;
  const litCol = mix([255, 255, 255], TUNE.heat, heat * 0.5);
  const tint = mix(TUNE.cloudTint, [170, 198, 226], 0.45);
  let fog = 0;
  const drawn = cloudPuffs
    .map((p) => ({ p, z: (p.zp + STATE.t * speed) % 1 }))
    .sort((a, b) => a.z - b.z);
  for (const { p, z } of drawn) {
    const ez = z * z * z; // hard acceleration toward the camera
    const scale = lerp(0.15, 5.5, ez) * p.s;
    const px = vpx + p.lx * W * lerp(0.15, 2.2, ez);
    const py = vpy + p.ly * H * 0.5 * lerp(0.25, 2.4, ez) + ez * H * 0.25;
    const fade = Math.sin(clamp01(z) * Math.PI);
    const alpha = fade * lerp(0.35, 0.8, z);
    drawCloudBlob(c, px, py, 70 * scale, alpha, tint, litCol, p.seed);
    if (z > 0.86) fog += ((z - 0.86) / 0.14) * 0.5 * p.s; // punching through cloud
  }
  if (fog > 0.02) {
    c.fillStyle = rgba(mix([245, 250, 255], TUNE.heat, heat * 0.4), clamp01(fog) * 0.6);
    c.fillRect(0, 0, W, H);
  }

  // speed streaks firing radially out of the vanishing point (the dive)
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const ang = hash(i, 3) * Math.PI * 2;
    const zz = (hash(i, 7) + STATE.t * (1.0 + 2.5 * k)) % 1;
    const r0 = lerp(10, 200, zz * zz);
    const r1 = r0 + lerp(20, 160, zz) * (0.5 + k);
    const a = (0.04 + 0.14 * k) * Math.sin(zz * Math.PI);
    c.strokeStyle = rgba([240, 248, 255], a);
    c.lineWidth = 1 + zz * 1.5;
    c.beginPath();
    c.moveTo(vpx + Math.cos(ang) * r0, vpy + Math.sin(ang) * r0);
    c.lineTo(vpx + Math.cos(ang) * r1, vpy + Math.sin(ang) * r1);
    c.stroke();
  }
  c.restore();
  c.globalAlpha = 1;

  // the surface growing below, resolving from haze, with a subtle bank tilt
  if (k > 0.4) {
    const sk = ease(clamp01((k - 0.4) / 0.6));
    const horY = lerp(H * 1.15, H * 0.6, sk);
    const tilt = Math.sin(STATE.t * 0.8) * 0.04 * (1 - sk);
    c.save();
    c.translate(W / 2, horY);
    c.rotate(tilt);
    c.translate(-W / 2, -horY);
    const grd = c.createLinearGradient(0, horY, 0, H);
    const g0 = mix([150, 196, 236], [126, 156, 122], sk);
    const g1 = mix([150, 196, 236], [66, 88, 64], sk);
    grd.addColorStop(0, `rgba(${g0.map(Math.round).join(',')},${(0.55 * sk).toFixed(2)})`);
    grd.addColorStop(1, `rgba(${g1.map(Math.round).join(',')},${(0.9 * sk).toFixed(2)})`);
    c.fillStyle = grd;
    c.fillRect(-40, horY, W + 80, H - horY + 40);
    c.fillStyle = rgba([220, 235, 248], 0.5 * sk); // horizon haze line
    c.fillRect(-40, horY - 2, W + 80, 4);
    c.globalAlpha = 0.3 * sk;
    for (let i = 0; i < 50; i++) {
      const gx = hash(i, 2) * W;
      const gy = horY + hash(i, 5) * (H - horY);
      const n = fbm(gx * 0.05, gy * 0.05 + STATE.t, 2);
      c.fillStyle = rgba([38, 56, 38], n * 0.5);
      c.fillRect(gx, gy, 3 + n * 7, 2);
    }
    c.restore();
    c.globalAlpha = 1;
  }
}

// ════════════════════════════ surface UI (arrival) ════════════════════════════
function drawSurfaceUI(c, slide) {
  // slide 0 -> 1 reveals the HUD. amber, terse, game-flavoured.
  const off = (1 - slide) * 60;
  c.save();
  c.globalAlpha = slide;
  // top-left vitals
  c.translate(0, -off);
  c.fillStyle = rgba([10, 16, 26], 0.66);
  roundRect(c, 14, 18, 150, 40, 7);
  c.fill();
  c.fillStyle = '#ffce8a';
  c.font = '700 11px ui-monospace, monospace';
  c.fillText('STARFARER', 24, 33);
  // hull bar
  c.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(c, 24, 40, 130, 6, 3);
  c.fill();
  c.fillStyle = '#ffb347';
  roundRect(c, 24, 40, 130 * 0.78, 6, 3);
  c.fill();
  c.translate(0, off);
  // top-right minimap
  c.translate(0, -off);
  c.fillStyle = rgba([10, 16, 26], 0.66);
  roundRect(c, W - 78, 18, 60, 60, 8);
  c.fill();
  c.strokeStyle = 'rgba(255,179,71,0.5)';
  c.lineWidth = 1;
  c.stroke();
  c.fillStyle = '#ffb347';
  c.beginPath();
  c.arc(W - 48, 48, 3, 0, Math.PI * 2);
  c.fill();
  c.translate(0, off);
  // bottom action button
  c.translate(0, off);
  c.fillStyle = 'rgba(255,179,71,0.9)';
  c.beginPath();
  c.arc(W - 52, H - 70, 30, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#05070e';
  c.font = '700 10px ui-monospace, monospace';
  c.textAlign = 'center';
  c.fillText('EXIT', W - 52, H - 66);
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

// a simple resolved surface (procedural) for the landed beat
// the surface arrival scene: resolving ground, the ship descending on a retro-burn,
// and a dust billow that expands + settles on touchdown. shipH = px above the pad
// (0 = landed); dustAge = -1 before touch, else 0..1 settling.
function drawSurfaceScene(c, reveal, shipH, dustAge) {
  const horY = H * 0.46;
  const sky = c.createLinearGradient(0, 0, 0, horY);
  sky.addColorStop(0, '#9ec2dc');
  sky.addColorStop(1, '#d6e6ee');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, horY);
  c.fillStyle = rgba([216, 232, 242], 0.7); // horizon haze band
  c.fillRect(0, horY - 7, W, 11);
  const grd = c.createLinearGradient(0, horY, 0, H);
  grd.addColorStop(0, '#7e9b6e');
  grd.addColorStop(1, '#3e5234');
  c.fillStyle = grd;
  c.fillRect(0, horY, W, H - horY);
  c.globalAlpha = 0.45;
  for (let i = 0; i < 140; i++) {
    const gx = hash(i, 12) * W;
    const gy = horY + hash(i, 21) * (H - horY);
    const n = fbm(gx * 0.04, gy * 0.04, 3);
    c.fillStyle = rgba([38, 56, 36], n * 0.55);
    c.fillRect(gx, gy, 2 + n * 6, 2);
  }
  c.globalAlpha = 1;

  const lx = W * 0.5,
    ly = horY + (H - horY) * 0.42;
  const near = clamp01(1 - shipH / 240);
  // contact shadow tightens as the ship nears
  c.fillStyle = rgba([18, 28, 16], 0.4 * near);
  c.beginPath();
  c.ellipse(lx, ly + 6, lerp(5, 24, near), lerp(2, 7, near), 0, 0, Math.PI * 2);
  c.fill();

  // descending ship + retro burn underneath
  const sy = ly - shipH;
  const sc = lerp(1.3, 2.0, near);
  const burn = shipH > 2 ? 0.25 + 0.75 * clamp01(shipH / 200) : 0;
  if (burn > 0) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    const by = sy + 15 * sc;
    const bl = c.createRadialGradient(lx, by, 0, lx, by, 24 * sc);
    bl.addColorStop(0, rgba([190, 224, 255], 0.85 * burn));
    bl.addColorStop(0.4, rgba([120, 180, 255], 0.4 * burn));
    bl.addColorStop(1, rgba([90, 150, 255], 0));
    c.fillStyle = bl;
    c.beginPath();
    c.ellipse(lx, by, 13 * sc, 26 * sc, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  drawCraft(c, lx, sy, sc, 0, { glow: burn > 0 ? 0.6 : 0 });

  // touchdown dust billow: expands + settles
  if (dustAge >= 0) {
    const a = 1 - dustAge;
    const spread = easeOut(dustAge);
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + hash(i, 2);
      const dist = lerp(8, 92, spread) * (0.6 + hash(i, 3) * 0.6);
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist * 0.32 - spread * 6;
      const r = lerp(8, 30, spread) * (0.6 + hash(i, 4) * 0.5);
      const g = c.createRadialGradient(lx + dx, ly + dy, 0, lx + dx, ly + dy, r);
      g.addColorStop(0, rgba([214, 202, 172], 0.5 * a));
      g.addColorStop(1, rgba([214, 202, 172], 0));
      c.fillStyle = g;
      c.beginPath();
      c.arc(lx + dx, ly + dy, r, 0, Math.PI * 2);
      c.fill();
    }
  }
}

// ════════════════════════════ countdown / titles ════════════════════════════
function drawTitle(c, str, y, size, alpha, col) {
  c.save();
  c.globalAlpha = alpha;
  c.textAlign = 'center';
  c.font = `700 ${size}px ui-monospace, "SF Mono", monospace`;
  // letterspacing emulation
  c.shadowColor = rgba(col, 0.8);
  c.shadowBlur = size * 0.6;
  c.fillStyle = `rgb(${col.join(',')})`;
  const spaced = str.split('').join('\u200a');
  c.fillText(spaced, W / 2, y);
  c.shadowBlur = 0;
  c.textAlign = 'left';
  c.restore();
}
function drawCountdownDigit(c, digit, k) {
  // k 0..1 within the tick: scale-down + fade as it counts
  const scale = lerp(1.5, 0.85, easeOut(k));
  const alpha = 1 - easeIn(k) * 0.7;
  c.save();
  c.translate(W / 2, H * 0.34);
  c.scale(scale, scale);
  c.globalAlpha = alpha;
  c.textAlign = 'center';
  c.font = '800 88px ui-monospace, monospace';
  c.shadowColor = rgba(TUNE.plasma, 0.9);
  c.shadowBlur = 40;
  c.fillStyle = '#fff3df';
  c.fillText(String(digit), 0, 30);
  // ring pulse
  c.shadowBlur = 0;
  c.globalAlpha = (1 - k) * 0.6;
  c.strokeStyle = rgba(TUNE.plasma, 0.8);
  c.lineWidth = 2;
  c.beginPath();
  c.arc(0, 0, 60 + k * 60, 0, Math.PI * 2);
  c.stroke();
  c.textAlign = 'left';
  c.restore();
}

// ════════════════════════════ launch trajectory ════════════════════════════
// The pod's path from the mothership bay down toward the planet. Returns a
// point + tangent angle at progress k (0..1). A gentle downward arc.
const MOTHER = { x: W * 0.62, y: H * 0.3, scale: 1.1 };
function podAt(k) {
  const x0 = MOTHER.x - 34 * MOTHER.scale,
    y0 = MOTHER.y;
  const x1 = W * 0.38,
    y1 = H * 0.86;
  const cxp = W * 0.3,
    cyp = H * 0.5; // control: arc outward then down
  const t = k;
  const mt = 1 - t;
  const x = mt * mt * x0 + 2 * mt * t * cxp + t * t * x1;
  const y = mt * mt * y0 + 2 * mt * t * cyp + t * t * y1;
  // tangent
  const dx = 2 * mt * (cxp - x0) + 2 * t * (x1 - cxp);
  const dy = 2 * mt * (cyp - y0) + 2 * t * (y1 - cyp);
  return { x, y, ang: Math.atan2(dy, dx) + Math.PI / 2 };
}
let podTrail = [];

// ════════════════════════════ per-phase render ════════════════════════════
function shakeOffset() {
  const a = STATE.shake;
  if (a <= 0) return [0, 0];
  return [(Math.random() - 0.5) * a, (Math.random() - 0.5) * a];
}

function renderFrame() {
  const ph = STATE.phase;
  const cl = STATE.clock;
  const [sx, sy] = shakeOffset();
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = '#04060d';
  ctx.fillRect(-20, -20, W + 40, H + 40);

  const orbitRot = STATE.t * 0.05;

  if (ph === 'orbit' || ph === 'engage' || ph === 'countdown' || ph === 'launch') {
    drawStars(ctx, 1);
    const charge =
      ph === 'engage'
        ? ease(clamp01(cl / TUNE.engageDur))
        : ph === 'countdown'
          ? 0.6 + 0.4 * Math.sin(STATE.t * 8)
          : ph === 'launch'
            ? Math.max(0, 1 - cl / 400)
            : 0;
    drawPlanet(ctx, orbitRot, 0);
    // mothership drift
    const drift = Math.sin(STATE.t * 0.3) * 4;
    drawMothership(ctx, MOTHER.x, MOTHER.y + drift, MOTHER.scale, charge);

    if (ph === 'orbit') {
      drawTitle(ctx, 'IN ORBIT', H * 0.16, 16, 0.5 + 0.2 * Math.sin(STATE.t * 2), [150, 190, 235]);
    }
    if (ph === 'engage') {
      const a = ease(clamp01(cl / 500));
      drawTitle(ctx, 'DESCENT ENGAGED', H * 0.2, 22, a, TUNE.plasma);
    }
    if (ph === 'countdown') {
      const tick = Math.floor(cl / TUNE.cdTick);
      const digit = 3 - tick;
      const kk = (cl % TUNE.cdTick) / TUNE.cdTick;
      if (digit >= 1) drawCountdownDigit(ctx, digit, kk);
      drawTitle(ctx, 'DESCENT ENGAGED', H * 0.2, 18, 0.7, TUNE.plasma);
    }
    if (ph === 'launch') {
      const k = ease(clamp01(cl / TUNE.launchDur));
      const p = podAt(k);
      // grow trail
      podTrail.unshift({ x: p.x, y: p.y });
      if (podTrail.length > 40) podTrail.pop();
      drawTrail(ctx, podTrail, 5, Math.min(1, k * 2));
      const sc = lerp(1.0, 0.55, k); // recedes toward planet
      drawCraft(ctx, p.x, p.y, sc, p.ang, { glow: 1, heat: Math.max(0, (k - 0.7) / 0.3) });
    }
  } else if (ph === 'entry') {
    // violent atmospheric interface: shockwave rings + flung debris + plasma bloom
    const k = clamp01(cl / TUNE.entryDur);
    drawAtmosphere(ctx, 0.02, 1);
    const ix = W * 0.42,
      iy = H * 0.5;
    drawCraft(ctx, ix, iy, lerp(0.85, 1.25, k), 0.1, { glow: 1, heat: 1 });
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // expanding shockwave rings (staggered)
    for (let r = 0; r < 2; r++) {
      const kk = clamp01(k * 1.2 - r * 0.25);
      if (kk <= 0) continue;
      const rad = easeOut(kk) * 300 + 20;
      ctx.strokeStyle = rgba(mix([255, 255, 245], TUNE.plasma, 0.5), (1 - kk) * 0.85);
      ctx.lineWidth = (1 - kk) * 8 + 1.5;
      ctx.beginPath();
      ctx.ellipse(ix, iy, rad, rad * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // debris + sparks flung from the impact
    for (let i = 0; i < 26; i++) {
      const ang = hash(i, 1) * Math.PI * 2;
      const sp = (60 + hash(i, 2) * 220) * easeOut(k);
      const dx = Math.cos(ang) * sp,
        dy = Math.sin(ang) * sp * 0.85;
      const len = 4 + hash(i, 4) * 10;
      ctx.strokeStyle = rgba(mix(TUNE.plasma, [255, 130, 60], hash(i, 5)), (1 - k) * hash(i, 3));
      ctx.lineWidth = 1 + hash(i, 6) * 1.5;
      ctx.beginPath();
      ctx.moveTo(ix + dx, iy + dy);
      ctx.lineTo(ix + dx * (1 - len / sp), iy + dy * (1 - len / sp));
      ctx.stroke();
    }
    // core bloom
    const bg = ctx.createRadialGradient(ix, iy, 0, ix, iy, 260 * (0.4 + k));
    bg.addColorStop(0, rgba([255, 255, 245], 0.4 * (1 - k * 0.4)));
    bg.addColorStop(0.4, rgba(TUNE.plasma, 0.24));
    bg.addColorStop(1, rgba(TUNE.heat, 0));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (ph === 'atmosphere') {
    const k = ease(clamp01(cl / TUNE.atmoDur));
    const heat = Math.max(0, 1 - cl / (TUNE.atmoDur * 0.4));
    drawAtmosphere(ctx, k, heat);
    // the craft, small, ahead/below, plasma cooling
    const cxp = lerp(W * 0.42, W * 0.5, k);
    const cyp = lerp(H * 0.42, H * 0.58, k);
    const sc = lerp(0.9, 0.55, k);
    podTrail.unshift({ x: cxp, y: cyp });
    if (podTrail.length > 26) podTrail.pop();
    drawTrail(ctx, podTrail, 3.5, heat * 0.8 + 0.2);
    drawCraft(ctx, cxp, cyp, sc, 0.08 * Math.sin(STATE.t * 1.5), { glow: 1, heat });
  } else if (ph === 'arrival' || ph === 'landed') {
    const landed = ph === 'landed';
    const TD = TUNE.arriveDur * 0.68; // touchdown moment
    const reveal = landed ? 1 : ease(clamp01(cl / (TUNE.arriveDur * 0.4)));
    const descentK = landed ? 1 : easeOut(clamp01(cl / TD));
    const shipH = lerp(240, 0, descentK);
    const dustAge = landed ? -1 : cl >= TD ? clamp01((cl - TD) / (TUNE.arriveDur - TD)) : -1;
    const bob =
      !landed && cl >= TD
        ? Math.sin(((cl - TD) / 300) * Math.PI) * 7 * clamp01(1 - (cl - TD) / 620)
        : 0;
    const hudSlide = landed
      ? 1
      : ease(clamp01((cl - TUNE.arriveDur * 0.72) / (TUNE.arriveDur * 0.28)));
    // cross-fade the dive haze into the resolving surface
    if (reveal < 1) drawAtmosphere(ctx, 1, 0);
    ctx.save();
    ctx.globalAlpha = reveal;
    ctx.translate(0, bob);
    drawSurfaceScene(ctx, reveal, shipH, dustAge);
    ctx.restore();
    drawSurfaceUI(ctx, hudSlide);
  }

  ctx.restore();

  // global white flash overlay
  if (STATE.flash > 0) {
    ctx.fillStyle = rgba([255, 252, 245], STATE.flash);
    ctx.fillRect(0, 0, W, H);
  }
  // vignette
  const vg = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.5, H * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

// ════════════════════════════ audio ════════════════════════════
let actx = null,
  master = null;
const buffers = {};
const audioFiles = {
  charge: '../audio/signature/warp-charge.mp3',
  takeoff: '../audio/signature/takeoff.mp3',
  impact: '../audio/signature/impact.mp3',
  bed: '../audio/signature/bed-cinematic.mp3',
  land: '../audio/signature/land.mp3',
  surface: '../audio/signature/bed-surface.mp3',
  tick: '../audio/signature/ui-tick.mp3',
};
let bedSrc = null;
async function loadAudio() {
  if (actx) return;
  actx = new (window.AudioContext || window.webkitAudioContext)();
  master = actx.createGain();
  master.gain.value = TUNE.volume;
  master.connect(actx.destination);
  await Promise.all(
    Object.entries(audioFiles).map(async ([k, f]) => {
      try {
        const buf = await actx.decodeAudioData(await (await fetch(f)).arrayBuffer());
        buffers[k] = buf;
      } catch (e) {
        /* missing file: skip */
      }
    }),
  );
}
function play(key, { gain = 1, loop = false, rate = 1 } = {}) {
  if (STATE.muted || !actx || !buffers[key]) return null;
  const s = actx.createBufferSource();
  s.buffer = buffers[key];
  s.loop = loop;
  s.playbackRate.value = rate;
  const g = actx.createGain();
  g.gain.value = gain;
  s.connect(g).connect(master);
  s.start();
  return { s, g };
}
function stopBed() {
  if (bedSrc) {
    try {
      bedSrc.g.gain.linearRampToValueAtTime(0, actx.currentTime + 0.6);
      bedSrc.s.stop(actx.currentTime + 0.7);
    } catch (e) {}
    bedSrc = null;
  }
}

// ════════════════════════════ phase machine ════════════════════════════
function phaseDur(ph) {
  switch (ph) {
    case 'engage':
      return TUNE.engageDur;
    case 'countdown':
      return TUNE.cdTick * 3;
    case 'launch':
      return TUNE.launchDur;
    case 'entry':
      return TUNE.entryDur;
    case 'atmosphere':
      return TUNE.atmoDur;
    case 'arrival':
      return TUNE.arriveDur;
    default:
      return Infinity;
  }
}
function onEnterPhase(ph) {
  STATE.clock = 0;
  if (ph === 'engage') {
    play('charge', { gain: 0.9 });
    STATE.shake = TUNE.shakeEngage;
  } else if (ph === 'countdown') {
    STATE.lastTick = 99;
  } else if (ph === 'launch') {
    podTrail = [];
    play('takeoff', { gain: 1 });
    STATE.flash = 0.6;
    STATE.shake = TUNE.shakeLaunch;
  } else if (ph === 'entry') {
    play('impact', { gain: 0.9 });
    STATE.flash = 1;
    STATE.shake = TUNE.shakeEntry;
    bedSrc = play('bed', { gain: 0.0, loop: true });
    if (bedSrc) bedSrc.g.gain.linearRampToValueAtTime(0.5, actx.currentTime + 1.2);
  } else if (ph === 'atmosphere') {
    initClouds();
    STATE.shake = TUNE.shakeAtmo;
  } else if (ph === 'arrival') {
    // land impact fires at touchdown (in advance), not at phase entry
    STATE.touched = false;
    stopBed();
    bedSrc = play('surface', { gain: 0.0, loop: true });
    if (bedSrc) bedSrc.g.gain.linearRampToValueAtTime(0.4, actx.currentTime + 1.5);
    STATE.shake = 1;
  } else if (ph === 'landed') {
    STATE.shake = 0;
    rail.classList.remove('hide');
    replayBtn.disabled = false;
    goBtn.disabled = false;
    goBtn.textContent = 'Descend';
  }
}
function advance(dt) {
  STATE.t += dt / 1000;
  // decay flash + shake toward each phase's baseline
  STATE.flash = Math.max(0, STATE.flash - dt / 260);
  if (STATE.phase === 'orbit' || STATE.phase === 'landed') {
    STATE.shake = Math.max(0, STATE.shake - dt / 200);
  }
  if (STATE.phase === 'orbit' || STATE.phase === 'landed') return;
  STATE.clock += dt;

  // shake ramps within tense phases
  if (STATE.phase === 'engage')
    STATE.shake = TUNE.shakeEngage + 1.5 * ease(clamp01(STATE.clock / TUNE.engageDur));
  if (STATE.phase === 'countdown') STATE.shake = TUNE.shakeCountdown;
  if (STATE.phase === 'launch')
    STATE.shake = TUNE.shakeLaunch * Math.max(0.2, 1 - STATE.clock / TUNE.launchDur);
  if (STATE.phase === 'entry')
    STATE.shake = TUNE.shakeEntry * (1 - clamp01(STATE.clock / TUNE.entryDur));
  if (STATE.phase === 'atmosphere') {
    const k = STATE.clock / TUNE.atmoDur;
    STATE.shake = TUNE.shakeAtmo * (1 - k * 0.5) * (0.7 + 0.3 * Math.sin(STATE.t * 9));
  }
  if (STATE.phase === 'arrival') {
    const TD = TUNE.arriveDur * 0.68;
    if (STATE.clock < TD) {
      // descent rumble, easing as the ship nears the pad
      STATE.shake = 1.2 * (1 - clamp01(STATE.clock / TD));
    } else {
      if (!STATE.touched) {
        STATE.touched = true;
        play('land', { gain: 0.95 });
        STATE.shake = 5; // contact kick
      }
      STATE.shake = 5 * clamp01(1 - (STATE.clock - TD) / 520);
    }
  }

  // countdown ticks
  if (STATE.phase === 'countdown') {
    const digit = 3 - Math.floor(STATE.clock / TUNE.cdTick);
    if (digit >= 1 && digit !== STATE.lastTick) {
      STATE.lastTick = digit;
      play('tick', { gain: 0.8, rate: 1 });
    }
  }

  if (STATE.clock >= phaseDur(STATE.phase)) {
    const i = SEQ.indexOf(STATE.phase);
    STATE.phase = SEQ[i + 1] || 'landed';
    onEnterPhase(STATE.phase);
  }
}

function start() {
  if (!['orbit', 'landed'].includes(STATE.phase)) return;
  podTrail = [];
  STATE.phase = 'engage';
  goBtn.disabled = true;
  replayBtn.disabled = true;
  goBtn.textContent = 'Descending…';
  rail.classList.add('hide');
  hint.classList.add('hide');
  loadAudio().then(() => onEnterPhase('engage'));
  onEnterPhase('engage');
}
function reset() {
  stopBed();
  STATE.phase = 'orbit';
  STATE.clock = 0;
  STATE.shake = 0;
  STATE.flash = 0;
  STATE.touched = false;
  podTrail = [];
  rail.classList.remove('hide');
  hint.classList.remove('hide');
  goBtn.disabled = false;
  replayBtn.disabled = true;
  goBtn.textContent = 'Descend';
}

// ════════════════════════════ loop + controls ════════════════════════════
let last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last);
  last = now;
  advance(dt);
  renderFrame();
  requestAnimationFrame(frame);
}

goBtn.addEventListener('click', start);
replayBtn.addEventListener('click', () => {
  reset();
  setTimeout(start, 60);
});
muteBtn.addEventListener('click', () => {
  STATE.muted = !STATE.muted;
  muteBtn.textContent = STATE.muted ? 'Sound off' : 'Sound on';
  if (STATE.muted) stopBed();
});

initStars();
initClouds();
requestAnimationFrame(frame);

// expose for headless capture
window.__descent = {
  jump(phase, into = 0) {
    STATE.phase = phase;
    STATE.clock = into;
    STATE.t = 1.0;
    if (phase === 'atmosphere') initClouds();
  },
  STATE,
};
window.__ready = true;
