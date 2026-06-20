// ═══════════════════════════════════════════════════════════════════════
// Ambience engine: the evolving SPACE bed set (src/audio/ambience.js).
//
// Drives the REAL module against a mocked Web Audio API + a virtual clock to
// prove the integration laws hold over a long session:
//   1. Entering a bed scene starts exactly one looping voice, fading in (0 ->
//      target), and schedules a rotation. iOS: a suspended context is resumed.
//   2. flight <-> map keep the same set evolving -- no restart, no extra voice.
//   3. Over a long session it crossfades to a DIFFERENT bed each time (never an
//      immediate repeat), visiting multiple beds.
//   4. The live voice count stays bounded in [1,2] forever -- faded voices stop
//      and disconnect, so nothing accumulates across a long session (no leak).
//   5. Leaving the set fades everything out and stops the rotation timer; re-
//      entering restarts cleanly.
//   6. The surface scene picks a bed by the landed body's biome: that one bed
//      loops without rotating, switching biome crossfades to the new world, and
//      an unknown biome plays nothing. surface <-> space hands off cleanly.
// ═══════════════════════════════════════════════════════════════════════

let passed = 0,
  failed = 0;
function assert(c, m) {
  if (c) passed++;
  else {
    failed++;
    console.log('  FAIL:', m);
  }
}

// ---- virtual clock (seconds) ----
let now = 0;
let timers = [];
let tid = 1;
const liveSources = new Set();
const enc = new TextEncoder();
const dec = new TextDecoder();

globalThis.setTimeout = (cb, ms) => {
  const id = tid++;
  timers.push({ id, at: now + ms / 1000, cb });
  return id;
};
globalThis.clearTimeout = (id) => {
  const i = timers.findIndex((t) => t.id === id);
  if (i >= 0) timers.splice(i, 1);
};
globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: async () => enc.encode(url).buffer });

// ---- Web Audio mock ----
const connected = new Set();
const playOrder = [];
let resumeCount = 0;
let ctxStartsSuspended = true; // exercise the iOS create-resume path

class Param {
  constructor() {
    this.value = 0;
    this.calls = [];
  }
  setValueAtTime(v) {
    this.value = v;
    this.calls.push(['set', v]);
    return this;
  }
  setValueCurveAtTime(c) {
    this.value = c[c.length - 1];
    this.calls.push(['curve', c[0], c[c.length - 1]]);
    return this;
  }
  linearRampToValueAtTime(v) {
    this.value = v;
    this.calls.push(['ramp', v]);
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
}
class Gain {
  constructor() {
    this.gain = new Param();
    this._dest = null;
  }
  connect(d) {
    this._dest = d;
    connected.add(this);
  }
  disconnect() {
    connected.delete(this);
  }
}
class Src {
  constructor() {
    this.buffer = null;
    this.loop = false;
    this.onended = null;
    this._stop = Infinity;
  }
  connect() {}
  start() {
    liveSources.add(this);
    const f = this.buffer && this.buffer._file;
    playOrder.push(f ? f.split('/').pop().replace(/\.(wav|mp3)$/, '') : '?');
  }
  stop(w) {
    this._stop = w == null ? now : w;
  }
}
class Ctx {
  constructor() {
    this.state = ctxStartsSuspended ? 'suspended' : 'running';
    this.destination = { _d: 1 };
  }
  get currentTime() {
    return now;
  }
  createGain() {
    return new Gain();
  }
  createBufferSource() {
    return new Src();
  }
  decodeAudioData(b) {
    return Promise.resolve({ _file: dec.decode(b), duration: 22 });
  }
  resume() {
    resumeCount++;
    this.state = 'running';
    return Promise.resolve();
  }
}
globalThis.window = { AudioContext: Ctx };

// voice gains connect to the master Gain; the master connects to ctx.destination.
// Counting only gains whose dest is a Gain gives the live voice count (no master).
function voiceCount() {
  return [...connected].filter((g) => g._dest instanceof Gain).length;
}
async function flush(n = 8) {
  for (let i = 0; i < n; i++) await Promise.resolve();
}
async function advance(sec) {
  const target = now + sec;
  for (;;) {
    let next = Infinity;
    for (const t of timers) if (t.at < next) next = t.at;
    for (const s of liveSources) if (s._stop < next) next = s._stop;
    if (next > target || next === Infinity) break;
    now = next;
    const due = timers.filter((t) => t.at <= now);
    timers = timers.filter((t) => t.at > now);
    for (const t of due) t.cb();
    for (const s of [...liveSources])
      if (s._stop <= now) {
        liveSources.delete(s);
        if (s.onended) s.onended();
      }
    await flush();
  }
  now = target;
  await flush();
}

const { onScene, resumeAmbience, setMovement } = await import('../../src/audio/ambience.js');

// ---- 1. enter SPACE ----
onScene('flight');
await flush();
assert(voiceCount() === 1, 'entering flight starts exactly one voice');
assert(liveSources.size === 1, 'one source is playing');
assert(resumeCount >= 1, 'iOS: a suspended context is resumed on create');
const g0 = [...connected].find((g) => g._dest instanceof Gain);
assert(
  g0.gain.calls.some((c) => c[0] === 'curve' && c[1] === 0 && c[2] > 0),
  'the first voice fades in (0 -> target curve)',
);
assert(timers.length === 1, 'a rotation is scheduled');

// ---- 2. flight -> map swaps the SPACE drone for the galaxy music bed ----
onScene('map');
await advance(3); // the SPACE drone fades out, the galaxy music bed fades in
assert(voiceCount() === 1, 'entering map plays exactly one voice (the galaxy music bed)');
assert(playOrder[playOrder.length - 1] === 'map-galaxy', 'the map plays the galaxy music track');
assert(timers.length === 0, 'a single music bed schedules no rotation');
onScene('flight');
await advance(3); // the music fades out, the SPACE drone fades back in
assert(voiceCount() === 1 && timers.length === 1, 'back in flight: the SPACE drone + rotation resume');

// ---- 3 + 4. long session: crossfades, no immediate repeat, no node leak ----
let maxVoices = voiceCount();
for (let k = 0; k < 40; k++) {
  await advance(40);
  const vc = voiceCount();
  maxVoices = Math.max(maxVoices, vc);
  assert(vc >= 1 && vc <= 2, `step ${k}: voices in [1,2] (no silence, no leak)`);
}
let immediateRepeats = 0;
for (let i = 1; i < playOrder.length; i++)
  if (playOrder[i] === playOrder[i - 1]) immediateRepeats++;
assert(playOrder.length >= 20, 'many crossfades occurred over the session');
assert(immediateRepeats === 0, 'never crossfades to the same bed twice running');
assert(maxVoices <= 2, 'at most two voices ever overlap (no accumulation)');
assert(new Set(playOrder).size >= 4, 'the rotation visits at least four of the five beds');

// ---- 5. leave the set, then re-enter ----
onScene('title'); // not a bed scene
await advance(22); // past FADE_OUT and any in-flight ROTATE_XFADE tail, so every node releases
assert(voiceCount() === 0, 'leaving SPACE fades every voice out and releases it');
assert(timers.length === 0, 'the rotation timer is cleared on leave');
onScene('flight');
await flush();
assert(voiceCount() === 1 && timers.length === 1, 're-entering SPACE restarts cleanly');
resumeAmbience(); // must not throw
assert(true, 'resumeAmbience() is safe to call');

// ---- 7. surface: a biome picks one bed, which loops without rotating ----
onScene('surface', { biome: 'BARREN' });
await advance(3); // space fades out, the barren bed fades in
assert(voiceCount() === 1, 'landing on BARREN plays exactly one surface voice');
assert(timers.length === 0, 'a single-bed biome set schedules no rotation');
assert(
  playOrder[playOrder.length - 1] === 'bed-surface-barren',
  'the BARREN bed is the one playing',
);
const playsAfterLand = playOrder.length;
await advance(400); // a long stay
assert(playOrder.length === playsAfterLand, 'the surface bed never rotates -- it just loops');
assert(voiceCount() === 1, 'still exactly one voice after a long stay');

// ---- 8. changing biome crossfades to the new world's bed ----
onScene('surface', { biome: 'ICE' });
await advance(3);
assert(voiceCount() === 1, 'switching biome settles to one voice');
assert(playOrder[playOrder.length - 1] === 'bed-surface-ice', 'now the ICE bed plays');

// ---- 9. surface <-> space ----
onScene('flight');
await advance(3);
assert(voiceCount() === 1 && timers.length === 1, 'back in space: one voice, rotation resumes');
onScene('surface', { biome: 'VERDANT' });
await advance(3);
assert(voiceCount() === 1 && timers.length === 0, 'landing on VERDANT plays its bed, no rotation');
assert(playOrder[playOrder.length - 1] === 'bed-surface-verdant', 'the VERDANT bed plays');

// GAS (gas-giant flight-dive) resolves to its own bed too, also single + no rotation
onScene('surface', { biome: 'GAS' });
await advance(3);
assert(
  voiceCount() === 1 && timers.length === 0,
  'GAS (gas-giant dive) plays its bed, no rotation',
);
assert(playOrder[playOrder.length - 1] === 'bed-surface-gas', 'the GAS bed plays');

// ---- 10. an unknown biome has no bed and fades out ----
onScene('surface', { biome: 'NONSUCH' });
await advance(3);
assert(voiceCount() === 0, 'an unknown biome plays nothing');

// ---- 11. movement drive: the ship's engine OVER the bed, enveloped on motion ----
// (no bed is active after the unknown biome -- the only voice now is the drive)
assert(voiceCount() === 0, 'no bed voice before the movement tests');
setMovement('vessel', false);
await flush();
assert(voiceCount() === 1, 'starting the vessel drive plays one movement voice');
assert(playOrder[playOrder.length - 1] === 'travel-vessel', 'the vessel track is the drive');
const mg = [...connected].find((g) => g._dest instanceof Gain);
const idleRamp = mg.gain.calls.filter((c) => c[0] === 'ramp').pop();
assert(idleRamp && idleRamp[1] > 0, 'the drive swells in to a low idle level');
const idleGain = idleRamp[1];

setMovement('vessel', true);
await flush();
const fullRamp = mg.gain.calls.filter((c) => c[0] === 'ramp').pop();
assert(fullRamp && fullRamp[1] > idleGain, 'moving ramps the drive up above idle');
assert(voiceCount() === 1, 'moving does not add a voice (same drive, louder)');

// ---- 12. both ships share one drive -- switching ship does NOT re-voice ----
const playsBeforeShip = playOrder.length;
setMovement('starship', true); // same track as vessel, still moving
await flush();
assert(
  playOrder.length === playsBeforeShip && voiceCount() === 1,
  'switching vessel -> starship keeps the same drive (shared track, no re-voice)',
);
assert(
  [...connected].find((g) => g._dest instanceof Gain) === mg,
  'the movement voice is unchanged across the ship switch',
);

setMovement('starship', false); // motion flips -> ramp back to idle
await flush();
const backRamp = mg.gain.calls.filter((c) => c[0] === 'ramp').pop();
assert(backRamp && backRamp[1] === idleGain, 'stopping ramps the drive back to the idle level');

// unchanged motion -- even across a ship label change -- must not re-ramp each frame
const callsBefore = mg.gain.calls.length;
setMovement('starship', false);
setMovement('vessel', false);
await flush();
assert(
  mg.gain.calls.length === callsBefore,
  'unchanged motion adds no gain calls (no per-frame thrash)',
);

// ---- 13. no ship fades the drive out ----
setMovement(null, false);
await advance(2);
assert(voiceCount() === 0, 'a scene with no ship fades the drive out');

console.log(`\nambience: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
