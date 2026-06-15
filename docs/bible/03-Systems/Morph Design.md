# Morph Design — what Morphs ARE in the game

**Status:** IN DESIGN (opened 2026-06-15). A living doc, built through
conversation. The procedural genome (`[[Procedural Morphs]]`) answered how morphs
*look* and *vary*; this doc defines what a morph IS as a game entity — its
function in the world, its class, its stats, and who fields it. The Morph
Generation Integration Arc is **paused** pending this design.

This doc records DECISIONS as they're settled (one question at a time). Open
questions sit in the queue at the bottom. Nothing here is code yet.

---

## What we're building on (the existing substrate)

The genome already gives us latent structure these decisions can hang on:
- **Archetypes** — 10 families (cosmetic identity today; the natural peg for
  *class*).
- **Tiers** — NORMAL / ALIEN / EXOTIC, ~68/26/6% rarity (already shaped like a
  rarity/power ladder).
- **One identity, three forms** — a morph is the *machine*; rover / walker / ship
  are its modes. A "class" likely spans all three forms, not per-form.
- **Enemies are already morphs** — combat waves field rover-class bodies (the
  crimson `ENEMY_PAL`). "What enemy types use morphs" has a hook already.

---

## Decisions (settled)

_(none yet — filled in as we go)_

---

## Open questions (the queue)

1. **What IS a morph, in the world?** The player's single machine they
   upgrade/evolve? One of many collected + swapped? A category of being that both
   the player and NPCs are instances of? (Foundational — shapes class, stats,
   enemies.)
2. **Class** — what defines a morph's class, and does class come from the
   archetype, the tier, or something new? What does class *do*?
3. **Stats** — what stats does a morph have, and do they differ per form
   (rover/walker/ship) or describe the whole machine?
4. **Enemy types** — which enemies field morphs, how do their classes/tiers
   relate to the player's, and how does that drive encounter difficulty?
5. **Progression** — how (if at all) do morphs change over a playthrough — earned
   tiers, found morphs, upgraded stats?

---

## Discipline

Design first, code later. No integration resumes until the function is concrete.
Decisions captured here become the spec the Morph Generation Integration Arc (and
combat/progression) build toward.
