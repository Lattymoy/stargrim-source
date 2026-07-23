// ── RENDER FEATURE REGISTRY ──────────────────────────────────────────────────
// Hoisted out of surfaceWorld for the extraction arc (slice 1, wreckRender):
// each slice imports its own flag from here, and surfaceWorld keeps the rest,
// so no slice ever needs to import surfaceWorld back (no cycles). Two jobs
// unchanged from S5: (1) the golden-coverage law -- every flag must MOVE at
// least one parity scenario when turned off, proven by
// test-harness/golden-coverage.mjs -- and (2) the seam map itself. Gameplay
// never touches these; they exist for the harness (window.__renderFeatures).
export const RENDER_FEATURES = {
  wrecks: true,
  caveMouths: true,
  atmo: true,
  eventRings: true,
  extractor: true,
  settlements: true, // Settlement Arc S5 (2026-07-23): the bake + render gate
};
if (typeof window !== 'undefined') window['__renderFeatures'] = RENDER_FEATURES;
