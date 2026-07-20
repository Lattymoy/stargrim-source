# Buggy Audit — 2026-07-19

**Status:** REFERENCE. A detailed pass over the buggy form and its generation, at
Mac's request, completing the set alongside [[Generator Audit 2026-07-19]] and
[[Bot Audit 2026-07-19]]. Every figure is measured off the live modules.

Scope: `buildRover` in `src/morph/rover.js`, `buildProcBuggy` + `rollBuggyBody` +
`familyStations` in `src/morph/morphbody.js`, and the buggy's slice of
`src/morph/morphgen.js`.

---

## The headline: there are two buggies, and the game renders the wrong one

```
buildRover(C)          ->  src/space/surfaceWorld.js:1407      THE GAME
buildProcBuggy(C, spec) ->  prototypes/morpher-editor.html:1005 EDITOR ONLY
```

`buildRover` takes a palette and nothing else. No family, no topology, no spec. It is
one hardcoded vehicle, and it is the only buggy any player ever sees.

Everything the generator work has produced on this form — nine families with distinct
station profiles, the ENCLOSED / OPENFRAME / FLATBED construction grammar, cab
placement, superstructure, kit, canopy, bumper, wheel counts, the extreme regimes, and
the MULE military truck added today — is reachable only through the morpher editor.

This is the same PORTED-NOT-WIRED situation as Slice 9's nav obstacles, and worth
being precise about: nothing here is broken, and the code is not dead. It is finished
work waiting on a consumer. But it means the buggy audit below describes a system the
game does not currently use.

---

## Health

**No defects.** 4,000 built buggies across 21 distinct family/construction
combinations: zero throws, zero non-finite coordinates, zero degenerate or
below-ground geometry. Face counts run 221 to 747.

---

## Generation: the most varied of the three forms

Median stance across 30,000 seeds:

```
family      len    wid    hgt   lift
CRAWLER     9.8    5.1   10.4   3.50
BULLNOSE   12.4    6.0    8.1   1.60
BRICK      12.5    6.1    8.8   2.12
SCARAB     12.6    5.8    7.5   1.52
SKIFF      12.8    5.7    5.5   0.47
WEDGE      13.0    5.8    5.8   0.37
MANTIS     13.5    5.9    6.7   0.99
MULE       15.2    6.4    9.8   2.67
LONGHAUL   16.4    5.4    7.7   1.36
```

Length spans 68% and height 89% — far wider than the bot (14%) or the ship. LONGHAUL
holds the length crown and CRAWLER the height, with MULE second in both, so the new
truck reads big without displacing either identity.

Separation, between-family range against within-family jitter (p10–p90):

```
hgt   2.71      liftZ  2.35      len  2.07      wid  1.05
```

**Width is a wasted axis.** At 1.05 the between-family range (1.24) is essentially
the same size as per-seed jitter (1.18), so width carries almost no family signal —
every machine is 5.1 to 6.4 wide and the noise covers all of it. The other three
axes do real work.

**The closest pair is SKIFF / WEDGE** at a normalised stance distance of 0.106, twice
as close as the next pair (BULLNOSE / SCARAB at 0.212). That understates them, though:
stance does not capture profile, and their station tables differ sharply where it
matters.

```
WEDGE   crest reaches zf(1.00) at x = -0.15L, nose at W*0.18
SKIFF   crest reaches zf(0.66) at x = -0.30L, nose at W*0.22
```

A third of the hull height apart at the crest. They are close in stance and distinct
in shape, which is the system working as intended — the buggy is the one form where
families own a silhouette rather than a stretch.

---

## Blockiness

Neither buggy builder has a taper primitive. `buildRover` offers `box`, `lofted`,
`quadN`, `wheel`; `morphbody` offers `box`, `hullLoft`, `sectionRing`, `quadN`. There
is no `tbox2` / `xtaper` / `ytaper` equivalent on this form at all.

That matters much less for the procedural buggy than it looks, because `hullLoft`
builds the hull from lofted cross-sections — inherently smooth. Its blockiness is
confined to the bolt-ons (kit, bumper, extras, canopy).

**The live rover is the problem.** Primitive mix in `buildRover`:

```
section                        box  lofted  quadN
smooth armored hull              0       1      0
roof equipment deck + sensors    6       1      0
FRONT                            8       0      0
REAR                             6       0      0
rear roof cargo rack + crates    4       0      0
TOP                              4       0      0
SIDES / hatches / tow / lights  12       0      0
TOTAL                           46       3      6
```

One lofted hull with **46 boxes bolted to it**. Every sensor pod, crate, hatch, light
bar, tow hook, fuel cell and antenna is an axis-aligned block. Proportionally this is
blockier than the bot's head and backpack were before today's pass, and unlike the bot
there are no taper primitives in scope to fix it with — they would have to be added,
the way `ytaper` was added for the ship.

---

## Ranked opportunity

1. **Decide what the live buggy is.** Either wire `buildProcBuggy` into
   `surfaceWorld` so the generator work reaches the game, or accept that `buildRover`
   is the hero vehicle and the procedural buggy is an editor toy. Every other item
   here is downstream of that choice.
2. **De-box `buildRover`** — 46 boxes, no taper primitives available. Needs the same
   treatment the ship and bot got, starting with adding a taper primitive to its
   scope.
3. **Width is doing nothing** in the stance table. Either widen the between-family
   range so it separates, or drop it and spend the roll elsewhere.
4. SKIFF and WEDGE are the closest pair in stance; if they ever need pulling apart,
   the profile already does the work and the stance could follow.
