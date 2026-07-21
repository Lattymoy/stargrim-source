// Render-scoped visibility policy for physical surface objects.
//
// The surface scene sets this only while a cloud-covered flight frame is being
// painted. Procedural ground-object providers read it and withhold physical
// descriptors, while waypoint providers remain untouched and continue to render.
let cloudOccluded = false;

export function setSurfaceGroundCloudOccluded(value) {
  cloudOccluded = !!value;
}

export function isSurfaceGroundCloudOccluded() {
  return cloudOccluded;
}
