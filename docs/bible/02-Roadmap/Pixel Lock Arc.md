# Pixel Lock Arc

Opened 2026-07-19. Mac's directive: **eliminate pixel movement everywhere — all
sprites, all surface textures.** Nothing should crawl, shimmer or slide under
the camera; when the view moves, the whole frame steps as one.

> Labels: **AS-BUILT / IN-RUNTIME** = shipped in code. **LOCKED** = settled with
> Mac. **PROPOSED** = drafted, change freely. **OPEN** = unresolved, do not
> invent past it.

---

## The law is already proven — in one view

This is not research. The **dungeon walk view already does it**, and the
[[Dungeon Combat Arc]] measured it: a sub-quantum walk step changes **ZERO
pixels** outside the animated figure, and a quantum crossing translates the
frame by exactly 12 view pixels at **100 % match**. The arc is porting that law
to the rest of the game.

**Billboarding is not the mechanism.** A billboard only makes a sprite face the
camera; it still lands on a fractional screen position and shimmers. Three
things together are what killed the movement:

1. **ONE display camera, snapped once per frame** to the pixel quantum. The
   dungeon's actual root cause was a TWO-CAMERA split — terrain stepped on a
   snapped camera while overlays glided on the smooth follow, and that
   *relative* slide read as ground movement. Two individually well-behaved
   cameras still crawl against each other.
2. **Every world-anchored draw floored to the pixel grid.**
3. **World-locked texture** — the pattern is a function of WORLD position, not
   screen position, so it cannot crawl across the geometry it sits on.

## Why it is worth doing beyond the look

The dungeon's **scroll cache only became possible because the camera snapped**:
same quantum key = pure blit, zero march; ~380× fewer column marches walking.
Every view this arc converts unlocks the same class of caching. **This arc pays
for itself in the performance law, not only in the pixels.**

## Where the game stands (audited 2026-07-19)

| view | state | evidence |
| --- | --- | --- |
| **Dungeon walk** | **DONE** | frame coherence + scroll cache + world-locked texture, all measured |
| **Surface** (`surfaceWorld.js`) | worst offender | `projX = BW/2 + (wx − cam.x − camShX) × ZV` is continuous; **4 `Math.floor` in the whole file** against **55 draw sites** |
| **Galaxy map** (`galaxyMap.js`) | continuous | `project()` returns raw floats; 7 round/floor calls in the file; pan AND zoom both continuous |
| **Vessel / system** (`vesselScene.js`) | continuous | 7 round/floor calls |

## Phases (1-by-1, Mac locks each)

**Phase 1 — THE RULER.** Before changing anything, generalise the dungeon's
proof into a probe any view can be measured with: drive a sub-quantum camera
step, count changed pixels; drive a quantum crossing, assert a whole-frame
translation at ~100 % match. Ship it as a harness, capture a **baseline for
every view**. Without this the arc is opinion, and "looks better" is exactly the
claim that has burned us before. No visual change in this phase.

**Phase 2 — THE GALAXY MAP.** Lowest risk, pure 2D, and the screen Mac looks at
most. Snap `cam.panX/panY` to whole pixels at the current scale and floor every
node/label/vessel draw. **The wrinkle is zoom**: at a fractional scale a
whole-pixel pan still resamples sprites, so this phase likely needs a
**quantised zoom ladder** (a fixed set of scales) rather than continuous pinch.
That is a feel change and wants Mac's eye.

**Phase 3 — THE SPRITE RULE (Mac's "billboard all textures").** Every sprite,
billboard, shadow and overlay floors its destination and draws at an integer
scale, in every view. Mechanical and wide — 55 sites in `surfaceWorld` alone —
but each one is low risk, and Phase 1's probe scores it honestly.

**Phase 4 — THE SURFACE.** The hard one, and two separable halves:

- **4a — world-locked terrain texture.** Kills the pattern crawling over the
  ground. The dungeon's technique ports directly and this is the bulk of the
  visible win. No feel cost.
- **4b — camera snapping.** Kills the residual movement, and unlocks the
  scroll-cache class of win here too. **It also quantises DRIVING** — at speed
  invisible, at slow manoeuvre potentially notchy. **This is the one real
  design decision in the arc.**

**Phase 5 — VESSEL / SYSTEM VIEW + interiors.** Same law, remaining surfaces.

## OPEN — the decision this arc turns on

**Is quantised camera motion acceptable in free-roam?** Everything except 4b is
a straight win with no feel cost. 4b is the difference between "much less
crawl" and "zero movement", and it is paid for in continuous camera motion.
**Recommendation: prototype 4b behind a flag and let Mac drive it** before
committing — the same way every visual piece in this project gets locked.

## Non-goals

- **Rendering terrain as billboards.** If "billboard all textures" were taken
  literally against the heightfield it would throw away the geometry and look
  worse. Terrain gets the world-lock + snap treatment, not billboarding.
- **Changing the art.** This arc moves nothing and recolours nothing; it only
  decides WHERE things land on the pixel grid.
