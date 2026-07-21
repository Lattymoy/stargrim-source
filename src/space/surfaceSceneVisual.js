// SurfaceScene visual extension: keeps the base scene's input and interaction
// contract intact, then draws the action button's live contextual state over the
// shared HUD body.

import { SurfaceScene as BaseSurfaceScene } from './surfaceScene.js';
import {
  canTakeOff,
  extractorState,
  flightDebug,
  getCombatHud,
  inDepositZone,
  isOnFoot,
} from './surfaceWorld.js';
import {
  isSurfaceGroundCloudOccluded,
  setSurfaceGroundCloudOccluded,
} from './surfaceGroundVisibility.js';
import { SURFACE_HUD_CFG } from '../ui/surfaceHud.js';
import { renderSurfaceActionVisual } from '../ui/surfaceActionVisual.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function cloudCoverActive(resolved) {
  if (!resolved || !resolved.biome || resolved.biome === 'LUNAR') return false;
  const flight = flightDebug();
  if (!flight || flight.morphS <= 0.5 || flight.floor == null) return false;
  // Gas giants have no physical ground objects, but leaving the cloud gate active
  // keeps their permanent atmosphere consistent with ordinary cloud-bearing worlds.
  const altitude = flight.cz - flight.floor;
  const altitudeFade = clamp((altitude - 30) / 40, 0, 1);
  const morphFade = clamp((flight.morphS - 0.5) / 0.4, 0, 1);
  return altitudeFade * morphFade > 0.004;
}

export class SurfaceScene extends BaseSurfaceScene {
  render(ctx, W, H, game) {
    // This flag exists only for the duration of the render. Update/proximity logic
    // still sees the real wrecks and cave mouths, so cloud culling cannot change
    // collision, interaction, or deterministic placement.
    const previous = isSurfaceGroundCloudOccluded();
    setSurfaceGroundCloudOccluded(cloudCoverActive(this._resolved));
    try {
      super.render(ctx, W, H, game);
    } finally {
      setSurfaceGroundCloudOccluded(previous);
    }
  }

  _renderHud(ctx, W, H, resolved) {
    super._renderHud(ctx, W, H, resolved);

    const portrait = W < H;
    const cfg = portrait ? SURFACE_HUD_CFG.mobile : SURFACE_HUD_CFG.desktop;
    const bx = W - (portrait ? 58 : 74);
    const by = H - (portrait ? 96 : 88);
    const combat = getCombatHud();
    const onFoot = isOnFoot();
    const takeoff = canTakeOff();
    const extractor = extractorState();

    let mode = onFoot ? 'mount' : 'dismount';
    if (takeoff) mode = 'takeoff';
    else if (combat.inCombat) mode = 'combat';
    else if (onFoot && inDepositZone()) mode = 'extract';
    else if (extractor && extractor.state === 'between') {
      mode = extractor.wave >= extractor.waves ? 'recall' : 'next';
    }

    const action = this._actionGesture;
    const dpr = this._dpr || 1;
    const gesture =
      action && !onFoot
        ? {
            active: true,
            drag: clamp(((action.y - action.y0) * dpr) / (cfg.btnR * 1.15), -1, 1),
            committed: !!action.morphed,
          }
        : null;

    renderSurfaceActionVisual(ctx, cfg, bx, by, {
      mode,
      canMorph: !onFoot,
      gesture,
    });
  }
}
