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
import {
  STAT_KEYS,
  GRADES,
  DEFAULT_GRADE,
  GENDERS,
  PERSONALITIES,
  MARKS_BORN,
  MARKS_UNIQUE,
  MARKS_BLOOD,
  MARK_CAP,
} from './data.js';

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

// Zeroed stat block over the six keys.
function zeroStats() {
  const s = {};
  for (const k of STAT_KEYS) s[k] = 0;
  return s;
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

  // Personality + its stat offsets. randomStat personalities spike one key.
  const personality = pick(PERSONALITIES);
  const personalityStats = { ...personality.stats };
  if (personality.randomStat) {
    const key = STAT_KEYS[Math.floor(r() * STAT_KEYS.length)];
    personalityStats[key] = (personalityStats[key] || 0) + personality.randomStat;
  }

  // Born marks — count by grade, no duplicates, drawn from the born pool.
  const marks = [];
  const usedMarkIds = new Set();
  const [minMarks, maxMarks] = gradeDef.bornMarks;
  const markCount = ri(minMarks, maxMarks);
  const bornPool = Object.entries(MARKS_BORN);
  for (let i = 0; i < markCount; i++) {
    const avail = bornPool.filter(([id]) => !usedMarkIds.has(id));
    if (!avail.length) break;
    const e = avail[Math.floor(r() * avail.length)];
    usedMarkIds.add(e[0]);
    marks.push({ id: e[0], ...e[1], origin: 'born' });
  }

  // Unique mark — rare roll by grade chance, one max.
  let uniqueMark = null;
  if (r() < gradeDef.uniqueChance) {
    const up = Object.entries(MARKS_UNIQUE);
    const e = up[Math.floor(r() * up.length)];
    uniqueMark = { id: e[0], ...e[1], origin: 'unique' };
  }

  // baseStats = grade base + personality offset (pre-marks snapshot, for UI).
  // The live values come from getComputedStats, which re-derives + adds marks.
  const baseStats = zeroStats();
  for (const k of STAT_KEYS) baseStats[k] = gradeDef.base + (personalityStats[k] || 0);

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
      stats: personalityStats,
      randomStat: personality.randomStat || null,
    },
    marks,
    uniqueMark,
    bloodMark: null,
    baseStats,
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
    bloodMarksRecovered: 0,
    // recruitedAt is stamped by the roster at the recruitment moment (createRoster
    // / recruit), NOT here — generate() must stay purely seeded + deterministic.
    // deferred: equipment, appearance — see Starfarers.md (left behind in Piece 1)
  };
  return surv;
}

// ── STAT PIPELINE ──

// Sum a set of effects into a stat-delta accumulator (six keys only).
function addEffects(acc, effects) {
  if (!effects) return;
  for (const k of STAT_KEYS) {
    if (typeof effects[k] === 'number') acc[k] += effects[k];
  }
}

/**
 * Aggregate stat deltas from all marks (born + unique + blood). A blood mark
 * disables one existing mark (its disabledMarkId), so that mark's effects drop.
 * @returns {object} stat-delta block over the six keys
 */
export function getMarkEffects(survivor) {
  const acc = zeroStats();
  if (!survivor) return acc;
  const disId = survivor.bloodMark ? survivor.bloodMark.disabledMarkId : null;
  if (Array.isArray(survivor.marks)) {
    for (const m of survivor.marks) {
      if (!m || m.id === disId) continue;
      addEffects(acc, m.effects);
    }
  }
  if (survivor.uniqueMark && survivor.uniqueMark.id !== disId)
    addEffects(acc, survivor.uniqueMark.effects);
  if (survivor.bloodMark && survivor.bloodMark.effects) addEffects(acc, survivor.bloodMark.effects);
  return acc;
}

/**
 * Aggregate flag-based modifiers from all marks (lootFind, backpackBonus,
 * inventoryPersist, squadAll, ...). Forward-proofed: returns the union of
 * whatever flags the active marks carry. Consumers read what they understand.
 * @returns {object}
 */
export function getMarkFlags(survivor) {
  const result = { lootFind: 0, backpackBonus: 0, movementTickPenalty: 0 };
  if (!survivor) return result;
  const disId = survivor.bloodMark ? survivor.bloodMark.disabledMarkId : null;
  const all = [...(survivor.marks || [])];
  if (survivor.uniqueMark) all.push(survivor.uniqueMark);
  if (survivor.bloodMark) all.push(survivor.bloodMark);
  for (const m of all) {
    if (!m || !m.flags || m.id === disId) continue;
    for (const [k, v] of Object.entries(m.flags)) {
      if (typeof v === 'number') result[k] = (result[k] || 0) + v;
      else result[k] = v; // structured flags (e.g. inventoryPersist) pass through
    }
  }
  return result;
}

/**
 * The full computed stat block: grade base + personality offset + mark effects,
 * over the six keys. The single source of truth consumed by the survival sim,
 * ship stations, and UI. Re-derived each call (marks change over a life).
 * @returns {object} { hlth, tol, pilot, gun, eng, way }
 */
export function getComputedStats(survivor) {
  const out = zeroStats();
  if (!survivor) {
    for (const k of STAT_KEYS) out[k] = GRADES[DEFAULT_GRADE].base;
    return out;
  }
  const gd = GRADES[survivor.grade] || GRADES[DEFAULT_GRADE];
  const ps = (survivor.personality && survivor.personality.stats) || {};
  const fx = getMarkEffects(survivor);
  for (const k of STAT_KEYS) out[k] = gd.base + (ps[k] || 0) + fx[k];
  return out;
}

// ── SQUAD (data-only while solo) ──

/**
 * Sum squad-wide auras (Leader's squadAll) across all living starfarers.
 * The method exists + is correct, but has NO consumer while the game is solo
 * (one deployed at a time) — exactly as vestige left it NOT WIRED. It lights
 * up when "take them along" expands to a crewed party.
 */
export function getSquadBonuses(saveData) {
  const result = zeroStats();
  if (!saveData || !Array.isArray(saveData.starfarers)) return result;
  for (const s of saveData.starfarers) {
    if (!s || !s.alive) continue;
    const disId = s.bloodMark ? s.bloodMark.disabledMarkId : null;
    const all = [...(s.marks || [])];
    if (s.uniqueMark) all.push(s.uniqueMark);
    for (const m of all) {
      if (!m || !m.flags || m.id === disId) continue;
      if (typeof m.flags.squadAll === 'number') {
        for (const k of STAT_KEYS) result[k] += m.flags.squadAll;
      }
    }
  }
  return result;
}

// ── MARK HELPERS ──

export function isAtCap(survivor) {
  return (survivor.marks || []).length >= MARK_CAP;
}
function hasMark(survivor, markId) {
  return (survivor.marks || []).some((m) => m.id === markId);
}
/** Add an acquired mark (respects cap + no-dupes). Returns true if added. */
export function addMark(survivor, mark) {
  if (!survivor) return false;
  if (!survivor.marks) survivor.marks = [];
  if (isAtCap(survivor) || hasMark(survivor, mark.id)) return false;
  survivor.marks.push(mark);
  return true;
}

// ── DEATH / INJURY (runtime rolls — Math.random by design) ──

/**
 * Apply a blood mark. It disables one random existing born mark (or the unique
 * mark if no born marks), tanking the starfarer further. Single slot.
 */
export function applyBloodMark(survivor, type, bodyPart) {
  if (!survivor || !survivor.alive) return null;
  const def = MARKS_BLOOD[type];
  if (!def) return null;
  if (def.parts.length > 0 && !def.parts.includes(bodyPart)) return null;
  let disabledMarkId = null;
  const born = (survivor.marks || []).filter((m) => m.origin === 'born');
  if (born.length > 0) disabledMarkId = born[Math.floor(Math.random() * born.length)].id;
  else if (survivor.uniqueMark) disabledMarkId = survivor.uniqueMark.id;
  survivor.bloodMark = {
    type,
    bodyPart,
    ...def,
    disabledMarkId,
    appliedAt: Date.now(),
    recoveredAt: null,
  };
  return survivor.bloodMark;
}

/**
 * Roll a blood mark on death. Returns 'permadeath' (killed), 'blood_mark'
 * (saved with an injury), or null on error. Already carrying a blood mark =
 * permadeath. Otherwise the tier is HLTH-gated — the permadeath spiral.
 */
export function rollDeathBloodMark(survivor) {
  if (!survivor || !survivor.alive) return null;
  if (survivor.bloodMark) return 'permadeath'; // the void doesn't forgive twice

  const hlth = getComputedStats(survivor).hlth || 0;
  const roll = Math.random();
  let type;
  if (hlth >= 100) {
    type = roll < 0.9 ? 'sprained' : 'broken';
  } else if (hlth >= 70) {
    type = roll < 0.6 ? 'sprained' : roll < 0.9 ? 'broken' : 'amputated';
  } else if (hlth >= 40) {
    if (roll < 0.3) type = 'sprained';
    else if (roll < 0.6) type = 'broken';
    else if (roll < 0.9) type = 'amputated';
    else return 'permadeath';
  } else {
    if (roll < 0.1) type = 'sprained';
    else if (roll < 0.3) type = 'broken';
    else if (roll < 0.6) type = 'amputated';
    else return 'permadeath';
  }

  const def = MARKS_BLOOD[type];
  if (!def) return 'permadeath';
  const bodyPart =
    def.parts.length > 0 ? def.parts[Math.floor(Math.random() * def.parts.length)] : null;
  applyBloodMark(survivor, type, bodyPart);
  return 'blood_mark';
}

/**
 * Lighter blood mark for a low-HP return from an expedition (not a death).
 * Only sprained/broken, no amputated, no permadeath. hpRatio in (0, 0.25).
 */
export function rollLowHPBloodMark(survivor, hpRatio) {
  if (!survivor || !survivor.alive || survivor.bloodMark) return null;
  if (hpRatio >= 0.25 || hpRatio <= 0) return null;
  const roll = Math.random();
  const type = hpRatio < 0.1 && roll < 0.4 ? 'broken' : 'sprained';
  const def = MARKS_BLOOD[type];
  if (!def) return null;
  const bodyPart =
    def.parts.length > 0 ? def.parts[Math.floor(Math.random() * def.parts.length)] : null;
  return applyBloodMark(survivor, type, bodyPart);
}

/** Clear a blood mark with the right consumable (in the safehouse/ship). */
export function clearBloodMarkWithConsumable(survivor, consumableId) {
  if (!survivor || !survivor.bloodMark) return false;
  const bm = survivor.bloodMark;
  if (!bm.recovery || !bm.recovery.consumable) return false; // amputated = permanent
  if (consumableId !== bm.recovery.consumable) return false;
  survivor.bloodMarksRecovered = (survivor.bloodMarksRecovered || 0) + 1;
  survivor.bloodMark = null;
  return true;
}

/** Mark a starfarer dead, recording death context. */
export function kill(survivor, deathContext) {
  if (!survivor) return;
  survivor.alive = false;
  survivor.deployed = false;
  survivor.diedAt = Date.now();
  if (deathContext) {
    survivor.deathCause = deathContext.cause || 'unknown';
    survivor.deathBiome = deathContext.biome || null;
    survivor.deathReach = deathContext.reach || 0;
  }
}

// ── UI HELPERS ──

export function getBloodMarkLabel(survivor) {
  if (!survivor || !survivor.bloodMark) return null;
  const bm = survivor.bloodMark;
  const partLabel = bm.bodyPart ? bm.bodyPart.replace(/_/g, ' ') : '';
  return `${bm.name} ${partLabel}`.trim();
}

export function getBloodMarkRecoveryStatus(survivor) {
  if (!survivor || !survivor.bloodMark) return null;
  const bm = survivor.bloodMark;
  if (!bm.recovery) return 'Permanent';
  const names = { medpack: 'MEDPACK' };
  const name = names[bm.recovery.consumable] || bm.recovery.consumable || '?';
  return `Requires ${name}`;
}

// ── ROSTER ──

/** Blood marks never block deployment — they apply stat penalties instead. */
export function isDeployable(survivor) {
  return !!(survivor && survivor.alive);
}

/** The currently deployed (active) living starfarer, or the first living one. */
export function getDeployedSurvivor(saveData) {
  const list = (saveData && saveData.starfarers) || [];
  return list.find((s) => s && s.deployed && s.alive) || list.find((s) => s && s.alive) || null;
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
  const gd = GRADES[survivor.grade];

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
  if (!survivor.id) survivor.id = `sf_${(survivor.seed | 0) >>> 0}`;

  // Personality — must be a known one; keep its offsets but drop stale keys.
  const valid = PERSONALITIES.find((p) => survivor.personality && p.id === survivor.personality.id);
  if (!valid) {
    survivor.personality = {
      id: PERSONALITIES[0].id,
      label: PERSONALITIES[0].label,
      stats: { ...PERSONALITIES[0].stats },
      randomStat: PERSONALITIES[0].randomStat || null,
    };
  } else {
    const cleanStats = {};
    const src = survivor.personality.stats || {};
    for (const k of STAT_KEYS) {
      if (typeof src[k] === 'number') cleanStats[k] = src[k];
    }
    survivor.personality = {
      id: valid.id,
      label: valid.label,
      stats: cleanStats,
      randomStat: survivor.personality.randomStat || valid.randomStat || null,
    };
  }

  // Marks — drop any unknown id, dedupe (keep first), cap at MARK_CAP, and
  // re-stamp canonical fields from the table. Enforces the same invariants
  // generate() + addMark() guarantee, so a corrupted save can't double-count a
  // mark's effect or exceed the cap.
  if (!Array.isArray(survivor.marks)) survivor.marks = [];
  const seenMarks = new Set();
  survivor.marks = survivor.marks
    .filter((m) => {
      if (!m || !MARKS_BORN[m.id] || seenMarks.has(m.id)) return false;
      seenMarks.add(m.id);
      return true;
    })
    .slice(0, MARK_CAP)
    .map((m) => ({ id: m.id, ...MARKS_BORN[m.id], origin: 'born' }));

  // Unique mark — keep only if valid.
  if (survivor.uniqueMark) {
    if (MARKS_UNIQUE[survivor.uniqueMark.id]) {
      survivor.uniqueMark = {
        id: survivor.uniqueMark.id,
        ...MARKS_UNIQUE[survivor.uniqueMark.id],
        origin: 'unique',
      };
    } else {
      survivor.uniqueMark = null;
    }
  } else {
    survivor.uniqueMark = null;
  }

  // Blood mark — keep only if valid; re-derive its disabledMarkId target only
  // if it points at a mark the starfarer no longer has (else preserve it).
  if (survivor.bloodMark) {
    const bm = survivor.bloodMark;
    if (MARKS_BLOOD[bm.type]) {
      const def = MARKS_BLOOD[bm.type];
      const part =
        def.parts.length === 0 || def.parts.includes(bm.bodyPart)
          ? bm.bodyPart
          : def.parts[0] || null;
      let disabledMarkId = bm.disabledMarkId;
      const stillHas =
        (survivor.marks || []).some((m) => m.id === disabledMarkId) ||
        (survivor.uniqueMark && survivor.uniqueMark.id === disabledMarkId);
      if (disabledMarkId && !stillHas) disabledMarkId = null;
      survivor.bloodMark = {
        type: bm.type,
        bodyPart: part,
        ...def,
        disabledMarkId,
        appliedAt: bm.appliedAt || Date.now(),
        recoveredAt: bm.recoveredAt || null,
      };
    } else {
      survivor.bloodMark = null;
    }
  } else {
    survivor.bloodMark = null;
  }

  // baseStats — always a full six-key block from grade + personality.
  const ps = survivor.personality.stats || {};
  const base = {};
  for (const k of STAT_KEYS) base[k] = gd.base + (ps[k] || 0);
  survivor.baseStats = base;

  // Counters
  for (const c of ['missionsCompleted', 'missionsFailed', 'kills', 'bloodMarksRecovered']) {
    if (typeof survivor[c] !== 'number') survivor[c] = 0;
  }

  return survivor;
}
