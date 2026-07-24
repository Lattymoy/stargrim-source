// ── THE CAVERN'S BODIES ──────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 7. The roster's rendering, moved verbatim from the
// walk view: the locked telegraphs (a fixed shape with a fill racing to meet it), and the
// bodies themselves -- voxlight billboards from the baked atlas, with kind-tinted slabs as
// the fallback until it loads and for the kinds that have no body yet.
//
// The atlas moves with the drawing, because it exists for nothing else. Its search paths are
// passed in rather than baked: the prototype looks beside itself, and a scene will look
// wherever it is served from.
//
// Covered by the oracle's FOES frame -- one of each kind spawned into a frozen world -- which
// is judged against the terrain frame as a control: the pixels that differ between them ARE
// the bodies. If this stops drawing, that count collapses.
import { PIX } from './cavernTerrain.js';
import { PLAYER_HEIGHT_U } from './cavernPlayer.js';
import { buildFigure } from '../ui/figure.js';
import { renderRoverSprite } from '../morph/rover.js';
import { foePalette, foePose } from './foeFigures.js';

export const SPRITES = { manifest: null, img: {}, ready: false };

// One standing-body scale for the cavern roster. 33u is the measured match to the
// player's rendered figure; enemy identity comes from silhouette, not arbitrary size inflation.
export const FOE_HEIGHT_U = PLAYER_HEIGHT_U;

// the figure blit, matching the player's exactly -- same buffer, same scale, same anchor, so
// a foe and the player standing side by side are drawn by one set of numbers
const BUF_W = 64,
  BUF_H = 64,
  FIG_SCALE = 20 / 16,
  FIG_ANCHOR = Math.round(64 * 0.92);
// THE STRIDE IS TIED TO THE GROUND, not to a clock.
//
// This was a flat 5.4 rad/s -- the surface's FOOT_GAIT_RATE copied WITHOUT the gaitScale and
// (1 + 1.5 * run) terms that make the player's cadence track its own speed. Measured against
// the bodies it stands next to, that put a foe at 7.78 world units per gait radian where the
// cavern player is 3.77 and the surface player 2.37: two to three times the ground per stride,
// which is a glide, not a walk. Exactly the failure the cavern speed raise was careful to
// avoid on the player the same day.
//
// So the phase advances on DISTANCE COVERED rather than on time, which is what stops a foot
// skating at any speed -- 42 u/s husk, 36 u/s slammer, or whatever a later archetype moves at.
// U_PER_RAD is the player's own figure, so the two bodies answer to one law.
const FOE_U_PER_RAD = 3.77;

// The atlas + manifest come from project-final tools/stargrim-spritebake.mjs, committed
// under public/foes/. Loaded once; slabs remain the fallback until it lands (and for
// slammer/lancer, which have no voxlight body yet -- Mac's pick pending). The search paths
// are the caller's: the prototype looks beside itself, a scene looks where it is served.
export async function loadFoeAtlas(bases) {
  for (const base of bases) {
    try {
      const r = await fetch(base + '/stargrim-sprites.json');
      if (!r.ok) continue;
      SPRITES.manifest = await r.json();
      const roles = Object.keys(SPRITES.manifest.factions);
      await Promise.all(
        roles.map(
          (role) =>
            new Promise((res, rej) => {
              const im = new Image();
              im.onload = () => {
                SPRITES.img[role] = im;
                res();
              };
              im.onerror = rej;
              im.src = base + '/' + SPRITES.manifest.factions[role].atlas;
            }),
        ),
      );
      SPRITES.ready = true;
      return;
    } catch {
      /* try the next base */
    }
  }
  console.warn('foe sprites unavailable -- slabs stay');
}

// NOTE: `foeAnim` -- the stargrim-state -> voxlight-action table that drove the billboards --
// was removed here on 2026-07-23 when the bodies became figures. Nothing consulted it any
// more, and a dead mapper sitting in the live renderer is the kind of thing the Dead Code
// Ledger exists to stop. Its SEMANTICS were not lost: `foePose` in foeFigures.js is its direct
// descendant, state for state and ramp for ramp, resolved onto pose layers instead of atlas
// rows. `SPRITES` and `loadFoeAtlas` above are left whole and exported -- the baked atlases are
// still committed under public/foes/, so re-wiring the billboard path is one call, not a redo.

export function createFoeRender({ field, view }) {
  // render-owned, keyed off the live foe: never written back onto the sim object
  const gait = new WeakMap();
  const bufs = new Map(); // one buffer + palette per KIND, not per body
  // ONE FOE'S BODY. Split out of draw() by [[Cavern Prop Arc]] S2d so a
  // depth pass can interleave bodies with the rock they walk among. draw()
  // still runs the whole roster in the order it always did.
  function drawFoeBody(vctx, f) {
    if (f.phased) return; // the flicker mid-cycle: untouchable, and undrawn
    // gait phase is RENDER state and is kept off the foe. The update/render boundary
    // holds here as it does on the surface: render reads the sim, never writes it, so
    // a phase written onto f would be exactly the leak that audit exists to catch.
    let g = gait.get(f);
    if (!g) gait.set(f, (g = { phase: 0, last: R.t }));
    const dtG = Math.max(0, R.t - g.last);
    g.last = R.t;
    // distance actually covered since the last frame, from the body's own position: the
    // sim owns movement and this only measures it, so a foe rooted by its attack state
    // stops its feet for free, without the render needing to know which states root.
    const dx = f.x - (g.px ?? f.x),
      dy = f.y - (g.py ?? f.y);
    g.px = f.x;
    g.py = f.y;
    const dist = Math.hypot(dx, dy);
    // a teleporting body (the flicker's materialize) must not spin its legs across the gap
    const stepped = dtG > 0 && dist < 40 * dtG + 1 ? dist : 0;
    g.phase += stepped / FOE_U_PER_RAD;

    let buf = bufs.get(f.kind);
    if (!buf) {
      const c = document.createElement('canvas');
      c.width = BUF_W;
      c.height = BUF_H;
      bufs.set(f.kind, (buf = { c, pal: foePalette(f.kind) }));
    }
    const faces = buildFigure(buf.pal, { ...foePose(f, R.t), phase: g.phase });
    const bc = buf.c.getContext('2d');
    bc.clearRect(0, 0, BUF_W, BUF_H);
    renderRoverSprite(buf.c, faces, buf.pal, {
      // buildFigure's authored forward is a quarter-turn off world travel -- the same
      // correction the player render and the surface's renderFigure both make.
      heading: (f.heading ?? 0) - Math.PI / 2,
      scale: FIG_SCALE,
      sun: 55,
      bands: 4,
      anchorY: FIG_ANCHOR,
    });

    // f.z is the husk's pounce arc: the body leaves the ground, so the sprite rises
    // while its shadow stays on the floor it will land on.
    const gz = field.hfAt(f.x, f.y) + (f.z || 0);
    const fx = view.projX(f.x) | 0,
      fy = view.projY(f.y, gz) | 0;
    const alpha = f.dead ? Math.max(0, f.fade / 0.4) : 1;

    // the contact shadow, on the GROUND rather than under an airborne body
    const shy = view.projY(f.y, field.hfAt(f.x, f.y)) | 0;
    vctx.save();
    vctx.globalAlpha = alpha;
    vctx.fillStyle = 'rgba(0,0,0,0.4)';
    vctx.beginPath();
    vctx.ellipse(
      Math.floor(fx / PIX) * PIX,
      Math.floor(shy / PIX) * PIX,
      4.6 * PIX * 0.5,
      2.0 * PIX * 0.5,
      0,
      0,
      Math.PI * 2,
    );
    vctx.fill();
    vctx.imageSmoothingEnabled = false;
    if (f.hitT > 0) vctx.filter = 'brightness(2.6) saturate(0.4)'; // the flinch flash
    vctx.drawImage(
      buf.c,
      Math.floor((fx - (BUF_W * PIX) / 2) / PIX) * PIX,
      Math.floor((fy - FIG_ANCHOR * PIX) / PIX) * PIX,
      BUF_W * PIX,
      BUF_H * PIX,
    );
    vctx.restore();
  }

  const R = {
    foes: [],
    shots: [], // live projectiles (ravager volleys) -- they ride with the bodies that fire them
    t: 0,
    drawGround(vctx) {
      // the locked telegraphs: a fixed shape + a growing fill racing to meet it
      for (const f of R.foes) {
        if (!f.tele) continue;
        const T = f.tele,
          fill = 1 - T.t / T.total;
        if (T.kind === 'lane') {
          // the locked lane: full strip faint, the fill running down its length
          const px = -T.dy,
            py = T.dx,
            hw = T.w / 2;
          const strip = (len, style, fillIt) => {
            const pts = [
              [T.x + px * hw, T.y + py * hw],
              [T.x - px * hw, T.y - py * hw],
              [T.x - px * hw + T.dx * len, T.y - py * hw + T.dy * len],
              [T.x + px * hw + T.dx * len, T.y + py * hw + T.dy * len],
            ];
            vctx.beginPath();
            pts.forEach((q, i) => {
              const sx = view.projX(q[0]),
                sy = view.projY(q[1], field.hfAt(q[0], q[1]));
              i ? vctx.lineTo(sx, sy) : vctx.moveTo(sx, sy);
            });
            vctx.closePath();
            if (fillIt) {
              vctx.fillStyle = style;
              vctx.fill();
            } else {
              vctx.strokeStyle = style;
              vctx.lineWidth = 1;
              vctx.stroke();
            }
          };
          strip(T.len, 'rgba(190, 120, 255, 0.75)', false);
          strip(T.len * fill, 'rgba(190, 120, 255, 0.3)', true);
          continue;
        }
        const ring = [],
          inner = [];
        for (let a = 0; a < 18; a++) {
          const th = (a / 18) * Math.PI * 2;
          const wx = T.x + Math.cos(th) * T.r,
            wy = T.y + Math.sin(th) * T.r;
          ring.push([view.projX(wx), view.projY(wy, field.hfAt(wx, wy))]);
          const wx2 = T.x + Math.cos(th) * T.r * fill,
            wy2 = T.y + Math.sin(th) * T.r * fill;
          inner.push([view.projX(wx2), view.projY(wy2, field.hfAt(wx2, wy2))]);
        }
        vctx.strokeStyle = 'rgba(255, 80, 60, 0.9)';
        vctx.lineWidth = 1;
        vctx.beginPath();
        ring.forEach((q, i) => (i ? vctx.lineTo(q[0], q[1]) : vctx.moveTo(q[0], q[1])));
        vctx.closePath();
        vctx.stroke();
        vctx.fillStyle = 'rgba(255, 80, 60, 0.28)';
        vctx.beginPath();
        inner.forEach((q, i) => (i ? vctx.lineTo(q[0], q[1]) : vctx.moveTo(q[0], q[1])));
        vctx.closePath();
        vctx.fill();
      }
      // the idol's fired beam: a bright afterglow down the whole strip
      for (const f of R.foes) {
        if (!f.beam) continue;
        const B = f.beam,
          px = -B.dy,
          py = B.dx,
          hw = B.w / 2;
        const a = Math.max(0, B.t / 0.12);
        const pts = [
          [B.x + px * hw, B.y + py * hw],
          [B.x - px * hw, B.y - py * hw],
          [B.x - px * hw + B.dx * B.len, B.y - py * hw + B.dy * B.len],
          [B.x + px * hw + B.dx * B.len, B.y + py * hw + B.dy * B.len],
        ];
        vctx.beginPath();
        pts.forEach((q, i) => {
          const sx = view.projX(q[0]),
            sy = view.projY(q[1], field.hfAt(q[0], q[1]));
          i ? vctx.lineTo(sx, sy) : vctx.moveTo(sx, sy);
        });
        vctx.closePath();
        vctx.fillStyle = 'rgba(255, 250, 200, ' + a * 0.85 + ')';
        vctx.fill();
      }
      // ── THE BODIES ARE THE NPC FIGURE ────────────────────────────────────────────
      // Was: baked voxlight billboards, with kind-tinted slabs standing in for the two
      // archetypes whose bake never came. Now every kind is buildFigure -- the same
      // character the player is, the same renderRoverSprite path, real geometry turned to
      // its heading instead of an atlas row picked from eight. foeFigures.js owns the
      // palette, the silhouette and the pose; foes.js still owns every timing above.
    },

    /**
     * Every foe body as a depth-sortable job, keyed on world y.
     * THE JOB CONTRACT IS SHARED: { y, kind, draw } -- the same shape
     * cavernFormationRender.jobs() returns, so the scene's merged painter
     * list is one type rather than a union it has to cast around.
     */
    jobs() {
      return R.foes
        .filter((f) => !f.phased)
        .map((f) => ({ y: f.y, kind: f.kind, draw: (v) => drawFoeBody(v, f) }));
    },

    drawShots(vctx) {
      // the volleys: bright rounds riding their lanes
      vctx.fillStyle = 'rgba(240, 200, 255, 1)';
      for (const s of R.shots) {
        const sx = Math.floor(view.projX(s.x) / PIX) * PIX,
          sy = Math.floor(view.projY(s.y, field.hfAt(s.x, s.y) + 4) / PIX) * PIX;
        vctx.fillRect(sx - 1, sy - 1, 2, 2);
      }
    },

    // the whole roster, in the order it always drew
    draw(vctx) {
      R.drawGround(vctx);
      for (const f of R.foes) if (!f.phased) drawFoeBody(vctx, f);
      R.drawShots(vctx);
    },
  };
  return R;
}
