// Compare two oracle captures.
//
// terrain + entrance: BYTE-IDENTICAL, no tolerance. That is what a slice is diffed against.
//
// foes: not compared across captures at all. Bodies carry state that the wall clock touches
// before the freeze lands, and chasing it down went from 79 bytes to 35 to 60 without ever
// reaching zero -- so it is not a fact and is not treated as one. Instead it is checked
// against a CONTROL that sits inside the same capture: the terrain frame is the same camera
// with no bodies in it, so the pixels that differ between them ARE the foes. If an extraction
// stops drawing them, that count collapses. This is the discriminating test the ring never
// got -- there, no control existed and a colour detector fired as often on its absence.
import fs from 'node:fs';
const [a, b] = process.argv.slice(2);
const A = fs.readFileSync(a),
  B = fs.readFileSync(b);
const N = 270 * 480 * 4;
const names = ['terrain', 'entrance'];
let bad = 0;
for (let f = 0; f < 2; f++) {
  let d = 0;
  for (let i = f * N; i < (f + 1) * N; i++) if (A[i] !== B[i]) d++;
  if (d !== 0) bad++;
  console.log(
    `  ${names[f].padEnd(9)} ${String(d).padStart(7)} bytes  ${((100 * d) / N).toFixed(2)}%  ` +
      (d === 0 ? 'EXACT' : 'MOVED'),
  );
}
// the foes, against their control
const bodyPixels = (buf) => {
  let n = 0;
  for (let i = 0; i < N; i += 4) {
    const t = i,
      f = 2 * N + i;
    if (buf[t] !== buf[f] || buf[t + 1] !== buf[f + 1] || buf[t + 2] !== buf[f + 2]) n++;
  }
  return n;
};
const pa = bodyPixels(A),
  pb = bodyPixels(B);
const drew = pa > 400 && pb > 400;
const moved = Math.abs(pa - pb) > Math.max(pa, pb) * 0.25;
if (!drew || moved) bad++;
console.log(
  `  foes      ${String(pa).padStart(7)} px vs control (was ${pb})  ` +
    (!drew ? 'NOT DRAWING' : moved ? 'CHANGED SUBSTANTIALLY' : 'drawing, comparable'),
);
console.log(bad ? '\nTHE PICTURE MOVED' : '\nthe picture holds');
process.exit(bad ? 1 : 0);
