// Unified cockpit HUD public surface.
//
// Shared palette/config/visor/popup stay in cockpitHud.js. The bottom bar comes
// from cockpitHudBar.js, where the four side bays render authored amber icons.
// Import this module anywhere the complete cockpit chrome is required so the
// live runtime, warp transition, and prototypes cannot select different bars.

export {
  PALETTE,
  DEFAULT_CFG,
  scaleCfg,
  cfgFor,
  CENTER_BY_CONTEXT,
  renderDestinationPopup,
  renderVisorHud,
} from './cockpitHud.js';
export { LAYOUT, renderCockpitHud } from './cockpitHudBar.js';
