// ───────────────────────────────────
// Cockpit bays — the bar's interaction model. NAMES, not icons: three authored
// icon passes were all declined (Mac 2026-07-23, "lets just go back to naming"),
// and the pixel art left with them. What stays is everything behavior hangs on:
// bay IDs as interaction contracts, the deferred set that swallows taps for
// systems that do not exist yet, and the CENTER medallion id ('MENU') whose tap
// dispatches hudAction('bay:menu') -- the EMBARK/WARP/DOCK path.
// ───────────────────────────────────

function bay(id, deferred) {
  return Object.freeze({ id, deferred: !!deferred });
}

export const COCKPIT_BAYS = Object.freeze({
  FACTIONS: bay('FACTIONS', true),
  CARGO: bay('CARGO', false),
  SHIP: bay('SHIP', false),
  DISCOVERIES: bay('DISCOVERIES', true),
});

export const COCKPIT_LAYOUT = Object.freeze({
  left: Object.freeze([COCKPIT_BAYS.FACTIONS, COCKPIT_BAYS.CARGO]),
  center: 'MENU',
  right: Object.freeze([COCKPIT_BAYS.SHIP, COCKPIT_BAYS.DISCOVERIES]),
});

export function isDeferredCockpitBay(id) {
  const key = String(id || '').toUpperCase();
  return !!(COCKPIT_BAYS[key] && COCKPIT_BAYS[key].deferred);
}
