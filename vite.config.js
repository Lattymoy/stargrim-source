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
        crewRigPrototype: resolve(__dirname, 'crew-rig-prototype.html'),
        walkCycleStudio: resolve(__dirname, 'walk-cycle-studio.html'),
        movementPrototype: resolve(__dirname, 'movement-prototype.html'),
        combatPrototype: resolve(__dirname, 'combat-prototype.html'),
        weaponStancePrototype: resolve(__dirname, 'weapon-stance-prototype.html'),
        shipSpritePrototype: resolve(__dirname, 'ship-sprite-prototype.html'),
        shipSideTuner: resolve(__dirname, 'ship-side-tuner.html'),
        spaceFlightPrototype: resolve(__dirname, 'space-flight-prototype.html'),
        shipFlightPrototype: resolve(__dirname, 'ship-flight-prototype.html'),
        celestialTuner: resolve(__dirname, 'celestial-tuner.html'),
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
