// ── DUNGEON FOES ARE THE NPC FIGURE ────────────────────────────────────────────────────
// Mac 2026-07-23: "replace the current enemy types in the dungeons with our NPC characters.
// Keep the attack functions." So this file is a LOOK, not a behaviour: `foes.js` keeps every
// timing, every telegraph, every damage number, and the bodies stop being baked voxlight
// billboards (and kind-tinted slabs where a bake never came) and become the same
// `buildFigure` character the player already is two feet away -- one geometry, rotated in the
// renderer, reading from any angle.
//
// THE READ IS THE CONSTRAINT. Phase C's whole design is that you name the archetype on sight
// and answer its telegraph, and the slab path carried that on colour alone. One humanoid
// rendered six times would throw it away, so identity is rebuilt on three axes that survive
// the swap:
//
//   1. HUE -- each kind keeps the exact slab colour it has been read at since Phase C. The
//      body stays the NPC's dark suit so it reads as a person; the hue lands hard on the
//      VISOR and gear and washes the suit lightly. At dungeon distance the visor is the tell.
//   2. SILHOUETTE -- buildFigure takes tall/legT/hipW, so the idol towers, the slammer is
//      broad, the husk is low and the flicker is slight. Shape reads before colour does.
//   3. POSE -- the attack states already ARE the read (root = wind-up, recover = the punish
//      window). They drive the body directly, so the figure telegraphs what the ring does.
//
// UNLOCKED. The three axes are a first pass for Mac's eye, not a locked look -- the six were
// designed one at a time and they should be tuned that way too.

import { figurePalette } from '../ui/figure.js';

// The Phase C slab hues, carried over unchanged so the colour Mac has been reading since each
// slice locked is the colour the figure wears. Sources: cavernBodies' slab fallback.
export const FOE_HUE = {
  husk: [220, 170, 60],
  slammer: [235, 120, 90],
  lancer: [110, 200, 235],
  ravager: [190, 120, 255],
  idol: [230, 210, 110],
  flicker: [140, 245, 225],
};

// Silhouette per kind. Neutral is 1/1/1 -- the player's own build, which is the yardstick
// these are read against, so a foe that shares the player's numbers reads as his equal.
export const FOE_BUILD = {
  husk: { tall: 0.9, legT: 0.92, hipW: 1.0 }, // low and coiled: it pounces
  slammer: { tall: 1.1, legT: 0.98, hipW: 1.2 }, // the broad one that walks you down
  lancer: { tall: 1.0, legT: 1.08, hipW: 0.9 }, // lean, keeps its distance
  ravager: { tall: 1.02, legT: 1.0, hipW: 1.06 }, // planted, heavy through the base
  idol: { tall: 1.2, legT: 1.14, hipW: 0.88 }, // towers: the longest read in the roster
  flicker: { tall: 0.94, legT: 1.02, hipW: 0.84 }, // slight, barely there
};

const lum = (c) => (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) / 255;
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

// THE PALETTE IS BUILT TO A LEGIBILITY TARGET, NOT DAMPED DOWN FROM THE PLAYER'S.
//
// The first cut tinted the player's own swatches toward each kind's hue, normalising the hue
// to the SWATCH's luminance to protect the body's shading. Rendered, it failed outright. The
// player's suit is near-black (40,43,51), so normalising a bright amber to that value and then
// mixing 30% of the way produced grey: measured off real frames, a husk body came out
// (96,94,90) and a flicker (97,98,100), and across all six kinds the CLOSEST pair of suits sat
// 3 apart out of a possible 441. Six archetypes you are meant to name on sight were one dark
// shape, with hue surviving only on the visor, across a pixel or two of a 33x53 body.
//
// The player is lit up close on an open surface; a foe has to be named at distance in a dark
// cave. So the suit is built AT a target value FROM the hue, and the shading is rebuilt as
// ratios beneath it: the body still reads as a person, but as a person you can identify.
// NEUTRAL_MIX pulls back toward grey so it reads as cloth rather than paint. All four are
// look dials and none of them is locked -- Mac's eye owns the final values.
const SUIT_L = 0.4; // target suit luminance; the player's own sits near 0.17
const NEUTRAL_MIX = 0.22;
const DARK_STEP = 0.66; // suitD beneath the suit
const BOOT_STEP = 0.46; // boot beneath that

function atLuminance(hue, L) {
  const k = L / (lum(hue) || 1);
  const g = 255 * L;
  return [
    clamp255(hue[0] * k + (g - hue[0] * k) * NEUTRAL_MIX),
    clamp255(hue[1] * k + (g - hue[1] * k) * NEUTRAL_MIX),
    clamp255(hue[2] * k + (g - hue[2] * k) * NEUTRAL_MIX),
  ];
}
const scale = (c, k) => [clamp255(c[0] * k), clamp255(c[1] * k), clamp255(c[2] * k)];

/**
 * The kind's palette. `vesselCrew` already proves the palette is a free parameter (it passes a
 * wholly custom CRT_AMBER), so nothing in figure.js needs to change to give every archetype
 * its own colour.
 *
 * @param {string} kind
 * @returns {object} a full figure palette (skin/suit/suitD/gear/boot/helm/visor)
 */
export function foePalette(kind) {
  const hue = FOE_HUE[kind] || FOE_HUE.slammer;
  const B = figurePalette();
  const suit = atLuminance(hue, SUIT_L);
  return {
    suit,
    suitD: scale(suit, DARK_STEP),
    boot: scale(suit, BOOT_STEP),
    helm: scale(suit, 0.86),
    // gear and visor stay the brightest points, so identity survives where the suit shadows
    gear: atLuminance(hue, SUIT_L * 1.35),
    visor: [clamp255(hue[0] * 0.9 + 25), clamp255(hue[1] * 0.9 + 25), clamp255(hue[2] * 0.9 + 25)],
    skin: B.skin,
  };
}

const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Foe state -> buildFigure options. This is the direct descendant of `foeAnim`'s stargrim
 * state -> voxlight action table: the same states, the same time-in-state ramps, resolved onto
 * the figure's pose layers instead of an atlas row. The mapping is deliberately literal --
 * `root` is always the wind-up and `recover` is always the punish window, so a body that is
 * staggered is a body you can hit, in every archetype.
 *
 * @param {object} f     the live foe (foes.js owns every field read here)
 * @param {number} tNow  the render clock, for time-in-state ramps
 * @returns {object} options for buildFigure
 */
// THE COMMITTED STATES. A body that has started its attack is rooted to the ground it started
// it on -- that rooting IS the punish window the whole roster is designed around, and a foe
// that slid while committed would be lying about where it can be hit. This was first written
// as `atk !== 'root' && atk !== 'recover'`, which let 'volley' and 'phase' fall through to a
// walk: latent only because every kind's own branch happened to return an explicit mov: 0
// first, so nothing moved and no assertion could see it. Break-proofing the gate is what
// surfaced it. Listed once, so a new state is a decision rather than an omission.
const COMMITTED = new Set(['root', 'recover', 'volley', 'phase']);

export function foePose(f, tNow) {
  const build = FOE_BUILD[f.kind] || FOE_BUILD.slammer;
  const tin = Math.max(0, tNow - (f._atkT0 ?? tNow));
  // walking is pathing: the same test foeAnim used to choose walk over idle
  const walking = !!(f.path && f.path.length > 1) && !COMMITTED.has(f.atk);
  const base = {
    ...build,
    t: tNow,
    phase: f.gaitPhase || 0,
    mov: walking ? 1 : 0,
    run: walking ? 0.55 : 0,
  };

  // DEATH first: it outranks every attack state, exactly as it did in foeAnim.
  if (f.dead) return { ...base, mov: 0, run: 0, dead: 1 };

  if (f.kind === 'husk') {
    // the crouch read (0.25s), the pounce, then the stagger
    if (f.atk === 'root') return { ...base, mov: 0, run: 0, kneel: sat(tin / 0.25) };
    if (f.atk === 'flight') return { ...base, mov: 1, run: 1, frantic: 1 };
    if (f.atk === 'recover') return { ...base, mov: 0, run: 0, hit: 1 };
  } else if (f.kind === 'ravager') {
    // planted lane turret: shoulders the weapon over the 1.0s charge and never moves after
    if (f.atk === 'root') return { ...base, mov: 0, run: 0, rifle: 1, shoot: sat(tin / 1.0) };
    if (f.atk === 'volley')
      return { ...base, mov: 0, run: 0, rifle: 1, shoot: 1, recoil: sat(1 - tin / 0.16) };
    if (f.atk === 'recover') return { ...base, mov: 0, run: 0, rifle: 1, shoot: 0.55 };
    return { ...base, rifle: 1 };
  } else if (f.kind === 'idol') {
    // the roster's longest wind-up (1.4s) and its widest punish (1.1s)
    if (f.atk === 'root') return { ...base, mov: 0, run: 0, guard: sat(tin / 1.4) };
    if (f.atk === 'recover') return { ...base, mov: 0, run: 0, hit: 1 };
  } else if (f.kind === 'flicker') {
    // 'mat' is drawn by nobody -- the caller skips a phased foe, the circle is the whole tell
    if (f.atk === 'phase') return { ...base, frantic: 1, mov: 0, run: 0 };
  } else if (f.kind === 'lancer') {
    return { ...base, pistol: 1 };
  } else if (f.kind === 'slammer') {
    // no attack state of its own: it walks you down and kills on contact, so it walks
    return { ...base, punch: walking ? 0 : 1 };
  }
  return base;
}
