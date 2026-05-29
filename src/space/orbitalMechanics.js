// ─────────────────────────────────────────────────────────────
// OrbitalMechanics
//
// Generic orbital simulation that works on ANY system definition.
//
//   validateSystem - hard-fail on missing / invalid fields so a
//                    malformed system (especially a generated one)
//                    can never quietly emit NaN positions.
//   computeOrbits  - current positions of every body from elapsed
//                    game-clock seconds. Drives celestial rendering
//                    and any orbital simulation.
//
// System definition shape (the contract these consume):
//   center      { x, y, rotationPeriod, ...star fields }
//   planets[]   { id, name, type, size, color, collisionRadius,
//                 orbitRadius, orbitPeriod, orbitOffset,
//                 rotationPeriod, moon? }
//   moon        { id, name, size, color, collisionRadius,
//                 orbitRadius, orbitPeriod, orbitOffset,
//                 rotationPeriod }
//   station?    { id, name, parentPlanet, orbitRadius, orbitPeriod,
//                 orbitOffset, size, color, collisionRadius,
//                 dockRadius }
//   stargate?   { id, name, x, y, size, color?, collisionRadius }
//   asteroidBelt? { seed, density, orbitRadius, width }
//
// Ported from project-starfire data/OrbitalMechanics.js. Changes:
//   - makeRng now comes from rng.js (was SystemGenerator).
//   - validateSystem also checks orbitRadius + orbitOffset, which
//     computeOrbits dereferences - the original only checked the
//     period fields, so a missing radius/offset silently produced
//     NaN world positions.
// ─────────────────────────────────────────────────────────────

import { makeRng } from './rng.js';

const TAU = Math.PI * 2;

/**
 * @param {object} obj
 * @param {string} field
 * @param {boolean} positive - require > 0 (periods, radii) vs any finite (offsets)
 * @param {string} label - for the error message
 */
function requireNumber(obj, field, positive, label) {
  const v = obj[field];
  if (typeof v !== 'number' || !Number.isFinite(v) || (positive && v <= 0)) {
    throw new Error(`${label} missing or invalid ${field}`);
  }
}

/**
 * Hard-fail validation. Throws on any field computeOrbits relies on
 * so a bad system never renders silently broken.
 * @param {object} sys
 */
export function validateSystem(sys) {
  if (!sys || typeof sys !== 'object') throw new Error('System is not an object');

  // Star (center): it IS the center, so no orbit - rotation only.
  if (!sys.center || typeof sys.center !== 'object') {
    throw new Error(`System ${sys.id} missing center`);
  }
  requireNumber(sys.center, 'rotationPeriod', true, `System ${sys.id} center`);
  requireNumber(sys.center, 'x', false, `System ${sys.id} center`);
  requireNumber(sys.center, 'y', false, `System ${sys.id} center`);

  if (!Array.isArray(sys.planets)) throw new Error(`System ${sys.id} missing planets[]`);
  const planetIds = new Set();
  for (const p of sys.planets) {
    const label = `Planet ${p.id}`;
    if (typeof p.id !== 'string' || !p.id) throw new Error(`${label}: missing id`);
    planetIds.add(p.id);
    requireNumber(p, 'orbitPeriod', true, label);
    requireNumber(p, 'rotationPeriod', true, label);
    requireNumber(p, 'orbitRadius', true, label);
    requireNumber(p, 'orbitOffset', false, label);

    if (p.moon) {
      const ml = `Moon ${p.moon.id}`;
      if (typeof p.moon.id !== 'string' || !p.moon.id) throw new Error(`${ml}: missing id`);
      requireNumber(p.moon, 'orbitPeriod', true, ml);
      requireNumber(p.moon, 'rotationPeriod', true, ml);
      requireNumber(p.moon, 'orbitRadius', true, ml);
      requireNumber(p.moon, 'orbitOffset', false, ml);
    }
  }

  if (sys.station) {
    const sl = `Station ${sys.station.id}`;
    if (typeof sys.station.id !== 'string' || !sys.station.id) throw new Error(`${sl}: missing id`);
    requireNumber(sys.station, 'orbitPeriod', true, sl);
    requireNumber(sys.station, 'orbitRadius', true, sl);
    requireNumber(sys.station, 'orbitOffset', false, sl);
    // Must orbit a real planet, or computeOrbits silently drops it.
    if (!planetIds.has(sys.station.parentPlanet)) {
      throw new Error(`${sl}: parentPlanet "${sys.station.parentPlanet}" is not a planet id`);
    }
  }

  if (sys.stargate) {
    requireNumber(sys.stargate, 'x', false, `Stargate ${sys.stargate.id}`);
    requireNumber(sys.stargate, 'y', false, `Stargate ${sys.stargate.id}`);
  }

  if (sys.asteroidBelt) {
    const al = `Asteroid belt of ${sys.id}`;
    requireNumber(sys.asteroidBelt, 'orbitRadius', true, al);
    requireNumber(sys.asteroidBelt, 'width', true, al);
    requireNumber(sys.asteroidBelt, 'density', true, al);
    requireNumber(sys.asteroidBelt, 'seed', false, al);
  }
}

/**
 * Compute current positions of every orbital body. Call each frame
 * with elapsed game-clock seconds.
 * @param {object} sys - the system definition
 * @param {number} elapsedSeconds - game clock elapsed time, seconds
 * @returns {Array<object>} flat array of positioned objects to render
 */
export function computeOrbits(sys, elapsedSeconds) {
  const objects = [];
  const cx = sys.center.x;
  const cy = sys.center.y;

  // Star (sits at the center).
  objects.push({ ...sys.center, worldX: cx, worldY: cy });

  // Planets + their moons.
  for (const p of sys.planets) {
    const pAngle = p.orbitOffset + (elapsedSeconds / p.orbitPeriod) * TAU;
    const px = cx + Math.cos(pAngle) * p.orbitRadius;
    const py = cy + Math.sin(pAngle) * p.orbitRadius;

    objects.push({
      id: p.id,
      name: p.name,
      type: 'planet',
      planetType: p.type,
      size: p.size,
      color: p.color,
      collisionRadius: p.collisionRadius,
      orbitRadius: p.orbitRadius,
      rotationPeriod: p.rotationPeriod,
      worldX: px,
      worldY: py,
    });

    if (p.moon) {
      const m = p.moon;
      const mAngle = m.orbitOffset + (elapsedSeconds / m.orbitPeriod) * TAU;
      objects.push({
        id: m.id,
        name: m.name,
        type: 'moon',
        size: m.size,
        color: m.color,
        collisionRadius: m.collisionRadius,
        rotationPeriod: m.rotationPeriod,
        worldX: px + Math.cos(mAngle) * m.orbitRadius,
        worldY: py + Math.sin(mAngle) * m.orbitRadius,
      });
    }
  }

  // Station (orbits its parent planet).
  if (sys.station) {
    const s = sys.station;
    const parent = objects.find((o) => o.id === s.parentPlanet);
    if (parent) {
      const sAngle = s.orbitOffset + (elapsedSeconds / s.orbitPeriod) * TAU;
      objects.push({
        id: s.id,
        name: s.name,
        type: 'station',
        size: s.size,
        color: s.color,
        collisionRadius: s.collisionRadius,
        dockRadius: s.dockRadius,
        worldX: parent.worldX + Math.cos(sAngle) * s.orbitRadius,
        worldY: parent.worldY + Math.sin(sAngle) * s.orbitRadius,
      });
    }
  }

  // Stargate - fixed position, does not orbit. Bridge to other systems.
  if (sys.stargate) {
    const g = sys.stargate;
    objects.push({
      id: g.id,
      name: g.name,
      type: 'stargate',
      size: g.size,
      color: g.color || [180, 200, 230],
      collisionRadius: g.collisionRadius,
      worldX: g.x,
      worldY: g.y,
    });
  }

  // Asteroid belt - slow drift around the system center. Re-seeded
  // each call so base positions are stable; only the drift advances.
  if (sys.asteroidBelt) {
    const ab = sys.asteroidBelt;
    const abRng = makeRng(ab.seed);
    const beltDrift = (elapsedSeconds / 1000) * TAU;
    for (let i = 0; i < ab.density; i++) {
      const aAngle = abRng() * TAU + beltDrift;
      const aDist = ab.orbitRadius + (abRng() - 0.5) * ab.width * 2;
      objects.push({
        id: `asteroid_${i}`,
        type: 'asteroid',
        size: 1 + abRng() * 2,
        color: [100, 95, 85],
        collisionRadius: 1,
        worldX: cx + Math.cos(aAngle) * aDist,
        worldY: cy + Math.sin(aAngle) * aDist,
      });
    }
  }

  return objects;
}
