# Extraction — Visual Design

**Status:** MOSTLY BUILT (2026-07-20). **The loop runs in the real game.** The
node (`a6d2815d`, `91bd740d`, `eddbdf5e`), the extractor and its descent
(`40eb9e78`), and the wave rounds with payout (`a551826c`) are all in
`surfaceWorld.js`. Place it on a seam, it falls and latches, the deposit seals,
waves come, and a survived wave pays 3 units and offers NEXT WAVE or RECALL.

**Two things are still prototype-only:** the per-wave COUNTDOWN (beat 5) and
DRAG-TO-RECALL (beat 8 — recall is a plain tap today). The seal (beat 6) happens
but still raises the CYAN wall, so a wall you raised yourself looks like one you
walked into. Every constant below is either taken from code
that ships or proposed against it, and marked which.

> **PLACEMENT, LEARNED THE HARD WAY.** The node first shipped 260-600 world units
> from the landing point and Mac reported it as never spawning. It was spawning on
> every eligible body; at the surface's own ZV of 1.25-1.45 a phone shows only
> **~124-172 world units** either side of the rover, so it sat two to three
> screens away in a hash-chosen direction with nothing pointing at it. Retuned to
> 110-250. **Anything meant to be found from the landing point must sit inside
> roughly 250 units or carry its own long-range marker.** This will bite again.

Companion to [[Extraction & Materials]] (the rules) and [[Surface HUD]] (the
frame). This doc is only concerned with **what the player sees**.

---

## The governing idea

> **Cyan is what the world does to you. Amber is what you do to the world.**

The surface already speaks cyan for encounters: idle zones show a cyan holo ring,
sealed arenas raise a cyan energy wall (`#7de8f3` throughout, `surfaceWorld.js`
2163 and 3342). That colour means *something has taken an interest in you.*

Amber is the player's own colour. It is the HUD, the action button, the cockpit,
the vessel's own warning language. Every amber thing on screen is a thing the
player owns or operates.

So an extraction site is amber **because the player brought it**, and the fights
it summons are cyan **because the planet sent them**. When the wall goes up in
amber, the player is looking at a wall they built. When it goes up in cyan, they
walked into something. Two identical mechanics, two opposite authorships, and the
colour carries it without a word of UI.

This is the single rule everything below serves. Where a choice is arbitrary,
resolve it by asking which of the two is speaking.

---

## Beat 1 — The seam, seen from the air  ✅ BUILT

**When:** ship form, free flight, not arriving or taking off.
**Precedent:** the encounter BEACON, `surfaceWorld.js` 2172-2190.

Encounter zones already plant a tall tapered column at their centre while you are
airborne — 84 world units, a gradient from transparent at the ground to
`rgba(125,232,243,0.75..1)` at the tip, with a glowing cap of radius `5.5 + 2.5 *
pulse`, breathing on `sin(nowT / 600 + key % 7)`.

A deposit uses the same silhouette in the opposite colour, and it should be read
as a *different kind of thing* at a glance:

| | encounter beacon | deposit beacon |
| --- | --- | --- |
| colour | `rgba(125,232,243,…)` | `rgba(247,179,77,…)` |
| height | 84 world units | **62** — lower, less assertive |
| taper | smooth gradient to tip | **three stacked segments** with dark gaps |
| tip | round glow cap | **flat bar**, wider than the column |
| breathing | `sin(nowT/600)` | **`sin(nowT/900)`** — slower, patient |

The segmenting is doing real work. A smooth column reads as energy; a segmented
one reads as a *measure* — a gauge with marks on it — which is what a seam is.
Three segments also gives a free channel for richness later: light one segment per
material tier, so a Mint-50 seam eventually shows three lit bars and a Mat-2 shows
one, and the player learns to read value from altitude.

**Do not** show both beacon types with equal weight. The cyan one is a threat and
should stay brighter. If a deposit and an encounter are on screen together, the
player should feel the encounter first.

---

## Beat 2 — The seam, on foot  ✅ BUILT

**When:** on foot or grounded morph.

> Built as a **polyline of projected world points**, not an ellipse — 48 segments,
> each sampling `w2sG` (which reads `elevAt` at that footing) so the ring RIDES THE
> RELIEF. An ellipse floats over hills and reads as an overlay; this reads as a
> place. The grade ticks and the stake each stand on their own patch of ground for
> the same reason.
**Precedent:** the idle holo ring, `surfaceWorld.js` 2163-2170.

Idle encounter zones draw a cyan ellipse at the true arena radius —
`ellipse(zx, zy, rx, ry)` where `rx = z.radius * ZV` and `ry = rx * T_CT`, so the
camera tilt squashes it into the ground plane. Alpha `0.3 + 0.18 * pulse`,
`lineWidth 1.5`.

The deposit ring is the same projection with three differences:

1. **Amber**, `rgba(247,179,77,…)` at the same alpha band.
2. **Dashed**, not solid. `setLineDash([14, 10])` in *world-scaled* units, so the
   dashes stay the same physical size as you zoom. A dashed boundary reads as
   permeable, which is exactly the contract: you may cross it freely, and it is
   not holding you.
3. **Slowly rotating**, one revolution per ~40s, by advancing `lineDashOffset`.
   The encounter ring breathes; this one *turns*. A survey marker, not a threat.

Inside the ring, on the ground plane, a **grade field**: a scatter of small amber
tick marks, denser toward the centre, each one a 2px world-anchored dash with a
tiny elevation lift so it hugs terrain. Count scales with the seam — roughly one
tick per unit of deposit, capped around 24. This is the only diegetic readout of
how rich the seam is *before* you commit, and it should be legible at a glance
without a number.

At the exact centre, a **survey stake**: a single thin amber post, ~7 world units,
with a small horizontal crossbar near the top. No glow. It is a physical object
someone hammered in, not a projection — and it is what the extractor will latch
to. It stays after the seam is spent, which is how a worked-out site is
recognisable from a fresh one at distance.

> **A spent seam keeps its stake and loses its ring and its ticks.** The stake
> alone, standing in bare ground, is one of the most useful landmarks the surface
> can have: it means *I have been here.*

---

## Beat 3 — Approach and arming  ⬜ PROTOTYPE ONLY

The action button reglyphs when the player is inside the ring. Per
[[Extraction & Materials]] it is `renderActionButton`'s third mode.

**The glyph:** not a pickaxe, not a drill. A **downward chevron over a flat
line** — the universal "put this here" mark, and a shape that already rhymes with
the descent it triggers. It should sit in the same weight as the existing combat
and idle glyphs.

**On the ground, on approach:** the ring's dashes accelerate their rotation as the
player nears the stake, from ~40s per revolution at the rim to ~8s at the centre.
Nothing is written; the site simply becomes more alert as you close. This is the
cheapest possible "you can do something here" signal and it costs no screen space.

**Tap.** The moment the input lands:

- the ring stops rotating dead, and snaps from dashed to **solid** over 120ms
- every grade tick brightens to full and holds
- a single soft amber ground pulse leaves the stake outward at ~600 world units/s,
  crossing the ring and dying just outside it

Then, nothing, for about 400ms. **Hold the silence.** The player has committed and
the sky has not answered yet. That gap is the whole reason the descent lands.

---

## Beat 4 — The descent  ✅ BUILT

**Duration:** 1.6s, eased `1 - k²(3-2k)` (smoothstep), matching the prototype.

This is the most important single shot in the loop and deserves the most care.
It is the moment the player's decision becomes irreversible, and it should feel
**heavy, mechanical, and slightly too fast at first.**

**Staging, in order:**

| t | what happens |
| --- | --- |
| 0.00 | a hard amber point appears at the top of frame, small and bright |
| 0.00–0.55 | it falls *fast* and roughly linearly, growing. No sound cue yet — it is still just a light |
| 0.55 | **retro burn**: the underside blooms, a wide soft amber flare, and the fall visibly breaks |
| 0.55–1.35 | deceleration. The body resolves out of the glare — plating, legs folded, the shape readable for the first time |
| 1.35–1.55 | the last few units, almost hovering. Legs unfold and reach |
| 1.55 | **contact.** Dust ring, screen kick, the stake is swallowed by the chassis |
| 1.55–1.60 | settle: a small downward compression and rebound in the body, ~6% |

**The shadow.** From `t=0` the extractor casts a dark ellipse on the ground,
directly under it, scaling from tiny to full as it descends —
`ellipse(bx, by, s*(1-z*0.5), s*0.4*(1-z*0.5))`, already in the prototype. This is
what sells the altitude. Without it the thing is a sprite sliding down the screen;
with it, the ground is real.

**The beam.** A soft amber column from the extractor to the ground, alpha rising
with proximity. Not a tractor beam — a *landing light*. It should look like the
machine is looking at where it is about to be.

**Dust.** On contact, a fast ground ring: 12-16 short radial streaks, amber-lit on
the inner edge and unlit on the outer, thrown out over ~350ms and settling. Biome
tinted — the ICE biome throws pale glitter, SCORCHED throws dark ash, VERDANT
throws torn ground. This is a cheap and enormous win for making planets feel
different, because it is the one moment every planet shares.

**Camera.** A single downward kick of ~4px on contact, recovering over 250ms. Do
not shake. A shake says "explosion"; a kick says "mass."

---

## The extractor itself

It must read as **the same industry as the mothership.** Use the vessel's own
material ramps (`vessel.js` 45-58): `STEEL` `[24,24,28] → [150,153,158]` for
plating, `DARK` for shadowed structure and the underside, `RUST` sparingly on
edges and feet. Amber is a *lighting* colour on it — emissive strips and the
warning band — not a paint colour. The chassis is grey. It is a working machine.

**Silhouette, bottom to top:**

- **FOUR legs**, splayed, folded flat against the body in flight and reaching on
  approach. Three not four: three is unmistakably a machine that landed, four
  reads as a table. Wide stance, roughly 1.6× the body width, so it looks planted.
- **A low hexagonal body**, wider than tall, dark-plated, with a single amber
  warning band around its waist. This band is the HP readout — see below.
- **A short vertical mast**, offset slightly from centre so the shape is not
  symmetrical and reads as engineered rather than decorative.
- **A slow-turning head** at the top, a flat wedge, that tracks toward the nearest
  enemy during a wave and rests facing the player between waves. This single
  animated detail will do more for the machine feeling alive than any amount of
  surface detail.

**Scale:** the body about 2.5× the on-foot figure's height, the full machine with
mast about 4×. Big enough to be cover, small enough that the arena does not
revolve around it. Zones run 130-200 world units in radius (`encounterZones.js`
118-119), so the extractor should occupy roughly 8-10% of the zone diameter —
present, not dominant.

**Idle animation while latched:** a slow vertical piston in the mast, ~1.1s
period, and a faint amber pulse travelling *down* the mast into the ground on each
stroke. The player should be able to tell it is working from across the arena
without looking at a number.

---

## Beat 5 — The countdown  ⬜ PROTOTYPE ONLY

Per Mac: the warp countdown's own grammar. Timings from
`warpTransition.js` TUNE: `labelHold 760ms`, `tick 640ms`, digits 3→1,
`pulseDepth 0.26`, `pulseRate 11`, ring pulse over 0.5s.

**What is reused exactly:** the label flicker-in, the hold, the three digit ticks,
the per-tick scale pop, the charge gauge filling underneath.

**What changes, and must:**

- **Colour.** The warp countdown is `PALETTE.accentBright` on a dark screen; this
  is amber on a lit world. Drop the digit alpha to ~0.85 and let terrain read
  through it. This is not a full-screen event and must not pretend to be.
- **Position.** Warp centres its digits. Extraction should place them **over the
  extractor**, world-anchored, so the countdown belongs to the machine rather than
  to the frame.
- **The ring pulse leaves the extractor**, not the screen centre — one amber ring
  per tick, expanding to the zone radius and dying there. On the third tick it
  reaches the boundary at the exact moment the wall goes up.

That last detail is the one worth protecting. Three rings, each reaching a little
further, and the third one *becomes* the wall. The countdown physically builds the
thing that traps you.

---

## Beat 6 — The seal  ⚠️ BUILT, BUT AS THE CYAN WALL

> **The seal happens; the amber styling does not.** `startExtractionWave()` sets
> the same `arena` object an encounter uses, so the wall that goes up is the CYAN
> one, snapping in over 0.4s. Mechanically correct, visually wrong: the colour
> contract says a wall you raised yourself should be amber and should RISE. This
> is the largest remaining gap between the doc and the build.

**Precedent:** `surfaceWorld.js` 3342-3369, and this should match it structurally
so the two read as the same technology.

The cyan wall is: `globalCompositeOperation = 'lighter'`, an outer ellipse at
`rgba(120,232,243, 0.5*pulse)` `lineWidth 3`, an inner at
`rgba(180,250,255, 0.3*pulse)` `lineWidth 1.5` at `0.97` radius, a containment
fill at `0.06*pulse`, snapping in over 0.4s, pulsing on `0.6+0.4*sin(nowT/120)`.

The amber wall is **the same construction in amber**, with two deliberate
differences:

1. **It rises rather than snapping.** The cyan wall snaps in over 0.4s because you
   were ambushed. The amber wall should climb from the ground over ~0.6s, alpha
   and height together, because it was raised on purpose. Same end state,
   different arrival.
2. **A slower pulse.** `0.6 + 0.4*sin(nowT/180)` rather than `/120`. The cyan wall
   is agitated. Yours is steady.

**The strike flash** (already prototyped): when the player hits the boundary, a
bright arc at the contact point, ±0.35 rad, decaying over 350ms. Keep this for
both wall types — it is the only thing that makes a wall feel like a surface
rather than a drawing.

**Camera.** Encounter seals already push tilt from `TILT_EXPLORE 0.92` to
`TILT_COMBAT 1.14`. Extraction should do the same, and by the same amount. A fight
is a fight; the framing should not care who started it.

---

## Beat 7 — The wave, and what the extractor does in it  ✅ BUILT

> **The wave comes for the MACHINE.** Enemies walk toward the extractor once it is
> down (a falling one is not yet a target -- there is nothing to defend until it
> lands), and slams that land on it take 14 off its health. Destroying it abandons
> the seam and keeps every unit already pulled.
>
> That inversion is the beat: defending stops being a survival problem and becomes
> a POSITION one. You are not staying alive, you are keeping them off something
> that cannot move, and standing in the wrong place is the mistake rather than
> being slow.

Enemies target the extractor rather than the player, so the visual job is to make
**damage to the machine legible from anywhere in the arena.**

- **The waist band is the health bar.** Full amber at 100%, shading through to a
  hard red at 0, in four visible steps rather than a smooth gradient — steps read
  at distance, gradients do not.
- **Impacts** knock a short white flash into the band and a small physical jolt
  into the body, ~3% scale, recovering fast.
- **Below 40%**, one amber strip on the body starts guttering — flicking off and
  on irregularly. Below 20%, sparks fall from the mast joint. The machine should
  visibly deteriorate, because the decision to push on is only interesting if the
  cost is visible.
- **The head stops tracking** below 20% and hangs. That single change will read as
  "it is dying" more clearly than any bar.

**The seam drain.** Each wave survived pulls its units. Show it: on payout, three
or four amber motes rise out of the ground at the stake, spiral once around the
mast, and vanish into the body. Simultaneously, remove that many ticks from the
grade field. **The ground visibly empties as you work it.** By the fifth wave the
field should be nearly bare, and the player should have noticed without being
told.

---

## Beat 8 — The downtime  ⚠️ PARTLY BUILT

> The wall drops and the button offers NEXT WAVE or RECALL. **Recall is a plain
> TAP today**, not the drag gesture -- so the cheap action and the exit share one
> control with no friction between them, which is exactly what the drag was for.

The wall drops over ~0.5s, falling rather than fading, and the dashes return.

This is the decision beat and it should feel **quiet**. Everything that was
pulsing stops pulsing. The head turns to face the player. The countdown gauge
clears. The only motion in frame is the mast piston and the remaining grade ticks.

**On the HUD:** the wave pips, the payout, and DRAG TO RECALL under the button.
Per Mac, recall is a drag; the pull ring fills as the finger travels and the label
flips to RELEASE when armed.

The one addition worth making here: as the drag arms, **the extractor's amber
strips begin to pulse in sync with the pull ring**, and the legs visibly tense. The
machine should look like it is preparing to leave before the player has committed
to leaving. That feedback is what makes a drag gesture feel like operating
something rather than swiping a menu.

---

## Beat 9 — The launch  ⬜ PROTOTYPE ONLY

The mirror of the descent, and deliberately **faster** — 1.4s against 1.6s.
Arriving is a decision; leaving is a retreat.

| t | what happens |
| --- | --- |
| 0.00 | legs snap in, hard, with a visible jolt through the body |
| 0.00–0.15 | a compression crouch, ~10%, and the amber strips go to full |
| 0.15 | **ignition**: the underside blooms, dust is thrown outward and *away* in a hard ring |
| 0.15–0.75 | it climbs slowly at first, `k²` accelerating, mast still piston-ing down |
| 0.75–1.40 | it accelerates out of frame, shrinking to a point |
| 1.40 | gone. The stake is still there. |

**What stays behind matters more than the launch.** The dust settles over ~1s. The
grade field is thinner, or empty. The stake stands. If the seam is spent, the ring
does not come back.

That final frame — bare ground, a stake, settling dust — is the punctuation on the
whole sequence, and it should hold for a beat before the player is free to move.

---

## What this needs from the renderer

Nothing exotic. Every element above is achievable with what `surfaceWorld` already
does:

- world→screen via `projX(x)` / `projY(y, elevAt(x,y))`
- ground ellipses squashed by `T_CT`, sized by `ZV`
- height via `T_HS`
- `globalCompositeOperation = 'lighter'` for the glows
- the existing dust/particle and screen-flash machinery from the combat beats

The genuinely new work is the extractor's own sprite or voxel body, its leg and
mast animation, and the grade field. Everything else is a recolour and a retime of
things that ship today.

---

## Open

- **Does the extractor persist between placements?** If it is one object the
  player owns, damage should carry, and repair becomes a glint sink. If it is
  consumable, destruction is a real loss and the visual deterioration matters more.
- **Gas giants.** No surface, so no stake and no ring. If they ever carry a
  material it needs a wholly different sequence, probably suspended rather than
  landed.
- **Multiple extractors.** Everything above assumes one. Two would change the
  camera, the wall, and the whole read of the arena.
- **Night.** [[Surface Loop]] has a day clock. An extraction at night is a
  completely different image — the amber becomes the only light source — and is
  probably the best-looking version of this. Worth designing deliberately rather
  than inheriting.


---

## Superseded by the bake (2026-07-22)

Three details in this document were written against the canvas-primitive extractor and no
longer describe what ships. The design intent behind each survived; the implementation did
not.

**Three legs became FOUR.** The original argument — three reads as *landed*, four reads as
furniture — holds for a single authored view and fails for a billboard. At 8 baked yaws a
three-legged machine presents a different silhouette at every angle and looks like it is
toppling at several of them. Four is rotationally stable, which is what the format needs.

**The waist band became a RING of four segments.** A bar across the front is invisible at
three of the eight yaws. The band still reads health in four hard steps, and it still
gutters below 40% and hangs its head below 20% — but it does so from any angle.

**Head tracking is GONE.** It was drawn while rendering, which was fine for primitives; for
a sprite the baked yaw index selects one of 8 WHOLE-BODY views, so tracking a target span the
entire machine on the spot. A latched extractor is bolted to the ground. Its facing is now
fixed at placement and derived from the SEAM'S key, so the same deposit always stands it the
same way round and returning to a half-worked seam does not show it mysteriously turned.

Animating only the head would need it as its own bake axis — 8 body yaws x 8 head yaws, 64
rows — which is not worth it for a detail read at sprite size.

**Added since:** the extractor now carries its own friendly HUD bar directly under the
player's, same geometry so it reads as ours, amber so it can never be mistaken for an
enemy's, going red at the same 30% threshold. The waist band is a glance; the bar is what you
actually decide on.

See [[Surface Props]] for the record of the bake pipeline this grew from (that system
is since REMOVED; the pipeline itself lives on in the extractor and cavern bakes).
