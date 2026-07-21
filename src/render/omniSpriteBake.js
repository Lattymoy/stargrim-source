// Shared atlas planning for omnidirectional pixel-art bakes.
//
// This module owns layout and indexing only. Model-specific bakers provide poses
// and renderers, while every asset shares one yaw order and one cell contract.

export const OMNI_YAWS = 8;

function positiveInt(value, name) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
}

export function wrapOmniYaw(yaw, yaws = OMNI_YAWS) {
  positiveInt(yaws, 'yaws');
  return ((Math.round(yaw) % yaws) + yaws) % yaws;
}

/**
 * @param {{ name: string, frames: number }[]} actions
 * @param {number} cellW
 * @param {number} cellH
 * @param {number} [yaws]
 */
export function planOmniAtlas(actions, cellW, cellH, yaws = OMNI_YAWS) {
  positiveInt(cellW, 'cellW');
  positiveInt(cellH, 'cellH');
  positiveInt(yaws, 'yaws');
  if (!Array.isArray(actions) || actions.length === 0) throw new Error('actions must not be empty');

  const rows = [];
  const ranges = {};
  for (const action of actions) {
    const name = action && action.name;
    if (typeof name !== 'string' || !name.trim()) throw new Error('every action needs a name');
    if (ranges[name]) throw new Error(`duplicate action: ${name}`);
    const frames = positiveInt(action.frames, `frames for ${name}`);
    const firstRow = rows.length;
    for (let frame = 0; frame < frames; frame++) rows.push({ action: name, frame });
    ranges[name] = { firstRow, frames };
  }

  return {
    rows,
    ranges,
    yaws,
    cols: yaws,
    width: cellW * yaws,
    height: cellH * rows.length,
    cells: rows.length * yaws,
    cellW,
    cellH,
  };
}

export function cellForOmniFrame(plan, action, frame, yaw, cellW = plan.cellW, cellH = plan.cellH) {
  const range = plan && plan.ranges && plan.ranges[action];
  if (!range) return null;
  const fi = Math.max(0, Math.min(range.frames - 1, Math.floor(frame)));
  return {
    x: wrapOmniYaw(yaw, plan.yaws) * cellW,
    y: (range.firstRow + fi) * cellH,
    w: cellW,
    h: cellH,
  };
}

export function cellForOmniAction(plan, action, u, yaw, cellW = plan.cellW, cellH = plan.cellH) {
  const range = plan && plan.ranges && plan.ranges[action];
  if (!range) return null;
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(u) ? u : 0));
  return cellForOmniFrame(plan, action, Math.floor(clamped * range.frames), yaw, cellW, cellH);
}

export function validateOmniPlan(plan) {
  const errors = [];
  if (!plan || !Array.isArray(plan.rows)) return ['plan has no rows'];
  if (!Number.isInteger(plan.yaws) || plan.yaws <= 0) errors.push('invalid yaw count');
  if (plan.cells !== plan.rows.length * plan.yaws) {
    errors.push('cell count does not match rows x yaws');
  }
  if (plan.width !== plan.cellW * plan.yaws) errors.push('atlas width does not match cells');
  if (plan.height !== plan.cellH * plan.rows.length) {
    errors.push('atlas height does not match rows');
  }
  for (const [action, range] of Object.entries(plan.ranges || {})) {
    const rows = plan.rows.slice(range.firstRow, range.firstRow + range.frames);
    if (
      rows.length !== range.frames ||
      rows.some((row, i) => row.action !== action || row.frame !== i)
    ) {
      errors.push(`non-contiguous action range: ${action}`);
    }
  }
  return errors;
}
