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

// The bay ID is ALSO the drawn label (cockpitHudBar draws bay.id verbatim), so
// a name is both an interaction contract and a width. DOSSIER and CODEX are
// Mac's names, chosen short on purpose: at 320px the wing gives each bay a
// 54px slot, and DISCOVERIES measured 65px -- it overflowed ~5px per side,
// straight across the divider into CARGO. CODEX is 29px, DOSSIER 41px. The fit
// is gated in cockpit-bays.test.mjs so a longer name cannot land unnoticed.
export const COCKPIT_BAYS = Object.freeze({
  DOSSIER: bay('DOSSIER', true),
  CARGO: bay('CARGO', false),
  SHIP: bay('SHIP', false),
  CODEX: bay('CODEX', false), // LIVE since Codex Arc S1 (materials)
});

export const COCKPIT_LAYOUT = Object.freeze({
  left: Object.freeze([COCKPIT_BAYS.DOSSIER, COCKPIT_BAYS.CARGO]),
  center: 'MENU',
  right: Object.freeze([COCKPIT_BAYS.SHIP, COCKPIT_BAYS.CODEX]),
});

export function isDeferredCockpitBay(id) {
  const key = String(id || '').toUpperCase();
  return !!(COCKPIT_BAYS[key] && COCKPIT_BAYS[key].deferred);
}
