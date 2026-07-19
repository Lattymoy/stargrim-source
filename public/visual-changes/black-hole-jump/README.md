# Black-hole jump — the collapse transition

Mac, 2026-07-19: *"the screen warps around them into a single black point and
the screen shuts off like an old screen television"*, then: *"the camera to zoom
into the black hole as it twists"*, *"author the audio"*, *"reverse the sequence
when arriving through a black hole"*.

`sequence-in.png` / `sequence-out.png` are the two directions left to right.
The frame being eaten is a real space view (starfield, bodies, orbit rings, the
live `blackHoleField` render), so what is tuned is what ships.

## IN — falling through (MAC-LOCKED tuning, 1.54s)

| phase | measured (lit span) |
| --- | --- |
| the view you are leaving | 99.5% x 99.7% |
| space bending, camera driving in | 99.7% — EASE 6 holds the frame late |
| the spiral | 37.6% x 73.6% |
| the singularity | 5.3% x 9.6%, centred on the hole |
| the CRT loses its vertical | **1.7% tall x 45.2% wide** — a scanline |
| the flyback flash | mean 14.53 — brighter than the source frame |
| dead screen | fully black |

## OUT — arriving (the same sequence reversed)

One time reversal at a single read point, so the two directions cannot drift
apart. Measured mirror: `black -> dot -> a 66% line -> point -> 99.7% ->
99.5%` — the set powers on, the scanline snaps open, space unwinds back out.

## The camera push



`ZOOM` drives the view INTO the hole across the drag, baked into the buffer the
rings sample so the swirl and the approach are one move. Measured at mid-drag,
lit-pixel median radius from the singularity: **53.6px at ZOOM 1 -> 59.1 at 1.9
-> 66.6 at 3.2** (p90: 157 -> 172 -> 193). The content genuinely pushes outward
past the camera.

## Audio — nine stems, dread-shaped

The ending's "high pitchness" had one main author: `bh-static` measured a
**10,153 Hz centroid with 95.9% of its energy above 2 kHz**. It is gone,
replaced by a deep void hum (133 Hz) and a dark power-down (104 Hz); the
rendered ending now measures **255 Hz**.

Dread is a shape, not a texture. Every buildup stem fades to silence in its tail
and all of them END on the collapse, leaving a HOLE the impact erupts out of.
Measured in the rendered mix: the hole sits **-7.0 dB below the build**, the hit
comes **+13.7 dB out of it**, and the loudest moment of the whole mix lands at
**1.994s against a 2.00s edge**.

Full detail in [[Sound]]; timing pinned by
`test-harness/tests/collapse-audio.test.mjs` (32 asserts).


## Locked, 2026-07-19

Mac's COPY block is in `COLLAPSE_TUNING` verbatim: fast (1.54s), chunky
(RINGS 6), hard-twisted (TWIST 6), bright (GLOW 2), long ghost (AFTERGLOW 0.6).
The audio was REGENERATED to 1.65s to match — the first pair was authored
against the old 2.09s sequence and its CRT snap would have landed after the
screen was already dead.

Two notes for Mac, neither changed without his word:

- **PULL 0.5** means the rings stop at 23–71% scale when the drag ends, and the
  POINT phase then hard-cuts to the pinprick. That reads as a SNAP into the
  singularity rather than a smooth arrival. It may well be the intent — flagged
  so it is a choice, not an accident.
- **AFTERGLOW's knob is mis-scaled, mine not his.** The condition is
  `dotU > 1 - AFTERGLOW*3`, so anything above ~0.33 makes the ghost run for the
  ENTIRE dot phase and the top half of the slider all behaves identically. At
  the locked 0.6 the phosphor wash is on throughout, which is what puts the
  flyback flash above the source frame's brightness. The knob wants rescaling to
  0..1 of the dot phase — a change to the KNOB, not to his value, on his word.
