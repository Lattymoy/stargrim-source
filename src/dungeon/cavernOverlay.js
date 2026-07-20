// ── THE CAVERN'S OVERLAYS ────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 6. The projection, and the two things drawn in WORLD
// space over the terrain: the opening painted on solid wall, and the arena ring a sealed zone
// stands inside. Moved verbatim from the walk view.
//
// The projection lives here because everything that projects is an overlay -- the terrain
// does its own in lo space, inside the march. These use the TRUE camera, not the snapped one:
// the sub-pixel blit draws the raster where the true camera says, so an overlay pinned to the
// quantum would slide against the ground it stands on.
import { RW, ZV, T_CT, T_HS, camZ, HORIZON } from './cavernTerrain.js';

// the painted opening's shape. A door is TALLER than it is wide, and the wall it is painted
// on is only ~20 world units, so the width is its own number rather than the port's.
// (The mouth's own constants -- its width, its height, its erosion -- went with the painting
// into cavernSurface, where the march can reach them. What is left here is the projection and
// the arena ring: the two things that are genuinely screen-space overlays.)
export function createCavernOverlay({ field }) {
  const O = {
    // the frame: set by the caller before drawing
    camX: 0,
    camY: 0,
    openings: [],
    doors: [],
    enc: null, // the sealed encounter, or null
    fade: 0, // the seal's eased presence
    t: 0,
    el: 0,
    day: 0,

    projX(wx) {
      return RW / 2 + (wx - O.camX) * ZV;
    },
    projY(wy, z) {
      return HORIZON + (wy - O.camY) * T_CT * ZV - (z - camZ) * T_HS * ZV;
    },

    // (drawOpenings is GONE. The mouth is painted by the march now -- see
    // cavernSurface.apertureAt. A screen-space quad over the finished frame could never
    // blend with a world drawn at 1/PIX through a band pipeline, however it was eroded or
    // bloomed, because it was a different renderer wearing the same colours.)

    drawArena(vctx) {
      // ── THE ARENA RING, AS ON THE SURFACE (Mac 2026-07-19) ──────────────────────────
      // "Reuse the same system as the surface. Visuals and everything." So this is the
      // surface's own arena wall, term for term (surfaceWorld ~3112): a world-anchored
      // ellipse -- the projection squashes y by T_CT -- with a pulsing double line and a
      // faint containment fill, snapping in over 0.4s on the seal. It replaces every version
      // of the door gate: the standing field, the perimeter staircase, all of it. A ring is
      // symmetric by construction, has nothing to miss and nothing to leak through, and it
      // is the same shape a player already knows from a surface fight.
      if (O.enc && O.enc.arena && O.fade > 0.01) {
        const a = O.enc.arena;
        const pulse = 0.6 + 0.4 * Math.sin(O.t * 8.3);
        const seal = Math.min(1, O.fade); // the snap-in rides the same eased scalar
        const rx = a.radius * ZV * seal,
          ry = a.radius * ZV * T_CT * seal;
        const cxp = O.projX(a.x),
          cyp = O.projY(a.y, field.hfAt(a.x, a.y));
        vctx.save();
        vctx.globalCompositeOperation = 'lighter';
        vctx.strokeStyle = 'rgba(120,232,243,' + (0.5 * pulse).toFixed(2) + ')';
        vctx.lineWidth = 3;
        vctx.beginPath();
        vctx.ellipse(cxp, cyp, rx, ry, 0, 0, 6.283);
        vctx.stroke();
        vctx.strokeStyle = 'rgba(180,250,255,' + (0.3 * pulse).toFixed(2) + ')';
        vctx.lineWidth = 1.5;
        vctx.beginPath();
        vctx.ellipse(cxp, cyp, rx * 0.97, ry * 0.97, 0, 0, 6.283);
        vctx.stroke();
        vctx.globalAlpha = 0.06 * pulse;
        vctx.fillStyle = '#7de8f3';
        vctx.beginPath();
        vctx.ellipse(cxp, cyp, rx, ry, 0, 0, 6.283);
        vctx.fill();
        vctx.restore();
      }
    },
  };
  return O;
}
