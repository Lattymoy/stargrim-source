// ── MORPH LIVERY STRIP — the coats for Mac's eye ─────────────────────────────
// Renders the six switch-liveries plus the issued ALLIANCE reference as
// painted-channel swatch rows. node tools/morph-livery-strip.mjs
import { createCanvas } from 'canvas';
import { writeFileSync } from 'node:fs';
import { liveryFor, makePalette } from '../src/morph/rover.js';

const coats = [['ISSUED (ALLIANCE)', makePalette('ALLIANCE')]];
const vs = [0.05, 0.22, 0.39, 0.55, 0.72, 0.9];
const names = ['DESERT', 'SPECTRE', 'CERBERUS', 'VERDE', 'MIDNIGHT', 'ROSEGOLD'];
vs.forEach((v, i) => coats.push([names[i], liveryFor({ v, body: { buggy: { family: 'D' } } })]));

const CH = ['hullT', 'hullB', 'hullD', 'gun', 'glass', 'light'];
const SW = 90,
  SH = 54,
  PAD = 8,
  LBL = 150;
const W = LBL + CH.length * (SW + PAD) + PAD;
const H = PAD + coats.length * (SH + PAD) + 26;
const c = createCanvas(W, H);
const g = c.getContext('2d');
g.fillStyle = '#0a0a14';
g.fillRect(0, 0, W, H);
g.font = '13px sans-serif';
for (let r = 0; r < coats.length; r++) {
  const [name, C] = coats[r];
  const y = PAD + r * (SH + PAD);
  g.fillStyle = '#ddd';
  g.fillText(name, 8, y + SH / 2 + 4);
  CH.forEach((k, i) => {
    g.fillStyle = `rgb(${C[k][0]},${C[k][1]},${C[k][2]})`;
    g.fillRect(LBL + i * (SW + PAD), y, SW, SH);
  });
}
g.fillStyle = '#888';
g.fillText('hull        accent      trim        metal       glass       light', LBL, H - 8);
writeFileSync('public/visual-changes/surface/morph-liveries.png', c.toBuffer('image/png'));
console.log('strip written: public/visual-changes/surface/morph-liveries.png');
