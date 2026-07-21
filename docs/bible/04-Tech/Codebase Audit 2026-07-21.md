# Codebase Audit — 2026-07-21

**Status:** REFERENCE. Third whole-repo audit, scoped against the 29 commits since
[[Codebase Audit 2026-07-20]] so it looks for new faults rather than re-reporting old
ones. Every figure is measured.

```
src modules   145        src lines   68,300
bible docs     64        gates           52
assertions  1,183        wikilinks    1,050
```

---

## 1. The headline: a loop shipped with both its counters undefined

`placeExtractor()` built the extractor without `wave` or `waves`. There is exactly one
construction site and neither field was set anywhere in `src/`. What follows is not a
subtle failure:

```
E.wave += 1                    -> NaN
n = 3 + Math.floor(NaN * 1.2)  -> NaN
for (let i = 0; i < NaN; i++)  -> zero enemies
alive === 0 && [].every(...)   -> the wave "clears" on the very next frame
ex.wave >= ex.waves            -> NaN >= undefined -> false, forever
```

Driven in a browser against the live module rather than reasoned about:

```
state after place    {"state":"falling","mined":0}
state after 3.3s     {"state":"between","wave":null,"mined":3}   enemies 0
nextExtractionWave() true -> mined 4                             enemies 0
push 3..8            ok=true, mined frozen at 4                  enemies 0
```

Arming the extractor **sealed nothing, fought nothing, paid out immediately**, and left
the action button on PUSH ON with no route back — six further pushes all succeeded, all
paid nothing, and no enemy ever existed. Every beat of the loop the commit claims to have
built — waves, payout, push on, leave — was inert.

**FIXED — but not by me, and that is the more interesting fact.** A concurrent session
audited the same feature the same day, found the same root cause, and landed
`wave: 0` plus `waves: max(1, min(5, ceil(units / YIELD_PER_WAVE)))` in `cd48f338`
before this work rebased. The two fixes were written independently and are the same
expression with the clamps nested the other way round; theirs also covers the knockout
path, which this one missed. Their version is the one on main.

Derived rather than typed, in both versions, because the recall branch already tested
`wave >= waves` on the claim that the seam is then SPENT, so the two must be the same
fact. The ceiling of 5 is not a choice either session made — [[Extraction & Materials]]
locks *"1 to 5 depending on the seam"*, and `mat2` bands to 18 units, which at 3 a wave
is 6 rounds. Re-driven after: wave 1 seals with **4 enemies**, and push-on and recall are
both correctly refused mid-wave.

**Two sessions spent a day each on one defect.** Neither knew the other was looking. That
is the real cost of the concurrency the parity baseline has been complaining about in
§5 — the merge conflicts were the visible symptom, duplicated audit work is the expensive
one.

### Two more faults in the same forty lines

**`arena.wave` was a literal.** It means the wave's SIZE everywhere else — the encounter
path spawns `sealed.wave` enemies and divides the combat-music intensity by it. Extraction
wrote `wave: 3` while spawning `3 + wave * 1.2`, so from the second wave the denominator
was smaller than the count and the intensity ran **backwards**: 0.2 at wave 2 against 0.5
at rest. **FIXED** — `n` is computed before the arena and read twice.

**The mast never pistoned.** The extractor's one animated detail, the thing that says the
machine is working, was gated on `E.state === 'latched'` — a state nothing assigns. The
descent hands straight to the first wave, so the mast was frozen for the machine's whole
life. **FIXED** to `!== 'falling'`, which is how the health band directly above it asks
the same question.

That third fault was found by the new gate, not by reading. The state-name assertion was
written to catch a stale comment and caught live dead code instead.

**GATED — two gates, merged.** Both sessions independently wrote
`test-harness/tests/extraction-loop.test.mjs`. Theirs tests the **arithmetic** against the
real deposit bands; this one tests the **shape of the code the arithmetic runs inside**,
which cannot be reached headlessly because the renderer, the arena and the enemy AI are
all browser-coupled. They are complementary, so the merged file keeps all of both: 15
assertions.

Theirs had one gap worth naming, because it is this repo's recurring fault in a new dress.
It tested `wavesFor`, **a reimplementation of the formula inside the gate**. Change the
expression in `surfaceWorld` and all eight arithmetic assertions stay green, because they
are checking a copy of the answer rather than the answer. The merged gate now ties the copy
to the source — both the formula and the value of `YIELD_PER_WAVE` — and both ties were
proven red by drifting the real code away from them.

Every assertion added here was proven red against the exact defect it stops:

```
arena.wave back to a literal               14/1
piston back on the dead state              14/1
real formula drifts from the gate's copy   14/1
YIELD_PER_WAVE drifts from the gate's copy 14/1
clean                                      15/0
```

One assertion failed on correct code first time round: the state scan was not scoped to
the extractor and picked up wreck states (`burning`, `settled`). Narrowed to the
extractor's own assignments and comparisons.

---

## 2. The lab built the loop; the integration carried two thirds of it

[[Extraction & Materials]] documents seven beats, all locked with Mac. The prototype
`prototypes/extractor-lab.html` (972 lines) has all seven. The game has four.

Absent, measured by each beat's vocabulary in `surfaceWorld.js` + `surfaceScene.js`:

| beat | lab | game |
| --- | --- | --- |
| wave spools on the WARP COUNTDOWN grammar | 11 | **0** |
| RECALL IS A DRAG, NOT A TAP | 12 | **0** |
| recall LAUNCHES it back to orbit | 6 | **0** |

The launch figure was checked by name rather than assumed: `surfaceWorld` matches `launch`
54 times and every one is the enemy pinball state.

The drag is the one that matters, because it is a ruling with a stated reason — *"only one
of them should be possible by accident"* — and the shipped scene does the opposite. On the
last wave of a seam, one tap of the button the player has been mashing to fight recalls the
extractor. That is precisely the accident the drag was locked in to prevent.

**Recorded, not fixed**: a gesture on the action button is scene + HUD work and a feature
of its own. Noted in the doc so it is a decision rather than a silent divergence.

The general shape is worth keeping: **an integration commit is where locked design goes to
be quietly dropped**, and nothing compares a prototype against its port.

---

## 3. Where the gates are, and where they are not

52 gates, 1,183 assertions. Counting reach — a module is reached if any gate imports it,
dynamically imports it, or reads it as source:

```
reached     92 of 144 modules
unreached   52 of 144 modules, 22,901 of 68,300 lines (34%)
```

The largest unreached modules:

| module | lines |
| --- | --- |
| `sprite/ship/modules.js` | 2,474 |
| `space/warp/warpTransition.js` | 1,662 |
| `dungeon/navmesh.js` | 1,588 |
| `space/vesselScene.js` | 1,479 |
| `vessel/vessel.js` | 1,435 |
| `ui/figure.js` | 1,037 |
| `ui/surfaceHud.js` | 978 |

The previous audit's lesson was *"count coverage per layer, not per feature."* This is the
next question out: a third of the codebase is not reachable by any assertion, and the list
is dominated by **UI and scene modules** — which is also where this audit's headline fault
lived and where the last one's did.

---

## 4. `surfaceWorld.js` is 9.3% of the codebase

```
6,382 lines, +699 in these 29 commits
1.37x the next largest module (morph/rover.js, 4,647)
```

Every user-visible fault in all three audits has been inside it: the wreck render trio, the
near-clip warp, and now the extraction loop. It is the terrain raster, the morph render,
the combat sim, the wave spawner, the extractor, the deposit node, the cave mouths and the
FX layer in one file.

Recorded, not acted on. Splitting it is an arc, not an audit item, and [[Cavern Integration Arc]] Phase 0 already
establishes the pattern for extracting a renderer from a host file.

---

## 5. Smaller findings

**Wikilinks: 1,050, zero unresolved.** The previous audit's one broken link is fixed and
nothing new broke across 722 lines of doc churn.

**Dead exports: 29 of 1,025.** Composition unchanged from prior sweeps — documented
staging rather than rot. Not comparable line-for-line with the previous 62/821, since the
detector here differs; stated as a fresh measurement rather than an improvement.

**`shell.test.mjs` reads `src/scenes/`, `src/main.js`, `src/rendering/`, none of which
exist.** Checked rather than reported: it asserts their **absence**, deliberately, as the
record that the Phaser shell is gone. Correct as written.

**The parity golden has been re-cut 14 times**, twice by commits carrying nothing else
(`a12e6fb1`, `f48ab3f7`). Both were legitimate — a baseline is derived, and two sessions
landing surface work in the same hour genuinely moves it — but the gap between re-cuts is
now 12, 1, 1, 14 commits. It has caught real faults before (the audio layer eating the
gameplay RNG). Worth deciding whether it stays one file or splits per scenario group, since
two concurrent sessions on the surface conflict on it every time and it cannot be
text-merged.

---

## 6. What the three audits together say

Each one found the same fault one layer further out.

- **07-19**: gates whose assertions never ran against what they forbade.
- **07-20**: a layer with no assertions at all, holding three reported bugs.
- **07-21**: a feature whose gates all passed while **every one of its four beats was
  inert**, because nothing asserted the values its logic ran on.

The extraction feature had four gates before this audit. `materials.test.mjs`,
`danger.test.mjs`, `cave-entry.test.mjs` and `surface-world.test.mjs` were all green while
arming the extractor spawned nothing and paid for free. They gated the substrate — the
material registry, the danger ratchet, the entry radius — and nothing gated **the loop
those parts exist to serve**.

So the progression is: assert the right thing, then assert in every layer, then assert the
thing the layers are FOR. A feature is not gated because its parts are.
