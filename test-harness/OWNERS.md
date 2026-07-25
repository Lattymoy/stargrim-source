# SUITE OWNERS (Gate Housekeeping Arc S1)

**THE GOLDENS ARE NOT IN `test:fast`** (added 2026-07-24, after a live
incident). `surface-parity` and `rig-parity` are separate harnesses, so a
deliberate behaviour change can land fully green on `test:fast` and leave the
golden RED on main -- which is exactly what happened when Grade Arc S3 raised
top speed by grade and added the combat barrier: three DRIVE scenarios and
COMBAT/sealed moved, nobody re-baselined, and the red survived TWO subsequent
audits before a third caught it. If your change can move a pixel, run
`node test-harness/surface-parity.mjs --group <G>` for the groups you touched
(about 40s each) and re-baseline deliberately, in the same commit, saying why.

The law: **a suite you land red on main is yours to green before any other
work** -- six recorded incidents of a session leaving a shared gate red, three
in one day, are why this file exists. The owner label names the SUBSYSTEM a
suite belongs to; a session working that subsystem owns its gates for the
session. Meta gates (META) belong to the housekeeping arc. This table is
gated: parity-baseline.test.mjs asserts a bijection between these rows and
test-harness/tests/*.test.mjs, so a new suite without an owner fails red.

| suite | owner |
|---|---|
| ambience.test.mjs | AUDIO |
| audio-rng.test.mjs | AUDIO |
| bible-drift.test.mjs | META |
| bible.test.mjs | META |
| build-inputs.test.mjs | META |
| cave-entry.test.mjs | CAVERN |
| cave-mouths.test.mjs | CAVERN |
| cave-transition.test.mjs | CAVERN |
| cavern-formations.test.mjs | CAVERN |
| cavern-contract-repair.test.mjs | CAVERN |
| cavern-debug.test.mjs | CAVERN |
| cavern-field.test.mjs | CAVERN |
| cavern-layout.test.mjs | CAVERN |
| cavern-names.test.mjs | CAVERN |
| cavern-onfoot.test.mjs | CAVERN |
| cavern-presentation.test.mjs | CAVERN |
| cavern-scale-sprint.test.mjs | CAVERN |
| cavern-progress.test.mjs | CAVERN |
| cavern-scene-contract.test.mjs | CAVERN |
| cavern-view.test.mjs | CAVERN |
| cavern-wall-joints.test.mjs | CAVERN |
| celestial.test.mjs | SPACE |
| cloud-motion.test.mjs | SURFACE |
| hud-gestures-e2e.test.mjs | UI |
| codex-materials.test.mjs | UI |
| cockpit-bays.test.mjs | UI |
| collapse-audio.test.mjs | AUDIO |
| combat-core.test.mjs | COMBAT |
| combat-drops.test.mjs | COMBAT |
| crew-unification.test.mjs | CREW |
| crew-portraits.test.mjs | UI |
| dead-code.test.mjs | META |
| cosmos-spine.test.mjs | SPACE |
| crew-wages.test.mjs | ECONOMY |
| danger.test.mjs | SPACE |
| dungeon-encounters.test.mjs | CAVERN |
| dungeon-foes.test.mjs | CAVERN |
| dungeon-nav.test.mjs | CAVERN |
| encounter-zones.test.mjs | SURFACE |
| extraction-loop.test.mjs | COMBAT |
| figure.test.mjs | UI |
| foe-figures.test.mjs | CAVERN |
| found-morph-entry.test.mjs | MORPH |
| gap-hop.test.mjs | SURFACE |
| gate-hollowness.test.mjs | META |
| galaxy-field.test.mjs | SPACE |
| game-state.test.mjs | SPINE |
| grade-cavern.test.mjs | GRADE |
| grade-engine.test.mjs | GRADE |
| grade-injury.test.mjs | GRADE |
| grade-ladder.test.mjs | GRADE |
| grade-modules.test.mjs | GRADE |
| grade-records.test.mjs | GRADE |
| grade-surface.test.mjs | GRADE |
| grade-workshop.test.mjs | GRADE |
| graphics-settings.test.mjs | SURFACE |
| hangar-panel.test.mjs | VESSEL |
| integer-presentation.test.mjs | CORE |
| inventory-grid.test.mjs | ECONOMY |
| inventory-items.test.mjs | ECONOMY |
| loot-payout.test.mjs | ECONOMY |
| model-floor.test.mjs | META |
| materials.test.mjs | ECONOMY |
| morph-livery.test.mjs | MORPH |
| morph-attack.test.mjs | MORPH |
| morph-fold.test.mjs | MORPH |
| module-unlock.test.mjs | VESSEL |
| morph-icon.test.mjs | VESSEL |
| morph-roster.test.mjs | MORPH |
| morph-stats.test.mjs | MORPH |
| morph-wreck.test.mjs | MORPH |
| morphgen.test.mjs | MORPH |
| near-clip.test.mjs | CAVERN |
| neutron-gates.test.mjs | SPACE |
| node-markers.test.mjs | SPACE |
| orphans.test.mjs | META |
| parity-baseline.test.mjs | META |
| perf-budget.test.mjs | META |
| pixel-text.test.mjs | UI |
| placement-cost.test.mjs | SURFACE |
| player-morph.test.mjs | MORPH |
| precommit-hook.test.mjs | META |
| cavern-biome-ramp.test.mjs | CAVERN |
| morph-buffer-fit.test.mjs | MORPH |
| morph-resolution.test.mjs | MORPH |
| render-features.test.mjs | META |
| prototype-hygiene.test.mjs | META |
| save-game.test.mjs | CORE |
| schematic-layout.test.mjs | SPACE |
| shell.test.mjs | META |
| ship-stats.test.mjs | VESSEL |
| space-data.test.mjs | SPACE |
| space-map.test.mjs | SPACE |
| starfarer-roster.test.mjs | VESSEL |
| starfarer.test.mjs | VESSEL |
| station-panel-controller.test.mjs | VESSEL |
| station-panel.test.mjs | VESSEL |
| structure-models.test.mjs | SETTLEMENT |
| rig-barrel.test.mjs | RIG |
| surface-action-input.test.mjs | SURFACE |
| surface-action-visual.test.mjs | SURFACE |
| surface-ground-cloud-visibility.test.mjs | SURFACE |
| surface-quality-contract.test.mjs | SURFACE |
| surface-world.test.mjs | SURFACE |
| terrain-cache.test.mjs | SURFACE |
| travel-clock.test.mjs | SPACE |
| vessel-transit.test.mjs | VESSEL |
| warp-cores.test.mjs | ECONOMY |
| wreck-claim-confirm.test.mjs | MORPH |
| wreck-interaction.test.mjs | MORPH |
| wreck-render.test.mjs | MORPH |
| wreck-sites.test.mjs | MORPH |
| zone-spacing.test.mjs | SURFACE |
