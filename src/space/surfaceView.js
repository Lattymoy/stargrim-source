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
  //
  // TWO SCALES, AND THE DIFFERENCE MATTERS ([[Morph Resolution Coherence Arc]] S1a).
  // ZV is the authored camera lens in CANVAS px per world unit -- sim state, eased
  // per form by updateMorph, and deliberately independent of any graphics setting.
  // ZVR is the RENDER scale, buffer px per world unit = ZV / RS, and it is what
  // every draw and every projection must use now that the world rasterises into a
  // buffer at 1/RS. Before S1a the second concept had no name, which is exactly how
  // the offsets (BW/2, HORIZON) moved to buffer space while the scale stayed in
  // canvas space: at RS 2 the world drew at twice its correct scale and the machine
  // sat 30.8% down the frame instead of 46.3%.
  //
  // Rule: if it is compared against BW/BH/HORIZON, or sizes something drawn into the
  // composite, it is ZVR. ZV is read only to derive ZVR and by the sim that eases it.
  ZV: 1.25, // AUTHORED LENS, canvas px/world unit; eased per form (rover 1.25 / walker 1.45)
  ZVR: 1.25, // RENDER scale, buffer px/world unit = ZV / RS. Derived, never authored.
  RS: 1, // the world pixel size in canvas px; owned by surfaceWorld, mirrored here so ZVR is derivable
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
  // combat sim + weapon state (V3.5 -- the head push dies with this batch)
  combatCamW: 0, // 0 traversal .. 1 combat: eases the steeper tilt + push-in + relief squeeze
  combatFace: 0, // the aim angle at the nearest enemy (the combo + step-in face this)
  comboActive: false, // true while a held-position combo is running
  comboT: 0, // stop-to-attack combo clock: advances ONLY while stopped in reach
  comboPrevT: 0, // last frame's comboT (to detect strike-instant crossings)
  comboGraceT: 0,
  gunAim: 0, // the aim raise 0..1: low ready out of combat, leveled in a fight
  hbMuzzleW: null, // the bore mouth in WORLD coords this frame (the slug / shell spawn point)
  hitstopT: 0, // impact freeze: world time crawls to ~8% while > 0 (a finisher/coup lands)
  muzzleFlashT: 0, // muzzle-flash hang after a shot (real time)
  muzzleScreen: null, // the bore's SCREEN point this frame (flash / shell-eject / charge-orb anchor)
  playerAtk: null, // { seq, t } fed to the player's buildWalker while a melee combo swings
  playerGun: null, // { aim, fire? } -- the heavy-bolt pose payload
  smashMeter: 0, // 0..1, charged by kills (spent on the coup-de-grace)
  wantSmash: false, // set when the SMASH button is tapped, consumed in the update
  PLAYER_COMBO: null, // the live combo string; boot-assigned to GREATSWORD_COMBO by surfaceWorld
  playerWeapon: 'greatsword', // 'greatsword' | 'heavybolt' -- equipped combat weapon
  // ── THE GRADE LOADOUT (Grade Arc S3, 2026-07-24) ── stamped by
  // setPlayerMorph / hydratePlayerMorph from the equipped spec + game state.
  morphGrade: 'E', // the mounted machine's grade; drives pool, barrier, speeds
  arenaPlayerHPMax: 100, // the armor curve over the base 100
  arenaPlayerShield: 0, // the live barrier -- drains first, NEVER refills mid-machine
  arenaPlayerShieldMax: 0, // the barrier the mount granted
  weaponGrades: null, // game.weapons: per-weapon grades ({ greatsword, heavybolt })
  weaponPlus: 0, // the persistent player-side forge level (+0..+15)
  fieldGrid: null,
  surf: null, // active surface FX palette (set in createSurface)
};
