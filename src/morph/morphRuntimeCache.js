// Runtime geometry cache for procedural morphs.
//
// The atlas and the live renderer share these cached face lists. A cached hit
// restores the matching pose anchors as well as the geometry, so shadows,
// weapons, muzzle positions and booster emitters remain tied to the same frame.

const entries = new Map();
const managedScopes = new Set();
const objectIds = new WeakMap();
const visualKeys = new WeakMap();
let faceTokens = new WeakMap();
let nextObjectId = 1;
let bakeDepth = 0;
let lastFresh = null;
let lastSelection = null; // compatibility only; new consumers use tokenForMorphFaces()

const stats = {
  registeredFrames: 0,
  geometryHits: 0,
  geometryBuilds: 0,
  bakeBuilds: 0,
  rasterHits: 0,
  rasterMisses: 0,
  bakeMs: 0,
  atlasBytes: 0,
};

function objectId(value) {
  if (value == null) return 'none';
  if (typeof value !== 'object' && typeof value !== 'function') return String(value);
  let id = objectIds.get(value);
  if (!id) {
    id = nextObjectId++;
    objectIds.set(value, id);
  }
  return String(id);
}

function stableVisual(value) {
  if (Array.isArray(value)) return value.map(stableVisual);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = stableVisual(value[key]);
    return out;
  }
  if (Number.isFinite(value)) return value;
  if (typeof value === 'string' || typeof value === 'boolean' || value == null) return value;
  return String(value);
}

// Cached face lists already contain palette colours. Object identity is not enough:
// makePalette() legitimately returns a new object with the same colours, while two
// owners may share geometry/topology and wear different colours. Content identity
// lets equivalent palettes share and prevents unlike palettes from crossing.
function visualKey(value) {
  if (value == null) return 'none';
  if (typeof value !== 'object' && typeof value !== 'function') return String(value);
  let key = visualKeys.get(value);
  if (!key) {
    key = JSON.stringify(stableVisual(value));
    visualKeys.set(value, key);
  }
  return key;
}

function scopeKey(kind, dims, topo, visual) {
  return `${kind}:${objectId(dims)}:${objectId(topo)}:${visualKey(visual)}`;
}

function entryKey(kind, dims, topo, visual, action, frame) {
  return `${scopeKey(kind, dims, topo, visual)}:${action}:${frame}`;
}

function rasterToken(kind, action, frame) {
  return Object.freeze({ kind, action, frame });
}

export function clonePoseState(value) {
  if (Array.isArray(value)) return value.map(clonePoseState);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value)) out[key] = clonePoseState(child);
    return out;
  }
  return value;
}

export function restorePoseState(target, snapshot) {
  for (const key of Object.keys(target)) if (!(key in snapshot)) delete target[key];
  for (const [key, value] of Object.entries(snapshot)) target[key] = clonePoseState(value);
}

function phaseFrame(phase, frames) {
  const tau = Math.PI * 2;
  const u = ((((phase || 0) % tau) + tau) % tau) / tau;
  const scaled = u * frames;
  const nearest = Math.round(scaled);
  // Authored bake phases are exact frame/frames multiples, but reconstructing
  // them through PI can land one ulp below the integer (3 becomes 2.999999...).
  // Snap only numerical near-integers; real time just below a boundary stays in
  // the previous frame.
  const frame = Math.abs(scaled - nearest) < 1e-9 ? nearest : Math.floor(scaled);
  return ((frame % frames) + frames) % frames;
}

function nearestFrame(value, first, last, frames) {
  const u = Math.max(0, Math.min(1, (value - first) / Math.max(1e-6, last - first)));
  return Math.max(0, Math.min(frames - 1, Math.round(u * (frames - 1))));
}

function quietGun(gun) {
  if (!gun) return true;
  return (
    !gun.lob &&
    Math.abs(gun.aim || 0) < 0.02 &&
    Math.abs(gun.recoil || 0) < 0.02 &&
    Math.abs(gun.pitch || 0) < 0.02 &&
    Math.abs(gun.bolt || 0) < 0.02 &&
    Math.abs(gun.glow || 0) < 0.02
  );
}

export function classifyMorphGeometry(kind, pose) {
  if (!pose) return null;

  if (kind === 'walker') {
    const m = pose.m == null ? 1 : pose.m;
    const mov = pose.mov || 0;
    const weapon = pose.weapon || 'bare';
    if (
      pose.atk ||
      (pose.gun && !quietGun(pose.gun)) ||
      Math.abs(pose.air || 0) > 0.02 ||
      Math.abs(pose.run || 0) > 0.02 ||
      pose.stance ||
      pose.carryWalk
    )
      return null;

    if (m >= 0.97 && mov >= 0.995 && (weapon === 'greatsword' || weapon === 'heavybolt')) {
      return { action: `walk-${weapon}`, frame: phaseFrame(pose.phase, 8) };
    }

    if (mov <= 0.02 && m >= 0 && m <= 0.5 && weapon === 'bare') {
      return { action: 'morph-bare', frame: nearestFrame(m, 0, 0.5, 6) };
    }

    if (
      mov <= 0.02 &&
      m >= 0.52 &&
      m <= 0.85 &&
      (weapon === 'greatsword' || weapon === 'heavybolt')
    ) {
      return { action: `morph-${weapon}`, frame: nearestFrame(m, 0.52, 0.85, 5) };
    }
    return null;
  }

  if (kind === 'ship') {
    const s = pose.s == null ? 1 : pose.s;
    if (s < 0.995 || Math.abs(pose.gear || 0) > 0.02 || Math.abs(pose.bank || 0) > 0.02) {
      return null;
    }
    const thrust = Math.max(0, Math.min(1, pose.thrust || 0));
    const frame = nearestFrame(thrust, 0, 1, 3);
    return { action: ['ship-idle', 'ship-cruise', 'ship-thrust'][frame], frame: 0 };
  }

  return null;
}

export function resetMorphBakeSession() {
  entries.clear();
  managedScopes.clear();
  faceTokens = new WeakMap();
  lastFresh = null;
  lastSelection = null;
  for (const key of Object.keys(stats)) stats[key] = 0;
}

export function beginMorphBake() {
  bakeDepth++;
}

export function endMorphBake() {
  bakeDepth = Math.max(0, bakeDepth - 1);
  if (bakeDepth === 0) lastFresh = null;
}

export function resolveMorphGeometry(kind, pose, dims, topo, visual) {
  if (bakeDepth > 0) return null;
  const selection = classifyMorphGeometry(kind, pose);
  const scope = scopeKey(kind, dims, topo, visual);
  if (!selection || !managedScopes.has(scope)) {
    lastSelection = null;
    return null;
  }

  const hit = entries.get(entryKey(kind, dims, topo, visual, selection.action, selection.frame));
  if (!hit) {
    lastSelection = null;
    stats.geometryBuilds++;
    return null;
  }

  stats.geometryHits++;
  lastSelection = hit.token;
  faceTokens.set(hit.faces, hit.token);
  return hit;
}

export function recordFreshMorphGeometry(kind, pose, dims, topo, visual, faces, poseState) {
  faceTokens.delete(faces);
  lastFresh = {
    kind,
    dims,
    topo,
    visual,
    faces,
    pose: clonePoseState(pose),
    poseState: clonePoseState(poseState),
  };
  if (bakeDepth > 0) stats.bakeBuilds++;
  else if (managedScopes.has(scopeKey(kind, dims, topo, visual))) stats.geometryBuilds++;
}

export function registerLastMorphGeometry(action, frame) {
  const fresh = lastFresh;
  if (!fresh) return false;
  const key = entryKey(fresh.kind, fresh.dims, fresh.topo, fresh.visual, action, frame);
  const token = rasterToken(fresh.kind, action, frame);
  if (!entries.has(key)) stats.registeredFrames++;
  entries.set(key, {
    faces: fresh.faces,
    pose: fresh.pose,
    poseState: fresh.poseState,
    action,
    frame,
    token,
  });
  faceTokens.set(fresh.faces, token);
  managedScopes.add(scopeKey(fresh.kind, fresh.dims, fresh.topo, fresh.visual));
  return true;
}

export function tokenForMorphFaces(faces) {
  return faces && typeof faces === 'object' ? faceTokens.get(faces) || null : null;
}

export function getLastMorphRasterSelection() {
  return lastSelection;
}

export function noteMorphRasterResult(hit) {
  if (hit) stats.rasterHits++;
  else stats.rasterMisses++;
}

export function setMorphBakeMeasurement({ bakeMs, atlasBytes }) {
  if (Number.isFinite(bakeMs)) stats.bakeMs = bakeMs;
  if (Number.isFinite(atlasBytes)) stats.atlasBytes = atlasBytes;
}

export function getMorphBakeStats() {
  const rasterTotal = stats.rasterHits + stats.rasterMisses;
  const geometryTotal = stats.geometryHits + stats.geometryBuilds;
  return {
    ...stats,
    geometryHitPct: geometryTotal ? Math.round((100 * stats.geometryHits) / geometryTotal) : 0,
    rasterHitPct: rasterTotal ? Math.round((100 * stats.rasterHits) / rasterTotal) : 0,
  };
}

export function clearMorphBakeCache() {
  resetMorphBakeSession();
}

if (typeof window !== 'undefined') window['__morphBake'] = getMorphBakeStats;
