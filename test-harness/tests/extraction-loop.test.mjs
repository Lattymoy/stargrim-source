// The extraction loop's ARITHMETIC. The renderer and the enemy AI are not testable
// headlessly, so this gates the parts that silently produce NaN or an unreachable
// state -- which is exactly what shipped and what the audit caught.
import { DEPOSIT_BAND } from '../../src/inventory/materials.js';
import { harness, stripCode } from '../lib/harness.mjs';

const t = harness('extraction-loop');
const ok = t.ok;

const YIELD_PER_WAVE = 3;
const wavesFor = (units) => Math.max(1, Math.min(5, Math.ceil(units / YIELD_PER_WAVE)));

ok('a seam always yields at least one wave', () => wavesFor(1) === 1 && wavesFor(0) === 1);
ok('waves never exceed five', () => wavesFor(9999) === 5);
ok('THE COUNT IS A NUMBER, never NaN', () => {
  for (const u of [0, 1, 3, 7, 18, 100]) {
    const w = wavesFor(u);
    if (!Number.isFinite(w)) return false;
  }
  return true;
});
ok('the wave counter starts at 0 so the first increment gives 1', () => {
  const ex = { wave: 0 };
  ex.wave += 1;
  return ex.wave === 1;
});
ok('THE RECALL BRANCH IS REACHABLE — this is the bug that shipped', () => {
  // wave/waves undefined made `wave >= waves` NaN>=undefined = false forever,
  // so RECALL was never offered and the seam could never be closed out.
  const ex = { wave: 0, waves: wavesFor(6) };
  let guard = 0;
  while (ex.wave < ex.waves && guard++ < 50) ex.wave += 1;
  return ex.wave === ex.waves && ex.wave >= ex.waves;
});
ok('every real deposit band produces a usable wave count', () =>
  Object.values(DEPOSIT_BAND).every(([lo, hi]) => {
    for (let u = lo; u <= hi; u++) {
      const w = wavesFor(u);
      if (!Number.isInteger(w) || w < 1 || w > 5) return false;
    }
    return true;
  }),
);
ok('the real bands exercise the whole 1..5 range', () => {
  const seen = new Set();
  for (const [lo, hi] of Object.values(DEPOSIT_BAND)) {
    for (let u = lo; u <= hi; u++) seen.add(wavesFor(u));
  }
  return [1, 2, 3, 4, 5].every((n) => seen.has(n));
});
ok('a seam cannot pay out more than it holds', () => {
  let units = 7,
    mined = 0,
    guard = 0;
  while (units > 0 && guard++ < 20) {
    const got = Math.min(YIELD_PER_WAVE, units);
    units -= got;
    mined += got;
  }
  return mined === 7 && units === 0;
});

// ── SOURCE-LEVEL CONTRACT (added by the 2026-07-21 audit) ───────────────────
// The block above tests the ARITHMETIC through its own `wavesFor`. That is a
// REIMPLEMENTATION: change the formula in surfaceWorld and every assertion up there
// stays green, because it is checking a copy. So the first thing below ties the copy to
// the real source, and the rest gate the shape of the code the arithmetic runs inside --
// values that cannot be reached headlessly because the renderer, the arena and the enemy
// AI are all browser-coupled. Every one was proven red against the exact defect it stops.
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rawWorld = readFileSync(join(root, 'src', 'space', 'surfaceWorld.js'), 'utf8');
const rawScene = readFileSync(join(root, 'src', 'space', 'surfaceScene.js'), 'utf8');
// strip comments: this file's own prose quotes the broken forms, and a gate that matches
// its own documentation is worthless
const strip = stripCode;
const world = strip(rawWorld);
// [[SurfaceView Arc]] V4: updateMorph's wave logic lives in surfaceDrive now;
// the state census reads both sides of the seam.
const drive = strip(readFileSync(new URL('../../src/space/surfaceDrive.js', import.meta.url), 'utf8'));
const scene = strip(rawScene);

/** The body of a named function, brace-balanced (arguments contain their own parens). */
function bodyOf(text, decl) {
  const i = text.indexOf(decl);
  if (i < 0) return null;
  const j = text.indexOf('{', i);
  if (j < 0) return null;
  let depth = 0;
  for (let k = j; k < text.length; k++) {
    if (text[k] === '{') depth++;
    else if (text[k] === '}' && --depth === 0) return text.slice(j, k + 1);
  }
  return null;
}

const place = bodyOf(world, 'export function placeExtractor()');
// The seal + spawn moved into commitExtractionWave when the COUNTDOWN was added:
// startExtractionWave now only spools the count, and the wave commits when it runs
// out. These assertions follow the code rather than the name.
const start = bodyOf(world, 'function commitExtractionWave()');

// the copy above must be the formula below, or none of it is testing the game
ok('wavesFor here IS the formula in placeExtractor', () => {
  const m = /\bwaves:\s*([^\n]+?),?\s*$/m.exec(place);
  if (!m) return false;
  // [[SurfaceView Arc]] V3.5 renamed the world's combat/frame state onto V; the law is unchanged, the spelling follows the code.
  const src = m[1].replace(/V\.depositNode\.units/g, 'units').replace(/\s+/g, '');
  return (
    src === 'Math.max(1,Math.min(5,Math.ceil(units/YIELD_PER_WAVE)))' ||
    src === 'Math.min(5,Math.max(1,Math.ceil(units/YIELD_PER_WAVE)))'
  );
});
ok('YIELD_PER_WAVE here IS the one in the world', () =>
  new RegExp(`YIELD_PER_WAVE = ${YIELD_PER_WAVE}\\b`).test(world),
);

// arena.wave is the wave's SIZE. The encounter path spawns sealed.wave enemies and
// divides the combat-music intensity by it; extraction had a literal 3 against a spawn
// count of 3 + wave*1.2, so from wave 2 the denominator was smaller than the count and
// the intensity ran backwards -- 0.2 at wave 2, against 0.5 at rest.
ok('the spawn count is computed before the arena', () => {
  const n = start.indexOf('const n =');
  const a = start.indexOf('arena = {');
  return n >= 0 && a >= 0 && n < a;
});
ok('arena.wave IS the spawn count, not a literal', () =>
  /arena = \{[\s\S]*?\bwave:\s*n\s*,[\s\S]*?\}/.test(start),
);
ok('the spawn loop runs to that same n', () => /for \(let i = 0; i < n; i\+\+\)/.test(start));

// The mast piston -- the one animated detail that says the machine is working -- was
// gated on a state nothing assigns, so it never moved for the machine's whole life.
ok('every extractor state the code uses is one the code sets', () => {
  const set = new Set();
  // scoped to the extractor: surfaceWorld has other things with a `state` field (wrecks
  // burn and settle), and a scan wide enough to catch those tests nothing about this loop
  for (const m of place.matchAll(/state:\s*'([a-z]+)'/g)) set.add(m[1]);
  for (const m of world.matchAll(/\b(?:E|extractor)\.state\s*=\s*'([a-z]+)'/g)) set.add(m[1]);
  for (const m of drive.matchAll(/\b(?:E|extractor)\.state\s*=\s*'([a-z]+)'/g)) set.add(m[1]);
  const used = new Set();
  for (const m of world.matchAll(/\b(?:E|extractor)\.state\s*[!=]==\s*'([a-z]+)'/g)) used.add(m[1]);
  for (const m of drive.matchAll(/\b(?:E|extractor)\.state\s*[!=]==\s*'([a-z]+)'/g)) used.add(m[1]);
  for (const m of scene.matchAll(/\bex\.state\s*[!=]==\s*'([a-z]+)'/g)) used.add(m[1]);
  return set.size >= 3 && [...used].every((s) => set.has(s));
});

// the exit exists in the scene and reads both counters
ok('extractorState reports both counters', () => {
  const b = bodyOf(world, 'export function extractorState()');
  // [[SurfaceView Arc]] V3.5 renamed the world's combat/frame state onto V; the law is unchanged, the spelling follows the code.
  return /wave:\s*V\.extractor\.wave/.test(b) && /waves:\s*V\.extractor\.waves/.test(b);
});

// Beat 7: recall LAUNCHES the machine, a mirror of the descent. It used to set
// `extractor = null` on the frame the finger lifted, so the arrival had a weight the
// departure never had.
ok('recall starts a launch rather than deleting the machine', () => {
  const b = bodyOf(world, 'export function recallExtractor()');
  return /state\s*=\s*'rising'/.test(b) && !/extractor\s*=\s*null/.test(b);
});
ok('the launch mirrors the descent and only then removes it', () => {
  const b = bodyOf(world, 'function stepExtractor(dt)');
  const fall = /E\.z = 1 - k \* k \* \(3 - 2 \* k\)/.test(b);
  const rise = /E\.z = k \* k \* \(3 - 2 \* k\)/.test(b);
  return fall && rise && /if \(k >= 1\) V\.extractor = null/.test(b);
});

// ── Bug fixes (Mac, 2026-07-22): flight gate, auto-morph-to-bot, walk-out recall ──

// Bug 1: the begin prompt and the begin action must both be GROUND-ONLY. You cannot arm a
// seam you are flying over. Both gate on !isFlying(), and isFlying is morphS>0.5 (ship axis).
ok('surfaceWorld exposes an isFlying predicate (ship axis)', () => {
  const b = bodyOf(world, 'function isFlying()');
  return !!b && /morphS\s*>\s*0\.5/.test(b);
});
// ── Walker-gated button activation (Mac, 2026-07-23: "I still wanted the begin
//    extraction. Just only prompt during walker form"). Supersedes both the
//    2026-07-22 any-ground-form + forceWalker design AND the brief walk-in
//    variant. ONE predicate -- surfaceWorld's isGroundedWalker -- feeds the
//    encounter seal (canFight), the prompt, the begin branch, and the icon
//    mode, so no surface can offer what another would refuse. ──
ok('isGroundedWalker is the one walker truth, and canFight IS it', () => {
  const b = bodyOf(world, 'function isGroundedWalker()');
  return (
    !!b &&
    /buggy\.form === 1/.test(b) &&
    /buggy\.morph > 0\.9/.test(b) &&
    /buggy\.morphS < 0\.1/.test(b) &&
    /!buggy\.air/.test(b) &&
    /const canFight = isGroundedWalker\(\);/.test(drive)
  );
});
ok('the ACTIVATE EXTRACTION prompt shows in the walker only', () => {
  return /inDepositZone\(\)\s*&&\s*isGroundedWalker\(\)[\s\S]{0,80}'ACTIVATE EXTRACTION'/.test(
    scene,
  );
});
ok('the begin branch is gated on the same predicate, and never morphs you', () => {
  return (
    /if \(inDepositZone\(\) && isGroundedWalker\(\)\) \{\s*placeExtractor\(\);/.test(scene) &&
    !/forceWalker\(\)\s*;\s*placeExtractor/.test(scene)
  );
});
ok('no walk-in trigger arms the seam from the drive step', () => {
  return !/inDepositZone/.test(drive) && !/placeExtractor/.test(drive);
});
ok('the between-wave button controls survive (push on / recall)', () => {
  return /state === 'between'[\s\S]{0,160}recallExtractor\(\)[\s\S]{0,80}nextExtractionWave\(\)/.test(
    scene,
  );
});

// Bug 2: beginning the encounter TRANSITIONS YOU TO THE BOT. The seal only fires in the
// grounded walker, so the begin path calls forceWalker (which pins form/morph to the walker
// and clears the ship axis) before placing the extractor.
ok('surfaceWorld exposes forceWalker that pins the walker form', () => {
  const b = bodyOf(world, 'function forceWalker()');
  return (
    !!b &&
    /form\s*=\s*1/.test(b) &&
    /morph\s*=\s*1/.test(b) &&
    /morphS\s*=\s*0/.test(b) &&
    /formS\s*=\s*0/.test(b)
  );
});
ok('the force-walker recipe lives in ONE place (the debug hook reuses it)', () => {
  // __forceWave must call forceWalker rather than re-inline form=1;morph=1;morphS=0
  const fw = bodyOf(world, "window['__forceWave'] = () =>");
  return !!fw && /forceWalker\(\)/.test(fw);
});

// Bug 3: between waves the wall is down, so walking clear of the deposit radius auto-recalls
// the machine (recall -> rising -> nulled), and the occupied seam's idle ring is suppressed
// while the extractor works it, so the ring goes with the event.
ok('walking out of the zone between waves auto-recalls', () => {
  const b = bodyOf(world, 'function stepExtractor(dt)');
  // in the 'between' branch, a distance-past-radius test calls recallExtractor()
  return /E\.state === 'between'[\s\S]{0,240}radius \* [A-Za-z.]*radius[\s\S]{0,120}recallExtractor\(\)/.test(
    b,
  );
});
ok('the occupied seam ring is suppressed while extracting', () => {
  // the deposit-ring loop skips the seam the extractor is on (keyed on depositNode.key)
  return /V\.extractor\s*&&\s*V\.depositNode\s*&&\s*D\.key === V\.depositNode\.key\s*\)\s*continue/.test(
    world,
  );
});

t.done();
