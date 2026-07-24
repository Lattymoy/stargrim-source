# Codebase Audit 2026-07-24b — the E Start and S3, the Curves Live

**Status:** RECORD (2026-07-24) — findings and verifications; supersedes
nothing. **Scope:** everything since [[Codebase Audit 2026-07-24]]: the QM/QN
rulings, THE E START, and Grade Arc S3 (the loadout seam, the surface curves).
Related: [[Grade Arc]] · [[Grade System]] · [[Codebase Audit 2026-07-24]].

---

## 1. Verified whole

- **All four grade gates green at audit** (ladder 47, records 22, surface 10,
  plus the save-game seam), inside a fresh full run: **98/98 fast**. The two
  displacement pins still hold — no seed has moved through three stages.
- **The E start is law at the source:** `rollStarterCandidates` floors crew +
  weapons at E inside the function (bypass red-proven); the authored starter
  morph is E; `createGameState` seeds the E arsenal + plus 0; a full
  game-tree gate assertion mounts a new game and reads the floor everywhere.
- **The intake law holds under composition:** the slam and the lancer-bolt
  adapter both route one helper; `drainPool` is pure, floors at zero, never
  regenerates — inverted-order red-proof fired two assertions.
- **The strike wrap is single-point:** one `{ ...raw, dmg }` at the fired
  bind feeds blade, slug, mortar AND the damage floater; the outer
  `animNow.step` binding is block-shadowed, not aliased — verified by read,
  and the floater shows the scaled number so the HUD cannot lie.
- **Scene insulation:** the cavern's own sim (`S.weapon`, `cavernSim`) takes
  no surface multiplier — correct, since S4 replaces that combatant whole.
  Sim-behaviour, parity and perf suites all green with the E-floor 0.9
  multiplier live, so no golden was silently damage-coupled.

## 2. THE FINDS

1. **The Weapons doc's power model contradicted the Grade System.**
   [[Weapons]] (LOCKED 2026-06-16) named RARITY the single power dial — flat
   per-tier, "no rolled stat range", gated by a planet's danger-derived loot
   tier. The Grade System rolls a GRADE per drop. Reconciled: the grade IS
   the power axis (the no-rolled-stats law survives as no rolls WITHIN a
   grade), and the danger-tier interplay is posed as **QO** on the board —
   does danger cap or shift a world's droppable grade band, or do the
   weights + ENGINE stand alone?
2. **The barrier's granularity wording was looser than the build.** Every
   landing calls the hydrate seam, so a mount EVENT is a landing or a
   mid-run swap — the barrier refills at those and only those. The Grade
   System's flagged line now says exactly that; Mac's veto stands open.
3. **Minor, corrected in place:** the GameState typedef briefly carried a
   phantom weapon key during S3 (caught same-session); [[Ground Combat]]
   gained a one-line pointer so its DOWNED-beat prose cannot be read as a
   flat-100 pool claim.

## 3. Standing after this audit

Open on Mac: **QO** (danger vs grade band), the barrier-granularity veto,
exposure's future hook, COMMAND, GUNNERY, crafting, the mark re-fit. The
arc's road is unchanged: **S4 next — crew-only caverns** (the piloted crew
member replaces the morph underground; the melee pose is a known authoring
need going in).
