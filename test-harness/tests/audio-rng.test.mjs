// hollowness-exempt: reads the audio-rng-exempt marker, which lives in comments by design
// Audio RNG isolation gate. Run: node test-harness/tests/audio-rng.test.mjs
//
// The audio layer must not draw from Math.random. It shares that stream with the
// gameplay sim, and audio draws fire on the AUDIO CLOCK and on setTimeout rather than
// on the frame — so the count of gameplay values consumed between two ticks depends on
// wall time, and every later gameplay draw shifts.
//
// Traced 2026-07-19: two runs of the same seeded tick differed by exactly one draw, at
// combatMusic's scheduleStep, because scheduler() loops until its lookahead passes
// _ctx.currentTime and rolls for stab density each pass. Symptom was a combat capture
// that would not reproduce. The real cost was that combat could not replay from a seed
// while sound was playing.
//
// This gate exists because the fix is one careless line from being undone: any new
// Math.random() under src/audio/ re-opens it, and the failure is silent — nothing
// crashes, replays just quietly stop matching.
import { readdirSync, readFileSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, relative, sep } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(dirname(here));
const audioDir = join(root, 'src', 'audio');

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    if (process.env.VERBOSE) console.error(name, e);
  }
  if (r) pass++;
  else {
    fail++;
    console.log('FAIL:', name);
  }
}

const walk = (d, out = []) => {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (e.endsWith('.js')) out.push(p);
  }
  return out;
};

// SCOPE. This gate walked src/audio/ only, but the invariant is not about a
// directory -- it is about anything that schedules on the AUDIO clock, because those
// draws are what desynchronise the gameplay stream. src/starfarer/synth.js is a full
// synth layer (voiceBeam, voiceBolt, voiceMelee) living outside src/audio/, and it
// drew from Math.random while scheduling on c.currentTime: a live violation of this
// exact invariant that the gate could not see. It is dormant -- nothing imports it --
// so nothing was broken, but wiring it up would have silently broken seeded replay
// with this gate green.
//
// The walk now follows the invariant instead of the folder: every module that touches
// an AudioContext is in scope.
const AUDIO_CLOCK = /AudioContext|createOscillator|currentTime|OfflineAudioContext/;
const files = [
  ...walk(audioDir),
  ...walk(join(root, 'src')).filter(
    (f) => !f.includes(`${sep}audio${sep}`) && AUDIO_CLOCK.test(readFileSync(f, 'utf8')),
  ),
];
// strip comments before scanning: this file's own prose says "Math.random" repeatedly,
// and so does rng.js, which would make the gate fail on its own documentation
// Strip comments before scanning: this file's own prose says "Math.random" repeatedly,
// and so does rng.js, which would make the gate fail on its own documentation.
//
// Lines carrying `audio-rng-exempt` are dropped too. A module can do audio AND draw
// for something that is not audio -- warpTransition schedules on its own AudioContext
// but also jitters the camera on the FRAME, which carries none of the wall-time hazard.
// The marker has to be written next to the draw and says why, so an exemption is a
// visible decision rather than a silent gap.
const codeOf = (f) =>
  readFileSync(f, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .map((l, i, all) =>
      /audio-rng-exempt/.test(all.slice(Math.max(0, i - 5), i + 1).join('\n')) ? ' ' : l,
    )
    .join('\n')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

ok(
  'the audio directory is actually being scanned (the gate is not empty)',
  () => files.length >= 5,
);

ok('no Math.random in any module that schedules on the audio clock', () => {
  const bad = files
    .filter((f) => /Math\s*\.\s*random/.test(codeOf(f)))
    .map((f) => relative(root, f));
  if (bad.length) console.log('      draws from the gameplay stream:', bad.join(', '));
  return bad.length === 0;
});

ok('every audio module that randomises imports arand from rng.js', () => {
  const bad = files
    .filter((f) => !f.endsWith('rng.js'))
    .filter((f) => {
      const c = codeOf(f);
      return /\barand\s*\(/.test(c) && !/from\s+['"][^'"]*rng\.js['"]/.test(c);
    })
    .map((f) => relative(root, f));
  if (bad.length) console.log('      uses arand without importing it:', bad.join(', '));
  return bad.length === 0;
});

ok('arand is actually in use — the layer still randomises, it just owns its stream', () => {
  const users = files
    .filter((f) => !f.endsWith('rng.js'))
    .filter((f) => /\barand\s*\(/.test(codeOf(f)));
  return users.length >= 4;
});

ok('rng.js seeds from the clock, not from the gameplay stream', () => {
  const c = codeOf(join(audioDir, 'rng.js'));
  return /Date\s*\.\s*now\s*\(\)/.test(c) && !/Math\s*\.\s*random/.test(c);
});

const { arand, __seedAudioRng } = await import('../../src/audio/rng.js');
ok('arand stays within [0,1) across 10k draws', () => {
  for (let i = 0; i < 10000; i++) {
    const v = arand();
    if (!(v >= 0 && v < 1)) return false;
  }
  return true;
});
ok('arand is reproducible from a pinned seed', () => {
  __seedAudioRng(99);
  const a = [arand(), arand(), arand()];
  __seedAudioRng(99);
  const b = [arand(), arand(), arand()];
  return a.every((v, i) => v === b[i]);
});
ok('different seeds give different streams', () => {
  __seedAudioRng(1);
  const a = arand();
  __seedAudioRng(2);
  return arand() !== a;
});

console.log(`audio-rng: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
