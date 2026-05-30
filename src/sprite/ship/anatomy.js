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
// The side profile uses a fraction-of-max thickness curve along the
// hull's long axis, with a forward hump and tapered ends.

/**
 * Side-view thickness fraction (0..1 of max) at long-axis position s,
 * s=0 tail, s=1 nose. Hump sits slightly forward (spine + canopy).
 */
// Per-profile side silhouette tuning, locked from the side-profile tuner
// (ship-side-tuner.html). thickFrac/sideEnvAt below mirror that tool 1:1.
const SIDE_TUNING = {
  spindle: {
    thickMaxFrac: 0.95,
    peak: 0.66,
    peakFull: 0.95,
    tailMin: 0.64,
    noseMin: 0.46,
    sternChamfer: 0.0,
    prowLen: 0.06,
    prowAmt: 0.64,
    prowTop: 1.0,
    bowLift: 0.61,
    sternLift: 0.77,
    bellyDepth: 0.38,
    bellyPos: 0.48,
    bellyWidth: 0.5,
  },
  wedge: {
    thickMaxFrac: 1.18,
    peak: 0.74,
    peakFull: 0.98,
    tailMin: 0.72,
    noseMin: 0.05,
    sternChamfer: 0.16,
    prowLen: 0.44,
    prowAmt: 0.44,
    prowTop: 0.31,
    bowLift: 0.68,
    sternLift: 0.43,
    bellyDepth: 0.52,
    bellyPos: 0.64,
    bellyWidth: 0.5,
  },
  slab: {
    thickMaxFrac: 0.61,
    peak: 0.62,
    peakFull: 0.9,
    tailMin: 0.73,
    noseMin: 0.42,
    sternChamfer: 0.65,
    prowLen: 0.08,
    prowAmt: 0.75,
    prowTop: 0.69,
    bowLift: 0.18,
    sternLift: 0.26,
    bellyDepth: 1.0,
    bellyPos: 0.42,
    bellyWidth: 0.5,
  },
};

// Front / rear / top silhouette tuning, parameterised so the shape tuner can
// author each face per profile. Defaults reproduce the original hard-coded
// shapes (verified byte-identical), and are identical across profiles until
// dialed apart. Half-widths are fractions of the half-beam.
export const FRONT_TUNING = {
  spindle: { noseFrac: 0.42, bodyFrac: 1.02, tailFrac: 0.42, shoulderU: 0.42 },
  wedge: { noseFrac: 0.42, bodyFrac: 1.02, tailFrac: 0.42, shoulderU: 0.42 },
  slab: { noseFrac: 0.42, bodyFrac: 1.02, tailFrac: 0.42, shoulderU: 0.42 },
};
export const REAR_TUNING = {
  spindle: { nearFrac: 1.0, farFrac: 0.3, sternDrawIn: 0.72 },
  wedge: { nearFrac: 1.0, farFrac: 0.3, sternDrawIn: 0.72 },
  slab: { nearFrac: 1.0, farFrac: 0.3, sternDrawIn: 0.72 },
};
export const TOP_TUNING = {
  spindle: { noseFrac: 0.49, bodyFrac: 0.96, tailFrac: 1.3, sternRoundIn: 0.69 },
  wedge: { noseFrac: 0.68, bodyFrac: 1.22, tailFrac: 1.01, sternRoundIn: 0.7 },
  slab: { noseFrac: 0.47, bodyFrac: 0.66, tailFrac: 0.76, sternRoundIn: 0.63 },
};

function sideThickFrac(p, s) {
  if (s <= p.peak) return mix(p.tailMin, p.peakFull, smoothstep(s / (p.peak || 1)));
  const e = smoothstep((s - p.peak) / (1 - p.peak));
  return mix(p.peakFull, p.noseMin, Math.pow(e, p.taperPow ?? 1)); // taperPow shapes the nose run
}

// ─── Layout ──────────────────────────────────────────────────────

/**
 * Resolve a ShipSpec into concrete pixel geometry for both views.
 * Pure function of the spec; safe to call repeatedly.
 *
 * @param {object} spec see index.js defaultShipSpec() for the schema
 * @returns {object} { top, side } layout
 */
// Deployed-hardpoint envelope: the holographic beam reaches HP_REACH px
// outboard of the hull, with a pod of half-size HP_POD at the end. The
// rear/front grids reserve this room so the pod never clips off-grid.
export const HP_REACH = 15;
export const HP_POD = 5;

export function computeLayout(spec) {
  const hull = spec.hull;
  const L = Math.max(8, Math.round(hull.length)); // hull rows (top) / cols (side)
  const halfMax = Math.max(1, hull.beam / 2);

  // Engine plume length scales with thrust intensity.
  const eng = spec.engines;
  const plume = eng.style === 'none' ? 0 : Math.round(2 + clamp01(eng.intensity) * 7);

  // Wing lateral reach (top view only; edge-on in side view).
  const wings = spec.wings;
  const hasWeapons = !!(
    spec.weapons &&
    spec.weapons.style !== 'none' &&
    (spec.weapons.count | 0) > 0
  );
  const hpReserve = hasWeapons ? HP_REACH + HP_POD + 1 : 0;
  const wingHalf = wings.style === 'none' ? 0 : Math.max(0, Math.round(wings.span));

  // Cockpit fraction toward the nose + canopy half-size (shared by the
  // side / rear / front views).
  const cockT = clamp01(spec.cockpit.posT);
  const cockHalf = Math.max(1, Math.round(spec.cockpit.size));

  // ── SIDE VIEW ──
  // Silhouette is driven by the locked per-profile tuning (SIDE_TUNING):
  // a base hull plus a shaped keel (bow/stern sheer + ventral bulge).
  const tune = SIDE_TUNING[hull.profile] || SIDE_TUNING.spindle;
  const thickMaxPx = Math.max(2, Math.round(halfMax * tune.thickMaxFrac));
  const sideThickMax = thickMaxPx; // kept name / export
  const ventRoom = Math.max(2, Math.round(thickMaxPx * 0.5)); // rows under the keel
  // Tail reservation behind the engine block: the static plume plus
  // headroom for an animated streaming trail (space-combat wake).
  const tailPad = plume + (eng.style === 'none' ? 0 : Math.round(plume * 1.4));
  const sideLen = L + tailPad;
  const sideW = sideLen + 2; // +2 nose tip room at +X end
  const sideAnchorX = Math.floor(sideLen / 2) - Math.floor(tailPad / 2);
  // x range of the hull body in signed-X
  const hullX0 = -sideAnchorX + tailPad; // tail (engine face)
  const hullX1 = hullX0 + (L - 1); // nose
  const sideH = 1 + ventRoom + thickMaxPx + 3;

  const sideEnvAt = (x) => {
    if (x < hullX0 || x > hullX1) return null;
    const s = (x - hullX0) / (L - 1);
    const base = 1 + ventRoom; // normal keel; ventRoom rows below for belly
    let top = base + Math.max(1, thickMaxPx * sideThickFrac(tune, s));
    // Dorsal hump: a local rise in the deck (cockpit blister / spine hump).
    const dh = Math.abs(s - (tune.dorsalPos ?? 0.5)) / Math.max(0.02, tune.dorsalWidth ?? 0.22);
    top += dh < 1 ? (1 - smoothstep(dh)) * (tune.dorsalDepth ?? 0) * ventRoom : 0;
    // Keel sheer: ends sweep up; a ventral bulge drops the belly down.
    const bow = smoothstep(clamp01((s - 0.65) / 0.35)) * tune.bowLift * ventRoom;
    const stern = smoothstep(clamp01((0.14 - s) / 0.14)) * tune.sternLift * ventRoom;
    const dd = Math.abs(s - tune.bellyPos) / Math.max(0.02, tune.bellyWidth);
    const bulge = dd < 1 ? (1 - smoothstep(dd)) * tune.bellyDepth * ventRoom : 0;
    let bottom = base + bow + stern - bulge;
    // Stern chamfer: round the deck's upper-rear corner.
    const sc = smoothstep(clamp01((0.12 - s) / 0.12));
    top = mix(top, (bottom + top) / 2, sc * tune.sternChamfer);
    // Pointed prow: deck + keel converge to a tip at the nose (noseRise tilts it).
    const conv = smoothstep(clamp01((s - (1 - tune.prowLen)) / tune.prowLen));
    const mid = (bottom + top) / 2;
    const tip = mid + (tune.noseRise ?? 0) * conv * ventRoom;
    bottom = mix(bottom, tip, conv * tune.prowAmt);
    top = mix(top, tip + 0.5, conv * tune.prowTop);
    return { bottom, top, s };
  };

  const sideEngineX = hullX0; // nozzles on the tail face
  // Side canopy reads best on the forward shoulder; remap posT into the
  // tuned 0.80-0.88 band (rear/front keep the raw posT).
  const sideCockT = mix(0.8, 0.88, cockT);
  const sideCockX = Math.round(hullX0 + sideCockT * (L - 1));

  let sideWings = null;
  if (wingHalf > 0) {
    // Edge-on: a thin swept fin near the hull mid-low, length ~ chord.
    const rootX = Math.round(hullX0 + clamp01(wings.rootT) * (L - 1));
    sideWings = { style: wings.style, rootX, chord: Math.max(2, Math.round(L * 0.2)) };
  }

  // ── REAR VIEW (3/4 chase) ──
  // Engine nacelles are the large near plane; the hull recedes upward
  // to a small distant nose. The silhouette is a rounded lozenge with
  // protruding pods, never a flat-faced rectangle.
  const nozzleR = Math.max(2, Math.round(eng.size * 1.3));
  const rn = eng.style === 'none' ? 0 : clamp(eng.count | 0, 1, 3);
  const isLong = eng.style !== 'none' && eng.shape === 'long';
  // Centre spacing that guarantees the housing rings (r+1) never merge.
  const minGap = 2 * nozzleR + 3;
  const spacing = Math.max(minGap, Math.round(minGap + clamp01(eng.spread) * nozzleR * 2));
  const rcy = nozzleR + 2; // nacelle centre height above the belly
  const rearNozzles = [];
  if (isLong) {
    // Millennium-Falcon-style wide thrust band spanning most of the beam.
    const halfW = Math.max(4, Math.round(halfMax * 0.85));
    rearNozzles.push({ cx: 0, cy: rcy, r: nozzleR, halfW });
  } else if (rn === 1) {
    rearNozzles.push({ cx: 0, cy: rcy, r: nozzleR });
  } else if (rn === 2) {
    const o = Math.round(spacing / 2);
    rearNozzles.push({ cx: -o, cy: rcy, r: nozzleR }, { cx: o, cy: rcy, r: nozzleR });
  } else if (rn === 3) {
    rearNozzles.push(
      { cx: -spacing, cy: rcy, r: nozzleR },
      { cx: 0, cy: rcy, r: nozzleR },
      { cx: spacing, cy: rcy, r: nozzleR },
    );
  }
  const engineHalf = rearNozzles.length
    ? Math.max(...rearNozzles.map((e) => Math.abs(e.cx) + (e.halfW || e.r))) + 1
    : 0;

  const ebH = rcy + nozzleR + 2; // engine band height (near plane)
  // Rear/front views use a fixed foreshortened length (8) so their depth
  // stays constant regardless of the side-view hull length.
  const rfL = 8;
  const deckH = Math.max(9, Math.round(rfL * 0.6)); // foreshortened hull length
  const rearH = ebH + deckH;
  const rt = REAR_TUNING[hull.profile] || REAR_TUNING.spindle;
  const beamNearHalf = Math.max(Math.round(halfMax * rt.nearFrac), engineHalf - 1, 3);
  const beamFarHalf = Math.max(1, Math.round(halfMax * rt.farFrac));
  const rearWingReach = wingHalf > 0 ? beamNearHalf + wingHalf : 0;
  const rearMaxHalf =
    Math.max(beamNearHalf, engineHalf, rearWingReach, beamNearHalf + hpReserve) + 1;
  const rearW = rearMaxHalf * 2 + 1;
  const rearAnchorX = rearMaxHalf;

  // Rounded lozenge: widest at the shoulder just above the nacelles,
  // rounding inward to the belly and curving to a soft far-nose tip.
  const rearShoulderU = clamp01((ebH * 0.82) / (rearH - 1));
  const rearEdgeAt = (y) => {
    if (y < 0 || y >= rearH) return -1;
    const u = y / (rearH - 1);
    if (u <= rearShoulderU) {
      // Straight rise from a drawn-in stern to the shoulder (angular).
      return beamNearHalf * mix(rt.sternDrawIn, 1, u / (rearShoulderU || 1));
    }
    // Straight tapering flanks to the far nose (clean diagonal edges).
    const v = (u - rearShoulderU) / (1 - rearShoulderU);
    return beamNearHalf * mix(1, beamFarHalf / beamNearHalf, v);
  };
  const rearCockY = Math.round(mix(ebH + 2, rearH - 3, cockT));
  const rearWingRootY = ebH;
  const rearRcsY = Math.max(1, ebH + 1); // lateral RCS on the lower-deck flank, below the spoiler

  // ── FRONT VIEW (3/4 approaching) ──
  // Nose is the near plane (bottom); the canopy faces us; the deck
  // recedes upward to a small distant tail crowned by an engine glow.
  const frontH = Math.max(14, Math.round(rfL * 0.66)) + 3;
  const ft = FRONT_TUNING[hull.profile] || FRONT_TUNING.spindle;
  const noseHalfF = Math.max(2, Math.round(halfMax * ft.noseFrac));
  const bodyHalfF = Math.max(3, Math.round(halfMax * ft.bodyFrac));
  const tailHalfF = Math.max(1, Math.round(halfMax * ft.tailFrac));
  const frontWingReach = wingHalf > 0 ? bodyHalfF + wingHalf : 0;
  const frontMaxHalf = Math.max(bodyHalfF, frontWingReach, bodyHalfF + hpReserve) + 1;
  const frontW = frontMaxHalf * 2 + 1;
  const frontAnchorX = frontMaxHalf;

  const frontShoulderU = ft.shoulderU;
  const frontEdgeAt = (y) => {
    if (y < 0 || y >= frontH) return -1;
    const u = y / (frontH - 1);
    if (u < 0.07) return mix(noseHalfF * 0.45, noseHalfF, u / 0.07); // rounded chin
    if (u < frontShoulderU) return mix(noseHalfF, bodyHalfF, (u - 0.07) / (frontShoulderU - 0.07));
    if (u < 0.66) return bodyHalfF; // straight-sided body
    return mix(bodyHalfF, tailHalfF, (u - 0.66) / 0.34); // straight taper to tail
  };
  const frontCockY = Math.round(mix(frontH * 0.5, 4, cockT)); // canopy forward = low
  const frontWingRootY = Math.round(frontH * 0.4);
  const frontGlowY = frontH - 2; // engine glow peeks over the distant tail rim
  const frontRcsY = Math.round(frontH * 0.46);

  // ── TOP-DOWN VIEW (plan) ──
  // Looking straight down: length runs vertically (tail at the bottom, nose at
  // the top), beam runs horizontally. Hull plan-width tapers stern->body->nose;
  // wings spread laterally; engines sit on the stern face and stream aft.
  const topLen = L + tailPad;
  const topH = topLen;
  const tt = TOP_TUNING[hull.profile] || TOP_TUNING.spindle;
  const topNoseHalf = Math.max(2, Math.round(halfMax * tt.noseFrac));
  const topBodyHalf = Math.max(3, Math.round(halfMax * tt.bodyFrac));
  const topTailHalf = Math.max(1, Math.round(halfMax * tt.tailFrac));
  const topMaxHalf = Math.max(topBodyHalf, topBodyHalf + wingHalf, topBodyHalf + hpReserve) + 1;
  const topW = topMaxHalf * 2 + 1;
  const topAnchorX = topMaxHalf;
  const topHullY0 = tailPad; // stern (engine face)
  const topHullY1 = topH - 1; // nose tip
  const topHalfAt = (s) => {
    if (s < 0.06) return mix(topTailHalf * tt.sternRoundIn, topTailHalf, s / 0.06); // stern round-in
    if (s < 0.2) return mix(topTailHalf, topBodyHalf, (s - 0.06) / 0.14); // shoulders out
    if (s < 0.62) return topBodyHalf; // widest body
    if (s < 0.92) return mix(topBodyHalf, topNoseHalf, (s - 0.62) / 0.3); // taper toward nose
    return mix(topNoseHalf, 0.6, (s - 0.92) / 0.08); // converge to a point
  };
  const topEdgeAt = (y) => {
    if (y < topHullY0 || y > topHullY1) return -1;
    return topHalfAt((y - topHullY0) / (L - 1));
  };
  const topWingRootY = topHullY0 + Math.round(0.4 * (L - 1));
  const topCockY = topHullY0 + Math.round(0.72 * (L - 1));
  const topEngCount = eng.style === 'none' ? 0 : clamp(eng.count | 0, 1, 3);

  return {
    spec,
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
      cockpit: { cx: sideCockX, half: Math.min(2, cockHalf) },
      wings: sideWings,
      rcsX: Math.round((hullX0 + hullX1) / 2), // dorsal/ventral RCS at mid-length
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
      rcsY: rearRcsY,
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
      glowY: frontGlowY,
      nozzleR: Math.max(1, nozzleR - 1),
      engineCount: eng.style === 'none' ? 0 : clamp(eng.count | 0, 1, 3),
      wings: wingHalf > 0 ? { style: wings.style, rootY: frontWingRootY, span: wingHalf } : null,
      rcsY: frontRcsY,
    },
    top: {
      w: topW,
      h: topH,
      anchorX: topAnchorX,
      hullY0: topHullY0,
      hullY1: topHullY1,
      edgeAt: topEdgeAt,
      bodyHalf: bodyHalfF,
      tailPad,
      plume,
      nozzleR,
      engCount: topEngCount,
      cockpit: { cy: topCockY, half: Math.max(2, cockHalf) },
      wings: wingHalf > 0 ? { style: wings.style, rootY: topWingRootY, span: wingHalf } : null,
    },
  };
}
