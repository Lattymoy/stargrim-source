// ─────────────────────────────────────────────────────────────
// STATION PANEL CONTROLLER — the state and input half.
//
// stationPanel.js owns the FRAME and returns its geometry; this owns everything
// the frame is showing and every tap that lands on it. Split that way because
// the geometry the renderer draws and the geometry input hit-tests must be the
// same object, not two calculations that agree until one is edited.
//
// Interface mirrors ShipPanelController (open/close/toggle/render/pointerDown/
// pointerMove/pointerUp/`active`), so cockpitHudController drives it the same way
// it already drives the SHIP menu.
// ─────────────────────────────────────────────────────────────
import {
  STATION_BAYS,
  layoutStationPanel,
  renderStationPanel,
  drawStationPortraitSlot,
  stationStripMetrics,
} from './stationPanel.js';
import { drawText, GLYPH_H } from './pixelText.js';
import { generate } from '../starfarer/generator.js';
import { recruit } from '../starfarer/roster.js';
import { glintPerSystem } from '../starfarer/wages.js';
import { STAT_KEYS } from '../starfarer/data.js';
import { countStack, spendStack } from '../inventory/stacks.js';
import {
  faces,
  DESIGNS,
  selectDesign,
  applyPaint,
  paintInfo,
  renderVesselInto,
} from '../vessel/vessel.js';

const amber = (a) => `rgba(247,179,77,${a})`;

// The mechanic's paint schemes. Seed 0 restores the AUTHORED BASE coat exactly;
// the rest roll a coherent scheme and paintInfo reports what came out.
const PAINT_SEEDS = [0, 7, 23, 41, 88, 137, 219, 404, 777];

/**
 * The signing fee, in glint. Priced off the SAME two factors as the wage, so a
 * cheap-but-frequent hand and a dear-but-rare one cost differently to take on as
 * well as to keep -- otherwise the two wage dials only ever traded against each
 * other and never against the purse.
 *
 * Six systems of upkeep up front: enough that a full roster is a real decision,
 * cheap enough that one hire is not a run-ending commitment.
 */
export function hireFee(sf) {
  if (!sf) return 0;
  const perSystem = (sf.wageGlint || 0) / (sf.payEvery > 0 ? sf.payEvery : 1);
  return Math.max(5, Math.round((perSystem * 6) / 5) * 5);
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class StationPanelController {
  /**
   * @param {object} [game] the persistent game state. Given one, the panel reads
   *   and writes game.crew and game.ship so hires, dismissals and mechanic
   *   choices survive scene changes and warps. Without one it keeps its own
   *   slices, which is what the harness and the prototype use.
   */
  constructor(game = null) {
    this.game = game;
    this._open = false;
    this._progress = 0;
    this.sel = 'hire';
    this.picked = 0;
    this.scroll = 0;
    this._drag = null;
    this._L = null;
    this._stationId = null;
    // The station's own books. Regenerated from the station's id, which makes a
    // given station the same people every visit for free -- no save work. Whether
    // that should PERSIST instead (so hiring and dismissing leave a mark) is the
    // one question still open in [[Station Arc]].
    this.pool = [];
    // Who is aboard. Backed by game.crew when the panel is wired to the runtime,
    // so hiring at one station and flying to another keeps the crew.
    this._roster = { starfarers: [], activeId: null };
    this._purse = [{ id: 'glint', qty: 0 }]; // stand-in when unwired
    // mechanic state. Indices into DESIGNS / PAINT_SEEDS.
    this.design = 0;
    this.paint = 0;
    this._spin = 0;
    this._extent = 1;
    this._vbuf = null;
    if (game && game.ship) {
      const di = DESIGNS.indexOf(game.ship.design);
      if (di >= 0) this.design = di;
      const pi = PAINT_SEEDS.indexOf(game.ship.paintSeed);
      if (pi >= 0) this.paint = pi;
    }
  }

  /**
   * The purse. Docked at a station you are at your ship, so the fee comes out of
   * the HOLD rather than the on-person stash. Wages bill against the stash
   * (losable on death, deliberately); a signing fee does not.
   */
  get purse() {
    return this.game && this.game.ship && Array.isArray(this.game.ship.cargo)
      ? this.game.ship.cargo
      : this._purse;
  }
  get glint() {
    return countStack(this.purse, 'glint');
  }

  /** The roster slice: the game's when wired, the panel's own otherwise. */
  get roster() {
    return this.game && this.game.crew ? this.game.crew : this._roster;
  }

  /**
   * Apply the mechanic's current selection to the ship.
   *
   * NOTE: this mutates the SHARED vessel model (`faces`) -- there is one
   * mothership and this is it, so the change is immediately live behind the
   * panel rather than a preview of a change. That is what a mechanic does. It
   * also means there is no cancel: browsing designs IS changing your ship.
   * And because vesselScene repaints in _buildSystem(), the choice survives the
   * session but is lost on warp, which is the same not-persisted gap the whole
   * panel has (see [[Station Arc]] open questions).
   */
  applyShip() {
    selectDesign(DESIGNS[this.design]);
    applyPaint(PAINT_SEEDS[this.paint]);
    // record the choice so a warp cannot silently undo it
    if (this.game && this.game.ship) {
      this.game.ship.design = DESIGNS[this.design];
      this.game.ship.paintSeed = PAINT_SEEDS[this.paint];
    }
    let m = 0;
    for (const f of faces)
      for (const v of f.p)
        for (const c of v) {
          const a = c < 0 ? -c : c;
          if (a > m) m = a;
        }
    this._extent = m || 1;
  }

  get active() {
    return this._open || this._progress > 0.001;
  }

  /** Open for a specific station. Its id seeds the crew pool. */
  open(stationId) {
    if (stationId != null && stationId !== this._stationId) {
      this._stationId = stationId;
      const b = this._books();
      const taken = new Set(b.taken);
      this.pool = buildPool(stationId).filter((s) => !taken.has(s.id));
      for (const sf of b.left) if (!this.pool.some((s) => s.id === sf.id)) this.pool.push(sf);
      this.picked = 0;
      this.scroll = 0;
      this.sel = 'hire';
    }
    this._open = true;
  }
  close() {
    this._open = false;
    this._drag = null;
  }
  toggle(stationId) {
    if (this._open) this.close();
    else this.open(stationId);
  }

  render(ctx, W, H, cfg, dt = 0.016) {
    const target = this._open ? 1 : 0;
    this._progress += (target - this._progress) * Math.min(1, dt * 9);
    if (Math.abs(this._progress - target) < 0.002) this._progress = target;
    if (this._progress <= 0.001) {
      this._L = null;
      return;
    }
    if (this.sel === 'mech') this._spin += dt * 0.35;
    this._L = layoutStationPanel(W, H, this._progress);
    renderStationPanel(ctx, W, H, cfg, {
      progress: this._progress,
      sel: this.sel,
      layout: this._L,
      drawField: (c, L, P) => this._field(c, L, P),
      drawStrip: (c, L, P) => this._strip(c, L, P),
    });
  }

  _list() {
    return this.sel === 'crew' ? this.roster.starfarers : this.pool;
  }

  // ── field ────────────────────────────────────────────────────────────────
  _field(ctx, L, P) {
    const x = L.x0 + 10,
      y = L.fieldY + 6,
      w = L.w - 20,
      h = L.fieldH - 6;
    L.action = null;
    L.picks = [];
    if (this.sel === 'hire' || this.sel === 'crew') {
      let hh = h;
      if (this.sel === 'crew') {
        const rate = glintPerSystem(this.roster.starfarers);
        drawText(ctx, 'UPKEEP', x, y + h - GLYPH_H, {
          scale: 1,
          color: P.label,
          baseline: 'top',
          tracking: 1,
        });
        drawText(ctx, rate.toFixed(1) + ' GLINT/SYSTEM', x + w, y + h - GLYPH_H, {
          scale: 1,
          color: rate > 0 ? P.accentBright : P.label,
          align: 'right',
          baseline: 'top',
          tracking: 1,
        });
        hh = h - GLYPH_H - 6;
      }
      this._card(ctx, L, P, x, y, w, hh);
    } else {
      const b = STATION_BAYS.find((z) => z.id === this.sel);
      drawText(ctx, b.name, x, y + 4, {
        scale: 2,
        color: P.accentBright,
        baseline: 'top',
        tracking: 1,
      });
      drawText(ctx, b.sub, x, y + 24, { scale: 1, color: P.label, baseline: 'top', tracking: 1 });
    }
  }

  _card(ctx, L, P, x, y, w, h) {
    const list = this._list();
    const sf = list[this.picked];
    if (!sf) {
      drawText(ctx, this.sel === 'crew' ? 'NO CREW ABOARD' : 'NOBODY HERE', x, y + 8, {
        scale: 1,
        color: P.label,
        baseline: 'top',
        tracking: 1,
      });
      return;
    }
    drawText(ctx, String(sf.name || '').toUpperCase(), x, y, {
      scale: 2,
      color: P.labelActive,
      baseline: 'top',
      tracking: 1,
    });
    const gy = y + GLYPH_H * 2 + 6;
    drawText(ctx, 'GRADE ' + sf.grade, x, gy, {
      scale: 1,
      color: P.accentBright,
      baseline: 'top',
      tracking: 1,
    });
    if (sf.personality) {
      drawText(ctx, String(sf.personality.label).toUpperCase(), x + 62, gy, {
        scale: 1,
        color: P.label,
        baseline: 'top',
        tracking: 1,
      });
    }

    let sy = gy + GLYPH_H + 9;
    const barX = x + 42;
    const barW = Math.min(150, w - 100);
    for (const k of STAT_KEYS) {
      const v = sf.baseStats[k] || 0;
      drawText(ctx, k.toUpperCase(), x, sy, {
        scale: 1,
        color: P.label,
        baseline: 'top',
        tracking: 1,
      });
      ctx.fillStyle = 'rgba(150,108,58,0.22)';
      ctx.fillRect(barX, sy + 1, barW, GLYPH_H - 2);
      ctx.fillStyle = P.accent;
      ctx.fillRect(barX, sy + 1, barW * clamp01((v - 70) / 60), GLYPH_H - 2);
      drawText(ctx, String(v), barX + barW + 6, sy, {
        scale: 1,
        color: P.label,
        baseline: 'top',
        tracking: 1,
      });
      sy += GLYPH_H + 4;
    }

    // wage: the two shipped factors, plus the rate that makes them comparable
    const wy = y + h - GLYPH_H * 2 - 8;
    drawText(ctx, sf.wageGlint + ' GLINT', x, wy, {
      scale: 2,
      color: P.accentBright,
      baseline: 'top',
      tracking: 1,
    });
    const every = sf.payEvery === 1 ? 'EVERY SYSTEM' : 'EVERY ' + sf.payEvery + ' SYSTEMS';
    drawText(ctx, every, x, wy + GLYPH_H * 2 + 3, {
      scale: 1,
      color: P.label,
      baseline: 'top',
      tracking: 1,
    });
    drawText(ctx, (sf.wageGlint / sf.payEvery).toFixed(1) + '/SYS', x + w, wy + GLYPH_H * 2 + 3, {
      scale: 1,
      color: 'rgba(150,108,58,0.8)',
      align: 'right',
      baseline: 'top',
      tracking: 1,
    });

    // action
    const aboard = this.sel === 'crew';
    const fee = hireFee(sf);
    const afford = aboard || this.glint >= fee;
    const bw = 96,
      bh = GLYPH_H + 12;
    const bx = x + w - bw,
      by = y + 2;
    // an unaffordable hire is not registered as a target at all, so the tap does
    // nothing rather than failing silently inside hire()
    L.action = afford ? { x: bx, y: by, w: bw, h: bh, id: sf.id, aboard } : null;
    ctx.fillStyle = afford && !aboard ? 'rgba(60,42,12,0.5)' : 'rgba(20,14,5,0.85)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = afford ? (aboard ? P.edgeDim : P.edge) : 'rgba(150,108,58,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    drawText(ctx, aboard ? 'DISMISS' : afford ? 'HIRE' : 'CANNOT AFFORD', bx + bw / 2, by + 6, {
      scale: 1,
      color: aboard ? P.label : afford ? P.labelActive : 'rgba(150,108,58,0.55)',
      align: 'center',
      baseline: 'top',
      tracking: 1,
    });
    // the price, and what the hold holds, right under the button
    if (!aboard) {
      drawText(ctx, 'FEE ' + fee, bx + bw / 2, by + bh + 4, {
        scale: 1,
        color: afford ? P.accentBright : 'rgba(150,108,58,0.55)',
        align: 'center',
        baseline: 'top',
        tracking: 1,
      });
      drawText(ctx, this.glint + ' GLINT HELD', bx + bw / 2, by + bh + GLYPH_H + 7, {
        scale: 1,
        color: 'rgba(150,108,58,0.8)',
        align: 'center',
        baseline: 'top',
        tracking: 1,
      });
    }
  }

  // ── mechanic ─────────────────────────────────────────────────────────────
  // Two controls because the generator treats them as two things: DESIGNS is the
  // silhouette (a build fn that repopulates `faces`), applyPaint is the colour
  // language. Every option is shown rather than cycled behind arrows.
  _mechanic(ctx, L, P, x, y, w, h) {
    L.picks = [];
    const bh = GLYPH_H + 10;

    const row = (items, activeIdx, kind, ry, labelFor) => {
      const iw = Math.floor((w - (items.length - 1) * 4) / items.length);
      for (let i = 0; i < items.length; i++) {
        const bx = x + i * (iw + 4);
        const on = i === activeIdx;
        ctx.fillStyle = on ? 'rgba(60,42,12,0.5)' : 'rgba(20,14,5,0.85)';
        ctx.fillRect(bx, ry, iw, bh);
        ctx.strokeStyle = on ? P.edge : P.edgeDim;
        ctx.lineWidth = on ? 1.5 : 1;
        ctx.strokeRect(bx + 0.5, ry + 0.5, iw - 1, bh - 1);
        drawText(ctx, labelFor(i), bx + iw / 2, ry + 5, {
          scale: 1,
          color: on ? P.labelActive : P.label,
          align: 'center',
          baseline: 'top',
          tracking: 1,
        });
        L.picks.push({ kind, i, x: bx, y: ry, w: iw, h: bh });
      }
    };

    row(DESIGNS, this.design, 'design', y, (i) => DESIGNS[i].toUpperCase().slice(0, 9));

    // the vessel, in its own colours: this bay's whole subject is colour, so the
    // amber-monochrome rule that governs the console does not govern the subject
    const pvY = y + bh + 8;
    const pvH = Math.round(h * 0.44);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(x, pvY, w, pvH);
    this._drawVessel(ctx, x, pvY, w, pvH);
    ctx.strokeStyle = P.edgeDim;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, pvY + 0.5, w - 1, pvH - 1);

    const py = pvY + pvH + 10;
    row(PAINT_SEEDS, this.paint, 'paint', py, (i) => (i === 0 ? 'B' : String(i)));
    drawText(ctx, 'PAINT', x, py + bh + 4, {
      scale: 1,
      color: P.label,
      baseline: 'top',
      tracking: 1,
    });

    const iy = py + bh + GLYPH_H + 8;
    let ix = x;
    for (const [k, v] of [
      ['HULL', paintInfo.cls],
      ['LAYOUT', paintInfo.layout],
      ['FLAME', paintInfo.flame],
    ]) {
      drawText(ctx, k, ix, iy, {
        scale: 1,
        color: 'rgba(150,108,58,0.8)',
        baseline: 'top',
        tracking: 1,
      });
      drawText(ctx, String(v), ix, iy + GLYPH_H + 3, {
        scale: 1,
        color: P.accentBright,
        baseline: 'top',
        tracking: 1,
      });
      ix += Math.floor(w / 3);
    }
  }

  /**
   * Preview through the vessel's own rasterizer, into the target shape
   * warpTransition builds. Scale is DERIVED from the measured model extent, not
   * a constant: the hulls differ by nearly 2x in their own units (compact 92,
   * dreadnought 166), so a fixed number frames one and overflows another.
   */
  _drawVessel(ctx, x, y, w, h) {
    const BW = Math.max(8, Math.floor(w)),
      BH = Math.max(8, Math.floor(h));
    if (!this._vbuf || this._vbuf.c.width !== BW || this._vbuf.c.height !== BH) {
      const c = document.createElement('canvas');
      c.width = BW;
      c.height = BH;
      const b = c.getContext('2d');
      b.imageSmoothingEnabled = false;
      this._vbuf = { c, b, id: b.createImageData(BW, BH), z: new Float32Array(BW * BH) };
    }
    const V = this._vbuf;
    V.id.data.fill(0);
    V.z.fill(0);
    V.b.clearRect(0, 0, BW, BH);
    renderVesselInto(
      { bctx: V.b, id: V.id, zbuf: V.z, BW, BH },
      {
        yawRad: 0,
        headingRad: this._spin,
        pitchRad: 0.55, // higher than flight's 0.26: a flat wing at 15 degrees reads as nothing
        scale: (Math.min(BW, BH) * 0.4) / this._extent,
        sunAngleDeg: 50,
        cx: BW / 2,
        cy: BH / 2,
      },
      this._spin,
      0.35,
    );
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(V.c, Math.round(x), Math.round(y));
  }

  // ── strip ────────────────────────────────────────────────────────────────
  _strip(ctx, L, P) {
    const x = L.x0 + 2,
      w = L.w - 4,
      y = L.stripY,
      h = L.stripH;
    ctx.fillStyle = 'rgba(8,6,3,0.62)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = amber(0.32);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 0.5);
    ctx.lineTo(x + w, y + 0.5);
    ctx.stroke();

    const m = stationStripMetrics(L);
    const list = this._list();
    const contentW = m.padX * 2 + (list.length ? list.length * m.pitch - m.gap : 0);
    L.strip = { x, w, y, h, ...m, maxScroll: Math.max(0, contentW - w) };
    this.scroll = Math.max(0, Math.min(L.strip.maxScroll, this.scroll));

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    for (let i = 0; i < list.length; i++) {
      const ix = x + m.padX - this.scroll + i * m.pitch;
      if (ix + m.iconW < x || ix > x + w) continue;
      const on = i === this.picked;
      drawStationPortraitSlot(
        ctx,
        ix,
        y + m.padY,
        m.iconW,
        m.iconH,
        portraitFor(list[i].id),
        on,
        amber,
      );
      drawText(
        ctx,
        String(list[i].name || '').toUpperCase(),
        ix + m.iconW / 2,
        y + m.padY + m.iconH + 2,
        {
          scale: 1,
          color: on ? P.labelActive : P.label,
          align: 'center',
          baseline: 'top',
          tracking: 1,
        },
      );
    }
    ctx.restore();
  }

  // ── input ────────────────────────────────────────────────────────────────
  pointerDown(bx, by) {
    const L = this._L;
    if (!L) return false;
    if (L.strip && by >= L.strip.y) {
      this._drag = { x: bx, s: this.scroll, moved: 0 };
      return true;
    }
    for (const b of L.picks || []) {
      if (bx >= b.x && bx <= b.x + b.w && by >= b.y && by <= b.y + b.h) {
        if (b.kind === 'design') this.design = b.i;
        else this.paint = b.i;
        this.applyShip();
        return true;
      }
    }
    const a = L.action;
    if (a && bx >= a.x && bx <= a.x + a.w && by >= a.y && by <= a.y + a.h) {
      if (a.aboard) this.dismiss(a.id);
      else this.hire(a.id);
      return true;
    }
    for (const b of L.bays || []) {
      if (bx >= b.x && bx <= b.x + b.w && by >= b.y && by <= b.y + b.h) {
        this.sel = b.id;
        this.picked = 0;
        this.scroll = 0;
        return true;
      }
    }
    return false;
  }
  pointerMove(bx) {
    if (!this._drag) return;
    this._drag.moved = Math.max(this._drag.moved, Math.abs(bx - this._drag.x));
    this.scroll = this._drag.s - (bx - this._drag.x);
  }
  pointerUp(bx) {
    const L = this._L;
    if (this._drag && this._drag.moved < 5 && L && L.strip) {
      const i = Math.floor((bx - L.strip.x - L.strip.padX + this.scroll) / L.strip.pitch);
      if (i >= 0 && i < this._list().length) this.picked = i;
    }
    this._drag = null;
  }

  // ── roster moves ─────────────────────────────────────────────────────────
  /** Can the hold cover this hire? */
  canAfford(sf) {
    return this.glint >= hireFee(sf);
  }

  hire(id) {
    const i = this.pool.findIndex((s) => s.id === id);
    if (i < 0) return false;
    const sf = this.pool[i];
    // ALL OR NOTHING. spendStack refuses a short purse outright, so there is no
    // path where the fee is taken and the hire does not happen.
    if (!spendStack(this.purse, 'glint', hireFee(sf))) return false;
    this.pool.splice(i, 1);
    // STAMP THE PAY CLOCK. wages.js says lastPaidAt is run state set by the
    // caller, and this is that caller. Left null, systemsSincePaid() counts from
    // ZERO -- so a recruit hired at system 40 arrives owed 40 systems of back pay
    // and is billed on the very next jump regardless of their payEvery. The
    // signing fee is the first payment; the clock starts now.
    sf.lastPaidAt = this.game && this.game.progress ? this.game.progress.systemsVisited || 0 : 0;
    recruit(this.roster, sf);
    this._books().taken.push(sf.id); // this station remembers who left with you
    this.picked = Math.min(this.picked, Math.max(0, this.pool.length - 1));
    return true;
  }
  /**
   * Dismissal returns them to the station's books. Deliberately NOT how quitting
   * works: unpaid crew disappear with no record (wages.js). Being let go at a
   * station is a different act from walking out.
   */
  dismiss(id) {
    const i = this.roster.starfarers.findIndex((s) => s.id === id);
    if (i < 0) return false;
    const sf = this.roster.starfarers[i];
    this.roster.starfarers.splice(i, 1);
    if (this.roster.activeId === id)
      this.roster.activeId = this.roster.starfarers.length ? this.roster.starfarers[0].id : null;
    this.pool.push(sf);
    // and this station remembers who you left behind. A record, not an id: they
    // may have been hired somewhere else entirely, so the station cannot
    // reconstruct them from its own seed.
    const b = this._books();
    b.left.push(sf);
    const t = b.taken.indexOf(sf.id);
    if (t >= 0) b.taken.splice(t, 1); // re-hireable here again
    this.picked = Math.min(this.picked, Math.max(0, this.roster.starfarers.length - 1));
    return true;
  }

  /**
   * This station's ledger, on the game state so it outlives the panel.
   * Stores only the DELTA against the seeded pool -- who was taken, who was left
   * -- rather than the whole roster. The pool itself still regenerates for free,
   * so a station you have never touched costs nothing to remember.
   */
  _books() {
    const host = this.game || this;
    if (!host.stations) host.stations = {};
    const k = String(this._stationId);
    if (!host.stations[k]) host.stations[k] = { taken: [], left: [] };
    return host.stations[k];
  }
}

/** A station's books, deterministic from its id. */
function buildPool(stationId) {
  let h = 2166136261;
  const key = String(stationId);
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const base = h >>> 0;
  const out = [];
  const n = 7 + (base % 6); // 7..12 on the books
  for (let i = 0; i < n; i++) out.push(generate((base + i * 37) >>> 0));
  return out;
}

// Portraits are supplied by the host (the baked amber set lives in the app
// bundle, not here). Null until wired, and the slot painter already handles a
// missing image by drawing the empty recess, so an unwired host degrades to
// frames rather than throwing.
let _portraits = null;
export function setStationPortraits(list) {
  _portraits = list && list.length ? list : null;
}
function portraitFor(id) {
  if (!_portraits) return null;
  let h = 2166136261;
  const key = String(id);
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return _portraits[(h >>> 0) % _portraits.length];
}
