import { defineConfig } from 'vite';
import { resolve } from 'path';

// IMPORTANT: base path matches gh-pages deploy URL https://lattymoy.github.io/stargrim-source/
// Prototype HTMLs at repo root MUST be added to rollupOptions.input or they 404 on gh-pages.
// See NEW-PROJECT-INSTRUCTIONS.md → "Standalone prototypes".

export default defineConfig({
  base: '/stargrim-source/',
  build: {
    target: 'es2020',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        blackHoleSystem: resolve(__dirname, 'prototypes/black-hole-system.html'),
        blackHoleJump: resolve(__dirname, 'prototypes/black-hole-jump.html'),
        warpSequence: resolve(__dirname, 'prototypes/warp-sequence.html'),
        warpLens: resolve(__dirname, 'prototypes/warp-lens.html'),
        descentFlight: resolve(__dirname, 'prototypes/descent-flight.html'),
        surfaceFlight: resolve(__dirname, 'prototypes/surface-flight.html'),
        vesselCinematic: resolve(__dirname, 'prototypes/vessel-cinematic.html'),
        cloudLab: resolve(__dirname, 'prototypes/cloud-lab.html'),
        // station-lab NOT built (2026-07-25): written against the RETIRED starfarer model (STAT_KEYS + sf.baseStats). The live model is the Grade System THREE stats. Kept as a reference; porting is a design call.
        // station-menu NOT built (2026-07-25): same retired stat model as station-lab. Kept as a reference; porting is a design call.
        extractorLab: resolve(__dirname, 'prototypes/extractor-lab.html'),
        soundLab: resolve(__dirname, 'prototypes/sound-lab.html'),
        vesselDriveLab: resolve(__dirname, 'prototypes/vessel-drive-lab.html'),
        podSfxLab: resolve(__dirname, 'prototypes/pod-sfx-lab.html'),
        atmosEntryLab: resolve(__dirname, 'prototypes/atmos-entry-lab.html'),
        descentLab: resolve(__dirname, 'prototypes/descent-lab.html'),
        starshipDriveLab: resolve(__dirname, 'prototypes/starship-drive-lab.html'),
        surfaceBedLab: resolve(__dirname, 'prototypes/surface-bed-lab.html'),
        galaxyRedesign: resolve(__dirname, 'prototypes/galaxy-redesign.html'),
        crewRigPrototype: resolve(__dirname, 'prototypes/crew-rig-prototype.html'),
        movementPrototype: resolve(__dirname, 'prototypes/movement-prototype.html'),
        morpherEditor: resolve(__dirname, 'prototypes/morpher-editor.html'),
        morphForge: resolve(__dirname, 'prototypes/morph-forge.html'),
        arenaPrototype: resolve(__dirname, 'prototypes/arena.html'),
        inventoryPrototype: resolve(__dirname, 'prototypes/inventory-prototype.html'),
        weaponStancePrototype: resolve(__dirname, 'prototypes/weapon-stance-prototype.html'),
        fpsHands: resolve(__dirname, 'prototypes/fps-hands.html'),
        shipBoost: resolve(__dirname, 'prototypes/ship-boost.html'),
        shipEditor: resolve(__dirname, 'editors/ship-editor.html'),
        shipTuner: resolve(__dirname, 'editors/ship-tuner.html'),
        shipSideTuner: resolve(__dirname, 'prototypes/ship-side-tuner.html'),
        spaceFlightPrototype: resolve(__dirname, 'prototypes/space-flight-prototype.html'),
        roverTuner: resolve(__dirname, 'prototypes/rover-tuner.html'),
        surfaceView: resolve(__dirname, 'prototypes/surface-view.html'),
        terrainLagTest: resolve(__dirname, 'prototypes/terrain-lag-test.html'),
        cavernView: resolve(__dirname, 'prototypes/cavern-view.html'),
        galaxyTraversalLab: resolve(__dirname, 'prototypes/galaxy-traversal-lab.html'),
        warpPlanner: resolve(__dirname, 'prototypes/warp-planner.html'),
        cavernScene: resolve(__dirname, 'prototypes/cavern-scene.html'),
        cavernBuilder: resolve(__dirname, 'prototypes/cavern-builder.html'),
        seamDemo: resolve(__dirname, 'prototypes/seam-demo.html'),
        dungeonAssembler: resolve(__dirname, 'prototypes/dungeon-assembler.html'),
        blockBuilder: resolve(__dirname, 'prototypes/block-builder.html'),
        // layout-builder NOT built (2026-07-25): cavernTerrain no longer exports RH / RHL / BH / T_CT / T_HS. Kept as a reference; porting is a design call.
        buildingBuilder: resolve(__dirname, 'prototypes/building-builder.html'),
        // roadBuilder + cityBuilder UNREGISTERED 2026-07-23. e809e96e shelved settlements at
        // Mac's word and deleted src/space/roadModels.js, but left these two importing it, so
        // `vite build` failed outright: MAIN COULD NOT DEPLOY. The HTML is untouched and
        // re-registering is one line each if settlements come back off the shelf.
        // roadBuilder: resolve(__dirname, 'prototypes/road-builder.html'),
        // networkBuilder UNREGISTERED with the two above: same shelving, roadNetwork.js deleted.
        // networkBuilder: resolve(__dirname, 'prototypes/network-builder.html'),
        // cityBuilder: resolve(__dirname, 'prototypes/city-builder.html'),
        caveMouthTuner: resolve(__dirname, 'prototypes/cave-mouth-tuner.html'),
        nebulaField: resolve(__dirname, 'prototypes/nebula-field.html'),
        nebulaFlow: resolve(__dirname, 'prototypes/nebula-flow.html'),
        nebulaReflect: resolve(__dirname, 'prototypes/nebula-reflect.html'),
        nebulaColors: resolve(__dirname, 'prototypes/nebula-colors.html'),
        neutronStar: resolve(__dirname, 'prototypes/neutron-star.html'),
        neutronMap: resolve(__dirname, 'prototypes/neutron-map.html'),
        surfaceCombat: resolve(__dirname, 'prototypes/surface-combat.html'),
        lootDropsPrototype: resolve(__dirname, 'prototypes/loot-drops-prototype.html'),
        buggyModeler: resolve(__dirname, 'prototypes/buggy-modeler.html'),
        shell: resolve(__dirname, 'prototypes/shell.html'),
        flightPlaytest: resolve(__dirname, 'prototypes/flight-playtest.html'),
        classEditor: resolve(__dirname, 'editors/class-editor.html'),
        pixelFontSpecimen: resolve(__dirname, 'prototypes/pixel-font-specimen.html'),
        bodyFontTuner: resolve(__dirname, 'prototypes/body-font.html'),
        titleFontSpecimen: resolve(__dirname, 'prototypes/title-font.html'),
        headerFontSpecimen: resolve(__dirname, 'prototypes/header-font.html'),
        cockpitHud: resolve(__dirname, 'prototypes/cockpit-hud.html'),
        // hud NOT built (2026-07-25): calls initCrew(ship); vesselCrew replaced it with syncCrewToRoster (crew ARE starfarers now). Kept as a reference; porting is a design call.
        systemSchematic: resolve(__dirname, 'prototypes/system-schematic.html'),
        galaxyOverworld: resolve(__dirname, 'prototypes/galaxy-overworld.html'),
        vesselEditor: resolve(__dirname, 'prototypes/vessel-editor.html'),
        combatVesselEditor: resolve(__dirname, 'prototypes/combat-vessel-editor.html'),
        compactVesselEditor: resolve(__dirname, 'prototypes/compact-vessel-editor.html'),
        // npc-editor NOT built (2026-07-25): same initCrew removal as hud. Kept as a reference; porting is a design call.
        // ship-panel NOT built (2026-07-25): same initCrew removal as hud; already broken at RUNTIME, so this loses nothing that worked. Kept as a reference; porting is a design call.
        cargoPanel: resolve(__dirname, 'prototypes/cargo-panel.html'),
        logPanel: resolve(__dirname, 'prototypes/log-panel.html'),
        vessel: resolve(__dirname, 'prototypes/vessel.html'),
        // Add prototypes here as they get authored, e.g.:
        // walkCyclePrototype: resolve(__dirname, 'walk-cycle-prototype.html'),
      },
    },
  },
  server: {
    host: true, // bind to LAN for mobile device testing
    port: 5173,
  },
});
