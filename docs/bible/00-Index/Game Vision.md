# Game Vision — Stargrim

> **CANONICAL REDESIGN (2026-06-11).** What we built changed the vision. Mac restated the
> core as four pillars; this document is the new spine of the bible and takes precedence
> over conflicting statements anywhere else in it. The 2026-05-16 baseline is preserved in
> the appendix, clearly superseded. Mac: "more to follow" — open slots are marked and must
> not be invented in the interim.

## Pitch

A space RPG for **PC and mobile, both first-class** (platform canon corrected
2026-06-12, Mac: the game is designed with both in mind; development simply
happens primarily from mobile). Built on one verb: **the morph**. You traverse procedurally
generated planets as a machine that is rover, bipedal chassis, and starship in one body
(formerly buggy / bot / ship). Space is
not a flight sim: leaving an atmosphere, the morph locks to the system map and traverses to
chosen bodies, or docks with the player hub. Surface runs are the game; the morph is how
you play them; the hub is where they begin and end.

## The Four Pillars (2026-06-11)

### 1. Planetary traversal on procedural planets

Every world is generated: terrain, biomes, scatter, gravity, sky, and celestial neighbors.
The surface is the primary playspace, and traversal across it is gameplay, not transit.
The existing surface-view (terrain renderer, gravity selector, landing/launch arcs,
encounter zones, surface combat) is this pillar's foundation.

### 2. Locked system traversal — never free-form

There is no manual space flight. In a solar system the morph travels by **auto-lock**:
select a body (or the hub) on the system map, and the starship form traverses to it as an
authored sequence. Consequences, by design:

- The space-flight-sim scope is dead. (Reconciled 2026-07-24: the aptitude set is
  retired -- the route-web fog is the **SENSORS module's grade** and COMMAND's
  in-system role is deferred; [[Grade System]] / [[Warp & Travel]] /
  [[Vessel Management]].)
- Transit gates are resources and unlocks (range, fuel, clearance), never stick skill.
- The [[System Schematic Arc]] (already shipped as an Elite-style selection schematic) and
  [[Space Map Arc]] (top-down tiers) are the correct shape and remain the map layer.

### 3. Morphs are the main gameplay mechanic

The form triad is the verb set: **rover** for ground traversal, **chassis** for
combat and interaction, **starship** for ascent and transit. (Naming updated
2026-06-15 — formerly buggy / bot / ship.) Design pressure everywhere should force
form fluency — terrain that demands the rover, encounters that demand the chassis,
escapes that demand the starship. Mastery of *when to shift* is the game's skill
expression. Weapons, encounter zones, and [[Procedural Morphs]] (chassis families)
all hang off this pillar: procedural planets and procedural morphs are the same
idea on two axes. **What a morph IS as a game entity — classes (Bantam/Magnum/
Amalgam), stats (Integrity/Speed/Storage), the find/claim loop, destruction, the
pilot relationship — is now defined in [[Morph Design]]** (the procedural genome
is cosmetic-only; the systems are what make morphs a game).

### 4. Atmosphere exit connects the morph to the player hub

Exiting a planet's atmosphere, the morph connects to the **main player hub** — the orbit
layer where runs end and begin. Docked, the combination has a name:

> **Morph + Dock = "Untitled"** (Mac's working designation, 2026-06-11 — the real name is
> his to give; do not invent one).

The hub is the extraction destination, the progression and loadout layer, and the launch
point for the next descent.

## The Core Loop

HUB → system map (auto-lock a body) → transit sequence → atmospheric entry + landing →
**SURFACE RUN** (morph-driven traversal, combat, objectives, extraction pressure) → ascent
+ atmosphere exit → **DOCK** (Morph + Dock = Untitled) → decode / progress / refit → out
again. Crashdown-style extraction tension belongs to the surface-run segment; the
love-letter concepts (engram-style decode-at-extraction, the orbit feel) live at the dock.

## Built systems → pillar map

| Built | Pillar |
| --- | --- |
| surface-view terrain, gravity, scatter, landing/launch arcs | 1 |
| encounter zones, surface combat, event markers | 1, 3 |
| the morph triad, transformer choreography, frame detail, stance lock | 3 |
| weapons (greatsword, heavy bolt), booster attacks, attack tracks | 3 |
| morpher editor (the bench: dials, presets, orbit/pinch) | 3 (tooling) |
| System Schematic (shipped module), Space Map tiers | 2 |
| ship form, exit/ascent flight feel (bank, ribbon, camera) | 2, 4 |
| Procedural Morphs chassis families | 1 x 3 |

## Newly implied, not yet built

The dock sequence (exit → connect), the hub itself (spaces, progression, loadout), transit
presentation (what auto-lock traversal looks and feels like), per-planet procgen depth
(biome identity, body variety), and the surface run's objective/extraction structure as a
formal system.

## Open — "more to follow" (Mac's slots)

- The Untitled name (Morph + Dock).
- Hub features, progression model, and what docking unlocks. _(Partially filled
  2026-06-15+: the morph-as-managed-asset loop — hangar storage, find/claim/rebuild,
  permanent destruction, vessel morph call-in — is defined in [[Morph Design]], and
  the vessel/modules + crew systems give the hub concrete substance. Full
  progression model still open.)_
- The fate of the superseded pillars: **crew/allies** and **a known galaxy, uncharted by
  your kind** — both may return in evolved form; neither is abandoned, neither is current.
  _(Update: **crew/allies has RETURNED as current** — [[Starfarers]] (mortal roster,
  permadeath, solo-start + recruit) + the morph↔pilot relationship in [[Morph Design]]
  make crew a core system again, as the redesign anticipated.)_
- Crashdown's formal relationship to the surface-run segment.
- Pillar details Mac has not yet stated. Do not invent.

## Precedence + reconciliation flags

This document supersedes conflicting design statements elsewhere in the bible. Flagged for
follow-up reconciliation: [[Starfarers]] carries free-flight-era language (its
appearance/persistence gap was RESOLVED 2026-06-16 — voxel figure + [[Crew Portraits]]
pool); [[Universe Objects]] and the Dashboard pitch predate the four pillars (Dashboard
pitch updated 2026-06-11 alongside this redesign). [[System Schematic Arc]] and
[[Space Map Arc]] are already compatible with Pillar 2. **[[Morph Design]] (2026-06-15) is
now the canonical definition of morphs as game entities** — Pillar 3 detail lives there;
the naming (rover/chassis/starship) is updated here to match.

---

## Appendix — SUPERSEDED baseline (2026-05-16, preserved verbatim)

> Everything below is the pre-redesign vision, kept for history. It is **not current**.

### Pitch (superseded)

Mobile-first space RPG: scour solar systems, keep your crew alive, fight 2D slight-iso
ground combat.

### Pillar 1 (superseded): Crew is your lifeline

Your crew is your lifeline to the stars. Maintain their well-being as you traverse a galaxy
within the far reaches of space. Every member is a person with needs, not a stat block —
neglect breaks the run before any enemy does.

> Reconciliation note (2026-05-30, historical): evolved to solo protagonist + recruitable
> allies; character model in [[Starfarers]]. Parked under Open above.

### Pillar 2 (superseded): A known galaxy, uncharted by your kind

Explore a known galaxy in the far universe — mapped by others, but never by humanity.
Systems, worlds, and ruins exist before you arrive; your role is to discover what's already
there, not to generate it.

> Parked under Open above; note the tension with the new Pillar 1 (procedural planets) is
> resolvable — procedural generation is the authoring tool, "already there" is the fiction
> — but the call is Mac's.

### Pillar 3 (superseded): [DEFERRED]

Reserved slot from the old structure; superseded by the new four.

### Status (historical)

Pitch + Pillars 1–2 locked 2026-05-16; pillar 3 deferred; differentiator TODO. All
superseded 2026-06-11 by the four-pillar redesign above.
