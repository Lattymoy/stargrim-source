// ── EXTRACTOR RIG: the baked machine, its fallback, and the wave countdown ──
// Extraction arc, slice 3 (2026-07-22): lifted from surfaceWorld.js, moved
// bodies byte-identical (the slice diff proves it; sanctioned deltas are the
// three wrapper declarations and export keywords). The machine's LOGIC -- the
// state walk, wave commits, deposit maths, the countdown TIMINGS the update
// loop also reads -- stays in surfaceWorld; this module owns pixels: the
// atlas, its cell math, the countdown text, the tick rings, and the
// sprite-or-primitive draw chain.
//
// THE SEAM (doctrine as of slice 2):
//   - direct imports: drawText, the feature flag
//   - initExtractorRig(deps): bind-once -- w2sG, cdDigit + CD_LABEL (shared
//     display math that the logic ticks also read, so it stays over there)
//   - syncExtractorView(v): the per-frame view + logic state this reads
//     (extractor, cdRing, depositNode ride the ONE head push with the view)
import { drawText } from '../ui/pixelText.js';
import { RENDER_FEATURES } from './renderFeatures.js';

// bind-once seam (set by surfaceWorld at boot)
let w2sG, cdDigit, CD_LABEL, CD_TICK;
// live-sync seam (the head push, once per frame)
let gctx,
  ZV = 1.25,
  T_CT = 1,
  T_HS = 0,
  gasGiantMode = false,
  extractor = null,
  cdRing = -1,
  nowT = 0,
  depositNode = null;

export function initExtractorRig(deps) {
  ({ w2sG, cdDigit, CD_LABEL, CD_TICK } = deps);
}
export function syncExtractorView(v) {
  if ('gctx' in v) gctx = v.gctx;
  if ('ZV' in v) ZV = v.ZV;
  if ('T_CT' in v) T_CT = v.T_CT;
  if ('T_HS' in v) T_HS = v.T_HS;
  if ('gasGiantMode' in v) gasGiantMode = v.gasGiantMode;
  if ('extractor' in v) extractor = v.extractor;
  if ('cdRing' in v) cdRing = v.cdRing;
  if ('nowT' in v) nowT = v.nowT;
  if ('depositNode' in v) depositNode = v.depositNode;
}

// ── THE BAKED EXTRACTOR ────────────────────────────────────────────────────
// The machine ships as a pre-rendered atlas (tools/extractor-spritebake.mjs), so
// the runtime does nothing but drawImage -- no voxel maths in the browser. The
// canvas-primitive version stays as the FALLBACK: on a cold load, or if the atlas
// is missing, the extractor must still be visible rather than absent.
const EXA = { img: null, m: null, ready: false, tried: false };

export function loadExtractorAtlas() {
  if (EXA.tried || typeof window === 'undefined') return;
  EXA.tried = true;
  const bases = ['./foes', '/foes', '../public/foes'];
  (async () => {
    for (const base of bases) {
      try {
        const r = await fetch(base + '/stargrim-sprites.json');
        if (!r.ok) continue;
        const man = await r.json();
        const f = man.factions && man.factions.extractor;
        if (!f) continue;
        await new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => {
            EXA.img = im;
            res();
          };
          im.onerror = rej;
          im.src = base + '/' + f.atlas;
        });
        EXA.m = f;
        EXA.ready = true;
        return;
      } catch {
        /* try the next base */
      }
    }
  })();
}

/**
 * The atlas cell for the machine's current state. Loops ride the wall clock;
 * one-shots ride progress through the state, so a descent that takes 1.6s plays
 * its reach frames across exactly that.
 */
function extractorCell(E) {
  const A = EXA.m && EXA.m.actions;
  if (!A) return null;
  let name = 'idle',
    u = 0;
  if (E.state === 'falling') {
    // folded most of the way down, reaching for the last third
    const k = Math.min(1, E.t / 1.6);
    if (k < 0.62) {
      name = 'descend';
      u = 0;
    } else {
      name = 'reach';
      u = (k - 0.62) / 0.38;
    }
  } else if (E.state === 'rising') {
    // the code calls this 'rising'; the prototype called it 'launching' and I
    // reached for the prototype's word, so the launch animation would never have
    // played. The gate caught it.
    name = 'launch';
    u = Math.min(1, E.t / 1.4);
  } else if (E.hp <= 20) {
    name = 'dying';
    u = (nowT / 700) % 1;
  } else if (E.hp < 100) {
    name = 'hurt';
    u = 1 - Math.max(0, (E.hp - 20) / 80); // deeper into the action as it is chewed
  } else if (E.state === 'fighting' || E.state === 'between') {
    name = 'work';
    u = (nowT / 1100) % 1; // the mast stroke, on the wall clock
  }
  const frames = A[name] || A.idle;
  if (!frames || !frames.length) return null;
  const fi = Math.max(0, Math.min(frames.length - 1, Math.floor(u * frames.length)));
  return frames[fi];
}

// What a wave walks toward. The extractor once it is DOWN (falling does not
// count -- nothing to defend until it lands), otherwise the player.

export function drawExtractorCountdown() {
  if (RENDER_FEATURES.extractor && extractor && extractor.state === 'countdown' && !gasGiantMode) {
    const E = extractor;
    const [cx0, cy0] = w2sG(E.x, E.y);
    const cy0h = cy0 - 46 * T_HS * ZV;
    const t = E.cd;
    gctx.save();
    gctx.textAlign = 'center';
    if (t < CD_LABEL) {
      const k = Math.min(1, t / 0.2);
      const flick = t < 0.12 ? (Math.random() > 0.3 ? 1 : 0.35) : 1;
      gctx.globalAlpha = k * flick * 0.9;
      drawText(gctx, `WAVE ${E.wave} INBOUND`, cx0, cy0h, {
        scale: Math.max(1, Math.round(ZV)),
        color: 'rgba(247,179,77,1)',
        align: 'center',
        baseline: 'bottom',
        tracking: 2,
      });
    } else {
      const d = cdDigit(t);
      if (d >= 1) {
        const local = ((t - CD_LABEL) % CD_TICK) / CD_TICK;
        const pop = 1 + 0.26 * Math.exp(-local * 6) * Math.cos(local * 11); // pulseDepth / pulseRate
        const fade = local < 0.85 ? 1 : 1 - (local - 0.85) / 0.15;
        gctx.globalAlpha = 0.85;
        drawText(gctx, `WAVE ${E.wave} / ${E.waves}`, cx0, cy0h - 12 * ZV, {
          scale: Math.max(1, Math.round(ZV)),
          color: 'rgba(247,179,77,0.85)',
          align: 'center',
          baseline: 'bottom',
          tracking: 2,
        });
        gctx.globalAlpha = 0.9 * fade;
        drawText(gctx, String(d), cx0, cy0h, {
          scale: Math.max(2, Math.round(ZV * 3.4 * pop)),
          color: 'rgba(255,214,150,1)',
          align: 'center',
          baseline: 'bottom',
          tracking: 0,
        });
      }
    }
    gctx.globalAlpha = 1;
    gctx.restore();
  }
}

export function drawExtractorRing() {
  // each tick's ring reaches further; the third lands on the boundary
  if (RENDER_FEATURES.extractor && extractor && cdRing >= 0 && cdRing < 0.9 && !gasGiantMode) {
    const E = extractor;
    const [rx0, ry0] = w2sG(E.x, E.y);
    const k = cdRing / 0.9;
    const step = 3 - cdDigit(E.cd || 0);
    const reach = (depositNode ? depositNode.radius : 150) * ZV * (0.45 + 0.28 * Math.max(0, step));
    const rad = 10 * ZV + reach * k;
    gctx.save();
    gctx.globalCompositeOperation = 'lighter';
    gctx.globalAlpha = (1 - k) * 0.5;
    gctx.strokeStyle = 'rgba(247,179,77,1)';
    gctx.lineWidth = 3;
    gctx.beginPath();
    gctx.ellipse(rx0, ry0, rad, rad * T_CT, 0, 0, 6.283);
    gctx.stroke();
    gctx.restore();
  }
}

export function drawExtractorSprite() {
  // ── THE EXTRACTOR ──────────────────────────────────────────────────────────
  //    Built from the VESSEL's own material ramps, so it reads as the same
  //    industry as the mothership: the chassis is grey steel and amber is a
  //    LIGHTING colour on it, never paint. Three legs, not four -- three reads as
  //    landed, four reads as furniture. See [[Extraction Visual Design]].
  if (RENDER_FEATURES.extractor && extractor && !gasGiantMode && EXA.ready) {
    // ── BAKED SPRITE PATH ──
    // 8 yaws; the heading is the machine's facing relative to the camera, which
    // for a fixed-yaw surface camera is just its head angle.
    const E = extractor;
    const cell = extractorCell(E);
    if (cell) {
      const [ebx, eby] = w2sG(E.x, E.y);
      const lift = 150 * T_HS * ZV * E.z;
      // the machine's FIXED facing, chosen once at placement. It does not rotate.
      const yawI = ((Math.round((E.bodyYaw || 0) / (Math.PI / 4)) % 8) + 8) % 8;
      const c = cell[yawI] || cell[0];
      // worldHeight maps model units to world units, so the machine is the size it
      // was authored at rather than a pixel guess
      const sc =
        ((EXA.m.worldHeight || 44) * T_HS * ZV) / (EXA.m.cellH - 2 * (EXA.m.originY || 0) || c.h);
      const dw = c.w * Math.max(0.5, sc * 0.55);
      const dh = c.h * Math.max(0.5, sc * 0.55);
      const ox = (EXA.m.originX || c.w / 2) / c.w;
      const oy = (EXA.m.originY || c.h) / c.h;
      gctx.drawImage(EXA.img, c.x, c.y, c.w, c.h, ebx - dw * ox, eby - lift - dh * oy, dw, dh);
      // the ground shadow is NOT baked -- it belongs to the terrain, not the model
      gctx.fillStyle = `rgba(0,0,0,${(0.45 * (1 - E.z * 0.55)).toFixed(2)})`;
      gctx.globalCompositeOperation = 'multiply';
      gctx.beginPath();
      gctx.ellipse(ebx, eby, dw * 0.3 * (1 - E.z * 0.5), dw * 0.12 * (1 - E.z * 0.5), 0, 0, 6.283);
      gctx.fill();
      gctx.globalCompositeOperation = 'source-over';
    }
  } else if (RENDER_FEATURES.extractor && extractor && !gasGiantMode) {
    // ── FALLBACK: the canvas-primitive machine, drawn when the atlas has not
    //    loaded. Absent is worse than plain, and a cold load must still show it.
    const E = extractor;
    const [ebx, eby] = w2sG(E.x, E.y);
    const U = 5.5 * ZV; // one machine unit, in screen px at this zoom
    const lift = 150 * T_HS * ZV * E.z;
    const ey = eby - lift;
    const hp = Math.max(0, E.hp / 100);
    const dying = hp < 0.2;

    // ground shadow — this is what sells altitude; without it the thing is a
    // sprite sliding down the screen
    gctx.fillStyle = `rgba(0,0,0,${(0.45 * (1 - E.z * 0.55)).toFixed(2)})`;
    gctx.beginPath();
    gctx.ellipse(
      ebx,
      eby,
      U * 3.4 * (1 - E.z * 0.5),
      U * 1.35 * (1 - E.z * 0.5) * T_CT,
      0,
      0,
      6.283,
    );
    gctx.fill();

    // retro burn — the fall visibly BREAKS partway down rather than easing all
    // the way in, so the descent has a beat in it
    if (E.state === 'falling' && E.t > 0.55) {
      const bk = Math.min(1, (E.t - 0.55) / 0.4);
      const bg = gctx.createRadialGradient(ebx, ey + U * 1.2, 0, ebx, ey + U * 1.2, U * 3.4);
      bg.addColorStop(0, `rgba(255,214,150,${(0.85 * (1 - bk * 0.45)).toFixed(2)})`);
      bg.addColorStop(1, 'rgba(247,179,77,0)');
      gctx.fillStyle = bg;
      gctx.beginPath();
      gctx.arc(ebx, ey + U * 1.2, U * 3.4, 0, 6.283);
      gctx.fill();
    }

    // LEGS — folded in flight, reaching on approach, planted once down
    const reach = E.z > 0.01 ? Math.max(0, 1 - E.z / 0.35) : 1;
    gctx.strokeStyle = '#46484e';
    gctx.lineWidth = Math.max(1.5, U * 0.32);
    gctx.lineCap = 'round';
    for (const a of [-2.36, -0.79, 1.57]) {
      const fx = ebx + Math.cos(a) * U * 2.6 * reach;
      const fy = ey + U * 1.4 + Math.sin(a) * U * 1.0 * reach * T_CT;
      gctx.beginPath();
      gctx.moveTo(ebx + Math.cos(a) * U * 0.8, ey + U * 0.85);
      gctx.lineTo(fx, fy);
      gctx.stroke();
    }

    // BODY — a low hexagon, wider than tall, with a lit top facet
    const hw = U * 2.0,
      hh = U * 0.9;
    gctx.beginPath();
    gctx.moveTo(ebx - hw, ey);
    gctx.lineTo(ebx - hw * 0.55, ey - hh);
    gctx.lineTo(ebx + hw * 0.55, ey - hh);
    gctx.lineTo(ebx + hw, ey);
    gctx.lineTo(ebx + hw * 0.55, ey + hh);
    gctx.lineTo(ebx - hw * 0.55, ey + hh);
    gctx.closePath();
    gctx.fillStyle = '#2c2d32';
    gctx.fill();
    gctx.strokeStyle = '#0c0c0f';
    gctx.lineWidth = 1;
    gctx.stroke();
    gctx.beginPath();
    gctx.moveTo(ebx - hw * 0.55, ey - hh);
    gctx.lineTo(ebx + hw * 0.55, ey - hh);
    gctx.lineTo(ebx + hw, ey);
    gctx.lineTo(ebx - hw, ey);
    gctx.closePath();
    gctx.fillStyle = '#696c72';
    gctx.fill();

    // WAIST BAND = the health bar, in four HARD steps. Steps read at distance;
    // a smooth gradient does not.
    if (E.state !== 'falling') {
      const step = Math.max(0, Math.ceil(hp * 4) - 1);
      const band = ['#e05a5a', '#e08a4a', '#e0b44a', '#f7b34d'][step];
      const gutter = hp < 0.4 && Math.sin(nowT / 70) > 0.2 ? 0.35 : 1;
      gctx.globalAlpha = gutter;
      gctx.fillStyle = band;
      gctx.fillRect(ebx - hw * 0.9, ey - U * 0.1, hw * 1.8 * hp, Math.max(1.5, U * 0.24));
      gctx.globalAlpha = 1;
    }

    // MAST — offset so the silhouette reads engineered, pistoning while it works.
    // GATED ON 'falling', not on a state name. It used to test `=== 'latched'`, which
    // nothing assigns -- the descent hands straight to the first wave -- so the mast
    // never moved and the machine read as inert the whole time it was working. The
    // health band directly above asks the same question the same way.
    const mx = ebx + U * 0.5;
    const piston = E.state !== 'falling' ? Math.sin(nowT / 175) * U * 0.16 : 0;
    gctx.strokeStyle = '#46484e';
    gctx.lineWidth = Math.max(1.5, U * 0.28);
    gctx.beginPath();
    gctx.moveTo(mx, ey - hh);
    gctx.lineTo(mx, ey - hh - U * 1.5 + piston);
    gctx.stroke();

    // HEAD — a flat wedge that hangs when the machine is dying. One animated
    // detail, and it does more for aliveness than any amount of surface texture.
    const hy = ey - hh - U * 1.6 + piston;
    gctx.save();
    gctx.translate(mx, hy);
    gctx.rotate(dying ? 1.2 : -0.35);
    gctx.fillStyle = '#696c72';
    gctx.beginPath();
    gctx.moveTo(U * 1.05, 0);
    gctx.lineTo(-U * 0.35, -U * 0.42);
    gctx.lineTo(-U * 0.35, U * 0.42);
    gctx.closePath();
    gctx.fill();
    gctx.fillStyle = dying ? '#7a4a2a' : 'rgba(247,179,77,0.95)';
    gctx.beginPath();
    gctx.arc(U * 0.7, 0, Math.max(1, U * 0.17), 0, 6.283);
    gctx.fill();
    gctx.restore();
  }
}
