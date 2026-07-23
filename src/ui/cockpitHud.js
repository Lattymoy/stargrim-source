// Cockpit HUD public surface.
//
// The pre-icon renderer is preserved in cockpitHudLegacy.js for the visor,
// popup, palette, configuration, and center-action contracts. The public bar
// is cockpitHudBar.js, which draws the authored amber side-bay glyphs.

export {
  PALETTE,
  DEFAULT_CFG,
  scaleCfg,
  cfgFor,
  CENTER_BY_CONTEXT,
  renderDestinationPopup,
  renderVisorHud,
} from './cockpitHudLegacy.js';
export { LAYOUT, renderCockpitHud } from './cockpitHudBar.js';
