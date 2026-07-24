// ── THE CAVERN'S SURFACE ─────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 3. The shading pipeline's world-facing half, moved
// verbatim from the walk view: the per-biome material layer, the band pipeline itself, and
// the door detail. This is the first slice that could not simply be lifted -- shadeRGB reads
// the composite, the biome, the openings and the doors -- so its world is HANDED to it now
// instead of reached for.
//
// `deps` are the things that do not change across a run: the samplers over the baked
// composite, its bounds, and the zone-wash flag. The FRAME fields on the returned object are
// set once per frame by the caller -- biome, openings, doors, the clock, the sun. That split
// is what the scene's constructor will be, so it is worth stating plainly: everything a
// cavern needs to shade itself is either a sampler over its own bake or one of six values.
//
// The move was mechanical and auditable: the text is the prototype's, with exactly these
// substitutions -- activeBiome -> S.biome, openings -> S.openings, doors -> S.doors, tNow ->
// S.t, showZones/combatAt/elev/the bounds -> deps, and sunEl()/dayAmt() -> the frame's
// precomputed S.el / S.day (identical arithmetic: the clock does not move mid-frame).
// Verified by test-harness/cavern-frame.mjs at 0 bytes.
import { smooth, hash2, norm3, rampRGB, vn, mix3, seamF } from './cavernShade.js';
import { skyGroundAt } from './cavernDay.js';
import { ROCK } from './composite.js';

const FLOORMIN = -30;
const LIGHT = norm3(0.16, 0.2, 0.97);
const AMB = 0.32,
  DIR = 0.78;
// pixel-art piece 2: the ramp lookup snaps to this many bands.
// exported as the pipeline's IMPORT SURFACE: nothing outside reads them today (the walk view
// stopped needing them when the pipeline moved), but the band count is the first dial a scene
// or a tuner reaches for, and it should not be re-derived when one does.
export const SHADE_BANDS = 9;
// ── HOW DARK A CAVE IS (Mac 2026-07-24: "I want to make dungeons feel
// darker") ──────────────────────────────────────────────────────────────────
// This scales the AMBIENT term only -- the lambert off the rock's own shape --
// and deliberately not the material layer or the crystals. Dimming ambient
// while leaving what makes its own light is the whole difference between a
// dark cave and a grey one: lava veins still burn, crystals still pool, and
// the rock between them goes properly black. At 1.0 the cave is what it was
// before this line existed, so the change is one number to revert or tune.
export const CAVE_DARK = 0.66;
// how many cel bands a crystal lifts the rock at its brightest. Raised with
// CAVE_DARK: against a dimmer ambient the crystals have to carry more of the
// contrast, and a fully lit spot should still be able to reach the ramp's top.
export const LIGHT_BANDS = 3.4;
export const BAND_SCALE = (SHADE_BANDS - 1) / 4; // TEX deltas were tuned against a 5-band ramp
const FAR_FACE = 1.15; // bands of tonal spread on the mass beyond the map
const SHAFT_LIP = 8; // the shaft starts a little outside the mouth, so the sill is lit too

// The accent dials. Exported as one object because the prototype's URL switch mutates it in
// place to tune on-device -- that switch reads `location` and stays in the prototype where it
// belongs; a module has no business knowing about a query string.
export const TEX = {
  strata: 0.55, // sedimentary banding up the wall
  grit: 0.18, // ground rubble speckle (piece 2 dropped it: the cell carries the read)
  seam: 0.9, // slab / plate seams
  plate: 0.35, // per-plate shade variation
  scorch: 1.6, // battle damage
  rivet: 0.9, // bolt dots at the plate corners
  rib: 1.7, // bulkhead ribs (brighter)
  fracture: 1.1, // ice grooves
  tintSteps: 4, // material mixes land in this many flat steps
  // the mouth's shaft: reach in world units, the rest in quarter-of-the-ramp units.
  // On the URL like every other dial -- ?shaftLight=0 turns the light off without
  // touching the aperture, which is how the two were told apart when they were built.
  shaftReach: 150, // how far the light throws at a horizon sun
  shaftLight: 2.6, // bands ADDED at the threshold under a noon sun
  shaftDark: 1.2, // bands REMOVED at the threshold under a night sky
  // piece 2, the floor's slab cell (all in quarter-of-the-ramp units, x BAND_SCALE)
};

// ── THE APERTURE (Mac 2026-07-20: "you can do so much better than this") ────────────────
// The mouth used to be painted by the OVERLAY -- a screen-space quad over the finished frame,
// with its own colours and its own alpha. That is why no amount of erosion or bloom made it
// blend: it was a different renderer. Everything else in the frame comes out of the march --
// world-anchored samples, the biome ramp, the band snap, the slab falloff, the ledge ink, all
// at 1/PIX resolution on the pixel grid -- and the mouth came out of a canvas fill on top.
//
// It is part of the march now. `apertureAt` answers, for a world point on rock, whether that
// point is inside an opening; the march then paints the sky there instead of the stone, with
// the SAME falloff, the same band discipline and the same grid. It cannot fail to blend,
// because it is made of the same pixels as the wall it is cut into.
//
// The erosion is in WORLD space, not screen space: the ragged edge is a property of the rock,
// so it holds still under a moving camera by construction rather than by care.
const AP_BITE = 5.5; // world units of rock biting into the opening's edge
// The mouth's height, in MULTIPLES of the wall's own floor-to-rock span. Exported because
// both the scene and the prototype compute `apHeight` from it, and a number that must agree
// across two files with nothing making it agree is how the entry radius drifted from the hole
// it was supposed to match (2026-07-21). It lives with the aperture it sizes.
export const MOUTH_H = 1.6;
export function createCavernSurface(deps) {
  const S = {
    // set once per frame by the caller
    biome: null,
    openings: [],
    doors: [],
    t: 0,
    el: 0, // the sun's height  (cavernDay.sunElFor)
    day: 0, // the daylight fraction (cavernDay.dayAmtFor)
    shade: null,
    // is this world point inside a mouth? Returns the aperture's own 0..1 height fraction
    // (0 at the sill, 1 at the lintel) or -1 for solid rock. The march asks per ROW, so the
    // opening gets a real silhouette rather than a projected rectangle.
    apertureAt(wx, wy, h) {
      for (let i = 0; i < S.openings.length; i++) {
        const o = S.openings[i];
        if (o.dy > 0) continue; // faces away from a fixed camera: never seen, never painted
        // along the wall, and out through it
        const a = Math.abs((wx - o.x) * -o.dy + (wy - o.y) * o.dx);
        const d = (wx - o.x) * o.dx + (wy - o.y) * o.dy;
        if (d < -AP_DEPTH) continue; // deeper inside the room than the wall it is cut into
        // the rock bites in from both jambs, world-anchored at two scales
        const lat = o.dx === 0 ? wx : wy;
        const bite =
          (hash2(Math.floor(lat / 9), 17) * 0.7 + hash2(Math.floor(lat / 3) + 5, 29) * 0.3) *
          AP_BITE;
        const half = (o.w * S.apWiden) / 2 - bite;
        if (a > half) continue;
        // and from the lintel, so the head of the opening is ragged too
        const bite2 =
          hash2(Math.floor(lat / 7) + 11, 41) * 0.6 + hash2(Math.floor(lat / 2) + 3, 53) * 0.4;
        const base = S.apBase,
          top = base + S.apHeight - bite2 * AP_BITE * 1.6;
        if (h < base || h > top) continue;
        return (h - base) / Math.max(1, top - base);
      }
      return -1;
    },
    // the frame sets these with the openings: where the sill sits, how tall the mouth is,
    // and how far past its port it spans
    // the sky seen through an opening, banded like everything else. `u` is the aperture's
    // own height fraction: the light is strongest at the head, where the sky actually is.
    skyAt(wx, wy, u) {
      const g = skyGroundAt(wx, wy, S.day, S.el);
      const f = 0.58 + 0.42 * u;
      return [g[0] * f, g[1] * f, g[2] * f];
    },
    apBase: -12,
    apHeight: 90,
    apWiden: 1.35,
  };
  const AP_DEPTH = 14; // how far inside the wall plane the opening still reads
  let _tintCol = null,
    _tintAmt = 0;

  // per-biome surface treatment layered onto the ramp colour
  // ── TEXTURE PIECE 1: THE MATERIAL LAYER JOINS THE BANDS (Mac 2026-07-19) ──────────
  // Piece 2 snaps the lambert to SHADE_BANDS cel steps, and the wall proves it works: the
  // terrain's own writes land on FOUR tones there. The floor did not -- 241 tones, 70
  // luminance levels -- because `treat` ran AFTER the ramp and multiplied the banded RGB by
  // continuous noise: strata, mottle, grit, plate variation, scorch, seams. Measured with
  // treat disabled the same floor writes 26 tones, so ~90% of the spray was this one layer.
  // Now every LUMINANCE accent returns a delta in BANDS (positive = toward the lit end) and
  // is summed into the band scalar before the single snap, so the ramp is read once and the
  // tone count is the band count by construction. A multiply of 0.78 was about a quarter of
  // the ramp at five bands, hence roughly -0.9 of a band; each constant below is that
  // conversion, tuned as its own dial.
  // MATERIAL accents (lava veins, moss, ice sheen, rust, hull glow, chevrons) are genuine
  // COLOUR changes, not luminance, so they still mix -- but through one slot with a
  // QUANTISED amount, so they land as flat clusters instead of a smooth wash.
  function treatBand(kind, wx, wy, z, sh, lam, tint, glow) {
    const floor = z < -2;
    let d = 0;
    _tintCol = null;
    _tintAmt = 0;
    const wear = (c, a) => {
      if (a > 0) {
        _tintCol = c;
        _tintAmt = Math.min(1, a);
      }
    };
    if (kind === 'rock' || kind === 'strata') {
      // sedimentary strata: brightness banding up the wall (z) + faint mottle
      const amp = kind === 'strata' ? 1 : 0.5;
      const band = Math.sin(z * 0.85 + vn(wx * 0.04, wy * 0.04) * 3.2);
      d += band * amp * TEX.strata;
      d += (vn(wx * 0.25, wy * 0.25) - 0.5) * 0.4 * TEX.strata;
      // grit / rubble speckle scattered on the ground
      // the per-texel grit drops to a whisper: the CELL carries the surface read now, and
      // at ~1 texel per world unit this term WAS the static (piece 2)
      if (floor) d += (vn(wx * 0.55, wy * 0.55) - 0.5) * 2 * TEX.grit;
    } else if (kind === 'lava' && floor && tint) {
      // floor: broad molten pools + bright veins, emissive
      const pool = vn(wx * 0.02, wy * 0.02);
      if (pool > 0.62) wear(tint, Math.min(1, (pool - 0.62) * 3) * 0.85);
      const n = vn(wx * 0.06, wy * 0.06);
      const vein = 1 - Math.min(1, Math.abs(n - 0.5) / 0.07);
      if (vein > 0) wear(tint, vein * vein * 0.92);
    } else if (kind === 'ice') {
      // sheen on lit faces + thin darker fracture grooves
      if (sh > 0.72 && tint) wear(tint, (sh - 0.72) * 0.5);
      const n = vn(wx * 0.045, wy * 0.045);
      const fr = 1 - Math.min(1, Math.abs(n - 0.5) / 0.045);
      if (fr > 0) d -= fr * TEX.fracture;
      if (floor && tint) {
        // frost flecks scattered on the ice floor
        const fp = vn(wx * 0.42, wy * 0.42);
        if (fp > 0.6) wear(tint, (fp - 0.6) * 0.6);
      }
    } else if (kind === 'moss' && tint) {
      // lichen on lit upper rock, denser ground cover on the floor
      if (lam > 0.3) {
        const n = vn(wx * 0.03, wy * 0.03);
        if (n > 0.55) wear(tint, Math.min(1, (n - 0.55) * 2) * 0.5);
      }
      if (floor) {
        const m = vn(wx * 0.045, wy * 0.045);
        if (m > 0.45) wear(tint, Math.min(1, (m - 0.45) * 2) * 0.6);
      }
    } else if (kind === 'station') {
      // man-made hull: plating + structure that reads as a ship interior
      const P = floor ? 16 : 30;
      // panel-seam grid (tighter deck grating on the floor)
      const seam = Math.min(seamF(wx, P, floor ? 1.8 : 2.6), seamF(wy, P, floor ? 1.8 : 2.6));
      d += (seam - 1) * 2.2 * TEX.seam;
      // per-plate shade variation
      d += (hash2(Math.floor(wx / P), Math.floor(wy / P)) - 0.5) * 0.8 * TEX.plate;
      // rivets: dark bolt dots at the plate corners
      if (seamF(wx, P, 2.4) < 0.6 && seamF(wy, P, 2.4) < 0.6) d -= TEX.rivet;
      // rust streaks
      if (tint) {
        const r = vn(wx * 0.03, wy * 0.03);
        if (r > 0.55) wear(tint, Math.min(1, (r - 0.55) * 2) * 0.4);
      }
      // scorched battle damage
      const sc = vn(wx * 0.05 + 19, wy * 0.05 + 7);
      if (sc > 0.66) d -= Math.min(1, (sc - 0.66) * 3) * TEX.scorch;
      if (!floor) {
        // bulkhead ribs: brighter vertical structural frames at wide intervals
        const rib = seamF(wx, 84, 5.5);
        if (rib < 1) d += (1 - rib) * TEX.rib;
        if (glow) {
          // emergency light strip low on the wall, with dead + flickering segments (derelict)
          if (z > -7.5 && z < -5.5) {
            const seg = Math.floor(wx / 46);
            if (hash2(seg, 3) >= 0.22) {
              const fl = 0.55 + 0.45 * Math.sin(S.t * (2.2 + hash2(seg, 9) * 3) + seg * 1.7);
              const flick = hash2(seg, 5) < 0.32 ? fl : 0.9;
              wear(glow, 0.72 * flick);
            }
          }
          // console / status lights: rare bright dots still drawing power, blinking
          const cgx = Math.floor(wx / 22),
            cgy = Math.floor(z * 1.5);
          if (hash2(cgx, cgy * 7 + 13) > 0.93 && seamF(wx, 22, 3) > 0.4) {
            const blink = Math.sin(S.t * 4 + cgx) > 0.2 ? 1 : 0.15;
            wear(glow, 0.85 * blink);
          }
        }
      } else {
        // deck: occasional yellow hazard chevron bands
        if (((Math.floor(wy / 70) % 5) + 5) % 5 === 0) {
          if (((Math.floor((wx + wy) / 8) % 2) + 2) % 2 === 0) wear(CHEVRON, 0.5);
        }
      }
    }
    return d;
  }
  const CHEVRON = [228, 198, 48]; // the deck's hazard stripe, hoisted out of the hot path
  function shadeRGB(wx, wy, z) {
    const e = 1.3;
    const zx = deps.elev(wx + e, wy) - deps.elev(wx - e, wy);
    const zy = deps.elev(wx, wy + e) - deps.elev(wx, wy - e);
    const n = norm3(-zx / (2 * e), -zy / (2 * e), 1);
    let lam = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2];
    if (lam < 0) lam = 0;
    let sh = AMB + DIR * lam;
    const hfac = (z - FLOORMIN) / (ROCK - FLOORMIN);
    sh *= 0.74 + 0.26 * smooth(hfac);
    // paint the wall/floor through the active biome ramp (shadow -> lit maps dark -> light
    // stop). Pixel-art piece 2: the ramp parameter SNAPS to SHADE_BANDS levels -- the
    // continuous lambert becomes flat cel bands (the sprites' own language).
    const u0 = (sh - 0.25) / 0.85;
    // THE BAND SCALAR. Everything that changes LUMINANCE is summed here, in band units,
    // BEFORE the one snap below -- the material layer (treatBand) and the floor's own
    // structure. Nothing multiplies the ramp's output any more, so the surface cannot
    // drift off its steps.
    // the ambient term, dimmed by CAVE_DARK -- everything that makes its own
    // light is added AFTER this and keeps its full strength
    let bandF = Math.max(0, Math.min(1, u0)) * (SHADE_BANDS - 1) * CAVE_DARK;
    bandF += treatBand(S.biome.treat, wx, wy, z, sh, lam, S.biome.tint, S.biome.glow) * BAND_SCALE;
    // ── CRYSTAL LIGHT ([[Cavern Prop Arc]] S2c, Mac: the crystals are real
    // light) ────────────────────────────────────────────────────────────────
    // It enters HERE, in the one luminance sum, before the single cel snap --
    // so a lit pool lands ON the ramp's own steps instead of floating above
    // them as a blended overlay would. Authored directly in 9-band units, so
    // it does NOT take BAND_SCALE (which exists to rescale the TEX deltas
    // that were tuned against a 5-band ramp).
    if (deps.lightAt) bandF += deps.lightAt(wx, wy) * LIGHT_BANDS;
    // ── THE MASS BEYOND THE PLAY SPACE GETS A FACE ──────────────────────────────────
    // Off the grid hfAt answers a flat ROCK, so the rock closing the view was ONE constant
    // height and therefore one constant tone: 26 straight rows of identical luminance in a
    // playtest frame, the top 60% of the screen dead. It is the largest area on screen and
    // it was carrying nothing.
    // The fix is NOT relief. Real height variation there was tried twice -- interpolated
    // noise, then cheap block hashes -- and cost the march 0.5 -> 5.7 and then 8.5 ms per
    // frame, because a varying silhouette stops columns terminating the moment the mass
    // covers them, which is exactly what made closing the void cheap in the first place.
    // So the geometry stays flat and its SHADING varies instead: two world-anchored block
    // hashes moving the band, at the cost of two hashes per drawn pixel and not one extra
    // sample.
    if (
      z >= ROCK - 0.8 &&
      (wx <= deps.bounds.WXMIN ||
        wx >= deps.bounds.WXMAX ||
        wy <= deps.bounds.WYMIN ||
        wy >= deps.bounds.WYMAX)
    ) {
      const m = hash2(Math.floor(wx / 68), Math.floor(wy / 68)),
        f2 = hash2(Math.floor(wx / 21) + 31, Math.floor(wy / 21) + 17);
      bandF += ((m - 0.5) * FAR_FACE + (f2 - 0.5) * FAR_FACE * 0.55) * BAND_SCALE;
    }
    // ── THE MOUTH'S SHAFT (all that remains of the floor's own pass) ────────────────
    // The ground CELL is gone (Mac 2026-07-19: "remove the ground cells completely").
    // Texture piece 2 gave the floor a 12-unit slab -- a joint, a body tone, lit and dark
    // faces -- and every part of it came off in turn on Mac's eye: the joint drew a grid
    // over the room, the body tone read as grey rectangles, and the faces never fired at
    // all (their gate was unreachable). What was left was a cell that cost work and drew
    // nothing. The floor is its own lambert through the band pipeline now, which is what
    // it was before the piece and what Mac has approved since.
    // The shaft stays because it was never part of the cell: it is the light a mouth lets
    // in, and it belongs to the opening.
    if (n[2] >= 0.72 && z < -2 && S.openings.length) {
      // ── THE SHAFT: the light that comes IN through a mouth ────────────────────
      // Expressed in BANDS, like every other accent, so it lands on the surface's own
      // cel steps instead of spraying a smooth gradient over them (the quantise-last
      // law from texture piece 1). Geometry: depth INTO the room along the mouth's
      // inward normal, gated to the mouth's own lateral width -- the same slot the
      // aperture uses, so what falls on the floor lines up with what you can see out
      // of. The REACH rides the sun's height: a low sun throws a long finger down the
      // corridor, a high sun a short pool at the threshold. And the sign follows the
      // day -- at night the opening DRAINS light rather than adding it, so the mouth
      // reads as a cold cut in the floor (Mac: "light or shadow, depending on time of
      // day").
      for (let oi = 0; oi < S.openings.length; oi++) {
        const o = S.openings[oi];
        // the same rule the painting follows: a mouth facing +y is never seen from inside,
        // so its light must not land either -- a shaft with no visible source is worse than
        // no shaft. The bake still carries the opening; only this camera cannot use it.
        if (o.dy > 0) continue;
        const din = -((wx - o.x) * o.dx + (wy - o.y) * o.dy); // into the room
        if (din < -SHAFT_LIP) continue;
        const el = S.el,
          day = S.day;
        const reach = TEX.shaftReach * (0.45 + 0.85 * (1 - Math.abs(el)));
        if (din > reach) continue;
        const across = Math.abs((wx - o.x) * -o.dy + (wy - o.y) * o.dx);
        if (across > o.w / 2) continue;
        const t = 1 - Math.max(0, din) / reach;
        const fall = t * t;
        bandF += (day * TEX.shaftLight - (1 - day) * TEX.shaftDark) * fall * BAND_SCALE;
        // the shaft carries the sky's colour too, quantised like any other material mix
        if (day > 0.04) {
          const horizon = 1 - Math.abs(el);
          _tintCol = [255, 210 - 60 * horizon, 170 - 110 * horizon];
          _tintAmt = Math.min(0.55, fall * day * 0.6);
        }
      }
    }
    // THE DITHER IS GONE (Mac 2026-07-19: "we can honestly remove the dithering lines").
    // Recorded because this reverses an earlier call: a removal shipped on 2026-07-12 and
    // Mac git-reverted it whole the same day. What changed is underneath it -- the band
    // transition had nothing to land on then, so an undithered edge was a bare contour
    // across empty tone. The floor now has a CELL (texture piece 2), so a band edge falls
    // on a joint, a face or a body it belongs to, and the ordered pattern that used to
    // carry the transition is just a 4x4 lattice drawn over structure that no longer needs
    // it. Plain nearest-band rounding.
    const bq = Math.max(0, Math.min(SHADE_BANDS - 1, Math.round(bandF)));
    const col = rampRGB(S.biome.rgb, bq / (SHADE_BANDS - 1));
    // the material slot: one mix, its amount quantised, so a vein or a lichen patch lands
    // as flat clusters rather than a smooth wash
    if (_tintAmt > 0 && _tintCol)
      mix3(col, _tintCol, Math.round(_tintAmt * TEX.tintSteps) / TEX.tintSteps);
    // (the post-treat per-channel snap retired here: it existed to break up the smooth
    // mottle this pipeline no longer produces, and snapping channels INDEPENDENTLY was
    // itself a hue-jitter source. Its constant QCH outlived it in the prototype with no
    // reader, and the 2026-07-20 audit removed it -- a justification comment in one file
    // for a constant in another is how a dead thing survives a sweep.)
    if (deps.showZones && z < -2 && deps.combatAt(wx, wy)) {
      col[0] = Math.min(255, col[0] + 20);
      col[1] *= 0.84;
      col[2] *= 0.76;
    }
    if (S.doors.length) doorDetail(wx, wy, z, col, S.biome.type === 'STATION', S.biome.glow);
    return col;
  }

  // entrance / door detail at each connected port: glowing bulkhead S.doors + hazard
  // thresholds for stations, shadowed rocky mouths for caves
  function doorDetail(wx, wy, z, col, building, glow) {
    const floorHere = z < -2;
    for (let i = 0; i < S.doors.length; i++) {
      const d = S.doors[i],
        rx = wx - d.x,
        ry = wy - d.y;
      const v = rx * d.dx + ry * d.dy; // along the outward normal (>0 = corridor side)
      if (v < -8 || v > 22) continue; // only near the wall plane
      const u = rx * -d.dy + ry * d.dx, // along the edge
        half = d.w / 2,
        au = Math.abs(u);
      if (au > half + 6) continue; // outside the opening + frame
      if (building) {
        if (!floorHere && au > half - 3 && au < half + 5) {
          // glowing bulkhead door frame post
          if (glow) mix3(col, glow, 0.5);
          else {
            col[0] *= 1.3;
            col[1] *= 1.3;
            col[2] *= 1.3;
          }
        } else if (floorHere && au < half) {
          // hazard threshold across the doorway
          if (((Math.floor((u + v) / 6) % 2) + 2) % 2 === 0) mix3(col, [228, 198, 48], 0.5);
        }
      } else if (floorHere && au < half) {
        // cave mouth: shadowed opening
        col[0] *= 0.66;
        col[1] *= 0.66;
        col[2] *= 0.66;
      } else if (!floorHere && au > half - 3 && au < half + 6) {
        // lit rocky jamb framing the mouth
        col[0] *= 1.14;
        col[1] *= 1.14;
        col[2] *= 1.14;
      }
    }
  }

  S.shade = shadeRGB;
  return S;
}
