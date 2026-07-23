// The parity golden's partition (Gate Housekeeping Arc S1). One group per
// concurrent-work surface: a session re-cuts only the group its change moved,
// so two sessions stop colliding on one un-mergeable file. Every scenario in
// surface-parity.mjs appears in EXACTLY one group -- gated by
// parity-baseline.test.mjs against the harness's own scenario list.
export const GROUPS = {
  BIOMES: [
    'LUNAR',
    'BARREN',
    'ICE',
    'SCORCHED',
    'VERDANT',
    'VERDANT/v3',
    'SCORCHED@t2400',
    'VERDANT@t2400',
  ],
  ATMO: ['VERDANT+arrival', 'GAS/jovian'],
  QUALITY: ['QUALITY/classic', 'QUALITY/performance', 'QUALITY/low', 'QUALITY/smooth'],
  DRIVE: ['ROVER/drive', 'ROVER/liquid', 'SCORCHED/drive'],
  COMBAT: ['COMBAT/sealed', 'COMBAT/greatsword', 'COMBAT/heavybolt'],
  // [[Cavern Prop Arc]] S1: the baked mouth's own surface, so a sculpt or
  // shadow change re-cuts one scenario, not a stranger's group
  MOUTH: ['MOUTH/sinkhole'],
};
export const groupOf = (name) => Object.keys(GROUPS).find((g) => GROUPS[g].includes(name));
