// Dungeon chain generator harness: for many seeds, assert
//  (1) every room is reachable from the spawn room (flood fill),
//  (2) all rooms sit inside the border walls,
//  (3) rooms are ordered west -> east and danger ramps monotonically,
//  (4) the chain uses the width budget (last room ends in the east third).
import { generateDungeon, TILE_FLOOR } from '../src/space/dungeonGen.js';

const W = 170, H = 44, HALL = 3;
let failures = 0;
for (let seed = 1; seed <= 50; seed++) {
  const d = generateDungeon(seed, W, H, HALL);
  const { tiles, rooms } = d;
  // bounds
  for (const r of rooms)
    if (r.x0 < 1 || r.y0 < 1 || r.x1 > W - 2 || r.y1 > H - 2) {
      console.error(`seed ${seed}: room out of bounds`, r);
      failures++;
    }
  // order + danger ramp
  for (let i = 1; i < rooms.length; i++) {
    if (rooms[i].x0 <= rooms[i - 1].x1) {
      console.error(`seed ${seed}: room ${i} not east of room ${i - 1}`);
      failures++;
    }
    if (rooms[i].danger < rooms[i - 1].danger) {
      console.error(`seed ${seed}: danger not monotonic at ${i}`);
      failures++;
    }
  }
  // flood fill from spawn centre
  const seen = new Set();
  const q = [[Math.floor(rooms[0].cx), Math.floor(rooms[0].cy)]];
  while (q.length) {
    const [x, y] = q.pop();
    const k = x + ',' + y;
    if (seen.has(k)) continue;
    if ((tiles[x]?.[y] ?? 1) !== TILE_FLOOR) continue;
    seen.add(k);
    q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  for (let i = 0; i < rooms.length; i++) {
    const k = Math.floor(rooms[i].cx) + ',' + Math.floor(rooms[i].cy);
    if (!seen.has(k)) {
      console.error(`seed ${seed}: room ${i} UNREACHABLE from spawn`);
      failures++;
    }
  }
  // width usage: the run should end in the east third of the map
  const last = rooms[rooms.length - 1];
  if (last.x1 < W * 0.66) {
    console.error(`seed ${seed}: chain ends at x=${last.x1} (< ${Math.floor(W * 0.66)}) - east budget wasted`);
    failures++;
  }
}
console.log(failures === 0 ? 'PASS: 50 seeds connected, ordered, in-bounds, full-width' : `FAIL: ${failures} problems`);
process.exit(failures === 0 ? 0 : 1);
