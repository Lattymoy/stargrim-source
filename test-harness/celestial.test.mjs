// Celestial pure-logic harness (noise + palette). Render (star.js) is
// browser-only (canvas) and verified on device.
import { hash2, vnoise, fbm } from '../src/space/celestial/noise.js';
import { STAR_RAMPS, hexRgb, STAR_RAMP_RGB } from '../src/space/celestial/palette.js';

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.error('FAIL:', n); } };

// noise determinism + range
ok('hash2 deterministic', hash2(3, 7, 42) === hash2(3, 7, 42));
ok('hash2 differs by seed', hash2(3, 7, 42) !== hash2(3, 7, 43));
let inRange = true;
for (let i = 0; i < 500; i++) {
  const v = vnoise(i * 0.37, i * 0.91, 12345);
  if (v < 0 || v >= 1) inRange = false;
}
ok('vnoise in [0,1)', inRange);
ok('vnoise deterministic', vnoise(1.5, 2.5, 9) === vnoise(1.5, 2.5, 9));
ok('fbm deterministic', fbm(1.2, 3.4, 7, 3) === fbm(1.2, 3.4, 7, 3));
let fbmRange = true;
for (let i = 0; i < 300; i++) { const v = fbm(i * 0.13, i * 0.29, 5, 3); if (v < 0 || v > 1.0001) fbmRange = false; }
ok('fbm in [0,1]', fbmRange);

// palette integrity
let rampsOk = true;
for (const [k, ramp] of Object.entries(STAR_RAMPS)) {
  if (ramp.length !== 6) rampsOk = false;
  if (!ramp.every((h) => /^#[0-9a-f]{6}$/i.test(h))) rampsOk = false;
  void k;
}
ok('star ramps are 6-stop hex', rampsOk);
ok('hexRgb parses', JSON.stringify(hexRgb('#ffcf6f')) === JSON.stringify([255, 207, 111]));
ok('STAR_RAMP_RGB matches keys', Object.keys(STAR_RAMP_RGB).length === Object.keys(STAR_RAMPS).length);
ok('STAR_RAMP_RGB triples', STAR_RAMP_RGB.yellow_dwarf.every((c) => c.length === 3));

console.log(`\ncelestial: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
