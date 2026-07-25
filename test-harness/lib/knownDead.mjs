// THE KNOWN-DEAD LEDGER (Gate Housekeeping Arc S6). Every name here is an
// uncalled function the scan reports that stays IN THE TREE by verdict, with
// the verdict's reason. dead-code.test.mjs fails on any scan hit NOT listed
// here, so new dead code goes red the day it lands. Full reasoning:
// docs/bible/04-Tech/Dead Code Ledger 2026-07-22.md.
//
// GREW 2026-07-24 (Vestige Retirement Arc S3): the scan stopped accepting a
// BARREL re-export or a GATE reference as proof of life, so the ledger now
// carries every test-only export it had been silently passing. That is the
// point -- a symbol only a gate drives is a real finding, not a pass.
export const KNOWN_DEAD = {
  'src/audio/ambience.js': {
    __musicState:
      'debug/probe hook: deliberate instrumentation, read by the harness and devtools rather than by shipped code',
  },
  'src/audio/combatAudio.js': {
    __debug:
      'debug/probe hook: deliberate instrumentation, read by the harness and devtools rather than by shipped code',
  },
  'src/audio/combatMusic.js': {
    __combatMusicState:
      'debug/probe hook: deliberate instrumentation, read by the harness and devtools rather than by shipped code',
  },
  'src/audio/lootAudio.js': {
    __lootState:
      'debug/probe hook: deliberate instrumentation, read by the harness and devtools rather than by shipped code',
  },
  'src/audio/rng.js': {
    __seedAudioRng:
      'debug/probe hook: deliberate instrumentation, read by the harness and devtools rather than by shipped code',
  },
  'src/audio/uiAudio.js': {
    playUiToggle:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/dungeon/cavernProgress.js': {
    hasFound:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    sanitizeCavernState:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/dungeon/cavernSim.js': {
    hitPlayer:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/dungeon/navmesh.js': {
    syncNavObstacles:
      'staged donor API (the obstacle trio ports together); revisit when obstacles land',
  },
  'src/dungeon/openCave.js': {
    carveOpenCave:
      'documented parked (orphans KNOWN list): adopt or delete when the room-graph work lands',
    caveStats: 'parked with carveOpenCave',
  },
  'src/game/gameState.js': {
    enterGalaxy:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    enterSystem:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    enterBody:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/game/morphRoster.js': {
    loseMorph:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/inventory/grid.js': {
    removeAt:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/inventory/items.js': {
    itemsByKind:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/morph/wreck.js': {
    damageToState:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/rig/customize.js': {
    setPalette:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/rig/draw.js': {
    solveElbow:
      'crew-rig API surface, ruled AS A CLASS 2026-07-22: no piecemeal churn on the #2 monolith before its own stage',
    packMounts:
      'crew-rig API surface, ruled AS A CLASS 2026-07-22: no piecemeal churn on the #2 monolith before its own stage',
  },
  'src/space/caveMouths.js': {
    nearestMouth:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    atMouth:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/caveTransition.js': {
    caveProgress:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/combatDrops.js': {
    dropBob:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/ecosystem.js': {
    hasHabitableBand:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/extractorRig.js': {
    extractorAtlasStatus:
      'debug/probe hook: deliberate instrumentation, read by the harness and devtools rather than by shipped code',
  },
  'src/space/neutronGates.js': {
    rollFieldGate:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/structureModels.js': {
    buildingFootprint:
      "the Settlement Arc's placement metric (does this type fit the lot?); arc SHELVED 2026-07-23 on branch shelf/settlements-2026-07-23 -- revives with it",
  },
  'src/space/surfaceWorld.js': {
    __cavDrawnCount:
      '[[Cavern Prop Arc]] S1 parity-honesty hook: exported for the harness to assert a MOUTH capture actually drew a baked mouth',
    cavernAtlasStatus:
      'debug/probe hook: deliberate instrumentation, read by the harness and devtools rather than by shipped code',
  },
  'src/space/systemGenerator.js': {
    getStarClassIds:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/systemRegistry.js': {
    clearSystemCache:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/terrainCache.js': {
    gridResident:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    gridChunkAt:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    gridBytes:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/terrainKernel.js': {
    setFieldChunk:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    getFieldChunk:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    getFieldGrid:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    chunkCovers:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/warp/collapseTransition.js': {
    STEM_DUR_OF:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/wreckSites.js': {
    nearestWreck:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/space/wreckYield.js': {
    isLootable:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/sprite/ship/index.js': {
    generateShip:
      'the module public entry, kept as the documented API: current consumers import the sub-exports directly, and the frames sibling retired around it',
  },
  'src/starfarer/appearance.js': {
    appearanceFor:
      'TRUE ORPHAN: nothing anywhere references it -- deletion candidate for the next pass',
  },
  'src/starfarer/roster.js': {
    isRunOver:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
  },
  'src/ui/stationPanelController.js': {
    canAfford:
      'harness-facing API: exported so a gate can drive this system directly; no shipped consumer, surfaced 2026-07-24 when the scan stopped accepting gate references as alibis',
    setStationPortraits:
      'host-wiring API, documented in place: portraits are supplied by the app bundle, null degrades to frames',
  },
};
