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

  // Drag rescue: a rescuer hauls a downed ally by the wrists -- the ally is
  // reclined off the ground (arms trailing overhead), the rescuer crouches,
  // grips, and steps (a slow haul cadence). cfg.rate sets the haul tempo.
  drag: {
    label: 'DRAG',
    participants: 2,
    frame(t, cfg = {}) {
      const rate = cfg.rate ?? 0.9;
      const phase = t * (3 + rate * 2); // step / haul cadence
      const tug = 0.5 - 0.5 * Math.cos(phase); // 0..1 pull each step
      return [
        {
          role: 'rescuer',
          opts: { dragging: 1, mov: 0.4, phase, t },
          x: 5.8 + 0.2 * tug, // stands just past the head end, rocks back on the pull
          heading: Math.PI / 2, // faces -x, toward the downed ally
        },
        {
          role: 'downed',
          opts: { dragged: 1, t },
          x: -1.2 + 0.3 * tug, // flat on the ground, head/wrists toward the rescuer; jostles on the pull
          heading: 0, // lies flat along the drag axis
        },
      ];
    },
  },

  // Drag (resisting): same haul, but the dragged figure RESISTS -- held by the
  // wrists yet kicking and writhing (struggle layers over the dragged pose; the
  // leg-pull yields to the kick). The captor's pull rhythm is the same.
  dragResist: {
    label: 'RESIST',
    participants: 2,
    frame(t, cfg = {}) {
      const rate = cfg.rate ?? 0.9;
      const phase = t * (3 + rate * 2);
      const tug = 0.5 - 0.5 * Math.cos(phase);
      return [
        {
          role: 'captor',
          opts: { dragging: 1, mov: 0.4, phase, t },
          x: 5.8 + 0.2 * tug,
          heading: Math.PI / 2,
        },
        {
          role: 'captive',
          // offset clock so the thrash is out of step with the captor's pulls
          opts: { dragged: 1, struggle: 0.85, t: t + 6.4 },
          x: -1.2 + 0.3 * tug,
          heading: 0,
        },
      ];
    },
  },

  // Greeting: two figures face off and shake hands -- each extends the right
  // hand to the centre and clasps, pumping in sync (same clock), with a slight
  // bow. cfg unused.
  greet: {
    label: 'GREET',
    participants: 2,
    gap: 7.4, // so the extended right hands meet in the middle
    frame(t, cfg = {}) {
      const gap = cfg.gap ?? this.gap;
      return [
        { role: 'a', opts: { handshake: 1, t }, x: -gap / 2, heading: -Math.PI / 2 },
        { role: 'b', opts: { handshake: 1, t }, x: gap / 2, heading: Math.PI / 2 },
      ];
    },
  },

  // Conversation: two figures face off at chatting distance and TALK, taking
  // turns -- the active speaker gestures fully while the other drops to a low
  // weight (attentive listening), then they swap. Each figure's gestures run
  // on an offset clock so they are not in lockstep. cfg.rate scales the tempo.
  converse: {
    label: 'TALK',
    participants: 2,
    gap: 8.6,
    frame(t, cfg = {}) {
      const gap = cfg.gap ?? this.gap;
      const period = 7 / (cfg.rate ?? 1); // seconds for a full A-then-B exchange
      const s = Math.sin((t * 2 * Math.PI) / period);
      const sm = (x) => x * x * (3 - 2 * x);
      const aTalk = 0.22 + 0.78 * sm(Math.max(0, s)); // A leads the first half
      const bTalk = 0.22 + 0.78 * sm(Math.max(0, -s)); // B the second
      return [
        { role: 'a', opts: { talk: aTalk, t }, x: -gap / 2, heading: -Math.PI / 2 },
        { role: 'b', opts: { talk: bTalk, t: t + 11.3 }, x: gap / 2, heading: Math.PI / 2 },
      ];
    },
  },

  // Argument: a heated TALK -- the two square off CLOSE and both stay agitated
  // (high baseline) while dominance alternates (whoever is pressing the point
  // jabs hardest and leans in). Jabs run on offset clocks so they talk over
  // each other. cfg.rate scales the tempo.
  argue: {
    label: 'ARGUE',
    participants: 2,
    gap: 8.0, // in each other's face
    frame(t, cfg = {}) {
      const gap = cfg.gap ?? this.gap;
      const period = 5 / (cfg.rate ?? 1); // quicker, heated
      const s = Math.sin((t * 2 * Math.PI) / period);
      const sm = (x) => x * x * (3 - 2 * x);
      const aArg = 0.62 + 0.38 * sm(Math.max(0, s)); // A presses the point
      const bArg = 0.62 + 0.38 * sm(Math.max(0, -s)); // then B
      return [
        { role: 'a', opts: { argue: aArg, t }, x: -gap / 2, heading: -Math.PI / 2 },
        { role: 'b', opts: { argue: bArg, t: t + 9.7 }, x: gap / 2, heading: Math.PI / 2 },
      ];
    },
  },

  // Hug: the two step right into each other and embrace -- arms wrapped (one
  // partner over the shoulders, the other around the waist, so they interlock),
  // heads nestled to the side, a slow shared squeeze. cfg unused.
  embrace: {
    label: 'HUG',
    participants: 2,
    gap: 4.3, // close, but enough to read as two figures embracing
    frame(t, cfg = {}) {
      const gap = cfg.gap ?? this.gap;
      return [
        { role: 'a', opts: { hug: 1, hugHigh: 1, t }, x: -gap / 2, heading: -Math.PI / 2 },
        { role: 'b', opts: { hug: 1, hugHigh: 0, t }, x: gap / 2, heading: Math.PI / 2 },
      ];
    },
  },

  // Execution: the shooter stands over a kneeling, begging victim, fires, and
  // the body topples. One shot per cycle: beg -> SHOT (recoil spike) -> the
  // victim slumps from kneeling to dead -> a held beat -> loop.
  execute: {
    label: 'EXECUTE',
    participants: 2,
    gap: 8.4,
    frame(t, cfg = {}) {
      const gap = cfg.gap ?? this.gap;
      const CYCLE = 6.0;
      const shotT = 3.0;
      const tc = t % CYCLE;
      const recoil = tc >= shotT && tc < shotT + 0.25 ? 1 - (tc - shotT) / 0.25 : 0; // muzzle-flash kick
      const fall = Math.max(0, Math.min(1, (tc - shotT) / 1.1)); // body topples after the shot
      return [
        {
          role: 'shooter',
          opts: { pistol: 1, recoil, t },
          x: gap / 2,
          heading: Math.PI / 2, // at +x, faces -x -> gun on the victim
        },
        {
          role: 'victim',
          // kneeling + pleading until the shot, then collapses to the ground
          opts: { kneel: 1 - fall, beg: 1 - fall, dead: fall, t },
          x: -gap / 2,
          heading: -Math.PI / 2, // at -x, faces +x -> up at the shooter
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
