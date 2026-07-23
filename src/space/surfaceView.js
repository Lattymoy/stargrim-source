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
  ZV: 1.25,
  T_CT: 1,
  T_HS: 0,
  HORIZON: 0,
  camZ: 0,
  camShX: 0,
  // world mode
  gasGiantMode: false,
  onFoot: false,
  arrivalT: 0,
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
