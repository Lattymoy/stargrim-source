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
// Side silhouette as base-hull + superstructure fractions (each 0..1).
// The superstructure (command tower / bridge / module stack) stepping
// up off the hull is what makes the profile read as a ship, not a flat
// car or jet.
function sideShape(profile, s, noseTaper, tailTaper) {
  const tail = clamp01(tailTaper);
  const nose = clamp01(noseTaper);
  // Raised block over [lo,hi] with ramped shoulders (small ramp = hard
  // vertical step, larger = raked).
  const block = (lo, hi, rampL, rampR) => {
    if (s <= lo - rampL || s >= hi + rampR) return 0;
    if (s < lo) return smoothstep((s - (lo - rampL)) / rampL);
    if (s > hi) return 1 - smoothstep((s - hi) / rampR);
    return 1;
  };
  if (profile === 'wedge') {
    // Capital wedge: hull thickest at the stern wedging to a fine nose,
    // crowned by a tall hard-edged command tower near the stern.
    const noseMin = mix(0.1, 0.3, nose);
    const deck = Math.max(noseMin, mix(mix(0.72, 0.95, tail), noseMin, Math.pow(s, 0.85)));
    return { deck, sup: block(0.16, 0.3, 0.05, 0.06) };
  }
  if (profile === 'slab') {
    // Hauler: flat hull plateau with two boxy stacked deck modules.
    const tEnd = mix(0.5, 0.78, tail);
    const nEnd = mix(0.45, 0.7, nose);
    const deck =
      s < 0.12
        ? mix(tEnd, 0.9, smoothstep(s / 0.12))
        : s > 0.86
          ? mix(0.9, nEnd, smoothstep((s - 0.86) / 0.14))
          : 0.9;
    const fwd = block(0.32, 0.48, 0.03, 0.03) * 0.6; // forward module
    const aft = block(0.54, 0.78, 0.03, 0.03) * 0.92; // taller aft module
    return { deck, sup: Math.max(fwd, aft) };
  }
  // spindle: sleek frigate hull with a raked bridge over the rear-mid.
  const peak = 0.5;
  const noseMin = mix(0.16, 0.4, nose);
  const tailMin = mix(0.4, 0.55, tail);
  const deck =
    s <= peak
      ? mix(tailMin, 0.82, smoothstep(s / peak))
      : mix(0.82, noseMin, smoothstep((s - peak) / (1 - peak)));
  return { deck, sup: block(0.5, 0.68, 0.12, 0.1) * 0.82 };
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
  const halfMax = Math.max(1, hull.beam / 2);

  // Engine plume length scales with thrust intensity.
  const eng = spec.engines;
  const plume = eng.style === 'none' ? 0 : Math.round(2 + clamp01(eng.intensity) * 7);

  // Wing lateral reach (top view only; edge-on in side view).
  const wings = spec.wings;
  const wingHalf = wings.style === 'none' ? 0 : Math.max(0, Math.round(wings.span));

  // Cockpit fraction toward the nose + canopy half-size (shared by the
  // side / rear / front views).
  const cockT = clamp01(spec.cockpit.posT);
  const cockHalf = Math.max(1, Math.round(spec.cockpit.size));

  // ── SIDE VIEW ──
  // Ships read as ships from the side when the hull carries a raised
  // superstructure. Budget = keel pad + base hull + superstructure.
  const baseThick = Math.max(2, Math.round(halfMax * 0.72)); // main hull body
  const supMax = Math.max(3, Math.round(baseThick * 0.95)); // superstructure rise
  const sideThickMax = baseThick; // kept name (hull thickness / exports)
  // Tail reservation behind the engine block: the static plume plus
  // headroom for an animated streaming trail (space-combat wake).
  const tailPad = plume + (eng.style === 'none' ? 0 : Math.round(plume * 1.4));
  const sideLen = L + tailPad;
  const sideW = sideLen + 2; // +2 nose tip room at +X end
  const sideAnchorX = Math.floor(sideLen / 2) - Math.floor(tailPad / 2);
  // x range of the hull body in signed-X
  const hullX0 = -sideAnchorX + tailPad; // tail (engine face)
  const hullX1 = hullX0 + (L - 1); // nose
  const sideH = 1 + baseThick + supMax + 3;

  const sideEnvAt = (x) => {
    if (x < hullX0 || x > hullX1) return null;
    const s = (x - hullX0) / (L - 1);
    const prof = hull.profile;
    const sh = sideShape(prof, s, hull.noseTaper, hull.tailTaper);
    let bottom = 1;
    const deckTop = bottom + Math.max(1, sh.deck * baseThick); // hull deck line
    let top = deckTop + sh.sup * supMax; // + superstructure
    // Stern: round the engine pod's upper-rear corner of the hull deck.
    const sternAmt = prof === 'slab' ? 0.12 : 0.32;
    const stern = smoothstep(clamp01((0.1 - s) / 0.1)); // 1 at stern -> 0
    top = mix(top, (bottom + top) / 2, stern * sternAmt);
    // Prow: slab is blunt, wedge runs a long sharp nose, spindle
    // moderate. Bottom + deck converge to a tip (tower is clear of the nose).
    const prowLen = prof === 'slab' ? 0.08 : prof === 'wedge' ? 0.32 : 0.2;
    const conv = smoothstep(clamp01((s - (1 - prowLen)) / prowLen));
    const mid = (bottom + deckTop) / 2;
    bottom = mix(bottom, mid, conv * (prof === 'slab' ? 0.4 : 0.9));
    top = mix(top, mid + 0.5, conv * (prof === 'slab' ? 0.35 : 0.75));
    return { bottom, top, deckTop, sup: sh.sup, s };
  };

  const sideEngineX = hullX0; // nozzles on the tail face
  const sideCockX = Math.round(hullX0 + cockT * (L - 1));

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
  // Centre spacing that guarantees the housing rings (r+1) never merge.
  const minGap = 2 * nozzleR + 3;
  const spacing = Math.max(minGap, Math.round(minGap + clamp01(eng.spread) * nozzleR * 2));
  const rcy = nozzleR + 2; // nacelle centre height above the belly
  const rearNozzles = [];
  if (rn === 1) {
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
    ? Math.max(...rearNozzles.map((e) => Math.abs(e.cx))) + nozzleR + 1
    : 0;

  const ebH = rcy + nozzleR + 2; // engine band height (near plane)
  // Rear/front views use a fixed foreshortened length (8) so their depth
  // stays constant regardless of the side-view hull length.
  const rfL = 8;
  const deckH = Math.max(9, Math.round(rfL * 0.6)); // foreshortened hull length
  const rearH = ebH + deckH;
  const beamNearHalf = Math.max(Math.round(halfMax), engineHalf - 1, 3);
  const beamFarHalf = Math.max(1, Math.round(halfMax * 0.3));
  const rearWingReach = wingHalf > 0 ? beamNearHalf + wingHalf : 0;
  const rearMaxHalf = Math.max(beamNearHalf, engineHalf, rearWingReach) + 1;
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
      return beamNearHalf * mix(0.72, 1, u / (rearShoulderU || 1));
    }
    // Straight tapering flanks to the far nose (clean diagonal edges).
    const v = (u - rearShoulderU) / (1 - rearShoulderU);
    return beamNearHalf * mix(1, beamFarHalf / beamNearHalf, v);
  };
  const rearCockY = Math.round(mix(ebH + 2, rearH - 3, cockT));
  const rearWingRootY = ebH;
  const rearRcsY = Math.round(ebH + deckH * 0.42); // lateral RCS port height

  // ── FRONT VIEW (3/4 approaching) ──
  // Nose is the near plane (bottom); the canopy faces us; the deck
  // recedes upward to a small distant tail crowned by an engine glow.
  const frontH = Math.max(14, Math.round(rfL * 0.66)) + 3;
  const noseHalfF = Math.max(2, Math.round(halfMax * 0.42));
  const bodyHalfF = Math.max(3, Math.round(halfMax * 1.02));
  const tailHalfF = Math.max(1, Math.round(halfMax * 0.42));
  const frontWingReach = wingHalf > 0 ? bodyHalfF + wingHalf : 0;
  const frontMaxHalf = Math.max(bodyHalfF, frontWingReach) + 1;
  const frontW = frontMaxHalf * 2 + 1;
  const frontAnchorX = frontMaxHalf;

  const frontShoulderU = 0.42;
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
  const frontGlowY = frontH - 2; // distant engine glow rim
  const frontRcsY = Math.round(frontH * 0.46);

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
      cockpit: { cx: sideCockX, half: cockHalf },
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
  };
}
