# Codebase Audit — 2026-07-20

**Status:** REFERENCE. Second whole-repo audit, scoped against the 21 commits since
[[Codebase Audit 2026-07-19]] so it looks for new faults rather than re-reporting old
ones. Every figure is measured.

```
src modules   139        src lines   59,565
bible docs     62        gates           43
```

---

## 1. The headline: the render path had no gate, and every reported bug was in it

Mac reported three faults in wreck rendering: wrecks drawn far too large, not scaling as
you approach, and the fire frozen. Counting assertions by layer explains why they all
survived to the point of being noticed by eye:

| layer | file | assertions |
| --- | --- | --- |
| placement | `wreckSites.js` | 22 |
| geometry | `wreck.js` | 76 |
| **render** | `surfaceWorld.js` | **0** |

The geometry was provably correct the whole time. It was being **drawn** wrong, and
nothing looked at the drawing. This is the same shape as the previous audit's finding —
an assertion that never runs against what it forbids — one step further out: no assertion
at all, in the layer where the value actually reaches the screen.

**FIXED.** `test-harness/tests/wreck-render.test.mjs` gates the three relationships whose
violation produced those bugs: the renderer takes a running clock in seconds and not the
time-of-day constant, the sprite renders at the player's own `ROVER_SCALE` rather than a
literal, and the blit scales by `ZV` so it tracks the camera. The ground anchor is also
checked to be one named constant, since the buffer row and the blit offset had drifted
apart while both were spelled `0.72` by hand.

It checks the contract at source level, because the render path is browser-coupled. That
is only worth having if written to catch the specific thing it claims to — the previous
audit found the Phaser gate was not — so all five break classes were proven red:

```
the time-of-day constant again        6/3
milliseconds passed raw               7/2
sprite scale back to a literal        6/3
blit stops tracking the camera        7/2
anchor split into two hand-typed 0.72 7/2
clean                                 9/0
```

One assertion also failed on correct code first time round: a lazy regex for the
`depthClipDraw` call stopped at the first inner `)`, because the arguments contain their
own parens. Replaced with a paren-balanced scan.

---

## 2. The materials ladder inverted its own principle

`MATERIAL_BY_TYPE` grew from two entries to five. All five are registered items with
bands, and `extract()` is wired — `surfaceScene.js` calls it on arena clear. The
substrate is sound.

The **balance rationale did not survive the growth.** Measured across 400 generated
systems:

| material | body | band | frequency | expected units / system |
| --- | --- | --- | --- | --- |
| `mat2` | moon | 6–18 | 2.15 | **25.8** |
| `iso14` | barren | 5–14 | 0.78 | 7.4 |
| `fo26` | scorched | 4–12 | 0.73 | 5.9 |
| `dex38` | ice | 3–10 | 0.82 | 5.3 |
| `mint50` | temperate | 2–7 | 0.39 | **1.8** |

The two-material version set the bands **against** frequency: *"volume comes from
frequency, not from any single moon being worth stripping."* The five-material ladder
runs **with** it. Moons are the most common body and hold the richest band; temperate
worlds are rarest and poorest. That is a **14.6x spread** top to bottom, with no price
offsetting it since every material is `value: 0`.

Recorded, not fixed. It is either a defect (temperate worlds are dominated on both axes,
so there is no reason to land on one) or a deliberate tier ladder (`mint50` as a scarce
endgame material). **Which it is depends on what materials are FOR, which is undecided**,
and tuning bands before the sinks exist is guessing.

Worth noting either way: **nothing protects whichever answer is chosen.** The assertion
*"the abundant material is thinner per body than the scarce one"* went out with the
two-material version, so the gate no longer checks any relationship between richness and
frequency.

### A stale rationale, corrected

The module header claimed barren was *"the generator's default type ... so it is the
commonest body by a wide margin"*. `let type = 'barren'` is only the **initialiser**
before a weighted roll that reassigns it in every orbital band. Measured, barren runs 0.78
per system against ice at 0.82 and moons at 2.15. Being the initialiser says nothing about
frequency. **FIXED** in the module, along with two other claims the five-material change
outdated: the header still named `tit3` as the first material, and still argued *"one
material, tuned, beats six untuned"* while five were in the map.

The [[Extraction & Materials]] doc had the same drift — it still documented the two
materials, their old bands and their old frequencies. **Rewritten** against the measured
ladder.

---

## 3. The Pixel Lock revert was clean

Reverts are a standard source of orphans, so this was checked first. Nothing survives in
code: `snapDraw`, `PIXEL_LOCK`, `pixelLock`, `RESOLUTION_COHERENCE`, `resCoherence` and
`skipActors` all return zero hits under `src/`. Both arc documents are headed **REVERTED**
with Mac's reasoning kept as the record of what was tried. No action.

---

## 4. Smaller findings

**One broken wikilink** of 1,033: a `the danger meter` link in Extraction & Materials. The
danger meter is `src/game/danger.js` and has no bible document of its own, so the link
had no target. **FIXED** by pointing at the module. Whether the danger meter deserves its
own doc is open.

**Dead exports: 62 of 821**, essentially unchanged from 64 of 803 last time, and the same
composition — documented staging (Slice 9 nav, dreadnought/freighter, `mkShipFrame`,
`spawnCrew`) rather than rot.

**Debug flags are documented.** `?rs=`, `?smoothterrain=1` and `?start=KEY` each appear in
the bible. The `__gotoWreck` capture hook does not, which is consistent with `__forceWave`
also being undocumented; both are test-harness affordances rather than features.

---

## 5. What the two audits together say

Both found the same class of fault at different depths.

The first found gates whose assertions never ran against what they forbade — a regex that
missed the simplest import form, a scan scoped to a folder rather than to its invariant.

The second found a layer with **no assertions at all**, and it was the layer where three
user-visible bugs were sitting.

The lesson generalises past regex care: **coverage should be counted per layer, not per
feature.** "Wrecks are gated" was true and useless. Placement and geometry had 98
assertions between them; the code that put the result on screen had none, and that is
exactly where every fault lived.
