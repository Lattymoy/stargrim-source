// Celestial pure-logic harness (noise + palette). Render (star.js) is
// browser-only (canvas) and verified on device.
import { hash2, vnoise, fbm } from '../../src/space/celestial/noise.js';
import { STAR_RAMPS, hexRgb, STAR_RAMP_RGB } from '../../src/space/celestial/palette.js';
import { BIOME_VARIANTS } from '../../src/space/biomePalettes.js';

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

// ── gas giant pure surface sampler ──
import { hashSeed } from '../../src/space/celestial/noise.js';
import { GAS_RAMPS } from '../../src/space/celestial/palette.js';
import { gasSurface, GAS_TUNING, GAS_VARIANTS } from '../../src/space/celestial/gasGiant.js';

let p2 = 0, f2 = 0;
const ok2 = (n, c) => { if (c) p2++; else { f2++; console.error('FAIL:', n); } };

ok2('hashSeed deterministic', hashSeed(77777, 1) === hashSeed(77777, 1));
ok2('hashSeed differs by salt', hashSeed(77777, 1) !== hashSeed(77777, 2));
ok2('hashSeed in [0,1)', (() => { for (let s = 0; s < 200; s++) { const v = hashSeed(s * 7919, 3); if (v < 0 || v >= 1) return false; } return true; })());

let gasOk = true, gasRange = true;
for (let i = 0; i < 2000; i++) {
  const lon = (i * 0.137) % (Math.PI * 2) - Math.PI;
  const lat = ((i * 0.071) % 1) - 0.5;
  const a = gasSurface(lon, lat, 12345, GAS_TUNING);
  const b = gasSurface(lon, lat, 12345, GAS_TUNING);
  if (a.tone !== b.tone || a.mat !== b.mat) gasOk = false;
  if (a.tone < 0 || a.tone > 1 || a.mat !== 0) gasRange = false;
}
ok2('gasSurface deterministic', gasOk);
ok2('gasSurface tone in [0,1], mat 0', gasRange);
ok2('gasSurface rotation-stable (lon shift = same lat band tone trend)', (() => {
  // bands are latitude-based: same lat, different lon should stay finite + in range
  for (let k = 0; k < 50; k++) { const v = gasSurface(k * 0.3, 0.2, 999, GAS_TUNING); if (!(v.tone >= 0 && v.tone <= 1)) return false; }
  return true;
})());
ok2('gas ramps 6-stop hex', Object.values(GAS_RAMPS).every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));
ok2('gas variants match ramps', GAS_VARIANTS.length === Object.keys(GAS_RAMPS).length);

console.log(`celestial-gas: ${p2} passed, ${f2} failed`);

// ── rocky body pure surface sampler ──
import { ROCK_RAMPS } from '../../src/space/celestial/palette.js';
import { rockSurface, ROCK_TUNING, ROCK_VARIANTS, LUNAR_VARIANTS } from '../../src/space/celestial/rocky.js';

let p3 = 0, f3 = 0;
const ok3 = (n, c) => { if (c) p3++; else { f3++; console.error('FAIL:', n); } };

let rockOk = true, rockRange = true;
for (let i = 0; i < 2000; i++) {
  const lon = (i * 0.137) % (Math.PI * 2) - Math.PI;
  const lat = ((i * 0.071) % 1) - 0.5;
  const a = rockSurface(lon, lat, 4242, ROCK_TUNING);
  const b = rockSurface(lon, lat, 4242, ROCK_TUNING);
  if (a.tone !== b.tone || a.mat !== b.mat) rockOk = false;
  if (a.tone < 0 || a.tone > 1 || a.mat !== 0) rockRange = false;
}
ok3('rockSurface deterministic', rockOk);
ok3('rockSurface tone in [0,1], mat 0', rockRange);
ok3('rockSurface craters modulate tone', (() => {
  // with craters on vs off, some samples should differ
  const on = { ...ROCK_TUNING, CRATER_COUNT: 18 };
  const off = { ...ROCK_TUNING, CRATER_COUNT: 0 };
  let diff = 0;
  for (let i = 0; i < 400; i++) { const lo = i * 0.21 - 3, la = (i % 7) * 0.12 - 0.4; if (rockSurface(lo, la, 4242, on).tone !== rockSurface(lo, la, 4242, off).tone) diff++; }
  return diff > 0;
})());
ok3('rock ramps 6-stop hex', Object.values(ROCK_RAMPS).every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));
ok3('rock variants match BARREN biome', ROCK_VARIANTS.length === BIOME_VARIANTS.BARREN.length && ROCK_VARIANTS.every((n, i) => n === BIOME_VARIANTS.BARREN[i].name));
ok3('lunar variants match LUNAR biome', LUNAR_VARIANTS.length === BIOME_VARIANTS.LUNAR.length && LUNAR_VARIANTS.every((n, i) => n === BIOME_VARIANTS.LUNAR[i].name));

console.log(`celestial-rock: ${p3} passed, ${f3} failed`);

// ── ice world pure surface sampler ──
import { ICE_RAMPS } from '../../src/space/celestial/palette.js';
import { iceSurface, ICE_TUNING, ICE_VARIANTS } from '../../src/space/celestial/ice.js';

let p4 = 0, f4 = 0;
const ok4 = (n, c) => { if (c) p4++; else { f4++; console.error('FAIL:', n); } };

let iceOk = true, iceRange = true;
for (let i = 0; i < 2000; i++) {
  const lon = (i * 0.137) % (Math.PI * 2) - Math.PI;
  const lat = ((i * 0.071) % 1) - 0.5;
  const a = iceSurface(lon, lat, 8181, ICE_TUNING);
  const b = iceSurface(lon, lat, 8181, ICE_TUNING);
  if (a.tone !== b.tone || a.mat !== b.mat) iceOk = false;
  if (a.tone < 0 || a.tone > 1 || a.mat !== 0) iceRange = false;
}
ok4('iceSurface deterministic', iceOk);
ok4('iceSurface tone in [0,1], mat 0', iceRange);
ok4('iceSurface cracks darken some samples', (() => {
  const on = { ...ICE_TUNING, CRACK_DEPTH: 0.5 };
  const off = { ...ICE_TUNING, CRACK_DEPTH: 0 };
  let diff = 0;
  for (let i = 0; i < 600; i++) { const lo = i * 0.19 - 3, la = (i % 9) * 0.1 - 0.4; if (iceSurface(lo, la, 8181, on).tone !== iceSurface(lo, la, 8181, off).tone) diff++; }
  return diff > 0;
})());
ok4('ice ramps 6-stop hex', Object.values(ICE_RAMPS).every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));
ok4('ice variants match ICE biome', ICE_VARIANTS.length === BIOME_VARIANTS.ICE.length && ICE_VARIANTS.every((n, i) => n === BIOME_VARIANTS.ICE[i].name));

console.log(`celestial-ice: ${p4} passed, ${f4} failed`);

// ── scorched world pure surface sampler ──
import { LAVA_RAMPS, SCORCHED_CRUST } from '../../src/space/celestial/palette.js';
import { scorchedSurface, SCORCHED_TUNING, SCORCHED_VARIANTS } from '../../src/space/celestial/scorched.js';

let p5 = 0, f5 = 0;
const ok5 = (n, c) => { if (c) p5++; else { f5++; console.error('FAIL:', n); } };

let scoOk = true, scoRange = true, sawLava = false, sawCrust = false;
for (let i = 0; i < 3000; i++) {
  const lon = (i * 0.137) % (Math.PI * 2) - Math.PI;
  const lat = ((i * 0.071) % 1) - 0.5;
  const a = scorchedSurface(lon, lat, 5150, SCORCHED_TUNING);
  const b = scorchedSurface(lon, lat, 5150, SCORCHED_TUNING);
  if (a.tone !== b.tone || a.mat !== b.mat || a.emit !== b.emit) scoOk = false;
  if (a.tone < 0 || a.tone > 1 || (a.mat !== 0 && a.mat !== 1)) scoRange = false;
  if (a.mat === 1) { sawLava = true; if (a.emit !== 1) scoRange = false; }
  if (a.mat === 0) { sawCrust = true; if (a.emit !== 0) scoRange = false; }
}
ok5('scorchedSurface deterministic', scoOk);
ok5('scorchedSurface tone[0,1], mat 0|1, emit matches', scoRange);
ok5('scorched has both lava + crust', sawLava && sawCrust);
ok5('lava ramps 6-stop hex', Object.values(LAVA_RAMPS).every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));
ok5('crust ramp 6-stop hex', SCORCHED_CRUST.length === 6 && SCORCHED_CRUST.every((h) => /^#[0-9a-f]{6}$/i.test(h)));
ok5('scorched variants match SCORCHED biome', SCORCHED_VARIANTS.length === BIOME_VARIANTS.SCORCHED.length && SCORCHED_VARIANTS.every((n, i) => n === BIOME_VARIANTS.SCORCHED[i].name));

console.log(`celestial-scorched: ${p5} passed, ${f5} failed`);

// ── temperate world pure surface sampler (multi-material) ──
import {
  TEMPERATE_OCEAN, TEMPERATE_CAP, TEMPERATE_CLOUD, TEMPERATE_LAND_RAMPS,
} from '../../src/space/celestial/palette.js';
import { temperateSurface, TEMPERATE_TUNING, TEMPERATE_VARIANTS } from '../../src/space/celestial/temperate.js';

let p6 = 0, f6 = 0;
const ok6 = (n, c) => { if (c) p6++; else { f6++; console.error('FAIL:', n); } };

let tOk = true, tRange = true;
const matsSeen = new Set();
for (let i = 0; i < 6000; i++) {
  const lon = (i * 0.137) % (Math.PI * 2) - Math.PI;
  const lat = ((i * 0.017) % 3) - 1.5; // span poles for caps
  const a = temperateSurface(lon, lat, 1337, TEMPERATE_TUNING);
  const b = temperateSurface(lon, lat, 1337, TEMPERATE_TUNING);
  if (a.tone !== b.tone || a.mat !== b.mat) tOk = false;
  if (a.tone < 0 || a.tone > 1 || a.mat < 0 || a.mat > 3) tRange = false;
  matsSeen.add(a.mat);
}
ok6('temperateSurface deterministic', tOk);
ok6('temperateSurface tone[0,1], mat 0..3', tRange);
ok6('all four materials appear (ocean/land/cap/cloud)', matsSeen.has(0) && matsSeen.has(1) && matsSeen.has(2) && matsSeen.has(3));
ok6('cloud drift: CLOUD_PHASE shifts cloud sampling', (() => {
  const noDrift = { ...TEMPERATE_TUNING, CLOUD_PHASE: 0 };
  const drift = { ...TEMPERATE_TUNING, CLOUD_PHASE: 1.5 };
  let diff = 0;
  for (let i = 0; i < 800; i++) { const lo = i * 0.13 - 3, la = (i % 11) * 0.06 - 0.3; if (temperateSurface(lo, la, 1337, noDrift).mat !== temperateSurface(lo, la, 1337, drift).mat) diff++; }
  return diff > 0;
})());
ok6('temperate ramps 6-stop hex', [TEMPERATE_OCEAN, TEMPERATE_CAP, TEMPERATE_CLOUD, ...Object.values(TEMPERATE_LAND_RAMPS)].every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));
ok6('temperate variants match VERDANT biome', TEMPERATE_VARIANTS.length === BIOME_VARIANTS.VERDANT.length && TEMPERATE_VARIANTS.every((n, i) => n === BIOME_VARIANTS.VERDANT[i].name));

console.log(`celestial-temperate: ${p6} passed, ${f6} failed`);

// ── per-instance variation ──
import { varyTuning } from '../../src/space/celestial/vary.js';

let p7 = 0, f7 = 0;
const ok7 = (n, c) => { if (c) p7++; else { f7++; console.error('FAIL:', n); } };

const VSPEC = [
  { key: 'A', lo: 0, hi: 10, spread: 0.6 },
  { key: 'B', lo: 1, hi: 4, spread: 0.5, round: true },
];
ok7('VARIANCE 0 returns base unchanged', (() => {
  const base = { A: 5, B: 2, VARIANCE: 0 };
  return varyTuning(123, base, VSPEC) === base;
})());
ok7('deterministic per seed', (() => {
  const base = { A: 5, B: 2, VARIANCE: 0.6 };
  const x = varyTuning(123, base, VSPEC), y = varyTuning(123, base, VSPEC);
  return x.A === y.A && x.B === y.B;
})());
ok7('different seeds differ', (() => {
  const base = { A: 5, B: 2, VARIANCE: 0.8 };
  let diff = 0;
  for (let s = 0; s < 50; s++) if (varyTuning(s, base, VSPEC).A !== 5) diff++;
  return diff > 0;
})());
ok7('stays within [lo,hi] + rounds', (() => {
  const base = { A: 5, B: 2, VARIANCE: 1 };
  for (let s = 0; s < 500; s++) {
    const o = varyTuning(s, base, VSPEC);
    if (o.A < 0 || o.A > 10) return false;
    if (o.B < 1 || o.B > 4 || o.B !== Math.round(o.B)) return false;
  }
  return true;
})());
ok7('does not mutate base', (() => {
  const base = { A: 5, B: 2, VARIANCE: 0.6 };
  varyTuning(7, base, VSPEC);
  return base.A === 5 && base.B === 2;
})());

console.log(`celestial-vary: ${p7} passed, ${f7} failed`);

// ── station (built structure) discrete config + ramps ──
import { STATION_HULL, STATION_PANEL, STATION_ACCENTS } from '../../src/space/celestial/palette.js';
import { stationConfig } from '../../src/space/celestial/station.js';

let p8 = 0, f8 = 0;
const ok8 = (n, c) => { if (c) p8++; else { f8++; console.error('FAIL:', n); } };

ok8('stationConfig deterministic', (() => {
  const a = stationConfig(909), b = stationConfig(909);
  return a.ringStyle === b.ringStyle && a.accent === b.accent;
})());
ok8('stationConfig ringStyle 0..2, accent valid', (() => {
  const keys = Object.keys(STATION_ACCENTS);
  for (let s = 0; s < 300; s++) { const c = stationConfig(s * 4099); if (c.ringStyle < 0 || c.ringStyle > 2 || !keys.includes(c.accent)) return false; }
  return true;
})());
ok8('station configs vary across seeds', (() => {
  const styles = new Set();
  for (let s = 0; s < 200; s++) styles.add(stationConfig(s * 131).ringStyle);
  return styles.size >= 2;
})());
ok8('station ramps 6-stop hex', [STATION_HULL, STATION_PANEL].every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));
ok8('station accents are rgb triples', Object.values(STATION_ACCENTS).every((c) => c.length === 3 && c.every((v) => v >= 0 && v <= 255)));

console.log(`celestial-station: ${p8} passed, ${f8} failed`);

// ── planetary rings (feature layer) config ──
import { RING_RAMPS } from '../../src/space/celestial/palette.js';
import { ringConfig } from '../../src/space/celestial/rings.js';

let p9 = 0, f9 = 0;
const ok9 = (n, c) => { if (c) p9++; else { f9++; console.error('FAIL:', n); } };

ok9('ringConfig deterministic', (() => {
  const a = ringConfig(555, 0.5), b = ringConfig(555, 0.5);
  return a.present === b.present && a.tilt === b.tilt && a.rin === b.rin && a.rout === b.rout;
})());
ok9('ring chance 0 -> never, 1 -> always', (() => {
  for (let s = 0; s < 200; s++) { if (ringConfig(s * 17, 0).present) return false; if (!ringConfig(s * 17, 1).present) return false; }
  return true;
})());
ok9('ring present-rate ~ chance', (() => {
  let n = 0;
  for (let s = 0; s < 2000; s++) if (ringConfig(s * 2657, 0.4).present) n++;
  const rate = n / 2000;
  return rate > 0.3 && rate < 0.5;
})());
ok9('ring radii valid (rout > rin, sane tilt)', (() => {
  for (let s = 0; s < 300; s++) { const c = ringConfig(s * 4001, 1); if (c.rout <= c.rin || c.tilt <= 0 || c.tilt > 1) return false; }
  return true;
})());
ok9('ring ramps 6-stop hex', Object.values(RING_RAMPS).every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));

console.log(`celestial-rings: ${p9} passed, ${f9} failed`);

// ── exotic classes: black hole + neutron star configs ──
import { BH_DISK_RAMPS, NEUTRON_RAMPS } from '../../src/space/celestial/palette.js';
import { blackHoleConfig } from '../../src/space/celestial/blackHole.js';
import { neutronConfig } from '../../src/space/celestial/neutronStar.js';

let p10 = 0, f10 = 0;
const okA = (n, c) => { if (c) p10++; else { f10++; console.error('FAIL:', n); } };

okA('blackHoleConfig deterministic', (() => {
  const a = blackHoleConfig(808), b = blackHoleConfig(808);
  return a.style === b.style && a.dopplerSign === b.dopplerSign;
})());
okA('blackHoleConfig valid', (() => {
  const keys = Object.keys(BH_DISK_RAMPS);
  for (let s = 0; s < 300; s++) { const c = blackHoleConfig(s * 5003); if (!keys.includes(c.style) || (c.dopplerSign !== 1 && c.dopplerSign !== -1)) return false; }
  return true;
})());
okA('neutronConfig deterministic', (() => {
  const a = neutronConfig(909, 0.4), b = neutronConfig(909, 0.4);
  return a.color === b.color && a.hasRing === b.hasRing;
})());
okA('neutron ring chance 0/1 bounds', (() => {
  for (let s = 0; s < 200; s++) { if (neutronConfig(s * 31, 0).hasRing) return false; if (!neutronConfig(s * 31, 1).hasRing) return false; }
  return true;
})());
okA('exotic configs vary across seeds', (() => {
  const styles = new Set(), colors = new Set();
  for (let s = 0; s < 200; s++) { styles.add(blackHoleConfig(s * 97).style); colors.add(neutronConfig(s * 89, 0.4).color); }
  return styles.size >= 2 && colors.size >= 2;
})());
okA('exotic ramps 6-stop hex', [...Object.values(BH_DISK_RAMPS), ...Object.values(NEUTRON_RAMPS)].every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));

console.log(`celestial-exotic: ${p10} passed, ${f10} failed`);

// ── deep-space backdrop config ──
import { NEBULA_PALETTES } from '../../src/space/celestial/palette.js';
import { backdropConfig } from '../../src/space/celestial/backdrop.js';

let p11 = 0, f11 = 0;
const okB = (n, c) => { if (c) p11++; else { f11++; console.error('FAIL:', n); } };

okB('backdropConfig deterministic', (() => {
  const a = backdropConfig(444), b = backdropConfig(444);
  return a.palette === b.palette && a.bandAngle === b.bandAngle && a.density === b.density;
})());
okB('backdropConfig valid + varied', (() => {
  const keys = Object.keys(NEBULA_PALETTES);
  const seen = new Set();
  for (let s = 0; s < 300; s++) {
    const c = backdropConfig(s * 6151);
    if (!keys.includes(c.palette)) return false;
    if (c.density <= 0 || c.bandStrength <= 0) return false;
    seen.add(c.palette);
  }
  return seen.size >= 2;
})());
okB('nebula palettes are 3 rgb layers', Object.values(NEBULA_PALETTES).every((p) => p.length === 3 && p.every((c) => c.length === 3 && c.every((v) => v >= 0 && v <= 255))));

console.log(`celestial-backdrop: ${p11} passed, ${f11} failed`);

// ── comet config + ramps ──
import { COMET_ION_RAMPS, COMET_DUST, COMET_NUC } from '../../src/space/celestial/palette.js';
import { cometConfig } from '../../src/space/celestial/comet.js';

let p12 = 0, f12 = 0;
const okC = (n, c) => { if (c) p12++; else { f12++; console.error('FAIL:', n); } };

okC('cometConfig deterministic', (() => {
  const a = cometConfig(321), b = cometConfig(321);
  return a.ion === b.ion && a.dustSide === b.dustSide;
})());
okC('cometConfig valid + varied', (() => {
  const keys = Object.keys(COMET_ION_RAMPS);
  const seen = new Set();
  for (let s = 0; s < 300; s++) { const c = cometConfig(s * 7919); if (!keys.includes(c.ion) || (c.dustSide !== 1 && c.dustSide !== -1)) return false; seen.add(c.ion + c.dustSide); }
  return seen.size >= 2;
})());
okC('comet ramps 6-stop hex', [...Object.values(COMET_ION_RAMPS), COMET_DUST, COMET_NUC].every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));

console.log(`celestial-comet: ${p12} passed, ${f12} failed`);

// ── panorama seam wrap ──
import { tileFbmX } from '../../src/space/celestial/backdrop.js';

let p13 = 0, f13 = 0;
const okD = (n, c) => { if (c) p13++; else { f13++; console.error('FAIL:', n); } };

okD('tileFbmX wraps exactly at the seam', (() => {
  for (let k = 0; k < 60; k++) { const y = k * 0.13; if (tileFbmX(0, y, 42, 4, 5) !== tileFbmX(1, y, 42, 4, 5)) return false; }
  return true;
})());
okD('tileFbmX deterministic', tileFbmX(0.3, 1.7, 7, 4, 4) === tileFbmX(0.3, 1.7, 7, 4, 4));
okD('tileFbmX in [0,1]', (() => {
  for (let i = 0; i < 500; i++) { const v = tileFbmX((i * 0.013) % 1, i * 0.07, 9, 4, 6); if (v < 0 || v > 1.0001) return false; }
  return true;
})());

console.log(`celestial-panorama: ${p13} passed, ${f13} failed`);

// ── asteroid: closed silhouette + config ──
import { ROCK_RAMPS as ROCK_RAMPS_A } from '../../src/space/celestial/palette.js';
import { asteroidConfig, silhouetteRadius, ASTEROID_TUNING } from '../../src/space/celestial/asteroid.js';

let p14 = 0, f14 = 0;
const okE = (n, c) => { if (c) p14++; else { f14++; console.error('FAIL:', n); } };

okE('asteroidConfig deterministic', (() => {
  const a = asteroidConfig(246), b = asteroidConfig(246);
  return a.rock === b.rock && a.phase === b.phase;
})());
okE('asteroidConfig valid rock', (() => {
  const keys = Object.keys(ROCK_RAMPS_A);
  for (let s = 0; s < 200; s++) if (!keys.includes(asteroidConfig(s * 3301).rock)) return false;
  return true;
})());
okE('silhouette closes (radius 0 == radius 2pi)', (() => {
  const cfg = asteroidConfig(246);
  for (let k = 0; k < 30; k++) {
    const seed = k * 911;
    const ph = asteroidConfig(seed).phase;
    if (Math.abs(silhouetteRadius(0, seed, ASTEROID_TUNING, ph) - silhouetteRadius(Math.PI * 2, seed, ASTEROID_TUNING, ph)) > 1e-9) return false;
  }
  void cfg;
  return true;
})());
okE('silhouette radius positive + bounded', (() => {
  for (let i = 0; i < 1000; i++) { const r = silhouetteRadius((i * 0.137) % (Math.PI * 2), (i % 50) * 17, ASTEROID_TUNING, 1.2); if (r <= 0 || r > 2) return false; }
  return true;
})());

console.log(`celestial-asteroid: ${p14} passed, ${f14} failed`);

// ── stargate: config + energy ramps ──
import { STARGATE_ENERGY_RAMPS } from '../../src/space/celestial/palette.js';
import { stargateConfig } from '../../src/space/celestial/stargate.js';

let p15 = 0, f15 = 0;
const okF = (n, c) => { if (c) p15++; else { f15++; console.error('FAIL:', n); } };

okF('stargateConfig deterministic', stargateConfig(357).energy === stargateConfig(357).energy);
okF('stargateConfig valid + varied', (() => {
  const keys = Object.keys(STARGATE_ENERGY_RAMPS);
  const seen = new Set();
  for (let s = 0; s < 300; s++) { const e = stargateConfig(s * 5237).energy; if (!keys.includes(e)) return false; seen.add(e); }
  return seen.size >= 2;
})());
okF('stargate energy ramps 6-stop hex', Object.values(STARGATE_ENERGY_RAMPS).every((r) => r.length === 6 && r.every((h) => /^#[0-9a-f]{6}$/i.test(h))));

console.log(`celestial-stargate: ${p15} passed, ${f15} failed`);

// ── derelict: config + hull width ──
import { derelictConfig, hullHalfWidth, DERELICT_TUNING } from '../../src/space/celestial/derelict.js';

let p16 = 0, f16 = 0;
const okG = (n, c) => { if (c) p16++; else { f16++; console.error('FAIL:', n); } };

okG('derelictConfig deterministic', (() => {
  const a = derelictConfig(468), b = derelictConfig(468);
  return a.flicker === b.flicker && a.light === b.light;
})());
okG('hullHalfWidth >= 0, 0 off the ends', (() => {
  const L = 80, maxW = 12;
  for (let i = 0; i < 500; i++) { const ux = (i / 500) * 120 - 60; const w = hullHalfWidth(ux, (i % 40) * 31, DERELICT_TUNING, L, maxW); if (w < 0 || w > maxW * 1.001) return false; }
  return hullHalfWidth(-100, 7, DERELICT_TUNING, L, maxW) === 0 && hullHalfWidth(100, 7, DERELICT_TUNING, L, maxW) === 0;
})());
okG('hull has gaps (fractured)', (() => {
  const L = 80, maxW = 12;
  let gaps = 0;
  for (let s = 0; s < 60; s++) { let g = false; for (let k = 0; k < 40; k++) { if (hullHalfWidth((k / 40) * L - L / 2, s * 13, DERELICT_TUNING, L, maxW) === 0) g = true; } if (g) gaps++; }
  return gaps > 10;
})());

console.log(`celestial-derelict: ${p16} passed, ${f16} failed`);

// ── shattered planetoid: config ──
import { LAVA_RAMPS as LAVA_C } from '../../src/space/celestial/palette.js';
import { crackedConfig } from '../../src/space/celestial/crackedCore.js';

let p17 = 0, f17 = 0;
const okH = (n, c) => { if (c) p17++; else { f17++; console.error('FAIL:', n); } };

okH('crackedConfig deterministic', (() => {
  const a = crackedConfig(579), b = crackedConfig(579);
  return a.core === b.core && a.splitAngle === b.splitAngle;
})());
okH('crackedConfig valid core + split angle in [0,pi)', (() => {
  const keys = Object.keys(LAVA_C);
  const seen = new Set();
  for (let s = 0; s < 400; s++) { const c = crackedConfig(s * 4099); if (!keys.includes(c.core)) return false; if (c.splitAngle < 0 || c.splitAngle >= Math.PI) return false; seen.add(c.core); }
  return seen.size >= 2;
})());
okH('split angles spread across the circle', (() => {
  const buckets = new Set();
  for (let s = 0; s < 400; s++) buckets.add(Math.floor(crackedConfig(s * 131).splitAngle / (Math.PI / 4)));
  return buckets.size >= 3;
})());

console.log(`celestial-cracked: ${p17} passed, ${f17} failed`);
process.exit(fail + f2 + f3 + f4 + f5 + f6 + f7 + f8 + f9 + f10 + f11 + f12 + f13 + f14 + f15 + f16 + f17 ? 1 : 0);
