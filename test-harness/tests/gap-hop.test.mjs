// ─────────────────────────────────────────────────────────────────────────
// GAP-HOP PLANNER GATE. planGapHop replaced the open-loop auto-jump (fixed
// impulse, depth-only trigger) after seed-fixed river sweeps measured 36/63
// crossings sinking -- angled hops grazed into the lava at -0.1..-1.7u, and
// one meander sank every speed at every angle. The planner is closed-loop:
// hazard-or-depth trigger, hazard-aware lip search, and the impulse RAISED
// until the whole parabola clears every march sample (clearance ramping from
// a skim at the deck to full margin past the edge). Post-fix the same sweep
// sinks 12/63, every one an honest refusal (walker cap 34 cannot span the
// 55-degree effective widths; it walks in grounded exactly as before).
//
// The flight model here is the PURE ballistic: vz -= grav dt, z += vz dt at
// constant vEff. The live integrator only ever outperforms it (the
// landing-assist retro EXTENDS flights; held-stick accel restores speed), so
// a clearance proven here is a floor, not an estimate.
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { harness, stripCode } from '../lib/harness.mjs';
import { planGapHop } from '../../src/morph/drive.js';
import * as K from '../../src/space/terrainKernel.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const t = harness('gap-hop');
const ok = t.ok;

const GRAV = 42;

// integrate the pure ballistic over a ground function; returns the landing
// distance along the heading (z <= ground ends the flight, like the live check)
function fly(z0, vz0, speed, ground, dt = 1 / 120) {
  let z = z0,
    vz = vz0,
    d = 0;
  for (let t2 = 0; t2 < 6; t2 += dt) {
    vz -= GRAV * dt;
    z += vz * dt;
    d += speed * dt;
    if (z <= ground(d)) return { d, z };
  }
  return { d, z };
}

// synthetic worlds are 1-D along the heading: ground(d) with the planner fed
// a probe that maps (x, y) back to distance along the unit heading
function probeOf(groundD) {
  return (x, y) => groundD(Math.hypot(x, y) * Math.sign(x || 1));
}

// ── 1) flat deck with a clean gap: the planned impulse lands PAST the far lip
//       with clearance, across widths and speeds ──
ok('planned hops clear flat-deck gaps; refusals are physically justified', () => {
  for (const width of [18, 30, 45, 60]) {
    for (const speed of [40, 70, 110, 150]) {
      const groundD = (d) => (d > 10 && d < 10 + width ? -14 : 0);
      const plan = planGapHop(0, 0, speed, 0, 0, probeOf(groundD), null, { grav: GRAV, cap: 40 });
      const vEff = speed * 0.92;
      if (plan && plan.vz) {
        const land = fly(0, plan.vz, vEff, groundD);
        if (land.d <= 10 + width) return false; // came down inside the gap
      } else {
        // a refusal is only honest when even the CAP cannot land past the gap
        const atCap = fly(0, 40, vEff, groundD);
        if (atCap.d > 10 + width + 0.5) return false; // refused a clearable gap
      }
    }
  }
  return true;
});

// ── 2) a gap wider than ballistic range at the cap: refused as blocked,
//       never a leap to mid-channel ──
ok('unclearable gaps are refused (blocked), never attempted -- and the verdict says whether they bear hazard', () => {
  const groundD = (d) => (d > 10 && d < 300 ? -14 : 0);
  const dry = planGapHop(0, 0, 50, 0, 0, probeOf(groundD), null, { grav: GRAV, cap: 34 });
  if (!(dry !== null && dry.blocked === true && !dry.vz && dry.hazard === false)) return false;
  // the same canyon carrying lava: blocked AND hazard -- the caller suppresses
  // blind launches for this one only
  const hz = (x, y) => {
    const d = Math.hypot(x, y) * Math.sign(x || 1);
    return d > 10 && d < 300;
  };
  const hot = planGapHop(0, 0, 50, 0, 0, probeOf(groundD), hz, { grav: GRAV, cap: 34 });
  return hot !== null && hot.blocked === true && hot.hazard === true;
});

// ── 3) nothing to jump: null, so blind crest/drop-off launches stay live
//       on ordinary terrain ──
ok('flat safe ground ahead plans nothing', () => {
  const plan = planGapHop(0, 0, 60, 0, 0, probeOf(() => 0), null, { grav: GRAV, cap: 40 });
  return plan === null;
});

// ── 4) far side LOWER than the deck: still a real hop (the 12 floor) and it
//       lands past the gap on the low bank ──
ok('a lower far bank still gets a real hop that lands past the gap', () => {
  const groundD = (d) => (d <= 12 ? 0 : d < 40 ? -20 : -4);
  const plan = planGapHop(0, 0, 80, 0, 0, probeOf(groundD), null, { grav: GRAV, cap: 40 });
  if (!plan || !plan.vz || plan.vz < 12) return false;
  const land = fly(0, plan.vz, 80 * 0.92, groundD);
  return land.d >= 40;
});

// ── 5) HAZARD, NOT HEIGHT: ground at deck height flagged hazardous (the
//       uphill lava tongue) triggers a hop, and the lip search refuses
//       hazard-flagged ground -- the landing is safe ground only ──
ok('hazard at deck height triggers, and the lip is never hazard ground', () => {
  const groundD = () => 0; // dead flat: height alone would never fire
  const hazardD = (d) => d > 9 && d < 42; // the tongue
  const hz = (x, y) => hazardD(Math.hypot(x, y) * Math.sign(x || 1));
  const plan = planGapHop(0, 0, 70, 0, 0, probeOf(groundD), hz, { grav: GRAV, cap: 40 });
  if (!plan || !plan.vz) return false;
  return plan.dist >= 42; // the planned lip is the first safe sample at the band's end
});

// ── 6) THE RUN-UP IS PART OF THE FLIGHT: a rise between the machine and the
//       gap raises the impulse until the parabola clears it strictly -- the
//       planned flight never re-grounds on the approach (the stutter class) ──
ok('rises before the gap: cleared strictly when planned, refused when not', () => {
  // the stutter class re-grounded the machine one frame after a mid-climb
  // launch (z <= gz on the ascent). The contract that killed it: a plan only
  // fires when the WHOLE parabola clears the run-up, raised as needed; a rise
  // too steep to clear refuses from below and plans from the crest.
  const vEff = 90 * 0.92;
  // shallow rise (+4 over 6u): clearable from the base at speed -- the flight
  // must not touch anything before the gap and must land past it
  const shallow = (d) => (d < 6 ? 0 : d < 12 ? (d - 6) * (4 / 6) : d < 40 ? -14 : 0);
  const p1 = planGapHop(0, 0, 90, 0, 0, probeOf(shallow), null, { grav: GRAV, cap: 40 });
  if (!p1 || !p1.vz) return false;
  const land1 = fly(0, p1.vz, vEff, shallow);
  if (land1.d < 40) return false; // touched the rise (stutter) or fell in the gap
  // steep rise (+9 over 6u): not clearable from the base -- refuse, never a
  // doomed launch; the same gap plans from the crest and lands past
  const steep = (d) => (d < 6 ? 0 : d < 12 ? (d - 6) * 1.5 : d < 40 ? -14 : 3);
  const p2 = planGapHop(0, 0, 90, 0, 0, probeOf(steep), null, { grav: GRAV, cap: 40 });
  if (p2 === null || p2.vz) return false;
  const crestD = 12;
  const fromCrest = (d) => steep(crestD + d);
  const p3 = planGapHop(0, 0, 90, 0, 9, probeOf(fromCrest), null, { grav: GRAV, cap: 40 });
  if (!p3 || !p3.vz) return false;
  return crestD + fly(9, p3.vz, vEff, fromCrest).d >= 40;
});

// ── 6b) a spine mid-gap: solid ground rising INSIDE the gap, invisible to the
//        lip requirement and the pre-edge probe alike -- only the validity
//        march sees it, and the impulse must rise until the flight clears it ──
ok('a mid-gap spine raises the impulse; the flight clears it', () => {
  const groundD = (d) => (d > 12 && d < 48 ? (d > 27 && d < 30 ? 5 : -14) : 0);
  const plan = planGapHop(0, 0, 90, 0, 0, probeOf(groundD), null, { grav: GRAV, cap: 40 });
  if (!plan || !plan.vz) return false;
  const land = fly(0, plan.vz, 90 * 0.92, groundD);
  return land.d >= 48; // touching the spine or the gap floor lands short
});

// ── 7) the ramped clearance keeps high-speed plans alive: a flat margin at
//       the near samples divides by a tiny t and demands absurd impulse, so
//       the planner would refuse clearable gaps at speed (measured: the blind
//       crest launch then preempted and grazed in at -0.9) ──
ok('high-speed approaches still plan (near-sample clearance ramps, not flat)', () => {
  const groundD = (d) => (d > 8 && d < 50 ? -14 : 0);
  const plan = planGapHop(0, 0, 150, 0, 0, probeOf(groundD), null, { grav: GRAV, cap: 40 });
  return plan !== null && typeof plan.vz === 'number' && plan.vz <= 40;
});

// ── 8) REAL KERNEL: the measured river crossing that sank every pre-fix run.
//       The plan fires on approach and the pure ballistic crosses the lava
//       band with air under it the whole way ──
ok('a real lava-river crossing plans and clears (seed-fixed kernel)', () => {
  K.configure({ craterAmt: 0, barrenAmt: 0, iceAmt: 0, lavaAmt: 1, tempAmt: 0 });
  const y = 100;
  // approach the measured crossing at (-2896, 100) from the west at rover speed
  const hz = (x2, y2) => {
    const a = {};
    K.roverGroundH(x2, y2, a);
    return (a.riverLava || 0) > 0.25 || K.lavaHeat(x2, y2) > 0.25;
  };
  for (let x = -2990; x < -2902; x += 2) {
    const z = K.roverGroundH(x, y);
    const plan = planGapHop(x, y, 100, 0, z, K.roverGroundH, hz, { grav: GRAV, cap: 40 });
    if (plan && plan.vz) {
      // pure ballistic along +x vs the real ground: never touch inside the hazard band
      const vEff = 100 * 0.92;
      let zz = z,
        vz = plan.vz;
      for (let t2 = 0; t2 < 4; t2 += 1 / 120) {
        vz -= GRAV / 120;
        zz += vz / 120;
        const px = x + vEff * t2;
        if (zz <= K.roverGroundH(px, y)) return !hz(px, y); // touched down: safe ground only
      }
      return false;
    }
  }
  return false; // never planned on the whole approach
});

// ── 9) source ties: the wiring the sweeps measured is the wiring that ships ──
// [[SurfaceView Arc]] V4 moved updateMorph and the whole ground integrator to
// surfaceDrive.js; every source tie below reads the file that owns the wiring
const surface = stripCode(readFileSync(join(root, 'src/space/surfaceDrive.js'), 'utf8'));
ok('both ground forms consult the planner with their own caps', () => {
  return (
    surface.includes('cap: walker ? HOP_CAP_WALKER : HOP_CAP_ROVER') &&
    surface.includes('(walker ? speed > 22 : speed > 26) && iceAmt === 0') &&
    /planGapHop\(\s*buggy\.x,\s*buggy\.y,\s*buggy\.vx,\s*buggy\.vy,\s*buggy\.z,\s*hopGround,\s*hopHazard,/.test(
      surface
    ) &&
    !surface.includes('triggerHazard:') // the live call keeps the default: every biome hops its gaps
  );
});
ok('the planned-launch suppression and the parameterized jump are intact', () => {
  return (
    surface.includes('iceAmt === 0 && !walker && !shipLock && !hopSeen') &&
    surface.includes('function doJump(vz = JUMP_V)')
  );
});
ok('the hazard closure covers lava bands, molten pools, and deep water', () => {
  return (
    surface.includes('_terrAux.riverLava > 0.25') &&
    surface.includes('lavaHeat(x, y) > 0.25') &&
    surface.includes('if (tempAmt > 0) return roverGroundH(x, y) < WATER_LVL;')
  );
});

// ── the landing-surface law: the plan flies against what the machine lands on
//    (bed clamped to the buoyant waterline on temperate), not the raw bed ──
ok('the planner marches the clamped landing surface, not the raw bed', () => {
  return (
    surface.includes('return tempAmt > 0 && g < WATER_FLOOR ? WATER_FLOOR : g;') &&
    surface.includes('function hopGround(x, y)')
  );
});

// ── 13) the second root fix: the deep-water/cave wall is for GROUND traversal.
//       Ungated, it zeroed horizontal velocity at the shoreline MID-FLIGHT, so
//       no launch impulse could ever clear a water gap ──
ok('the traversal wall is air-gated on both axes; flight passes over', () => {
  // whitespace-tolerant: prettier wraps the assignment across lines
  return (
    /const blockX =\s*!shipLock && !buggy\.air &&\s*\(inDeepWater\(mnx, buggy\.y\)/.test(surface) &&
    /const blockY =\s*!shipLock && !buggy\.air &&\s*\(inDeepWater\(buggy\.x, mny\)/.test(surface)
  );
});

t.done();
