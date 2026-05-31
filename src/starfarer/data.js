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
// ALL NUMBERS ARE PROPOSED. The mechanism is a faithful port; the balance
// (grade spread, personality offsets, mark magnitudes, blood-mark brackets)
// is tuned later, once the consumers exist (exposure sim, ship interior,
// ship combat). Do not treat any value here as locked.
// ─────────────────────────────────────────────────────────────

// ── THE SIX STATS ──
// Two universal (body), four aptitudes (one per ship seat; assigned, not innate).
// Keys are the canonical identifiers used everywhere downstream.
export const STAT_KEYS = ['hlth', 'tol', 'pilot', 'gun', 'eng', 'way'];

// Human-readable labels + which stats are universal vs aptitude, and the seat
// each aptitude drives. UI/readout layer reads this; the math only uses the keys.
export const STATS = {
  hlth: {
    label: 'Health',
    abbr: 'HLTH',
    kind: 'universal',
    domain: 'on-foot HP + death brackets (no regen)',
  },
  tol: {
    label: 'Tolerance',
    abbr: 'TOL',
    kind: 'universal',
    domain: 'exposure bleed-rate past gear threshold',
  },
  pilot: {
    label: 'Piloting',
    abbr: 'PILOT',
    kind: 'aptitude',
    seat: 'Pilot',
    domain: 'flight handling / speed / fuel-range',
  },
  gun: {
    label: 'Gunnery',
    abbr: 'GUN',
    kind: 'aptitude',
    seat: 'Gunner',
    domain: 'how well ship weapons are run',
  },
  eng: {
    label: 'Engineering',
    abbr: 'ENG',
    kind: 'aptitude',
    seat: 'Engineer',
    domain: 'repair / power / overheat tolerance',
  },
  way: {
    label: 'Wayfaring',
    abbr: 'WAY',
    kind: 'aptitude',
    seat: 'Wayfarer',
    domain: 'nav / scan / detection',
  },
};

// Convenience splits (derived from STATS so they never drift).
export const UNIVERSAL_STATS = STAT_KEYS.filter((k) => STATS[k].kind === 'universal'); // hlth, tol
export const APTITUDE_STATS = STAT_KEYS.filter((k) => STATS[k].kind === 'aptitude'); // pilot, gun, eng, way

// ── GRADES ──
// Set the base value (applied to ALL six stats, vestige-faithful: one base per
// grade), the born-mark count range, and the unique-mark chance. The weighted
// roll is the RECRUIT spread; a starting starfarer is hand-placed, not rolled.
//
// OPEN (Starfarers.md): whether all six share one base per grade (as below) or
// split universal-vs-aptitude bases. Kept faithful-single for the port; the
// aptitude spread is a tuning-pass question, not a port decision.
export const GRADES = {
  S: {
    label: 'S',
    color: 0xbb88dd,
    textColor: '#bb88dd',
    weight: 3,
    base: 120,
    bornMarks: [5, 6],
    uniqueChance: 0.1,
  },
  A: {
    label: 'A',
    color: 0xdd8888,
    textColor: '#dd8888',
    weight: 12,
    base: 110,
    bornMarks: [4, 5],
    uniqueChance: 0.08,
  },
  B: {
    label: 'B',
    color: 0xddcc88,
    textColor: '#ddcc88',
    weight: 22,
    base: 105,
    bornMarks: [3, 4],
    uniqueChance: 0.06,
  },
  C: {
    label: 'C',
    color: 0x88bbee,
    textColor: '#88bbee',
    weight: 35,
    base: 100,
    bornMarks: [2, 3],
    uniqueChance: 0.04,
  },
  D: {
    label: 'D',
    color: 0x88cc88,
    textColor: '#88cc88',
    weight: 20,
    base: 90,
    bornMarks: [1, 2],
    uniqueChance: 0.02,
  },
  E: {
    label: 'E',
    color: 0xaaaaaa,
    textColor: '#aaaaaa',
    weight: 8,
    base: 80,
    bornMarks: [1, 1],
    uniqueChance: 0.01,
  },
};

// Default grade when an unknown/missing grade is encountered (sanitize/migrate).
export const DEFAULT_GRADE = 'C';

// ── NAMES ──
// Ported verbatim from vestige — a wide pool keeps generated starfarers distinct.
export const NAMES = [
  'Ash',
  'Bolt',
  'Cade',
  'Dex',
  'Grit',
  'Knox',
  'Pike',
  'Reed',
  'Ward',
  'Nash',
  'Jet',
  'Arc',
  'Dune',
  'Fray',
  'Moss',
  'Rust',
  'Slate',
  'Tusk',
  'York',
  'Zinc',
  'Cole',
  'Hank',
  'Dale',
  'Jeb',
  'Mack',
  'Dunn',
  'Clay',
  'Burt',
  'Glen',
  'Ray',
  'Ember',
  'Flint',
  'Haze',
  'Jinx',
  'Mace',
  'Scar',
  'Thorn',
  'Vale',
  'Wren',
  'Blaze',
  'Crow',
  'Edge',
  'Forge',
  'Hawk',
  'Ivy',
  'Lynx',
  'Mira',
  'Sage',
  'Talon',
  'Crag',
  'Bane',
  'Pyre',
  'Opal',
  'Kova',
  'Iron',
  'Ghost',
  'Drift',
  'Gale',
  'Hex',
  'Jade',
  'Kael',
  'Lark',
  'Nyx',
  'Onyx',
  'Pulse',
  'Ursa',
  'Vex',
  'Wisp',
  'Xero',
  'Yara',
  'Quill',
  'Vigil',
  'Zara',
  'Uma',
  'Lux',
  'Nox',
  'Raze',
  'Xan',
  'Zeke',
  'Aether',
  'Sable',
  'Mordecai',
  'Solace',
  'Requiem',
  'Veris',
  'Tenebra',
  'Eidolon',
  'Cadence',
  'Nihil',
  'Remnant',
  'Hollow',
  'Ashborn',
  'Duskwalker',
  'Gravebound',
  'Forsaken',
  'Stormcalled',
  'Threadbare',
  'Voidtouched',
  'Branded',
  'Faceless',
  'Undying',
  'Witness',
  'Severance',
  'Omen',
  'Wraith',
  'Revenant',
  'Haunt',
  'Vestige',
  'Ruin',
  'Oblivion',
  'Terminus',
  'Absolution',
  'Perdition',
  'Malice',
  'Harbinger',
  'Cataclysm',
  'Eclipse',
  'Nihilus',
  'Extinction',
];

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

// ── BORN MARKS ──
// Rolled at generation (count by grade, no duplicates). Marks are the main lever
// of crew identity (Starfarers.md: "marks boost any of the six"). The lane rule
// survives in spirit — a mark bends the PERSON, never raw weapon/gear numbers.
//
//   Survival/aptitude (6) : one per stat, the identity spread.
//   Economy (2)           : forward-proofed data-only flags (consumers deferred).
//   Negative (2)          : one universal, one aptitude-tanker.
//
// DROPPED from vestige (deliberate, documented): Quick Hands / Thick Skin /
// Slippery / Resilient / Fragile were flags welded to vestige's turn-based
// combat verbs (reload turns, dodge%, verb duration) that do NOT exist in
// Stargrim's combat. Porting them would be a silent dead placeholder. Their
// "be better in a fight" intent now lives in the Gunnery aptitude (Deadeye).
export const MARKS_BORN = {
  // Survival / aptitude — one per stat
  ironclad: { name: 'Ironclad', type: 'positive', desc: '+15 HLTH', effects: { hlth: 15 } },
  acclimated: { name: 'Acclimated', type: 'positive', desc: '+15 TOL', effects: { tol: 15 } },
  hotshot: { name: 'Hotshot', type: 'positive', desc: '+15 PILOT', effects: { pilot: 15 } },
  deadeye: { name: 'Deadeye', type: 'positive', desc: '+15 GUN', effects: { gun: 15 } },
  gearhead: { name: 'Gearhead', type: 'positive', desc: '+15 ENG', effects: { eng: 15 } },
  pathfinder: { name: 'Pathfinder', type: 'positive', desc: '+15 WAY', effects: { way: 15 } },
  // Economy — flags, data-only until a consumer exists (loot/inventory deferred)
  scavenger: {
    name: 'Scavenger',
    type: 'positive',
    desc: '+15% loot find',
    effects: {},
    flags: { lootFind: 0.15 },
  },
  pack_rat: {
    name: 'Pack Rat',
    type: 'positive',
    desc: '+2 inventory slots',
    effects: {},
    flags: { backpackBonus: 2 },
  },
  // Negative
  reckless: {
    name: 'Reckless',
    type: 'negative',
    desc: '-10 HLTH, -10 TOL',
    effects: { hlth: -10, tol: -10 },
  },
  jittery: { name: 'Jittery', type: 'negative', desc: '-10 GUN', effects: { gun: -10 } },
};

// ── UNIQUE MARKS ──
// Rare roll at generation (by grade chance). One per starfarer max.
//   soulbound  : gear survives death once — data-only (equipment deferred).
//   leader     : squad-wide HLTH aura — data-only while solo (no consumer yet,
//                exactly as vestige left getSquadBonuses NOT WIRED).
//   sixth_sense: relocated from vestige's detection-halving to a real +WAY boost
//                (detection now lives in Wayfaring).
export const MARKS_UNIQUE = {
  soulbound: {
    name: 'Soulbound',
    type: 'unique',
    desc: 'Equipment survives death once. Consumed on use.',
    effects: {},
    flags: { inventoryPersist: { charges: 1, consumeOnDeath: true } },
    scope: 'self',
  },
  leader: {
    name: 'Leader',
    type: 'unique',
    desc: '+10 HLTH to all starfarers. Persists after death.',
    effects: { hlth: 10 },
    flags: { squadAll: 10, persistAfterDeath: true },
    scope: 'squad',
  },
  sixth_sense: {
    name: 'Sixth Sense',
    type: 'unique',
    desc: '+25 WAY — uncanny perception.',
    effects: { way: 25 },
    scope: 'self',
  },
};

// ── BLOOD MARKS ──
// The injury / permadeath off-ramp. Single slot (survivor.bloodMark); one active
// at a time; dying WITH one = permadeath. The HLTH-bracket death roll (below) is
// the hardcore-survival spine, kept whole. amputated's stat hit is repointed off
// the dropped stlh/prof onto eng/pilot (a lost limb wrecks the hands-on jobs).
export const MARKS_BLOOD = {
  sprained: {
    name: 'Sprained',
    tier: 'low',
    parts: ['right_arm', 'left_arm', 'right_leg', 'left_leg', 'torso'],
    effects: { hlth: -20 },
    recovery: { consumable: 'medpack' },
  },
  broken: {
    name: 'Broken',
    tier: 'medium',
    parts: ['right_arm', 'left_arm', 'right_leg', 'left_leg', 'torso'],
    effects: { hlth: -30 },
    recovery: { consumable: 'medpack' },
  },
  amputated: {
    name: 'Amputated',
    tier: 'high',
    parts: ['right_arm', 'left_arm', 'right_leg', 'left_leg'],
    effects: { hlth: -20, eng: -10, pilot: -5 },
    recovery: null,
    flags: { movementTickPenalty: 1 },
  },
};

export const BODY_PARTS = ['right_arm', 'left_arm', 'right_leg', 'left_leg', 'torso'];

// Max marks a starfarer can hold (born + acquired), ported from vestige's cap.
export const MARK_CAP = 8;
