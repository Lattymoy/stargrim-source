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
// ─────────────────────────────────────────────────────────────
// VERDANT — the only biome whose props GREW. Everything else in the game formed;
// these branch, and that difference is the point of the family.
//
// SIX TREE SPECIES, chosen by the variant index. One tree shape repeated across a
// world reads as wallpaper no matter how good the shape is, and a forest is
// mostly recognisable by the MIX -- a canopy next to a spire next to a bare snag
// is what says "woodland" rather than "an asset placed 40 times".
//
// They are deliberately different in SILHOUETTE, not just proportion, because at
// sprite size that is the only channel with any resolution left.
// ─────────────────────────────────────────────────────────────

/** Species per verdant landmark variant. */
export const TREE_SPECIES = ['crown', 'spire', 'parasol', 'bottle', 'weeping', 'snag'];

function treeTrunk(f, n, opts) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  const {
    top = 0.62,
    rad = 0.085,
    taper = 0.45,
    fork = 0.34,
    spread = 0.11,
    lean = 0,
    flare = 0.1,
  } = opts;
  f.sculpt((x, y, z) => {
    const t = z / h;
    if (t >= top) return null;
    const bend = lean * t * t * w;
    const split = fork < 1 ? Math.max(0, (t - fork) / Math.max(0.05, top - fork)) : 0;
    const off = split * w * spread;
    const r0 = w * rad * (1 - t * taper) + 0.6;
    const gnarl = fbm(n, x * 0.3, y * 0.3, z * 0.22, 3) * 1.1;
    for (const sgn of [-1, 1]) {
      const px = x - cx - bend - sgn * off;
      const py = y - cy - sgn * off * 0.4;
      if (Math.hypot(px, py) < r0 - gnarl + 0.9) return [SLOT.DARK, 1];
    }
    if (flare > 0 && t < 0.08) {
      const ang = Math.atan2(y - cy, x - cx);
      const fl = w * flare * (1 - t / 0.08) * (0.6 + 0.7 * Math.abs(Math.cos(ang * 3)));
      if (Math.hypot(x - cx, y - cy) < w * rad + fl) return [SLOT.DARK, 0];
    }
    return null;
  });
}

function verdant(kind, f, n, variant = 0) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  if (kind === 0) {
    const species = TREE_SPECIES[variant % TREE_SPECIES.length];

    if (species === 'crown') {
      // BROADLEAF: forking trunk, lobed canopy wider than its base. The default
      // "tree", and the only one whose silhouette overhangs its own roots.
      treeTrunk(f, n, { top: 0.62, rad: 0.085, fork: 0.34, spread: 0.11 });
      f.sculpt((x, y, z) => {
        const t = z / h;
        if (t <= 0.44) return null;
        const ct = (t - 0.44) / 0.56;
        const dx = (x - cx) / (w * 0.44),
          dy = (y - cy) / (d * 0.44);
        const lobe = 0.62 + 0.5 * fbm(n, dx * 2.6, dy * 2.6, ct * 3, 3);
        if (Math.hypot(dx, dy) < Math.sin(ct * Math.PI) * lobe)
          return [SLOT.ACCENT, ct > 0.55 ? 4 : 2];
        return null;
      });
    } else if (species === 'spire') {
      // CONIFER: a tall narrow cone in tiers. Reads at the smallest size of any
      // of them, so it is the one that carries a distant treeline.
      treeTrunk(f, n, { top: 0.9, rad: 0.055, taper: 0.6, fork: 1, flare: 0.05 });
      f.sculpt((x, y, z) => {
        const t = z / h;
        if (t < 0.1) return null;
        const ct = (t - 0.1) / 0.9;
        const dx = (x - cx) / (w * 0.34),
          dy = (y - cy) / (d * 0.34);
        // tiers: the radius steps down in bands so branches read as layers
        const tier = Math.floor(ct * 7) / 7;
        const shell = (1 - tier) * (0.72 + 0.34 * fbm(n, dx * 3, dy * 3, tier * 9, 2));
        const droop = ((ct * 7) % 1) * 0.22; // each tier sags toward its lower edge
        if (Math.hypot(dx, dy) < shell - droop) return [SLOT.ACCENT, ct > 0.5 ? 4 : 2];
        return null;
      });
    } else if (species === 'parasol') {
      // PALM: a bare leaning stem with fronds only at the very top. Nearly all
      // negative space, which is why a stand of them reads as sparse and hot.
      treeTrunk(f, n, { top: 0.82, rad: 0.05, taper: 0.3, fork: 1, lean: 0.1, flare: 0.06 });
      f.sculpt((x, y, z) => {
        const t = z / h;
        if (t < 0.74) return null;
        const bend = 0.1 * 0.82 * 0.82 * w;
        const dx = x - cx - bend,
          dy = y - cy;
        const r = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        // discrete fronds radiating out, each drooping as it goes
        const frond = Math.abs(Math.cos(ang * 3.5));
        const reach = w * 0.46 * frond * (1 - Math.abs(t - 0.86) * 5);
        if (r < reach && r > 1) return [SLOT.ACCENT, r > reach * 0.6 ? 2 : 4];
        return null;
      });
    } else if (species === 'bottle') {
      // BAOBAB: a fat water-storing trunk with a sparse crown. The widest base of
      // any tree here, so it reads as old.
      f.sculpt((x, y, z) => {
        const t = z / h;
        if (t > 0.66) return null;
        const dx = (x - cx) / (w * 0.3),
          dy = (y - cy) / (d * 0.3);
        // barrel profile: fattest around a third of the way up
        const barrel = Math.sin((0.18 + t * 0.9) * Math.PI) * (1 - t * 0.32);
        const gnarl = fbm(n, x * 0.24, y * 0.24, z * 0.18, 3) * 0.3;
        if (Math.hypot(dx, dy) < barrel - gnarl) return [SLOT.DARK, t > 0.4 ? 2 : 1];
        return null;
      });
      f.sculpt((x, y, z) => {
        const t = z / h;
        if (t < 0.6) return null;
        const ct = (t - 0.6) / 0.4;
        const dx = (x - cx) / (w * 0.4),
          dy = (y - cy) / (d * 0.4);
        // a thin flat crown: branches more than leaves
        const shell = Math.sin(ct * Math.PI) * (0.5 + 0.6 * fbm(n, dx * 4, dy * 4, ct * 5, 2));
        if (Math.hypot(dx, dy) < shell && fbm(n, x * 0.5, y * 0.5, z * 0.4, 2) > 0.42)
          return [SLOT.ACCENT, 3];
        return null;
      });
    } else if (species === 'weeping') {
      // WILLOW: a short trunk under a curtain that falls almost to the ground.
      // The only tree whose mass is BELOW its widest point.
      treeTrunk(f, n, { top: 0.6, rad: 0.075, fork: 0.3, spread: 0.09 });
      f.sculpt((x, y, z) => {
        const t = z / h;
        const dx = (x - cx) / (w * 0.46),
          dy = (y - cy) / (d * 0.46);
        const r = Math.hypot(dx, dy);
        if (t > 0.52) {
          // the dome, reaching the same crown height as the other species -- at
          // 0.5 it topped out half as tall as everything else and read as a bush
          const ct = (t - 0.52) / 0.48;
          const shell =
            Math.sqrt(Math.max(0, 1 - ct * ct)) * (0.8 + 0.3 * fbm(n, dx * 3, dy * 3, ct * 4, 2));
          if (r < shell) return [SLOT.ACCENT, ct > 0.4 ? 4 : 2];
        }
        // the CURTAIN: strands hanging off the dome's edge, thinning downward
        if (t > 0.12 && t < 0.72 && r > 0.4 && r < 1) {
          const strand = fbm(n, Math.atan2(dy, dx) * 5, r * 3, 0, 2);
          if (strand > 0.48 && t < 0.72 - (strand - 0.48) * 1.5) return [SLOT.ACCENT, 2];
        }
        return null;
      });
    } else {
      // SNAG: a dead tree. Bare forking limbs, no canopy at all. A verdant world
      // with nothing dead in it looks manicured, and this is also the only tree
      // that reads instantly as "something happened here".
      f.sculpt((x, y, z) => {
        const t = z / h;
        if (t > 0.86) return null;
        const lean = 0.06 * t * t * w;
        // three limbs diverging as they rise
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * 6.283 + 0.4;
          const split = Math.max(0, (t - 0.3) / 0.56);
          const ox = Math.cos(a) * split * w * 0.2;
          const oy = Math.sin(a) * split * w * 0.2;
          const rad = w * 0.07 * (1 - t * 0.72) * (i === 0 ? 1.25 : 0.85) + 0.5;
          const gnarl = fbm(n, x * 0.4, y * 0.4, z * 0.3, 3) * 1.2;
          if (Math.hypot(x - cx - lean - ox, y - cy - oy) < rad - gnarl + 0.7)
            return [SLOT.DARK, t > 0.5 ? 2 : 1];
        }
        if (t < 0.07) {
          const ang = Math.atan2(y - cy, x - cx);
          const fl = w * 0.09 * (1 - t / 0.07) * (0.6 + 0.7 * Math.abs(Math.cos(ang * 3)));
          if (Math.hypot(x - cx, y - cy) < w * 0.07 + fl) return [SLOT.DARK, 0];
        }
        return null;
      });
    }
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
  fam(kind, f, makeNoise(seed * 7919 + kind * 104729 + 1), seed);
  f.emit(propFaces, G.w / 2, G.d / 2, G.s);
  return propFaces;
}

/** Voxel + face counts, for gates and for the bake's own reporting. */
export function propStats(biome, kind, seed = 0) {
  const G = GRID[kind];
  const f = new VoxField(G.w, G.d, G.h);
  const fam = FAMILIES[biome];
  if (fam) fam(kind, f, makeNoise(seed * 7919 + kind * 104729 + 1), seed);
  const voxels = f.filled();
  const faces = f.emit([], G.w / 2, G.d / 2, G.s).length;
  return { voxels, faces };
}
