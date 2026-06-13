// morph occlusion audit — does the mean-depth painter sort misorder faces
// under rotation (the vessel's detail-pop bug)? For each form across a full
// heading sweep, rasterize the same faces twice with rover.js's EXACT
// projection: (a) painter order (the live renderer's sort), (b) per-pixel
// z-buffer (ground truth). A pixel where the painter's winning face is
// GENUINELY deeper than the z winner (beyond coplanar epsilon) is a real
// misorder — the class of bug that pops details in and out as the heading
// moves face means across each other.
// Pure node. Run: node test-harness/capture/morph-occlusion-audit.mjs
import { makePalette, buildRover, buildWalker, buildShip } from '../../prototypes/rover.js';

const TILT = 0.92;
const ct = Math.cos(TILT), st = Math.sin(TILT);
const W = 168, H = 126, SC = 3.4, CX = W / 2, CY = H * 0.6;
const EPS = 0.05; // genuine depth separation: beyond any coplanar tie

function project(faces, headingDeg) {
  const heading = (headingDeg * Math.PI) / 180;
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const out = [];
  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi];
    // rover.js rot with pitch=roll=0: heading only
    const rN = [f.n[0] * ch - f.n[1] * sh, f.n[0] * sh + f.n[1] * ch, f.n[2]];
    if (rN[1] * ct + rN[2] * st < -0.03) continue; // the live cull
    const scr = [], pd = [];
    let dep = 0;
    for (const p of f.p) {
      const rx = p[0] * ch - p[1] * sh,
        ry = p[0] * sh + p[1] * ch,
        rz = p[2];
      const d = ry * ct + rz * st;
      dep += d;
      pd.push(d);
      scr.push([CX + rx * SC, CY + (ry * ct - rz * st) * SC]);
    }
    out.push({ fi, scr, pd, dep: Math.round((dep / f.p.length) * 128), i: out.length });
  }
  return out;
}

// raster one face's triangles; cb(pixelIndex, depth) decides the write
function raster(d, cb) {
  const S = d.scr, P = d.pd;
  for (let t = 1; t < S.length - 1; t++) {
    let p0 = S[0], p1 = S[t], p2 = S[t + 1];
    let d0 = P[0], d1 = P[t], d2 = P[t + 1];
    let area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
    if (area < 0) {
      const tp = p1; p1 = p2; p2 = tp;
      const td = d1; d1 = d2; d2 = td;
      area = -area;
    }
    if (area < 1e-6) continue;
    const inv = 1 / area;
    const x0 = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
    const y0 = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
    for (let y = y0; y <= y1; y++) {
      const cy = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const cx = x + 0.5;
        const w0 = (p2[0] - p1[0]) * (cy - p1[1]) - (p2[1] - p1[1]) * (cx - p1[0]);
        if (w0 < 0) continue;
        const w1 = (p0[0] - p2[0]) * (cy - p2[1]) - (p0[1] - p2[1]) * (cx - p2[0]);
        if (w1 < 0) continue;
        const w2 = area - w0 - w1;
        if (w2 < 0) continue;
        cb(y * W + x, (w0 * d0 + w1 * d1 + w2 * d2) * inv);
      }
    }
  }
}

function auditForm(name, faces) {
  let worst = { heading: -1, bad: 0 };
  let totalBad = 0, headingsWithBad = 0;
  const pairCount = new Map(); // "painterFi>zFi" -> px (sampled at worst heading later)
  for (let hd = 0; hd < 360; hd += 5) {
    const dr = project(faces, hd);
    // ground truth z pass
    const zd = new Float32Array(W * H).fill(-1e9);
    const zw = new Int32Array(W * H).fill(-1);
    for (const d of dr)
      raster(d, (q, pz) => {
        if (pz > zd[q]) { zd[q] = pz; zw[q] = d.fi; }
      });
    // painter pass: the live sort, last write wins
    const pw = new Int32Array(W * H).fill(-1);
    const pdep = new Float32Array(W * H).fill(-1e9);
    const sorted = [...dr].sort((a, b) => a.dep - b.dep || a.i - b.i);
    for (const d of sorted)
      raster(d, (q, pz) => { pw[q] = d.fi; pdep[q] = pz; });
    // misorder: painter winner genuinely deeper than the z winner
    let bad = 0;
    const pairs = new Map();
    for (let q = 0; q < W * H; q++) {
      if (pw[q] < 0 || zw[q] < 0 || pw[q] === zw[q]) continue;
      if (zd[q] - pdep[q] > EPS) {
        bad++;
        const k = pw[q] + '>' + zw[q];
        pairs.set(k, (pairs.get(k) || 0) + 1);
      }
    }
    totalBad += bad;
    if (bad > 0) headingsWithBad++;
    if (bad > worst.bad) worst = { heading: hd, bad, pairs };
  }
  console.log(
    `${name}: misordered px total=${totalBad} | headings affected=${headingsWithBad}/72 | worst=${worst.bad}px @ heading ${worst.heading}`,
  );
  if (worst.pairs) {
    const top = [...worst.pairs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    for (const [k, n] of top) {
      const [pf, zf] = k.split('>').map(Number);
      console.log(
        `   worst-heading pair: face#${pf} drawn over face#${zf} (${n}px)  colors b=${JSON.stringify(faces[pf].b).slice(0, 40)} over ${JSON.stringify(faces[zf].b).slice(0, 40)}`,
      );
    }
  }
  return totalBad;
}

const C = makePalette('ALLIANCE');
const forms = {
  buggy: buildRover(C),
  bot: buildWalker(C, { m: 1, phase: 0, mov: 0, t: 0 }),
  ship: buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }),
};
let grand = 0;
for (const [name, faces] of Object.entries(forms)) grand += auditForm(name, faces);
console.log(grand === 0 ? 'CLEAN: painter matches z ground truth everywhere' : 'MISORDERING CONFIRMED');
