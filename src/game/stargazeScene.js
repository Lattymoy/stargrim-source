// ─────────────────────────────────────────────────────────────
// StargazeScene — the new-game starfarer pick.
//
// The first scene of a new run: roll a selection of starter candidates
// (the existing rollStarterCandidates — "choose from a selection of
// starfarers"), show each with their generated identity (grade, personality,
// the three Grade stats + their weapon) and a distinct look, and
// let the player pick. The choice seeds the persistent roster via the existing
// createRoster, then transitions into the galaxy map.
//
// Wire-as-is: this touches NO starfarer/roster internals. Appearance stays a
// display-layer helper keyed off the seed (appearanceFor); stats come straight
// off the record (the six-stat pipeline and getComputedStats retired
// 2026-07-24, [[Vestige Retirement Arc]]). Promoting appearance onto the record + a richer pick
// UI are "later" — this just closes the loop so a new game actually starts you
// as someone you chose. See docs/bible/03-Systems/Starfarers.md, [[Shell Arc]].
//
// Raw-canvas Scene (src/game/Scene.js): the runtime gives buffer-space W/H and
// CLIENT pointer coords + a dpr (via setSceneDpr) we use to hit-test cards.
// ─────────────────────────────────────────────────────────────

import { Scene } from './Scene.js';
import { rollStarterCandidates, createRoster } from '../starfarer/roster.js';
import { appearanceFor } from '../starfarer/appearance.js';
import {
  init as rigInit,
  setState as rigSetState,
  createDefaultPose,
  drawRiggedIdle,
  setPalette,
} from '../crew-rig.mjs';

const TITLE_H = 60;
const CARD_H = 132;
const CARD_GAP = 12;
const MARGIN = 14;
const FIG_W = 74;
const FIG_H = 124;
const NEXT_SCENE = 'map'; // where a confirmed pick lands (the navigation hub)

// Truncate to fit a max width, adding an ellipsis. Keeps card text inside the
// (narrow, aspect-tracked) buffer instead of bleeding off the canvas edge.
function fitText(ctx, str, maxW) {
  if (ctx.measureText(str).width <= maxW) return str;
  let s = str;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The three stats (Grade System, 2026-07-24) -- keys pre-shortened to the
// card's three-glyph format so the existing line builder needs no change.
function statsOf(c) {
  return {
    PRF: c.prof || 1,
    HIT: c.hitpoints || 1,
    SPD: (c.speedPct || 100) + '%',
    ARM:
      ((c.weapon && c.weapon.cls) || '?').toUpperCase() +
      '[' +
      ((c.weapon && c.weapon.grade) || '?') +
      ']',
  };
}

export class StargazeScene extends Scene {
  constructor() {
    super('stargaze');
    this._dpr = 1;
    this._game = null;
    this._cands = [];
    this._figs = [];
    this._view = []; // precomputed display strings per candidate (stable)
    this._cards = []; // hit/draw rects, rebuilt when the buffer width changes
    this._layoutW = -1;
    this._sel = -1;
    this._done = false; // true once a pick is confirmed (ignore further input)
  }

  setSceneDpr(d) {
    this._dpr = d;
  }

  enter(game, _ctx, W) {
    this._game = game;
    this._sel = -1;
    this._done = false;
    this._cands = rollStarterCandidates(game.rootSeed, 3);
    const pose = createDefaultPose();
    pose.zoom = 5.0; // headroom so the 'long' hairstyle drape isn't clipped at the card top
    this._figs = [];
    this._view = [];
    for (const c of this._cands) {
      // Bake the figure with this candidate's appearance. setPalette mutates the
      // rig's live palette, so we render one at a time and capture an image —
      // letting all three show at once.
      const fc = document.createElement('canvas');
      fc.width = FIG_W;
      fc.height = FIG_H;
      setPalette(appearanceFor(c));
      rigInit({ canvas: fc, originX: FIG_W / 2, originY: FIG_H - 6 });
      rigSetState({ facing: 1, mode: 'idle', af: 0 });
      drawRiggedIdle(pose);
      this._figs.push(fc);

      // Precompute the card text once (avoids per-frame getComputedStats + joins).
      const st = statsOf(c);
      const keys = Object.keys(st);
      const statLines = [];
      for (let r = 0; r < keys.length; r += 2) {
        statLines.push(
          keys
            .slice(r, r + 2)
            .map((k) => `${k.slice(0, 3).toUpperCase()} ${st[k]}`)
            .join('   '),
        );
      }
      // The old MARKS row died with the vestige model (marks retired by Mac,
      // [[Vestige Retirement Arc]] S2) and could only ever render an em dash.
      // The line now carries what a starter actually brings: the weapon they
      // were rolled with and the wage they will want.
      this._view.push({
        name: c.name,
        sub: `Grade ${c.grade} · ${c.personality.label}`,
        gender: String(c.gender),
        statLines,
        note:
          ((c.weapon && c.weapon.cls) || 'unarmed').toUpperCase() +
          ` · ${c.wageGlint || 0} glint / ${c.payEvery || 1} sys`,
      });
    }
    this._layout(W);
  }

  _layout(W) {
    this._layoutW = W;
    this._cards = this._cands.map((_c, i) => ({
      x: MARGIN,
      y: TITLE_H + i * (CARD_H + CARD_GAP),
      w: W - 2 * MARGIN,
      h: CARD_H,
    }));
  }

  render(ctx, W, H) {
    if (W !== this._layoutW) this._layout(W); // resize/orientation safe

    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#cdd6e0';
    ctx.font = 'bold 18px ui-monospace, monospace';
    ctx.fillText('CHOOSE YOUR STARFARER', W / 2, 30);
    ctx.fillStyle = '#5a6473';
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillText('tap a candidate to select', W / 2, 48);

    ctx.textAlign = 'left';
    for (let i = 0; i < this._cards.length; i++) this._drawCard(ctx, i);

    if (this._sel >= 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6fd4e0';
      ctx.font = 'bold 13px ui-monospace, monospace';
      ctx.fillText(`tap ${this._view[this._sel].name} again to begin ▶`, W / 2, H - 18);
      ctx.textAlign = 'left';
    }
  }

  _drawCard(ctx, i) {
    const card = this._cards[i];
    const v = this._view[i];
    const sel = i === this._sel;

    ctx.fillStyle = sel ? '#18222e' : '#131922';
    roundRect(ctx, card.x, card.y, card.w, card.h, 8);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = sel ? '#6fd4e0' : '#36424c';
    roundRect(ctx, card.x, card.y, card.w, card.h, 8);
    ctx.stroke();

    ctx.drawImage(this._figs[i], card.x + 6, card.y + (card.h - FIG_H) / 2 + 2);

    const tx = card.x + 6 + FIG_W + 10;
    const maxW = card.x + card.w - tx - 8;
    let ty = card.y + 22;
    ctx.fillStyle = '#e8eef4';
    ctx.font = 'bold 16px ui-monospace, monospace';
    ctx.fillText(fitText(ctx, v.name, maxW), tx, ty);
    ty += 20;
    ctx.fillStyle = '#8fcdd2';
    ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.fillText(fitText(ctx, v.sub, maxW), tx, ty);
    ty += 16;
    ctx.fillStyle = '#96a0ae';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(v.gender, tx, ty);
    ty += 17;
    ctx.fillStyle = '#c8ced6';
    ctx.font = '11px ui-monospace, monospace';
    for (const line of v.statLines) {
      ctx.fillText(line, tx, ty);
      ty += 14;
    }
    ty += 4;
    ctx.fillStyle = '#bea078';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(fitText(ctx, v.note, maxW), tx, ty);
  }

  pointerDown(id, clientX, clientY) {
    if (this._done) return;
    const x = clientX * this._dpr;
    const y = clientY * this._dpr;
    for (let i = 0; i < this._cards.length; i++) {
      const cd = this._cards[i];
      if (x >= cd.x && x <= cd.x + cd.w && y >= cd.y && y <= cd.y + cd.h) {
        if (this._sel === i) this._confirm(i);
        else this._sel = i;
        return;
      }
    }
  }

  _confirm(i) {
    this._done = true;
    const chosen = this._cands[i];
    if (this._game) this._game.crew = createRoster(chosen);
    // Carry the chosen look into gameplay: the rig's live palette drives how the
    // starfarer is drawn wherever they appear, so set it to the picked appearance.
    setPalette(appearanceFor(chosen));
    this.requestTransition({ to: NEXT_SCENE, effect: 'fade' });
  }
}
