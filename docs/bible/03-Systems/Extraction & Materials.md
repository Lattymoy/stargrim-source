# Extraction & Materials

**Status:** THE LOOP RUNS (2026-07-20). Place an extractor on a seam, it falls and
latches, the deposit seals, waves come, and a survived wave pays out 3 units and
offers NEXT WAVE or RECALL. Traced end to end this session: `inDepositZone` ->
`placeExtractor` -> `stepExtractor` (from `updateMorph`) -> `startExtractionWave`
-> `spawnArenaEnemy` -> wave clear -> payout via `pendingLoot.material` ->
`releaseArena` -> `nextExtractionWave` / `recallExtractor`. All nine present and
connected.

**The three gaps, verified against source rather than assumed:**

1. **Enemies target the PLAYER, not the extractor.** The AI reads `buggy.x/y` and
   never references `extractor` at all, so the machine cannot be damaged and its
   health band never moves. This inverts the beat: defending is a survival problem
   today, when the design makes it a POSITION problem.
2. **The seal raises the CYAN wall.** `startExtractionWave()` reuses the encounter
   `arena` object wholesale, so a wall you raised yourself looks like one you
   walked into. Mechanically right, and against the colour contract.
3. **Recall is a plain tap.** The drag gesture is prototype-only, so the cheap
   action and the exit share one control with no friction between them.

---

**Earlier status:** PARTLY BUILT. The DANGER METER shipped 2026-07-20 (`src/game/danger.js`,
`9f384106`): extraction ratchets it, nothing lowers it, and only a galaxy crossing
clears it -- so the galaxy, not the system, is the unit of a run. It opposes the
travel clock rather than duplicating it (wages charge you for MOVING, danger
charges you for STAYING). The material substrate is in code (`src/inventory/materials.js`,
gated, 21 assertions). The extraction *loop* — placing a device and defending it — is not.

> **History.** An earlier version of this document proposed a seven-material set with
> invented names, values and biome mappings, written in the voice of settled design. It
> was none of those things, and it contradicted the implementation almost entirely. It
> has been replaced by what the code actually does. Where this doc still records a
> proposal rather than a decision, it says so.

---

## The depth ratchet

The design is in `materials.js`, and the reasoning is the load-bearing part:

> Every body holds a **finite** deposit of one material, fixed by its type and quantified
> from its seed. Finite is the whole design: you cannot farm one planet to cap a weapon,
> so **how far you can UPGRADE is a function of how far you can TRAVEL**. That makes "how
> deep can you get" the actual progression curve rather than flavour on top of one.

This is what makes materials a *ratchet* rather than a grind. A single body cannot carry
you, so progress is bounded by reach, and reach is bounded by Warp Cores. The economy and
the travel system end up load-bearing on each other.

### Seeded, not stored

The apparent problem with a finite per-body deposit is that it needs mutable state, which
every placement system here avoids — `encounterZones` and `wreckSites` are both pure
functions of `(cell, seed)` with nothing stored.

The implementation splits it:

- **The total is derived** from `bodyRenderSeed` — the same seed the body's appearance
  comes from — so a planet holds the same amount on every visit for free.
- **Only what has been taken is stored**, as `game.mined['<systemSeed>|<bodyId>']`. That
  is one integer per body actually visited, which is the same bounded shape as
  `ZoneRuntime`'s set of cleared arenas.

Deposit size takes a second hash pass off the render seed so that how rich a body is does
not correlate with what colour it came out.

---

## The payout was silently voided (found and fixed 2026-07-20)

The loop ran end to end and paid nothing. `surfaceWorld` buffers a survived extraction
wave into `pendingLoot`, and the scene banks it via `takePendingLoot()`. Both halves of
that handoff were wrong at once:

- The early return asked only about `glint` and `cores`, so a **material-only payout —
  exactly what an extraction wave produces — returned `null`** and was dropped.
- The returned object **omitted `material` and `materialId` entirely**, so the scene's
  `if (loot.material > 0 && loot.materialId)` could never be true even when glint came
  along with it.

**The ore still left the ground.** `depositNode.units` was decremented, `depositWorked`
recorded the take, and `E.mined` advanced — the seam visibly thinned and the player
received nothing. `raiseDanger` never fired either, since it sits inside the same block,
so extraction was not ratcheting the danger meter at all.

Nothing failed and no gate went red, because **a producer and a consumer that agree in
prose and disagree in shape do not announce themselves.** `test-harness/tests/loot-payout.test.mjs`
now asserts the shape both sides rely on: every field the buffer declares is delivered,
every field is cleared after being taken (or it pays out every frame), the "nothing
pending" check considers material, and the scene still reads it.

## The materials

**One per landable body type**, richest band to thinnest. `gas_giant` is excluded on
purpose: it has no surface, so it cannot be mined the way the others are and would need
its own extraction method first.

| id | body type | band | body frequency | expected units per system |
| --- | --- | --- | --- | --- |
| `mat2` | `moon` | 6–18 | 2.10 / system | **25.2** |
| `iso14` | `barren` | 5–14 | 0.79 | 7.5 |
| `dex38` | `ice` | 3–10 | 0.80 | 5.2 |
| `fo26` | `scorched` | 4–12 | 0.71 | 5.7 |
| `mint50` | `temperate` | 2–7 | 0.43 | **2.0** |

Frequencies re-measured 2026-07-20 across **3000** generated systems; expected yield is
frequency times the band midpoint. An earlier 400-system sample in this doc gave moon 2.15,
ice 0.82, temperate 0.39 — close, but the four middle types sit within ~0.1 of each other
and a small sample reorders them, which is exactly the kind of figure that gets quoted back
as fact later. The ordering above is stable at 3000. `gas_giant` runs 0.76 / system and
carries nothing. All five are registered items at `stack: 9999, value: 0` — **materials are
upgrade feedstock, not something you sell**, which is the sharpest difference from salvage
(`scrap`, `alloy`, `power_cell`, `data_chip`), which does carry value.

### OPEN: the ladder now runs WITH frequency, not against it

The two-material version (`tit3` / `tung4`, both since REPLACED and no longer in the
code) balanced the bands **against how often the body appears**:

> Tung-4 is the ABUNDANT one. Moons run 2.2 per system ... so the per-body yield is
> lower — volume comes from frequency, not from any single moon being worth stripping.

The five-material ladder inverts that. Moons are both the **most common** body (2.10 per
system, re-measured over 3000) and hold the **richest** band, while temperate worlds are the
rarest and the poorest. That is a **14.6x spread in expected yield per system** between
the top and bottom of the ladder, with nothing offsetting it — every material is
`value: 0`, so no price compensates the scarce ones.

Read one way it is a defect: a temperate world is dominated on both axes, so there is no
reason to land on one. Read the other way it is a deliberate tier ladder, where `mint50`
is an endgame material that is *meant* to be hard to accumulate and will be gated behind
upgrades needing very little of it.

**Which it is depends on what the materials are FOR, and that is not decided yet.**
Recorded rather than "fixed", because tuning bands before the sinks exist is guessing.
Note also that **nothing protects either answer**: the old assertion *"the abundant
material is thinner per body than the scarce one"* went out with the two-material
version, so the gate no longer checks any relationship between richness and frequency.

**A stale claim was corrected in the module while auditing this.** Its header said barren
was *"the generator's default type ... so it is the commonest body by a wide margin"*.
`let type = 'barren'` is only the INITIALISER before a weighted roll that reassigns it in
every orbital band; measured, barren runs 0.78 per system against ice at 0.82 and moons
at 2.15. Being the initialiser says nothing about frequency.


## The loop (proposal — SUPERSEDED in part)

Written before Mac specified the flow. Kept because its two arguments still hold
and are the reasoning behind the decided version below; where the two differ, the
decided section wins.

**Prospect → place the extractor → defend while it mines → haul.**

[[Surface Loop]] lists the gap: *"NOT built: mining, material/loot-as-objective (vs combat
drop)"*, and notes the pickup radius is *"the seed of loot/material collection — extend it
from combat-drops to placed surface salvage + mined materials."*

The substrate above answers *what* is extracted and *how much is left*. What is missing is
the act of extracting.

Two arguments for the defend-while-mining shape:

**It inverts agency on combat.** Arenas currently seal when the player blunders into one,
so the fight happens *to* them. Placing an extractor means choosing when and where it
starts.

**It gives `confineToArena` a diegetic reason.** Today a hard energy wall boxes the player
in. An extractor is a reason to hold ground that is not a wall — you *can* run, you just
lose the yield.

---

> **How it LOOKS is [[Extraction Visual Design]]** — the beacon, the survey stake,
> the grade field, the descent staging, the amber wall, and the launch. This
> section is the rules; that one is the picture.

## The extraction flow (MAC, 2026-07-20 — DECIDED)

Supersedes the proposal above where they differ. The shape is confirmed:
prospect -> place -> defend -> haul.

**Zones carry a colour, and the colour is the contract.**

| | BLUE | AMBER |
| --- | --- | --- |
| what it is | a general combat encounter | a deposit node |
| how it starts | seals when the player blunders in | the player chooses to arm it |
| is the player locked in | YES, on contact | **only once a wave is live** |
| why you hold ground | you cannot leave | you chose to be here, and now you cannot leave |

**REFINED (Mac, 2026-07-20): amber SEALS too, but only once a wave is live.**
Not on entry. You walk in freely, look at the seam, and walk out at no cost --
and the moment you activate, the wall goes up exactly as it does in a blue arena.

That is a refinement of the earlier "amber never confines" line, not a
contradiction of it, and it is a better version: the confinement is the
CONSEQUENCE of a choice rather than a thing that happens to you. Blue traps you
because something ambushed you. Amber traps you because you decided it should.
Same wall, opposite authorship, and the player should feel which one they are in
without being told.

The original argument still stands underneath it -- an extractor is *"a reason to
hold ground that is not a wall"* -- because the reason you activate at all is the
yield, and between waves the wall drops and leaving is free again.

**The sequence:**

1. **Enter the amber node.** Nothing seals. The player can walk in, look, and walk
   out again at no cost.
2. **Tap the interact icon.** The same control used to exit the vehicle; inside an
   amber zone its glyph changes to ACTIVATE EXTRACTION. One button, contextual,
   so the surface does not grow a second affordance for a second verb.
3. **The extractor arrives from orbit.** It falls, slows on descent, lands, and
   latches to the deposit. The descent is the commitment beat -- the window
   between choosing and being committed, and the natural cue for the first wave.
4. **Waves run in discrete rounds**, 1 to 5 depending on the seam. Each spools up
   on the WARP COUNTDOWN's own grammar (label hold, 3-2-1, per-tick pop, ring
   pulse, charge gauge) so a wave arriving reads as the same machine as a warp
   departing.
5. **The zone seals while a wave is live**, and only then.
6. **Between waves the wall drops** and RECALL becomes possible. During a wave
   the button IS the weapon, so leaving is not refused with a message -- it is
   simply not on offer. The decision exists only in the gap.

   **RECALL IS A DRAG, NOT A TAP** (Mac, 2026-07-20). In the downtime the button
   still reads NEXT WAVE and a tap still takes it; recall is hold-and-drag off
   the button, with a ring filling as the finger travels and a RELEASE label when
   it arms. Both choices share one control and only one of them should be
   possible by accident -- pushing on is the cheap gesture, leaving is the
   deliberate one. A drag attempted mid-wave is refused outright rather than
   queued.
7. **Recall LAUNCHES the extractor back to orbit**, a mirror of the descent. The
   arrival read as taking on a commitment, so the departure has to read as
   putting one down.

Extraction then runs, the danger meter (`src/game/danger.js`) ratchets per unit, and waves come.

**The control is REAL and already shaped for this** (traced 2026-07-20):

| | |
| --- | --- |
| drawn by | `renderActionButton()` — `src/ui/surfaceHud.js:358` |
| placed + hit-rected | `surfaceScene.js:479-489`, as `this._btnHit` |
| taps routed | `surfaceScene.pointerDown()` line 329, claimed BEFORE the joystick so the tap never also drives the walker |
| handled by | `surfaceScene._onActionButton()` line 508 |

Its current behaviour is the contextual switch the flow assumes:

```
in combat      -> requestSmash()                    (charged coup; on foot, no ability)
out of combat  -> isOnFoot() ? enterMorph() : exitMorph()
```

Its own comment already anticipates step 2: *"out of combat it's a placeholder for
interactions / exiting the suit."*

So ACTIVATE EXTRACTION is a third case in a switch that already exists, not a new
affordance. `renderActionButton` already takes `mode: 'combat' | 'idle'` plus
`onFoot`, so the glyph swap is an added mode; `_onActionButton` needs a branch
ahead of the morph toggle when the player stands in an unarmed amber zone.

---

## What of this is IN THE GAME (audited 2026-07-21)

The lab (`prototypes/extractor-lab.html`, 972 lines) built all seven beats above. The
integration commits — *The extractor lands in the real game*, *Extraction is a real loop
in the game* — carried the skeleton across and left three of them behind. Measured by
counting each beat's vocabulary in `surfaceWorld.js` + `surfaceScene.js` against the lab:

| beat | lab | game |
| --- | --- | --- |
| 1-2. amber node, contextual ACTIVATE | yes | **yes** |
| 3. descent, then latch | yes | **yes** (1.6s ease, hands straight to wave 1) |
| 4. waves in discrete rounds, 1 to 5 | yes | **yes** — `waves` fixed at arming from the seam |
| 4b. each wave spools on the WARP COUNTDOWN grammar | 11 hits | **0 hits — absent** |
| 5. seals only while a wave is live | yes | **yes** |
| 6. RECALL IS A DRAG, NOT A TAP | 12 hits | **0 hits — it is a tap** |
| 7. recall LAUNCHES it back to orbit | 6 hits | **0 hits** — `extractor = null` |

Beat 7 was checked by name rather than assumed: `surfaceWorld` has 54 matches for
`launch`, and every one is the enemy pinball state (`e.launched`). None is the extractor.

Beat 6 is the one that matters, because it is a Mac ruling with a stated reason — *"only
one of them should be possible by accident"* — and the shipped scene does the opposite:

```js
if (ex.wave >= ex.waves) recallExtractor();   // a TAP recalls
else nextExtractionWave();
```

So on the last wave of a seam, one tap of the button the player has been mashing to fight
launches the extractor. That is exactly the accident the drag was locked in to prevent.

**Not fixed here.** The drag needs a gesture on the action button (ring fill, RELEASE
label, mid-wave refusal), which is scene + HUD work and a feature of its own, not a line
in an audit. Recorded so it is a decision rather than a silent divergence.

## Still undecided (extractor numbers):

- extraction RATE, and whether it is constant or ramps
- extractor HP, and what damages it (contact? ranged? both?)
- whether yield banks PROGRESSIVELY (each unit is yours as it comes up) or ALL AT
  THE END (destroyed extractor = nothing). Progressive makes a partial defence
  worth attempting; all-at-end makes every placement a full commitment.
- whether a destroyed extractor is LOST as an item or recoverable
- whether one extractor exists per run or per node

---

## The haul (reconciled 2026-07-24)

**Storage is RETIRED** ([[Grade System]]): on-ground carry is unlimited, so the
haul needs no capacity mechanic at all -- what you pick up, you keep, and
extraction ends where the wreck loop ends. The CRITICAL wreck state keeps its
meaning through the **grade-keyed spill**: a downed machine spills the local
body's material scaled by the wreck's grade, 4..14 units. The old prerequisite
("morphs need a stats block for Storage") dissolves; the grade field morphs now
need serves the whole [[Grade System]] instead.

It is also where the procedural body would finally have a gameplay consequence rather than
a silhouette: [[Buggy Audit 2026-07-19]] measured MULE and LONGHAUL as the two longest
chassis in the set, so "a hauler carries more than a SKIFF" is already in the vocabulary
the generator speaks.

---

## Note: a vestigial field is spreading

Every mined material carries `w: 1, h: 1`. Those fields are left over from the retired
spatial inventory — [[Inventory]] settled *"every item is one slot, no footprints, no
rotation, no Tetris packing"*, and `src/inventory/grid.js`, the only code that reads them,
has **no live consumer** (one prototype and two gates). The inventory gate's
`RETIRED_FIELDS` list forbids `gridW` / `gridH` but not `w` / `h`, so new items keep
inheriting them. Recorded rather than changed, since the existing four salvage materials
carry them too and it is a catalog-wide decision.


## Walker-gated activation (2026-07-23)

Mac, two briefs the same day. First: "extraction zones function like attack
zones. Only you can activate if in walker form" -- built as walk-in
auto-arming. Then the clarification: "I still wanted the begin extraction.
Just only prompt during walker form." The button stays; the WALKER is the
key.

The landing design: the ACTIVATE EXTRACTION prompt, the begin branch, and
the action-button 'extract' icon all show and fire in the grounded,
fully-morphed walker ONLY -- gated on `isGroundedWalker()`, a new
surfaceWorld predicate that the encounter seal's `canFight` now also reads,
so what "the walker" means is one truth across all four surfaces and none
can offer what another would refuse. The rover, the ship, and the on-foot
figure see no prompt and cannot begin; you morph first, then begin -- the
button never transitions the form for you (forceWalker is off the begin
path; it survives on the __forceWave debug hook). The 2026-07-22
any-ground-form + forceWalker design and the brief walk-in variant are both
superseded. Between-wave controls and the walk-out auto-recall are
untouched throughout.

Gated in extraction-loop.test.mjs (the one-truth predicate law, the
walker-gated prompt and begin, no-morph-on-begin, no walk-in trigger,
between-wave survival), plus cave-entry #3/#4 and the action-visual mode
law. Five break classes red-proven: prompt gate widened, begin gate
dropped, forceWalker reintroduced, canFight decoupled, walk-in
reintroduced.

## Refining (LIVE, Grade Arc S6)

Each raw material has a **refined** counterpart (`mat2r` .. `mint50r`,
registered items; ids + "Refined <name>" display names LOCKED as-is, Mac,
2026-07-24) produced at the WORKSHOP: tier gated by the room's grade,
ratio 5:1 through A, 4:1 at S, 3:1 at S+, all-or-nothing through the
CARGO-capped hold. Refined stock is what the weapon forge spends
([[Grade System]]).
