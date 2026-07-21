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
