// ═══════════════════════════════════════════════════════════════════════
// The black-hole jump's audio SCHEDULE (Mac 2026-07-19: "be as detailed as
// possible with the audio"). Seven authored stems are scheduled against the
// tuning's own phase edges rather than baked into one cue -- so this pins the
// property that made that architecture worth having:
//
//  1. THE CUES LAND ON THE PICTURE. The collapse hit sits on the singularity,
//     the CRT snap sits exactly where the vertical dies, the flyback follows.
//  2. THE SCHEDULE FOLLOWS THE TUNING. Move a phase length and every later cue
//     moves with it -- a fixed blob would drift off its picture (it did, twice).
//  3. ARRIVAL IS ITS OWN SHEET, powering on before anything else sounds.
//  4. NO CUE IS EVER NEGATIVE, at any tuning, in either direction.
// ═══════════════════════════════════════════════════════════════════════
import { cueSheet, COLLAPSE_TUNING } from '../../src/space/warp/collapseTransition.js';

let passed = 0;
let failed = 0;
function assert(cond, name, detail = '') {
  if (cond) passed++;
  else {
    failed++;
    console.log(`  FAIL: ${name}${detail ? ' -- ' + detail : ''}`);
  }
}
const at = (sheet, id) => {
  const c = sheet.find((x) => x.id === id);
  return c ? c.at : null;
};

// ── 1. THE CUES LAND ON THE PICTURE ───────────────────────────────────────
{
  const T = COLLAPSE_TUNING;
  const drag = T.DRAG_S;
  const point = drag + T.POINT_S;
  const line = point + T.LINE_S;
  const sheet = cueSheet(T, 'in');

  assert(sheet.length >= 5, 'the inbound sheet carries every stem', `${sheet.length}`);
  assert(at(sheet, 'bh-approach') === 0, 'the bed starts with the picture');
  assert(at(sheet, 'bh-strain') > 0 && at(sheet, 'bh-strain') < drag, 'the strain sits inside the drag');
  // the hit is placed so its impact lands ON the singularity, not after it
  const hit = at(sheet, 'bh-horizon');
  assert(hit < drag && hit > drag - 0.5, 'the collapse hit is placed just before the point', `${hit} vs drag ${drag}`);
  assert(at(sheet, 'bh-crtsnap') === point, 'the CRT snap sits EXACTLY where the vertical dies');
  assert(
    at(sheet, 'bh-flyback') > point && at(sheet, 'bh-flyback') <= line,
    'the flyback follows the snap'
  );
}

// ── 2. THE SCHEDULE FOLLOWS THE TUNING ────────────────────────────────────
{
  const A = cueSheet({ ...COLLAPSE_TUNING, DRAG_S: 0.5 }, 'in');
  const B = cueSheet({ ...COLLAPSE_TUNING, DRAG_S: 2.0 }, 'in');
  assert(at(A, 'bh-crtsnap') < at(B, 'bh-crtsnap'), 'a longer drag pushes the snap later');
  assert(
    at(B, 'bh-crtsnap') - at(A, 'bh-crtsnap') === 1.5,
    'and it moves by exactly the drag delta -- the cue tracks its edge',
    `${at(B, 'bh-crtsnap') - at(A, 'bh-crtsnap')}`
  );
  const C = cueSheet({ ...COLLAPSE_TUNING, POINT_S: 1.0 }, 'in');
  assert(
    at(C, 'bh-crtsnap') > at(B, 'bh-crtsnap'),
    'a longer singularity hold pushes the snap later too'
  );
  assert(at(C, 'bh-horizon') === at(B, 'bh-horizon'), 'but never moves a cue that belongs to an earlier phase');
}

// ── 3. ARRIVAL IS ITS OWN SHEET ───────────────────────────────────────────
{
  const sheet = cueSheet(COLLAPSE_TUNING, 'out');
  assert(sheet.length >= 4, 'the arrival sheet exists', `${sheet.length}`);
  const power = at(sheet, 'bh-powerup');
  assert(power != null && power < 0.1, 'the set powers on first');
  for (const c of sheet) {
    if (c.id === 'bh-powerup') continue;
    assert(c.at >= power, `arrival cue ${c.id} follows the power-on`);
  }
  assert(
    sheet.some((c) => c.rev),
    'the unwinding uses a reversed stem (metal unbending)'
  );
  assert(!cueSheet(COLLAPSE_TUNING, 'in').some((c) => c.rev), 'the inbound sheet plays nothing reversed');
}

// ── 4. NO NEGATIVE OFFSETS AT ANY TUNING ──────────────────────────────────
{
  let bad = 0;
  const vals = [0, 0.05, 0.2, 1, 3];
  for (const d of vals)
    for (const p of vals)
      for (const l of vals)
        for (const dot of vals)
          for (const mode of ['in', 'out']) {
            const T = { ...COLLAPSE_TUNING, DRAG_S: d, POINT_S: p, LINE_S: l, DOT_S: dot };
            for (const c of cueSheet(T, mode)) if (!(c.at >= 0) || !isFinite(c.at)) bad++;
          }
  assert(bad === 0, 'no cue is ever negative or non-finite across 1250 tunings x 2 directions', `${bad}`);
}

console.log(`\ncollapse-audio: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
