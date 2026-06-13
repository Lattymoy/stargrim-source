// ── Multi-character interactions ──────────────────────────────────────────
// An interaction describes how 2+ figures relate in space and time. frame(t)
// returns one entry per participant:
//   { role, opts, x, heading }
//     opts    -> buildFigure params (the pose this frame)
//     x       -> ground offset along the interaction axis (world units)
//     heading -> facing (radians); the host adds its own camera orbit
// It is a pure function of the clock + a small cfg, so the host just renders
// what it returns. Poses themselves live in figure.js (guard/punch/hit/...);
// this module only choreographs the pairing and the contact timing.

import { figureStrikePhase, IMPACT_PH, PUNCH_RATE } from './figure.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export const INTERACTIONS = {
  // Melee spar: attacker throws a repeating cross; the defender flinches and is
  // knocked back on each impact. cfg.floor (0..1) blends the defender from a
  // flinch into the knockdown state (a KO) and stops the attacker.
  melee: {
    label: 'MELEE',
    participants: 2,
    gap: 8.6, // world-x separation so the cross just reaches at full extension
    frame(t, cfg = {}) {
      const rate = cfg.rate ?? PUNCH_RATE;
      const gap = cfg.gap ?? this.gap;
      const floor = clamp01(cfg.floor ?? 0);
      const { pp, ext } = figureStrikePhase(t, rate);
      // the defender's flinch spikes just after impact and decays over the cycle
      const hp = (((pp - IMPACT_PH) % 1) + 1) % 1;
      const hitEnv = Math.exp(-hp * 7) * (1 - floor);
      const knock = hitEnv;
      return [
        {
          role: 'attacker',
          opts: { guard: 1, punch: 1 - floor, t },
          x: -gap / 2 + 0.55 * ext * (1 - floor), // step in on the strike
          heading: -Math.PI / 2, // faces +x, toward the defender
        },
        {
          role: 'defender',
          opts: { guard: 1 - floor, hit: hitEnv, knockdown: floor, t },
          x: gap / 2 + 1.7 * knock + 2.0 * floor, // snaps back on impact; knocked further on a KO
          heading: Math.PI / 2, // faces -x, toward the attacker
        },
      ];
    },
  },
};

// Place a participant for a camera orbiting the pair: rotate its ground
// position about the centre and turn it with the camera so the two keep facing
// each other. Returns { sx (screen-x offset, world units), depth, heading }.
export function placeParticipant(p, cam) {
  const c = Math.cos(cam),
    s = Math.sin(cam);
  return {
    sx: p.x * c, // screen-horizontal offset (world units)
    depth: p.x * s, // +depth = nearer the camera (draw later)
    heading: p.heading + cam,
  };
}
