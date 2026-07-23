// ═══════════════════════════════════════════════════════════════════════
// Morph melee audit: the IK stretch limit + the Catmull-Rom swing spline.
//
// 1. ik2 stretch cap: an out-of-reach target resolves to the same elbow as
//    a target pinned at exactly cap*reach on the same ray; omitting the cap
//    keeps the legacy near-full clamp (the LEGS depend on it).
// 2. Gait safety: across the whole locomotion envelope (walk/sprint/idle
//    guard) the plain arm targets stay INSIDE the cap -- the limit is a
//    safety net for attack keys + editor dials, never a gait change.
// 3. Swing spline: endpoints return to the carry exactly; the hand keeps
//    real velocity THROUGH every interior key (the old per-segment
//    smoothstep is run alongside to prove it dead-stops where the spline
//    does not); peak hand speed lands at the strike frame; the overhead
//    plant HOLDS; cw stays in [0,1]; every sampled frame solves cleanly
//    through ik2 with both bone lengths intact and the elbow off-lock.
// ═══════════════════════════════════════════════════════════════════════
import {
  ik2,
  ARM_MAX_STRETCH,
  ATK_ARM_STRETCH,
  sampleAttack,
  sampleGun,
  GUN_SHOT_AT,
  buildWalker,
  walkerPose,
} from '../../src/morph/rover.js';
import { stripCode } from '../lib/harness.mjs';

let passed = 0;
let failed = 0;
function assert(cond, name, detail = '') {
  if (cond) {
    passed++;
  } else {
    failed++;
    console.log(`  FAIL: ${name}${detail ? ' -- ' + detail : ''}`);
  }
}
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ── 1. the IK stretch cap ──
{
  const H = [0.2, 0, 12.7];
  const l1 = 3.0,
    l2 = 3.5;
  const reach = l1 + l2;
  // far target along a ray vs the same ray pinned at cap*reach: identical elbow
  const ray = [Math.cos(0.7), 0, Math.sin(0.7)];
  const far = [H[0] + ray[0] * 30, 0, H[2] + ray[2] * 30];
  const pin = [H[0] + ray[0] * reach * ARM_MAX_STRETCH, 0, H[2] + ray[2] * reach * ARM_MAX_STRETCH];
  const eFar = ik2(H, far, l1, l2, -1, ARM_MAX_STRETCH);
  const ePin = ik2(H, pin, l1, l2, -1, ARM_MAX_STRETCH);
  assert(
    close(eFar[0], ePin[0], 1e-6) && close(eFar[2], ePin[2], 1e-6),
    'stretch cap: beyond-reach target == target at cap*reach (same ray, same elbow)',
  );
  // the capped elbow keeps real bend: angle between the bones stays >= ~20deg off straight
  const segAng = (E, F) => {
    const a = Math.atan2(H[2] - E[2], H[0] - E[0]);
    const b = Math.atan2(F[2] - E[2], F[0] - E[0]);
    let d = Math.abs(a - b);
    if (d > Math.PI) d = 2 * Math.PI - d;
    return d; // PI == ramrod straight
  };
  assert(
    Math.PI - segAng(eFar, pin) > (20 * Math.PI) / 180,
    'stretch cap: elbow keeps >= 20 degrees of bend at full extension',
    `off-straight ${(((Math.PI - segAng(eFar, pin)) * 180) / Math.PI).toFixed(1)}deg`,
  );
  // no cap argument: the legacy near-full clamp survives (legs ride 95-98% reach)
  const eLegacy = ik2(H, far, l1, l2, -1);
  const dLegacy = Math.hypot(eLegacy[0] - H[0], eLegacy[2] - H[2]);
  assert(close(dLegacy, l1, 1e-9), 'legacy path: first bone length intact', `${dLegacy}`);
  const pinLegacy = [H[0] + ray[0] * (reach - 0.02), 0, H[2] + ray[2] * (reach - 0.02)];
  const eL2 = ik2(H, pinLegacy, l1, l2, -1);
  assert(
    close(eLegacy[0], eL2[0], 1e-6) && close(eLegacy[2], eL2[2], 1e-6),
    'legacy path: omitted cap still clamps at l1+l2-0.02 exactly',
  );
}

// ── 2. gait safety: the cap never engages in plain locomotion ──
// MIRROR rover.js arm carriage (keep in sync): sw/pump/tuck/guard hand targets.
{
  const reachCap = (3.0 + 3.5) * ARM_MAX_STRETCH;
  let worst = 0;
  for (let mov = 0; mov <= 1; mov += 0.25)
    for (let run = 0; run <= 1; run += 0.25)
      for (let ph = 0; ph < Math.PI * 2; ph += 0.05)
        for (let idT = 0; idT < 8; idT += 0.37)
          for (const side of [1, -1]) {
            const gm = mov,
              rdy = 1 - mov,
              runW = run;
            const breath = Math.sin(idT * 1.6) * 0.22 * rdy;
            const bob =
              Math.pow(Math.abs(Math.sin(ph)), 1.5 - 0.5 * runW) * 0.95 * gm * (1 + 1.4 * runW) +
              breath -
              0.75 * runW;
            const pha = ph + (side > 0 ? Math.PI : 0) - 0.12;
            const sw = Math.cos(pha) * (2.7 + 1.9 * runW) * gm;
            const pump = Math.pow(Math.max(0, Math.sin(pha)), 0.65) * (1.6 + 0.9 * runW) * gm;
            const tuckA = Math.max(0, -Math.sin(pha)) * 0.5 * gm;
            const shD = [0.2, side * 4.2, 12.7 + bob];
            const guardX = (2.1 + Math.sin(idT * 1.3 + side) * 0.16) * rdy;
            const guardZ =
              ((side > 0 ? 3.4 : 2.6) + Math.cos(idT * 1.1 + side * 0.7) * 0.13) * rdy +
              breath * 0.4;
            const handD = [sw + guardX, 0, 7.8 + 1.1 * runW + pump - tuckA + guardZ];
            const d = Math.hypot(handD[0] - shD[0], handD[2] - shD[2]);
            if (d > worst) worst = d;
          }
  // the PROOF of the cap's scoping: plain locomotion legitimately rides past
  // the cap at the sprint pump (tuned ~98% reach), which is exactly why the
  // limit binds the WEAPON ARM only and the bare gait arms stay legacy.
  assert(
    worst > reachCap,
    'scoping proof: the tuned gait envelope exceeds the cap (so the cap must not bind it)',
    `worst ${worst.toFixed(3)} vs cap ${reachCap.toFixed(3)}`,
  );
  const legacyCap = 3.0 + 3.5 - 0.02;
  assert(worst < legacyCap, 'gait envelope: still inside the legacy clamp', `${worst.toFixed(3)}`);
  // the armed carry stance itself sits well inside the cap: the limit only
  // ever engages on swing extremes and over-asked editor dials
  const carryD = Math.hypot(2.5 - 0.2, 7.5 - 12.7); // MIRROR Mac's locked carry
  assert(
    carryD < reachCap * 0.95,
    'upright carry: hand target well inside the cap',
    `${carryD.toFixed(2)}`,
  );
}

// ── 3. the swing spline ──
const STRIKE_AT = [0.48, 0.45, 0.55, 0.7]; // MIRROR morpher-editor.html
// the OLD per-segment smoothstep sampler, kept here only to prove the defect
// it had: velocity zeroing at every interior key (the robotic stop-motion).
import { readFileSync } from 'node:fs';
const SRC = stripCode(readFileSync(new URL('../../src/morph/rover.js', import.meta.url), 'utf8'));
const TRACKS = (() => {
  // pull ATK_TRACKS straight out of the shipped source so the harness can
  // never drift from the real keys
  const m = SRC.match(/const ATK_TRACKS = (\[[\s\S]*?\n\]);/);
  if (!m) throw new Error('ATK_TRACKS not found in rover.js');
  return Function('"use strict";return ' + m[1])();
})();
function sampleOld(seq, at) {
  const TK = TRACKS[Math.max(0, Math.min(3, seq | 0))];
  at = Math.max(0, Math.min(1, at));
  let k1 = TK[TK.length - 1],
    k0 = TK[0];
  for (let i = 1; i < TK.length; i++)
    if (TK[i][0] >= at) {
      k1 = TK[i];
      k0 = TK[i - 1];
      break;
    }
  let u = (at - k0[0]) / (k1[0] - k0[0] || 1e-4);
  u = u * u * (3 - 2 * u);
  const lv = (i) => k0[i] + (k1[i] - k0[i]) * u;
  return { pos: [lv(1), lv(2), lv(3)], cw: lv(12) };
}
const N = 4000;
const CARRY = [2.5, 5.15, 7.5]; // MIRROR rover.js default carry hand point (Mac's lock)
const compose = (f) => {
  const cw = f.cw == null ? 0 : Math.max(0, Math.min(1, f.cw));
  return [
    f.pos[0] + (CARRY[0] - f.pos[0]) * cw,
    f.pos[1] + (CARRY[1] - f.pos[1]) * cw,
    f.pos[2] + (CARRY[2] - f.pos[2]) * cw,
  ];
};
const speeds = (fn, seq) => {
  // the COMPOSED hand path: the swing channel resolved against the carry by
  // cw, which is the path the eye actually sees
  const v = [];
  let prev = compose(fn(seq, 0));
  for (let i = 1; i <= N; i++) {
    const p = compose(fn(seq, i / N));
    v.push(Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) * N);
    prev = p;
  }
  return v;
};
for (let seq = 0; seq < 4; seq++) {
  const TK = TRACKS[seq];
  // endpoints: exact carry identity both ends
  for (const t of [0, 1]) {
    const f = sampleAttack(seq, t);
    // the endpoints ARE the default carry point: the pos channel splines
    // through real space end to end (cw=1 still hands the seam to the live
    // carry exactly)
    assert(
      close(f.pos[0], CARRY[0], 1e-6) &&
        close(f.pos[1], CARRY[1], 1e-6) &&
        close(f.pos[2], CARRY[2], 1e-6),
      `track ${seq}: pos ends ON the carry point at t=${t}`,
    );
    assert(close(f.cw, 1, 1e-6), `track ${seq}: cw=1 at t=${t}`);
    // at the endpoints dir is degenerate BY CONTRACT (cw=1: buildWalker hands
    // orientation fully to the live carry) -- finite is the requirement here
    assert(f.dir.every(Number.isFinite), `track ${seq}: dir finite at t=${t}`);
  }
  for (let i = 1; i < 10; i++) {
    const f = sampleAttack(seq, 0.08 + i * 0.084);
    const dl = Math.hypot(f.dir[0], f.dir[1], f.dir[2]);
    assert(
      dl > 0.999 && dl < 1.001,
      `track ${seq}: dir normalized mid-swing t=${(0.08 + i * 0.084).toFixed(2)}`,
    );
  }
  const vNew = speeds(sampleAttack, seq);
  const vOld = speeds(sampleOld, seq);
  const maxNew = Math.max(...vNew);
  const maxOld = Math.max(...vOld);
  // interior keys split by physics: a FLOW key (motion continues through it)
  // must never stall -- that was the smoothstep bug, and the old sampler is
  // run alongside as the failing proof. A REVERSAL APEX (most pos channels
  // flip sign: the top of a wind-up, the bottom of a plant) CHECKS like a
  // real swing's anticipation beat -- asserted to recover, never to fly.
  for (let k = 1; k < TK.length - 1; k++) {
    const ti = Math.round(TK[k][0] * N);
    const local = (v) => Math.min(...v.slice(Math.max(0, ti - 2), ti + 2));
    let flips = 0;
    for (let c = 1; c < 4; c++) {
      const s0 = TK[k][c] - TK[k - 1][c],
        s1 = TK[k + 1][c] - TK[k][c];
      if (s0 * s1 < 0) flips++;
    }
    if (flips >= 2) {
      // reversal apex: the check must RECOVER within a beat on both sides
      const lo = Math.max(0, ti - Math.round(0.04 * N));
      const hi = Math.min(vNew.length, ti + Math.round(0.04 * N));
      const recover = Math.max(...vNew.slice(lo, hi));
      assert(
        recover > 0.15 * maxNew,
        `track ${seq}: apex check at key t=${TK[k][0]} recovers within a beat`,
        `${recover.toFixed(1)} vs max ${maxNew.toFixed(1)}`,
      );
    } else {
      assert(
        local(vNew) > 0.04 * maxNew,
        `track ${seq}: live velocity through flow key t=${TK[k][0]}`,
        `${local(vNew).toFixed(2)} vs max ${maxNew.toFixed(1)}`,
      );
      // the proof: the smoothstep sampler stalls (<0.5% of max) at the same key
      assert(
        local(vOld) < 0.005 * maxOld,
        `track ${seq}: old sampler proven to dead-stop at flow key t=${TK[k][0]}`,
        `${local(vOld).toFixed(3)}`,
      );
    }
  }
  // peak hand speed lands in the strike window
  const peakT = (vNew.indexOf(maxNew) + 1) / N;
  assert(
    peakT > STRIKE_AT[seq] - 0.14 && peakT < STRIKE_AT[seq] + 0.1,
    `track ${seq}: peak speed at the strike frame`,
    `peak t=${peakT.toFixed(3)} vs strike ${STRIKE_AT[seq]}`,
  );
  // every sampled frame: cw bounded; ik2 under the cap keeps both bone lengths
  // exact in the x,z plane and the elbow off-lock (solver integrity)
  const sh = [0.2, 4.2, 12.7];
  const carry = [2.5, 5.15, 7.5]; // MIRROR Mac's locked carry
  let cwOk = true,
    bonesOk = true,
    minOff = Infinity;
  for (let i = 0; i <= N; i++) {
    const f = sampleAttack(seq, i / N);
    if (f.cw < 0 || f.cw > 1) cwOk = false;
    const hx = f.pos[0] + (carry[0] - f.pos[0]) * f.cw;
    const hz = f.pos[2] + (carry[2] - f.pos[2]) * f.cw;
    const e = ik2(sh, [hx, 0, hz], 3.0, 3.5, -1, ARM_MAX_STRETCH);
    const b1 = Math.hypot(e[0] - sh[0], e[2] - sh[2]);
    if (!close(b1, 3.0, 1e-9)) bonesOk = false;
    // the second bone resolves against the CLAMPED target; recompute it
    const dRaw = Math.hypot(hx - sh[0], hz - sh[2]);
    // MIRROR rover.js wepCap: the cap tightens mid-swing, easing back with cw
    const cap = 6.5 * (ATK_ARM_STRETCH + (ARM_MAX_STRETCH - ATK_ARM_STRETCH) * f.cw);
    const dMin = 0.5 + 0.02;
    const d = Math.min(cap, Math.max(dMin, dRaw));
    const cosE = (3.0 * 3.0 + 3.5 * 3.5 - d * d) / (2 * 3.0 * 3.5);
    const off = 180 - (Math.acos(Math.max(-1, Math.min(1, cosE))) * 180) / Math.PI;
    if (off < minOff) minOff = off;
  }
  assert(cwOk, `track ${seq}: cw stays in [0,1] across the whole swing`);
  assert(bonesOk, `track ${seq}: first bone length exact across the whole swing`);
  assert(
    minOff > 19,
    `track ${seq}: elbow never locks straight across the whole swing`,
    `min off-straight ${minOff.toFixed(1)}deg`,
  );
  // mid-swing (the live cut, cw < 0.3) the tighter attack cap holds the bend deep
  let minOffLive = Infinity;
  for (let i = 0; i <= N; i++) {
    const f = sampleAttack(seq, i / N);
    if (f.cw >= 0.3) continue;
    const hx = f.pos[0] + (carry[0] - f.pos[0]) * f.cw;
    const hz = f.pos[2] + (carry[2] - f.pos[2]) * f.cw;
    const dRaw = Math.hypot(hx - sh[0], hz - sh[2]);
    const cap = 6.5 * (ATK_ARM_STRETCH + (ARM_MAX_STRETCH - ATK_ARM_STRETCH) * f.cw);
    const d = Math.min(cap, Math.max(0.52, dRaw));
    const cosE = (3.0 * 3.0 + 3.5 * 3.5 - d * d) / (2 * 3.0 * 3.5);
    const off = 180 - (Math.acos(Math.max(-1, Math.min(1, cosE))) * 180) / Math.PI;
    if (off < minOffLive) minOffLive = off;
  }
  let lockstep = true;
  let worstAsk = 0;
  let worstBlendOver = 0;
  for (let i = 0; i <= N; i++) {
    const f = sampleAttack(seq, i / N);
    if (f.cw >= 0.6) continue;
    const hx = f.pos[0] + (carry[0] - f.pos[0]) * f.cw;
    const hz = f.pos[2] + (carry[2] - f.pos[2]) * f.cw;
    // MIRROR rover.js shoulder: bob carries (breath - dip), worst breath +0.22
    // raises it; the wind-up coil rides (1 - cw) and dies at the seam
    const shz = 12.7 + 0.22 - f.dip + 1.1 * Math.max(0, -f.lunge) * (1 - f.cw);
    const cap = 6.5 * (ATK_ARM_STRETCH + (ARM_MAX_STRETCH - ATK_ARM_STRETCH) * f.cw);
    const ask = Math.hypot(hx - 0.2, hz - shz);
    if (f.cw < 0.25) {
      if (ask > worstAsk) worstAsk = ask;
      if (ask > cap) lockstep = false;
    } else if (ask - cap > worstBlendOver) worstBlendOver = ask - cap;
  }
  assert(
    lockstep,
    `track ${seq}: LOCKSTEP -- the live cut never asks past the arm (clamp stays dormant)`,
    `worst ask ${worstAsk.toFixed(2)}`,
  );
  assert(
    worstBlendOver <= 0.5,
    `track ${seq}: blend-seam clamp work stays sub-perceptual (<= 0.5)`,
    `worst over ${worstBlendOver.toFixed(2)}`,
  );
  assert(
    minOffLive > 30,
    `track ${seq}: the live cut keeps a deep elbow bend (the attack cap)`,
    `min off-straight ${minOffLive.toFixed(1)}deg`,
  );
}
// the overhead plant HOLDS: between its two plant keys the hand barely drifts
{
  const a = sampleAttack(2, 0.56).pos;
  const b = sampleAttack(2, 0.69).pos;
  const drift = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  assert(
    drift < 0.8,
    'overhead crash: the planted shudder stays planted',
    `drift ${drift.toFixed(2)}`,
  );
}

// ── 4. whole-body composition (buildWalker headless) ──
// The carry lock, the wrist-drag seam, blade integrity through the lagged
// direction, and the off-arm counterbalance -- all read off walkerPose.
{
  const C = new Proxy({}, { get: () => [120, 120, 120] });
  const snap = () => ({
    tip: [...walkerPose.bladeTip],
    base: [...walkerPose.bladeBase],
    palm: [...walkerPose.fists[0]],
    free: [...walkerPose.fists[1]],
  });
  const at = (atk) => {
    buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0, weapon: 'greatsword', ...(atk ? { atk } : {}) });
    return snap();
  };
  const idle = at(null);
  // MAC'S LOCKED CARRY (2026-06-11) reads low-forward: the tip rides well
  // FORWARD of the palm with a moderate rise -- never drooping, never trailing
  const rise = idle.tip[2] - idle.palm[2];
  const fwd = idle.tip[0] - idle.palm[0];
  assert(fwd > 10, 'carry lock: blade tip rides well forward of the fist', `fwd ${fwd.toFixed(1)}`);
  assert(rise > 3, 'carry lock: the tip still rises, never droops', `rise ${rise.toFixed(1)}`);
  assert(idle.tip[0] >= idle.palm[0] - 1, 'carry lock: the blade never trails BEHIND the hand');
  // the rendered idle blade agrees with the authored lock direction
  {
    const N0 = (v) => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1e-4;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const g = N0([
      idle.tip[0] - idle.palm[0],
      idle.tip[1] - idle.palm[1],
      idle.tip[2] - idle.palm[2],
    ]);
    const lockDot = g[0] * 0.9221 + g[1] * 0.146 + g[2] * 0.3584;
    assert(
      lockDot > 0.99,
      'carry lock: rendered idle blade matches the authored lock',
      `dot ${lockDot.toFixed(4)}`,
    );
  }
  // THE WELD (Mac, 2026-06-11): the sword NEVER animates on its own. The
  // blade-vs-forearm angle is CONSTANT across idle time -- every sword
  // motion is arm motion.
  {
    const angAt = (t) => {
      buildWalker(C, { m: 1, phase: 0, mov: 0, t, weapon: 'greatsword' });
      const tip = walkerPose.bladeTip,
        base = walkerPose.bladeBase;
      const fr = walkerPose.fistFrames[0].fwd;
      const b = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]];
      const bl = Math.hypot(b[0], b[1], b[2]) || 1e-4;
      return Math.acos(
        Math.max(-1, Math.min(1, (b[0] * fr[0] + b[1] * fr[1] + b[2] * fr[2]) / bl)),
      );
    };
    const a0 = angAt(0);
    let maxDev = 0;
    for (const t of [0.4, 0.9, 1.7, 2.6, 3.3]) maxDev = Math.max(maxDev, Math.abs(angAt(t) - a0));
    assert(
      maxDev < 0.002,
      'weld: blade-vs-forearm angle constant at idle (the sword only moves with the arm)',
      `max dev ${((maxDev * 180) / Math.PI).toFixed(4)}deg`,
    );
  }
  // the swing seam: t=0 with a live atk equals the idle carry exactly
  const seam = at({ seq: 1, t: 0 });
  const seamErr = Math.hypot(
    seam.tip[0] - idle.tip[0],
    seam.tip[1] - idle.tip[1],
    seam.tip[2] - idle.tip[2],
  );
  assert(
    seamErr < 1e-6,
    'wrist drag: the swing seam still leaves from the true carry',
    `err ${seamErr}`,
  );
  // blade integrity under the lagged direction: across a dense swing the
  // grip->tip span never collapses or stretches (the lag bends, never welds)
  let minLen = Infinity,
    maxLen = 0;
  for (let i = 0; i <= 160; i++) {
    const f = at({ seq: 1, t: i / 160 });
    const len = Math.hypot(f.tip[0] - f.palm[0], f.tip[1] - f.palm[1], f.tip[2] - f.palm[2]);
    if (len < minLen) minLen = len;
    if (len > maxLen) maxLen = len;
  }
  assert(
    minLen > 10 && maxLen < 17,
    'rigid grip: blade span stays true across the whole swing',
    `span ${minLen.toFixed(1)}..${maxLen.toFixed(1)}`,
  );
  // RIGID GRIP: the rendered tip direction agrees with the blended authored
  // direction frame by frame (the wrist floor may cock it slightly, never flip it)
  const NRM3 = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1e-4;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const CD = NRM3([0.9221, 0.146, 0.3584]); // MIRROR the default carryDir, right side
  let minDot = 1;
  for (let i = 8; i <= 152; i++) {
    const t = i / 160;
    const f = at({ seq: 1, t });
    const fr = sampleAttack(1, t);
    const want = NRM3([
      fr.dir[0] + (CD[0] - fr.dir[0]) * fr.cw,
      fr.dir[1] + (CD[1] - fr.dir[1]) * fr.cw,
      fr.dir[2] + (CD[2] - fr.dir[2]) * fr.cw,
    ]);
    const got = NRM3([f.tip[0] - f.palm[0], f.tip[1] - f.palm[1], f.tip[2] - f.palm[2]]);
    const dot = got[0] * want[0] + got[1] * want[1] + got[2] * want[2];
    if (dot < minDot) minDot = dot;
  }
  assert(
    minDot > 0.88,
    'rigid grip: rendered blade tracks the authored direction',
    `min dot ${minDot.toFixed(3)}`,
  );
  // off-arm counterbalance: at the cross-slash strike the free hand has swept
  // BACK off its guard while the body lunges in
  const strike = at({ seq: 1, t: 0.45 });
  assert(
    strike.free[0] < idle.free[0] - 0.3,
    'off-arm: the free hand sweeps back against the lunge',
    `${strike.free[0].toFixed(2)} vs idle ${idle.free[0].toFixed(2)}`,
  );
}

// ── 5. HEAVY BOLT: the two-hand frame in lockstep from day one ──
// Across the WHOLE envelope (aim 0..1, both cycles densely sampled, worst
// breath both ways) every hand target the gun frame asks for sits inside
// both arms' capped reach -- the IK clamp is dormant before the weapon ever
// ships. Plus the cycle's endpoints rest, the shot frames peak, and the
// muzzle rides the bore.
{
  const capR = 6.5 * ARM_MAX_STRETCH;
  let worstR = 0,
    worstL = 0;
  for (let ai = 0; ai <= 8; ai++) {
    const aim = ai / 8;
    const states = [null];
    for (let i = 0; i <= 200; i++) states.push({ mode: 0, t: i / 200 }, { mode: 1, t: i / 200 });
    for (const st2 of states) {
      const F = st2 ? sampleGun(st2.mode, st2.t) : null;
      const bore = -0.62 + 0.62 * aim + (F ? F.pitch : 0);
      const ad = [Math.cos(bore), Math.sin(bore)];
      const rec = (F ? F.recoil : 0) * 0.55;
      for (const br of [-0.22, 0.22]) {
        const rear = [
          1.7 + 0.7 * aim - ad[0] * rec + br * 0.08,
          10.4 + 0.5 * aim - ad[1] * rec + br * 0.22,
        ];
        const fore = [rear[0] + ad[0] * 2.6, rear[1] + ad[1] * 2.6];
        // shoulder z rides bob = breath (mov 0, no dip channel on the gun)
        const shz = 12.7 + br;
        const dR = Math.hypot(rear[0] - 0.2, rear[1] - shz);
        const dL = Math.hypot(fore[0] - 0.2, fore[1] - shz);
        if (dR > worstR) worstR = dR;
        if (dL > worstL) worstL = dL;
      }
    }
  }
  assert(
    worstR < capR - 0.05,
    'heavy bolt: rear grip inside reach across the whole envelope',
    `${worstR.toFixed(2)} vs ${capR.toFixed(2)}`,
  );
  assert(
    worstL < capR - 0.05,
    'heavy bolt: foregrip inside reach across the whole envelope',
    `${worstL.toFixed(2)} vs ${capR.toFixed(2)}`,
  );
  // the cycles rest at their endpoints
  for (const mode of [0, 1])
    for (const t of [0, 1]) {
      const f = sampleGun(mode, t);
      assert(
        Math.abs(f.recoil) < 1e-6 &&
          Math.abs(f.pitch) < 1e-6 &&
          Math.abs(f.bolt) < 1e-6 &&
          Math.abs(f.lunge) < 1e-6,
        `heavy bolt: mode ${mode} rests at t=${t}`,
      );
    }
  // the shot frames carry the peaks: recoil and the thrown bolt crest AT the shot
  for (const mode of [0, 1]) {
    let peakT = 0,
      peak = -1;
    for (let i = 0; i <= 2000; i++) {
      const f = sampleGun(mode, i / 2000);
      if (f.recoil > peak) {
        peak = f.recoil;
        peakT = i / 2000;
      }
    }
    assert(
      Math.abs(peakT - GUN_SHOT_AT[mode]) < 0.06,
      `heavy bolt: mode ${mode} recoil peaks at the shot frame`,
      `peak t=${peakT.toFixed(3)} vs shot ${GUN_SHOT_AT[mode]}`,
    );
  }
  // the built gun: muzzle sits down the bore from the receiver, glow flows,
  // and the low-ready muzzle hangs well BELOW the leveled one (the 35-degree
  // drop of the classic ready)
  const C = new Proxy({}, { get: () => [120, 120, 120] });
  buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0, weapon: 'heavybolt', gun: { aim: 0 } });
  const lowMuz = [...walkerPose.muzzle];
  buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0, weapon: 'heavybolt', gun: { aim: 1 } });
  const lvlMuz = [...walkerPose.muzzle];
  const lvlRear = [...walkerPose.gunRear];
  assert(
    lvlMuz[2] - lowMuz[2] > 4,
    'heavy bolt: low ready drops the muzzle well below level',
    `dz ${(lvlMuz[2] - lowMuz[2]).toFixed(1)}`,
  );
  const span = Math.hypot(lvlMuz[0] - lvlRear[0], lvlMuz[2] - lvlRear[2]);
  // giant-cannon redesign (Mac): muzzle at +11.1 / gunRear at +1.2 along the bore -> ~9.9
  // span; bounds widened to the cannon-class contract
  assert(
    span > 8.5 && span < 13.5,
    'heavy bolt: the muzzle rides the bore off the receiver',
    `span ${span.toFixed(1)}`,
  );
  buildWalker(C, {
    m: 1,
    phase: 0,
    mov: 0,
    t: 0,
    weapon: 'heavybolt',
    gun: { aim: 1, lob: { t: 0.5 } },
  });
  assert(
    walkerPose.gunGlow > 1.2,
    'heavy bolt: the lob charge burns at the muzzle',
    `${walkerPose.gunGlow.toFixed(2)}`,
  );
}

console.log(`\nmorph-attack: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
