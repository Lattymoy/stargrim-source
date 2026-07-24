# Cavern names + HUD readout (2026-07-23)

Mac: improve the cavern UI, give each cavern a unique procedurally generated
name. Shots are the live top bar, captured underground off the real scene.

## What changed

**The name.** The HUD showed the BIOME's name, so every cave under an ice world
was "Frostbound" and the twentieth read exactly like the first. Each cavern now
carries its own name, deterministic from its seed (the same cave is the same
name on every visit -- caverns persist in the found/cleared ledgers, so this
had to be stable), and biome-flavoured: a lava cave is never a frost gallery.

**The designation.** `PCG-<base36 seed>`, the galaxy's own catalog convention.
It is unique BY CONSTRUCTION because it is the seed, and it sits beside the
type so two caves sharing a name are still told apart.

**The readout.** The right-hand meter was a hazard gauge passed `null`, so it
rendered a meaningless SAFE / 0-pip readout underground. It now shows the
cavern's scale in pips and its chamber count -- or **CLEARED** once the ledger
says this one is done, so a revisit reads as a revisit.

## On "unique", measured rather than claimed

The designation is unique. The NAME is drawn from ~15,900 combinations per
biome (18 qualities x 18 cave-forms x 4 phrasings x 10 qualifier states), and
across a 100-cavern run there is a **~27% chance of seeing one name twice**.
That is real toponymy behaviour and the designation disambiguates it, but it is
not the word "unique" and should not be sold as such. If you want repeats
effectively impossible, the word lists are data -- say so and they grow.

Two failures found by measuring during the build: a first pass had only 400
names per biome (10x10x4), and a qualifier bolted ahead of the article produced
"LOST THE CHAR SCAR". Both are now gated.
