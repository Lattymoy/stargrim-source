// ─────────────────────────────────────────────────────────────
// WRECK SPEC — the ONE birth of a wreck's machine (Grade Arc S8).
//
// Procedural wreck descriptors are re-derived on the fly (wreckSites owns
// only the math), so the SPEC behind a site needs one owner or the S8 tilt
// would let render and claim roll different machines from the same seed.
// This seam is that owner: per session, per key, one generateMorphSpec call
// carrying the session's tilt -- fixed at surface ENTRY, so danger ratcheting
// mid-session moves the NEXT landing, not this one. A dynamic site that
// CARRIES its spec (a forfeited starter) is returned as-is, never rerolled.
// ─────────────────────────────────────────────────────────────

import { generateMorphSpec } from '../morph/morphgen.js';

let _rollK = 0;
let _landing = null;
const _specs = new Map();

/**
 * Fix the session's tilt (the ENGINE + danger k) for a LANDING. The same
 * landing key keeps BOTH the k and every spec already born -- a cavern round
 * trip re-enters the surface scene, and without the key the re-fix would
 * re-roll wrecks mid-landing as danger ratchets (audit f find). A new
 * landing drops the last session whole.
 */
export function setWreckSessionTilt(k, landingKey = null) {
  if (landingKey != null && landingKey === _landing) return;
  _landing = landingKey;
  _rollK = k > 0 ? k : 0;
  _specs.clear();
}

/** The machine behind a site: carried spec, or born ONCE under the session tilt. */
export function wreckSpecOf(w) {
  if (!w) return null;
  if (w.spec) return w.spec;
  let s = _specs.get(w.key);
  if (!s) {
    s = generateMorphSpec(w.morphSeed, { rollK: _rollK });
    _specs.set(w.key, s);
  }
  return s;
}
