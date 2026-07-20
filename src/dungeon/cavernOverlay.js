// ── THE CAVERN'S OVERLAYS ────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 6. The projection, and the two things drawn in WORLD
// space over the terrain: the opening painted on solid wall, and the arena ring a sealed zone
// stands inside. Moved verbatim from the walk view.
//
// The projection lives here because everything that projects is an overlay -- the terrain
// does its own in lo space, inside the march. These use the TRUE camera, not the snapped one:
// the sub-pixel blit draws the raster where the true camera says, so an overlay pinned to the
// quantum would slide against the ground it stands on.
import { skyGroundAt } from './cavernDay.js';
import { hash2 } from './cavernShade.js';
import { ROCK } from './composite.js';
import { RW, ZV, T_CT, T_HS, camZ, HORIZON } from './cavernTerrain.js';

// the painted opening's shape. A door is TALLER than it is wide, and the wall it is painted
// on is only ~20 world units, so the width is its own number rather than the port's.
// THE MOUTH IS THE WHOLE WALL (Mac 2026-07-20: "this needs to encompass the entire wall.
// It's too small"). It has been sized twice and both were wrong in the same direction. First
// it took the PORT's full width at 0.62 of the wall's height -- 127 screen px by 14, a
// letterbox bar. Then it was narrowed to a door's proportions, 34 units wide, which read as a
// door set INTO a wall. It is not a door: it is where the cavern ends and the sky begins, so
// it takes the wall -- the port's full span, the full floor-to-rock height, and a little
// PROUD of the rock line so no lip of stone caps it.
// Height is the third correction, and the one that names the real constraint (Mac: "it should
// be taller. Looks like you're walking over it"). The wall a mouth is painted on is only
// ROCK - floor = 20 world units, which is 23 SCREEN PX at this projection -- while the machine
// standing in front of it is 75px. Three times the height of the thing it walks into, so of
// course it reads as walking over it.
// The painting is not bound by that. It is a visual on solid rock by design, not a hole cut
// to the geometry's height, so DOOR_H is a multiple of the wall's span rather than a fraction
// of it: the mouth rises well past the rock line and the machine walks INTO it.
const DOOR_WIDEN = 1.35, // the opening spans the port and then some: no jamb of wall either side
  DOOR_H = 4.6, // MULTIPLES of floor-to-rock: ~105px, half again the machine's own height
  DOOR_STEPS = 6, // the opening's own flat bands, brightest at the top
  EDGE_BITE = 9; // screen px of rock eaten back per column, world-anchored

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

    drawOpenings(vctx) {
      // ── THE OPENING, PAINTED ON SOLID WALL (Mac 2026-07-19) ─────────────────────────
      // "The entrance hall is awful. Just place the entrance visual on solid wall." So the
      // rock is never cut: at each of the layout's two openings -- the free port nearest the
      // spawn and the one farthest from it -- a doorway is painted onto the wall face, and
      // the light it lets in falls on the floor in front of it (the shaft, in shadeRGB).
      // Built the same way the gate is, because it is the same kind of object: a quad
      // standing in the wall, with its own jambs and lintel and a bloom around it. What it
      // shows through is the DAY -- skyGround's colour -- so the doorway is white-hot at
      // noon, molten at the horizon hours and a cold slot at night.
      for (let i = 0; i < O.openings.length; i++) {
        const o = O.openings[i];
        // A MOUTH THAT FACES AWAY IS NOT PAINTED. The camera's yaw is fixed looking -y, so a
        // +y-facing opening can only be seen from outside the map -- painting it is work
        // nobody sees, and worse, its bloom bleeds through the wall it is behind. The bake
        // still RETURNS it (composite.js ranks by facing and flags what it had to settle
        // for), because Phase C pairs a cavern to two surface mouths and needs both ends
        // whether or not this camera can look at one.
        if (o.dy > 0) continue;
        const hw = (o.w * DOOR_WIDEN) / 2;
        // the doorway's feet, on the wall line, and the floor just inside it
        const ax = o.dx === 0 ? o.x - hw : o.x,
          ay = o.dx === 0 ? o.y : o.y - hw;
        const bx = o.dx === 0 ? o.x + hw : o.x,
          by = o.dx === 0 ? o.y : o.y + hw;
        // ONE floor reference for the whole mouth, taken at its CENTRE (Mac 2026-07-20: "why
        // is it a triangle"). Each foot used to sample the floor under itself, which is fine
        // while the opening is no wider than the floor it stands on -- and it is not, since it
        // widens past the port deliberately. The outer feet land on ROCK, where (ROCK - f)
        // collapses toward zero and that side of the mouth loses its height: measured, the
        // entrance rose 60 on one foot against 49 on the other, and the EXIT rose 4 against 0,
        // a sliver. A wedge, which is the triangle. One reference makes the opening a
        // rectangle by construction, whatever the ground does at its corners.
        const cf = field.hfAt(o.x - o.dx * 5, o.y - o.dy * 5);
        const fa = cf,
          fb = cf;
        const top = cf + (ROCK - cf) * DOOR_H;
        const topA = top,
          topB = top;
        const x0 = O.projX(ax),
          y0 = O.projY(ay, fa),
          x1 = O.projX(bx),
          y1 = O.projY(by, fb),
          y0t = O.projY(ay, topA),
          y1t = O.projY(by, topB);
        const sky = skyGroundAt2(o.x, o.y);
        const day = O.day;
        // ── THE APERTURE IS EATEN OUT OF ROCK, NOT PASTED ON IT ────────────────────────
        // Mac 2026-07-20: "give it a better texture that blends into terrain." It was a clean
        // projected rectangle under an alpha wash -- a panel, and rock has no straight edges.
        // It is drawn per COLUMN now, and every column's top and bottom are eaten back by a
        // world-anchored hash, so the stone bites into the opening the way it bites into
        // everything else the march draws. World-anchored is the load-bearing word: the same
        // world x always erodes by the same amount, so the silhouette does not crawl when the
        // camera moves, which is the law the terrain already lives under.
        const PIXQ = 3; // the pixel grid the whole frame is drawn on
        const span = x1 - x0;
        const cols = Math.max(1, Math.round(Math.abs(span) / PIXQ));
        const worldAt = (u) => (o.dx === 0 ? ax + (bx - ax) * u : ay + (by - ay) * u);
        // the rock's bite, in screen px, from two octaves of a world-anchored hash
        const bite = (u, salt) => {
          const w = worldAt(u);
          const a1 = hash2(Math.floor(w / 7) + salt, salt * 13);
          const a2 = hash2(Math.floor(w / 3) + salt * 5, salt * 7 + 3);
          return (a1 * 0.7 + a2 * 0.3) * EDGE_BITE;
        };
        for (let c = 0; c < cols; c++) {
          const u = c / cols;
          const cx0 = x0 + span * u,
            cw = span / cols;
          const yb = y0 + (y1 - y0) * u; // the sill, following the wall line
          const yt = y0t + (y1t - y0t) * u; // the lintel
          const eatTop = bite(u, 1),
            eatBot = bite(u, 2) * 0.45;
          const top = yt + eatTop,
            bot = yb - eatBot;
          if (bot <= top) continue; // the rock closed over this column entirely
          // the fill bands, brightest at the top where the sky actually is
          for (let k = 0; k < DOOR_STEPS; k++) {
            const t0 = k / DOOR_STEPS,
              t1 = (k + 1) / DOOR_STEPS;
            const f = 0.55 + 0.45 * t0;
            vctx.fillStyle =
              'rgba(' +
              Math.round(sky[0] * f) +
              ',' +
              Math.round(sky[1] * f) +
              ',' +
              Math.round(sky[2] * f) +
              ',' +
              (0.62 + 0.3 * day) +
              ')';
            const ya = top + (bot - top) * t0,
              yz = top + (bot - top) * t1;
            vctx.fillRect(
              Math.floor(cx0 / PIXQ) * PIXQ,
              Math.floor(ya / PIXQ) * PIXQ,
              Math.ceil(Math.abs(cw) / PIXQ) * PIXQ,
              Math.max(PIXQ, Math.ceil((yz - ya) / PIXQ) * PIXQ),
            );
          }
          // THE LIT LIP: the cut edge of the rock, catching the light from behind it. One
          // grid pixel, following the eaten silhouette rather than a drawn straight line.
          vctx.fillStyle = 'rgba(255,255,255,' + (0.1 + 0.3 * day) + ')';
          vctx.fillRect(
            Math.floor(cx0 / PIXQ) * PIXQ,
            Math.floor(top / PIXQ) * PIXQ,
            Math.ceil(Math.abs(cw) / PIXQ) * PIXQ,
            PIXQ,
          );
        }
      }
    },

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
  const skyGroundAt2 = (wx, wy) => skyGroundAt(wx, wy, O.day, O.el);
  return O;
}
