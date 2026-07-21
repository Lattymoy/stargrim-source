import { cellForOmniFrame } from '../render/omniSpriteBake.js';
import { noteMorphRasterResult } from './morphRuntimeCache.js';

function actionMatchesForm(action, form) {
  return (
    (form === 'walk' && action.startsWith('walk-')) ||
    (form === 'morph' && action.startsWith('morph-')) ||
    (form === 'ship' && action.startsWith('ship-'))
  );
}

/**
 * Resolve a raster cell from an explicit immutable geometry token. Unlike the
 * compatibility `cellFor()` path in morphBake.js, this result cannot be changed
 * by another actor building geometry between selection and draw.
 */
export function cellForMorphToken(
  plan,
  form,
  yaw,
  token,
  cellW = plan && plan.cellW,
  cellH = plan && plan.cellH,
) {
  if (
    !plan ||
    !token ||
    typeof token.action !== 'string' ||
    !Number.isInteger(token.frame) ||
    !actionMatchesForm(token.action, form)
  ) {
    noteMorphRasterResult(false);
    return null;
  }
  const cell = cellForOmniFrame(plan, token.action, token.frame, yaw, cellW, cellH);
  noteMorphRasterResult(!!cell);
  return cell;
}
