// Prototype shim: the live cockpit chrome is the single source of truth.
export {
  PALETTE,
  DEFAULT_CFG,
  scaleCfg,
  cfgFor,
  CENTER_BY_CONTEXT,
  renderDestinationPopup,
  renderVisorHud,
  renderCockpitHud,
} from '../src/ui/cockpitHudChrome.js';

// Tuner controls expect display IDs rather than the runtime bay metadata objects.
export const LAYOUT = Object.freeze({
  left: Object.freeze(['FACTIONS', 'CARGO']),
  center: 'MENU',
  right: Object.freeze(['SHIP', 'DISCOVERIES']),
});
