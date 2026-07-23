// THE KNOWN-DEAD LEDGER (Gate Housekeeping Arc S6). Every name here is an
// uncalled function the scan reports that stays IN THE TREE by verdict, with
// the verdict's reason. dead-code.test.mjs fails on any scan hit NOT listed
// here, so new dead code goes red the day it lands. Full reasoning:
// docs/bible/04-Tech/Dead Code Ledger 2026-07-22.md.
export const KNOWN_DEAD = {
  'src/rig/draw.js': {
    drawProceduralLeg:
      'a leg-draw variant kept with the rig, carried to its S3 home; [[Crew Rig Arc]] S5 adjudicates on prototype-usage evidence',
  },
  'src/rig/state.js': {
    getOrigin:
      "rig API surface; ruled as a class at the ledger's cut and carried to the accessors' S2 home -- [[Crew Rig Arc]] S5 adjudicates on prototype-usage evidence",
    getCanvas: 'rig API surface (see getOrigin)',
    getCtx: 'rig API surface (see getOrigin)',
    getAf: 'rig API surface (see getOrigin)',
  },
  'src/dungeon/navmesh.js': {
    syncNavObstacles: 'staged donor API (the obstacle trio ports together); revisit when obstacles land',
  },
  'src/sprite/ship/index.js': {
    generateShip: 'the module public entry, kept as the documented API: current consumers import the sub-exports directly, and the frames sibling retired around it',
  },
  'src/dungeon/openCave.js': {
    carveOpenCave: 'documented parked (orphans KNOWN list): adopt or delete when the room-graph work lands',
    caveStats: 'parked with carveOpenCave',
  },
  'src/space/structureModels.js': {
    buildingFootprint:
      "the Settlement Arc's placement metric (does this type fit the lot?); arc SHELVED 2026-07-23 on branch shelf/settlements-2026-07-23 -- revives with it",
  },
  'src/space/gameClock.js': {
    setElapsed: 'save-staging: the elapsed-restore hook for the greenfield persistence (ported clock API; the loader is what will call it)',
  },
  'src/dungeon/cavernBodies.js': {
    loadFoeAtlas:
      'parked 2026-07-23: dungeon bodies became buildFigure figures (Mac), so nothing draws from the baked voxlight atlases. The loader and SPRITES are kept whole and the atlases stay committed under public/foes/ -- re-wiring the billboard path is one call. Adopt or delete.',
  },
  'src/ui/stationPanelController.js': {
    setStationPortraits: 'host-wiring API, documented in place: portraits are supplied by the app bundle, null degrades to frames',
  },
};