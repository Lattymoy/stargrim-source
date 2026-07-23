# Cockpit HUD Icons

**Status:** LOCKED visual pass, functions partially deferred. 2026-07-23.

The cockpit side bays no longer render text tags. They render four authored
pixel glyphs in the existing luminous amber console language:

**FACTIONS · CARGO | MENU | SHIP · DISCOVERIES**

## Visual contract

- Code-rendered Canvas pixels only. No generated images, sprite files, SVGs, or
  font glyph substitutions.
- Every icon is authored on the same **14×10** grid in
  `src/ui/cockpitBayIcons.js`.
- Integer `fillRect` cells render at **14×10 px** on mobile and **28×20 px** on
  desktop. Smoothing is disabled, so the silhouette cannot blur between device
  profiles.
- The glyphs use only the existing HUD palette: `label` / `labelActive` for the
  main silhouette and `edgeDim` / `accent` for internal material detail.
- Existing active-bay wash, top tick, and rounded underline remain unchanged.
  The icon replaces only the text tag.

## Glyph language

- **Factions:** three distinct standards converging into one shared lower nexus.
  It reads as competing identities and standing, not a map.
- **Cargo:** a reinforced ribbed storage crate with a central lock structure.
- **Ship:** a top-down vessel silhouette with a central spine, swept wings, and
  engine tail.
- **Discoveries:** a contained anomalous object inside scan brackets, distinct
  from the old generic log/document symbol.

## Behavior contract

Bay IDs are stable interaction contracts and no longer double as visible text.
`COCKPIT_LAYOUT` carries the ID, icon key, and deferred state.

- **CARGO:** live; opens the cargo panel.
- **SHIP:** live; opens the ship panel.
- **FACTIONS:** deferred; the HUD claims the tap but dispatches no MAP action.
- **DISCOVERIES:** deferred; the HUD claims the tap but dispatches no LOG action.

The public cockpit module is now a facade. `src/ui/cockpitHudLegacy.js` preserves
the existing palette/config/visor/popup implementation, while
`src/ui/cockpitHudBar.js` is the only exported bottom-bar renderer. This makes
normal runtime, warp chrome, and prototype imports resolve to the same icon bar.

## Gate

`test-harness/tests/cockpit-bay-icons.test.mjs` locks:

- bay order and IDs;
- deferred/live contracts;
- exact 14×10 and 28×20 integer scaling;
- amber-only primary/detail cells;
- four distinct glyph signatures.
