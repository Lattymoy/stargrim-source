import { defineConfig } from 'vite';
import { resolve } from 'path';

// IMPORTANT: base path matches gh-pages deploy URL https://lattymoy.github.io/project-pace/
// Prototype HTMLs at repo root MUST be added to rollupOptions.input or they 404 on gh-pages.
// See NEW-PROJECT-INSTRUCTIONS.md → "Standalone prototypes".

export default defineConfig({
  base: '/project-pace/',
  build: {
    target: 'es2020',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        blackHoleSystem: resolve(__dirname, 'prototypes/black-hole-system.html'),
        warpSequence: resolve(__dirname, 'prototypes/warp-sequence.html'),
        descentSequence: resolve(__dirname, 'prototypes/descent-sequence.html'),
        descentFlight: resolve(__dirname, 'prototypes/descent-flight.html'),
        surfaceFlight: resolve(__dirname, 'prototypes/surface-flight.html'),
        vesselCinematic: resolve(__dirname, 'prototypes/vessel-cinematic.html'),
        cloudLab: resolve(__dirname, 'prototypes/cloud-lab.html'),
        soundLab: resolve(__dirname, 'prototypes/sound-lab.html'),
        aiSoundLab: resolve(__dirname, 'prototypes/ai-sound-lab.html'),
        spaceBedLab: resolve(__dirname, 'prototypes/space-bed-lab.html'),
        surfaceBedLab: resolve(__dirname, 'prototypes/surface-bed-lab.html'),
        galaxyRedesign: resolve(__dirname, 'prototypes/galaxy-redesign.html'),
        crewRigPrototype: resolve(__dirname, 'prototypes/crew-rig-prototype.html'),
        walkCycleStudio: resolve(__dirname, 'prototypes/walk-cycle-studio.html'),
        movementPrototype: resolve(__dirname, 'prototypes/movement-prototype.html'),
        morpherEditor: resolve(__dirname, 'prototypes/morpher-editor.html'),
        arenaPrototype: resolve(__dirname, 'prototypes/arena.html'),
        inventoryPrototype: resolve(__dirname, 'prototypes/inventory-prototype.html'),
        weaponStancePrototype: resolve(__dirname, 'prototypes/weapon-stance-prototype.html'),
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
        layoutBuilder: resolve(__dirname, 'prototypes/layout-builder.html'),
        nebulaField: resolve(__dirname, 'prototypes/nebula-field.html'),
        surfaceCombat: resolve(__dirname, 'prototypes/surface-combat.html'),
        buggyModeler: resolve(__dirname, 'prototypes/buggy-modeler.html'),
        shell: resolve(__dirname, 'prototypes/shell.html'),
        flightPlaytest: resolve(__dirname, 'prototypes/flight-playtest.html'),
        classEditor: resolve(__dirname, 'editors/class-editor.html'),
        pixelFontSpecimen: resolve(__dirname, 'prototypes/pixel-font-specimen.html'),
        bodyFontTuner: resolve(__dirname, 'prototypes/body-font.html'),
        titleFontSpecimen: resolve(__dirname, 'prototypes/title-font.html'),
        headerFontSpecimen: resolve(__dirname, 'prototypes/header-font.html'),
        cockpitHud: resolve(__dirname, 'prototypes/cockpit-hud.html'),
        hud: resolve(__dirname, 'prototypes/hud.html'),
        systemSchematic: resolve(__dirname, 'prototypes/system-schematic.html'),
        galaxyOverworld: resolve(__dirname, 'prototypes/galaxy-overworld.html'),
        vesselEditor: resolve(__dirname, 'prototypes/vessel-editor.html'),
        npcEditor: resolve(__dirname, 'prototypes/npc-editor.html'),
        shipPanel: resolve(__dirname, 'prototypes/ship-panel.html'),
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
