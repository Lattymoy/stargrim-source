# Ship Audit — 2026-07-19

**Status:** REFERENCE. A detailed pass over the ship morph form and its generation,
completing the set with [[Generator Audit 2026-07-19]], [[Bot Audit 2026-07-19]] and
[[Buggy Audit 2026-07-19]]. Every figure measured off the live modules.

Scope: `buildShip` and `mkShipFrame` in `src/morph/rover.js`, `rollShipBody` in
`src/morph/morphbody.js`.

---

## A real defect, found and fixed: the fold popped

Stepping `s` from 0 to 1 in hundredths and measuring overall length, the ship jumped
**4.06 to 5.53 units in a single 0.01 step at s = 0.60**, in every family. For scale,
the bot's worst step anywhere in its fold is 0.484.

```
s = 0.59    length 38.99   aft-most -16.43   372 faces
s = 0.60    length 43.43   aft-most -20.60   402 faces
```

Thirty faces and four units of ship arriving between one frame and the next.

**Root cause: hard thresholds inside a continuous transformation.** `buildShip` had
five of them — one `wWRear > 0.55` and four `wNoz > 0.5` — each wrapping geometry
written in absolute coordinates. `wNoz` is `W(0.45, 0.74)`, a smoothstep, and it
crosses 0.5 at exactly s = 0.595. At that instant the engine bells did not deploy;
they *appeared*, already at full extension.

The fix is the codebase's own idiom, which the surrounding code already used: geometry
lerps from a folded source to a deployed destination under the window weight. Each
bell coordinate now grows out of the housing's own aft face (x −15.6, y ±1.5,
z 1.85–4.6), so the bell telescopes out instead of blinking on. The nacelle body got
the same treatment with a weight `nk` running 0→1 across its window.

Result:

```
                    before          after
worst step          4.439           0.617   (at s = 0.54)
face-count jumps    2               none
per family          4.06 - 5.53     0.516 - 0.838
```

That now matches the bot's fold quality (0.48–0.57).

**The deployed ship is byte-for-byte unchanged.** Hashes at s = 1 before and after,
across all three engine counts: `611a604a`, `1563a8db`, `40df380f`. Only the journey
changed, which is the whole point — the endpoint was never wrong.

---

## Health

No other defects. 4,000 genome ships built: zero throws, zero non-finite coordinates,
zero empty builds. The family law holds exactly — every family folds to L 26.20 ×
W 14.70 × H 7.47 at s = 0, regardless of dims.

---

## Generation: the best-separated families of the three forms

Dim centres (median over 30,000 seeds):

```
family     noseL  tailL   fusW   fusH   span  sweep
KESTREL     1.00   1.00   1.00   1.00   1.00   0.00
DART        1.40   1.05   0.88   0.90   0.82   0.45
LANCE       1.45   1.22   0.85   0.95   0.95   0.28
MANTA       0.78   0.95   1.08   0.92   1.32   0.12
BARGE       0.85   1.28   1.18   1.22   0.86  -0.04
```

Between-family range against within-family jitter:

```
sweep 9.07   noseL 6.86   span 5.69   fusW 3.70   fusH 3.60   tailL 3.35
```

Every axis above 3.3, topping out at 9.07. Compare the bot (1.74–4.90) and the buggy
(1.05–2.71). **No weak axis at all** — the ship has the cleanest family separation of
the three forms, and the reads are legible: DART is a long-nosed narrow interceptor,
MANTA a wide-span flying wing, BARGE a fat long-tailed hauler, LANCE the longest nose
in the set.

The standing caveat from the generator audit still applies: this is proportion, not
shape. `rollShipBody` sets dim centres and nothing else.

---

## Variant strength: all strong

Measured by face-diff against LOCKED (the instrument that works — see the bot audit's
correction for why bounding boxes and zone filters do not).

```
WING      SWEPT     reaches -17.9 aft (LOCKED -15.1), span held at 15.6
          CANARD    span 14.9, reach -17.0
          TRIFIN    fins rise to z 11.2 from 5.1, span drops to 9.3
          LIFTBODY  span 9.3, reach -18.5

TAIL      VEE       steps outboard to |y| 4.8 from 3.1
          HIGHBOOM  boom to z 13.0 from 10.5, crowds centreline to |y| 1.0

ENGINES   2         reach -20.1, wider spread |y| 5.3, 18 fewer faces
          4         reach -19.0
```

No weak variants — nothing like the bot's HUMP or TWINHORN. Every option moves the
silhouette on an axis the others do not.

---

## Blockiness has moved to the front

After the straight-edge wing work, primitive mix by section:

```
section     box  part  partT  partX  partY
FUSELAGE      0     5      0      2      0
NOSE          0     4      0      0      0
WINGS         2     9      7      6      8
NOZZLES       7     5      0      0      0
CANOPY        0     4      0      0      0
ANTENNAE      0     3      0      0      0
TOTAL        15    31      8      9      9
```

The wings are now the best-shaped section on the ship (21 tapered against 11 hard).
What is left is **NOSE, which is four boxes and nothing else**, NOZZLES at 12 hard
calls, CANOPY at 4 and ANTENNAE at 3.

The nose is the notable one: it is the most-seen part of the silhouette, it has no
rolled variation at all (per the generator audit), and it is built entirely from
axis-aligned blocks.

---

## Follow-up, same day

**The fold fix broke the family law, and shipped.** The bells were made to grow out of
the housing's *deployed* aft face (−15.6) rather than its live one, so when folded they
protruded from a housing still sitting at −13.2. Folded length went 26.20 → 29.00. It
shipped because the family law had been measured *before* the continuity fix and not
after — the invariant praised in the section above was broken in the same commit.

Fixed: the bells now ride the housing's own lerp. Folded mass is back to
26.20 × 14.70 × 7.47 for every family, engine count and wing plan.

**Only the 3-engine branch had been fixed.** The 2- and 4-engine glow faces still had
`wNoz > 0.5`. Found by the new gate, not by eye.

**New gate: `test-harness/tests/morph-fold.test.mjs`, 195 assertions**, registered in
`test:fast`. It protects both invariants across ship and bot — every family × topology ×
engine count folds to the same mass, and no fold pops. Proven red against both break
classes (70 and 5 failures respectively) before being trusted green.

The continuity assertion took two attempts. Asserting "face count never changes" failed
the bot on clean code: at m = 0.612 the foot deliberately swaps two keyed blocks for a
tapered heel/toe pair. That is a representation change, not a pop. The working
formulation is scale-free — a face-count change is a pop only if it moves the
silhouette more than the fold's own ordinary motion:

```
bot foot swap   0.746 against 0.810 ordinary   ratio 0.92   fine
ship bell pop   4.44  against ~0.6  ordinary   ratio 7.4    defect
```

That framing needs no magic number, which matters because the raw step depends on sweep
resolution: the bot's swap measures 0.746 at 100 steps, 0.369 at 200, 0.074 at 1000,
all the same event.

**NOSE and NOZZLES de-boxed.** The prow was two stacked slabs — half-width 1.5 running
to x 19.5, then 0.6 starting at 18.0 — so the "sharpening" was a step, not a taper.
Measured before and after:

```
             x=18.0   x=21.0   x=22.5   x=24.0
before         1.89     0.71     1.77     0.71
after          1.96     0.71     0.77     0.12
```

The jump back up to 1.77 was the blunt slab behind the tip. The five nozzle housings
now flare aft toward the exit and draw in where they meet the hull. Ship primitive mix
went 46 hard / 30 tapered to **36 / 39**; NOSE is 0 boxes, NOZZLES 6.

## Ranked opportunity

1. ~~**De-box the NOSE**~~ and ~~**the NOZZLES**~~ — done, see above.
3. **The nose and fuselage still have no rolled axis**, so every ship has the same
   prow at different lengths. This is the ship's version of the standing shape-vs-
   stretch gap.
