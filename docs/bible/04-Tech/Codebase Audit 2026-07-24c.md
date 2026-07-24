# Codebase Audit 2026-07-24c — Crew-Only Caverns, S4 Verified

**Status:** RECORD (2026-07-24) — findings, verifications, and two root fixes
shipped inside the audit. **Scope:** everything since
[[Codebase Audit 2026-07-24b]]: Grade Arc S4 whole (the crew combatant, the
weapon builder, the rescale, the two suite re-anchors). Related:
[[Grade Arc]] · [[Grade System]] · [[Codebase Audit 2026-07-24b]].

---

## 1. Verified whole

- **Fresh baseline 101/101 fast** before the audit's fixes; all five grade
  gates green; the displacement pins hold through four stages.
- **The one-hit law and the rescale are red-proven and re-verified:** an
  18-damage slam costs exactly 1; slammer 8 / idol 14 off the ladder, never
  the specs. The two S4 suite re-anchors (`dungeon-foes` kill blows spending
  the foe's own pool; `cavern-onfoot` superseding the rifle hardcode) hold.
- **The crew record drives everything:** a real generated starfarer mounts
  the sim off their record whole — pool, speed, class, string length.

## 2. THE FINDS (both root-fixed in this audit)

1. **BUG — the pistol never fired.** The sim's ranged branch keyed on weapon
   NAMES (`'rifle' || 'heavybolt'`), so the new pistol class fell down the
   melee branch: a swing whoosh, an instant cone-hit at 60-120u, and no
   round ever spawned — wrong grammar and wrong feel. Root fix: **the step's
   own `gun` flag decides the branch** (`ranged = !!strike.gun`) — the
   string declares itself, so no future class can mis-route. Contract leg
   added to `cavern-onfoot`, red-proven by restoring the regression.
2. **LAW BREACH — the smash ability was live on foot.** The On-Foot
   Starfarer Arc locked "No smash on foot: the ring is a state read, no
   ability" — and with caverns crew-only since S4, the cavern coup
   (`wantSmash` → 130 to every foe in radius, meter fed per kill) stood in
   direct breach, one-shotting the entire rescaled roster besides. Enforced:
   the ability path is GONE (no meter feed, no coup, `requestSmash` a
   documented no-op), the button charge reads 0, the ring remains a state
   read. Contract leg added, red-proven by sneaking the coup back.
   **Mac's veto stands open** if crew are ever meant to earn an ability of
   their own — that would be new design, not this law.

## 3. Honesty notes

- The S4 gate initially asserted `comboReach === range` and went red against
  the REAL contract (`+ ENEMY_R`, the tip-to-near-edge rule every authored
  string plays by). The gate was corrected to the contract, not the code —
  recorded here so the correction is auditable.
- Melee still borrows the pistol carry (INTERIM); the melee pose remains
  Mac's npc-editor authoring need. The figure reads armed; the swing pose
  does not exist yet.

## 4. Bible corrections

- [[Dungeon Combat Arc]]: the harness's "player HP 100" and the flicker's
  "HP 2" struck to the live law (1-7 Hitpoints; the ladder rescale).
- [[Grade System]]: the cavern balance section marked **LIVE since S4**.
- (Historical records keep their wording by house rule, as before.)

## 5. Standing after this audit

Open on Mac: **QO** (danger vs the grade band), the barrier-granularity
veto, the smash-on-foot veto above, exposure's hook, COMMAND, GUNNERY,
crafting, the mark re-fit, the melee pose authoring. The road: **S5 next —
modules live** (the `grade` field on placed modules, the upgrade action, six
module effects + the Proficiency wiring).
