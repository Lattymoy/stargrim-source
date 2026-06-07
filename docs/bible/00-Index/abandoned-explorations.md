# Abandoned explorations

Things tried and deliberately **not** built (will not be revisited as-is). Deferred
work stays in its originating system doc with a status flag instead.

See parent: [[Dashboard]].

## Star: solar flares (prominence loops) + binary system

**What:** Two cosmetic star detail features. (1) Animated prominence loops erupting
off the limb and arcing back to a footpoint, rolled per seed on erupt/peak/fade
lifecycles. (2) A cosmetic interacting binary (`renderBinary`): donor + dense
accretor with a mass-transfer stream and accretion disk. Both went through several
fidelity passes, the last rebuilding them from the body's own granulation + ramp +
density pipeline.

**Why killed (2026-05-30):** Even rebuilt from the surface plasma system, neither
held the pixel-art fidelity bar of the star body itself. Mac's call: remove both,
lock the star on its surface detail (granulation, sunspots, corona, crust, pulse).
Code removed from `star.js`, `binaryStar.js` + `binary-capture.mjs` deleted, editor
BINARY body removed. The surface flare-speck brightening (`FLARE_*` tuning) is part
of the locked surface and stays.

## Top-down 8-direction character sprite (detailed + featureless-blob)

**What:** An exploration toward an omnidirectional top-down character (Phantasy Star
Online / Draft of Darkness feel) to replace the side-on rig on the surface. Explored a
shallow vs steeper camera tilt; a slim, dark-outlined, moody "Draft of Darkness" detailed
sprite; and a featureless "slim pixel-blob" direction (a 12-option selection grid; Mac
picked the lanky silhouette + noisy treatment), mocked up across all 8 facings.

**Why killed (2026-06-07):** The rig (`crew-rig.mjs`) is strictly a side PROFILE
(single-eye face, planar arm IK, `scale(facing,1)` flip) - it cannot rotate, so true
8-direction means authoring ~4 bespoke new views (front / back / diagonals), each with its
own idle / walk / weapon poses. Mac pivoted to the **billboard** instead: movement goes
omnidirectional while the sprite stays side-on and flips L/R toward heading - zero new art,
reusing the whole existing rig. Shipped as the `movement-prototype` billboard + the
integrated movement tester in the starfarer editor. The 8-dir sprite is not being built.
