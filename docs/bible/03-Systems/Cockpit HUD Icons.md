# Cockpit HUD Icons

**Status:** LOCKED visual pass, functions partially deferred. Refined 2026-07-24.

The cockpit side bays no longer render text tags. They render four authored
pixel glyphs in the existing luminous amber console language:

**DOSSIER · CARGO | MENU | SHIP · CODEX**

## The bay names are widths, not just words (2026-07-24 — Mac)

Mac named the two deferred bays **CODEX** (discovery) and **DOSSIER**
(factions), asking for them "not to overlap on mobile". The rename IS the fix:
`cockpitHudBar` draws `bay.id` verbatim, centred in its wing slot, with no
truncation or auto-shrink anywhere in the bar. Measured at the narrowest phone
(320px), a wing gives each bay a **54.5px** slot — and `DISCOVERIES` was
**65px**, spilling about 5px per side across the divider into CARGO.
`FACTIONS` fit at 47px with only 7px to spare. The new names are **CODEX 29px**
and **DOSSIER 41px**.

Because the ID doubles as the label, any future rename is a layout change.
`cockpit-bays.test.mjs` now measures every bay label against the real slot
width derived from `DEFAULT_CFG.mobile` and fails with the numbers, so a name
that would overlap cannot land unnoticed. Proven red against `DISCOVERIES`.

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
- **Function precedes ornament.** Each glyph must be identifiable from its
  common physical symbol before any Stargrim styling is considered.

## Glyph language

- **Factions:** two opposing faction banners facing a shared central crest. The
  long flagpoles prevent the icon from reading as crew portraits or a hierarchy.
- **Cargo:** a front-facing reinforced shipping crate with visible straps, latch,
  base and feet.
- **Ship:** an unmistakable top-down vessel with pointed nose, cockpit, swept
  wings, central spine and separated engine exhausts.
- **Discoveries:** a magnifying lens scanning a marked anomaly, with an external
  sparkle indicating something newly found. The diagonal handle is the primary
  functional cue.

## Behavior contract

Bay IDs are stable interaction contracts and no longer double as visible text.
`COCKPIT_LAYOUT` carries the ID, icon key, and deferred state.

- **CARGO:** live; opens the cargo panel.
- **SHIP:** live; opens the ship panel.
- **DOSSIER:** deferred; the HUD claims the tap but dispatches no MAP action.
- **CODEX:** deferred; the HUD claims the tap but dispatches no LOG action.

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
