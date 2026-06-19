// ─────────────────────────────────────────────────────────────────────────
// VESSEL CINEMATIC HARNESS
// Boots the REAL vessel scene with a TAKE OFF return (fromSurface) and plays
// the ascent return cinematic (surface flash -> vessel reveal -> pod docks),
// then hands to the live vessel view -- so the return transition AND the
// planet-CENTRED camera can be eyeballed without launching the whole game.
// The focus is pan-only: it centres on the body at the normal system zoom (no
// zoom in). Controls: replay / loop, FOCUS on/off (centred-on-body vs the
// star-centred system view), body + seed pickers, and a cinematic scrubber.
// The surface frame is a stand-in (it only shows in the phase-1 blast, which
// flashes white); everything else is the real vessel scene + ascentTransition.
// ─────────────────────────────────────────────────────────────────────────
import { VesselScene } from '../src/space/vesselScene.js';
import {
  startAscent,
  tickAscent,
  renderAscent,
  ascentDone,
} from '../src/space/ascentTransition.js';

const TOTAL = 0.94; // ascentTransition BLAST(0.32) + RETURN(0.62)

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const W = 420,
  H = 760;
cv.width = W;
cv.height = H;
ctx.imageSmoothingEnabled = false;

const cfg = { seed: 4242, gal: 7, body: null, focus: true, loop: false };
let vs = null;
let dock = null;
let surf = null;
let mode = 'cinematic';
let last = 0;
let scrubT = null; // when set, freeze the cinematic at this time (seconds)

function surfFrame() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const s = c.getContext('2d');
  const g = s.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#16111f');
  g.addColorStop(0.5, '#2c2030');
  g.addColorStop(1, '#5a3a24');
  s.fillStyle = g;
  s.fillRect(0, 0, W, H);
  s.fillStyle = 'rgba(120,78,46,0.35)';
  s.fillRect(0, H * 0.64, W, H * 0.36);
  return c;
}

function systemBodies(seed) {
  const probe = new VesselScene();
  probe.enter({ location: { systemSeed: seed, galaxySeed: cfg.gal } }, ctx, W, H);
  return (probe._objs || []).filter((o) => o.id !== probe._sys.center.id).map((o) => o.id);
}

function boot() {
  const list = systemBodies(cfg.seed);
  if (!cfg.body || !list.includes(cfg.body)) {
    cfg.body = list.find((id) => /^planet_/.test(id)) || list[0];
  }
  // vesselScene.enter applies the planet-centred focus itself when fromSurface is set
  vs = new VesselScene();
  vs.enter(
    {
      location: {
        systemSeed: cfg.seed,
        galaxySeed: cfg.gal,
        bodyId: cfg.body,
        fromSurface: cfg.focus,
      },
    },
    ctx,
    W,
    H,
  );
  dock = vs.landContext(W, H);
  surf = surfFrame();
  buildBodyRow(list);
  syncLabels();
  replay();
}

function fireAscent() {
  startAscent({
    fromFrame: surf,
    toFrame: dock.backdrop,
    from: dock.target,
    to: dock.shipStart,
    viewW: W,
    viewH: H,
  });
}

function replay() {
  fireAscent();
  mode = 'cinematic';
  scrubT = null;
  const sl = document.getElementById('scrub');
  if (sl) sl.value = '0';
}

function jumpLive() {
  mode = 'live';
  scrubT = null;
}

function renderScrub(t) {
  fireAscent();
  let a = 0;
  while (a < t * 1000) {
    tickAscent(16);
    a += 16;
  }
  renderAscent(ctx, W, H);
}

function frame(now) {
  if (!last) last = now;
  let dt = now - last;
  last = now;
  if (dt > 50) dt = 50;
  if (scrubT != null) {
    renderScrub(scrubT);
  } else if (mode === 'cinematic') {
    tickAscent(dt);
    renderAscent(ctx, W, H);
    if (ascentDone()) {
      if (cfg.loop) replay();
      else mode = 'live';
    }
  } else {
    vs.update(dt, {});
    vs.render(ctx, W, H, {});
  }
  const lbl = document.getElementById('mode');
  if (lbl)
    lbl.textContent =
      scrubT != null
        ? 'SCRUB ' + scrubT.toFixed(2) + 's'
        : mode === 'cinematic'
          ? 'CINEMATIC'
          : 'LIVE';
  requestAnimationFrame(frame);
}

// ---- controls ----
function buildBodyRow(list) {
  const row = document.getElementById('bodies');
  if (!row) return;
  row.innerHTML = '';
  for (const id of list) {
    const b = document.createElement('button');
    b.textContent = id.replace('_', ' ');
    b.className = 'chip' + (id === cfg.body ? ' on' : '');
    b.onclick = () => {
      cfg.body = id;
      boot();
    };
    row.appendChild(b);
  }
}

function syncLabels() {
  const set = (id, txt, on) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (txt != null) el.textContent = txt;
    if (on != null) el.className = 'btn' + (on ? ' on' : '');
  };
  set('seed', String(cfg.seed));
  set('focus', 'FOCUS: ' + (cfg.focus ? 'ON' : 'OFF'), cfg.focus);
  set('loop', 'LOOP: ' + (cfg.loop ? 'ON' : 'OFF'), cfg.loop);
}

document.getElementById('replay').onclick = () => replay();
document.getElementById('live').onclick = () => jumpLive();
document.getElementById('focus').onclick = () => {
  cfg.focus = !cfg.focus;
  boot();
};
document.getElementById('loop').onclick = () => {
  cfg.loop = !cfg.loop;
  syncLabels();
};
document.getElementById('newseed').onclick = () => {
  cfg.seed = Math.floor(Math.random() * 90000) + 1000;
  cfg.body = null;
  boot();
};
const seedIn = document.getElementById('seedin');
document.getElementById('setseed').onclick = () => {
  const v = parseInt(seedIn.value, 10);
  if (!Number.isNaN(v)) {
    cfg.seed = v;
    cfg.body = null;
    boot();
  }
};
const scrub = document.getElementById('scrub');
scrub.oninput = () => {
  scrubT = (parseFloat(scrub.value) / 100) * TOTAL;
};

requestAnimationFrame(frame);
boot();
