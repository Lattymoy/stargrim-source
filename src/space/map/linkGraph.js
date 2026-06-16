// ─────────────────────────────────────────────────────────────
// Link graph — the warp route network over a finite set of positioned nodes.
//
// "Mostly tree + a few loops": a minimum spanning tree backbone (so every node
// is reachable — no stranded systems) plus a handful of extra short edges
// (loops) that open alternate routes. Pure + deterministic — node positions are
// already seeded, MST ties break by lowest index, and loops are added
// shortest-first — so a given galaxy always yields the same routes.
//
// The warp model travels this graph (linked neighbours only; cost scales with
// hops; Piloting reveals it — the fog of war). See [[Warp & Travel]].
// ─────────────────────────────────────────────────────────────

/**
 * Build the route graph over `nodes` (each carrying {x, y}).
 * @param {Array<{x:number,y:number}>} nodes
 * @param {{ loopFrac?: number, coreSpokes?: number, coreIndex?: number }} [opts]
 *        loopFrac = extra loop edges as a fraction of node count (default 0.08).
 *        coreSpokes = min degree to guarantee for the core node (default 0 = off) —
 *        tops it up by linking its nearest unconnected nodes. coreIndex = which
 *        node is the core (default 0).
 * @returns {{ edges: Array<[number, number]>, adj: number[][] }}
 *        edges as [i, j] index pairs (i < j); adj = neighbour-index lists per node.
 */
export function buildLinkGraph(nodes, opts = {}) {
  const n = nodes.length;
  const adj = Array.from({ length: n }, () => []);
  const edges = [];
  if (n < 2) return { edges, adj };

  const loopFrac = opts.loopFrac != null ? opts.loopFrac : 0.08;
  const d2 = (i, j) => {
    const dx = nodes[i].x - nodes[j].x;
    const dy = nodes[i].y - nodes[j].y;
    return dx * dx + dy * dy;
  };
  const addEdge = (i, j) => {
    const a = i < j ? i : j;
    const b = i < j ? j : i;
    edges.push([a, b]);
    adj[a].push(b);
    adj[b].push(a);
  };

  // ── Prim's MST from node 0: repeatedly attach the unvisited node closest to
  // the growing tree. O(n^2), fine for the tens–low-hundreds of nodes here. ──
  const inTree = new Uint8Array(n);
  const best = new Float64Array(n);
  const from = new Int32Array(n);
  inTree[0] = 1;
  for (let j = 1; j < n; j++) {
    best[j] = d2(0, j);
    from[j] = 0;
  }
  for (let k = 1; k < n; k++) {
    let u = -1;
    let ud = Infinity;
    for (let j = 0; j < n; j++) {
      if (!inTree[j] && best[j] < ud) {
        ud = best[j];
        u = j;
      }
    }
    if (u === -1) break; // fully disconnected guard (cannot happen for finite points)
    inTree[u] = 1;
    addEdge(u, from[u]);
    for (let j = 0; j < n; j++) {
      if (!inTree[j]) {
        const dj = d2(u, j);
        if (dj < best[j]) {
          best[j] = dj;
          from[j] = u;
        }
      }
    }
  }

  // ── Loops: add the K shortest non-tree edges (alternate routes), capped in
  // length so they stay local rather than long crossing spans. ──
  const K = Math.round(n * loopFrac);
  if (K > 0 && edges.length) {
    const linked = new Set(edges.map(([a, b]) => a * n + b));
    const lens = edges.map(([a, b]) => Math.sqrt(d2(a, b))).sort((p, q) => p - q);
    const cap2 = (lens[lens.length >> 1] * 3) ** 2 || Infinity; // ~3× the median hop
    const cand = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (linked.has(i * n + j)) continue;
        const dd = d2(i, j);
        if (dd <= cap2) cand.push([dd, i, j]);
      }
    }
    cand.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
    let added = 0;
    for (let t = 0; t < cand.length && added < K; t++) {
      addEdge(cand[t][1], cand[t][2]);
      added++;
    }
  }

  // ── Core spokes: give a designated centre node a few approach routes (the
  // galactic-core system — the galaxy→universe gateway). Top its degree up to
  // `coreSpokes` by linking its nearest still-unconnected nodes. ──
  const coreSpokes = opts.coreSpokes != null ? opts.coreSpokes : 0;
  const coreIdx = opts.coreIndex != null ? opts.coreIndex : 0;
  if (coreSpokes > 0 && coreIdx < n && adj[coreIdx].length < coreSpokes) {
    const key = (i, j) => (i < j ? i * n + j : j * n + i);
    const linked = new Set(edges.map(([a, b]) => key(a, b)));
    const order = [];
    for (let j = 0; j < n; j++) if (j !== coreIdx) order.push([d2(coreIdx, j), j]);
    order.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    for (let t = 0; t < order.length && adj[coreIdx].length < coreSpokes; t++) {
      const j = order[t][1];
      if (linked.has(key(coreIdx, j))) continue;
      addEdge(coreIdx, j);
      linked.add(key(coreIdx, j));
    }
  }

  return { edges, adj };
}
