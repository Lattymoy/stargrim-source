// Compare two oracle captures. Both frames must be byte-identical -- there is no tolerance
// anywhere in here, deliberately (see cavern-frame.mjs for the frame that was removed rather
// than given one).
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
  const pct = (100 * d) / N;
  if (d !== 0) bad++;
  console.log(
    `  ${names[f].padEnd(9)} ${String(d).padStart(7)} bytes  ${pct.toFixed(2)}%  ` +
      (d === 0 ? 'EXACT' : 'MOVED'),
  );
}
console.log(bad ? '\nTHE PICTURE MOVED' : '\nthe picture holds');
process.exit(bad ? 1 : 0);
