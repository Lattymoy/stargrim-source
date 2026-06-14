# System Schematic Arc

**Status:** SHIPPED (module), 2026-05-30 — all 9 pieces built + harness/Playwright
verified; the only remaining piece (scene-wiring) is DEFERRED to [[Space Map Arc]]
Phase 5 (Mac-approved, see Piece 9). A from-scratch redesign of the
solar-system map (the star tier of [[Space Map Arc]]) into an Elite-Dangerous-
style **left-to-right schematic** rendered in Stargrim's detailed pixel language.
This replaces `src/space/map/starMap.js` (the current top-down orrery). One of the
primary UIs the player will live in — built to an extreme-detail standard, one
piece at a time.

Sources: [[Space Map Arc]] (the tier it replaces + the map shell it slots into),
[[Celestial Bodies]] (the `renderBody` sprites it frames + the pixel value
discipline), [[Universe Objects]] (the ecosystem band + object function it makes
legible), [[Rendering & Display]] (the buffer it draws into), [[Locked Specs]]
(ramp discipline). Reference: Elite Dangerous System Map, "Map" mode (the
schematic), NOT the 3D "Orrery".

> Labels (house style): **CANON** = Mac's stated direction, do not contradict.
> **PROPOSED** = a framework I'm drafting as the design lead, change freely.
> **OPEN** = unresolved, do not invent past it.

---

## Mandate (CANON, 2026-05-30)

> "Replace our current solar system map with a new design… replicate Elite
> Dangerous's System UI [the left-to-right Map] in our detailed pixel detail…
> go all in… one of the main UIs the player will see… be meticulous, have a
> philosophy, lead this as your own, your craft. Extreme detail is the standard."

So: the schematic Map (not the Orrery); our pixel language (not a 1:1 ED skin);
flagship fidelity; design-led and meticulous.

---

## Philosophy (PROPOSED — the spine of the craft)

**1. Schematic, not spatial — a deliberate swing.** ED's Map trades spatial truth
(real angular positions) for structural clarity (orbital order + parent/child
hierarchy + at-a-glance type/role). Our current map is the opposite: live circular
positions, poor legibility. This redesign swings fully to schematic. Where the
flight view and Orrery are honest about *where things are*, the schematic is honest
about *what the system IS* — the Punch-Out trick the bible already endorses
([[Universe Objects]] scale): honest where it reads, stylised where honesty is
useless.

**2. The schematic is a survival instrument.** Through Stargrim's lens (hardcore
survival; the universe indifferent + mostly hostile; function legible in form),
this screen is **threat + opportunity assessment** before you commit to a system.
At a glance the player must read: which worlds sit in the habitable band (the rare
green), which are scorched/frozen death, where the station is (safe harbour), where
the stargate is (the exit), and the system's danger context. This is the axis on
which we diverge from ED-as-decoration toward ED-as-instrument — *function legible
in form*, applied to the UI itself.

**3. Elite's grammar, our language — not a reskin.** ED's UI signature: a dark void
field, thin lit holographic schematic lines, clean condensed type, restrained
state-color accents, a subtle hologram/scanline texture. We honor that *grammar*,
rendered in **our** palette (cobalt/void) and 6-stop tone ramps, with **our**
celestial bodies ([[Celestial Bodies]]) as the centrepieces. Not Frontier's exact
hues — our void and each body's own light.

**4. True pixel artifact.** Everything draws into the responsive pixel buffer
([[Rendering & Display]]) — bodies, lines, ticks, glyphs — integer-scaled, crisp,
no anti-aliasing, no DOM (the editors use DOM chrome because they are tools; this
is the *game*). "Bold is the bar" ([[Celestial Bodies]]): crank the detail.

**5. Deterministic + data-honest + forward-proofed.** A pure function of the system
seed, like the rest of `src/space/`. It lays out whatever `generateSystem` produces
today (sparse: few planets, single moon, conditional station) and is forward-proofed
for when the generator grows (multi-moon, stations, rings, richer ecosystem types)
— no hardcoded body counts, no faked data.

---

## Layout architecture (PROPOSED)

A horizontal **orbital spine**: a thin lit line running left -> right.

- **Primary star** anchors the far left — a real `renderBody` star sprite, the
  brightest object on screen, the origin of the spine.
- **Bodies** hang along the spine in **orbital order** (sorted by `orbitRadius`),
  each at a node. Spacing is schematic (even-ish, legible), NOT real orbital
  distance — distance is carried by a label, not by position (the ED trick).
- **Body size** is **rank-clamped** (a compressed apparent-size curve from
  `size`), never real scale — a gas giant reads bigger than a moon, but a star
  doesn't fill the screen. Each is a `renderBody` render.
- **Moons** branch in a vertical **sub-column beneath the parent**, on short
  connector stems (the family-tree look). Forward-proofed to N moons.
- **Stations / POIs** dock near their parent body as small pixel icons (alive =
  lit, per [[Universe Objects]] form hooks).
- **Stargate** sits at the **far-right terminus** of the spine — the exit, mirroring
  its role.
- **Habitable-band wash** behind the spine tints the zones — inner scorched (warm
  wash) -> the green habitable band -> outer frozen (cool wash) — from the star
  class's ecosystem gradient ([[Universe Objects]]). The survival-instrument layer.
- **Selection + info panel** — tapping a body focuses it; a panel (right side on
  wide, bottom sheet on narrow) shows a larger render + the survival-relevant
  readout (type, distance, hazard, landability, resources — whatever the data
  carries, forward-proofed).

**Small-screen reality (CANON: PC + mobile, both first-class).** The spine is wider than a portrait
screen, so it **pans horizontally** (drag / swipe), the focused body centring; the
info panel collapses to a bottom sheet. This is the one place desktop-ED ergonomics
yield to touch.

---

## Data mapping (what the schematic reads)

From `generateSystem(seed)` ([[Space Map Arc]]):

| Schematic element | Source field |
|---|---|
| Star sprite + class ramp | `center` (`class`, `color`, `size`) |
| Body node (orbital order) | `planets[]` sorted by `orbitRadius` |
| Body sprite | `renderBody` keyed by `planet.type` -> `planetType` |
| Body labels | `planet.name`, `planet.typeName`, distance from `orbitRadius` |
| Moon sub-column | `planet.moon` (single today; forward-proof an array) |
| Station icon | `sys.station` (conditional; absent in many seeds) |
| Belt marker | `sys.asteroidBelt` (conditional) |
| Gate terminus | `sys.stargate` |
| Band wash | derived from `center.class` ecosystem gradient |

**Gap (honest):** our systems are sparser than ED's (no gravity/atmosphere/landable
flags, single moon, no multi-station, no rings yet). The schematic shows what's
there and leaves room; the survival readout grows as [[Universe Objects]] fields
land. We do not fabricate ED fields we don't have.

---

## Text system (PROPOSED — Piece 1, the foundation)

A label-dense schematic that is a real game UI needs **crisp pixel type**, and pace
has **no in-canvas bitmap font** (prototypes draw the world in canvas, UI chrome in
DOM). So the first piece is a compact pixel font drawn into the buffer:

- A tight **5x7 sans** (primary labels; a 3x5 micro for dense labels was planned but never built),
  authored to the pixel value discipline, glyphs designed at final size so scale 1
  is already legible (no scaled-down system font).
- A `drawText(ctx, str, x, y, opts)` primitive (color, scale, tracking, align).
- Lives in `src/` as a reusable module — it unblocks this UI AND quietly advances
  the bible's deferred bitmap-font item ([[Space Map Arc]] / Dashboard), reusable by
  the flight HUD and every later UI.

OPEN: whether to author fresh (lean, tuned to this UI) or port project-fist's
font. Leaning author-fresh — full control of the pixel grid, no cross-repo drag.

---

## Build plan (one piece at a time — design -> solo-tune -> lock -> next)

Discipline ([[Critical Rules]]): solo-tune each piece in a standalone prototype HTML
in `prototypes/`; bulk design forbidden; re-tuning a locked piece needs Mac's ok;
new visual treatment ships a before/after gallery.

1. **Pixel text system** — [SHIPPED 2026-05-30] `src/ui/pixelText.js`: author-fresh
   in-canvas pixel font (5x7, glyphs designed at final size; the planned 3x5 micro was never built) +
   `drawText(ctx, str, x, y, opts)` (color/scale/tracking/align). Standalone-tunable,
   harness `pixel-text.test.mjs` (15, in `test:fast`) + Playwright eye. The foundation
   every label uses; also resolves the bible's deferred bitmap-font item. (Resolved the
   OPEN font question: author-fresh, not the project-fist port.)
2. **Layout engine (pure)** — [SHIPPED 2026-05-30] `src/space/map/schematicLayout.js`
   `layoutSystem(sys, opts) -> { star, nodes, belt, gate, bands, spine, bounds }`:
   pure geometry, even-spaced bodies in orbital order + moon sub-columns, a
   piecewise radius->x map so the band wash + belt land at true orbital position,
   rank-clamped sizes. Habitable-band wash zones from the new `src/space/ecosystem.js`
   (`habitableBand` + `classifyOrbit`, the first ecosystem-gradient slice, also
   advancing [[Universe Objects]]). Harness `schematic-layout.test.mjs` (17, in
   `test:fast`): orbital order, no-overlap, moon columns, gate terminus, band
   contiguity + spatial consistency with orbit classification, bounds containment,
   sparse/empty/dense/belt forward-proofing. No rendering.
3. **Spine + bodies** — [SHIPPED 2026-05-30] `src/space/map/schematicRender.js`:
   deep-void backdrop + starfield, habitable-band wash (soft gradient + boundary
   slivers), spine line, real `renderBody` sprites (star + planets) at nodes scaled
   from native + integer-snapped, with a schematic-specific frontal lighting profile
   (`SCHEMATIC_LIGHT` LIGHT_Z/AMBIENT per body type) so type colour reads — locked
   surfaces untouched. `fitView` pure view transform (fit/fitHeight/fixed-zoom, align,
   screen-px pan). Prototype `system-schematic.html` (readable zoom + drag-pan).
   Verified via Playwright. Open polish (later pieces): type-colour pop for scorched/
   temperate, gas-giant downscale shimmer.
4. **Label layer** — [SHIPPED 2026-05-30] `drawLabels` in `schematicRender.js`:
   name / type / distance stacks in the `src/ui/pixelText.js` font, aligned rows
   above the spine. ED grammar — mixed-case names brightest, uppercase type tinted
   by per-type accent (THEME.typeAccent: scorched orange, temperate green, ice
   blue, gas gold) so the label row doubles as a colour legend reinforcing the
   band; distance dimmest. Star carries system name + class. Verified via Playwright.
5. **Moons + stations + gate** — [SHIPPED 2026-05-30] satellite sub-column below
   the spine: moons + the station share the column (station nearest the planet,
   moons below), each with a stem from the parent's bottom edge and a label beneath
   (moons grey, station teal). Gate sprite + label at the terminus (name + STARGATE
   tag). Station docking added to `schematicLayout` (folded into the moon-descent
   flow so there's no fight with the label band above the spine); moon/station/gate
   sprites added to the render bundle. Prototype switched to fitHeight zoom so the
   full column is always on-screen + horizontal pan. Harness +4 (now 25). Verified
   via Playwright (seed 6 station, seed 7 moons).
6. **Selection + info panel** — [SHIPPED 2026-05-30] `hitTest(layout, view, px, py)`
   (pure, forgiving touch radius + min-tap for tiny moons), `describeBody(body,
   layout, sys)` (pure structured readout), `findBodyById`. drawSchematic takes
   `{selectedId}` → focus ring (reticle) on the body + a bottom-anchored survival
   info panel in the pixel font. The panel's ZONE verdict comes from the star's
   habitable band via `classifyOrbit` (where the body SITS), not its type — so it
   answers "can I survive approaching this?". Accent keys off the zone (green
   HABITABLE, orange SCORCHED, blue FROZEN). Prototype: tap-to-select (tap vs drag
   via slop), tap empty to deselect. Harness +6 (now 31). Verified via Playwright.
7. **Pan / mobile bottom-sheet** — [SHIPPED 2026-05-30] pure pan helpers
   `panLimitsX` / `clampPanX` / `focusPanX(bounds, bodyX, W, zoom, {focusFrac})`
   (the centre-a-body target, clamped). Prototype gained a rAF loop: drag-pan with
   throw momentum + friction + edge-clamp, and tap-to-focus that eases the selected
   body toward centre. Info panel reworked into a full-width bottom sheet (mobile-
   first), flush to the bottom edge, zone-accent top edge, values right-aligned.
   Harness +3 (now 34: clamp range, focus centres interior bodies, focus always
   within limits). Verified via Playwright (landscape: star focus-ring + sheet +
   clamp; centring eases). Note: tall portrait framing is airy (schematic is a
   horizontal instrument) — left as-is, not over-engineered.
8. **Holographic polish** — [SHIPPED 2026-05-30] ED-grammar finish, all STATIC (no
   per-frame anim — the render loop still idles at rest; mobile/offline-efficient).
   Spine glow (soft bloom falloff + bright core, replacing the old no-op double-draw),
   void vignette (edge containment), faint scanlines (CRT/hologram texture), and an
   ED-style selection reticle (glow halo + ring + corner brackets). THEME spineGlow/
   vignette/scanline. Bodies stay crisp. Before/after gallery at
   `public/visual-changes/system-schematic/holographic-polish/`. Verified via Playwright.
9. **Wire into the map shell** — [PARTIAL 2026-05-30] The live app mounts only
   Boot + Title scenes; the [[Space Map Arc]] Phase 5 map shell that this piece
   targeted was never built, and `renderStarMap` has a single consumer (the
   class-editor dev tuner), so there is no live scene to wire into yet. Done now:
   the schematic is added as a first-class **SCHEMATIC** view in `editors/class-editor.html`
   (alongside the legacy `starmap` view), reusing `getSchematicBundle` + `drawSchematic`
   verbatim — no logic fork — with TUNE sliders mapped to `LAYOUT_DEFAULTS` overrides
   (PITCH, FIRST_GAP, SPINE_Y, PLANET_MAX, STAR_MAX, MOON_PITCH). This makes the
   schematic the canonical, tunable system-map module. **DEFERRED (Mac-approved):**
   the actual scene-wiring (replace `renderStarMap` in a real shell; hook
   descend/ascend + stargate exit + flight view) belongs to Space Map Arc Phase 5
   when that shell is built — it wires to the schematic, not the legacy top-down map.

Each piece ships independently and verified before the next. Pieces 1-2 are
decision-free foundation; 3+ are visual and lead-driven against this philosophy.

---

## Open decisions (OPEN)

- **Font:** RESOLVED — author-fresh (`src/ui/pixelText.js`), not the project-fist
  port. Full pixel-grid control, no cross-repo drag.
- **Spine spacing curve:** pure-even vs lightly distance-weighted (legible but
  hinting real spacing). Tune in the prototype.
- **Band-wash model:** exact zones from the star-class ecosystem gradient — needs the
  gradient surfaced as data (today it lives implicitly; may need a small
  `ecosystem(orbitRadius, class)` helper, flagged PROPOSED in [[Universe Objects]]).
- **Info-panel fields:** which survival data shows — grows as [[Universe Objects]]
  fields land; do not fabricate.
- **Vertical staggering:** ED sometimes staggers nodes vertically for density. Decide
  in the layout prototype (flat spine vs staggered).
