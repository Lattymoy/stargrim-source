// ── THE CAVERN'S FIELD ───────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 4. The render's samplers over a baked composite,
// moved verbatim from the walk view: the bilinear heightfield read, the jittered elevation
// the shading works from, the walkability test, and the combat-mask lookup.
//
// A field is a baked composite plus the four questions the renderer asks of it. It is the
// other half of what `createCavernSurface` needs -- the surface takes `elev` and `combatAt`
// as deps, and this is where they come from -- so between them a cavern can shade itself
// from nothing but its own bake.
//
// `setComposite` is how a rebake lands. The prototype rebakes on demand from its editor; the
// scene will do it once on enter.
import { hash2 } from './cavernShade.js';
import { CELL, ROCK } from './composite.js';
import { WALK_T } from './dungeonNav.js';

export function createCavernField() {
  const F = {
    // the composite's own numbers, replaced wholesale by setComposite
    WXMIN: -500,
    WXMAX: 500,
    WYMIN: -500,
    WYMAX: 500,
    GW: 1,
    GH: 1,
    cells: new Float32Array(1),
    combat: new Uint8Array(1),
    hf: new Float32Array(1),

    setComposite(comp) {
      F.cells = comp.cells;
      F.combat = comp.combat;
      F.hf = comp.hf;
      F.WXMIN = comp.WXMIN;
      F.WXMAX = comp.WXMAX;
      F.WYMIN = comp.WYMIN;
      F.WYMAX = comp.WYMAX;
      F.GW = comp.GW;
      F.GH = comp.GH;
    },

    // the crystal light field ([[Cavern Prop Arc]] S2c), same grid, same
    // bilinear read as the heightfield -- set by setLight, zero until then so
    // a cavern without crystals costs one multiply.
    light: null,

    setLight(l) {
      F.light = l;
    },

    lightAt(wx, wy) {
      if (!F.light) return 0;
      const fx = (wx - F.WXMIN) / CELL,
        fy = (wy - F.WYMIN) / CELL;
      if (fx < 0 || fx >= F.GW - 1 || fy < 0 || fy >= F.GH - 1) return 0;
      const gx = fx | 0,
        gy = fy | 0,
        tx = fx - gx,
        ty = fy - gy;
      const L = F.light;
      const a = L[gy * F.GW + gx],
        b = L[gy * F.GW + gx + 1],
        c = L[(gy + 1) * F.GW + gx],
        d = L[(gy + 1) * F.GW + gx + 1];
      return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    },

    // the heightfield, read bilinearly. Off the grid the answer is ROCK -- which is what
    // closes the view beyond the play space, and why a mouth painted on solid wall works.
    hfAt(wx, wy) {
      const fx = (wx - F.WXMIN) / CELL,
        fy = (wy - F.WYMIN) / CELL;
      if (fx < 0 || fx >= F.GW - 1 || fy < 0 || fy >= F.GH - 1) return ROCK;
      const gx = fx | 0,
        gy = fy | 0,
        tx = fx - gx,
        ty = fy - gy;
      const a = F.hf[gy * F.GW + gx],
        b = F.hf[gy * F.GW + gx + 1],
        c = F.hf[(gy + 1) * F.GW + gx],
        d = F.hf[(gy + 1) * F.GW + gx + 1];
      return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    },

    // what the SHADING samples: the heightfield plus a world-anchored jitter, so a flat
    // slab still has a normal that varies and the lambert has something to find
    elev(wx, wy) {
      return F.hfAt(wx, wy) + (hash2(Math.floor(wx * 0.3), Math.floor(wy * 0.3)) - 0.5) * 0.9;
    },

    // what MOVEMENT asks. The threshold is WALK_T, imported rather than written as -2 here:
    // the walkability law has one source, and the nav mesh is built against the same number.
    // The inset keeps a body away from the apron's edge.
    walkable(x, y) {
      if (x < F.WXMIN + 8 || x > F.WXMAX - 8 || y < F.WYMIN + 8 || y > F.WYMAX - 8) return false;
      return F.hfAt(x, y) < WALK_T;
    },

    combatAt(wx, wy) {
      const gx = Math.round((wx - F.WXMIN) / CELL),
        gy = Math.round((wy - F.WYMIN) / CELL);
      if (gx < 0 || gx >= F.GW || gy < 0 || gy >= F.GH) return 0;
      return F.combat[gy * F.GW + gx];
    },
  };
  return F;
}
