// ─────────────────────────────────────────────────────────────
// VOXEL FIELD — sculpt a volume, then emit only the faces you can see.
//
// The first pass at props stacked a handful of boxes and looked like it. The
// problem was the METHOD: a form built from six primitives has six primitives
// worth of silhouette, and no amount of tuning adds detail that the geometry
// cannot hold.
//
// This is the actual technique. Fill a 3D grid of voxels from shape functions
// plus noise, then walk the grid and emit a face ONLY where a filled voxel meets
// an empty one. Interior faces never exist, so a 40x40x60 sculpt costs a fraction
// of what its volume suggests, and the silhouette carries real erosion, notches
// and overhangs rather than box corners.
//
// Each voxel stores a SLOT and a STEP (defined here), so detail can be painted
// into the volume -- a lit cap, a dark underside, an accent seam -- before a
// single face exists.
// ─────────────────────────────────────────────────────────────

/** Ramp slots a voxel face can reference. Resolved against a palette at bake. */
export const SLOT = {
  DARK: 0, // ramp[0..1] — shadow tones
  MID: 1, // ramp[2..3] — body tone
  LIGHT: 2, // ramp[4..5] — lit tone
  ACCENT: 3, // the palette's accent — the colour that names the world
  EMIT: 4, // self-lit: lava, ice glow. Ignores the light model.
};

/** A sculptable voxel volume. Indices are [x][y][z], origin at the grid corner. */
export class VoxField {
  constructor(w, d, h) {
    this.w = w;
    this.d = d;
    this.h = h;
    // Int32: 0 = empty, else (slot+1) | (step << 8)
    this.v = new Int32Array(w * d * h);
  }
  idx(x, y, z) {
    return (z * this.d + y) * this.w + x;
  }
  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.d && z < this.h;
  }
  get(x, y, z) {
    return this.inside(x, y, z) ? this.v[this.idx(x, y, z)] : 0;
  }
  set(x, y, z, slot, step) {
    if (!this.inside(x, y, z)) return;
    this.v[this.idx(x, y, z)] = (slot + 1) | (step << 8);
  }
  clear(x, y, z) {
    if (this.inside(x, y, z)) this.v[this.idx(x, y, z)] = 0;
  }
  slotOf(c) {
    return (c & 0xff) - 1;
  }
  stepOf(c) {
    return (c >> 8) & 0xff;
  }

  /** Fill every voxel where fn(x,y,z) is truthy. fn returns [slot, step] or null. */
  sculpt(fn) {
    for (let z = 0; z < this.h; z++)
      for (let y = 0; y < this.d; y++)
        for (let x = 0; x < this.w; x++) {
          const r = fn(x, y, z);
          if (r) this.set(x, y, z, r[0], r[1]);
        }
    return this;
  }

  /** Carve: empty every voxel where fn is truthy. Overhangs and hollows come from here. */
  carve(fn) {
    for (let z = 0; z < this.h; z++)
      for (let y = 0; y < this.d; y++)
        for (let x = 0; x < this.w; x++) if (fn(x, y, z)) this.clear(x, y, z);
    return this;
  }

  /**
   * Repaint the topmost filled voxel of every column, and the voxels directly
   * under an overhang. This is what makes a sculpt read as LIT rather than as a
   * solid mass, and it costs one pass instead of per-face shading tricks.
   */
  shadeSurfaces(topSlot, topStep, underStep) {
    for (let y = 0; y < this.d; y++)
      for (let x = 0; x < this.w; x++) {
        for (let z = this.h - 1; z >= 0; z--) {
          const c = this.get(x, y, z);
          if (!c) continue;
          if (!this.get(x, y, z + 1)) {
            this.set(x, y, z, topSlot != null ? topSlot : this.slotOf(c), topStep);
          } else if (underStep != null && !this.get(x, y, z - 1)) {
            this.set(x, y, z, this.slotOf(c), underStep);
          }
        }
      }
    return this;
  }

  /** Drop any voxel not connected to the ground plane, so nothing floats. */
  /**
   * Drop anything not connected to the anchor plane.
   *
   * `fromTop` exists because this seeded from z = 0 only, which is right for a prop
   * growing off the ground and fatal for anything that HANGS. A stalactite touches
   * nothing at the floor, so the whole form -- measured, 2,288 voxels -- was deleted as
   * floating. The cavern formations need both planes, so the anchor is a parameter.
   */
  pruneFloating(fromTop = false) {
    const z0 = fromTop ? this.h - 1 : 0;
    const seen = new Uint8Array(this.v.length);
    const stack = [];
    for (let y = 0; y < this.d; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.get(x, y, z0)) {
          const i = this.idx(x, y, z0);
          seen[i] = 1;
          stack.push([x, y, z0]);
        }
      }
    const N = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    while (stack.length) {
      const [x, y, z] = stack.pop();
      for (const [dx, dy, dz] of N) {
        const a = x + dx,
          b = y + dy,
          c = z + dz;
        if (!this.inside(a, b, c)) continue;
        const i = this.idx(a, b, c);
        if (seen[i] || !this.v[i]) continue;
        seen[i] = 1;
        stack.push([a, b, c]);
      }
    }
    for (let i = 0; i < this.v.length; i++) if (!seen[i]) this.v[i] = 0;
    return this;
  }

  /** Count filled voxels — used by gates to prove a sculpt is not empty. */
  filled() {
    let n = 0;
    for (let i = 0; i < this.v.length; i++) if (this.v[i]) n++;
    return n;
  }

  /**
   * Emit visible faces into `out`. A face exists only where a filled voxel meets
   * empty space, so interior geometry costs nothing.
   * @param {Array} out       face list to append to
   * @param {number} cx       x offset to centre the sculpt on
   * @param {number} cy       y offset
   * @param {number} scale    world units per voxel
   */
  emit(out, cx, cy, scale) {
    const F = (p, n, slot, step, emit) => {
      let acc = 0;
      for (const v of p) acc += v[1];
      out.push({ p, n, slot, step, emit, cy: acc / p.length });
    };
    const S = scale;
    for (let z = 0; z < this.h; z++)
      for (let y = 0; y < this.d; y++)
        for (let x = 0; x < this.w; x++) {
          const c = this.get(x, y, z);
          if (!c) continue;
          const slot = this.slotOf(c);
          const step = this.stepOf(c);
          const em = slot === 4 ? 1 : 0;
          const X0 = (x - cx) * S,
            X1 = X0 + S;
          const Y0 = (y - cy) * S,
            Y1 = Y0 + S;
          const Z0 = z * S,
            Z1 = Z0 + S;
          if (!this.get(x, y, z + 1))
            F(
              [
                [X0, Y0, Z1],
                [X1, Y0, Z1],
                [X1, Y1, Z1],
                [X0, Y1, Z1],
              ],
              [0, 0, 1],
              slot,
              step,
              em,
            );
          if (!this.get(x, y, z - 1))
            F(
              [
                [X0, Y0, Z0],
                [X0, Y1, Z0],
                [X1, Y1, Z0],
                [X1, Y0, Z0],
              ],
              [0, 0, -1],
              slot,
              step,
              em,
            );
          if (!this.get(x, y - 1, z))
            F(
              [
                [X0, Y0, Z0],
                [X1, Y0, Z0],
                [X1, Y0, Z1],
                [X0, Y0, Z1],
              ],
              [0, -1, 0],
              slot,
              step,
              em,
            );
          if (!this.get(x, y + 1, z))
            F(
              [
                [X1, Y1, Z0],
                [X0, Y1, Z0],
                [X0, Y1, Z1],
                [X1, Y1, Z1],
              ],
              [0, 1, 0],
              slot,
              step,
              em,
            );
          if (!this.get(x - 1, y, z))
            F(
              [
                [X0, Y1, Z0],
                [X0, Y0, Z0],
                [X0, Y0, Z1],
                [X0, Y1, Z1],
              ],
              [-1, 0, 0],
              slot,
              step,
              em,
            );
          if (!this.get(x + 1, y, z))
            F(
              [
                [X1, Y0, Z0],
                [X1, Y1, Z0],
                [X1, Y1, Z1],
                [X1, Y0, Z1],
              ],
              [1, 0, 0],
              slot,
              step,
              em,
            );
        }
    return out;
  }
}

/** Deterministic value noise on a 3D lattice. Smooth enough to erode with. */
export function makeNoise(seed) {
  const h = (x, y, z) => {
    let n = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 971) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, y, z) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      zi = Math.floor(z);
    const xf = sm(x - xi),
      yf = sm(y - yi),
      zf = sm(z - zi);
    const c = (dx, dy, dz) => h(xi + dx, yi + dy, zi + dz);
    return lerp(
      lerp(lerp(c(0, 0, 0), c(1, 0, 0), xf), lerp(c(0, 1, 0), c(1, 1, 0), xf), yf),
      lerp(lerp(c(0, 0, 1), c(1, 0, 1), xf), lerp(c(0, 1, 1), c(1, 1, 1), xf), yf),
      zf,
    );
  };
}

/** Fractal noise: layers of makeNoise, for erosion that has both scale and grit. */
export function fbm(noise, x, y, z, octaves = 3) {
  let a = 0.5,
    f = 1,
    sum = 0,
    norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += a * noise(x * f, y * f, z * f);
    norm += a;
    a *= 0.5;
    f *= 2.1;
  }
  return sum / norm;
}
