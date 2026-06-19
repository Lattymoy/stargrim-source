// ─────────────────────────────────────────────────────────────────────────
// SURFACE FLIGHT HARNESS
// Boots the REAL surfaceWorld and drops you into free ship flight so the cloud
// deck can be observed/measured during sustained flight (the descent harness
// only runs the arrival). Headless driving: set window.__fly.joy = {x,y} and
// read window.__fly.dbg(); manual: drag the joystick. Fly FAST to climb into
// the deck (it fades out at idle altitude).
// ─────────────────────────────────────────────────────────────────────────
import {
  createSurface,
  renderSurface,
  updateMorph,
  isArriving,
  flightDebug,
  startSurfaceExit,
  isExiting,
  canTakeOff,
} from '../src/space/surfaceWorld.js';
import { BIOME_VARIANTS } from '../src/space/biomePalettes.js';

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d', { alpha: false });
const W = 420,
  H = 760;
cv.width = W;
cv.height = H;

let biome = 'VERDANT';
let gasVariant = 'jovian';
let booted = false;
function boot() {
  try {
    const variant = biome === 'GAS' ? gasVariant : BIOME_VARIANTS[biome][0];
    createSurface(biome, variant, true); // arrival ON -> ends in free ship flight
    booted = true;
  } catch (e) {
    console.warn('boot failed', e);
  }
}

const fly = {
  joy: { x: 0, y: 0 },
  ready: false,
  dbg: () => flightDebug(),
  exit: () => startSurfaceExit(),
  exiting: () => isExiting(),
  canExit: () => canTakeOff(),
  get biome() {
    return biome;
  },
  setBiome(b) {
    biome = b;
    boot();
  },
};
window.__fly = fly;

// ── touch joystick (manual flying) ──
const joyEl = document.getElementById('joy');
const nub = document.getElementById('nub');
let joyId = null;
const NUB_R = 36;
function setNub(dx, dy) {
  const m = Math.hypot(dx, dy);
  if (m > NUB_R) {
    dx = (dx / m) * NUB_R;
    dy = (dy / m) * NUB_R;
  }
  nub.style.transform = `translate(${dx}px, ${dy}px)`;
  fly.joy = { x: dx / NUB_R, y: dy / NUB_R };
}
function moveJoy(e) {
  const r = joyEl.getBoundingClientRect();
  setNub(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
}
joyEl.addEventListener('pointerdown', (e) => {
  joyId = e.pointerId;
  joyEl.setPointerCapture(joyId);
  moveJoy(e);
});
joyEl.addEventListener('pointermove', (e) => {
  if (e.pointerId === joyId) moveJoy(e);
});
function endJoy(e) {
  if (e.pointerId === joyId) {
    joyId = null;
    setNub(0, 0);
  }
}
joyEl.addEventListener('pointerup', endJoy);
joyEl.addEventListener('pointercancel', endJoy);

// ── biome + respawn buttons ──
for (const b of ['VERDANT', 'ICE', 'SCORCHED', 'BARREN']) {
  const el = document.getElementById('b_' + b);
  if (el)
    el.addEventListener('click', () => {
      biome = b;
      boot();
      document.querySelectorAll('.biome').forEach((x) => x.classList.remove('on'));
      el.classList.add('on');
    });
}
const GAS_RAMP_KEYS = ['jovian', 'saturn', 'neptune', 'jade'];
const gasBtn = document.getElementById('b_GAS');
if (gasBtn)
  gasBtn.addEventListener('click', () => {
    if (biome === 'GAS')
      gasVariant = GAS_RAMP_KEYS[(GAS_RAMP_KEYS.indexOf(gasVariant) + 1) % GAS_RAMP_KEYS.length];
    biome = 'GAS';
    boot();
    document.querySelectorAll('.biome').forEach((x) => x.classList.remove('on'));
    gasBtn.classList.add('on');
    gasBtn.textContent = 'Gas: ' + gasVariant;
  });
document.getElementById('respawn').addEventListener('click', boot);

// ── loop ──
let stime = 0,
  last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last);
  last = now;
  stime += dt / 1000;
  const arriving = isArriving();
  updateMorph(dt / 1000, arriving || isExiting() ? { x: 0, y: 0 } : fly.joy);
  renderSurface(ctx, W, H, { time: stime * 1000 });
  fly.ready = booted && !arriving;

  const d = flightDebug();
  const spd = Math.hypot(d.vx, d.vy);
  ctx.save();
  ctx.font = '11px monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(4, 4, 168, 76);
  ctx.fillStyle = arriving ? '#fd8' : '#9fe';
  [
    arriving ? 'ARRIVING' : 'FLIGHT',
    `alt ${d.alt.toFixed(1)}   spd ${spd.toFixed(0)}`,
    `cz ${d.cz.toFixed(1)}  cvert ${d.cvert.toFixed(2)}`,
    `cy ${d.cy.toFixed(1)}  bz ${d.z.toFixed(1)}`,
    `floor ${d.floor.toFixed(1)}`,
  ].forEach((l, i) => ctx.fillText(l, 8, 18 + i * 13));
  ctx.restore();

  requestAnimationFrame(frame);
}
boot();
requestAnimationFrame(frame);
window.__ready = true;
