// ── THE CAVERN'S BODIES ──────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 7. The roster's rendering, moved verbatim from the
// walk view: the locked telegraphs (a fixed shape with a fill racing to meet it), and the
// bodies themselves -- voxlight billboards from the baked atlas, with kind-tinted slabs as
// the fallback until it loads and for the kinds that have no body yet.
//
// The active atlas loader is canonical and base-aware: one in-flight request, one validated
// image per rendered role, and retry after a transient failure. Slabs remain the fail-closed
// fallback until every required role is usable.
//
// Covered by the oracle's FOES frame -- one of each kind spawned into a frozen world -- which
// is judged against the terrain frame as a control: the pixels that differ between them ARE
// the bodies. If this stops drawing, that count collapses.
import {
  OMNI_YAWS,
  cellForOmniManifestFrame,
  publicAssetUrl,
  validateOmniManifest,
  validateOmniRuntimeFaction,
  wrapOmniYaw,
} from '../render/omniSpriteBake.js';
import { PIX, ZV, T_HS } from './cavernTerrain.js';

export const SPRITES = { manifest: null, img: {}, ready: false };

// a standing body's height in stargrim units. 33 = the measured player match (playerPx 29);
// Mac tuned upward from there -- the foes loom over the human.
export const FOE_HEIGHT_U = 42;

const FOE_ACTIONS = Object.freeze({
  husk: Object.freeze(['idle', 'walk', 'leap', 'death']),
  ravager: Object.freeze(['idle', 'aim', 'death']),
  idol: Object.freeze(['idle', 'charge', 'death']),
  flicker: Object.freeze(['idle', 'blink', 'death']),
});
let foeAtlasLoad = null;

function defaultFoeBases() {
  if (typeof window === 'undefined') return [];
  const viteBase = import.meta.env?.BASE_URL || '/';
  return [publicAssetUrl('foes/', viteBase, window.location.origin)];
}

function assetAt(base, file) {
  const documentBase = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/';
  const root = new URL(String(base).endsWith('/') ? String(base) : `${base}/`, documentBase);
  return new URL(file, root).href;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

// The atlas + manifest come from project-final tools/stargrim-spritebake.mjs, committed
// under public/foes/. A successful load is retained across cavern entries. Concurrent entries
// share the same promise; a failed attempt clears it so a later entry may retry.
export async function loadFoeAtlas(bases = null) {
  if (SPRITES.ready) return true;
  if (foeAtlasLoad) return foeAtlasLoad;

  const candidates = Array.isArray(bases) && bases.length ? bases : defaultFoeBases();
  foeAtlasLoad = (async () => {
    for (const base of candidates) {
      try {
        const response = await fetch(assetAt(base, 'stargrim-sprites.json'));
        if (!response.ok) continue;
        const manifest = await response.json();
        const manifestErrors = validateOmniManifest(manifest);
        if (manifest.angles !== OMNI_YAWS) {
          manifestErrors.push(`foe manifest requires ${OMNI_YAWS} yaws`);
        }
        if (manifestErrors.length) {
          throw new Error(`invalid foe sprite manifest: ${manifestErrors.join('; ')}`);
        }

        const images = {};
        for (const [role, actions] of Object.entries(FOE_ACTIONS)) {
          // spread: FOE_ACTIONS' arrays are readonly and the validator's signature takes a
          // mutable one, which fails typecheck on main for every session
          const requiredActions = [...actions];
          const faction = manifest.factions[role];
          const contractErrors = validateOmniRuntimeFaction(faction, {
            yaws: manifest.angles,
            label: `factions.${role}`,
            requiredActions,
            requireAnchors: true,
            requireLoopTiming: true,
          });
          if (contractErrors.length) {
            throw new Error(`invalid ${role} sprite contract: ${contractErrors.join('; ')}`);
          }

          const image = await loadImage(assetAt(base, faction.atlas));
          const imageErrors = validateOmniRuntimeFaction(faction, {
            yaws: manifest.angles,
            label: `factions.${role}`,
            requiredActions,
            requireAnchors: true,
            requireLoopTiming: true,
            imageSize: {
              width: image.naturalWidth || image.width,
              height: image.naturalHeight || image.height,
            },
          });
          if (imageErrors.length) {
            throw new Error(`invalid ${role} sprite image: ${imageErrors.join('; ')}`);
          }
          images[role] = image;
        }

        SPRITES.manifest = manifest;
        SPRITES.img = images;
        SPRITES.ready = true;
        return true;
      } catch {
        // Try another configured base. No partial manifest/image state is published.
      }
    }
    console.warn('foe sprites unavailable -- slabs stay');
    return false;
  })();

  try {
    return await foeAtlasLoad;
  } finally {
    if (!SPRITES.ready) foeAtlasLoad = null;
  }
}

// stargrim state -> voxlight action + u. Loops run on the wall clock via loopSec;
// one-shots run on time-in-state (stamped below as f._atkT0).
function foeAnim(f, tNow) {
  const t0 = f._atkT0 ?? tNow;
  const tin = tNow - t0;
  const pick = (name, u) => ({ name, u: Math.max(0, Math.min(1, u)) });
  if (f.dead) return pick('death', 1 - Math.max(0, f.fade) / 0.4);
  if (f.kind === 'husk') {
    if (f.atk === 'root') return pick('leap', (tin / 0.25) * 0.3);
    if (f.atk === 'flight') return pick('leap', 0.3 + ((tin - 0) / 0.6) * 0.7);
    if (f.atk === 'recover') return pick('leap', 1);
    return f.path && f.path.length > 1 ? { name: 'walk' } : { name: 'idle' };
  }
  if (f.kind === 'ravager') {
    if (f.atk === 'root') return pick('aim', tin / 1.0);
    if (f.atk === 'volley' || f.atk === 'recover') return pick('aim', 1);
    return { name: 'idle' };
  }
  if (f.kind === 'idol') {
    if (f.atk === 'root') return pick('charge', tin / 1.4);
    if (f.atk === 'recover') return pick('charge', 1);
    return { name: 'idle' };
  }
  if (f.kind === 'flicker') {
    if (f.atk === 'phase') return pick('blink', (tin / 0.5) * 0.5); // dissolve out
    if (f.atk === 'mat') return null; // gone: only the circle shows
    if (f.atk === 'idle' && tin < 0.2) return pick('blink', 0.5 + (tin / 0.2) * 0.5); // re-form
    return { name: 'idle' };
  }
  return null; // slammer / lancer: slabs until Mac picks their bodies
}

export function createFoeRender({ field, view }) {
  const R = {
    foes: [],
    shots: [], // live projectiles (ravager volleys) -- they ride with the bodies that fire them
    t: 0,
    draw(vctx) {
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
      // the R.foes -- kind-tinted slabs (the LOOK is Phase D's job); husks arc + read
      for (const f of R.foes) {
        const anim = SPRITES.ready ? foeAnim(f, R.t) : null;
        if (anim && SPRITES.manifest.factions[f.kind]) {
          const fac = SPRITES.manifest.factions[f.kind];
          const act = fac.actions[anim.name];
          if (act) {
            // frame: loops ride the wall clock; one-shots ride u
            let fi;
            if (act.loop)
              fi = Math.floor(((R.t % act.loopSec) / act.loopSec) * act.frames) % act.frames;
            else fi = Math.min(act.frames - 1, Math.floor((anim.u ?? 0) * act.frames));
            // angle: heading -> the bake's yaw views (calibration offset below)
            const yaws = SPRITES.manifest.angles || OMNI_YAWS;
            const oct = wrapOmniYaw(
              Math.round((-(f.heading ?? 0) + Math.PI / 2) / ((Math.PI * 2) / yaws)),
              yaws,
            );
            const cell = cellForOmniManifestFrame(fac, anim.name, fi, oct, yaws);
            if (cell) {
              // idle ref height -> stargrim scale
              const S = (FOE_HEIGHT_U * T_HS * ZV) / fac.actions.idle.frameH;
              const gz = field.hfAt(f.x, f.y) + (f.kind === 'husk' ? f.z || 0 : 0);
              const gx = view.projX(f.x),
                gy = view.projY(f.y, gz);
              const dw = cell.w * S,
                dh = cell.h * S;
              // grid-coherent: the sprite's placement floors to the PIX grid so bodies
              // step with the ground, never slide against it
              const dx = Math.floor((gx - act.anchorX * S) / PIX) * PIX,
                dy = Math.floor((gy - act.anchorY * S) / PIX) * PIX;
              const alpha = f.dead ? Math.max(0, f.fade / 0.4) : 1;
              vctx.save();
              vctx.globalAlpha = alpha;
              vctx.imageSmoothingEnabled = false;
              if (f.hitT > 0) vctx.filter = 'brightness(2.6) saturate(0.4)'; // the flinch flash
              vctx.drawImage(SPRITES.img[f.kind], cell.x, cell.y, cell.w, cell.h, dx, dy, dw, dh);
              vctx.restore();
              continue;
            }
          }
        }
        if (f.phased) continue; // no sprite path: the flicker mid-cycle stays unseen
        const z = field.hfAt(f.x, f.y) + (f.z || 0);
        const sx = Math.floor(view.projX(f.x) / PIX) * PIX,
          sy = Math.floor(view.projY(f.y, z) / PIX) * PIX;
        const a = f.dead ? Math.max(0, f.fade) : 1;
        let col = 'rgba(235, 120, 90, ' + a + ')'; // slammer
        if (f.kind === 'lancer') col = 'rgba(110, 200, 235, ' + a + ')';
        if (f.kind === 'ravager') {
          col =
            f.atk === 'root'
              ? 'rgba(230, 180, 255, ' + a + ')' // the charge read
              : f.atk === 'recover'
                ? 'rgba(120, 90, 150, ' + a + ')'
                : 'rgba(190, 120, 255, ' + a + ')';
        }
        if (f.kind === 'flicker') {
          col =
            f.atk === 'idle'
              ? 'rgba(140, 245, 225, ' + a + ')' // SOLID: the window, bright + touchable
              : 'rgba(140, 245, 225, ' + a * 0.5 + ')';
        }
        if (f.kind === 'idol') {
          col =
            f.atk === 'root'
              ? 'rgba(255, 245, 170, ' + a + ')' // the long charge read
              : f.atk === 'recover'
                ? 'rgba(140, 130, 80, ' + a + ')' // the anchor punish window
                : 'rgba(230, 210, 110, ' + a + ')';
        }
        if (f.kind === 'husk') {
          col =
            f.atk === 'root'
              ? 'rgba(255, 235, 130, ' + a + ')' // the crouch read
              : f.atk === 'recover'
                ? 'rgba(150, 110, 80, ' + a + ')' // the punish window
                : 'rgba(220, 170, 60, ' + a + ')';
        }
        if (f.hitT > 0) col = 'rgba(255, 255, 255, ' + a + ')'; // flinch flash
        vctx.fillStyle = col;
        const crouch = f.kind === 'husk' && f.atk === 'root' ? 3 : 0;
        vctx.fillRect(sx - 3, sy - 8 + crouch, 6, 8 - crouch);
        vctx.fillStyle = 'rgba(20, 24, 32, ' + a * 0.9 + ')';
        vctx.fillRect(sx - 1, sy - 6 + crouch, 2, 2);
      }
      // the volleys: bright rounds riding their lanes
      vctx.fillStyle = 'rgba(240, 200, 255, 1)';
      for (const s of R.shots) {
        const sx = Math.floor(view.projX(s.x) / PIX) * PIX,
          sy = Math.floor(view.projY(s.y, field.hfAt(s.x, s.y) + 4) / PIX) * PIX;
        vctx.fillRect(sx - 1, sy - 1, 2, 2);
      }
    },
  };
  return R;
}
