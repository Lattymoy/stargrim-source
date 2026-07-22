# Surface Quality Audit — 2026-07-22

**Status:** REFERENCE. Post-merge audit of the player-controlled surface quality change.
Pairs with [[Surface Loop]], [[Renderer Performance Arc]], and [[Resolution Coherence Arc]].

## Verdict

**SOUND AFTER TWO CORRECTIONS.** The root ownership change is correct: surface resolution is
static, Native is the default, and frame timing has no authority to lower quality. The audit
found one touch-input defect and one incomplete visual-coverage seam; both were corrected.
No automatic governor was restored.

## What is correct

- **Native is actual RS 1.** The terrain buffer is display-sized; the player and world no
  longer split across different automatic quality states.
- **Quality changes only through the settings store.** Resolution changes invalidate stale
  worker output and rebuild terrain, depth, and height buffers immediately.
- **The fallback is explicit.** Classic (RS 2), Performance (RS 3), and Low (RS 4) are manual,
  persistent choices rather than hidden reactions to movement, combat, or frame time.
- **Distant Terrain is independent.** Crisp is native presentation. Smooth is opt-in and
  deliberately routes only the far band through a half-display-resolution presentation
  buffer before interpolation; it is a style choice, not an automatic performance response.
- **Perspective march spacing stays.** It maps samples to output pixels; prior flattening cost
  about 50% more without changing measured mid/far output.

## Findings and corrections

### 1. Fixed: animated graphics rows and hitboxes occupied different coordinates

The panel translates its contents upward while opening, but the returned row hitboxes used
the un-translated final positions. A quick tap during the animation could close the panel or
change the wrong row despite touching visible text. The hitboxes now apply the same
`panelBot - botFull` translation as the drawn rows, and the contract gate holds that seam.

### 2. Fixed: two player-visible presets had no framebuffer golden

Native, Classic, and Smooth were deterministic and distinct, but Performance and Low were
covered only by mapping/unit assertions. Both now have full surface golden scenarios. The
quality-collapse gate requires Native, Classic, Performance, Low, and Smooth to produce five
distinct deterministic frames.

### 3. Fixed: the live harness reported RS but did not enforce the ownership law

The performance rig printed `rs` in flight and combat but failed only on terrain parity. It
now fails unless both sustained-load samples remain RS 1. This directly guards the change's
central promise: load may hurt frame rate, but it may not rewrite image quality. A stale
source comment that still named the removed governor was corrected at the same time.

## Validation

The final branch passed typecheck, the complete test runner, lint, production build, a
20-scenario two-sweep surface golden, and the live terrain parity/sensitivity rig.

### Headless CI measurement — diagnostic, not a device budget

| state | terrain ms | morph/FX ms | blit ms | atmo ms | total ms | reported FPS | RS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| descent | 69.36 | 2.57 | 0.06 | 0.07 | 72.06 | 20 | 1 |
| sealed combat | 115.48 | 3.38 | 0.05 | 0.08 | 119 | 20 | 1 |

Live byte-parity: 18 checked frames, 0 differing frames. The
deliberate one-pixel perturbation produced 11 differing frames, proving the gate
was live rather than a no-op.

These CI numbers are evidence of the tested path, not a mobile acceptance budget. Native
resolution is intentionally fidelity-first, and lower presets are the player-owned escape
hatch. Before release, capture p50/p95 on the target Android class in traversal, arrival,
and sealed combat. Do not reintroduce an automatic governor to satisfy that budget.

## Locked contract

1. Native (RS 1) is the default.
2. Movement, flight, combat, effects, and low frame rate never change RS.
3. Classic, Performance, and Low are explicit persistent settings.
4. Crisp is the default distant presentation; Smooth is opt-in.
5. Perspective-aware march spacing remains unless a new visible-detail proof overturns the
   prior measurement.
6. Every player-visible preset keeps a deterministic visual baseline.
7. Target-device performance is measured and documented, never solved by hidden quality loss.
