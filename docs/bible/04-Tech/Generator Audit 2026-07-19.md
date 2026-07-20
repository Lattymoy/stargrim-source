# Generator Audit — 2026-07-19

**Status:** REFERENCE. A full pass over the morph generator and all three vehicles, at
Mac's request. Measured, not read: every claim below comes from a sweep of 20,000 to
40,000 seeds against the live modules.

Scope: `src/morph/morphgen.js` (1,821), `src/morph/morphbody.js` (1,673),
`src/morph/rover.js` (4,497).

See [[Morph Generation Integration Arc]] for the port history and [[Dashboard]] for
current status.

---

## Health

**No defects.** 20,000 seeds produced zero non-finite numbers, zero missing grammar
fields, and zero illegal combinations (checked: FLATBED never pairs with a REAR cab,
which its pool forbids). Every archetype reaches every family it should; no family is
unreachable. The suite is 179 assertions, green.

Draw primitives in the genome: 12 `wpick`, 9 `pick`, 14 `chance`, 35 `rf`, 3 `ri`.

**Nothing rolled is wasted.** Every one of the 106 leaf fields the genome emits is
consumed. Four looked dead on first pass and none were:

| field | verdict |
| --- | --- |
| `accentH`, `trimH` | palette intermediates, consumed inside the genome |
| `flameStr` | deliberate — editor `glow()` strings, used by morpher-editor |
| `flameKind` | a label on a real effect; `flameRamp(kind)` feeds `fx.flame` |
| `sweep` | consumed at rover.js:4475 as the fold-weighted wing shear |

There is exactly one dead draw, and it is deliberate and documented: the original flame
roll is left in place so the append-only fork ordering does not shift.

---

## The central finding: the buggy is a different class of system

Distinct topology combinations observed across 20,000 seeds:

| vehicle | combinations |
| --- | --- |
| buggy | **4,987** |
| bot | 60 |
| ship | 45 |

That gap understates it in one direction and overstates it in another, and both
corrections matter.

**Understated:** bot and ship also roll a family (5 each — WARDEN / JUGGERNAUT /
STALKER / SCOUT / BULWARK, and KESTREL / DART / MANTA / BARGE / LANCE), so the true
counts are nearer 300 and 225 once family is multiplied in, plus continuous jitter.

**Overstated, and this is the real point:** those families are *dim-centre tables*.
`rollBotBody` and `rollShipBody` contain zero references to stations, lofts, or
silhouette switches; they set proportion multipliers and nothing else. `rollBuggyBody`
has eight shape-level references and feeds `familyStations()`, which returns a genuinely
different cross-section profile per family.

So:

- A **DART** and a **BARGE** are the same ship at different proportions — longer nose,
  fatter fuselage. Same shape.
- A **WEDGE** and a **MULE** are different vehicles. Different station profile,
  different silhouette.

The buggy varies by **shape**. The bot and ship vary by **stretch**. That is the
asymmetry worth acting on, and it is why one new wing plan (SWEPT) was so noticeable —
it was the first shape-level option the ship had ever gained.

---

## Vocabulary, per vehicle

**BUGGY** — family (9), construction (3), cab (3), superstructure (5), kit (5),
canopy (4), bumper (4), wheels (4), paint (5), extras, plus an extreme regime at 14%
and continuous stance (len 8.5–26.1, wid 4.6–9.5, hgt 4.0–13.1, lift 0–5.7).

**BOT** — family (5, proportions), head (5), back (4), pauldronAsym. Fixed with no roll
behind them: LEGS, TORSO, ARMS.

**SHIP** — family (5, proportions), wingPlan (5), tail (3), engines (3). Fixed with no
roll behind them: FUSELAGE, NOSE.

Measured distributions (20,000 seeds):

```
head      LOCKED 38.4  DOME 19.3  SLAB 18.7  TWINHORN 14.1  HEADLESS 9.4
back      LOCKED 42.2  STACKS 21.0  HUMP 20.9  WINGPACK 15.9
wingPlan  SWEPT 31.1  LOCKED 30.4  CANARD 14.9  TRIFIN 11.8  LIFTBODY 11.7
tail      LOCKED 57.9  VEE 23.8  HIGHBOOM 18.3
engines   3: 55.9  4: 22.7  2: 21.4
family    SCARAB 14.9  SKIFF 13.5  WEDGE 13.4  BULLNOSE 11.0  BRICK 10.0
          MULE 10.0  MANTIS 9.7  CRAWLER 9.0  LONGHAUL 8.5
```

---

## Two things for Mac to rule on

Neither is a bug exactly. Both are reported rather than changed.

**1. `superstructure` has duplicate slots, so two options are unreachable per kit.**

The pool builds option *names* from the kit:

```js
['none', 13]
[kit === 'SALVAGE' ? 'crane' : 'tanks', 3]
[kit === 'SENSOR' ? 'tower' : 'hump', 2.5]
[kit === 'CARGO'  ? 'tanks' : 'crane', 1.5]
```

For a SALVAGE kit, slots 2 and 4 both resolve to `crane`. For CARGO, both resolve to
`tanks`. Measured across 20,000 seeds:

```
CARGO     none 64.9  tanks 22.0  hump 13.1          <- crane impossible
SALVAGE   none 64.4  crane 22.9  hump 12.8          <- tanks impossible
SENSOR    none 64.8  tanks 14.1  tower 13.0  crane 8.1
MIL       none 63.9  tanks 15.2  hump 12.2  crane 8.7
RACER     none 64.3  tanks 15.4  hump 13.5  crane 6.8
```

The thematic intent is legible — a salvage rig wants a crane, a cargo rig wants tanks.
But the effect is stronger than a preference: it removes the alternative entirely and
doubles the favourite's weight to 4.5. If the intent was a lean rather than a lock, the
fix is to give each option its own slot with kit-adjusted weights.

Also note `tower` is SENSOR-exclusive by the same mechanism, which reads as deliberate.

**2. MULE takes a MID cab 32% of the time and a REAR cab 5%.**

MULE is not in the cab-forward branch that LONGHAUL and BULLNOSE share (FRONT 87%), so
it falls through to the general pools. A military truck is definitionally cab-over-front;
a rear-cab MULE is a strange object. The REAR 5% arrives only via its ENCLOSED third,
since the FLATBED pool has no REAR at all.

Measured:

```
BULLNOSE  FRONT 87  MID 13
LONGHAUL  FRONT 87  MID 13
MULE      FRONT 63  MID 32  REAR 5
```

Adding MULE to the LONGHAUL/BULLNOSE branch would put it at FRONT 87 / MID 13.

---

## Where the leverage is

If the aim is to keep refining the procedural system, the ranked opportunity is:

1. **Give the ship and bot silhouette-level families**, the way the buggy has. Today
   `rollShipBody` and `rollBotBody` only set proportions, so every ship is the same
   hull stretched. A station-profile equivalent for the ship fuselage would do more for
   the population than any number of new wing plans.
2. **FUSELAGE and NOSE have no rolled axis at all** — two of the ship's four sections
   are fixed geometry. Same for the bot's LEGS, TORSO and ARMS: three of six.
3. **The pools that exist are shallow at the top.** LOCKED holds 38–58% on head, back
   and tail. That is a deliberate anchor, but it means most machines wear the authored
   part in most slots.
