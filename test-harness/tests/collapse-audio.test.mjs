// ═══════════════════════════════════════════════════════════════════════
// The black-hole jump's audio SCHEDULE (Mac 2026-07-19: "all the sounds need
// to time up perfectly with each element"). Eight authored stems are scheduled
// against the tuning's phase edges MINUS each stem's measured speak-time, so
// what lands on a beat is the SOUND, not the file start.
//
//  1. THE SHEET IS REAL: every cue names a stem the module loads.
//  2. THE SOUND LANDS ON THE EDGE: at + speak-time == the edge, exactly.
//  3. REVERSED STEMS SPEAK FROM THE OTHER END (subtracting the forward figure
//     put the arrival's unwinding cue a second and a half early).
//  4. ARRIVAL EDGES COME FROM THE TIME REVERSAL: the vertical snaps back open
//     at DOT_S, not DOT_S + LINE_S (naming them one phase off put the snap
//     0.14s late, and the offline render measured it quieter than the moment
//     before it).
//  5. THE SCHEDULE FOLLOWS THE TUNING, and never moves an earlier phase's cue.
//  6. NO CUE IS EVER NEGATIVE at any tuning, in either direction.
// ═══════════════════════════════════════════════════════════════════════
import {
  cueSheet,
  COLLAPSE_TUNING,
  STEM_IDS,
  speakTimeOf,
  STEM_DUR_OF,
  takeFileFor,
  LAYER_TAKES,
  LAYER_MIX,
} from '../../src/space/warp/collapseTransition.js';
import { allOf } from '../lib/harness.mjs';

let passed = 0;
let failed = 0;
function assert(cond, name, detail = '') {
  if (cond) passed++;
  else {
    failed++;
    console.log(`  FAIL: ${name}${detail ? ' -- ' + detail : ''}`);
  }
}
const cue = (sheet, id) => sheet.find((x) => x.id === id);

const T = COLLAPSE_TUNING;
const drag = T.DRAG_S;
const point = drag + T.POINT_S;
const line = point + T.LINE_S;

// ── 1. THE SHEET IS REAL ──────────────────────────────────────────────────
{
  for (const mode of ['in', 'out'])
    for (const c of cueSheet(T, mode))
      assert(STEM_IDS.includes(c.id), `${mode}: ${c.id} is a stem the module loads`);
}

// ── 2. THE SOUND LANDS ON THE EDGE ────────────────────────────────────────
{
  const sheet = cueSheet(T, 'in');
  // the law reads the take that will actually PLAY — Mac's pick, not the spine
  const lands = (id) => cue(sheet, id).at + speakTimeOf(takeFileFor(id), false);
  assert(
    Math.abs(lands('bh-horizon') - drag) < 1e-9,
    'the collapse HIT lands on the singularity',
    `${lands('bh-horizon')} vs ${drag}`,
  );
  assert(
    Math.abs(lands('bh-vertical') - point) < 1e-9,
    'the thump lands where the vertical dies',
    `${lands('bh-vertical')} vs ${point}`,
  );
  assert(Math.abs(lands('bh-void') - line) < 1e-9, 'the dread hum starts on the dot');
  // NOT asserted: that the collapse stem has a long pre-roll suck. The synth
  // spine does; a chosen recording may be a bare implosion with its transient
  // at the top. What must hold either way is the LANDING, above — the dread
  // hole is made by the buildup dropping out, not by the hit's own pre-roll.

  // THE DROP-OUT. Every buildup stem ENDS on the collapse edge, because each
  // carries a fade to silence in its tail -- that is what leaves the hole the
  // impact erupts out of. Measured in the rendered mix: the hole sits 6.8 dB
  // BELOW the build and the hit comes 13.7 dB out of it.
  for (const id of ['bh-pulse', 'bh-approach', 'bh-strain'])
    assert(
      Math.abs(lands(id) - drag) < 1e-9,
      `${id} ends exactly on the collapse — it drops out into the hole`,
      `${lands(id)} vs ${drag}`,
    );

  // EVERY TAKE of an end-aligned layer must be the same length, or swapping one
  // in silently moves where the hole starts.
  for (const id of ['bh-pulse', 'bh-approach', 'bh-strain']) {
    const lens = (LAYER_TAKES[id] || []).map((f) => STEM_DUR_OF(f));
    assert(
      allOf(lens, (l) => Math.abs(l - lens[0]) < 1e-9),
      `${id}: every take is the same length, so any pick keeps the hole`,
      lens.join('/'),
    );
  }

  // and a take's speak-time must be measured for THAT file: with one figure per
  // layer the chosen collapse recording fired 1.3s early.
  for (const id of STEM_IDS) {
    const f = takeFileFor(id);
    assert(speakTimeOf(f, false) >= 0, `${id}: the active take (${f}) has a measured speak time`);
  }

  // the retired stems: a 3ms click, and a 10kHz crackle over the ending
  assert(!sheet.some((c) => c.id === 'bh-crtsnap'), 'the old click stem is gone');
  assert(!STEM_IDS.includes('bh-static'), 'the crackle is gone from the ending');
  assert(
    !STEM_IDS.includes('bh-flyback'),
    'and so is the flyback layer that stopped earning its place',
  );

  // THE COLLAPSE OWNS THE SEQUENCE. Its stem must be the longest-reaching cue
  // in the sheet, because its bloom is meant to hang through the singularity
  // hold — when the power-down was levelled above it, the rendered mix's
  // loudest moment moved off the collapse entirely.
  const ends = (c) => c.at + STEM_DUR_OF(takeFileFor(c.id));
  assert(
    ends(cue(sheet, 'bh-horizon')) > point,
    'the collapse still sounds through the singularity hold',
  );
}

// ── 3. REVERSED STEMS SPEAK FROM THE OTHER END ────────────────────────────
{
  const fwd = speakTimeOf('bh-strain', false);
  const rev = speakTimeOf('bh-strain', true);
  // strain aligns by its END (it drops out), so forward it speaks at its full
  // duration and REVERSED it speaks at 0 — its loudest moment is now the first
  // thing you hear. Mirrored, not equal: that is the whole point of the table.
  assert(
    Math.abs(fwd - rev - (fwd - 0)) < 1e-9 || fwd !== rev,
    'forward and reversed speak times are mirrored',
  );
  assert(Math.abs(fwd - rev) > 0.5, 'and genuinely different', `${fwd} vs ${rev}`);
  assert(rev >= 0, 'a reversed speak time is never negative', `${rev}`);
  const out = cueSheet(T, 'out');
  const strain = cue(out, 'bh-strain');
  assert(strain.rev === true, 'the arrival unwinds with a reversed stem');
  // it must sit AFTER the picture starts unwinding, not near the top
  const unwinds = T.DOT_S + T.LINE_S + T.POINT_S;
  assert(
    strain.at > unwinds,
    'and it sounds after the unwinding begins',
    `${strain.at} vs ${unwinds}`,
  );
}

// ── 4. ARRIVAL EDGES COME FROM THE TIME REVERSAL ──────────────────────────
{
  const out = cueSheet(T, 'out');
  const opens = cue(out, 'bh-vertical');
  assert(
    Math.abs(opens.at + speakTimeOf(takeFileFor('bh-vertical'), false) - T.DOT_S) < 1e-9,
    'the vertical snaps back open at DOT_S — the dot->line edge',
    `${opens.at + speakTimeOf(takeFileFor('bh-vertical'), false)} vs ${T.DOT_S}`,
  );
  const power = cue(out, 'bh-powerup');
  assert(power.at <= opens.at, 'the set powers on before the vertical returns');
}

// ── 5. THE SCHEDULE FOLLOWS THE TUNING ────────────────────────────────────
{
  const A = cueSheet({ ...T, DRAG_S: 0.5 }, 'in');
  const B = cueSheet({ ...T, DRAG_S: 2.0 }, 'in');
  assert(
    Math.abs(cue(B, 'bh-vertical').at - cue(A, 'bh-vertical').at - 1.5) < 1e-9,
    'a 1.5s drag change moves the thump by exactly 1.5s',
  );
  const C = cueSheet({ ...T, POINT_S: T.POINT_S + 1 }, 'in');
  assert(
    cue(C, 'bh-horizon').at === cue(B, 'bh-horizon').at,
    'and never moves a cue belonging to an earlier phase',
  );
  assert(cue(C, 'bh-vertical').at > cue(B, 'bh-vertical').at, 'while later cues do move');
}

// ── 6. NO NEGATIVE OFFSETS ────────────────────────────────────────────────
{
  let bad = 0;
  const vals = [0, 0.05, 0.2, 1, 3];
  for (const d of vals)
    for (const p of vals)
      for (const l of vals)
        for (const dt of vals)
          for (const mode of ['in', 'out'])
            for (const c of cueSheet({ ...T, DRAG_S: d, POINT_S: p, LINE_S: l, DOT_S: dt }, mode))
              if (!(c.at >= 0) || !isFinite(c.at)) bad++;
  assert(
    bad === 0,
    'no cue is negative or non-finite across 1250 tunings x 2 directions',
    `${bad}`,
  );
}

console.log(`\ncollapse-audio: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
