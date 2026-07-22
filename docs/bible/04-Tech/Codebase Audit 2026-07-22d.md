# Codebase Audit — 2026-07-22d

**Status:** REFERENCE. Seventh whole-repo audit, scoped against the 14 commits since
[[Codebase Audit 2026-07-22c]]. A heavy window: the cavern freeze fix, the cavern view
rework, on-foot rifle combat, a 16-type buildings family, and props work all landed. The
headline is a real integration bug this audit caught in freshly-shipped code and fixed.

```
src modules   164  (+5)      src lines   68,087  (+3,000)
bible docs     73  (+4)      gates            73  (+1 this audit)
```

Coverage measured transitively (the correction from the fifth audit), the number that
matters most for reading these.

---

## 1. A weapon-override bug in the on-foot cavern, caught and fixed

The on-foot combat change (`2411c2ee`) made the cavern player the FIGURE with a RIFLE,
gated by 22 assertions. Those assertions checked the rifle was the sim's DEFAULT weapon.
They did not check that ENTRY keeps it — and entry did not. `cavernScene` seeded the
cavern weapon from the ship's loadout:

```js
sim.setWeapon((game && game.ship && game.ship.weapon) || 'greatsword');
```

That line is correct for the old cavern, where the player WAS the machine and carried the
machine's greatsword or heavybolt. On foot it is a bug: it overrode the rifle default with
a greatsword the figure has no pose to swing, so the first thing a real descent would do is
hand the on-foot character a weapon it cannot render. The feature's own gate missed it
because the gate tested the default, not the override that ran after it — a reminder that a
default is not a guarantee, and the thing to assert is the value the code actually ends up
with.

Fixed: the cavern always equips the rifle, because the machine and its loadout are parked
on the surface. The gate gained two assertions — entry equips the rifle, and entry does NOT
seed the ship weapon — proven red against the old line (2 fail). This is the audit earning
its keep: a bug in code that shipped green, found by reading the integration rather than
trusting the feature's own tests.

---

## 2. The buildings arc is ungated, and prototype-staged

Six commits built a 16-type surface building family (`structureModels.js`,
`structurePalette.js`, 76+ lines of palette logic and a model family). Both modules are
DARK — no test, direct or transitive — and there is no structures gate at all.

But they are not dead. `structureModels` is driven by `prototypes/building-builder.html`,
the tuner where the family is being shaped, and nothing in the runtime surface imports it
yet. So this is the build-for-review pattern the sinkhole and open-cave work followed:
staged in a prototype, judged before it is wired. The orphans gate passes because
prototypes are entry points. The honest read is that a large new subsystem carries no
behavioural gate — acceptable while it is prototype-staged, but the gate has to arrive with
the wiring, not after, or it ships dark the way the buildings nearly did and the on-foot
weapon actually did.

---

## 3. The cave system moved past its own audit

The [[Cave System Audit 2026-07-22]] three commits ago named the O(rp³) poly-merge its top
forward-looking finding — safe after the freeze fix, a liability if inputs grow. Since
then the cavern gained the full-screen view and on-foot combat, and the merge is unchanged:
still the latent multiplier, still defused rather than removed, still the highest-value
cave change available. The freeze budget in `dungeon-nav` holds it honest (green, worst
build ~1.3 s against a 3 s ceiling). Nothing regressed it; nothing addressed it. It carries
forward.

---

## 4. Coverage, drift, dead code

- **Coverage.** Import-scan ungated 58 modules / 23,838 lines; transitively ~36 are
  exercised, ~22 genuinely dark. The dark set grew by ~2 with the buildings modules; the
  rest is the same UI/celestial paint the fifth audit established.
- **No constant drift.** The buildings and view constants (`STRUCT_SCALE`, `SLOT`,
  `STRUCTURE_SCHEMES`, the cavern's now-dynamic `BW/BH/RW/RH`) are each single-homed. The
  view rework made `RW/RH` live bindings without splitting their definition.
- **14 dead exports**, all long-standing or benign. `scale.js` carries three
  (`shipLengths`, `shipPxFor`, `formatSize`) with zero references anywhere including
  prototypes — genuine cleanup candidates, not from this window. `openCave`'s two are the
  documented parked carve. My own on-foot change left NONE: `gunAim` was fully removed with
  its bridge, and the rifle/shoot wiring is entirely live.

73/73 suites, bible green with zero unresolved wikilinks.

---

## 5. What the seven say together

- **07-19** — assertions that never ran against what they forbade.
- **07-20** — a layer with no assertions at all.
- **07-21** — a feature green while every beat was inert.
- **07-21b** — code correct, gated, and thirty times too slow; no gate asked cost.
- **07-22** — the coverage metric itself was wrong, overstating the dark surface ~2x.
- **07-22b** — the cost gate covered the two functions that blew up, not the class.
- **07-22d** — a feature's own gate tested the default, not the override that broke it.

The through-line has sharpened from "do the gates exist" to "do the gates test the thing
that actually runs." Twice now a change has shipped green with a gate that checked the
setup rather than the behaviour — the inert beats of 07-21, and now a weapon default a later
line overrode. The discipline this points to: gate the value the code ends up with, under
the path it actually takes, not the value it starts from. And the standing finding,
unactioned across all seven, is the concurrency split — a working-practice change, not a
gate.
