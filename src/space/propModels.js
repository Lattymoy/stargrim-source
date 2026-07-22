// ─────────────────────────────────────────────────────────────
// SURFACE PROPS — sculpted voxel volumes, one family per biome.
//
// REBUILT. The first version stacked a handful of boxes and looked exactly like
// that. The fault was the METHOD, not the tuning: a form assembled from six
// primitives has six primitives' worth of silhouette, and no amount of nudging
// adds detail the geometry cannot hold.
//
// These are voxel VOLUMES now — sculpted from shape functions plus fractal noise,
// eroded, carved, surface-shaded, then reduced to only the faces you can actually
// see (VoxField.emit culls every interior face).
//
// DETAIL IS FREE HERE, and that is the whole reason to spend it. These bake to
// sprites, so face count costs BAKE TIME and nothing else — the runtime draws a
// rectangle. A 3000-face sculpt and a 30-face box cost the same at 60fps. So the
// budget goes all the way in.
//
// WHY PALETTE-INDEXED. biomePalettes carries 58 colour variants across 5 landable
// biomes. Baking a prop per variant would be 58 copies of identical geometry. So
// pixels are ramp INDICES and the variant's palette resolves at load, meaning a
// prop is always coloured by the same ramp as the ground beneath it.
//
// Origin is the GROUND PLANE (z = 0); props sit on terrain by translation alone.
// ─────────────────────────────────────────────────────────────

import { VoxField, makeNoise, fbm } from './voxField.js';

/** Ramp slots a prop face can reference. Resolved against the variant at load. */
export const SLOT = {
  DARK: 0, // ramp[0..1] — shadow tones
  MID: 1, // ramp[2..3] — body tone
  LIGHT: 2, // ramp[4..5] — lit tone
  ACCENT: 3, // the variant's accent — the colour that names the world
  EMIT: 4, // self-lit: lava, ice glow. Ignores the light model.
};

export const propFaces = [];

/** Prop kinds, in size order. */
export const PROP_KINDS = ['landmark', 'middle', 'clutter'];

/** Grid resolution per kind. Landmarks get the most voxels: they are read from
 *  furthest away and their silhouette is doing navigational work. */
const GRID = {
  0: { w: 46, d: 46, h: 74, s: 0.62 },
  1: { w: 34, d: 34, h: 34, s: 0.62 },
  2: { w: 30, d: 30, h: 14, s: 0.62 },
};

// ─────────────────────────────────────────────────────────────
// LUNAR — craters. Airless: nothing rounds, nothing weathers, every edge is as
// sharp as the day it was struck. The rim must read as a HOLE, so the interior
// drops below the plain and the ejecta piles outward.
// ─────────────────────────────────────────────────────────────
function lunar(kind, f, n) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  if (kind === 0) {
    const R = w * 0.44;
    f.sculpt((x, y, z) => {
      const dx = x - cx,
        dy = y - cy;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const lobe = 0.72 + 0.5 * fbm(n, Math.cos(ang) * 2.4, Math.sin(ang) * 2.4, 0, 3);
      const rimR = R * lobe;
      const rimH =
        h * 0.3 * lobe * (0.7 + 0.6 * fbm(n, Math.cos(ang) * 5, Math.sin(ang) * 5, 1, 2));
      const dr = Math.abs(r - rimR);
      const wall = rimR * 0.42;
      if (dr < wall) {
        const t = 1 - dr / wall;
        const top = rimH * t * t * (1.1 - 0.3 * fbm(n, x * 0.3, y * 0.3, z * 0.2, 3));
        if (z < top) {
          const outer = r > rimR;
          return [outer ? SLOT.LIGHT : SLOT.MID, outer ? 4 : 2];
        }
      }
      if (r < rimR * 0.72 && z < 2 && fbm(n, x * 0.22, y * 0.22, 3, 2) > 0.36)
        return [SLOT.DARK, 1];
      if (r > rimR && r < R * 1.7) {
        const ray = fbm(n, Math.cos(ang) * 9, Math.sin(ang) * 9, 2, 2);
        if (ray > 0.62 && z < 2 + ray * 3 && fbm(n, x * 0.5, y * 0.5, z, 2) > 0.42)
          return [SLOT.LIGHT, 3];
      }
      return null;
    });
    f.shadeSurfaces(null, 4, 1);
  } else if (kind === 1) {
    f.sculpt((x, y, z) => {
      const dx = (x - cx) / (w * 0.42),
        dy = (y - cy) / (d * 0.4),
        dz = (z - 2) / (h * 0.72);
      const box = Math.max(Math.abs(dx), Math.abs(dy) * 1.06, Math.abs(dz) * 0.92);
      const cut = 0.86 - fbm(n, x * 0.2, y * 0.2, z * 0.2, 3) * 0.36;
      if (box < cut) return [SLOT.MID, 2];
      return null;
    });
    f.carve((x, y, z) => {
      const t = (x - cx) * 0.6 + (y - cy) * 0.3 + z * 0.5;
      return Math.abs(t - 3) < 0.9 + fbm(n, x * 0.4, y * 0.4, z * 0.4, 2) * 1.1;
    });
    f.pruneFloating();
    f.shadeSurfaces(null, 4, 1);
  } else {
    f.sculpt((x, y, z) => {
      const dx = (x - cx) / (w * 0.46),
        dy = (y - cy) / (d * 0.46);
      const r = Math.hypot(dx, dy);
      if (r > 1) return null;
      const g = fbm(n, x * 0.42, y * 0.42, 0, 3);
      if (z < (1 - r) * h * 0.5 * g * 1.5) return [SLOT.MID, 2];
      return null;
    });
    f.shadeSurfaces(null, 4, 1);
  }
}

// ─────────────────────────────────────────────────────────────
// BARREN — peaks. Wind-cut stone: vertical, fluted, undercut on the lee side.
// STRATA are the signature; a barren rock should show its layers, because that
// is what says this world has had weather for a very long time.
// ─────────────────────────────────────────────────────────────
function barren(kind, f, n) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  if (kind === 0) {
    f.sculpt((x, y, z) => {
      const t = z / h;
      const lean = t * t * w * 0.16;
      const twist = t * 1.5;
      const dx = x - cx - lean,
        dy = y - cy;
      const rx = dx * Math.cos(twist) - dy * Math.sin(twist);
      const ry = dx * Math.sin(twist) + dy * Math.cos(twist);
      const r = Math.hypot(rx, ry);
      const ang = Math.atan2(ry, rx);
      const flute = 0.86 + 0.14 * Math.cos(ang * 7 + t * 3);
      const band = Math.floor(z / 4.5);
      const hard = fbm(n, band * 3.1, 0, 0, 2);
      const rad = w * 0.34 * (1 - t * 0.78) * flute * (0.78 + hard * 0.45);
      if (r < rad - fbm(n, x * 0.25, y * 0.25, z * 0.35, 3) * 1.5)
        return [hard > 0.5 ? SLOT.MID : SLOT.DARK, hard > 0.5 ? 3 : 1];
      if (z < h * 0.1 && Math.hypot(x - cx, y - cy) < w * 0.42 * (1 - z / (h * 0.1)) + 2)
        return [SLOT.DARK, 1];
      return null;
    });
    f.pruneFloating();
    f.shadeSurfaces(null, 4, 0);
  } else if (kind === 1) {
    const yaw = 0.6;
    f.sculpt((x, y, z) => {
      const dx = x - cx,
        dy = y - cy;
      const px = dx * Math.cos(yaw) - dy * Math.sin(yaw);
      const py = dx * Math.sin(yaw) + dy * Math.cos(yaw);
      const t = z / h;
      const thick = d * 0.1 * (1 - t * 0.55) * (0.7 + fbm(n, z * 0.3, px * 0.2, 0, 2) * 0.7);
      const span = w * 0.46 * (1 - t * t * 0.72);
      if (Math.abs(py) < thick && Math.abs(px) < span) {
        if (py < 0 && z < h * 0.45 && fbm(n, px * 0.3, z * 0.3, 1, 2) > 0.52) return null;
        const band = Math.floor(z / 3.5);
        return [fbm(n, band * 2.7, 1, 0, 2) > 0.48 ? SLOT.MID : SLOT.DARK, 2];
      }
      return null;
    });
    f.pruneFloating();
    f.shadeSurfaces(null, 4, 0);
  } else {
    f.sculpt((x, y, z) => {
      const dx = (x - cx) / (w * 0.46),
        dy = (y - cy) / (d * 0.46);
      if (Math.hypot(dx, dy) > 1) return null;
      const g = fbm(n, x * 0.3, y * 0.3, 0, 2);
      if (fbm(n, x * 0.13, y * 0.13, 5, 2) > 0.55 && z < 1 + g * 4) return [SLOT.MID, 2];
      return null;
    });
    f.shadeSurfaces(null, 4, 1);
  }
}

// ─────────────────────────────────────────────────────────────
// ICE — the only family carrying its own light. Fractured, with a core that
// glows out through the crevasses.
// ─────────────────────────────────────────────────────────────
function ice(kind, f, n) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  if (kind === 0) {
    f.sculpt((x, y, z) => {
      const dx = x - cx,
        dy = y - cy;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const t = z / h;
      const blade = Math.cos(ang * 3 + t * 1.2);
      const rad = w * 0.4 * (1 - t * 0.62) * (0.5 + 0.5 * Math.abs(blade));
      if (r < rad - fbm(n, x * 0.3, y * 0.3, z * 0.22, 3) * 1.8)
        return [SLOT.LIGHT, z > h * 0.6 ? 5 : 4];
      return null;
    });
    f.carve((x, y, z) => {
      const ang = Math.atan2(y - cy, x - cx);
      return fbm(n, Math.cos(ang) * 6, Math.sin(ang) * 6, z * 0.1, 2) > 0.68 && z > h * 0.18;
    });
    f.sculpt((x, y, z) => {
      if (Math.hypot(x - cx, y - cy) < w * 0.13 && z > 3 && z < h * 0.55) return [SLOT.EMIT, 5];
      return null;
    });
    f.pruneFloating();
  } else if (kind === 1) {
    f.sculpt((x, y, z) => {
      const dy = y - cy;
      const ridge = fbm(n, x * 0.16, 0, 0, 3);
      const th = d * 0.16 * (0.6 + ridge);
      const top = h * (0.3 + ridge * 0.66);
      if (Math.abs(dy) < th * (1 - z / (top + 1)) && z < top) return [SLOT.LIGHT, 4];
      if (z < 2 && Math.abs(dy) < th * 2.4 && fbm(n, x * 0.3, y * 0.3, 2, 2) > 0.5)
        return [SLOT.LIGHT, 3];
      return null;
    });
    f.shadeSurfaces(SLOT.LIGHT, 5, 3);
  } else {
    f.sculpt((x, y, z) => {
      const dx = (x - cx) / (w * 0.44),
        dy = (y - cy) / (d * 0.44);
      if (Math.hypot(dx, dy) > 1) return null;
      const g = fbm(n, x * 0.25, y * 0.25, 0, 2);
      if (g > 0.58 && z < (g - 0.5) * 16) return [SLOT.LIGHT, 4];
      return null;
    });
    f.sculpt((x, y, z) => {
      if (Math.hypot(x - cx - 3, y - cy + 2) < 1.6 && z < 3) return [SLOT.EMIT, 5];
      return null;
    });
    f.shadeSurfaces(null, 5, 3);
  }
}

// ─────────────────────────────────────────────────────────────
// SCORCHED — lava. The heat IS the biome, so these emit. The basalt is nearly
// the ground colour, which is faithful and also the risk: the glow has to carry
// the read, so there is a lot of it and it sits in the cracks.
// ─────────────────────────────────────────────────────────────
function scorched(kind, f, n) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  if (kind === 0) {
    f.sculpt((x, y, z) => {
      const dx = x - cx,
        dy = y - cy;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const t = z / h;
      const lip = 0.82 + 0.36 * fbm(n, Math.cos(ang) * 3, Math.sin(ang) * 3, 0, 2);
      const outer = w * 0.46 * (1 - t * 0.52) * lip;
      const inner = w * 0.17 * (1 + t * 1.5);
      if (r < outer && r > inner - 1 && z < h * 0.72 * lip) {
        const chan = fbm(n, Math.cos(ang) * 7, Math.sin(ang) * 7, z * 0.12, 2);
        if (chan > 0.63 && r > outer - 2.6) return [SLOT.EMIT, 5];
        return [SLOT.DARK, t > 0.6 ? 2 : 1];
      }
      if (r < inner && z < h * 0.34) return [SLOT.EMIT, 5];
      return null;
    });
    f.pruneFloating();
  } else if (kind === 1) {
    f.sculpt((x, y, z) => {
      const dx = (x - cx) / (w * 0.48),
        dy = (y - cy) / (d * 0.34);
      const r = Math.hypot(dx, dy * 1.3);
      if (r > 1) return null;
      const top = h * 0.42 * (1 - r) * (0.6 + fbm(n, x * 0.2, y * 0.2, 0, 3));
      if (z >= top) return null;
      const plate = fbm(n, x * 0.34, y * 0.34, 1, 2);
      if (plate > 0.46 && plate < 0.53 && z > top - 2) return [SLOT.EMIT, 5];
      return [SLOT.DARK, 1];
    });
    f.shadeSurfaces(null, 2, 0);
  } else {
    f.sculpt((x, y, z) => {
      const dx = (x - cx) / (w * 0.46),
        dy = (y - cy) / (d * 0.46);
      if (Math.hypot(dx, dy) > 1) return null;
      const g = fbm(n, x * 0.36, y * 0.36, 0, 3);
      if (z < g * 5 - 0.6) return [g > 0.72 ? SLOT.EMIT : SLOT.DARK, g > 0.72 ? 5 : 1];
      return null;
    });
  }
}

// ─────────────────────────────────────────────────────────────
// VERDANT — the only biome whose props GREW. Everything else in the game formed;
// these branch, and that difference is the point of the family.
// ─────────────────────────────────────────────────────────────
function verdant(kind, f, n) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  if (kind === 0) {
    f.sculpt((x, y, z) => {
      const t = z / h;
      if (t < 0.62) {
        const split = Math.max(0, (t - 0.34) / 0.28);
        const off = split * w * 0.11;
        const rad = w * 0.085 * (1 - t * 0.45) + 0.6;
        const gnarl = fbm(n, x * 0.3, y * 0.3, z * 0.22, 3) * 1.1;
        for (const s of [-1, 1]) {
          if (Math.hypot(x - cx - s * off, y - cy - s * off * 0.4) < rad - gnarl + 0.9)
            return [SLOT.DARK, 1];
        }
        if (t < 0.08) {
          const ang = Math.atan2(y - cy, x - cx);
          const flare = w * 0.1 * (1 - t / 0.08) * (0.6 + 0.7 * Math.abs(Math.cos(ang * 3)));
          if (Math.hypot(x - cx, y - cy) < w * 0.085 + flare) return [SLOT.DARK, 0];
        }
      }
      if (t > 0.44) {
        const ct = (t - 0.44) / 0.56;
        const dx = (x - cx) / (w * 0.44),
          dy = (y - cy) / (d * 0.44);
        const lobe = 0.62 + 0.5 * fbm(n, dx * 2.6, dy * 2.6, ct * 3, 3);
        if (Math.hypot(dx, dy) < Math.sin(ct * Math.PI) * lobe)
          return [SLOT.ACCENT, ct > 0.55 ? 4 : 2];
      }
      return null;
    });
    f.pruneFloating();
  } else if (kind === 1) {
    f.sculpt((x, y, z) => {
      const dx = (x - cx) / (w * 0.42),
        dy = (y - cy) / (d * 0.42),
        dz = z / (h * 0.72);
      const r = Math.hypot(dx, dy, dz * 0.9);
      const lump = fbm(n, x * 0.3, y * 0.3, z * 0.3, 3) * 0.44;
      if (r < 1 - lump) return [SLOT.ACCENT, z > h * 0.4 ? 4 : 2];
      if (r < 1.25 - lump && fbm(n, x * 0.6, y * 0.6, z * 0.6, 2) > 0.72) return [SLOT.DARK, 1];
      return null;
    });
    f.pruneFloating();
  } else {
    f.sculpt((x, y, z) => {
      const dx = (x - cx) / (w * 0.46),
        dy = (y - cy) / (d * 0.46);
      if (Math.hypot(dx, dy) > 1) return null;
      const clump = fbm(n, x * 0.5, y * 0.5, 0, 2);
      const blade = fbm(n, x * 1.3, y * 1.3, 3, 2);
      if (clump > 0.5 && z < (clump - 0.42) * 22 * (0.5 + blade)) return [SLOT.ACCENT, 3];
      return null;
    });
    f.shadeSurfaces(SLOT.ACCENT, 4, 2);
  }
}

const FAMILIES = { LUNAR: lunar, BARREN: barren, ICE: ice, SCORCHED: scorched, VERDANT: verdant };

/** Every biome that gets props. GAS has no surface to stand on. */
export const PROP_BIOMES = Object.keys(FAMILIES);

/**
 * Build one prop as a sculpted voxel volume.
 * @param {string} biome  LUNAR | BARREN | ICE | SCORCHED | VERDANT
 * @param {number} kind   0 landmark, 1 middle, 2 clutter
 * @param {number} seed   picks the variation within that kind
 */
export function buildProp(biome, kind, seed = 0) {
  propFaces.length = 0;
  const fam = FAMILIES[biome];
  if (!fam) return propFaces;
  const G = GRID[kind];
  const f = new VoxField(G.w, G.d, G.h);
  fam(kind, f, makeNoise(seed * 7919 + kind * 104729 + 1));
  f.emit(propFaces, G.w / 2, G.d / 2, G.s);
  return propFaces;
}

/** Voxel + face counts, for gates and for the bake's own reporting. */
export function propStats(biome, kind, seed = 0) {
  const G = GRID[kind];
  const f = new VoxField(G.w, G.d, G.h);
  const fam = FAMILIES[biome];
  if (fam) fam(kind, f, makeNoise(seed * 7919 + kind * 104729 + 1));
  const voxels = f.filled();
  const faces = f.emit([], G.w / 2, G.d / 2, G.s).length;
  return { voxels, faces };
}
