# Morph Livery Audit 2026-07-23

**Status:** RECORD (2026-07-23) — a targeted audit at Mac's order, finding and
fix in one landing. Related: [[Codebase Audit 2026-07-23d]] ·
[[Buggy Audit 2026-07-19]] · [[Surface Loop]].

---

## The order

Mac: *audit to ensure wreckage and procedural morphs are working properly and
have their own color when switching. No keeping the default scheme.*

## The finding — nobody owned a colour

Two defaults, one on each side of a switch. The player's proc build ran
`buildProcBuggy(RC, playerSpec)` with **`RC = makePalette('ALLIANCE')` fixed**
— every claimed machine, whatever its family, geometry or paint layout,
rendered in the issued scheme; the spec's `paint` roll was LAYOUT only
("not hue — the scheme"), so no hue existed anywhere in a machine's identity.
And a FUNCTIONAL forfeited machine — claimable, alive, yours a minute ago —
drew in **WRECK_PAL**, the corpse rust. Switch machines and you kept the
default; leave one and it dressed as a derelict.

## The fix — the spec owns a coat

`liveryFor(spec)` (src/morph/rover.js): deterministic off the spec's
**existing `v` roll** — no schema change, and `v` rides the wreck snapshot's
`{...w}` whole, so a forfeited machine keeps its coat through a save and back
into your hands. Six liveries: the three non-default presets already authored
(DESERT, SPECTRE, CERBERUS) plus three new in their exact key (VERDE,
MIDNIGHT, ROSEGOLD) — painted surfaces re-hued, hardware shared fleet stock.
A proc machine can never map to ALLIANCE; the authored issued machine is the
one machine whose own colour IS the default, which is what "own colour" means
for it. Both paths repointed: the player build takes
`liveryFor(playerSpec)`; the wreck build takes `state === 'FUNCTIONAL' ?
liveryFor(spec) : WRECK_PAL` — the dead keep the rust.

## Proof

`morph-livery.test.mjs` (9 asserts, OWNERS: MORPH): determinism, six-way
painted-channel distinctness, the never-default law scanned across the whole
v range, the authored exception, both source ties, all four wreck build
forms, and the snapshot's spec survival. Two gates followed spellings with
laws unchanged (found-morph-entry's routing pin, wreck-claim-confirm's
dims-less routing pin); gate-hollowness forced the new suite through the
canonical strip; OWNERS gained its row. **93/93 bare-exit. Surface parity
21/21 UNMOVED** — the goldens carry only the issued machine, so the change
is pixel-silent under glass and live everywhere it matters. The seven-coat
strip: `public/visual-changes/surface/morph-liveries.png`
(tools/morph-livery-strip.mjs).
