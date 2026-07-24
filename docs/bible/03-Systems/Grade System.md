# Grade System (Stargrim)

**Status:** DESIGN (OPEN) -- Mac's baseline brief, 2026-07-24. Captured as given,
nothing invented; the open questions below await his rulings before anything
builds. Nothing here is live in code.

## The scale

Seven tiers, worst to best:

**E, D, C, B, A, S, S+**

One ladder for every graded element. All modules start at E grade and must be
upgraded.

## What carries a grade

### Morphs

| Stat |
| --- |
| Armor |
| Shield |
| Driving Speed |
| Flight Speed |
| On-Foot Speed |

### Weapons (morph-mount)

| Stat |
| --- |
| Damage |
| Range |

### Crew

| Stat |
| --- |
| Proficiency |
| Hitpoints |
| Speed |

### Crew weapons

Three classes: **Melee, Pistol, Rifle.**

| Stat |
| --- |
| Damage |
| Ticks |
| Range |

## Module roles (Mac's brief)

| Module | Role | As built today |
| --- | --- | --- |
| **COMMAND** | Flight Speed, solar system | warp route-web visibility only |
| **REACTOR** | Warp Core usage | cosmetic; warp cost is a flat 1 core |
| **HANGAR** | Morph storage | live: capacity = installed hangar count, clamped 6 |
| **ENGINE** | increase chance of finding higher tier grades | cosmetic |
| **GUNNERY** | store and remove (OPEN: of what -- Q7) | cosmetic |
| **SENSORS** | galaxy map; how far you can view other solar system bodies | cosmetic |
| **QUARTERS** | crew storage | cosmetic; crew spawn per work seat |
| **GALLEY** | reduce crew cost and maintenance | cosmetic; no crew economy exists |
| **WORKSHOP** (was MEDBAY) | material refining, morph/weapon upgrading, crafting | medbay interior, cosmetic |
| **CARGO** | increases vessel storage space | cosmetic capacity module |

Structural pieces (CORRIDOR, LIFT): whether they grade is OPEN (Q14).

## Caps (locked in the brief)

- **10 crew total max.**
- **6 morph storage total max.**

## Rules (as briefed)

- All modules start at **E** grade and must be upgraded.
- Crew slotted with high **Proficiency** grant increased bonuses to the module
  they are stationed on.

## Open questions (Mac's rulings pending)

1. **Grade values:** per-stat numeric tables for each grade, or one universal
   multiplier curve every stat shares?
2. **ENGINE's find-chance:** "higher tier grades" of what -- found morphs, weapons,
   materials, all drops?
3. **Morph speed trio:** Driving / Flight / On-Foot as three stats every morph
   carries, or one each mapped to the three forms (buggy / ship / bot)?
4. **Morph Storage stat:** today it scales the CRITICAL wreck spill. Graded too,
   kept ungraded, or retired?
5. **Crew Proficiency vs aptitudes:** does one Proficiency grade replace the
   Piloting / Engineering / Gunnery / Wayfaring set, or is Proficiency per
   aptitude?
6. **Hitpoints vs the blood-mark spiral:** does HP replace the permadeath
   blood-mark model, and with MEDBAY gone, where does healing / treatment live?
7. **GUNNERY "Store and Remove":** of what, exactly?
8. **HANGAR capacity:** derived from the one module's grade now (E..S+ curve up
   to 6), or still per-installed-hangar count? And generally -- may modules still
   be built in multiples?
9. **QUARTERS:** does its grade curve set the crew cap up to 10? Where do crew
   come from (hiring)?
10. **GALLEY economy:** crew cost and maintenance paid in what (glint?), on what
    cadence?
11. **Ticks (crew weapons):** define the unit -- attack interval / cooldown?
12. **Crew combat:** crew weapons imply crew fight somewhere. Where?
13. **TRAINING** (bible-designed, never built): struck from the catalogue?
14. **CORRIDOR / LIFT:** graded ("all modules start at E") or exempt as
    structural?
15. **Upgrade path:** are module upgrades themselves done at the WORKSHOP, and
    what do upgrades cost (refined materials)?

## Pointers

- [[Vessel Management]] -- the module catalogue this reworks; carries a
  breadcrumb to here, not yet reconciled.
- [[Starfarers]] -- the aptitude and blood-mark model Q5 / Q6 touch.
- [[Economy & Loot]] -- glint / warp cores, the only economy that exists today.
- [[Morph Design]] -- morph specs and the hangar swap loop.
