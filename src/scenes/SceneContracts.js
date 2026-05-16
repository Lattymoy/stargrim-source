// ─────────────────────────────────────────────────────────────
// Scene Transition Contracts
//
// Defines the required data shape for each scene's input.
// Call validateTransition(targetScene, data) before scene.start()
// to catch missing fields early (dev-only, gated on Vite DEV mode).
//
// Usage:
//   import { validateTransition } from './SceneContracts.js';
//   validateTransition('TitleScene', data);
//   SceneTransitionRenderer.fadeTo(this, 'TitleScene', data);
//
// Ported from vestige-gps client/scenes/SceneContracts.js.
// ─────────────────────────────────────────────────────────────

const IS_DEV = (typeof import.meta !== 'undefined' && import.meta.env?.DEV) || false;

/**
 * Contract definitions — required and recommended fields per target scene.
 *   required:    must be present or the scene will crash/malfunction
 *   recommended: should be present for full functionality
 *   check(data): custom validation, returns array of issue strings
 */
const CONTRACTS = {
  BootScene: {
    required: [],
    recommended: [],
  },

  TitleScene: {
    required: [],
    recommended: [],
  },
};

/**
 * Validate data for a scene transition.
 * Logs warnings for missing required/recommended fields.
 * @param {string} targetScene — scene key
 * @param {object} data — the data object passed to scene.start()
 * @returns {boolean} — true if all required fields present
 */
export function validateTransition(targetScene, data = {}) {
  if (!IS_DEV) return true;

  const contract = CONTRACTS[targetScene];
  if (!contract) {
    console.warn(`[SceneContract] no contract defined for "${targetScene}"`);
    return true;
  }

  const prefix = `[SceneContract → ${targetScene}]`;
  let valid = true;

  for (const field of contract.required) {
    if (data[field] == null) {
      console.error(prefix, `REQUIRED field missing: "${field}"`);
      valid = false;
    }
  }

  for (const field of contract.recommended) {
    if (data[field] == null) {
      console.warn(prefix, `recommended field missing: "${field}"`);
    }
  }

  if (contract.check) {
    const issues = contract.check(data);
    for (const issue of issues) {
      console.warn(prefix, issue);
    }
  }

  return valid;
}
