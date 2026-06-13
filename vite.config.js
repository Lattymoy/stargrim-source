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
        crewRigPrototype: resolve(__dirname, 'prototypes/crew-rig-prototype.html'),
        walkCycleStudio: resolve(__dirname, 'prototypes/walk-cycle-studio.html'),
        movementPrototype: resolve(__dirname, 'prototypes/movement-prototype.html'),
        morpherEditor: resolve(__dirname, 'prototypes/morpher-editor.html'),
        combatPrototype: resolve(__dirname, 'prototypes/combat-prototype.html'),
        arenaPrototype: resolve(__dirname, 'prototypes/arena.html'),
        inventoryPrototype: resolve(__dirname, 'prototypes/inventory-prototype.html'),
        weaponStancePrototype: resolve(__dirname, 'prototypes/weapon-stance-prototype.html'),
        shipEditor: resolve(__dirname, 'editors/ship-editor.html'),
        shipTuner: resolve(__dirname, 'editors/ship-tuner.html'),
        shipSideTuner: resolve(__dirname, 'prototypes/ship-side-tuner.html'),
        spaceFlightPrototype: resolve(__dirname, 'prototypes/space-flight-prototype.html'),
        roverTuner: resolve(__dirname, 'prototypes/rover-tuner.html'),
        surfaceView: resolve(__dirname, 'prototypes/surface-view.html'),
        surfaceCombat: resolve(__dirname, 'prototypes/surface-combat.html'),
        buggyModeler: resolve(__dirname, 'prototypes/buggy-modeler.html'),
        shell: resolve(__dirname, 'prototypes/shell.html'),
        flightPlaytest: resolve(__dirname, 'prototypes/flight-playtest.html'),
        classEditor: resolve(__dirname, 'editors/class-editor.html'),
        starfarerEditor: resolve(__dirname, 'editors/starfarer-editor.html'),
        pixelFontSpecimen: resolve(__dirname, 'prototypes/pixel-font-specimen.html'),
        systemSchematic: resolve(__dirname, 'prototypes/system-schematic.html'),
        galaxyOverworld: resolve(__dirname, 'prototypes/galaxy-overworld.html'),
        vesselEditor: resolve(__dirname, 'prototypes/vessel-editor.html'),
        figureTuner: resolve(__dirname, 'prototypes/figure-tuner.html'),
        figureDuo: resolve(__dirname, 'prototypes/figure-duo.html'),
        stationDrag: resolve(__dirname, 'prototypes/station-drag.html'),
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
