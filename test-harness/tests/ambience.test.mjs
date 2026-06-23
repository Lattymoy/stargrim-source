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
const liveOscs = new Set();
const allOscs = [];
const allPanners = [];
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
let firstGain = null;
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
  setTargetAtTime(v) {
    this.value = v;
    this.calls.push(['target', v]);
    return this;
  }
  exponentialRampToValueAtTime(v) {
    this.value = v;
    this.calls.push(['exp', v]);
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
    if (!firstGain) firstGain = this;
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
    this.playbackRate = new Param();
    this._out = null;
  }
  connect(d) {
    this._out = d;
  }
  start() {
    liveSources.add(this);
    const f = this.buffer && this.buffer._file;
    playOrder.push(
      f
        ? f
            .split('/')
            .pop()
            .replace(/\.(wav|mp3)$/, '')
        : '?',
    );
  }
  stop(w) {
    this._stop = w == null ? now : w;
  }
}
class Osc {
  constructor() {
    this.type = '';
    this.frequency = new Param();
    this.detune = new Param();
    this.onended = null;
    this._stop = Infinity;
  }
  connect() {}
  start() {
    liveOscs.add(this);
  }
  stop(w) {
    this._stop = w == null ? now : w;
  }
}
class Ctx {
  constructor() {
    this.state = ctxStartsSuspended ? 'suspended' : 'running';
    this.destination = { _d: 1 };
    this.sampleRate = 44100;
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
  createOscillator() {
    const o = new Osc();
    allOscs.push(o);
    return o;
  }
  createBiquadFilter() {
    return { type: '', frequency: new Param(), Q: new Param(), connect() {}, disconnect() {} };
  }
  createBuffer(ch, len) {
    return { getChannelData: () => new Float32Array(len || 0) };
  }
  createDynamicsCompressor() {
    return {
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 0 },
      attack: { value: 0 },
      release: { value: 0 },
      connect() {},
      disconnect() {},
    };
  }
  createStereoPanner() {
    const p = { pan: new Param(), connect() {}, disconnect() {} };
    allPanners.push(p);
    return p;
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
  return [...connected].filter((g) => g._dest === firstGain).length;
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

const {
  onScene,
  resumeAmbience,
  setMovement,
  setBoost,
  playMechLand,
  playMechStep,
  playMorph,
  fadeOutBed,
  startMusic,
  stopMusic,
  __musicState,
} = await import('../../src/audio/ambience.js');
const {
  enemyHit,
  enemyAttack,
  enemyDeath,
  enemyCharge,
  enemyFire,
  weaponSwing,
  playerHit,
  setCombatActive,
  __debug,
} = await import('../../src/audio/combatAudio.js');

// ---- 1. enter a music-bed scene: flight plays the Wonder pad ----
onScene('flight');
await advance(1); // the Wonder music bed loads + fades in
assert(voiceCount() === 1, 'entering flight starts exactly one voice');
assert(liveSources.size === 1, 'one source is playing');
assert(resumeCount >= 1, 'iOS: a suspended context is resumed on create');
assert(playOrder[playOrder.length - 1] === 'map-wonder', 'flight plays the Wonder pad');
const g0 = [...connected].find((g) => g._dest instanceof Gain);
assert(
  g0.gain.calls.some((c) => c[0] === 'curve' && c[1] === 0 && c[2] > 0),
  'the first voice fades in (0 -> target curve)',
);
assert(timers.length === 0, 'a single music bed schedules no rotation');

// ---- 2. flight <-> map: each scene swaps to its own single music bed ----
onScene('map');
await advance(3); // the solar bed fades out, the galaxy bed fades in
assert(voiceCount() === 1, 'entering map plays exactly one voice (the Lonely music bed)');
assert(playOrder[playOrder.length - 1] === 'map-lonely', 'the map plays the Lonely pad');
assert(timers.length === 0, 'a single music bed schedules no rotation');
onScene('flight');
await advance(3); // the galaxy bed fades out, the solar bed fades back in
assert(voiceCount() === 1, 'back in flight settles to exactly one voice');
assert(playOrder[playOrder.length - 1] === 'map-wonder', 'flight plays the Wonder pad again');
assert(timers.length === 0, 'the solar bed also schedules no rotation');

// ---- 3. a music bed loops without rotating or leaking voices ----
const playsAfterFlight = playOrder.length;
await advance(400); // a long stay on the flight (solar) bed
assert(playOrder.length === playsAfterFlight, 'the music bed never rotates -- it just loops');
assert(voiceCount() === 1, 'still exactly one voice after a long stay');

// ---- 4. leave to a no-bed scene, then re-enter ----
onScene('title'); // not a bed scene
await advance(3); // the music fades out and releases
assert(voiceCount() === 0, 'leaving a bed scene fades the voice out and releases it');
assert(timers.length === 0, 'no timer lingers after leaving');
onScene('flight');
await advance(1);
assert(voiceCount() === 1, 're-entering a bed scene restarts cleanly');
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

// ---- 9. surface <-> flight ----
onScene('flight');
await advance(3);
assert(
  voiceCount() === 1 && timers.length === 0,
  'back in flight: one voice (Wonder pad), no rotation',
);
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
setMovement('vessel', 0);
await flush();
assert(voiceCount() === 1, 'starting the vessel drive plays one movement voice');
assert(playOrder[playOrder.length - 1] === 'travel-vessel', 'the vessel track is the drive');
const mg = [...connected].find((g) => g._dest instanceof Gain);
const idleRamp = mg.gain.calls.filter((c) => c[0] === 'target').pop();
assert(idleRamp && idleRamp[1] > 0, 'the drive swells in to a low idle level');
const idleGain = idleRamp[1];

setMovement('vessel', 1);
await flush();
const fullRamp = mg.gain.calls.filter((c) => c[0] === 'target').pop();
assert(fullRamp && fullRamp[1] > idleGain, 'speed eases the drive gain up above idle');
assert(voiceCount() === 1, 'speed does not add a voice (same drive, louder)');
// the vessel drive holds pitch flat (rev [1,1]) -- character unchanged
const vesselSrc = [...liveSources].find((s) =>
  String(s.buffer && s.buffer._file).includes('travel-vessel'),
);
assert(
  vesselSrc && vesselSrc.playbackRate.calls.every((c) => c[1] === 1),
  'the vessel drive holds pitch at 1.0 (character unchanged)',
);

// ---- 12. dropping speed eases the drive back down to idle (still the vessel) ----
setMovement('vessel', 0); // speed -> 0, ease back to idle
await flush();
const backRamp = mg.gain.calls.filter((c) => c[0] === 'target').pop();
assert(backRamp && backRamp[1] === idleGain, 'dropping speed eases the drive back to idle');

// steady speed must not re-schedule each frame (no per-frame thrash)
const callsBefore = mg.gain.calls.length;
setMovement('vessel', 0);
setMovement('vessel', 0);
await flush();
assert(
  mg.gain.calls.length === callsBefore,
  'steady speed adds no gain calls (no per-frame thrash)',
);

// ---- 12b. the rover (surface craft, ground form) drive is SYNTHESIZED, not a sample.
// switching from the vessel builds an oscillator voice -- it must borrow no sample
// track, and it revs its pitch with speed by driving the synth directly ----
const oscBefore = allOscs.length;
setMovement('rover', 0); // rover idle -> the synthesized drive starts
await advance(2); // the vessel sample fades out, the synth voice starts
const newOscs = allOscs.slice(oscBefore);
assert(newOscs.length >= 2, 'the rover engine synthesizes oscillators (procedural)');
assert(
  playOrder.includes('drive-rover-terrain'),
  'the rover layers a terrain-contact sample under the synth engine',
);
const terrIdle = [...liveSources].find((s) =>
  String(s.buffer && s.buffer._file).includes('drive-rover-terrain'),
);
assert(
  terrIdle && terrIdle._out.gain.value === 0,
  'rover idle: the terrain layer is silent at rest (no rolling when stopped)',
);
const saws = newOscs.filter((o) => o.type === 'sawtooth');
assert(saws.length >= 2, 'the procedural body is a detuned saw pair');
const idleF = saws[0].frequency.value; // pitch at idle
setMovement('rover', 1); // full speed
await flush();
const fullF = saws[0].frequency.value; // pitch at full
assert(fullF > idleF, 'the procedural engine revs its pitch up with speed');
assert(voiceCount() === 2, 'the rover runs two voices on the bus: synth engine + terrain sample');
const terrSrc = [...liveSources].find((s) =>
  String(s.buffer && s.buffer._file).includes('drive-rover-terrain'),
);
assert(terrSrc, 'the terrain sample is sounding alongside the engine');
const terrRev = terrSrc.playbackRate.calls.filter((c) => c[0] === 'target');
assert(
  terrRev.length && terrRev[terrRev.length - 1][1] > terrRev[0][1],
  'the terrain grit speeds up with the rover',
);

// ---- ground contact gates the terrain: airborne (a jump / crest launch) silences the gravel
// while the engine keeps running; landing back resumes it ----
const terrainGain = terrSrc._out;
assert(terrainGain && terrainGain.gain.value > 0, 'grounded at speed: the terrain layer sounds');
setMovement('rover', 1, false); // same speed, but off the ground
await flush();
assert(terrainGain.gain.value === 0, 'airborne: the terrain layer is gated to silence');
const engineGain = [...connected]
  .filter((g) => g._dest === firstGain)
  .find((g) => g !== terrainGain);
assert(engineGain && engineGain.gain.value > 0, 'airborne: the engine keeps running');
assert(voiceCount() === 2, 'airborne: terrain silenced, not stopped (both voices stay on the bus)');
setMovement('rover', 1, true); // back on the ground
await flush();
assert(terrainGain.gain.value > 0, 'back on the ground: the terrain layer resumes');

// ---- the engine free-revs off the ground: at a mid speed the airborne pitch climbs above the
// grounded pitch (no wheel load) ----
setMovement('rover', 0.5, true);
await flush();
const fGround = saws[0].frequency.value;
setMovement('rover', 0.5, false);
await flush();
const fAir = saws[0].frequency.value;
assert(fAir > fGround, 'airborne: the engine free-revs (pitch climbs off the ground)');

// ---- a tyre-plant one-shot fires on the touchdown edge ----
const oscBeforeLand = allOscs.length;
setMovement('rover', 0.5, true); // airborne -> grounded
await flush();
assert(allOscs.length > oscBeforeLand, 'touchdown: a tyre-plant one-shot fires');

// returning to the vessel in space crossfades back to the vessel track
setMovement('vessel', 1);
await advance(2);
assert(voiceCount() === 1, 'returning to the vessel crossfades back to one drive');
assert(
  playOrder[playOrder.length - 1] === 'travel-vessel',
  'the restarted drive is the vessel track',
);

// ---- 12c. the starship (surface flight form) drive is a SAMPLE that revs its pitch with
// speed: gain swells AND playbackRate sweeps. switching from the vessel crossfades to it ----
setMovement('starship', 1); // flight at full speed
await advance(2);
assert(voiceCount() === 1, 'the starship drive is one voice');
assert(
  playOrder[playOrder.length - 1] === 'travel-starship',
  'the starship plays its own sample track',
);
const shipSrc = [...liveSources].find((s) =>
  String(s.buffer && s.buffer._file).includes('travel-starship'),
);
const shipRev = shipSrc ? shipSrc.playbackRate.calls.filter((c) => c[0] === 'target') : [];
assert(
  shipRev.length && shipRev[shipRev.length - 1][1] > 1,
  'the starship drive revs its pitch up with speed',
);

// ---- 13. no ship fades the drive out ----
setMovement(null, 0);
await advance(2);
assert(voiceCount() === 0, 'a scene with no ship fades the drive out');

// ---- 14. fadeOutBed: drop the active bed (the warp hand-off), then a scene starts fresh ----
onScene('flight');
await advance(1);
assert(voiceCount() === 1, 'a bed is playing before fadeOutBed');
fadeOutBed(0.5);
await advance(2); // the fade completes and the voice releases
assert(voiceCount() === 0, 'fadeOutBed drops the bed to no voices');
assert(timers.length === 0, 'fadeOutBed clears any rotation timer');
onScene('map');
await advance(1);
assert(
  voiceCount() === 1 && playOrder[playOrder.length - 1] === 'map-lonely',
  'onScene after fadeOutBed starts the new bed fresh',
);

// ---- 15. the booster thrust: setBoost raises one voice driven by boostHeat; release fades it ----
setMovement(null, 0);
await advance(1); // clear any drive so only the bed (if any) is on the bus
const vcPre = voiceCount();
const masterGainsPre = new Set([...connected].filter((g) => g._dest === firstGain));
setBoost(1);
await flush();
const boostGain = [...connected]
  .filter((g) => g._dest === firstGain)
  .find((g) => !masterGainsPre.has(g));
assert(voiceCount() === vcPre + 1, 'boosting raises one thrust voice on the bus');
assert(boostGain && boostGain.gain.value > 0, 'the booster thrust swells with boostHeat');
setBoost(0);
await advance(1); // boostHeat off -> the thrust fades + stops
assert(voiceCount() === vcPre, 'releasing the booster fades + stops the thrust');

// ---- 16. the mech landing: playMechLand fires a one-shot that self-disconnects ----
const vcMech = voiceCount();
playMechLand(20);
await flush();
assert(voiceCount() === vcMech + 1, 'a mech landing raises one one-shot voice');
await advance(1); // the thump + clank + crunch finish, then out disconnects
assert(voiceCount() === vcMech, 'the mech landing self-disconnects after the tail');

// ---- 17. the mech footstep: the lazy-loaded sample plays per stride, then self-disconnects ----
playMechStep(30); // first call kicks off the lazy sample load (silent this stride)
await advance(1); // let the sample finish loading
const vcStep = voiceCount();
playMechStep(30); // the sample is loaded now -> it plays
await flush();
assert(voiceCount() === vcStep + 1, 'a mech footstep plays the loaded sample');
await advance(1); // the sample ends, then out disconnects
assert(voiceCount() === vcStep, 'the mech footstep self-disconnects');

// ---- 18. the morph transform: a one-shot, single voice (a re-morph restarts it) ----
// resumeAmbience preloads the sample, so playMorph plays immediately -- no silent first call.
resumeAmbience();
await advance(1); // let the preload's fetch + decode settle
const vcMorph = voiceCount();
playMorph(); // plays the transform
await flush();
assert(voiceCount() === vcMorph + 1, 'a morph plays the transform sample');
playMorph(); // a re-morph mid-transform restarts the single voice rather than stacking
await advance(1); // the previous voice fades out + disconnects
assert(voiceCount() === vcMorph + 1, 'a re-morph restarts the single voice (no stacking)');

// ---- 19. combat audio (combatAudio.js): the anti-clash bus + voice manager ----
// resumeAmbience above already built the master; the enemy submix hangs off it.
{
  // (a) one enemy fire builds the bus + raises a single voice, panned by screen-X
  const o0 = allOscs.length,
    pz = allPanners.length;
  enemyHit(0.8, 1);
  await flush();
  assert(__debug().ready, 'combat: the bus builds on the first enemy fire');
  assert(allOscs.length === o0 + 1, 'combat: one enemy fire raises one voice');
  assert(allPanners.length === pz + 1, 'combat: the enemy voice is panned');
  assert(
    Math.abs(allPanners[allPanners.length - 1].pan.value - 0.8) < 1e-6,
    'combat: pan tracks screen-X',
  );

  // (b) COALESCE: eight identical same-frame deaths collapse to one voice
  for (let i = 0; i < 8; i++) enemyDeath(0);
  await flush();
  assert(__debug().active.death === 1, 'combat: 8 same-frame deaths coalesce to one voice');

  // (c) CAP + STEAL: deaths across many frames never exceed the type cap
  for (let i = 0; i < 10; i++) {
    enemyDeath(0);
    await flush();
  }
  assert(__debug().active.death <= 4, 'combat: death voices are capped (oldest stolen)');

  // (d) CULL: an off-screen fire (|pan| past the cull) raises no voice
  const o2 = allOscs.length;
  enemyHit(2.0, 1);
  await flush();
  assert(allOscs.length === o2, 'combat: an off-screen fire is culled');

  // (e) DUCK: a player action ramps the enemy bus down, then back up
  weaponSwing('melee', false);
  await flush();
  const ducked = (__debug().busGainCalls || []).some((c) => c[0] === 'ramp' && c[1] < 0.9 - 1e-6);
  assert(ducked, 'combat: a player action ducks the enemy bus');

  // (f) a player sound routes to the master directly (bypassing the enemy bus)
  const vc = voiceCount();
  playerHit();
  await flush();
  assert(voiceCount() === vc + 1, 'combat: a player sound bypasses the bus to the master');

  // (g) setCombatActive(false) tears down: ringing enemy voices are cut, pools cleared
  enemyHit(0);
  await flush();
  setCombatActive(false);
  assert(
    __debug().active.impact === 0 && __debug().active.death === 0,
    'combat: setCombatActive(false) clears ringing enemy voices',
  );

  // (h) the greatsword plasma hit routes through the bus on its own pool
  enemyHit(0, 1, 'plasma');
  await flush();
  assert(__debug().active.plasma >= 1, 'combat: a plasma (greatsword) hit gets its own voice');

  // (i) the heavybolt: slug + lob fire build (player path), bolt + blast hits get own pools
  weaponSwing('gun', false); // slug bolt shot
  weaponSwing('gun', true); // lob mortar launch
  enemyHit(0, 1, 'bolt');
  enemyHit(0.4, 1, 'blast');
  await flush();
  assert(
    __debug().active.bolt >= 1 && __debug().active.blast >= 1,
    'combat: heavybolt bolt + blast hits get their own voices',
  );

  // (j) the enemy voice: the slam wind-up builds on its own pool (death is exercised above)
  enemyAttack(0);
  await flush();
  assert(
    __debug().active.attack >= 1,
    'combat: the enemy attack (slam wind-up) gets its own voice',
  );

  // (k) the Lancer blaster: the charge wind-up + a fired round get their own pools
  enemyCharge(0);
  enemyFire(0.3);
  await flush();
  assert(
    __debug().active.charge >= 1 && __debug().active.fire >= 1,
    'combat: the blaster charge + fire get their own voices',
  );
}

// ---- 20. procedural music: the surface breathing layer builds + tears down ----
// Wired in Runtime.js onto surface scene swaps. The cycle opens with silence, plays a
// phrase (fade in / hold / fade out), waits a gap, and repeats until stopMusic.
startMusic();
assert(__musicState().on === true, 'music: startMusic arms the cycle');
await advance(2);
assert(__musicState().voices === 0, 'music: silent on arrival -- the cycle opens with a gap');
await advance(40); // past the max initial delay (gap*0.9 = 22.5s) so the first phrase fires
assert(__musicState().voices > 0, 'music: the first phrase plays (pad + sub + melody)');
startMusic(); // idempotent
assert(__musicState().on === true, 'music: a second startMusic while running is a no-op');
stopMusic();
assert(
  __musicState().on === false && __musicState().voices === 0,
  'music: stopMusic halts the cycle + clears the layer',
);
await advance(120);
assert(__musicState().voices === 0, 'music: no further phrase fires after stopMusic');

// variety: each surface visit rolls a planet (key + mode + progression); a resume keeps it
const KNOWN_MODES = ['Aeolian', 'Dorian', 'Phrygian', 'Lydian', 'Mixolydian'];
const rolled = __musicState().planet;
assert(
  rolled !== null && KNOWN_MODES.includes(rolled.modeName),
  'music: a visit rolled a planet with a known mode',
);
assert(
  Array.isArray(rolled.prog) && rolled.prog.length >= 1,
  'music: the planet has a chord progression',
);
startMusic(false); // a resume must keep the same planet, not re-roll
const resumed = __musicState().planet;
assert(
  resumed.modeName === rolled.modeName && resumed.prog === rolled.prog,
  'music: a resume (startMusic false) keeps the same planet',
);
await advance(200); // run several phrases
stopMusic();
assert(
  __musicState().planet.modeName === rolled.modeName,
  'music: the planet is stable across a run',
);

// ---- 21. UI audio: the procedural interface family builds its voices ----
// Each play* call synthesizes a short graph off the shared master (no pooling).
// allOscs is append-only, so the oscillator count per event is a stable check.
const {
  playUiTap,
  playUiConfirm,
  playUiCancel,
  playUiToggle,
  playUiError,
  playUiOpen,
  playUiClose,
} = await import('../../src/audio/uiAudio.js');

function oscDelta(fn) {
  const before = allOscs.length;
  fn();
  return allOscs.length - before;
}

assert(oscDelta(playUiTap) === 2, 'ui: tap builds a pip + a body thump');
assert(
  oscDelta(playUiConfirm) === 5,
  'ui: confirm builds two notes (pip + harmonic each) + a body',
);
assert(oscDelta(playUiCancel) === 5, 'ui: cancel builds two falling notes + a body');
assert(oscDelta(playUiToggle) === 2, 'ui: toggle builds a switch pip + a body');
assert(oscDelta(playUiError) === 3, 'ui: error builds two dissonant tones + a body');
assert(oscDelta(playUiOpen) === 2, 'ui: open builds a sweep + a body');
assert(oscDelta(playUiClose) === 2, 'ui: close builds a sweep + a body');

// ---- 22. combat music: the generative loop arms, plays, and tears down ----
// A lookahead scheduler (setTimeout, mocked) schedules steps onto the audio clock;
// advance() fires both. allOscs is append-only, so a growth check proves the loop ran.
const { startCombatMusic, stopCombatMusic, __combatMusicState, setCombatIntensity } =
  await import('../../src/audio/combatMusic.js');

assert(__combatMusicState().on === false, 'combat-music: idle before start');
const cmBefore = allOscs.length;
startCombatMusic();
assert(__combatMusicState().on === true, 'combat-music: startCombatMusic arms the loop');
assert(__combatMusicState().voices === 2, 'combat-music: the power-chord drone starts (2 voices)');
// variety: each fight rolls a tense mode + a progression; the intensity arc clamps to 0..1
const KNOWN_CM_MODES = ['Aeolian', 'Phrygian', 'Dorian', 'HarmMinor', 'PhrygDom'];
const cmFight = __combatMusicState().fight;
assert(
  cmFight !== null && KNOWN_CM_MODES.includes(cmFight.modeName),
  'combat-music: a fight rolled a tense mode',
);
assert(
  Array.isArray(cmFight.prog) && cmFight.prog.length >= 1,
  'combat-music: the fight has a progression',
);
setCombatIntensity(2);
assert(__combatMusicState().intensity === 1, 'combat-music: intensity clamps to 1');
setCombatIntensity(-1);
assert(__combatMusicState().intensity === 0, 'combat-music: intensity clamps to 0');
setCombatIntensity(0.6);
await advance(1); // the scheduler fires steps onto the clock
assert(
  allOscs.length - cmBefore > 8,
  'combat-music: the loop schedules its voices (kick/bass/stab + drone)',
);
await advance(6); // past two bars -> the drone walks to the next chord section
assert(__combatMusicState().fight.sectionIdx >= 1, 'combat-music: the progression walks sections');
startCombatMusic(); // idempotent
assert(__combatMusicState().voices === 2, 'combat-music: a second start while running is a no-op');
stopCombatMusic();
assert(__combatMusicState().on === false, 'combat-music: stopCombatMusic halts the loop');
await advance(1); // past the fade-out -> the drone is released
assert(__combatMusicState().voices === 0, 'combat-music: the drone is released after the fade');
const cmAfter = allOscs.length;
await advance(2);
assert(allOscs.length === cmAfter, 'combat-music: no further voices fire after stop');

// ---- 23. loot audio: glint pickup (combo climb) + rare core flourish ----
const { playLootGlint, playLootCore, __lootState } = await import('../../src/audio/lootAudio.js');

const lootBefore = allOscs.length;
playLootGlint();
assert(allOscs.length - lootBefore === 2, 'loot: a glint builds a pip + a sparkle');
assert(__lootState().combo === 0, 'loot: the first glint is at combo 0');
playLootGlint(); // same clock tick -> within COMBO_GAP -> climbs
assert(__lootState().combo === 1, 'loot: a rapid glint steps the combo up');
playLootGlint();
assert(__lootState().combo === 2, 'loot: the combo keeps climbing on rapid pickups');
await advance(1); // a pause longer than COMBO_GAP
playLootGlint();
assert(__lootState().combo === 0, 'loot: the combo resets after a pause');
const coreBefore = allOscs.length;
playLootCore();
assert(allOscs.length - coreBefore === 7, 'loot: the core builds a 3-note bell flourish + shimmer');

console.log(`\nambience: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
