// ─────────────────────────────────────────────────────────────
// Starfarer outfits — selectable appearance layers on the crew rig.
//
// Each outfit = a palette override (recolours the body: cloth/steel/suit +
// a glove/gauntlet ramp on the hands, bald under a head element) plus an
// optional body overlay (belt, readout, ...) and a removable head element
// (hood / helmet) drawn over the head. Ported verbatim from the locked
// rogue-hood / suit-spacesuit / scrap-armor prototypes so the look matches.
//
// drawn AFTER drawRiggedIdle/Walk, using the rig's origin/facing/zoom:
//   setPalette(outfitPalette(id) merged with the starfarer's skin/eye)
//   drawRiggedIdle(pose)
//   drawOutfit(id, pose, headOn)
// ─────────────────────────────────────────────────────────────

import { resolveJoints, getOrigin, getCtx, getFacing } from '../crew-rig.mjs';

// joint-anchored pixel helpers (mirror the prototypes' cell/px), bound to the
// rig's current screen origin (OX,OY), zoom (Z) and facing (FAC).
// Pixel helpers that place cells EXACTLY like the rig's drawRiggedPart: the caller
// has already translated the context to the floored origin and scaled for facing, so
// here we just floor each cell in local rig space (same as the rig). This keeps the
// overlay pixel-locked to the head/body parts at every (fractional) bob position, so
// helmets/hoods cover the scalp without any drift.
function helpers(ctx, z) {
  const cell = (jx, jy, dx, dy, w, h, c) => {
    const lx = jx + dx;
    const ly = jy + dy;
    ctx.fillStyle = c;
    ctx.fillRect(Math.floor(lx * z), Math.floor(-(ly + h) * z), Math.ceil(w * z), Math.ceil(h * z));
  };
  const px = (jx, jy, dx, dy, c) => cell(jx, jy, dx, dy, 1, 1, c);
  return { cell, px };
}

// ── ROGUE (hooded) ──
const ROGUE = {
  id: 'rogue',
  label: 'Rogue',
  headLabel: 'Hood',
  palette: {
    shirt: { base: '#26272b', texture: 'solid' },
    pants: { base: '#1d1e21', texture: 'solid' },
    skin: { ramp: ['#121316', '#1d1e21', '#292a2e', '#36373c'] }, // hands -> black gloves
    hair: { style: 'bald' },
    shoes: { base: '#121316', texture: 'solid' },
    pack: { base: '#202125' },
  },
  body(g, j) {
    const sm = j.shoulderMid,
      hm = j.hipMid;
    g.cell(hm.x, hm.y, -1.7, 2.6, 3.4, 0.42, '#191a1d'); // leather belt
    g.cell(hm.x, hm.y, -0.3, 2.64, 0.6, 0.34, '#7a5a2c'); // buckle
    g.cell(sm.x, sm.y, -0.25, -0.35, 0.5, 0.42, '#6e2b2b'); // cloak clasp at throat
  },
  head(g, hp) {
    const H = { hi: '#3c3d42', lit: '#2d2e33', mid: '#212226', sh: '#16171a', deep: '#0d0e10' };
    const SHA = '#070608';
    const P = (lx, ly, c) => g.px(hp.x, hp.y, lx, ly, c);
    P(-1, 7, H.mid);
    P(0, 7, H.hi);
    P(-3, 6, H.deep);
    P(-2, 6, H.sh);
    P(-1, 6, H.lit);
    P(0, 6, H.hi);
    P(1, 6, H.hi);
    P(2, 6, H.lit);
    P(3, 6, H.sh);
    P(-3, 5, H.deep);
    P(-2, 5, H.sh);
    P(-1, 5, H.mid);
    P(0, 5, H.lit);
    P(1, 5, H.hi);
    P(2, 5, H.lit);
    P(3, 5, H.mid);
    P(-3, 4, H.deep);
    P(-2, 4, H.sh);
    P(-1, 4, H.sh);
    P(0, 4, H.sh);
    P(1, 4, H.sh);
    P(2, 4, H.mid);
    P(3, 4, H.lit);
    P(-3, 3, H.deep);
    P(-2, 3, H.sh);
    P(-1, 3, H.mid);
    P(-3, 2, H.deep);
    P(-2, 2, H.sh);
    P(-1, 2, H.mid);
    P(-3, 1, H.deep);
    P(-2, 1, H.sh);
    P(-1, 1, H.mid);
    P(-3, 0, H.sh);
    P(-2, 0, H.sh);
    P(-1, 0, H.sh);
    P(3, 3, H.lit);
    P(3, 2, H.mid);
    P(3, 1, H.mid);
    P(3, 0, H.sh);
    // face cavity — deep shadow void
    P(0, 3, SHA);
    P(1, 3, SHA);
    P(2, 3, SHA);
    P(0, 2, SHA);
    P(1, 2, SHA);
    P(2, 2, SHA);
    P(0, 1, SHA);
    P(1, 1, SHA);
    P(2, 1, SHA);
    P(0, 0, SHA);
    P(1, 0, SHA);
    P(2, 0, SHA);
  },
};

// ── SPACESUIT (sealed) ──
const SPACESUIT = {
  id: 'spacesuit',
  label: 'Spacesuit',
  headLabel: 'Helmet',
  palette: {
    shirt: { base: '#ccd5de', texture: 'solid' },
    pants: { base: '#bcc6cf', texture: 'solid' },
    skin: { ramp: ['#23272e', '#2f343c', '#3c424b', '#4a515b'] }, // arms -> suit gloves
    hair: { style: 'bald' },
    shoes: { base: '#232830', texture: 'solid' },
    pack: { base: '#8b939c' },
  },
  body(g, j) {
    const sm = j.shoulderMid,
      hm = j.hipMid,
      pa = { x: (sm.x + hm.x) / 2, y: (sm.y + hm.y) / 2 };
    g.cell(sm.x, sm.y, -1.3, -0.4, 2.6, 0.16, '#3768c9'); // collar accent
    g.cell(sm.x, sm.y, 0.25, -1.75, 1.1, 0.5, '#646f7b'); // chest readout
    g.cell(sm.x, sm.y, 0.36, -1.6, 0.3, 0.3, '#5fe070');
    g.cell(sm.x, sm.y, 0.86, -1.6, 0.3, 0.3, '#f4b13c');
    g.cell(pa.x, pa.y, -4.5, 2.0, 0.3, 0.3, '#5fe070'); // PLSS status light
  },
  head(g, hp) {
    const S = { rim: '#ffffff', lit: '#e6edf2', mid: '#bcc6cf', sh: '#8b96a1', deep: '#646f7b' };
    const V = { deep: '#0a1622', base: '#15324c', glow: '#23607f', ref: '#86e6f3' };
    const P = (lx, ly, c) => g.px(hp.x, hp.y, lx, ly, c);
    P(-3, 6, S.sh);
    P(-2, 6, S.mid);
    P(-1, 6, S.lit);
    P(0, 6, S.rim);
    P(1, 6, S.rim);
    P(2, 6, S.lit);
    P(3, 6, S.lit);
    P(-3, 5, S.sh);
    P(-2, 5, S.mid);
    P(-1, 5, S.mid);
    P(0, 5, S.lit);
    P(1, 5, S.lit);
    P(2, 5, S.lit);
    P(3, 5, S.mid);
    P(-3, 4, S.deep);
    P(-2, 4, S.sh);
    P(-1, 4, S.mid);
    P(-3, 3, S.deep);
    P(-2, 3, S.sh);
    P(-1, 3, S.sh);
    P(-3, 2, S.deep);
    P(-2, 2, S.sh);
    P(-1, 2, S.sh);
    P(-3, 1, S.deep);
    P(-2, 1, S.deep);
    P(-1, 1, S.sh);
    P(-2, 0, S.sh);
    P(-1, 0, S.sh);
    P(0, 0, S.mid);
    P(1, 0, S.mid);
    P(2, 0, S.mid);
    // visor
    P(0, 4, V.deep);
    P(1, 4, V.deep);
    P(2, 4, V.base);
    P(3, 4, V.base);
    P(0, 3, V.deep);
    P(1, 3, V.base);
    P(2, 3, V.base);
    P(3, 3, V.base);
    P(0, 2, V.base);
    P(1, 2, V.base);
    P(2, 2, V.glow);
    P(3, 2, V.glow);
    P(0, 1, V.glow);
    P(1, 1, V.glow);
    P(2, 1, V.glow);
    P(3, 1, V.glow);
    P(2, 0, V.glow);
    P(3, 0, S.sh);
    // specular streak
    g.cell(hp.x, hp.y, 0.6, 3.3, 0.5, 0.5, V.ref);
    g.cell(hp.x, hp.y, 1.05, 2.7, 0.5, 0.5, V.ref);
    g.cell(hp.x, hp.y, 1.5, 2.1, 0.5, 0.5, V.ref);
  },
};

// ── SCRAP ARMOR (salvaged) ──
const SCRAP = {
  id: 'scrap',
  label: 'Scrap',
  headLabel: 'Helmet',
  palette: {
    shirt: { base: '#585a5e', texture: 'solid' }, // steel chest
    pants: { base: '#3c3a37', texture: 'solid' }, // dark scrap legs
    skin: { ramp: ['#2e3033', '#42454a', '#56595f', '#6a6e74'] }, // steel gauntlets
    hair: { style: 'bald' },
    shoes: { base: '#46474b', texture: 'solid' },
    pack: { base: '#5a4636' }, // rusty scrap pack
  },
  body: null, // body is all palette-driven steel
  head(g, hp) {
    const M = { hi: '#8a8e93', lit: '#6e7177', mid: '#54575c', sh: '#3e4044', deep: '#2a2c2f' };
    const RUST = '#7a4a2c',
      RUSTD = '#5a3520',
      RIV = '#9aa0a6',
      SLIT = '#15171a';
    const P = (lx, ly, c) => g.px(hp.x, hp.y, lx, ly, c);
    P(-3, 6, M.sh);
    P(-2, 6, M.mid);
    P(-1, 6, M.mid);
    P(0, 6, M.lit);
    P(1, 6, M.lit);
    P(2, 6, M.hi);
    P(3, 6, M.mid);
    P(-3, 5, M.deep);
    P(-2, 5, M.sh);
    P(-1, 5, M.mid);
    P(0, 5, M.mid);
    P(1, 5, M.lit);
    P(2, 5, M.lit);
    P(3, 5, M.mid);
    P(-3, 4, M.deep);
    P(-2, 4, M.sh);
    P(-1, 4, M.sh);
    P(0, 4, M.mid);
    P(1, 4, M.mid);
    P(2, 4, M.lit);
    P(3, 4, M.mid);
    P(-3, 3, M.deep);
    P(-2, 3, M.sh);
    P(-1, 3, M.mid);
    P(0, 3, M.mid);
    P(1, 3, M.lit);
    P(2, 3, M.mid);
    P(-3, 2, M.deep);
    P(-2, 2, M.sh);
    P(-1, 2, M.sh);
    P(0, 2, SLIT);
    P(1, 2, SLIT);
    P(2, 2, SLIT);
    P(-3, 1, M.deep);
    P(-2, 1, M.sh);
    P(-1, 1, M.mid);
    P(0, 1, M.mid);
    P(1, 1, M.mid);
    P(2, 1, M.lit);
    P(-2, 0, M.sh);
    P(-1, 0, M.sh);
    P(0, 0, M.mid);
    P(1, 0, M.mid);
    P(2, 0, M.sh);
    P(3, 3, M.lit);
    P(3, 2, SLIT);
    P(3, 1, M.lit);
    P(3, 0, M.sh);
    // rusty welded scrap plate (back-left)
    P(-2, 4, RUST);
    P(-1, 4, RUST);
    P(-2, 3, RUSTD);
    // rivets
    P(2, 6, RIV);
    P(-3, 5, RIV);
    P(2, 1, RIV);
    P(-2, 0, RIV);
    P(-3, 3, RIV);
    // glint at the slit
    g.cell(hp.x, hp.y, 1.6, 2.12, 0.3, 0.26, '#48586a');
  },
};

const OUTFITS = { rogue: ROGUE, spacesuit: SPACESUIT, scrap: SCRAP };

/** Ordered list for pickers: id + label + head element label + has-body flag. */
export const OUTFIT_LIST = [
  { id: 'none', label: 'None', headLabel: null },
  ...Object.values(OUTFITS).map((o) => ({ id: o.id, label: o.label, headLabel: o.headLabel })),
];

/** The palette override an outfit imposes (cloth/steel + glove ramp + bald). Deep-cloned. */
export function outfitPalette(id) {
  const o = OUTFITS[id];
  return o ? JSON.parse(JSON.stringify(o.palette)) : null;
}

/**
 * Draw an outfit's body overlay + (optionally) its removable head element over
 * the already-rendered rig. No-op for 'none' / unknown ids.
 * @param {string} id
 * @param {object} pose  the rig pose (uses pose.zoom)
 * @param {boolean} headOn  draw the hood/helmet (default true)
 */
export function drawOutfit(id, pose, headOn = true, part = 'all') {
  const o = OUTFITS[id];
  if (!o) return;
  const ctx = getCtx();
  const { x: OX, y: OY } = getOrigin();
  const z = pose.zoom;
  const FAC = getFacing();
  // Match drawRiggedPart's transform exactly so the overlay is pixel-locked to the rig.
  ctx.save();
  ctx.translate(Math.floor(OX), Math.floor(OY));
  ctx.scale(FAC, 1);
  const g = helpers(ctx, z);
  const j = resolveJoints(pose);
  if (part !== 'head' && o.body) o.body(g, j);
  if (part !== 'body' && headOn && o.head) o.head(g, j.headPivot);
  ctx.restore();
}
