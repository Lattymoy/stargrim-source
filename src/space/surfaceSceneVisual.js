// SurfaceScene visual + cavern-transaction extension. The base scene keeps every input,
// wreck, extraction and morph-swap behavior; this class owns the two cross-scene contracts
// that only exist at the surface/cavern boundary.

import { SurfaceScene as BaseSurfaceScene } from './surfaceScene.js';
import {
  canTakeOff,
  inDepositZone,
  isGroundedWalker,
  cavernForMouth,
  extractorState,
  flightDebug,
  getCombatHud,
  isOnFoot,
} from './surfaceWorld.js';
import { bindCavernRoute } from '../dungeon/cavernProgress.js';
import {
  isSurfaceGroundCloudOccluded,
  setSurfaceGroundCloudOccluded,
} from './surfaceGroundVisibility.js';
import { SURFACE_HUD_CFG } from '../ui/surfaceHud.js';
import { renderSurfaceActionVisual } from '../ui/surfaceActionVisual.js';

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const endpoint = (mouth) => ({
  ci: mouth.ci,
  cj: mouth.cj,
  x: mouth.x,
  y: mouth.y,
  w: mouth.w,
});

function cloudCoverActive(resolved) {
  if (!resolved || !resolved.biome || resolved.biome === 'LUNAR') return false;
  const flight = flightDebug();
  if (!flight || flight.morphS <= 0.5 || flight.floor == null) return false;
  const altitude = flight.cz - flight.floor;
  const altitudeFade = clamp((altitude - 30) / 40, 0, 1);
  const morphFade = clamp((flight.morphS - 0.5) / 0.4, 0, 1);
  return altitudeFade * morphFade > 0.004;
}

export class SurfaceScene extends BaseSurfaceScene {
  enter(game, ctx, W, H) {
    const returningFromCavern = !!(game && game.cavernReturn);
    const carried = returningFromCavern && Array.isArray(game.surfaceInv) ? game.surfaceInv : null;
    super.enter(game, ctx, W, H);

    // A scene instance is reused. The base latch is one descent per mount, not one descent for
    // the lifetime of the object. Returning from a cavern is the same excursion, so restore the
    // on-person stash after the base's new-landing reset and discard only transient route data.
    this._descending = false;
    if (returningFromCavern && game) {
      game.surfaceInv = carried || [];
      game.cavern = null;
      game.cavernEnds = null;
      game.cavernExit = null;
    }
  }

  _enterCaveMouth() {
    const mouth = this._mouthInReach;
    const route = mouth && !this._descending ? cavernForMouth(mouth) : null;
    super._enterCaveMouth();
    if (!route || !this._game || !this._game.cavern) return;

    // super() performs the existing dismount, layout build, progress entry and transition
    // request. Before Runtime consumes that request, replace its mouth-private identity with
    // the canonical pair contract shared by both ends.
    const ends = {
      entrance: endpoint(route.ends.entrance),
      exit: endpoint(route.ends.exit),
    };
    this._game.cavern.seed = route.seed;
    this._game.cavern.entryKind = route.entryKind;
    this._game.cavernEnds = ends;
    this._game.cavernReturn = { ...ends[route.entryKind] };
    this._game.cavernExit = { ...ends.exit };
    if (this._game.caverns) bindCavernRoute(this._game.caverns, route.entryKind, route.ends);
  }

  render(ctx, W, H, game) {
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
    // 'extract' shows in the WALKER only (Mac, 2026-07-23): the same predicate
    // as the prompt and the seal, so the icon never offers what the begin refuses
    else if (isGroundedWalker() && inDepositZone()) mode = 'extract';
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
