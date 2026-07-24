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

/**
 * Relative Neighbourhood Graph edges over `nodes` (each {x,y}): an edge i–j exists
 * iff no other node lies in the "lune" between them — i.e. nothing is closer to
 * BOTH i and j than they are to each other. Connected, sparse, organic (avg degree
 * ~2.5 → mostly tree with a few loops), and computable from each node's local
 * neighbourhood — the route web for the endless universe field, where a global MST
 * isn't possible. Deterministic (lune blockers found among each node's k nearest).
 * @param {Array<{x:number,y:number}>} nodes
 * @param {{ k?: number }} [opts]  k = candidate neighbours considered per node (default 14)
 * @returns {number[][]} edges as [i, j] index pairs (i < j)
 */
export function rngEdges(nodes, opts = {}) {
  const n = nodes.length;
  const edges = [];
  if (n < 2) return edges;
  const K = Math.min(opts.k != null ? opts.k : 14, n - 1);
  const d2 = (i, j) => {
    const dx = nodes[i].x - nodes[j].x;
    const dy = nodes[i].y - nodes[j].y;
    return dx * dx + dy * dy;
  };
  // each node's K nearest (index list, ascending distance) — lune blockers for any
  // short RNG edge incident to a node live within its nearest neighbours.
  const near = [];
  for (let i = 0; i < n; i++) {
    const arr = [];
    for (let j = 0; j < n; j++) if (j !== i) arr.push([d2(i, j), j]);
    arr.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    arr.length = K;
    near.push(arr);
  }
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    for (let t = 0; t < near[i].length; t++) {
      const dij = near[i][t][0];
      const j = near[i][t][1];
      const a = i < j ? i : j;
      const b = i < j ? j : i;
      const key = a * n + b;
      if (seen.has(key)) continue;
      let blocked = false;
      const ni = near[i];
      for (let u = 0; u < ni.length && ni[u][0] < dij; u++) {
        const c = ni[u][1];
        if (c !== j && d2(j, c) < dij) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        const nj = near[j];
        for (let u = 0; u < nj.length && nj[u][0] < dij; u++) {
          const c = nj[u][1];
          if (c !== i && d2(i, c) < dij) {
            blocked = true;
            break;
          }
        }
      }
      if (!blocked) {
        seen.add(key);
        edges.push([a, b]);
      }
    }
  }
  return edges;
}

/**
 * Shortest route from node `from` to node `to` along the graph's edges, weighted
 * by Euclidean edge length (the geometrically shortest path the ship can follow,
 * never a straight cut across unconnected space). Dijkstra, O(n^2) — fine for the
 * tens-to-low-hundreds of nodes here. Deterministic (ties break by lowest index).
 * @param {number[][]} adj  neighbour-index lists (from buildLinkGraph)
 * @param {Array<{x:number,y:number}>} nodes  node positions (edge weights)
 * @param {number} from  start node index
 * @param {number} to    destination node index
 * @returns {number[]|null} the path [from, ..., to] inclusive, or null if unreachable
 *          or an index is out of range. [from] when from === to.
 */
export function shortestPath(adj, nodes, from, to) {
  const n = adj.length;
  if (from < 0 || from >= n || to < 0 || to >= n) return null;
  if (from === to) return [from];
  const dist = new Float64Array(n);
  const prev = new Int32Array(n);
  const visited = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    dist[i] = Infinity;
    prev[i] = -1;
  }
  dist[from] = 0;
  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let ud = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && dist[i] < ud) {
        ud = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === to) break;
    visited[u] = 1;
    const nb = adj[u];
    for (let t = 0; t < nb.length; t++) {
      const v = nb[t];
      if (visited[v]) continue;
      const dx = nodes[u].x - nodes[v].x;
      const dy = nodes[u].y - nodes[v].y;
      const w = Math.sqrt(dx * dx + dy * dy);
      if (dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w;
        prev[v] = u;
      }
    }
  }
  if (dist[to] === Infinity) return null; // unreachable (cannot happen in a connected graph)
  const path = [];
  for (let at = to; at !== -1; at = prev[at]) path.push(at);
  path.reverse();
  return path;
}

/**
 * The fog-of-war reach (Grade Arc S5): every node within `radius` hops of
 * `from` over the adjacency lists. Infinity = the whole graph. Pure BFS —
 * a shortest path to any node inside the set stays inside the set, so a
 * visible target is always reachable through visible links.
 * @param {number[][]} adj neighbour-index lists per node
 * @param {number} from starting node index
 * @param {number} radius hop budget (>= 0, or Infinity)
 * @returns {Set<number>} reachable node indices, `from` included
 */
export function hopsWithin(adj, from, radius) {
  const seen = new Set();
  if (!Array.isArray(adj) || from == null || from < 0 || from >= adj.length) return seen;
  seen.add(from);
  if (!(radius > 0)) return seen;
  let frontier = [from];
  let hops = 0;
  while (frontier.length && hops < radius) {
    const next = [];
    for (const i of frontier) {
      for (const j of adj[i] || []) {
        if (seen.has(j)) continue;
        seen.add(j);
        next.push(j);
      }
    }
    frontier = next;
    hops++;
  }
  return seen;
}
