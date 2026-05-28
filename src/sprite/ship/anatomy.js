// ─────────────────────────────────────────────────────────────────
// Ship Anatomy - parametric geometry for the procedural ship.
//
// Sibling of src/sprite/anatomy.js (the body). That file hard-codes a
// single locked silhouette; ships are MODULAR, so geometry must be
// derived from a ShipSpec instead of constants. The whole derivation
// happens once in computeLayout() and every module reads from it. No
// module computes its own dimensions or contains magic offsets.
//
// COORDINATE CONVENTIONS (both views use the Grid: signed-X, y=0 at
// the BOTTOM of the grid, y increases UP):
//
//   TOP VIEW (traversal sprite, looking straight down):
//     - The ship points UP the screen. Nose is at the TOP rows,
//       engines + plume at the BOTTOM rows.
//     - x=0 is the keel centerline; the silhouette is mirror-symmetric
//       across x=0 (so the side flip never applies to the top view).
//     - Light is read from the nose/top, so dorsal-forward planes are
//       LIGHT and the tail is in SHADOW.
//
//   SIDE VIEW (flippable profile):
//     - The ship points RIGHT (+X = nose). A left-facing ship is the
//       same sprite drawn with a horizontal flip, so we only author
//       the right-facing profile.
//     - y=0 is the lowest keel pixel; y increases toward the dorsal
//       spine. Light is read from the top.
//
// A LAYOUT (returned by computeLayout) carries fully-resolved grid
// sizes, anchors, hull envelopes, and the placed positions of every
// module for BOTH views. Modules never see the raw spec geometry,
// only the layout.
// ─────────────────────────────────────────────────────────────────

// ─── Math helpers ────────────────────────────────────────────────

export function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function mix(a, b, t) {
  return a + (b - a) * t;
}

/** Smooth Hermite ease, 0..1 in, 0..1 out. */
export function smoothstep(t) {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
}

/**
 * Deterministic 0..1 hash from an integer + seed. Used for greeble
 * placement so the same spec+seed always yields the same ship.
 */
export function hash(n, seed) {
  let h = (Math.imul(n ^ seed, 2654435761) ^ (seed << 13)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967295;
}

// ─── Profile primitives ──────────────────────────────────────────
// Both views share the same idea: a fraction-of-max curve along the
// hull's long axis, with a forward "shoulder" peak and tapered ends.
// `profile` warps where the peak sits and how hard the ends pinch.

const SHOULDER_T = { spindle: 0.58, wedge: 0.72, slab: 0.5 };

/**
 * Top-view half-beam fraction (0..1 of max) at long-axis position t,
 * where t=0 is the tail and t=1 is the nose tip.
 */
function topBeamFrac(profile, t, noseTaper, tailTaper) {
  const sh = SHOULDER_T[profile] ?? SHOULDER_T.spindle;
  const tail = clamp01(tailTaper);
  const nose = clamp01(noseTaper);
  if (t <= sh) {
    const u = sh === 0 ? 1 : t / sh; // tail -> shoulder
    if (profile === 'wedge') return mix(tail, 1, u);
    if (profile === 'slab') return mix(mix(tail, 1, 0.7), 1, smoothstep(u));
    return mix(tail, 1, smoothstep(u));
  }
  const u = (t - sh) / (1 - sh); // shoulder -> nose
  if (profile === 'wedge') return mix(1, nose, smoothstep(u));
  if (profile === 'slab') return mix(1, mix(nose, 1, 0.15), smoothstep(u));
  return mix(1, nose, Math.pow(smoothstep(u), 1.25));
}

/**
 * Side-view thickness fraction (0..1 of max) at long-axis position s,
 * s=0 tail, s=1 nose. Hump sits slightly forward (spine + canopy).
 */
function sideThickFrac(profile, s, noseTaper, tailTaper) {
  const hump = profile === 'wedge' ? 0.55 : profile === 'slab' ? 0.5 : 0.46;
  const tail = clamp01(tailTaper);
  const nose = clamp01(noseTaper);
  if (s <= hump) {
    const u = s / hump;
    return mix(mix(0.42, 0.7, tail), 1, smoothstep(u));
  }
  const u = (s - hump) / (1 - hump);
  return mix(1, mix(0.18, 0.42, nose), smoothstep(u));
}

// ─── Layout ──────────────────────────────────────────────────────

/**
 * Resolve a ShipSpec into concrete pixel geometry for both views.
 * Pure function of the spec; safe to call repeatedly.
 *
 * @param {object} spec see index.js defaultShipSpec() for the schema
 * @returns {object} { top, side } layout
 */
export function computeLayout(spec) {
  const hull = spec.hull;
  const L = Math.max(8, Math.round(hull.length)); // hull rows (top) / cols (side)
  const beam = Math.max(4, Math.round(hull.beam));
  const halfMax = Math.max(1, hull.beam / 2);

  // Engine plume length scales with thrust intensity.
  const eng = spec.engines;
  const plume = eng.style === 'none' ? 0 : Math.round(2 + clamp01(eng.intensity) * 7);

  // Wing lateral reach (top view only; edge-on in side view).
  const wings = spec.wings;
  const wingHalf = wings.style === 'none' ? 0 : Math.max(0, Math.round(wings.span));

  // ── TOP VIEW ──
  const topMaxHalf = Math.ceil(Math.max(halfMax, halfMax * 0.5 + wingHalf)) + 1;
  const topW = topMaxHalf * 2 + 1;
  const topAnchorX = topMaxHalf;
  const hullY0 = plume; // hull starts above the plume reservation
  const hullY1 = hullY0 + (L - 1);
  const topH = hullY1 + 2; // +2 nose breathing room

  const topHalfAt = (y) => {
    if (y < hullY0 || y > hullY1) return -1;
    const t = (y - hullY0) / (L - 1);
    return halfMax * topBeamFrac(hull.profile, t, hull.noseTaper, hull.tailTaper);
  };

  // Engine nozzles spread across the tail beam.
  const tailHalf = Math.max(1, topHalfAt(hullY0));
  const topEngines = [];
  if (plume > 0) {
    const n = clamp(eng.count | 0, 1, 3);
    const size = Math.max(1, Math.round(eng.size));
    if (n === 1) {
      topEngines.push({ cx: 0, cy: hullY0, r: size });
    } else {
      const spread = clamp01(eng.spread) * (tailHalf - size * 0.5);
      const off = Math.round(Math.max(size, spread));
      if (n === 2) {
        topEngines.push({ cx: -off, cy: hullY0, r: size }, { cx: off, cy: hullY0, r: size });
      } else {
        topEngines.push(
          { cx: -off, cy: hullY0, r: size },
          { cx: 0, cy: hullY0, r: size },
          { cx: off, cy: hullY0, r: size },
        );
      }
    }
  }

  // Cockpit placement along the hull (posT toward nose).
  const cockT = clamp01(spec.cockpit.posT);
  const cockY = Math.round(hullY0 + cockT * (L - 1));
  const cockHalf = Math.max(1, Math.round(spec.cockpit.size));
  const cockLen = Math.max(2, Math.round(spec.cockpit.size * 1.6));

  // Wing geometry (a mirrored pair). Root chord centered at rootT,
  // tip pushed out by span and fore/aft by sweep.
  let topWings = null;
  if (wingHalf > 0) {
    const rootT = clamp01(wings.rootT);
    const rootY = Math.round(hullY0 + rootT * (L - 1));
    const chord = Math.max(2, Math.round(L * 0.22));
    const sweep = clamp(wings.sweep, -1, 1);
    const tipY = clamp(rootY + Math.round(-sweep * chord * 1.3), hullY0, hullY1);
    topWings = {
      style: wings.style,
      rootY,
      chord,
      tipY,
      span: wingHalf,
      rootHalf: Math.max(1, topHalfAt(rootY)),
    };
  }

  // ── SIDE VIEW ──
  // Ships are flatter than they are wide, so the side profile is a low
  // lens, not the full beam on edge.
  const sideThickMax = Math.max(2, Math.round(halfMax * 0.92));
  const tailPad = plume; // plume extends behind the tail (toward -X)
  const sideLen = L + tailPad;
  const sideW = sideLen + 2; // +2 nose tip room at +X end
  const sideAnchorX = Math.floor(sideLen / 2) - Math.floor(tailPad / 2);
  // x range of the hull body in signed-X
  const hullX0 = -sideAnchorX + tailPad; // tail (engine face)
  const hullX1 = hullX0 + (L - 1); // nose
  const sideH = sideThickMax + 4;

  const sideEnvAt = (x) => {
    if (x < hullX0 || x > hullX1) return null;
    const s = (x - hullX0) / (L - 1);
    const thick = Math.max(
      1,
      sideThickMax * sideThickFrac(hull.profile, s, hull.noseTaper, hull.tailTaper),
    );
    // Flat keel with a small rise where it meets the engine block.
    const tailRise = smoothstep(clamp01((0.09 - s) / 0.09)) * sideThickMax * 0.14;
    let bottom = 1 + tailRise;
    let top = bottom + thick;
    // Pointed prow: over the forward 18%, draw bottom and top toward a
    // shared midline so the nose comes to a tip instead of a blunt face.
    const conv = smoothstep(clamp01((s - 0.82) / 0.18));
    const mid = (bottom + top) / 2;
    bottom = mix(bottom, mid, conv * 0.95);
    top = mix(top, mid + 0.5, conv * 0.7);
    return { bottom, top, s };
  };

  const sideEngineX = hullX0; // nozzles on the tail face
  const sideCockX = Math.round(hullX0 + cockT * (L - 1));

  let sideWings = null;
  if (wingHalf > 0) {
    // Edge-on: a thin swept fin near the hull mid-low, length ~ chord.
    const rootX = Math.round(hullX0 + clamp01(wings.rootT) * (L - 1));
    sideWings = { style: wings.style, rootX, chord: Math.max(2, Math.round(L * 0.2)) };
  }

  // ── REAR VIEW (3/4 receding, chase cam) ──
  // We sit behind + above the ship: the engine block is the large near
  // plane at the bottom, the dorsal deck recedes upward to a small
  // distant nose. Nozzles face the camera (the glowing discs).
  const nozzleR = Math.max(2, Math.round(eng.size * 1.4));
  const ebH = nozzleR * 2 + 3; // engine block band height (near plane)
  const deckH = Math.max(8, Math.round(L * 0.58)); // foreshortened hull length
  const rearH = ebH + deckH;
  const rearW = beam + wingHalf * 2 + 3;
  const rearAnchorX = Math.floor(rearW / 2);
  const beamNearHalf = Math.max(2, Math.round(halfMax));
  const beamFarHalf = Math.max(1, Math.round(halfMax * 0.34));

  const rearEdgeAt = (y) => {
    if (y < 0 || y >= rearH) return -1;
    if (y < ebH) return beamNearHalf; // engine block as wide as the stern
    const u = (y - ebH) / (deckH - 1 || 1);
    return mix(beamNearHalf, beamFarHalf, smoothstep(u));
  };

  const rcy = Math.round(ebH * 0.5);
  const rearNozzles = [];
  if (eng.style !== 'none') {
    const rn = clamp(eng.count | 0, 1, 3);
    if (rn === 1) {
      rearNozzles.push({ cx: 0, cy: rcy, r: nozzleR });
    } else {
      const off = Math.round(Math.max(nozzleR + 1, clamp01(eng.spread) * (beamNearHalf - nozzleR)));
      if (rn === 2)
        rearNozzles.push({ cx: -off, cy: rcy, r: nozzleR }, { cx: off, cy: rcy, r: nozzleR });
      else
        rearNozzles.push(
          { cx: -off, cy: rcy, r: nozzleR },
          { cx: 0, cy: rcy, r: nozzleR },
          { cx: off, cy: rcy, r: nozzleR },
        );
    }
  }
  // Cockpit is forward, so in the rear view it sits far away (high up).
  const rearCockY = Math.round(mix(ebH + 2, rearH - 3, cockT));

  // ── FRONT VIEW (3/4 receding, approaching) ──
  // Nose is the near plane at the bottom; the canopy faces us; the deck
  // recedes upward to the small distant tail (with a faint glow rim).
  const frontH = Math.max(12, Math.round(L * 0.62)) + 3;
  const frontW = beam + wingHalf * 2 + 3;
  const frontAnchorX = Math.floor(frontW / 2);
  const noseHalfF = Math.max(1, Math.round(halfMax * 0.36));
  const bodyHalfF = Math.max(2, Math.round(halfMax));
  const tailHalfF = Math.max(1, Math.round(halfMax * 0.52));

  const frontEdgeAt = (y) => {
    if (y < 0 || y >= frontH) return -1;
    const u = y / (frontH - 1); // 0 near nose (bottom) -> 1 far tail (top)
    if (u < 0.34) return mix(noseHalfF, bodyHalfF, smoothstep(u / 0.34));
    if (u < 0.62) return bodyHalfF;
    return mix(bodyHalfF, tailHalfF, smoothstep((u - 0.62) / 0.38));
  };
  // Canopy is forward (near) -> low in the front view.
  const frontCockY = Math.round(mix(frontH * 0.48, 3, cockT));
  const frontEngineY = frontH - 2; // distant exhaust glow rim
  const frontWingRootY = Math.round(frontH * 0.4);
  const rearWingRootY = ebH + 1;

  return {
    spec,
    top: {
      w: topW,
      h: topH,
      anchorX: topAnchorX,
      hullY0,
      hullY1,
      plume,
      halfAt: topHalfAt,
      engines: topEngines,
      cockpit: { cy: cockY, half: cockHalf, len: cockLen },
      wings: topWings,
    },
    side: {
      w: sideW,
      h: sideH,
      anchorX: sideAnchorX,
      hullX0,
      hullX1,
      plume,
      tailPad,
      thickMax: sideThickMax,
      envAt: sideEnvAt,
      engineX: sideEngineX,
      cockpit: { cx: sideCockX, half: cockHalf },
      wings: sideWings,
    },
    rear: {
      w: rearW,
      h: rearH,
      anchorX: rearAnchorX,
      ebH,
      deckH,
      edgeAt: rearEdgeAt,
      nearHalf: beamNearHalf,
      farHalf: beamFarHalf,
      nozzleR,
      nozzles: rearNozzles,
      cockpit: { cy: rearCockY, half: cockHalf },
      wings: wingHalf > 0 ? { style: wings.style, rootY: rearWingRootY, span: wingHalf } : null,
    },
    front: {
      w: frontW,
      h: frontH,
      anchorX: frontAnchorX,
      edgeAt: frontEdgeAt,
      noseHalf: noseHalfF,
      bodyHalf: bodyHalfF,
      tailHalf: tailHalfF,
      cockpit: { cy: frontCockY, half: Math.max(2, cockHalf) },
      engineY: frontEngineY,
      nozzleR: Math.max(1, nozzleR - 1),
      engineCount: eng.style === 'none' ? 0 : clamp(eng.count | 0, 1, 3),
      wings: wingHalf > 0 ? { style: wings.style, rootY: frontWingRootY, span: wingHalf } : null,
    },
  };
}
