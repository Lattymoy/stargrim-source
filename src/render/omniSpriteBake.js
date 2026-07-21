// Shared atlas planning for omnidirectional pixel-art bakes.
//
// This module owns layout, indexing and manifest validation only. Model-specific
// bakers provide poses and renderers, while every asset shares one yaw order and
// one cell-selection contract.

export const OMNI_YAWS = 8;
export const OMNI_PAGE_LIMIT = 4096;

function positiveInt(value, name) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
}

function finite(value) {
  return Number.isFinite(value);
}

function validCell(cell) {
  return (
    cell &&
    finite(cell.x) &&
    finite(cell.y) &&
    finite(cell.w) &&
    finite(cell.h) &&
    cell.w > 0 &&
    cell.h > 0
  );
}

export function publicAssetUrl(path, base = '/', origin = 'http://localhost') {
  const clean = String(path || '').replace(/^\/+/, '');
  const root = new URL(base || '/', origin);
  return new URL(clean, root.href.endsWith('/') ? root : `${root.href}/`).href;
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

/**
 * Split a normal global row plan into bounded texture pages without changing
 * action/frame ordering. The page is an output-storage decision; every action
 * retains one contiguous global range and cells resolve to page-local y values.
 */
export function planOmniAtlasPages(
  actions,
  cellW,
  cellH,
  {
    yaws = OMNI_YAWS,
    maxPageWidth = OMNI_PAGE_LIMIT,
    maxPageHeight = OMNI_PAGE_LIMIT,
  } = {},
) {
  positiveInt(maxPageWidth, 'maxPageWidth');
  positiveInt(maxPageHeight, 'maxPageHeight');
  const plan = planOmniAtlas(actions, cellW, cellH, yaws);
  if (plan.width > maxPageWidth) {
    throw new Error(`atlas row width ${plan.width} exceeds page width ${maxPageWidth}`);
  }
  const rowsPerPage = Math.floor(maxPageHeight / cellH);
  if (rowsPerPage < 1) throw new Error(`cell height ${cellH} exceeds page height ${maxPageHeight}`);

  const pages = [];
  for (let firstRow = 0; firstRow < plan.rows.length; firstRow += rowsPerPage) {
    const rowCount = Math.min(rowsPerPage, plan.rows.length - firstRow);
    pages.push({
      index: pages.length,
      firstRow,
      rowCount,
      width: plan.width,
      height: rowCount * cellH,
      cells: rowCount * yaws,
    });
  }

  return {
    ...plan,
    pages,
    rowsPerPage,
    maxPageWidth,
    maxPageHeight,
  };
}

export function cellForOmniFrame(plan, action, frame, yaw, cellW = plan.cellW, cellH = plan.cellH) {
  const range = plan && plan.ranges && plan.ranges[action];
  if (!range) return null;
  const fi = Math.max(
    0,
    Math.min(range.frames - 1, Number.isFinite(frame) ? Math.floor(frame) : 0),
  );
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

export function cellForOmniPagedFrame(plan, action, frame, yaw) {
  if (!plan || !Array.isArray(plan.pages) || !Number.isInteger(plan.rowsPerPage)) return null;
  const global = cellForOmniFrame(plan, action, frame, yaw);
  if (!global) return null;
  const globalRow = global.y / plan.cellH;
  const pageIndex = Math.floor(globalRow / plan.rowsPerPage);
  const page = plan.pages[pageIndex];
  if (!page || globalRow < page.firstRow || globalRow >= page.firstRow + page.rowCount) return null;
  return {
    page: pageIndex,
    x: global.x,
    y: (globalRow - page.firstRow) * plan.cellH,
    w: global.w,
    h: global.h,
  };
}

export function cellForOmniPagedAction(plan, action, u, yaw) {
  const range = plan && plan.ranges && plan.ranges[action];
  if (!range) return null;
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(u) ? u : 0));
  return cellForOmniPagedFrame(plan, action, Math.floor(clamped * range.frames), yaw);
}

/**
 * Number of animation frames described by one manifest action. The shared
 * runtime accepts both committed foe atlases (packed descriptors) and the
 * extractor's older nested-cell arrays while the build outputs converge.
 */
export function omniManifestFrameCount(action) {
  if (Array.isArray(action)) return action.length;
  return action && Number.isInteger(action.frames) && action.frames > 0 ? action.frames : 0;
}

/**
 * Resolve one source rectangle from an existing atlas manifest without changing
 * its packing. Packed actions use atlasX/Y + frame dimensions. Legacy grid
 * actions store an explicit cell for each frame/yaw. Both return the same cell
 * shape and yaw order.
 */
export function cellForOmniManifestFrame(faction, actionName, frame, yaw, yaws = OMNI_YAWS) {
  const action = faction && faction.actions && faction.actions[actionName];
  const frames = omniManifestFrameCount(action);
  if (!frames) return null;
  const fi = Math.max(0, Math.min(frames - 1, Number.isFinite(frame) ? Math.floor(frame) : 0));
  const yi = wrapOmniYaw(yaw, yaws);

  if (Array.isArray(action)) {
    const row = action[fi];
    const cell = Array.isArray(row) ? row[yi] : null;
    return validCell(cell) ? { x: cell.x, y: cell.y, w: cell.w, h: cell.h } : null;
  }

  if (
    !finite(action.atlasX) ||
    !finite(action.atlasY) ||
    !finite(action.frameW) ||
    !finite(action.frameH) ||
    action.frameW <= 0 ||
    action.frameH <= 0
  ) {
    return null;
  }
  return {
    x: action.atlasX + yi * action.frameW,
    y: action.atlasY + fi * action.frameH,
    w: action.frameW,
    h: action.frameH,
  };
}

export function cellForOmniManifestAction(faction, actionName, u, yaw, yaws = OMNI_YAWS) {
  const action = faction && faction.actions && faction.actions[actionName];
  const frames = omniManifestFrameCount(action);
  if (!frames) return null;
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(u) ? u : 0));
  return cellForOmniManifestFrame(faction, actionName, Math.floor(clamped * frames), yaw, yaws);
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

  if (plan.pages != null) {
    if (!Array.isArray(plan.pages) || !plan.pages.length) errors.push('paged plan has no pages');
    if (!Number.isInteger(plan.rowsPerPage) || plan.rowsPerPage <= 0) {
      errors.push('paged plan has invalid rowsPerPage');
    }
    let coveredRows = 0;
    for (let index = 0; index < (plan.pages || []).length; index++) {
      const page = plan.pages[index];
      if (!page || page.index !== index) errors.push(`invalid page index: ${index}`);
      if (!page || page.firstRow !== coveredRows) errors.push(`non-contiguous page rows: ${index}`);
      if (!page || !Number.isInteger(page.rowCount) || page.rowCount <= 0) {
        errors.push(`invalid page row count: ${index}`);
        continue;
      }
      if (page.width !== plan.width || page.width > plan.maxPageWidth) {
        errors.push(`page width exceeds plan: ${index}`);
      }
      if (page.height !== page.rowCount * plan.cellH || page.height > plan.maxPageHeight) {
        errors.push(`page height exceeds plan: ${index}`);
      }
      if (page.cells !== page.rowCount * plan.yaws) errors.push(`page cell count mismatch: ${index}`);
      coveredRows += page.rowCount;
    }
    if (coveredRows !== plan.rows.length) errors.push('paged rows do not cover the atlas');
  }

  return errors;
}

export function validateOmniManifestFaction(faction, yaws = OMNI_YAWS, label = 'faction') {
  const errors = [];
  if (!faction || typeof faction !== 'object') return [`${label} is missing`];
  if (typeof faction.atlas !== 'string' || !faction.atlas) errors.push(`${label} has no atlas`);
  if (!faction.actions || typeof faction.actions !== 'object') {
    errors.push(`${label} has no actions`);
    return errors;
  }

  const actions = Object.entries(faction.actions);
  if (!actions.length) errors.push(`${label} has no actions`);
  for (const [name, action] of actions) {
    const path = `${label}.${name}`;
    const frames = omniManifestFrameCount(action);
    if (!frames) {
      errors.push(`${path} has no frames`);
      continue;
    }
    if (Array.isArray(action)) {
      for (let frame = 0; frame < action.length; frame++) {
        const row = action[frame];
        if (!Array.isArray(row) || row.length !== yaws) {
          errors.push(`${path}[${frame}] does not contain ${yaws} yaws`);
          continue;
        }
        for (let yaw = 0; yaw < row.length; yaw++) {
          if (!validCell(row[yaw])) errors.push(`${path}[${frame}][${yaw}] is not a valid cell`);
        }
      }
      continue;
    }
    if (
      !finite(action.atlasX) ||
      !finite(action.atlasY) ||
      !finite(action.frameW) ||
      !finite(action.frameH) ||
      action.frameW <= 0 ||
      action.frameH <= 0
    ) {
      errors.push(`${path} is not a packed omnidirectional action`);
    }
  }
  return errors;
}

export function validateOmniRuntimeFaction(
  faction,
  {
    yaws = OMNI_YAWS,
    label = 'faction',
    requiredActions = [],
    requireAnchors = false,
    requireLoopTiming = false,
    imageSize = null,
  } = {},
) {
  const errors = validateOmniManifestFaction(faction, yaws, label);
  if (!faction || typeof faction !== 'object' || !faction.actions) return errors;

  for (const name of requiredActions) {
    if (!omniManifestFrameCount(faction.actions[name])) {
      errors.push(`${label} is missing required action: ${name}`);
    }
  }

  const checkBounds = imageSize != null;
  const imageValid =
    imageSize &&
    finite(imageSize.width) &&
    imageSize.width > 0 &&
    finite(imageSize.height) &&
    imageSize.height > 0;
  if (checkBounds && !imageValid) errors.push(`${label} has invalid image bounds`);

  for (const [name, action] of Object.entries(faction.actions)) {
    const path = `${label}.${name}`;
    const frames = omniManifestFrameCount(action);
    if (!frames) continue;

    if (!Array.isArray(action) && requireAnchors) {
      if (!finite(action.anchorX) || !finite(action.anchorY)) {
        errors.push(`${path} has invalid anchors`);
      }
    }
    if (
      !Array.isArray(action) &&
      requireLoopTiming &&
      action.loop &&
      !(finite(action.loopSec) && action.loopSec > 0)
    ) {
      errors.push(`${path} loops without positive loopSec`);
    }

    if (!imageValid) continue;
    for (let frame = 0; frame < frames; frame++) {
      for (let yaw = 0; yaw < yaws; yaw++) {
        const cell = cellForOmniManifestFrame(faction, name, frame, yaw, yaws);
        if (!cell) continue;
        if (
          cell.x < 0 ||
          cell.y < 0 ||
          cell.x + cell.w > imageSize.width ||
          cell.y + cell.h > imageSize.height
        ) {
          errors.push(`${path}[${frame}][${yaw}] exceeds atlas bounds`);
        }
      }
    }
  }

  return errors;
}

export function validateOmniManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object') return ['manifest is missing'];
  const yaws = Number.isInteger(manifest.angles) && manifest.angles > 0 ? manifest.angles : 0;
  if (!yaws) errors.push('manifest has an invalid angle count');
  if (!manifest.factions || typeof manifest.factions !== 'object') {
    errors.push('manifest has no factions');
    return errors;
  }
  for (const [name, faction] of Object.entries(manifest.factions)) {
    errors.push(...validateOmniManifestFaction(faction, yaws || OMNI_YAWS, `factions.${name}`));
  }
  return errors;
}
