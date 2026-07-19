// Audio-layer RNG.
//
// The audio layer must never draw from Math.random. It shares that stream with the
// gameplay sim, and audio draws happen at moments decided by the AUDIO CLOCK and by
// setTimeout, not by the frame. So the number of gameplay-stream values consumed
// between two ticks depends on wall time, and every subsequent gameplay draw shifts.
//
// That is not theoretical. It was traced 2026-07-19 while building the surface render
// golden: two runs of the SAME seeded tick differed by exactly one draw, at
// combatMusic's scheduleStep, because scheduler() loops until its lookahead passes
// _ctx.currentTime and rolls for stab density on each pass. The visible effect was a
// combat capture that would not reproduce. The real effect is that combat cannot be
// replayed from a seed while sound is playing.
//
// Seeded from Date.now() on purpose. Audio variety wants to differ run to run, and
// nothing about the mix needs to be reproducible — so this takes its seed from the
// clock rather than from Math.random, which keeps the gameplay stream untouched even
// at module load.
//
// Adding a Math.random() call under src/audio/ re-opens the coupling.
// test-harness/tests/audio-rng.test.mjs fails if one appears.

let _s = (Date.now() ^ 0x9e3779b9) >>> 0;

/** Uniform [0,1) from the audio layer's own stream. Drop-in for Math.random. */
export function arand() {
  _s = (_s + 0x6d2b79f5) | 0;
  let t = Math.imul(_s ^ (_s >>> 15), 1 | _s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Pin the stream. Tests only — nothing in the mix should need a fixed sequence. */
export function __seedAudioRng(n) {
  _s = n >>> 0;
}
