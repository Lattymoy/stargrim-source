// Bake several palette variants of the base, dump JSONs
import { makePalette, SKIN_RAMPS, EYE_RAMPS, BRIEF_RAMPS } from '../../src/sprite/palette.js';
import { composeBase } from '../../src/sprite/compose.js';
import { bakeParts } from '../../src/sprite/bake.js';
import { writeFileSync } from 'fs';

const VARIANTS = [
  { name: 'warmPeach-charcoal',  skin: 'warmPeach',  brief: 'charcoal',    eye: 'hazel' },
  { name: 'paleNordic-white',     skin: 'paleNordic', brief: 'whiteCotton', eye: 'blue' },
  { name: 'olive-red',            skin: 'oliveMediterranean', brief: 'redTrunks',   eye: 'brown' },
  { name: 'darkBrown-charcoal',   skin: 'darkRichBrown',      brief: 'charcoal',    eye: 'green' },
];
for (const v of VARIANTS) {
  const palette = makePalette(v);
  const composed = composeBase(palette);
  const parts = bakeParts(composed);
  const out = {
    opts: v,
    palette,
    grids: {
      trunk: { width: composed.trunk.width, height: composed.trunk.height,
               anchorX: composed.trunk.anchorX, pixels: composed.trunk.toFlatPixels() },
      bArm:  { width: composed.bArm.width,  height: composed.bArm.height,
               anchorX: composed.bArm.anchorX,  pixels: composed.bArm.toFlatPixels() },
      fArm:  { width: composed.fArm.width,  height: composed.fArm.height,
               anchorX: composed.fArm.anchorX,  pixels: composed.fArm.toFlatPixels() },
    },
    parts,
  };
  writeFileSync(`/tmp/variant-${v.name}.json`, JSON.stringify(out));
  console.log('wrote', v.name);
}
