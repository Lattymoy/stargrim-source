# Instruments

**Status:** REFERENCE. Probes that measure the running game rather than reasoning about
it. Distinct from gates: a gate asserts an invariant and belongs in `test:fast`, an
instrument answers a question and is run by hand when the question comes up.

## `wreck-sightings.mjs` — is a wreck actually on screen?

**Why it exists.** The wreck spawn rate was tuned three times against arithmetic —
density x view width x rover speed — and each pass produced a confident number that did
not match what Mac saw. Density said one wreck every 19 seconds of driving; the game says
a wreck is on screen in **16% of frames on BARREN and 47.7% on LUNAR**. The model was not
describing the game.

It drives the real surface with a wandering heading (a straight line samples one corridor
and flatters or damns the rate by luck) and reports two things the arithmetic cannot:

- **Sightings** — how many frames actually drew a wreck, how many were burning, how many
  distinct sites, and the LOD split with the on-screen size.
- **Visibility** — the same frame rendered with wreck sites on and off, diffed. "Drawn" is
  a call count; this is pixels. A draw that changes nothing is not a sighting.

**The lesson it encodes:** three passes of tuning against a model cost more than one
measurement of the thing itself would have. When a number and a person disagree about
what is on screen, measure the screen.

Instrumentation is opt-in (`window.__wreckWatch`), because `renderWreckSites` runs every
frame and an always-on counter allocates per frame for nothing.

## `morph-world-res-capture.mjs` — is the morph on the world's pixel grid?

**Why it exists.** [[Morph Resolution Coherence Arc]] S0. Two reverted ancestors
argued about this from screenshots; this turns it into a number. Run-lengths of
identical colour, measured on the MACHINE REGION: a world on a strict N-pixel
grid yields runs that are multiples of N, so **a world-anchored sprite has zero
odd-length runs**. Anything else is sub-grid detail — the "high-res sprite pasted
on a pixel-art world" look.

It renders three panels (today `native`; `classic` RS2 as it ships; the whole
composite at 1/2 nearest-upscaled once) and reports ink pixels, 1px runs and odd
runs for each, plus the gallery at `public/visual-changes/morph-world-res/`.

**Two traps it is built against, both of which it fell into first.** It measures
the PRESENTED frame, never the pre-upscale buffer (at 1/N every sprite pixel is
trivially 1px and the ruler reads a false red — 906 of them). And its measurement
window snaps to the pixel lattice, because edges falling mid-block clip runs to
arbitrary lengths and the ruler then reports odd runs it created itself (61).

**It refuses rather than lies.** The machine is located by the morph post-pass's
own silhouette inks, not a typed screen box, and a frame without one reports `NO
MACHINE IN FRAME` — the first cut of this capture measured grass and looked
entirely healthy. Break-proofed by planting impossible ink values.

Run: `node test-harness/capture/morph-world-res-capture.mjs`
