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
 *  MAC-LOCKED 2026-07-19 (second pass, with the camera push in his hands): a
 *  LONG deliberate drive into the hole (DRAG 2.0s at full ZOOM 4), then chunky,
 *  hard-twisted, bright, with a long phosphor ghost. Re-tuning needs his word.
 *  Total 3.04s — the audio schedule below is pinned to these phase edges. */
import { lensWarp, lensReady, lensUpload } from './lensGL.js';

export const COLLAPSE_TUNING = {
  DRAG_S: 2.0, // space bending inward
  POINT_S: 0.4, // held on the singularity
  LINE_S: 0.14, // the vertical dies — image to a scanline
  DOT_S: 0.5, // the line to a dot, bloom, afterglow
  RINGS: 6, // concentric slices the drag is built from
  PULL: 0.5, // how far the rings are dragged in before the point takes over
  TWIST: 6, // radians of swirl at the outer edge
  ZOOM: 4, // camera push INTO the hole across the drag (1 = no push)
  ABER: 0.5, // chromatic separation at the singularity (0 = none)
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

// ── AUDIO — SEVEN AUTHORED STEMS, SCHEDULED ON THE PHASE EDGES ───────────
// Mac asked for the audio in detail, so this is not one baked cue. Each moment
// of the sequence has its own generated stem (ElevenLabs, the [[Sound]]
// pipeline), and the module SCHEDULES them against the tuning's own phase
// boundaries with Web Audio's sample-accurate start(when).
//
// That is the architecture, not a flourish. A single blob had to be REGENERATED
// twice when Mac re-tuned the timing, because a placed event inside a fixed
// file drifts off its picture the moment a phase length moves. Stems on a
// schedule re-time themselves: change DRAG_S and the horizon hit still lands on
// the singularity.
//
// Levelled by ROLE, not to one number — a bed sits under, a hit lands, a snap
// is present, a tail is quiet (measured means: approach -22.5, strain -26.5,
// horizon -14.5, snap -18.4, flyback -24.4, powerup -18.4, release -18.4).
export const STEM_IDS = [
  'bh-pulse', // something enormous approaching — dread's own signature
  'bh-approach', // the gravitational bed, rising and then CUTTING OUT
  'bh-strain', // space-time tightening (a reversed groan: guaranteed to rise)
  'bh-horizon', // the inward suck AND the collapse hit, in one shaped stem
  'bh-vertical', // the picture tube discharging — a dark 104 Hz collapse
  'bh-void', // the dread that is left: a deep hum, no crackle, no whine
  'bh-powerup', // the set switching ON (arrival)
  'bh-release', // the outward swell as space floods back (arrival)
];

// THE ALIGNMENT TABLE — measured off the shipped files, not estimated.
// `t` is the seconds from a stem's file start to the moment it SPEAKS: the
// transient for a hit, the crest for a swell. The schedule subtracts it, so
// what lands on a phase edge is the SOUND, never the file start. This is the
// difference between cues that are "about right" and cues that hit the picture.
// Regenerate a stem and this table must be re-measured with it.
// HOW each layer is placed against its edge — the intent behind the numbers
// below, recorded here because it is what you need in order to RE-MEASURE them
// after re-prepping a take (as prose, not as a table with no reader):
//
//   end        the file's END goes on the edge — it drops out into the hole
//              (approach, pulse, strain)
//   transient  its attack goes on the edge   (horizon, vertical, powerup)
//   crest      its loudest moment goes there (release)
//   start      it simply begins there        (void)

// PER TAKE, measured off the shipped files. This HAS to be per take rather
// than per layer: a recording's transient sits nowhere near where the synth's
// does. With one figure per layer, the Freesound take chosen for the collapse
// fired its impact 1.3 SECONDS early — an error no amount of nudging reaches,
// and one that was silently there while the mix was being auditioned.
// Re-prep a take and this must be re-measured with it.
const SPEAKS_AT = {
  'bh-approach': 1.94,
  'bh-approach-fs1': 1.94,
  'bh-approach-fs2': 1.94,
  'bh-approach-fs3': 1.94,
  'bh-approach-fs4': 1.94,
  'bh-horizon': 1.34,
  'bh-horizon-fs1': 0.021,
  'bh-horizon-fs2': 0.007,
  'bh-horizon-fs3': 0.044,
  'bh-powerup': 0.0,
  'bh-powerup-fs1': 0.02,
  'bh-powerup-fs2': 0.189,
  'bh-powerup-fs3': 0.012,
  'bh-pulse': 1.7,
  'bh-pulse-fs1': 1.7,
  'bh-pulse-fs2': 1.7,
  'bh-pulse-fs3': 1.7,
  'bh-release': 1.192,
  'bh-release-fs1': 1.05,
  'bh-release-fs2': 1.679,
  'bh-release-fs3': 1.235,
  'bh-release-fs4': 0.107,
  'bh-strain': 1.5,
  'bh-strain-fs1': 1.5,
  'bh-strain-fs2': 1.5,
  'bh-strain-fs3': 1.5,
  'bh-vertical': 0.001,
  'bh-vertical-fs1': 0.189,
  'bh-vertical-fs2': 0.02,
  'bh-vertical-fs3': 0.047,
  'bh-vertical-fs4': 0.016,
  'bh-void': 0.0,
  'bh-void-fs1': 0.0,
  'bh-void-fs2': 0.0,
  'bh-void-fs3': 0.0,
};
/** Measured file lengths — needed because a REVERSED stem speaks at
 *  (duration - speak time), its crest arriving from the other end. Subtracting
 *  the forward figure on a reversed stem lands it in the wrong place entirely,
 *  which is exactly what it did before this table existed. */
const STEM_DUR = {
  'bh-approach': 1.94,
  'bh-approach-fs1': 1.94,
  'bh-approach-fs2': 1.94,
  'bh-approach-fs3': 1.94,
  'bh-approach-fs4': 1.94,
  'bh-horizon': 2.25,
  'bh-horizon-fs1': 2.25,
  'bh-horizon-fs2': 2.25,
  'bh-horizon-fs3': 2.25,
  'bh-powerup': 0.9,
  'bh-powerup-fs1': 0.9,
  'bh-powerup-fs2': 0.9,
  'bh-pulse': 1.7,
  'bh-pulse-fs1': 1.7,
  'bh-pulse-fs2': 1.7,
  'bh-pulse-fs3': 1.7,
  'bh-release': 2.5,
  'bh-release-fs1': 2.5,
  'bh-release-fs2': 2.5,
  'bh-release-fs3': 2.5,
  'bh-release-fs4': 2.5,
  'bh-strain': 1.5,
  'bh-strain-fs1': 1.5,
  'bh-strain-fs2': 1.5,
  'bh-strain-fs3': 1.5,
  'bh-vertical': 1.15,
  'bh-vertical-fs1': 1.15,
  'bh-vertical-fs2': 1.15,
  'bh-vertical-fs3': 1.15,
  'bh-vertical-fs4': 1.15,
  'bh-void': 1.6,
  'bh-void-fs1': 1.6,
  'bh-void-fs2': 1.6,
  'bh-void-fs3': 1.6,
};
/**
 * @typedef {{id: string, at: number, gain: number, rev?: boolean}} CollapseCue
 *   `rev` plays a reversed copy of the stem.
 */

/** The measured moment a stem SPEAKS, from its file start (mirrored when
 *  reversed). Exported: the schedule's correctness is defined in terms of it. */
/** A stem's measured file length. Exported so the suite can assert reach. */
export const STEM_DUR_OF = (id) => STEM_DUR[id] || 0;

// ── LAYER SOURCES ────────────────────────────────────────────────────────
// Every layer can be voiced from more than one place: the SYNTH spine
// (designed here — the Shepard fall, the contracting thuds, the collapsing
// scan) or one of several real CC0 recordings pulled from Freesound and
// prepped to the layer's own length and level. Recordings bring grain that
// synthesis does not; synthesis brings control that recordings do not, and
// BLEND runs both. The tuner drives this, and Mac's pick is what ships.
export const LAYER_TAKES = {
  // fs4 is the GAME'S OWN warp charge, reused (Mac) — the two transitions
  // share a voice, and it is already locked audio
  'bh-approach': [
    'bh-approach',
    'bh-approach-fs1',
    'bh-approach-fs2',
    'bh-approach-fs3',
    'bh-approach-fs4',
  ],
  'bh-pulse': ['bh-pulse', 'bh-pulse-fs1', 'bh-pulse-fs2', 'bh-pulse-fs3'],
  'bh-strain': ['bh-strain', 'bh-strain-fs1', 'bh-strain-fs2', 'bh-strain-fs3'],
  'bh-horizon': ['bh-horizon', 'bh-horizon-fs1', 'bh-horizon-fs2', 'bh-horizon-fs3'],
  // fs3/fs4 are POWER-DOWNS, not TV clicks (Mac): the screen is cut, not
  // switched. fs2 is the old CRT button, kept for A/B.
  'bh-vertical': [
    'bh-vertical',
    'bh-vertical-fs1',
    'bh-vertical-fs2',
    'bh-vertical-fs3',
    'bh-vertical-fs4',
  ],
  'bh-void': ['bh-void', 'bh-void-fs1', 'bh-void-fs2', 'bh-void-fs3'],
  // fs3 is the CUT-OFF REVERSED — the screen returning in the same voice it
  // died in, rather than a second unrelated click
  'bh-powerup': ['bh-powerup', 'bh-powerup-fs1', 'bh-powerup-fs2', 'bh-powerup-fs3'],
  'bh-release': [
    'bh-release',
    'bh-release-fs1',
    'bh-release-fs2',
    'bh-release-fs3',
    'bh-release-fs4', // the game's own warp ARRIVAL, its sibling
  ],
};

/**
 * Which take voices each layer, and how loud, and nudged by how many ms.
 * `take` 0 = the synth spine, 1..n = the Freesound recordings in LAYER_TAKES.
 * `blend` mixes the synth UNDER the chosen recording at that fraction — and is
 * a no-op when take is already 0, since there is nothing to blend the spine
 * under (strain's blend: 1 below reads as intent, and costs nothing).
 * MAC-TUNED 2026-07-19 — the desk writes this block; his pick is what ships.
 */
export const LAYER_MIX = {
  'bh-approach': { take: 4, gain: 1, nudge: -200, blend: 0.1 }, // the game's warp charge (Mac)
  'bh-pulse': { take: 3, gain: 1, nudge: 0, blend: 0.25 },
  'bh-strain': { take: 0, gain: 1, nudge: 0, blend: 1 },
  'bh-horizon': { take: 3, gain: 1, nudge: 0, blend: 0 },
  'bh-vertical': { take: 3, gain: 1, nudge: -5, blend: 1 }, // a power CUT, not a TV click (Mac)
  'bh-void': { take: 2, gain: 1, nudge: 0, blend: 0 },
  'bh-powerup': { take: 3, gain: 1, nudge: 0, blend: 0 }, // the cut-off reversed
  'bh-release': { take: 3, gain: 1, nudge: 0, blend: 0 },
};

/** Live overrides from the tuner; null in game. */
let _mixOverride = null;
export function setLayerMix(mix) {
  _mixOverride = mix || null;
}
const mixFor = (id) =>
  (_mixOverride && _mixOverride[id]) || LAYER_MIX[id] || { take: 0, gain: 1, nudge: 0, blend: 0 };
/** The file a layer is currently voiced from. */
export function takeFileFor(id) {
  const m = mixFor(id);
  const takes = LAYER_TAKES[id] || [id];
  return takes[Math.min(takes.length - 1, Math.max(0, m.take | 0))] || id;
}

export const speakTimeOf = (file, rev) =>
  rev ? Math.max(0, (STEM_DUR[file] || 0) - (SPEAKS_AT[file] || 0)) : SPEAKS_AT[file] || 0;

/**
 * The cue sheet. Every offset is a function of the LIVE phase edges MINUS the
 * stem's measured speak-time, so each sound's own moment sits exactly on the
 * picture's own moment, at any tuning.
 * `rev` plays a reversed copy (the tension releasing on the way out).
 * Exported: it is the timing contract, and it is what the suite pins.
 * @returns {CollapseCue[]}
 */
export function cueSheet(T, mode) {
  const drag = T.DRAG_S;
  const point = drag + T.POINT_S;
  const line = point + T.LINE_S;
  /** @returns {CollapseCue} */
  // resolve the take that will actually PLAY, then place THAT file's own
  // speaking moment on the edge
  const speak = (id, edge, gain = 1, extra = {}) => ({
    id,
    at: Math.max(0, edge - speakTimeOf(takeFileFor(id), !!extra.rev)),
    gain,
    ...extra,
  });
  if (mode === 'out') {
    // arriving: the picture runs backwards, so the set powers on first and the
    // tension RELEASES rather than builds
    // Derived from the time reversal (te = total - t), NOT guessed: the DOT
    // phase occupies t 0..DOT_S, so the vertical snaps back open AT DOT_S, the
    // point releases at DOT_S+LINE_S, and the unwinding starts after the hold.
    // An earlier pass named these one phase off and put the snap 0.14s late —
    // the offline render caught it as a cue that was quieter than the moment
    // before it.
    const opensAt = T.DOT_S; // dot -> line: the vertical returns
    const releasesAt = opensAt + T.LINE_S; // line -> point
    const unwindsAt = releasesAt + T.POINT_S; // point -> drag: space floods back
    return [
      speak('bh-powerup', 0.06), // the tube lighting
      speak('bh-void', 0.0, 0.55), // the dread still hanging as the set catches
      speak('bh-vertical', opensAt, 1.0), // the vertical snapping back open
      speak('bh-release', unwindsAt + T.DRAG_S * 0.45), // the swell crests mid-unwind
      speak('bh-strain', unwindsAt + T.DRAG_S * 0.3, 0.6, { rev: true }), // metal unbending
    ];
  }
  return [
    speak('bh-pulse', drag, 0.95), // something approaching — cuts out into the hole
    speak('bh-approach', drag), // the bed rises and cuts out into the hole
    speak('bh-strain', drag, 0.9), // the tightening, same
    speak('bh-horizon', drag), // the impact lands IN the hole, ON the collapse
    speak('bh-vertical', point), // the dark thump lands ON the dying vertical
    speak('bh-void', line, 1.0), // what is LEFT: a deep hum, not a crackle
  ];
}

let _actx = null;
let _master = null;
const _buf = {};
const _rev = {};
let _loading = false;
let _voices = [];

function audioCtx() {
  if (_actx) return _actx;
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
  if (!AC) return null;
  _actx = new AC();
  _master = _actx.createGain();
  // HEADROOM, set from an offline render of the ACTUAL mix rather than guessed.
  // Re-render and re-set it whenever the mix changes: a blend is not free (it
  // adds a second voice at full base gain), and neither is filtering — taking
  // the click out of the power-down dropped the peak from 0.89 to 0.47, which
  // would have shipped the whole jump 5 dB quieter than intended for no reason.
  // 0.70 puts the worst case near 0.87 again.
  _master.gain.value = 0.7;
  _master.connect(_actx.destination);
  return _actx;
}

/** A reversed copy, built once — the unwinding wants the metal running backwards. */
function reversedOf(c, buf) {
  const out = c.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const src = buf.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0, n = src.length; i < n; i++) dst[i] = src[n - 1 - i];
  }
  return out;
}

/** Preload every stem. Safe to call repeatedly; silent on failure — the visual
 *  never waits on audio. */
export async function preloadCollapseAudio() {
  if (_loading) return;
  _loading = true;
  try {
    const c = audioCtx();
    if (!c) return;
    // resolve against the app base, not the page — the runtime is served from
    // the site root while the tuner is served from /prototypes/
    const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
    const wanted = [];
    for (const id of STEM_IDS) for (const f of LAYER_TAKES[id] || [id]) wanted.push(f);
    for (const f of wanted) {
      if (_buf[f]) continue;
      try {
        const ab = await (await fetch(`${base}audio/signature/${f}.mp3`)).arrayBuffer();
        _buf[f] = await c.decodeAudioData(ab);
      } catch (e) {
        void e; // one missing take must not cost the others
      }
    }
    for (const f of LAYER_TAKES['bh-strain'] || [])
      if (_buf[f] && !_rev[f]) _rev[f] = reversedOf(c, _buf[f]);
  } finally {
    _loading = false;
  }
}

/**
 * Fire the whole cue sheet, each stem scheduled to its own edge.
 * `skip` is how far the sequence has ALREADY run (a cold cache that has just
 * landed): cues earlier than that are gone, the rest keep their positions.
 */
function playSheet(T, mode, skip = 0) {
  const c = audioCtx();
  if (!c) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  stopAudio();
  const t0 = c.currentTime + 0.02; // a beat of headroom so the first cue is not clipped
  for (const cue of cueSheet(T, mode)) {
    const m = mixFor(cue.id);
    const base = cue.gain == null ? 1 : cue.gain;
    const at = cue.at + (m.nudge || 0) / 1000;
    if (at < skip) continue; // its moment has already gone by
    const when = t0 + Math.max(0, at - skip);
    const voice = (file, gain) => {
      const buf = cue.rev ? _rev[file] : _buf[file];
      if (!buf || gain <= 0) return;
      const src = c.createBufferSource();
      src.buffer = buf;
      const g = c.createGain();
      g.gain.value = gain;
      src.connect(g);
      g.connect(_master);
      src.start(when);
      _voices.push(src);
    };
    const file = takeFileFor(cue.id);
    voice(file, base * (m.gain == null ? 1 : m.gain));
    // BLEND: the synth spine underneath a recording, for grain plus control
    if (file !== cue.id && (m.blend || 0) > 0) voice(cue.id, base * (m.gain || 1) * m.blend);
  }
}

/**
 * Abandon the sequence outright — the scene is leaving, or is being torn down
 * mid-jump. Silences the schedule and clears the running flag so nothing is
 * left half-played and no caller can be stranded waiting for a completion that
 * is never coming.
 */
export function abortCollapse() {
  _running = false;
  _t = 0;
  _onComplete = null;
  stopAudio();
}

/** Cut every scheduled voice (a re-fire, or the sequence being abandoned).
 *  Internal: abortCollapse is the way out from outside this module. */
function stopAudio() {
  for (const v of _voices) {
    try {
      v.stop();
    } catch (e) {
      void e;
    }
  }
  _voices = [];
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
  if (_from) lensUpload(_from); // once — the frame is a still (see lensGL)
  if (opts.audio !== false) {
    // A COLD CACHE MUST NOT MEAN SILENCE. This used to kick off a load and skip
    // the play outright, which in game meant the FIRST jump — often the only
    // one you see — had no sound at all, while the tuner always sounded because
    // pressing PLAY had already primed it. Now the load is awaited and the
    // schedule joins LATE: cues whose moment has already passed are dropped and
    // the rest keep their places, so what is left still lands on the picture.
    if (_buf[STEM_IDS[0]]) playSheet(_tune, _mode, 0);
    else
      preloadCollapseAudio().then(() => {
        if (_running) playSheet(_tune, _mode, _t);
      });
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

// ── 1. DRAG: space bends inward, per pixel ───────────────────────────────
// The GPU lens (lensGL) is the real implementation: every pixel of the frame
// is displaced by the lens equation, so the whole picture warps continuously
// instead of being chopped into concentric copies of itself. The ring path
// below it survives only as a fallback for a machine with no WebGL — it is a
// worse effect and it is meant to be, rather than being the thing anyone sees.
function drawDrag(ctx, W, H, cx, cy, u, T) {
  if (!_from) return;
  const maxR = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
  const k = Math.pow(u, T.EASE); // late, hard collapse

  if (lensReady()) {
    const hot = T.HOT;
    const rgb = [
      parseInt(hot.slice(1, 3), 16) / 255,
      parseInt(hot.slice(3, 5), 16) / 255,
      parseInt(hot.slice(5, 7), 16) / 255,
    ];
    const out = lensWarp(W, H, {
      hx: _hx,
      hy: _hy,
      pull: k * T.PULL * 3.2,
      twist: k * T.TWIST,
      zoom: 1 + (T.ZOOM - 1) * k,
      horizon: 0.012 + 0.16 * k,
      hot: rgb,
      aber: T.ABER * k, // the split opens as the gradient steepens
    });
    if (out) {
      ctx.drawImage(out, 0, 0, W, H);
      return;
    }
  }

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

  // THE LENS. Each DESTINATION annulus is filled from a source annulus FURTHER
  // OUT, so content flows inward toward the hole while the frame edge stays put
  // — which is what a gravitational lens does, and it means the map always
  // fills the screen.
  //
  // The mapping is d = s^(1+a): source radius s lands at destination d, the
  // corner is fixed (s=1 -> d=1) and everything inside is drawn in. The scale a
  // ring is drawn at is therefore d^(a/(1+a)) — 1 at the edge, falling to 0 at
  // the centre.
  //
  // The previous pass had this INVERTED: it shrank the OUTER rings hardest, so
  // the picture pulled away from the edges and left a growing black frame. That
  // is the black-bar fault — the effect was throwing the map away instead of
  // bending it.
  const a = Math.max(0, k * T.PULL) * 3.2;
  const p = a / (1 + a);
  // THE FAR FIELD, UNDISTORTED, UNDERNEATH EVERYTHING. The rings are radial
  // about the HOLE, and the hole is wherever the core sits on screen — so with
  // it off-centre, "radius from the hole" stops matching "distance from the
  // frame edge", and an inner ring can reach a near edge while sampling from
  // outside the image. Measured: 29-51% of the edge band going black mid-drag
  // even after the corners were fixed. This pass means a region no ring covers
  // correctly shows the MAP rather than a hole in the screen, which is both the
  // fix and the truthful physics: far from the mass, space is flat.
  ctx.drawImage(_frameBuf, 0, 0, W, H);
  for (let i = rings - 1; i >= 0; i--) {
    const r0 = (i / rings) * maxR;
    const r1 = ((i + 1) / rings) * maxR;
    const f = r1 / maxR; // 0 at the singularity, 1 at the corners
    const scale = Math.max(0.0015, Math.pow(f, p));
    // TWIST FALLS TO ZERO AT THE FRAME EDGE. Rotating a ring samples the source
    // about the hole, and near the border that swings off-image area into view —
    // measured as corners reading exactly 0.0 mid-drag, which is the black-bar
    // fault's second cause. At f=1 the outer ring is now identity (scale 1,
    // twist 0), so the frame edge is always covered by untouched source. It is
    // also the more physical read: lensing concentrates near the hole.
    const twist = k * T.TWIST * Math.pow(1 - f, 1.25);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r1, 0, Math.PI * 2); // the DESTINATION ring is fixed...
    if (r0 > 0) ctx.arc(cx, cy, r0, 0, Math.PI * 2, true);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(twist);
    ctx.scale(scale, scale); // ...and the source is pulled in to fill it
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
