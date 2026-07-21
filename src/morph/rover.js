// Public morph renderer facade.
//
// The original renderer lives in roverCore.js. These two builders add a
// conservative runtime geometry cache; all other exports remain byte-identical.

import * as core from './roverCore.js';
import {
  recordFreshMorphGeometry,
  resolveMorphGeometry,
  restorePoseState,
} from './morphRuntimeCache.js';

export * from './roverCore.js';

export function buildWalker(C, pose, dims, topo) {
  const cached = resolveMorphGeometry('walker', pose, dims, topo, C);
  if (cached) {
    restorePoseState(core.walkerPose, cached.poseState);
    return cached.faces;
  }
  const faces = core.buildWalker(C, pose, dims, topo);
  recordFreshMorphGeometry('walker', pose, dims, topo, C, faces, core.walkerPose);
  return faces;
}

export function buildShip(C, pose, dims, topo) {
  const cached = resolveMorphGeometry('ship', pose, dims, topo, C);
  if (cached) {
    restorePoseState(core.shipPose, cached.poseState);
    return cached.faces;
  }
  const faces = core.buildShip(C, pose, dims, topo);
  recordFreshMorphGeometry('ship', pose, dims, topo, C, faces, core.shipPose);
  return faces;
}
