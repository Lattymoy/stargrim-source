# Codebase Audit — 2026-07-22b

**Status:** REFERENCE. Scoped to the sprite-bake work: the extractor model and atlas, the
runtime morph bake, and the surface prop system end to end. Every figure measured against
source rather than against the commit messages that produced it.

```
src modules   160        src lines   66,293
bible docs     70        gates            68
```

Prior: [[Codebase Audit 2026-07-22]] · [[Cavern Audit 2026-07-20]]

---

## 1. The headline: my audit instruments produced two false REDs

The recorded lesson in this repo is *probes that measure nothing always pass* — false
green. This audit hit the mirror image, twice in one pass, and it is worth writing down
because the failure is easier to trust and therefore more dangerous.

**False red 1.** A probe asserted `propsNear` is called in the render pass. It reported
ISSUE. The call exists; prettier had split it across lines and the regex expected one.

**False red 2.** A dead-state probe flagged fourteen module-level names as written but never
read, including `CD_TOTAL`, `BIOME_TO_CELESTIAL` and `propCache`. All fourteen are live. The
regex counted a `const X = ...` **declaration** as a write, so any name declared once and
read once scored as dead.

Neither was a code defect. Both looked exactly like one.

> **The rule this produces:** an instrument's own claim needs the same scepticism as the
> code it audits. A red from a fresh probe is a hypothesis, and the first thing to check is
> the probe. Confirm by reading the source at the line the probe names before recording
> anything as a finding.

Everything else in the sweep came back clean: the extractor state machine has no state read
that is never set, every `biome:kind` the scatter requests exists in the baked atlas, the
manifest's variant count matches the bake, and all four new gates are registered.

---

## 2. What is baked, and what that bought

Three sprite bakes now exist, in two different shapes.

| bake | when | why that shape |
|---|---|---|
| extractor | build time (`tools/extractor-spritebake.mjs`) | one authored machine, finite |
| props | build time (`tools/prop-spritebake.mjs`) | fifteen authored sculpts, finite |
| morph | **runtime** (`src/morph/morphBake.js`) | `generateMorphSpec(seed)` is procedural — there is no finite set of bodies to bake, so it bakes once when the spec is known |

The morph case is the one worth remembering. **You cannot bake at build time what is
generated per player.** The answer was not to abandon the bake but to move it to load time,
and it cost ~475ms once against 0.847 ms/frame for the walker and 1.230 for the ship.

### The measurement that justified it

```
buildWalker   0.847 ms/frame   386 faces   ~5.1% of a 60fps budget
buildShip     1.230 ms/frame   414 faces   ~7.4% of a 60fps budget
```

Both ran inside the render pass every frame while the body never changed. A ten-minute
surface visit rebuilt the identical body 36,000 times.

### The morph bake cannot serve every frame

The live path passes pitch, roll and per-wheel suspension — continuous terrain response that
is not an axis of the atlas. The blit is gated on near-neutral pose and the live build runs
otherwise.

**This is the correct division, not a compromise.** On broken ground the rebuild is what
makes the machine respond to terrain at all; replacing it with a static frame would flatten
exactly the animation that matters.

**Still unverified:** the hit rate. `morphHitPct` rides `flightDebug` and cannot be measured
headlessly — it depends entirely on terrain roughness under the player. **A bake that never
hits is 5.7 MB of nothing.** This is the single largest open question in the sprite work.

---

## 3. The palette-index technique, and what it unlocked

I claimed early in this arc that the vessel could not be baked because `applyPaint()` picks
its livery at runtime. **That was wrong**, and the correction is now the foundation of the
prop system.

Bake **indices**, not colours, and look the palette up at draw time. Proven in
`tools/palette-bake-proof.mjs`: one extractor cell is 4,244 painted pixels using ten
ramp:step pairs, and a palette swap repainted 3,171 of them with zero faces re-rendered.

The reason it works was already in the codebase and I had read it: every face records
`f.src`, its SOURCE ramp identity, precisely so `applyPaint` can remap ramps and restore the
authored baseline byte-for-byte. The bake needs exactly that field.

Applied to props, this is what makes 58 colour variants affordable on one atlas.

**Revised standing position:**

| | bakeable? |
|---|---|
| enemies | already baked, sitting unused in `public/foes/` while the surface draws primitives |
| vessel | yes, via indices — 4 designs x 8 yaws, livery still runtime |
| morphs | yes, by quantising the transform (done) |
| planets | no finite set — generated per seed. But they have **no render cache at all** and are regenerated every frame, so the win there is runtime render-to-texture per body |

> The planet claim is **UNVERIFIED**. It came from a single grep for "cache" in one file
> that returned nothing, which is precisely the false-absence failure this project keeps
> recording. Treat it as a hypothesis until someone reads the render path.

---

## 4. Two bugs the gates caught that review did not

**The extractor's launch animation could never play.** The cell picker read
`E.state === 'launching'`; the code sets `'rising'` — a parallel session named it, and I
reached for the PROTOTYPE's word instead of the source. The machine would have sat in its
idle frame as it climbed away, silently. Caught by the assertion that every state read is a
state set.

**The extractor span on the spot.** Head tracking fed the sprite's yaw index, but that index
selects one of 8 WHOLE-BODY views — so "track the nearest enemy" rotated legs, feet and
chassis around a machine that is bolted to the ground. Fixed at the root by removing head
tracking entirely and fixing the facing at placement, derived from the seam's key so the same
deposit always stands it the same way round.

Both are the same class: **a name or a value being plumbed into something it does not mean.**

---

## 5. Verification standard: byte-identity

The morph bake is gated as **byte-identical** to the live render — 8,064 of 8,064 pixels,
zero differing, with a floor on painted pixels so a blank-vs-blank match cannot pass.

This is the standard the other bakes should be held to and currently are not. A bake that
draws something *believable* but subtly different looks right in a screenshot and is wrong in
motion, and nobody ever finds it.

Two failures found by measuring output rather than trusting it:

- The first morph bake painted 184 pixels across 184 cells — exactly one each.
  `renderRoverSprite` reads `o.scale`; without it every vertex goes NaN and a cell collapses
  to a point. **Every option the live path passes must be passed to the bake.**
- The second looked fine and was still wrong: a guessed 96x112 cell against a live buffer of
  96x84, so the machine sat at 2.7% coverage. Right pixels, wrong frame.

---

## 6. Gate honesty

Four gates were added this arc (`prop-bake` 19, `prop-scatter` 16, `prop-palette` 9,
`morph-bake` 16). Each was proven red against a real break before being trusted.

**That mattered more than once.** Two of my first break attempts PASSED, and the gates were
right both times: I floated one box of a boulder that had another still touching zero, and
killed the ice landmark's glow while ice clutter still emitted. **A gate is not proven by a
break that does not break anything.**

Separately, one gate failure was my own test being wrong: I asserted rock tolerates more
slope than plants using a gradient above BOTH thresholds, having reasoned about the raw
gradient when slope is measured across a 12-unit cross.

---

## 7. Standing issues

| | |
|---|---|
| morph bake hit rate | unmeasured; needs in-play observation |
| enemy atlas | baked, committed, and unused — surface draws primitives |
| planet render cache | claimed absent on one failed grep; unverified |
| scorched props | near-black on near-black ground, glow carrying everything |
| ice variants | can resolve warm sand or purple |
| spot-snap vs crossfade | (pre-existing) documented in the extraction arc |

---

## What this audit did not cover

Combat, dungeon, station, interiors, audio, and the whole UI layer. This was scoped to the
sprite-bake work. The last whole-repo pass is [[Codebase Audit 2026-07-22]] and its coverage
finding — that import-scanning understates gate coverage because it cannot see through one
module to the next — still stands.
