// ── SURFACE VIEW STATE ───────────────────────────────────────────────────────
// [[SurfaceView Arc]] V1 (2026-07-23, Mac locked the open): ONE object for the
// per-frame view + presentation state the extracted slices read. The four
// slices' mirror-let blocks and sync functions retire onto this — the mirrors
// were always a stand-in for it.
//
// OWNERSHIP, V1: surfaceWorld still owns the source lets and writes V once at
// renderSurface's head (the same single early site the head-push doctrine
// proved on GAS/jovian); the slices READ V and write nothing. V2+ migrates
// the writers themselves (camera cluster, motion/figure/park, then the drive
// step as a function of V) — see the arc doc's staging.
//
// The two boundary rules the extraction arc paid for still stand:
//   - refs created MID-FRAME (roverBuf) do not live here — they ride the
//     call-site pose bag, because a head write is stale for them
//   - frame-locals of renderMorph (pose, posture, ground row) are not view
//     state and stay on the bag
export const V = {
  // frame / canvas
  gctx: null,
  BW: 0,
  BH: 0,
  nowT: 0,
  dtReal: 0,
  // projection / camera
  ZV: 1.25, // vertical projection scale; eased per form (rover 1.25 / walker 1.45, proto 2502-2509)
  T_CT: 1, // terrain tilt (from camTilt; boot-assigned, re-derived per frame under combat)
  T_HS: 1.25, // elevation -> screen px (relief; compresses a touch at the steeper combat angle)
  HORIZON: 0,
  camZ: 0, // eased to the rover's ground height by updateMorph
  camVert: 0, // camera vertical: landing bob + speed rumble, set by updateMorph
  camBob: 0, // landing-bob spring (kicked by touchdown impact in updateMorph)
  camBobV: 0,
  camShX: 0, // horizontal shake: 0 in traversal; combat footstep/strike shake + kick drive it
  camShakeAmp: 0, // footstep/seal shake amplitude; decays fast, resampled per frame
  camKickX: 0, // directional strike punch ALONG the cut (springs back); rides dtReal
  camKickY: 0,
  camTilt: 0, // boot-assigned to TILT_EXPLORE by surfaceWorld; eases toward TILT_COMBAT in a fight
  // world mode
  gasGiantMode: false,
  // motion / figure / park (V3)
  onFoot: false, // true while piloting the starfarer on foot (out of the morph)
  arrivalT: null, // ship-arrival descent timer (s); null when not arriving (spawn-from-orbit)
  exitT: null, // surface-exit ascent timer (s); null when not taking off (inverse of arrivalT)
  arrivalColX: 0,
  arrivalColY: 0, // the spawn: the camera holds here until the ship glides in, then follows
  parkX: 0, // where the morph is parked while on foot, so it stays put + visible
  parkY: 0,
  parkHeading: 0, // the morph's facing when parked, so re-entry does not snap-rotate it
  figMov: 0, // eased gait intensity 0..1 (on foot)
  figPhase: 0, // gait cycle phase
  figRun: 0, // eased run blend 0..1
  dtScene: 0, // world dt (crawls under hitstop) -- for render-side FX that should HANG
  // combat / extraction presentation
  arena: null,
  extractor: null,
  cdRing: -1,
  depositNode: null,
  ROVER_ANCHOR: 0,
  enemyBuf: null,
  enemyShadowBuf: null,
  enShCtx: null,
  ENEMY_PAL: null,
  defeatFlash: 0,
  defeatT: 0,
  playerHitFlash: 0,
  slamFlash: 0,
  smashFlash: 0,
  wallStrike: 0,
  wallStrikeAng: 0,
  arenaPlayerHP: 100,
};
