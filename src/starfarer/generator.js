// ─────────────────────────────────────────────────────────────
// Starfarer generator (Stargrim)
//
// The character layer's logic: deterministic generation, the stat pipeline
// (getComputedStats), the mark-effect aggregation, the blood-mark permadeath
// spiral, and an idempotent sanitize. Adapted from vestige-gps
// core/survivorGenerator.js, stripped of its Phaser / CONFIG / equipment /
// appearance coupling. See docs/bible/03-Systems/Starfarers.md.
//
// Pure functions over the data tables in ./data.js. Generation is fully
// SEEDED + deterministic (same seed -> same starfarer). Death/injury rolls
// use Math.random by design — death is a live runtime event, not part of a
// starfarer's seeded identity (mirrors vestige).
// ─────────────────────────────────────────────────────────────

import { makeRng } from '../space/rng.js';
import { codename } from './codename.js';
import {
  LADDER,
  gradeValue,
  ROLL_WEIGHTS,
  tiltWeights,
  CREW_SPEED_PCT,
  CREW_WEAPON_CLASSES,
} from '../grade/ladder.js';
import { GRADES, DEFAULT_GRADE, GENDERS, PERSONALITIES } from './data.js';

// Avalanche-mix the seed before the LCG. A plain LCG's first output barely
// depends on the low seed bits, so without this, sequential identity seeds
// (recruit indices, run seeds) collapse onto a single starfarer per grade —
// the same weakness the ship-name generator had to fix. Single-value variant
// of the codebase's standard mix (kept local so this module depends only on
// the shared rng primitive, not on map internals).
function mixSeed(x) {
  x = (x ^ 0x5e1f) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

// Seeded RNG for a starfarer, mixed so neighbouring seeds diverge.
function makeStarfarerRng(seed) {
  return makeRng(mixSeed((seed | 0) >>> 0 || 1));
}

// ── THE CREW WEAPON (Grade System, 2026-07-24) ──
// Rolled at generation, never swappable: class from the three (equal thirds),
// the weapon's own grade rolled independently on the recruit weights. A SALTED
// side-stream, NOT the main starfarer rng -- adding a draw to a shared
// sequence displaces every roll after it, which would have made every existing
// seed a different person (the displacement lesson morphgen's stat block and
// the audio-rng audit both paid for). Exported so sanitize hydrates a legacy
// record to exactly what generate() would have rolled.
export function rollCrewWeapon(seed, gradePool = null, rollK = 0) {
  const rw = makeRng(mixSeed((((seed | 0) >>> 0) ^ 0x7ea91) >>> 0));
  const cls = CREW_WEAPON_CLASSES[(rw() * CREW_WEAPON_CLASSES.length) | 0];
  // Drawn unconditionally, then overridden (the house displacement rule): a
  // pooled roll must not shift the stream a full roll would have walked.
  // The S8 tilt reweights the MAPPING of the same single draw -- one rw()
  // either way, so k = 0 is byte-identical to the pre-tilt stream.
  const pairs = tiltWeights(
    LADDER.map((g) => [g, ROLL_WEIGHTS[g]]),
    rollK || 0,
  );
  let tot = 0;
  for (const p of pairs) tot += p[1];
  let v = rw() * tot;
  let grade = LADDER[0];
  for (const [g, w] of pairs) {
    v -= w;
    if (v <= 0) {
      grade = g;
      break;
    }
  }
  if (gradePool && gradePool.length) grade = gradePool[(rw() * gradePool.length) | 0];
  return { cls, grade };
}

// ── GENERATION ──

/**
 * Generate a deterministic starfarer from a seed.
 * @param {number} seed
 * @param {object} [options] - { gradePool?: string[] } to force a grade set
 *        (e.g. the curated starting picks, which are hand-placed not rolled).
 * @returns {object} a starfarer record (no equipment / appearance — deferred)
 */
export function generate(seed, options = {}) {
  const rng = makeStarfarerRng(seed);
  const r = () => rng();
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const ri = (a, b) => Math.floor(r() * (b - a + 1)) + a;

  // Grade — from a forced pool, or the weighted recruit roll, TILTED by
  // options.rollK (Grade Arc S8: the ENGINE + danger shift; 0 = the identity,
  // so every pre-S8 displacement pin stands byte-identical).
  let grade = null;
  const gradePool = options.gradePool || null;
  if (gradePool && gradePool.length) {
    grade = pick(gradePool);
  } else {
    // LADDER order (E first) -- GRADES declares S+ first for display, and the
    // tilt boosts by INDEX, so the pairs must climb the ladder or the shift
    // would run backwards (caught by the first live probe, S8).
    const pairs = tiltWeights(
      LADDER.map((g) => [g, GRADES[g].weight]),
      options.rollK || 0,
    );
    let tot = 0;
    for (const p of pairs) tot += p[1];
    const roll = r() * tot;
    let cum = 0;
    for (const [key, w] of pairs) {
      cum += w;
      if (roll < cum) {
        grade = key;
        break;
      }
    }
    if (!grade) grade = DEFAULT_GRADE; // numeric safety
  }
  const gradeDef = GRADES[grade];

  const name = codename(seed);

  // Gender (weighted).
  const gRoll = r() * 100;
  let gCum = 0;
  let gender = 'male';
  for (const g of GENDERS) {
    gCum += g.weight;
    if (gRoll < gCum) {
      gender = g.id;
      break;
    }
  }

  // Personality — flavor only since the marks retirement (Vestige Retirement
  // Arc S2). Its stat offsets are gone with the six-stat model.
  const personality = pick(PERSONALITIES);

  // ── RETIRED DRAWS, DELIBERATELY KEPT (the arc's displacement law) ────────
  // Marks are retired (Mac, 2026-07-24), but their draws came BEFORE the wage
  // and payEvery below, so removing them would slide the stream and rewrite
  // every seeded identity in every save. The DATA leaves; the DRAWS stay,
  // exactly as many as before, and their results are discarded.
  //   - randomStat personalities spiked one stat key: 1 draw when set.
  //   - born marks: 1 draw for the count, then 1 per mark.
  //   - the unique mark: 1 chance draw, plus 1 more only when it hits.
  // BORN_POOL_N is the retired table's size: the loop could never exhaust it
  // (max 6 marks against 10 entries), and the guard keeps that true forever.
  if (personality.randomStat) r();
  const [minMarks, maxMarks] = gradeDef.bornMarks;
  const markCount = ri(minMarks, maxMarks);
  const BORN_POOL_N = 10;
  for (let i = 0; i < markCount && i < BORN_POOL_N; i++) r();
  if (r() < gradeDef.uniqueChance) r();

  // Wage scales with grade across the 15..100 band. The ladder is S/A/B/C/D/E by
  // rarity (weights 3/12/22/35/20/8), so the band is walked in that order rather
  // than derived from `base`, whose spread (120..80) is a stat floor and would
  // compress the price range into the top third.
  // Seven rungs since 2026-07-24 (S+ joined the ladder): floors E 15 .. S+ 75.
  // S recalibrates 75 -> 65 -- the one seeded-price shift the new tier costs.
  const gi = Math.max(0, LADDER.indexOf(grade));
  const lo = 15 + (gi / (LADDER.length - 1)) * 60; // 15 -> 75 floor by grade
  const wage = Math.round((lo + r() * 25) / 5) * 5; // + spread, to the nearest 5
  const payEvery = ri(1, 4); // systems visited between payments

  const surv = {
    id: `sf_${(seed | 0) >>> 0}`,
    seed,
    name,
    grade,
    gender,
    alive: true,
    deployed: false,
    seat: null, // which ship seat they currently crew (assigned, not innate)
    personality: {
      id: personality.id,
      label: personality.label,
    },
    // ── THE THREE STATS (Grade System, 2026-07-24) ──
    // Proficiency and Hitpoints ARE the grade's integer value (E=1 .. S+=7);
    // Speed is the crew curve's percent of the cavern foot 112. Derived from
    // the grade, not rolled -- the grade is the identity. `hitpoints` is the
    // MAX stat; a run's live pool is runtime state, never stored here.
    prof: gradeValue(grade),
    hitpoints: gradeValue(grade),
    speedPct: CREW_SPEED_PCT[grade],
    weapon: rollCrewWeapon(seed, options.weaponGradePool || null, options.rollK || 0),
    // ── UPKEEP (Station Arc, Mac 2026-07-19) ──
    // Crew cost GLINT to keep. Miss their payment and they leave the vessel.
    // Two factors, because the same total cost feels different depending on its
    // cadence: a cheap-but-every-system hand is a steady drain you can plan around,
    // an expensive-but-every-fourth one is a lump sum you have to have SAVED.
    //   wageGlint  15..100, scaled by grade -- an S costs what an E does not
    //   payEvery   1..4, in SYSTEMS VISITED
    // Both are rolled here so they are part of the seeded record: the same seed is
    // the same person at the same price, wherever you meet them.
    wageGlint: wage,
    payEvery: payEvery,
    // Systems visited when they were last paid. The roster stamps this, not
    // generate() -- it is run state, not identity. null = never paid yet.
    lastPaidAt: null,
    // run/career counters (ported; harmless without consumers yet)
    missionsCompleted: 0,
    missionsFailed: 0,
    kills: 0,
    // recruitedAt is stamped by the roster at the recruitment moment (createRoster
    // / recruit), NOT here — generate() must stay purely seeded + deterministic.
    // deferred: equipment, appearance — see Starfarers.md (left behind in Piece 1)
  };
  return surv;
}

/** Mark a starfarer dead, recording death context. */
export function kill(survivor, deathContext) {
  if (!survivor) return;
  survivor.alive = false;
  survivor.deployed = false;
  // The dead vacate their post (audit 2026-07-24j). Harmless while it lasts --
  // every effect filters on `alive` -- but a corpse holding a seat is a lie any
  // future consumer would read as truth.
  survivor.seat = null;
  survivor.diedAt = Date.now();
  if (deathContext) {
    survivor.deathCause = deathContext.cause || 'unknown';
    survivor.deathBiome = deathContext.biome || null;
    survivor.deathReach = deathContext.reach || 0;
  }
}

// ── UI HELPERS ──

/** Deployment needs only a living record (the injury law owns the rest). */
export function isDeployable(survivor) {
  return !!(survivor && survivor.alive);
}

// ── SANITIZE / MIGRATE (idempotent — see harness) ──

/**
 * Normalize a starfarer record into a valid, current-shape object: fill missing
 * fields, coerce an unknown grade to DEFAULT_GRADE, drop unknown marks, ensure
 * the personality is valid, and guarantee a baseStats block over the six keys.
 * Idempotent: sanitize(sanitize(x)) deep-equals sanitize(x). Stress-tested.
 * @param {object} survivor
 * @returns {object} the same object, mutated to a valid shape
 */
export function sanitizeStarfarer(survivor) {
  if (!survivor || typeof survivor !== 'object') return survivor;

  // Grade
  if (!GRADES[survivor.grade]) survivor.grade = DEFAULT_GRADE;

  // ── THE THREE STATS + THE WEAPON (Grade System, 2026-07-24) ──
  // All derive from grade/seed, so a legacy record hydrates to exactly what a
  // fresh generate() carries -- stamped unconditionally, idempotent by
  // construction. `hitpoints` here is the MAX stat, never a live pool.
  survivor.prof = gradeValue(survivor.grade);
  survivor.hitpoints = gradeValue(survivor.grade);
  survivor.speedPct = CREW_SPEED_PCT[survivor.grade];
  const w = survivor.weapon;
  if (!w || !CREW_WEAPON_CLASSES.includes(w.cls) || !LADDER.includes(w.grade)) {
    survivor.weapon = rollCrewWeapon(survivor.seed | 0);
  }
  // The injury flag (Grade Arc S7): keep a valid { at } stamp, drop anything
  // corrupt -- a malformed injury must not become an unearned death sentence.
  if (survivor.injured && typeof survivor.injured.at !== 'number') delete survivor.injured;

  // Flags / identity
  if (typeof survivor.alive !== 'boolean') survivor.alive = true;
  if (typeof survivor.deployed !== 'boolean') survivor.deployed = false;
  if (!('seat' in survivor)) survivor.seat = null;
  if (survivor.seat === 'medbay') survivor.seat = 'workshop';
  // The MEDBAY -> WORKSHOP rename (Grade Arc S6) converted the module at the
  // load door but left a record's seat string pointing at the old name, so a
  // stationed hand silently lost their post -- and their Proficiency -- on
  // the next reconcile. The seat follows the rename here (audit 2026-07-24i).
  if (!survivor.id) survivor.id = `sf_${(survivor.seed | 0) >>> 0}`;

  // Personality — must be a known one. Flavor only since the marks retirement
  // (S2): its stat offsets went with the six-stat model.
  const valid = PERSONALITIES.find((p) => survivor.personality && p.id === survivor.personality.id);
  const per = valid || PERSONALITIES[0];
  survivor.personality = { id: per.id, label: per.label };

  // THE VESTIGE FIELDS ARE SHED, not nulled (Vestige Retirement Arc S1-S2):
  // the injury law replaced the blood-mark spiral and Mac retired marks with
  // the six-stat model, so a legacy record comes back CLEAN through this one
  // load door rather than carrying dead shapes forward forever.
  for (const dead of ['bloodMark', 'bloodMarksRecovered', 'marks', 'uniqueMark', 'baseStats']) {
    if (dead in survivor) delete survivor[dead];
  }

  // Counters
  for (const c of ['missionsCompleted', 'missionsFailed', 'kills']) {
    if (typeof survivor[c] !== 'number') survivor[c] = 0;
  }

  return survivor;
}
