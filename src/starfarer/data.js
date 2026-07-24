// ─────────────────────────────────────────────────────────────
// Starfarer data tables (Stargrim)
//
// The character layer's static data: stat keys, grades, personalities,
// marks, and blood marks. Adapted from the vestige-gps survivor system
// (core/survivorGenerator.js) and reshaped for Stargrim's six-stat,
// ship-crewed, exposure-survival model. See docs/bible/03-Systems/Starfarers.md.
//
// Pure data only — no RNG, no generation logic (that lives in generator.js),
// no Phaser / CONFIG / equipment coupling (deliberately left behind).
//
// The GRADE ROLL WEIGHTS are LOCKED (sourced from src/grade/ladder.js,
// 2026-07-24) and the seven-tier ladder is law. The REST of the numbers here
// (grade base stats, personality offsets, mark magnitudes, blood-mark
// brackets) are LEGACY of the superseded six-stat model -- kept functioning
// until the mark re-fit, not to be treated as live design.
// ─────────────────────────────────────────────────────────────

import { ROLL_WEIGHTS } from '../grade/ladder.js';

// ── GRADES ──
// Roll weights are SOURCED from src/grade/ladder.js (C gave a point to S+,
// 2026-07-24) — the table here carries presentation + legacy fields only.
// Set the base value (applied to ALL six stats, vestige-faithful: one base per
// grade), the born-mark count range, and the unique-mark chance. The weighted
// roll is the RECRUIT spread; a starting starfarer is hand-placed, not rolled.
//
// OPEN (Starfarers.md): whether all six share one base per grade (as below) or
// split universal-vs-aptitude bases. Kept faithful-single for the port; the
// aptitude spread is a tuning-pass question, not a port decision.
export const GRADES = {
  // S+ (Grade System, 2026-07-24): the seventh tier. `base` feeds only the
  // LEGACY six-stat pipeline (superseded display model); bornMarks/uniqueChance
  // mirror S until the mark re-fit. Weight comes from the ladder, the single
  // source of truth for the roll table.
  'S+': {
    label: 'S+',
    color: 0xffcc66,
    textColor: '#ffcc66',
    weight: ROLL_WEIGHTS['S+'],
    base: 130,
    bornMarks: [5, 6],
    uniqueChance: 0.1,
  },
  S: {
    label: 'S',
    color: 0xbb88dd,
    textColor: '#bb88dd',
    weight: ROLL_WEIGHTS['S'],
    base: 120,
    bornMarks: [5, 6],
    uniqueChance: 0.1,
  },
  A: {
    label: 'A',
    color: 0xdd8888,
    textColor: '#dd8888',
    weight: ROLL_WEIGHTS['A'],
    base: 110,
    bornMarks: [4, 5],
    uniqueChance: 0.08,
  },
  B: {
    label: 'B',
    color: 0xddcc88,
    textColor: '#ddcc88',
    weight: ROLL_WEIGHTS['B'],
    base: 105,
    bornMarks: [3, 4],
    uniqueChance: 0.06,
  },
  C: {
    label: 'C',
    color: 0x88bbee,
    textColor: '#88bbee',
    weight: ROLL_WEIGHTS['C'],
    base: 100,
    bornMarks: [2, 3],
    uniqueChance: 0.04,
  },
  D: {
    label: 'D',
    color: 0x88cc88,
    textColor: '#88cc88',
    weight: ROLL_WEIGHTS['D'],
    base: 90,
    bornMarks: [1, 2],
    uniqueChance: 0.02,
  },
  E: {
    label: 'E',
    color: 0xaaaaaa,
    textColor: '#aaaaaa',
    weight: ROLL_WEIGHTS['E'],
    base: 80,
    bornMarks: [1, 1],
    uniqueChance: 0.01,
  },
};

// Default grade when an unknown/missing grade is encountered (sanitize/migrate).
export const DEFAULT_GRADE = 'C';

export const GENDERS = [
  { id: 'male', label: 'Male', weight: 40 },
  { id: 'female', label: 'Female', weight: 40 },
  { id: 'unknown', label: 'Unknown', weight: 20 },
];

// ── PERSONALITIES (10) ──
// Rolled at generation, fixed for life. Offsets the stat block; carries quips
// (the future crew barks). The 4-stat vestige offsets are repointed onto the six
// keys, preserving each personality's CHARACTER and NET total:
//   - analytical : the competent technician  -> +5 to all four aptitudes (net +20)
//   - zealous    : unpredictable intensity    -> randomStat +10 over the six
//   - antisocial : the lone navigator (stealth->wayfaring) -> +10 WAY (net +10)
//   - modest     : quiet reliability          -> +5 HLTH, +5 ENG (net +10)
//   - greedy     : grabs hard, careless of self-> +10 GUN, +5 PILOT, -10 TOL (net +5)
//   - adaptable  : flexible                    -> randomStat +5 over the six
//   - generous   : gives away own edge         -> +10 HLTH, -5 GUN, -5 PILOT (net 0)
//   - impulsive   : acts before looking        -> +5 HLTH, -5 WAY (net 0)
//   - clumsy     : fumbles the hands-on work   -> -10 ENG (net -10)
//   - unreliable  : flaky at every job         -> -5 to all four aptitudes (net -20)
// `randomStat` personalities boost one randomly-chosen key by that amount.
export const PERSONALITIES = [
  {
    id: 'analytical',
    label: 'Analytical',
    stats: { pilot: 5, gun: 5, eng: 5, way: 5 },
    quips: [
      'The data suggests...',
      'Let me think.',
      'Interesting pattern.',
      'Statistically speaking.',
      'I see the variables.',
      'Calculate the risk.',
      'Hypothesis confirmed.',
      'Efficient.',
      'The numbers add up.',
      'Logical.',
    ],
  },
  {
    id: 'zealous',
    label: 'Zealous',
    stats: {},
    randomStat: 10,
    quips: [
      'For the cause!',
      'We push forward.',
      'No half measures.',
      'I burn for this.',
      'Everything. All of it.',
      'Rest when we win.',
      'Nothing held back.',
      'Give me more.',
      'The fire keeps us warm.',
      'Every step counts.',
    ],
  },
  {
    id: 'antisocial',
    label: 'Antisocial',
    stats: { way: 10 },
    quips: [
      '...leave me alone.',
      "Don't touch me.",
      'I work better alone.',
      'Stop talking.',
      'Whatever.',
      'Go away.',
      "I didn't ask.",
      'Not interested.',
      'Keep your distance.',
      'Fine. Alone then.',
    ],
  },
  {
    id: 'modest',
    label: 'Modest',
    stats: { hlth: 5, eng: 5 },
    quips: [
      'Just doing my part.',
      "It's nothing.",
      'Someone had to.',
      "Don't mention it.",
      'Steady does it.',
      'No need for praise.',
      'Happy to help.',
      'It was nothing special.',
      "Let's keep moving.",
      "All in a day's work.",
    ],
  },
  {
    id: 'greedy',
    label: 'Greedy',
    stats: { gun: 10, pilot: 5, tol: -10 },
    quips: [
      'Is there more?',
      'Mine.',
      'I saw it first.',
      "What's in it for me?",
      "I'll take that.",
      'Not enough.',
      'Always more.',
      'Finders keepers.',
      "That's mine now.",
      'Pay up.',
    ],
  },
  {
    id: 'adaptable',
    label: 'Adaptable',
    stats: {},
    randomStat: 5,
    quips: [
      'Whatever works.',
      "I'll manage.",
      'Adjust and move.',
      'New plan.',
      'Rolling with it.',
      'Flexible.',
      "I've seen worse setups.",
      'Just tell me what.',
      'On it.',
      'I can work with this.',
    ],
  },
  {
    id: 'generous',
    label: 'Generous',
    stats: { hlth: 10, gun: -5, pilot: -5 },
    quips: [
      'Take it, I insist.',
      'You need it more.',
      'Happy to share.',
      'For the team.',
      'I have enough.',
      "Don't worry about me.",
      'Give more than you take.',
      'Here, have mine.',
      'Everyone eats first.',
      "It's only stuff.",
    ],
  },
  {
    id: 'impulsive',
    label: 'Impulsive',
    stats: { hlth: 5, way: -5 },
    quips: [
      "Let's go!",
      'No time to think!',
      'Now!',
      'Jump first, look later.',
      'Why wait?',
      'CHARGE!',
      'I already did it.',
      'Oops. Worth it though.',
      'Too slow!',
      'Act now!',
    ],
  },
  {
    id: 'clumsy',
    label: 'Clumsy',
    stats: { eng: -10 },
    quips: [
      'Sorry!',
      "Didn't mean to.",
      'Oops.',
      'I tripped.',
      "That wasn't there before.",
      'My bad.',
      'Slippery.',
      "I'm okay!",
      "Didn't see it.",
      'It just... fell.',
    ],
  },
  {
    id: 'unreliable',
    label: 'Unreliable',
    stats: { pilot: -5, gun: -5, eng: -5, way: -5 },
    quips: [
      'Sorry, forgot.',
      'Was I supposed to...?',
      'My bad.',
      'I thought someone else was.',
      'Oops.',
      "I'll do it later.",
      'Eh.',
      'Not my job.',
      'I was busy.',
      'Wait, what?',
    ],
  },
];
