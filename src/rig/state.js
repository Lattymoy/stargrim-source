// ── RIG STATE: the crew-rig's live driver state and its public setters ──────
// [[Crew Rig Arc]] S2 (2026-07-23), pulled forward from S5's staging: piece 9
// DRAWS (the hair extras append pixels at draw time) and reads ctx / origin /
// facing, so the state seam had to exist before customize could move. The
// lets are exported as LIVE ESM bindings -- every verbatim body in every rig
// module keeps reading bare names through its import, and init/setState
// mutate the one true copy here.

// ─── Module-internal state ────────────────────────────────────
export let canvas = null;
export let ctx = null;
export let ORIGIN_X = 0;
export let ORIGIN_Y = 0;
export let facing = 1;
export let mode = 'static';
export let af = 0;

// ─── Public init / state ──────────────────────────────────────
export function init(opts) {
  canvas = opts.canvas;
  ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ORIGIN_X = opts.originX != null ? opts.originX : canvas.width / 2;
  ORIGIN_Y = opts.originY != null ? opts.originY : canvas.height - 40;
}

export function setState(s) {
  if (s.facing !== undefined) facing = s.facing;
  if (s.mode !== undefined) mode = s.mode;
  if (s.af !== undefined) af = s.af;
}

export function getOrigin() {
  return { x: ORIGIN_X, y: ORIGIN_Y };
}
export function getCanvas() {
  return canvas;
}
export function getCtx() {
  return ctx;
}
export function getMode() {
  return mode;
}
export function getFacing() {
  return facing;
}
export function getAf() {
  return af;
}
