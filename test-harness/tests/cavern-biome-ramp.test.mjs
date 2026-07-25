// EVERY CAVERN BIOME RAMP IS SIX STOPS.
//
// formationPalette.paletteForRGB reads r[5] -- the Cavern Prop Arc's palette derivation
// needs the full ramp. Nothing anywhere stated that requirement, so a four-stop biome
// dereferenced undefined and took the whole scene down on its first render. That is
// exactly what test-harness/cavern-scene.html did, silently, from the day the arc
// landed: it is the ONLY harness that boots the real CavernScene, it is not in
// test:fast, and it threw on frame one so its readiness flag never fired.
//
// The live game was never at risk -- 1,180 rolls all yield six -- but nothing HELD it
// there. This does.
import { harness } from '../lib/harness.mjs';
import { biomeForRolls } from '../../src/dungeon/cavernBiomes.js';
import { paletteForRGB } from '../../src/space/formationPalette.js';

const t = harness('cavern-biome-ramp');

t.ok('every biome roll yields a six-stop ramp', () => {
  for (let b = 0; b < 1; b += 0.013)
    for (let v = 0; v < 1; v += 0.037) {
      const x = biomeForRolls(b, v);
      if (!x || !Array.isArray(x.rgb) || x.rgb.length !== 6) return false;
      for (const c of x.rgb) if (!Array.isArray(c) || c.length !== 3) return false;
    }
  return true;
});

// The consumer, not just the producer: a palette built from a real biome must not
// contain a hole. This is what would have caught the fixture directly.
t.ok('paletteForRGB survives every real biome and yields no undefined entry', () => {
  for (let b = 0; b < 1; b += 0.031)
    for (let v = 0; v < 1; v += 0.091) {
      const x = biomeForRolls(b, v);
      let pal;
      try {
        // the real call site: cavernFormationRender ensureResolved()
        pal = paletteForRGB(x.rgb, x.tint || x.rgb[5]);
      } catch {
        return false;
      }
      if (!pal) return false;
      const flat = JSON.stringify(pal);
      if (flat.includes('null') || flat.includes('undefined')) return false;
    }
  return true;
});

t.done();
