# Weapons (Stargrim)

**Status:** LOCKED (2026-06-16); **power axis reconciled to the [[Grade System]]
2026-07-24** -- the rarity dial below is SUPERSEDED by the grade. The weapon system — what a weapon IS, how it
scales, and where its variety comes from. Combat FEEL is owned by [[Ground Combat]]
(the as-built Smash/Grow strings in `combatCore.js`); this doc owns the
weapon-as-asset layer on top. Supersedes the weapon framing in [[Inventory]] (the
on-foot Starfarer-gear / 5-slot model predates the morph-combat pivot — see that
doc's reconciliation note).

## The frame

Combat is fought in **chassis** form (the morph; see [[Morph Design]]). The chassis
is the machine — toughness + speed + carry; **the weapon is the damage.** Power
lives on the weapon, never on the morph: a Bantam and a Magnum can run the same
weapon and play completely differently. Weapons and morphs are **parallel loot
axes** — both drop in the field, both gated by a planet's danger-derived loot tier
([[Morph Design]] difficulty lock), and together they form the player counterweight
the planet's difficulty is measured against.

## Two layers

### Type — authored, fixed

A hand-designed roster of weapon types. Each type owns a fixed **3-key attack
string** plus a **charge ability**, in the live Smash/Grow grammar ([[Ground Combat]] / `combatCore.js` is the foundation). The attack pattern IS the type's
identity and is **never rolled**.

**Set in stone today (2):**

- **Greatsword** — melee.
- **Heavy Bolt** — ranged (slug string → mortar finisher).

New types are added by hand, one at a time. Small roster by design.

**As-built (2026-07-24):** both types are live GRADED combat weapons -- the
equipped grade + plus scale every fired strike on the surface (Grade Arc S3);
gameState carries the E-start arsenal. Their 3-key strings
run in `combatCore.js` (`GREATSWORD_COMBO` / `HEAVYBOLT_COMBO`), and each is a
`kind:'weapon'` item in `src/inventory/items.js` that lives in the ship's CARGO and
equips via the cockpit CARGO panel's **WEAPON slot** ([[Inventory]]); the equipped
choice (`gameState.ship.weapon`) seeds combat on the next landing
(`surfaceScene` → `setPlayerWeapon`). Adding a new type touches **all of**: the attack
string + charge ([[Ground Combat]] / `combatCore.js`, plus the weapon→combo map in
`surfaceWorld.js`'s `setPlayerWeapon` — an unmapped id currently falls back to the
greatsword combo), the `rover.js` pose (the `m > 0.5` heavy-bolt branch is the
template), the `weaponIcons.js` HUD icon, and the `items.js` entry (so it can be
carried + equipped). Rarity + modifiers (below) remain design-only — not yet built.

**HUD icon (per type).** Each weapon type has a solid amber silhouette icon for
the [[Surface HUD]] action button, traced from the weapon's `rover.js` rig so the
icon IS the in-game weapon (greatsword: a broad slab blade with a counterweight
pommel, no crossguard; heavy bolt: the drum-fed cannon with its rotary drum mag).
Lives in `src/ui/weaponIcons.js` (`drawWeaponIcon`). A new type adds its icon
alongside its attack string.

### Instance — rolled on drop

On top of its type, each dropped weapon rolls:

- **The GRADE is the single power dial (reconciled 2026-07-24).** A weapon's
  grade (E..S+) sets its damage on the locked curve (90..140% of base,
  [[Grade System]]) and the Workshop plus (+0..+15, player-persistent) rides on
  top. Drops ROLL their grade on the recruit weight table, ENGINE-weighted --
  the "no rolled stat range" law survives as no rolled stats WITHIN a grade:
  one grade, one flat power, still one clean axis. A planet's danger
  SHIFTS the roll upward, never caps it (QO locked 2026-07-24,
  [[Grade System]]) -- stacking with the ENGINE's weighting, strength tuned
  in S8.
- **Modifier(s) — from the type's authored pool.** A modifier changes how part of
  the kit FUNCTIONS, not just a number — e.g. the Heavy Bolt's mortar rolling
  **cluster / incendiary / concussion**. Each modifier is a hand-built behavior in
  a **bounded per-type pool**; **rarity gates how many / which** a drop carries. The
  modifier pool is where the design work lives and what makes two drops of the same
  type feel different.

## Explicitly NOT in v1

- **No procedural weapon design.** Appearance is per-type authored, not generated.
  The roster is small enough that bespoke art per type is the right call.
- **No rolled stat ranges.** Rarity is the only power axis; modifiers carry all the
  variety. **Reversible:** if drops ever feel thin, a rolled-stat layer drops in
  later as an additive layer — never a teardown.

## Acquisition

Weapons drop in the field loop (scavenge → extract; see [[Surface Loop]]), rarity
gated by planet danger. Exact drop sourcing (enemy husks vs world caches) ties into
the morph field loop ([[Morph Design]] Q6) and is detailed there.

## Stats — TBD

The concrete per-tier power value and any secondary fields are not yet set. What's
LOCKED is the SHAPE: rarity = flat per-tier power, modifiers = bounded authored
pools per type, no rolled ranges in v1.

---

## The dials (when built)

Per-type: the 3-key string + charge timing ([[Ground Combat]] owns these), the
modifier pool (authored behaviors), the rarity → power curve, and the rarity →
modifier-count/selection gating.
