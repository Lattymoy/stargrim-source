// ── THE BLACK-HOLE JUMP (Mac, 2026-07-19) ────────────────────────────────
//
// "The screen warps around them into a single black point and the screen
//  shuts off like an old screen television."
//
// The transition that plays when you fall through a galactic core. It works on
// the CAPTURED SOURCE FRAME — the real view you were looking at — because the
// brief is about the SCREEN being eaten, and distorting real pixels is the only
// honest way to sell that. Four phases, each with its own knob:
//
//   1. DRAG    — space bends inward. Concentric rings of the frame are pulled
//                toward the hole and twisted, outer rings hardest, so the whole
//                view spirals into the singularity.
//   2. POINT   — what is left collapses to one black point. The frame's light
//                is gone; a hot pinprick remains where the hole was.
//   3. LINE    — the CRT loses its vertical: the image snaps to a bright
//                horizontal scanline across the middle of the screen.
//   4. DOT     — the line collapses horizontally to a dot, blooms, and decays
//                to a faint phosphor afterglow on black.
//
// The ring approach is deliberate over a per-pixel lens: ~RINGS drawImage calls
// with an annular clip, instead of a million-sample warp. This is a one-shot
// cinematic, but the performance law does not stop being true because a thing
// is brief, and mobile is first-class.
//
// API mirrors warpTransition (start / tick / render / done) so the Runtime
// drives it through the same shape.

/** Phase lengths in seconds, and the look knobs.
 *  MAC-LOCKED 2026-07-19 from the tuner's COPY: fast, chunky, hard-twisted,
 *  bright, with a long phosphor ghost. Re-tuning needs his word.
 *  (ZOOM was not in his block — his page predated the slider — so the camera
 *  push stays at its default until he calls it.) */
export const COLLAPSE_TUNING = {
  DRAG_S: 0.5, // space bending inward
  POINT_S: 0.4, // held on the singularity
  LINE_S: 0.14, // the vertical dies — image to a scanline
  DOT_S: 0.5, // the line to a dot, bloom, afterglow
  RINGS: 6, // concentric slices the drag is built from
  PULL: 0.5, // how far the rings are dragged in before the point takes over
  TWIST: 6, // radians of swirl at the outer edge
  ZOOM: 1.9, // camera push INTO the hole across the drag (1 = no push)
  EASE: 6, // drag acceleration (higher = later, harder collapse)
  HOT: '#ffe6c4', // the scanline / dot phosphor
  GLOW: 2, // bloom strength on the dot
  AFTERGLOW: 0.6, // how long the dead-screen ghost lingers (fraction of DOT_S)
};

let _running = false;
let _t = 0;
let _from = null; // captured source frame
let _hx = 0.5,
  _hy = 0.5; // hole position, as a fraction of the frame
let _mode = 'in'; // 'in' = fall through; 'out' = arrive (the sequence reversed)
let _onComplete = null;

// ── AUDIO ────────────────────────────────────────────────────────────────
// The pair authored for this sequence (ElevenLabs, the pipeline in [[Sound]]):
// blackhole-in is the gravitational groan into the CRT snap and its dying
// whine; blackhole-out is the set powering back on and space flooding in. Both
// levelled to the shipped warp one-shots (~-17 dB mean) rather than the raw
// generation, which came out ~12 dB hotter than everything else in the game.
// Own AudioContext + master, the warpTransition idiom.
let _actx = null;
let _master = null;
const _buf = { in: null, out: null };
let _loading = false;

function audioCtx() {
  if (_actx) return _actx;
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
  if (!AC) return null;
  _actx = new AC();
  _master = _actx.createGain();
  _master.gain.value = 1;
  _master.connect(_actx.destination);
  return _actx;
}

/** Preload both cues. Safe to call repeatedly; silent on failure (the visual
 *  never waits on audio). */
export async function preloadCollapseAudio() {
  if (_loading || (_buf.in && _buf.out)) return;
  _loading = true;
  try {
    const c = audioCtx();
    if (!c) return;
    // resolve against the app base, not the page — the runtime is served from
    // the site root while the tuner is served from /prototypes/
    const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
    const grab = async (f) =>
      c.decodeAudioData(await (await fetch(`${base}audio/signature/${f}`)).arrayBuffer());
    if (!_buf.in) _buf.in = await grab('blackhole-in.mp3');
    if (!_buf.out) _buf.out = await grab('blackhole-out.mp3');
  } catch (e) {
    void e;
  } finally {
    _loading = false;
  }
}

function playCue(mode) {
  const c = audioCtx();
  const b = _buf[mode];
  if (!c || !b) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const src = c.createBufferSource();
  src.buffer = b;
  src.connect(_master);
  src.start();
}
let _frameBuf = null,
  _bctx = null;
let _tune = COLLAPSE_TUNING;

function total(T) {
  return T.DRAG_S + T.POINT_S + T.LINE_S + T.DOT_S;
}

function ensureBuf(w, h) {
  if (!_frameBuf) {
    _frameBuf = document.createElement('canvas');
    _bctx = _frameBuf.getContext('2d');
  }
  if (_frameBuf.width !== w || _frameBuf.height !== h) {
    _frameBuf.width = w;
    _frameBuf.height = h;
  }
}

/**
 * Begin the jump.
 * @param {object} opts
 *   fromFrame  the frame the sequence acts on. Going IN this is the view being
 *              eaten; coming OUT it is the view being revealed.
 *   mode       'in' (fall through — collapse) | 'out' (arrive — the same
 *              sequence run BACKWARDS: the screen powers on, the scanline
 *              snaps open, and space unwinds back out of the singularity)
 *   holeX/holeY  the singularity's position in the frame, 0..1 (default centre)
 *   tuning     optional overrides of COLLAPSE_TUNING (the tuner passes live values)
 *   onComplete called once when the sequence finishes
 */
export function startCollapse(opts = {}) {
  _from = opts.fromFrame || null;
  _hx = opts.holeX != null ? opts.holeX : 0.5;
  _hy = opts.holeY != null ? opts.holeY : 0.5;
  _tune = { ...COLLAPSE_TUNING, ...(opts.tuning || {}) };
  _mode = opts.mode === 'out' ? 'out' : 'in';
  _onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;
  _t = 0;
  _running = true;
  if (opts.audio !== false) {
    // fire the cue with the first frame; a cold buffer loads and simply misses
    // this one rather than holding the picture back
    if (!_buf[_mode]) preloadCollapseAudio().then(() => {});
    else playCue(_mode);
  }
}

export function tickCollapse(dt) {
  if (!_running) return;
  _t += dt / 1000;
  if (_t >= total(_tune)) {
    _running = false;
    if (_onComplete) _onComplete();
  }
}

export function collapseDone() {
  return !_running;
}

/** Progress 0..1 through the whole sequence (for a caller that wants it). */
export function collapseProgress() {
  return Math.min(1, _t / total(_tune));
}

/**
 * Draw the current frame of the jump. Always paints the full rect — the screen
 * belongs to the transition while it runs.
 */
export function renderCollapse(ctx, W, H) {
  const T = _tune;
  const cx = Math.round(W * _hx);
  const cy = Math.round(H * _hy);
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  const tDrag = T.DRAG_S;
  const tPoint = tDrag + T.POINT_S;
  const tLine = tPoint + T.LINE_S;
  // ARRIVING runs the identical sequence BACKWARDS -- one time reversal at the
  // single read point, so the two directions can never drift apart. The screen
  // powers on, the scanline snaps open, and space unwinds out of the point.
  const te = _mode === 'out' ? Math.max(0, total(T) - _t) : _t;

  if (te < tDrag) {
    drawDrag(ctx, W, H, cx, cy, te / tDrag, T);
  } else if (te < tPoint) {
    drawPoint(ctx, cx, cy, (te - tDrag) / T.POINT_S, T);
  } else if (te < tLine) {
    drawLine(ctx, W, H, cx, cy, (te - tPoint) / T.LINE_S, T);
  } else {
    drawDot(ctx, W, H, cx, cy, Math.min(1, (te - tLine) / T.DOT_S), T);
  }
  ctx.restore();
}

// ── 1. DRAG: rings of the frame pulled in and twisted ─────────────────────
function drawDrag(ctx, W, H, cx, cy, u, T) {
  if (!_from) return;
  const maxR = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
  const k = Math.pow(u, T.EASE); // late, hard collapse
  const rings = T.RINGS;
  // THE CAMERA PUSH (Mac): the view drives INTO the hole as it twists. Baked
  // into the buffer every ring samples, so the zoom costs nothing extra and the
  // rings inherit it — the swirl and the approach are one move, not two.
  const zoom = 1 + (T.ZOOM - 1) * k;
  ensureBuf(W, H);
  _bctx.save();
  _bctx.fillStyle = '#000';
  _bctx.fillRect(0, 0, W, H);
  _bctx.translate(cx, cy);
  _bctx.scale(zoom, zoom);
  _bctx.translate(-cx, -cy);
  _bctx.drawImage(_from, 0, 0, W, H);
  _bctx.restore();

  for (let i = rings - 1; i >= 0; i--) {
    const r0 = (i / rings) * maxR;
    const r1 = ((i + 1) / rings) * maxR;
    const f = r1 / maxR; // 0 at the singularity, 1 at the corners
    // EVERY ring reaches the point — f decides WHEN, never whether. (An earlier
    // pass scaled the pull itself by f, which left the centre of the frame
    // sitting untouched while the edges spiralled in: the numeric probe caught
    // a lit bounding box spanning the full height at the singularity beat.)
    const kk = Math.min(1, k * T.PULL);
    const pull = Math.pow(Math.max(0, 1 - kk), 0.5 + 1.6 * f);
    const twist = k * T.TWIST * (0.35 + 0.65 * f);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(0.01, r1 * pull), 0, Math.PI * 2);
    if (r0 > 0) {
      ctx.arc(cx, cy, Math.max(0.005, r0 * pull), 0, Math.PI * 2, true);
    }
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(twist);
    ctx.scale(Math.max(0.001, pull), Math.max(0.001, pull));
    ctx.translate(-cx, -cy);
    ctx.drawImage(_frameBuf, 0, 0, W, H);
    ctx.restore();
  }

  // the horizon eats outward as the drag bites
  const voidR = maxR * 0.02 + maxR * 0.16 * k;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, voidR * 2.2));
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.92)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1, voidR * 2.2), 0, Math.PI * 2);
  ctx.fill();

  // a thin hot rim where the light piles up on the way in
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = T.HOT;
  ctx.globalAlpha = 0.25 + 0.55 * k;
  ctx.lineWidth = Math.max(1, 2 * k + 0.5);
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1, voidR), 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// ── 2. POINT: everything is gone; one hot pinprick ────────────────────────
function drawPoint(ctx, cx, cy, u, T) {
  const a = 1 - u * 0.35;
  ctx.globalCompositeOperation = 'lighter';
  const r = 5 + 5 * (1 - u);
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 4);
  g.addColorStop(0, T.HOT);
  g.addColorStop(0.35, 'rgba(255,180,120,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = a * T.GLOW;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// ── 3. LINE: the CRT loses its vertical ───────────────────────────────────
function drawLine(ctx, W, H, cx, cy, u, T) {
  // the surviving light snaps out to a full-width scanline
  const w = W * (0.12 + 0.88 * u);
  const h = Math.max(1.2, 4 * (1 - u) + 1.2);
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.5, T.HOT);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  // bloom around the line
  ctx.globalAlpha = 0.5 * T.GLOW;
  ctx.fillRect(cx - w / 2, cy - h * 1.8, w, h * 3.6);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// ── 4. DOT: the line collapses, blooms, and dies ──────────────────────────
function drawDot(ctx, W, H, cx, cy, u, T) {
  const shrink = Math.min(1, u / 0.45); // line -> dot
  const w = W * (1 - shrink) + 3 * shrink;
  const h = 1.6;
  ctx.globalCompositeOperation = 'lighter';
  if (shrink < 1) {
    const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, T.HOT);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  }
  // the dot: hottest right as the line lands, then decays
  const dotU = Math.max(0, (u - 0.4) / 0.6);
  const fade = Math.pow(1 - dotU, 2.2);
  const r = 2.5 + 9 * (1 - Math.min(1, dotU * 3));
  ctx.globalAlpha = fade * T.GLOW;
  const g2 = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, r * 3));
  g2.addColorStop(0, T.HOT);
  g2.addColorStop(0.3, 'rgba(255,200,150,0.4)');
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1, r * 3), 0, Math.PI * 2);
  ctx.fill();
  // the dead-screen ghost: a whisper of phosphor that outlives the dot
  if (dotU > 1 - T.AFTERGLOW * 3) {
    ctx.globalAlpha = 0.06 * fade;
    ctx.fillStyle = T.HOT;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
