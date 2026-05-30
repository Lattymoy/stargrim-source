// ─────────────────────────────────────────────────────────────
// Galaxy danger/reward field (pure, deterministic)
//
// The galaxy-scale half of the three-tier influence model (see
// [[Universe Objects]]): the core black hole sets a core-ward
// gradient (danger + reward rise inward toward the apex), and
// regional influencers (neutron systems for now) warp their
// neighbourhood on top. Returns a single 0..1 intensity.
//
// NOTE: this only COMPUTES + is drawn as a galaxy-map overlay. The
// gameplay coupling (difficulty / loot / spawn scaling) reads this
// LATER, once those systems exist - so the curve gets fitted to real
// use instead of guessed at now.
//
// EXTEND: to give a future star class its own regional warp, add an
// entry to REGIONAL_INFLUENCE keyed by its starClass. The field then
// picks it up automatically from the galaxy's nodes - no other change.
// ─────────────────────────────────────────────────────────────

/** Core-ward gradient shape (the black-hole apex). */
export const GALAXY_FIELD_TUNING = {
  CORE_POWER: 1.6, // >1 concentrates the gradient toward the core
  CORE_STRENGTH: 1.0, // peak intensity at the core black hole
};

// Per-class regional warp: a bump of `strength` with Gaussian falloff
// `radius` (galaxy-space units; the galaxy is the unit disc). Add a
// class here to future-proof a new regional influencer.
export const REGIONAL_INFLUENCE = {
  neutron_star: { strength: 0.7, radius: 0.28 },
};

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Danger/reward intensity at galaxy-space (nx, ny) in the unit disc.
 * 0 = calm, 1 = apex (deadliest + richest). Pure / deterministic.
 * @param {number} nx galaxy-space x (unit disc)
 * @param {number} ny galaxy-space y
 * @param {object} g  generateGalaxy() output ({ hasBlackHole, nodes })
 * @param {object} [t] tuning (defaults GALAXY_FIELD_TUNING)
 * @returns {number} 0..1
 */
export function galaxyDanger(nx, ny, g, t = GALAXY_FIELD_TUNING) {
  let v = 0;

  // Core-ward gradient - only when the galaxy carries its core black hole.
  if (g && g.hasBlackHole) {
    const r = Math.min(1, Math.hypot(nx, ny));
    v += t.CORE_STRENGTH * Math.pow(1 - r, t.CORE_POWER);
  }

  // Regional warps from influencer nodes (neutron systems, etc.).
  if (g && g.nodes) {
    for (let i = 0; i < g.nodes.length; i++) {
      const n = g.nodes[i];
      const inf = REGIONAL_INFLUENCE[n.starClass];
      if (!inf) continue;
      const dx = nx - n.x;
      const dy = ny - n.y;
      const d2 = dx * dx + dy * dy;
      v += inf.strength * Math.exp(-d2 / (inf.radius * inf.radius));
    }
  }

  return clamp01(v);
}
