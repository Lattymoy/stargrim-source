# Black-hole jump — the collapse transition

Mac, 2026-07-19: *"the screen warps around them into a single black point and
the screen shuts off like an old screen television"*, then: *"the camera to zoom
into the black hole as it twists"*, *"author the audio"*, *"reverse the sequence
when arriving through a black hole"*.

`sequence-in.png` / `sequence-out.png` are the two directions left to right.
The frame being eaten is a real space view (starfield, bodies, orbit rings, the
live `blackHoleField` render), so what is tuned is what ships.

## IN — falling through

| phase | measured (lit span) |
| --- | --- |
| the view you are leaving | 99.5% x 99.4% |
| space bending, camera driving in | 79.2% x 96.3% |
| the spiral | 17.8% x 31.7% |
| the singularity | 4.9% x 8.7%, centred on the hole |
| the CRT loses its vertical | **1.7% tall x 41.3% wide** — a scanline |
| dead screen | fully black |

## OUT — arriving (the same sequence reversed)

One time reversal at a single read point, so the two directions cannot drift
apart. Measured mirror: `1.4% -> 19.7% wide -> 31% -> 50.8% -> 84% -> 99.8%` —
the set powers on, the scanline snaps open, space unwinds back out.

## The camera push

`ZOOM` drives the view INTO the hole across the drag, baked into the buffer the
rings sample so the swirl and the approach are one move. Measured at mid-drag,
lit-pixel median radius from the singularity: **53.6px at ZOOM 1 -> 59.1 at 1.9
-> 66.6 at 3.2** (p90: 157 -> 172 -> 193). The content genuinely pushes outward
past the camera.

## Audio

`public/audio/signature/blackhole-in.mp3` / `blackhole-out.mp3` — ElevenLabs,
the [[Sound]] pipeline. IN: a sub-bass gravitational groan pitching down into a
hard CRT snap and a dying phosphor whine. OUT: the set powering on, then a swell
blooming outward as space floods back. Both 2.2s stereo (the sequence is 2.09s),
levelled to **-16.8 dB mean** to sit with the shipped warp one-shots (-15.7 /
-18.5); the raw generations came out ~12 dB hotter than anything else in the
game. Verified fetching 200 and decoding in-page.

Tuner: `prototypes/black-hole-jump.html` — PLAY / DIR (IN|OUT) / LOOP / SCRUB,
live sliders, COPY emits the tuning block.
Module: `src/space/warp/collapseTransition.js`.

**NOT YET WIRED** — the look wants Mac's eye before the port into the Runtime's
transition dispatch, per the house workflow (design -> solo-tune -> lock ->
port; the warp transition took the same path).
