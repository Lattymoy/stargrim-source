// ── THE ROOM LIBRARY ─────────────────────────────────────────────────────────────────────
// Moved from prototypes/ into src/ (Cavern Integration Arc, Phase A). It had always been a
// real module rather than prototype scaffolding -- the composite's own tests import it -- but
// while it lived under prototypes/ the GAME could not, and a cavern built from a seed needs
// its rooms. Nothing about the generation changed in the move.
// Shared procedural room-module generators -- the single source of truth for both
// prototypes/block-builder.html (room authoring) and prototypes/layout-builder.html
// (layout + walk). Previously this logic was duplicated in both files and had drifted
// (the layout-builder copy grew a `type` param the block-builder copy lacked). Pure
// geometry: no DOM, no renderer state.
//
// Block format produced: { type, gw, gh, floor, cells (0/1 floor mask), ports[] }.

// Block-shaping constants pinned to the locked cavern renderer. Shared so the floor
// depth + generated port/corridor width have one source.
export const FLOOR = -13; // painted floor depth
export const PORT_CELLS = 16; // generated spine / port width in cells (~the locked corridor width)

export const MODULES = ['cave', 'warren', 'chamber', 'hall', 'rift', 'hub'];
// EVERY ROOM OPENS ON ALL FOUR EDGES (Mac 2026-07-20: "do it"). Only `hub` used to carry L
// and R; the rest were T/B, so a chain built without a hub had exactly two free ports -- the
// first room's top and the last room's bottom -- and the bottom one faces away from a camera
// whose yaw is fixed. No amount of ranking could conjure a third, so a quarter of every
// cavern's mouths were unusable by construction.
// This is not only a port list: carveSpines cuts a spine to each edge it is given, so a room
// that opens L/R gains a lateral spine through its middle. Rooms are crossed now rather than
// columned, which is a real change to how they read -- and the reason this was Mac's call and
// not mine.
const ALL_EDGES = ['T', 'B', 'L', 'R'];

// carve a floor spine of port width through the grid on the active edges, so the
// top-center / bottom-center (and L/R) ports always connect to the room body.
function carveSpines(g, gw, gh, edges) {
  const cx = gw >> 1,
    cy = gh >> 1,
    hs = PORT_CELLS >> 1;
  if (edges.includes('T') || edges.includes('B'))
    for (let y = 0; y < gh; y++)
      for (let x = cx - hs; x <= cx + hs; x++) if (x >= 0 && x < gw) g[y * gw + x] = 1;
  if (edges.includes('L') || edges.includes('R'))
    for (let x = 0; x < gw; x++)
      for (let y = cy - hs; y <= cy + hs; y++) if (y >= 0 && y < gh) g[y * gw + x] = 1;
}

// keep only the floor region connected to the center (drops detached pockets).
function keepConn(g, gw, gh) {
  const cx = gw >> 1,
    cy = gh >> 1,
    out = new Uint8Array(gw * gh);
  if (!g[cy * gw + cx]) return out;
  const st = [[cx, cy]];
  out[cy * gw + cx] = 1;
  while (st.length) {
    const [x, y] = st.pop();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
      if (g[ny * gw + nx] && !out[ny * gw + nx]) {
        out[ny * gw + nx] = 1;
        st.push([nx, ny]);
      }
    }
  }
  return out;
}

function portsFor(edges, gw, gh) {
  const cx = gw >> 1,
    cy = gh >> 1,
    ps = [];
  if (edges.includes('T')) ps.push({ edge: 'T', pos: cx, width: PORT_CELLS });
  if (edges.includes('B')) ps.push({ edge: 'B', pos: cx, width: PORT_CELLS });
  if (edges.includes('L')) ps.push({ edge: 'L', pos: cy, width: PORT_CELLS });
  if (edges.includes('R')) ps.push({ edge: 'R', pos: cy, width: PORT_CELLS });
  return ps;
}

function pack(g, gw, gh, edges, type) {
  carveSpines(g, gw, gh, edges);
  return {
    type,
    gw,
    gh,
    floor: FLOOR,
    cells: Array.from(keepConn(g, gw, gh)),
    ports: portsFor(edges, gw, gh),
  };
}

// ── THE ROOMS ARE SEEDED (Cavern Integration Arc, Phase 0) ──────────────────────────────
// Every roller in this file used Math.random(), so the same seed never produced the same
// dungeon -- only the same ARRANGEMENT of freshly-rolled rooms. Two boots with an identical
// seed field measured different encounter anchors, which makes the extraction oracle
// impossible (a frame you cannot reproduce is a frame you cannot diff) and makes the arc's
// "a cave is a place, not a roll" impossible along with it. A room is now a pure function of
// its seed.
export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function caRoom(gw, gh, fill, passes, edges, type, rnd) {
  let g = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const b = x === 0 || y === 0 || x === gw - 1 || y === gh - 1;
      g[y * gw + x] = b ? 0 : rnd() > fill ? 1 : 0;
    }
  for (let p = 0; p < passes; p++) {
    const n = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        let w = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx,
              ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) {
              w++;
              continue;
            }
            if (!g[ny * gw + nx]) w++;
          }
        n[y * gw + x] = w >= 5 ? 0 : 1;
      }
    g = n;
  }
  return pack(g, gw, gh, edges, type);
}

function blobRoom(gw, gh, noiseAmt, edges, type, rnd) {
  const g = new Uint8Array(gw * gh),
    cx = gw / 2,
    cy = gh / 2,
    rx = gw / 2 - 2,
    ry = gh / 2 - 2;
  const ph = rnd() * 6.28,
    ph2 = rnd() * 6.28;
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const a = Math.atan2(y - cy, x - cx);
      const wob = 1 + noiseAmt * (0.6 * Math.sin(a * 3 + ph) + 0.4 * Math.sin(a * 5 + ph2));
      const dx = (x - cx) / (rx * wob),
        dy = (y - cy) / (ry * wob);
      g[y * gw + x] = dx * dx + dy * dy <= 1 ? 1 : 0;
    }
  return pack(g, gw, gh, edges, type);
}

function riftRoom(gw, gh, rough, type, rnd) {
  const g = new Uint8Array(gw * gh),
    cx = gw / 2,
    base = gw * 0.16,
    amp = gw * 0.16 * (0.6 + rough);
  const ph = rnd() * 6.28,
    ph2 = rnd() * 6.28;
  for (let y = 0; y < gh; y++) {
    const t = y / gh;
    const half =
      base + amp * (0.5 + 0.5 * (0.5 * Math.sin(t * 9 + ph) + 0.5 * Math.sin(t * 17 + ph2)));
    for (let x = 0; x < gw; x++) if (Math.abs(x - cx) <= half) g[y * gw + x] = 1;
  }
  return pack(g, gw, gh, ALL_EDGES, type);
}

function hubRoom(size, type, rnd) {
  const gw = size,
    gh = size,
    g = new Uint8Array(gw * gh),
    cx = gw / 2,
    cy = gh / 2,
    r = size * 0.4,
    ph = rnd() * 6.28;
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const a = Math.atan2(y - cy, x - cx);
      const wob = 1 + 0.18 * Math.sin(a * 4 + ph);
      if (Math.hypot(x - cx, y - cy) <= r * wob) g[y * gw + x] = 1;
    }
  return pack(g, gw, gh, ['T', 'B', 'L', 'R'], type);
}

// kind -> a packed block. type defaults by kind (hub -> junction, else arena); pass
// typeOverride to force a type (block-builder hands its UI-selected blockType so its
// generated-block typing is unchanged by the dedup).
export function genModuleRoom(kind, size, rough, typeOverride, seed = 1) {
  const t = typeOverride || (kind === 'hub' ? 'junction' : 'arena');
  // one stream per room, from its own seed: the same seed yields the same room, every time
  // and in every caller -- which is what makes a cavern a place rather than a roll
  const rnd = mulberry32(seed >>> 0 || 1);
  if (kind === 'cave') return caRoom(size, size, 0.4, 4 + Math.round(rough * 2), ALL_EDGES, t, rnd);
  if (kind === 'warren')
    return caRoom(size, size, 0.48, 2 + Math.round(rough * 2), ALL_EDGES, t, rnd);
  if (kind === 'chamber')
    return blobRoom(
      Math.round(size * 1.4),
      Math.round(size * 1.3),
      0.22 + rough * 0.2,
      ALL_EDGES,
      t,
      rnd,
    );
  if (kind === 'hall')
    return blobRoom(
      Math.round(size * 1.7),
      Math.round(size * 0.9),
      0.16 + rough * 0.16,
      ALL_EDGES,
      t,
      rnd,
    );
  if (kind === 'rift')
    return riftRoom(Math.round(size * 0.55), Math.round(size * 1.8), rough, t, rnd);
  return hubRoom(Math.round(size * 1.2), t, rnd);
}
