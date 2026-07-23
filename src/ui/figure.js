// ── THE FIGURE: the on-foot pilot as an omnidirectional VOXEL model ───────
// Recreates the standing soldier reference 1:1 in our voxel pixel-art system
// (the same box/face geometry + renderRoverSprite rasterizer the rover and
// the walker ride). A true 3D model that renders at ANY heading, sun-shaded
// and band-quantized by the shared renderer, so it turns with the camera.
//
// Reference (uploads/15170.png, top-left pose): a tactical human, ~7 heads
// tall, standing at ease -- helmeted head, broad shoulders, arms hanging at
// the sides with a faint gap then meeting near the hip, waist taper, boots
// shoulder-width apart.
//
// ── ANIMATION (mirrors the bot's gait, buildWalker) ──────────────────────
// The limbs are ORIENTED SEGMENTS between joints. pose: { phase, mov, t }.
//   - LEGS run 180 deg out of phase on a RECTIFIED gait: during stance the
//     foot sweeps straight back at world speed (no skating); during swing it
//     returns forward on a sin() lift arc. A two-bone law-of-cosines solve
//     (ikYZ) places the knee so the legs genuinely bend.
//   - ARMS swing CONTRALATERALLY (right arm with the left leg) as a shoulder
//     pendulum, elbow IK-solved with a back-bend.
//   - BODY: vertical bob (peaks mid-swing, dips at each plant), lateral sway
//     over the planted foot, hips/shoulders counter-rotate, the head rides
//     its own nod. At mov=0 every channel is zero -> the clean idle stance.
//
// Frame: z up (0 = ground, ~16 = crown), x = left/right, y = depth and the
// FORWARD travel axis (+y is the way the model walks/faces).

import { renderRoverSprite } from '../morph/rover.js';

// ── palette: the silhouette identity is DARK; tonal separation only exists
// so the 3D form reads when the figure turns. flatBlack collapses it. ──
export function figurePalette(opt = {}) {
  if (opt.flatBlack) {
    const k = [14, 15, 19];
    return { skin: k, suit: k, suitD: k, gear: k, boot: k, helm: k, visor: k };
  }
  return {
    suit: [40, 43, 51],
    suitD: [28, 30, 37],
    gear: [33, 35, 43],
    boot: [22, 23, 29],
    helm: [30, 32, 39],
    visor: [52, 56, 66],
    skin: [46, 44, 48],
  };
}

// ── gait: the two foot targets (ankle points) for a pose. Pure -- the test
// asserts no-skate from this, and surface-view can hang dust off the planted
// foot. legX lateral, Shalf half-stride (y), SFRAC stance fraction. ──
export function figureGait(opt = {}) {
  const T = opt.tall || 1;
  const legT = opt.legT || 1;
  const hipW = opt.hipW || 1;
  const ph = opt.phase || 0;
  const mov = Math.max(0, Math.min(1, opt.mov || 0));
  const run = Math.max(0, Math.min(1, opt.run || 0));
  const frantic = Math.max(0, Math.min(1, opt.frantic || 0));
  const legX = 0.92 * hipW;
  // a run reaches further per step (longer stride) and lifts the knees higher
  // (toward a flight phase); frantic is a touch longer + irregular
  const stride = 1 + RUN_GAIT.stride * run + 0.28 * frantic;
  const Shalf = 1.55 * stride * mov;
  const SFRAC = 0.6;
  const TAU = Math.PI * 2;
  const feet = [];
  for (const s of [1, -1]) {
    const phl = ph + (s > 0 ? 0 : Math.PI);
    const fn = (((phl % TAU) + TAU) % TAU) / TAU;
    let footY, lift, planted;
    if (fn < SFRAC) {
      const u = fn / SFRAC;
      footY = Shalf * (1 - 2 * u);
      lift = 0;
      planted = true;
    } else {
      const u = (fn - SFRAC) / (1 - SFRAC);
      footY = Shalf * (2 * u - 1);
      lift =
        Math.pow(Math.sin(u * Math.PI), 0.78) *
        (1.25 + RUN_GAIT.kneeLift * run + 0.45 * frantic) *
        mov;
      planted = false;
    }
    feet.push({ pos: [s * legX, footY, 0.72 * T + lift], planted, lift });
  }
  return { feet, legT, T }; // feet[0] = right (s=+1), feet[1] = left
}

// Strike timing for the melee punch -- one source of truth shared by the
// `punch` pose layer and the interaction runner (so the defender's flinch can
// be synced to the exact impact). Returns the strike extension (0 = guard,
// 1 = full reach) and the cycle phase; impact lands at IMPACT_PH.
export const PUNCH_RATE = 1.4; // punches per second
export const IMPACT_PH = 0.3; // cycle phase at full extension
export function figureStrikePhase(t, rate = PUNCH_RATE) {
  const pp = (((t * rate) % 1) + 1) % 1;
  const sm = (x) => x * x * (3 - 2 * x);
  const ext = pp < IMPACT_PH ? sm(pp / IMPACT_PH) : 1 - sm((pp - IMPACT_PH) / (1 - IMPACT_PH));
  return { pp, ext };
}

// Swing timing for the two-handed MELEE BLADE -- the same "one source of truth"
// idea as figureStrikePhase, so a defender's flinch can be synced to the exact
// impact. A heavy weapon is not a jab: the cycle is WIND-UP (blade goes up and
// back over the shoulder, slow), STRIKE (accelerating chop down and through --
// the fastest part, and the shortest), then RECOVERY back to guard. `ang` is the
// blade's pitch in radians (+ = raised, - = chopped down past horizontal) and
// `ext` is how far the swing has committed (drives arm reach and body weight).
export const SLASH_RATE = 0.78; // swings per second
export const SLASH_WINDUP = 0.34; // cycle phase where the wind-up ends
export const SLASH_IMPACT_PH = 0.48; // cycle phase at impact
export function figureSlashPhase(t, rate = SLASH_RATE) {
  const pp = (((t * rate) % 1) + 1) % 1;
  const sm = (x) => x * x * (3 - 2 * x);
  const READY = 0.34, // guard: blade up at an angle, ready
    RAISED = 2.15, // wound up over the shoulder
    LOW = -0.4; // followed through, just past horizontal (a chop stops on the target, it does not bury itself in the ground)
  let ang, ext;
  if (pp < SLASH_WINDUP) {
    const u = sm(pp / SLASH_WINDUP);
    ang = READY + (RAISED - READY) * u;
    ext = 0.22 * u;
  } else if (pp < SLASH_IMPACT_PH) {
    const u = (pp - SLASH_WINDUP) / (SLASH_IMPACT_PH - SLASH_WINDUP);
    const uu = u * u; // accelerates INTO the cut -- the weight of the thing
    ang = RAISED + (LOW - RAISED) * uu;
    ext = 0.22 + 0.78 * uu;
  } else {
    const u = sm((pp - SLASH_IMPACT_PH) / (1 - SLASH_IMPACT_PH));
    ang = LOW + (READY - LOW) * u;
    ext = 1 - 0.88 * u;
  }
  return { pp, ang, ext };
}

// two-bone IK in the SAGITTAL (y,z) plane (the figure strides in y). H -> F,
// bones l1/l2, bend = +1 knee-forward (+y) / -1 elbow-back (-y). Returns the
// mid joint; x is the midpoint of H,F (limbs stay in their own vertical slab).
function ikYZ(H, F, l1, l2, bend) {
  const dy = F[1] - H[1],
    dz = F[2] - H[2];
  let d = Math.hypot(dy, dz);
  const dMax = l1 + l2 - 0.02,
    dMin = Math.abs(l1 - l2) + 0.02;
  if (d > dMax) d = dMax;
  else if (d < dMin) d = dMin;
  const base = Math.atan2(dz, dy);
  let cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  if (cosA > 1) cosA = 1;
  else if (cosA < -1) cosA = -1;
  const ang = base + bend * Math.acos(cosA);
  return [(H[0] + F[0]) / 2, H[1] + Math.cos(ang) * l1, H[2] + Math.sin(ang) * l1];
}

// ── the model. Returns a face list for renderRoverSprite. ──
// opt: proportion dials (tall/shoulderW/chestD/armT/legT/hipW/headS, all 1)
// plus the pose: phase (rad), mov (0..1 gait weight), t (seconds, idle life).
/** RUN GAIT tuning. These are the numbers that decide how a sprint FEELS, pulled
 *  out of the pose code so they can be dialled live in the NPC editor instead of
 *  edited by hand. Defaults are the values the run shipped with -- changing none
 *  of them reproduces the original gait exactly.
 *
 *   stride    how much further each step reaches at a full run
 *   kneeLift  knee height through the swing (toward a flight phase)
 *   cadence   how much faster the legs turn over (read by the animator)
 *   lean      forward pitch of the torso into the sprint
 *   bob       vertical pound per stride
 *   sway      lateral torso roll at speed
 *   chin      how far the head leads
 */
export const RUN_GAIT = {
  stride: 1.3,
  kneeLift: 2.55,
  cadence: 2.05,
  lean: 0.24,
  bob: 1.6,
  sway: 0.32,
  chin: -0.5,
};

export function buildFigure(P, opt = {}) {
  const faces = [];
  const D = {
    tall: 1,
    shoulderW: 1,
    chestD: 1,
    armT: 1,
    legT: 1,
    hipW: 1,
    headS: 1,
    ...opt,
  };
  const T = D.tall;
  const z = (v) => v * T;

  function pushFace(p, b, n) {
    faces.push({ p, b, n, w: null });
  }
  // axis-aligned box with optional yaw-about-z + translate (upper-body
  // twist/sway/bob). Normals rotate with the yaw so culling/shading hold.
  function boxT(x0, x1, y0, y1, z0, z1, yaw, ox, oy, oz, top, side, bot) {
    bot = bot || side;
    const cy = Math.cos(yaw || 0),
      sy = Math.sin(yaw || 0);
    const tf = (x, y, zz) => [
      x * cy - y * sy + (ox || 0),
      x * sy + y * cy + (oy || 0),
      zz + (oz || 0),
    ];
    const rn = (n) => [n[0] * cy - n[1] * sy, n[0] * sy + n[1] * cy, n[2]];
    const c = [
      tf(x0, y0, z0),
      tf(x1, y0, z0),
      tf(x1, y1, z0),
      tf(x0, y1, z0),
      tf(x0, y0, z1),
      tf(x1, y0, z1),
      tf(x1, y1, z1),
      tf(x0, y1, z1),
    ];
    pushFace([c[4], c[5], c[6], c[7]], top, rn([0, 0, 1]));
    pushFace([c[3], c[2], c[1], c[0]], bot, rn([0, 0, -1]));
    pushFace([c[1], c[2], c[6], c[5]], side, rn([1, 0, 0]));
    pushFace([c[0], c[4], c[7], c[3]], side, rn([-1, 0, 0]));
    pushFace([c[3], c[7], c[6], c[2]], side, rn([0, 1, 0]));
    pushFace([c[0], c[1], c[5], c[4]], side, rn([0, -1, 0]));
  }
  // z-tapered box: a top rectangle (half-width hwT, depth [yt0,yt1]) lofted
  // to a bottom rectangle (hwB, [yb0,yb1]) between z0..z1, with yaw+offset
  // like boxT. The four side faces are SLANTED -> a real angled taper (the
  // lower torso narrowing into the waist), not a vertical step. Side normals
  // are computed from the slant so culling/shading hold.
  function taperT(hwT, hwB, yt0, yt1, yb0, yb1, z0, z1, yaw, ox, oy, oz, top, side, bot) {
    bot = bot || side;
    const cy = Math.cos(yaw || 0),
      sy = Math.sin(yaw || 0);
    const tf = (x, y, zz) => [
      x * cy - y * sy + (ox || 0),
      x * sy + y * cy + (oy || 0),
      zz + (oz || 0),
    ];
    const rn = (n) => {
      const v = [n[0] * cy - n[1] * sy, n[0] * sy + n[1] * cy, n[2]];
      const l = Math.hypot(v[0], v[1], v[2]) || 1e-4;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    // 0..3 bottom (z0), 4..7 top (z1)
    const c = [
      tf(-hwB, yb0, z0),
      tf(hwB, yb0, z0),
      tf(hwB, yb1, z0),
      tf(-hwB, yb1, z0),
      tf(-hwT, yt0, z1),
      tf(hwT, yt0, z1),
      tf(hwT, yt1, z1),
      tf(-hwT, yt1, z1),
    ];
    const dz = z1 - z0;
    pushFace([c[4], c[5], c[6], c[7]], top, rn([0, 0, 1]));
    pushFace([c[3], c[2], c[1], c[0]], bot, rn([0, 0, -1]));
    // +x: outward+slant (narrowing up -> normal tilts up). -x mirrors.
    pushFace([c[1], c[2], c[6], c[5]], side, rn([dz, 0, hwB - hwT]));
    pushFace([c[0], c[4], c[7], c[3]], side, rn([-dz, 0, hwB - hwT]));
    // +y / -y: slant from depth taper
    pushFace([c[3], c[7], c[6], c[2]], side, rn([0, dz, yb1 - yt1]));
    pushFace([c[0], c[1], c[5], c[4]], side, rn([0, -dz, yt0 - yb0]));
  }
  // oriented cuboid between joints a->b, half-width hw (lateral) x half-thick
  // ht (front/back), via an orthonormal limb frame. Normals are the frame
  // axes themselves -> always outward.
  function seg(a, b, hw, ht, colT, colS) {
    let fx = b[0] - a[0],
      fy = b[1] - a[1],
      fz = b[2] - a[2];
    const fl = Math.hypot(fx, fy, fz) || 1e-4;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    const vert = Math.abs(fz) > 0.92;
    let ux = vert ? 1 : 0,
      uy = 0,
      uz = vert ? 0 : 1;
    let sx = fy * uz - fz * uy,
      sy = fz * ux - fx * uz,
      sz = fx * uy - fy * ux;
    const sl = Math.hypot(sx, sy, sz) || 1e-4;
    sx /= sl;
    sy /= sl;
    sz /= sl;
    ux = sy * fz - sz * fy;
    uy = sz * fx - sx * fz;
    uz = sx * fy - sy * fx;
    const corner = (e, ws, wu) => [
      e[0] + sx * ws + ux * wu,
      e[1] + sy * ws + uy * wu,
      e[2] + sz * ws + uz * wu,
    ];
    const c = [
      corner(a, -hw, -ht),
      corner(a, hw, -ht),
      corner(a, hw, ht),
      corner(a, -hw, ht),
      corner(b, -hw, -ht),
      corner(b, hw, -ht),
      corner(b, hw, ht),
      corner(b, -hw, ht),
    ];
    pushFace([c[1], c[2], c[6], c[5]], colS, [sx, sy, sz]); // +side
    pushFace([c[3], c[7], c[4], c[0]], colS, [-sx, -sy, -sz]); // -side
    pushFace([c[2], c[3], c[7], c[6]], colT, [ux, uy, uz]); // +up
    pushFace([c[0], c[1], c[5], c[4]], colS, [-ux, -uy, -uz]); // -up
    pushFace([c[4], c[5], c[6], c[7]], colT, [fx, fy, fz]); // +fwd cap (b)
    pushFace([c[3], c[2], c[1], c[0]], colS, [-fx, -fy, -fz]); // -fwd cap (a)
  }

  // ── pose dynamics ──
  const ph = opt.phase || 0;
  const mov = Math.max(0, Math.min(1, opt.mov || 0));
  const idT = opt.t || 0;
  const rdy = 1 - mov;
  // STRUGGLE (0..1): an authored "held captive" flail layered on top -- the
  // body squirms, the arms flail, the legs kick. Zero by default, so idle and
  // walk are untouched. Driven by `t` for the timing.
  const str = Math.max(0, Math.min(1, opt.struggle || 0));
  // FIXING (0..1): a universal "working on something" loop -- the figure
  // crouches a little, dips its head to the work, and one arm works a tool
  // (a silhouette wrench) in front while the other braces. Zero by default.
  const fix = Math.max(0, Math.min(1, opt.fixing || 0));
  // COOKING (0..1): stir a pot with a ladle in front. The right arm stirs (an
  // oval), the left steadies; the figure dips its head to the pot. Zero by
  // default. Tool motion comes from the arm (the rule).
  const cook = Math.max(0, Math.min(1, opt.cooking || 0));
  // SIT (0..1): lower the hips to the ground, fold the legs (feet forward,
  // knees up), hands rest. LAY (0..1): builds upright then tips the whole
  // figure onto the ground (handled after the body is built). Both zero by
  // default.
  const sit = Math.max(0, Math.min(1, opt.sit || 0));
  const lay = Math.max(0, Math.min(1, opt.lay || 0));
  // SHOOT (0..1): hold a rifle aimed forward and fire -- on each shot the
  // rifle + arms jerk back and the muzzle climbs (recoil), then settle. Zero
  // by default. The recoil drives the rifle through the hands (the rule).
  const shoot = Math.max(0, Math.min(1, opt.shoot || 0));
  // RIFLE (0..1): a carried two-handed low-ready weapon. `shoot` raises the same weapon to
  // the sights; rifle alone keeps both hands on it while idle, walking and sprinting.
  const rifleCarry = Math.max(0, Math.min(1, opt.rifle || 0));
  const rifleHold = Math.max(rifleCarry, shoot);
  // KNOCKDOWN / DEAD (0..1): downed states. Both tip the figure to the ground
  // (shared with LAY) with collapsed limb poses -- knockdown = just-floored
  // (limbs flung, a knee up), dead = limp sprawl. `life` stills the idle when
  // downed. Zero by default.
  const kd = Math.max(0, Math.min(1, opt.knockdown || 0));
  const dd = Math.max(0, Math.min(1, opt.dead || 0));
  // MELEE (0..1): guard = fighting stance (fists up, bladed, crouched) -- the
  // shared base for both fighters. punch = a cross thrown by the right hand,
  // cycling on its own clock (layered on guard for the attacker). hit = a
  // flinch (head snaps aside, cover up, wince) layered on guard for the
  // defender, driven to spike on impact by the interaction runner. Zero by
  // default.
  const guard = Math.max(0, Math.min(1, opt.guard || 0));
  const punch = Math.max(0, Math.min(1, opt.punch || 0));
  const hit = Math.max(0, Math.min(1, opt.hit || 0));
  // DRAG (0..1): dragged = a downed ally being hauled -- reclined off the
  // ground, arms trailing overhead toward the rescuer, legs together, head
  // lolled, limp. dragging = the rescuer -- crouched, gripping low in front,
  // hauling (the host gives it a slow step cadence). Zero by default.
  const dragged = Math.max(0, Math.min(1, opt.dragged || 0));
  const dragging = Math.max(0, Math.min(1, opt.dragging || 0));
  // HANDSHAKE (0..1): a greeting -- the right hand reaches forward to the
  // centre and clasps, pumping up and down (the shake); the left arm hangs
  // relaxed. Paired with a slight forward lean + nod below. Zero by default.
  const handshake = Math.max(0, Math.min(1, opt.handshake || 0));
  const shakePump = handshake > 0 ? Math.sin((opt.t || 0) * 11) * 0.15 : 0; // vertical shake
  // TALK (0..1): conversing -- both hands gesture loosely in front (gesticulate
  // while speaking) and the head bobs/tilts with speech. Scales down cleanly,
  // so a low weight reads as attentive listening. The interaction runner
  // alternates which figure is the active speaker. Zero by default.
  const talk = Math.max(0, Math.min(1, opt.talk || 0));
  // ARGUE (0..1): a heated version of talk -- the dominant hand jabs/points
  // forward at the other, the off hand gestures hard, the body leans in
  // (lunging on each jab) and the head shakes in disagreement. Interaction-
  // driven (two of them, dominance alternating). Zero by default.
  const argue = Math.max(0, Math.min(1, opt.argue || 0));
  const argJab = argue > 0 ? Math.pow(Math.max(0, Math.sin((opt.t || 0) * 4.6)), 2) : 0; // sharp jab pulse
  // HUG (0..1): wrap both arms around the other and pull in, head turned to
  // rest beside theirs, leaning into the embrace with a slow squeeze. hugHigh
  // (0..1) sets the arm height -- one partner goes over the shoulders, the
  // other around the waist, so they interlock. Interaction-driven. Zero by default.
  const hug = Math.max(0, Math.min(1, opt.hug || 0));
  const hugHigh = opt.hugHigh == null ? 0.5 : opt.hugHigh;
  const squeeze = hug > 0 ? Math.sin((opt.t || 0) * 1.5) * 0.05 : 0; // gentle rhythmic squeeze
  // TINKER (0..1): operate a console -- both hands work a panel in front
  // (tapping / sliding controls, each hand on its own rhythm), leaning over it
  // with the head down on the readout. The console itself is a separate
  // environment prop at integration; this is just the operator posture. Best
  // viewed back-on (over the operator's shoulder). Zero by default.
  const tinker = Math.max(0, Math.min(1, opt.tinker || 0));
  // SMOOSH (0..1): the little guy gets stomped flat into a puddle -- limbs
  // splay out and the whole figure is crushed to ~a tenth of its height while
  // spreading wide (a flat splat). Ramping it in IS the squash. Zero by
  // default.
  const smoosh = Math.max(0, Math.min(1, opt.smoosh || 0));
  // RUN / FRANTIC (0..1): locomotion layers that ride the same gait as walk
  // (mov drives the legs; the host advances `phase` faster). RUN = a hard
  // sprint -- longer stride, pitched forward, elbows bent and pumping, a heavy
  // pound per step. FRANTIC = a panicked, chaotic run -- arms flailing, body
  // lurching off-balance, head whipping around. Both zero by default.
  const run = Math.max(0, Math.min(1, opt.run || 0));
  const frantic = Math.max(0, Math.min(1, opt.frantic || 0));
  // EXECUTION scene pieces. KNEEL (0..1): down on both knees, hips dropped,
  // shins folded back. BEG (0..1): arms raised forward/up, pleading. PISTOL
  // (0..1): one arm extended, aiming a handgun (a small gun is drawn at the
  // hand). RECOIL (0..1): a transient kick spike the scene feeds on the shot --
  // the gun jerks up and the shooter rocks back. All zero by default.
  const kneel = Math.max(0, Math.min(1, opt.kneel || 0));
  const beg = Math.max(0, Math.min(1, opt.beg || 0));
  const pistol = Math.max(0, Math.min(1, opt.pistol || 0));
  const recoil = Math.max(0, Math.min(1, opt.recoil || 0));
  // BLADE (0..1): a carried two-handed melee weapon, held at guard. SLASH
  // (0..1): swinging it -- wind-up, chop, recover, on its own clock. The weapon
  // is drawn whenever either is up, so a slash implies a drawn blade.
  const blade = Math.max(0, Math.min(1, opt.blade || 0));
  const slash = Math.max(0, Math.min(1, opt.slash || 0));
  const bladeHold = Math.max(blade, slash);
  const sw = slash > 0 ? figureSlashPhase(opt.t || 0) : { pp: 0, ang: 0.34, ext: 0 };
  const swExt = sw.ext * slash; // committed swing weight this frame
  // WEAPON SPRINT CARRY. Nobody sprints with a weapon levelled -- at a run the
  // muzzle (or the point) drops toward the ground and the arms come down, which
  // is both how it is actually carried and what makes a sprint read as travel
  // rather than an advance. Aiming overrides it: if `shoot` is up the rifle
  // stays in the shoulder even at a dead run.
  const sprintDownR = run * rifleHold * (1 - shoot); // rifle
  const sprintDownP = run * pistol; // handgun
  const sprintDownB = run * bladeHold * (1 - slash); // blade (a swing overrides)

  const pnExt = punch > 0 ? figureStrikePhase(opt.t || 0).ext : 0; // strike extension this frame
  const life = 1 - Math.max(kd, dd, dragged, smoosh);
  // WAIST LEAN (radians, signed: + folds the upper body forward at the waist,
  // - leans it back) -- a real hinge. Most action poses commit the torso now:
  // hunch over work, weight into an aim / a punch, snap back from a hit, strain
  // in a struggle, lean into a stride. opt.lean stays exposed for direct use.
  const lean =
    (opt.lean || 0) +
    dragging * 0.82 + // hauls bent over the body
    fix * 0.4 + // hunches over the repair
    cook * 0.32 + // leans over the pot
    shoot * 0.16 + // weight forward into the aim
    guard * 0.14 + // ready, weight forward
    punch * pnExt * 0.18 + // commits into the cross
    blade * 0.12 + // guard: weight forward behind the blade
    swExt * 0.34 - // drives the whole body through the cut
    hit * 0.32 + // snaps back from the blow (recoil)
    sit * 0.12 + // settles forward toward the knees
    mov * 0.06 + // slight lean into the stride
    handshake * 0.13 + // slight bow into the greeting
    talk * 0.05 + // slight engaged lean in conversation
    argue * 0.26 +
    argJab * 0.1 * argue + // lean in to argue, lunge on each jab
    hug * 0.12 + // lean into the embrace
    tinker * 0.24 + // lean over the console to work it
    run * RUN_GAIT.lean + // committed forward sprint, weight over the lead foot
    frantic * (0.16 + Math.sin(idT * 7.3) * 0.34) + // lurching, off-balance
    pistol * 0.1 - // settles into the aim
    recoil * 0.22 - // rocks back on the shot
    beg * 0.12 + // leans back away from the gun, pleading
    (0.08 + Math.sin(idT * 5.5) * 0.2) * str; // strains forward + thrashes
  // a COLLAPSE buckles mid-fall: peaks at the halfway point of a topple and is
  // zero standing and zero flat, so the body crumples through the fall but the
  // final downed pose stays clean. Only the active topple states drive it.
  const buckle = Math.sin(Math.PI * Math.min(1, Math.max(lay, kd, dd)));
  const firePh = idT * 6.5; // ~6-7 shots/sec
  const kick = Math.exp(-(firePh - Math.floor(firePh)) * 7) * shoot; // sharp recoil spike per shot
  const breath = Math.sin(idT * 1.6) * 0.12 * rdy * life; // gentle idle life (off when downed)
  const sinp = Math.sin(ph);
  // bob: dips at each plant (ph = 0, PI), peaks mid-swing; both legs feed it
  const bob =
    Math.pow(Math.abs(sinp), 1.5) * 0.42 * mov +
    Math.pow(Math.abs(sinp), 1.35) * RUN_GAIT.bob * run + // stronger airborne lift and plant at a sprint
    Math.sin(idT * 9.3) * 0.32 * frantic + // erratic vertical jolts
    breath +
    Math.sin(idT * 7.0) * 0.3 * str +
    (-0.6 + Math.sin(idT * 6.0) * 0.12) * fix + // crouch + small work bob
    -3.6 * sit + // sit: drop the hips/torso to the ground
    -2.7 * kneel + // kneel: hips drop so the thigh stands the body up on its knees
    -0.18 * kick + // recoil jolt
    -0.4 * blade - // settles into a fighting crouch
    0.8 * swExt - // drops into the chop
    0.45 * guard -
    0.32 * hit -
    0.15 * punch * pnExt - // melee crouch / wince / drop into the strike
    0.3 * dragging - // slight knee bend while bent over
    2.6 * buckle; // knees give out mid-collapse
  const sway =
    sinp * 0.5 * mov +
    sinp * RUN_GAIT.sway * run + // wider weight transfer at speed
    Math.sin(idT * 6.1) * 0.6 * frantic + // lurching side to side
    Math.sin(idT * 0.8) * 0.16 * rdy +
    Math.sin(idT * 5.3 + 0.5) * 0.55 * str; // writhe side to side
  const hipYaw =
    sinp * (0.1 * mov + 0.1 * run) +
    Math.sin(idT * 0.7) * 0.025 * rdy +
    Math.sin(idT * 5.1 + 1) * 0.22 * str;
  const shYaw =
    -sinp * (0.14 * mov + 0.08 * run) * (1 - 0.65 * rifleHold) +
    Math.sin(idT * 0.9) * 0.04 * rdy +
    Math.sin(idT * 6.3) * 0.26 * str +
    0.12 * fix + // turn slightly toward the work
    0.16 * guard +
    0.34 * punch * pnExt -
    0.3 * hit; // bladed stance / twist into the cross / flinch away
  const headYaw =
    -sinp * 0.04 * mov +
    Math.sin(idT * 0.5) * 0.06 * rdy * life +
    Math.sin(idT * 5.7) * 0.16 * str +
    0.6 * dd +
    0.25 * kd +
    0.5 * hit +
    0.45 * dragged + // head lolls when downed / snapped aside by a blow / lolls while dragged
    Math.sin(idT * 2.9) * 0.13 * talk + // head tilts while talking
    Math.sin(idT * 3.6) * 0.2 * argue + // head shakes -- disagreement
    Math.sin(idT * 7.7) * 0.45 * frantic + // head whipping around in a panic
    0.62 * hug; // head turned to nestle beside theirs (over the shoulder)
  const headNod =
    Math.sin(ph * 2 + 0.7) * 0.13 * mov +
    Math.sin(idT * 6.7 + 0.3) * 0.2 * str -
    RUN_GAIT.chin * run + // chin forward into the sprint
    Math.sin(idT * 8.8) * 0.3 * frantic + // jerky bobbing in panic
    0.35 * beg - // chin up, pleading up at the aggressor
    0.22 * pistol - // head down to the sights
    0.85 * fix -
    0.5 * cook -
    0.3 * shoot -
    0.4 * dd +
    0.2 * kd -
    0.2 * guard -
    0.18 * hit - // dip to the work/pot/sights; lolls when downed; chin tuck / wince
    0.35 * dragged -
    0.15 * dragging - // dragged head hangs back; dragger looks down at the load
    0.1 * handshake - // a slight nod into the greeting
    0.4 * tinker - // head down on the console readout
    Math.sin(idT * 4.6) * 0.1 * talk - // head bobs while talking
    (0.06 + argJab * 0.12) * argue; // chin out, jerks forward on each jab
  const ub = bob; // upper-body vertical offset

  // ── LEGS: rectified gait, IK knees. ──
  const legX = 0.92 * D.hipW;
  const l1 = 3.42 * D.legT,
    l2 = 3.42 * D.legT; // thigh / shin
  const gait = figureGait(opt);
  for (let gi = 0; gi < 2; gi++) {
    const s = gi === 0 ? 1 : -1;
    const ft = gait.feet[gi];
    const _lift = ft.lift;
    const hipD = [s * legX + sway, 0, z(7.2) + bob];
    let footD = [ft.pos[0], ft.pos[1], ft.pos[2]];
    if (str > 0) {
      // kick: the leg swings as a pendulum from the hip (sagittal y/z), legs
      // alternating, irregular -> a frantic bicycle kick when held.
      const legPh = idT * 7.6 + (gi === 0 ? 0 : Math.PI) + s * 0.5;
      const kick = 0.55 + 0.85 * Math.sin(legPh) + 0.25 * Math.sin(legPh * 1.7);
      const ext = 6.2 * (0.72 + 0.18 * Math.sin(legPh * 1.3 + 1));
      const fx = hipD[0],
        fy = hipD[1] + Math.sin(kick) * ext,
        fz = hipD[2] - Math.cos(kick) * ext;
      footD = [
        footD[0] + (fx - footD[0]) * str,
        footD[1] + (fy - footD[1]) * str,
        footD[2] + (fz - footD[2]) * str,
      ];
    }
    if (sit > 0) {
      // feet out in front on the ground; with the hips dropped the knees fold
      // up -> a seated pose
      const fx = s * legX,
        fy = 3.4,
        fz = z(0.7);
      footD = [
        footD[0] + (fx - footD[0]) * sit,
        footD[1] + (fy - footD[1]) * sit,
        footD[2] + (fz - footD[2]) * sit,
      ];
    }
    if (kneel > 0) {
      // knees down on the ground in front, shins flat back -- foot a shin-length
      // behind the knee, both on the floor; thigh near-vertical from the hip
      const fx = s * legX,
        fy = -2.9,
        fz = z(0.7);
      footD = [
        footD[0] + (fx - footD[0]) * kneel,
        footD[1] + (fy - footD[1]) * kneel,
        footD[2] + (fz - footD[2]) * kneel,
      ];
    }
    if (dd > 0) {
      // limp: legs splay apart, nearly straight forward
      const fx = s * legX * 1.7,
        fy = 4.6,
        fz = z(0.8);
      footD = [
        footD[0] + (fx - footD[0]) * dd,
        footD[1] + (fy - footD[1]) * dd,
        footD[2] + (fz - footD[2]) * dd,
      ];
    }
    if (kd > 0) {
      // right leg knee up (foot tucked in/up), left leg flung out straighter
      const up = gi === 0;
      const fx = s * legX * (up ? 1.0 : 1.5),
        fy = up ? 2.4 : 4.4,
        fz = up ? z(3.6) : z(0.8);
      footD = [
        footD[0] + (fx - footD[0]) * kd,
        footD[1] + (fy - footD[1]) * kd,
        footD[2] + (fz - footD[2]) * kd,
      ];
    }
    if (dragged > 0) {
      // legs together, straight, trailing limp -- UNLESS the dragged figure is
      // also struggling, in which case the kick (set above) wins so they thrash
      const pull = dragged * (1 - str);
      const fx = s * legX * 0.5,
        fy = 1.2,
        fz = z(0.7);
      footD = [
        footD[0] + (fx - footD[0]) * pull,
        footD[1] + (fy - footD[1]) * pull,
        footD[2] + (fz - footD[2]) * pull,
      ];
    }
    if (smoosh > 0) {
      // legs tucked together straight down -> crush into stubs, no long legs
      const fx = s * legX * 0.7,
        fy = 0.4,
        fz = z(0.6);
      footD = [
        footD[0] + (fx - footD[0]) * smoosh,
        footD[1] + (fy - footD[1]) * smoosh,
        footD[2] + (fz - footD[2]) * smoosh,
      ];
    }
    const knee = ikYZ(hipD, footD, l1, l2, +1); // knee bends forward
    seg(hipD, knee, 0.62 * D.legT, 0.66 * D.legT, P.suit, P.suit); // thigh
    seg(knee, footD, 0.55 * D.legT, 0.6 * D.legT, P.suit, P.suit); // shin
    // boot: a block around the ankle, toe forward (+y); rides up with lift
    boxT(
      s * legX - 0.5,
      s * legX + 0.5,
      footD[1] - 0.72,
      footD[1] + 1.18,
      footD[2] - z(0.72),
      footD[2] + z(0.32),
      0,
      0,
      0,
      0,
      P.boot,
      P.boot,
      P.boot,
    );
  }

  // ── PELVIS / HIPS ── (yaws with the hips, rides sway+bob)
  boxT(
    -1.55 * D.hipW,
    1.55 * D.hipW,
    -0.9,
    0.96,
    z(7.0),
    z(8.5),
    hipYaw,
    sway,
    0,
    ub,
    P.suit,
    P.suitD,
    P.suit,
  );

  // ── TORSO: broad chest, an ANGLED abdomen that narrows down into a
  // pinched waist, then the hips flare back out -- the V-taper reads in the
  // front silhouette (Mac's call). Depth narrows too so the side eases in. ──
  const chestD = 1.05 * D.chestD;
  // waist: the pinch (narrowest band), short
  boxT(-1.3, 1.3, -0.78, 0.82, z(8.2), z(9.0), hipYaw * 0.5, sway, 0, ub, P.suit, P.suitD, P.suit); // waist
  // everything above the waist pinch is the UPPER BODY -- it hinges at the
  // waist (see the lean block below). Record where it starts in the face list.
  const upperStart = faces.length;
  // abdomen: tapered loft from the chest width DOWN to the waist -> the angle
  taperT(
    1.66,
    1.32,
    -0.92,
    chestD,
    -0.8,
    0.84,
    z(8.9),
    z(11.6),
    shYaw * 0.55,
    sway,
    0,
    ub,
    P.gear,
    P.suit,
    P.suit,
  ); // lower torso -> waist
  boxT(-1.72, 1.72, -0.94, chestD, z(11.4), z(13.1), shYaw, sway, 0, ub, P.gear, P.suit, P.suit); // upper chest

  // ── SHOULDER YOKE: deltoid cap (= arm outer, no shelf) + traps. ──
  boxT(-2.16, 2.16, -0.86, 0.9, z(12.6), z(13.25), shYaw, sway, 0, ub, P.suit, P.suit, P.suit);
  boxT(-1.42, 1.42, -0.82, 0.86, z(13.2), z(13.78), shYaw, sway, 0, ub, P.suit, P.suit, P.suit);

  // ── ARMS: contralateral pendulum swing, elbow IK. Shoulder anchors ride
  // the chest yaw (rotate the anchor about the spine) + sway + bob. ──
  const shoX = 1.72 * D.shoulderW;
  const au1 = 2.55 * D.armT,
    au2 = 2.35 * D.armT; // upper / forearm
  const cyS = Math.cos(shYaw),
    syS = Math.sin(shYaw);
  let handL = null,
    handR = null; // kept for the two-handed rifle
  for (const s of [-1, 1]) {
    // arm swings with the OPPOSITE leg: right arm uses left-leg phase
    const armPh = ph + (s > 0 ? Math.PI : 0);
    const toolArm = s > 0;
    let theta = 0.4 * Math.sin(armPh) * mov; // +theta = hand forward (+y)
    if (str > 0) {
      // flail: arms wave around fast and asymmetrically (theta sweeps past the
      // horizontal so the hands fly up and out)
      const aPh = idT * 8.6 + (s > 0 ? Math.PI : 0) + s * 0.7;
      const thetaStr = 0.85 + 1.15 * Math.sin(aPh) + 0.3 * Math.sin(aPh * 1.6);
      theta = theta + (thetaStr - theta) * str;
    }
    if (run > 0) {
      // unarmed sprint: arms drive fore/aft with a big pump (elbows bent below)
      theta = theta + (1.0 * Math.sin(armPh) - theta) * run * (1 - rifleHold);
    }
    if (rifleCarry > 0) {
      // Armed sprint: both hands stay on the rifle. The support hand leads, the trigger hand
      // stays tucked, and a small gait pulse keeps the hold alive without windmilling it.
      const brace = Math.sin(armPh) * 0.08 * run;
      let target = (toolArm ? 1.02 : 1.18) + brace;
      // at a sprint the hold drops to a low carry across the body
      target += (toolArm ? -0.52 : -0.46) * sprintDownR;
      theta = theta + (target - theta) * rifleCarry;
    }
    if (frantic > 0) {
      // panic: arms thrown up OVER THE HEAD, waving fast + asymmetrically
      const fPh = idT * 11 + (s > 0 ? Math.PI : 0) + s * 0.9;
      const thetaF = 2.6 + 0.45 * Math.sin(fPh) + 0.2 * Math.sin(fPh * 1.7);
      theta = theta + (thetaF - theta) * frantic;
    }
    if (beg > 0) {
      // both hands raised, pleading -- up and forward, trembling slightly
      const tremor = Math.sin(idT * 13 + s) * 0.06;
      theta = theta + (1.98 + tremor - theta) * beg;
    }
    if (bladeHold > 0) {
      // both arms track the blade's pitch, so the shoulders carry the swing
      // rather than the weapon sliding around in static hands. The lead (right)
      // hand sits slightly ahead of the support hand on the hilt.
      const armT = 0.72 + sw.ang * 0.46 + (toolArm ? 0.1 : -0.08) - 0.5 * sprintDownB; // sprint: drop it
      theta = theta + (armT - theta) * bladeHold;
    }
    if (pistol > 0) theta = theta + (1.4 + 0.32 * recoil - 0.96 * sprintDownP - theta) * pistol; // level aim; muzzle climbs on the shot
    // FIXING: right arm (s>0) works the tool, left arm braces. Both reach in
    // front; the tool arm pumps with the work cadence.
    const workPh = idT * 6.0;
    const stirPh = idT * 4.4; // stirring cadence
    if (fix > 0) {
      // the ARM pumps -- this is what works the tool. (slightly irregular)
      const target = toolArm
        ? 1.18 + 0.3 * Math.sin(workPh) + 0.07 * Math.sin(workPh * 1.7)
        : 0.86 + 0.05 * Math.sin(workPh + 1);
      theta = theta + (target - theta) * fix;
    }
    if (cook > 0) {
      // right arm stirs (theta sweeps); left arm steadies the pot
      const target = toolArm ? 0.78 + 0.3 * Math.sin(stirPh) : 0.62 + 0.05 * Math.sin(stirPh + 1);
      theta = theta + (target - theta) * cook;
    }
    if (sit > 0) theta = theta + (0.72 - theta) * sit; // hands rest forward (on the knees)
    if (lay > 0) theta = theta + (0.12 - theta) * lay; // arms settle to the sides
    if (shoot > 0) {
      const target = 1.57 + 0.1 * kick; // aim level forward; muzzle climbs on recoil
      theta = theta + (target - theta) * shoot;
    }
    if (dd > 0) theta = theta + ((s < 0 ? 0.7 : -0.55) - theta) * dd; // limp: one arm fwd, one back
    if (kd > 0) theta = theta + ((s < 0 ? 1.95 : 2.15) - theta) * kd; // flung up overhead
    if (guard > 0) theta = theta + (1.18 - theta) * guard; // fists up near the face
    if (punch > 0 && toolArm) theta = theta + (1.52 - theta) * punch * pnExt; // right cross fires out
    if (hit > 0) theta = theta + (1.45 - theta) * hit; // cover up
    if (dragged > 0) theta = theta + (2.05 - theta) * dragged; // arms trail overhead toward the rescuer
    if (dragging > 0) theta = theta + (0.66 - theta) * dragging; // reach down-forward to wrists on the ground
    if (handshake > 0 && toolArm) theta = theta + (1.16 + shakePump - theta) * handshake; // reach out + shake
    if (talk > 0) {
      // gesticulate: hands rise/fall in front, each arm on its own rhythm
      const g =
        0.78 +
        Math.sin(idT * 3.1 + (s > 0 ? 0 : 1.7)) * 0.32 +
        Math.sin(idT * 5.7 + (s > 0 ? 2 : 0)) * 0.16;
      theta = theta + (g - theta) * talk;
    }
    if (tinker > 0) {
      // hands down on the panel, fingers working (small tap bob per hand)
      const w = 0.82 + Math.sin(idT * 7.5 + (s > 0 ? 0 : 2.3)) * 0.06;
      theta = theta + (w - theta) * tinker;
    }
    if (argue > 0) {
      const target = toolArm
        ? 1.12 + argJab * 0.5 // dominant hand jabs/points forward at the other
        : 0.95 + Math.sin(idT * 5.1) * 0.38; // off hand gestures hard
      theta = theta + (target - theta) * argue;
    }
    if (hug > 0) theta = theta + (1.05 + hugHigh * 0.72 + squeeze - theta) * hug; // wrap: waist (low) -> over shoulders (high)
    if (smoosh > 0) theta = theta + (0.2 - theta) * smoosh; // arms crush straight down (stubs, not long)
    const sxx = s * shoX,
      syy = 0;
    const shoulderD = [sxx * cyS - syy * syS + sway, sxx * syS + syy * cyS, z(13.0) + ub];
    // bend the arms in to work; the stirring hand also moves in/out (cos),
    // which combines with the theta sweep into an OVAL stir
    const stirReach = toolArm && cook > 0 ? 1 + 0.16 * Math.cos(stirPh) * cook : 1;
    // rifle hold: left hand forward on the foregrip, right hand pulled in to
    // the trigger; both pull back on recoil
    let rifleReach = 1;
    if (rifleCarry > 0) rifleReach = 1 - (1 - (toolArm ? 0.52 : 0.9)) * rifleCarry;
    let shootReach = 1;
    if (shoot > 0) shootReach = 1 - (1 - (toolArm ? 0.42 : 0.96)) * shoot - 0.16 * kick;
    let meleeReach = 1;
    if (guard > 0) meleeReach = 1 - 0.55 * guard; // fists pulled in to the face
    if (punch > 0 && toolArm) meleeReach = meleeReach + (1 - meleeReach) * punch * pnExt; // strike to full reach
    if (hit > 0) meleeReach = meleeReach * (1 - 0.16 * hit); // cover, hands closer
    let bladeReach = 1;
    if (bladeHold > 0) {
      const base = toolArm ? 0.82 : 0.7; // elbows bent at guard, hands together
      bladeReach = 1 - (1 - base) * bladeHold + 0.2 * swExt; // punches out through the strike
    }
    let talkReach = 1;
    if (talk > 0) {
      const base = 0.6 + Math.sin(idT * 4.0 + (toolArm ? 0 : 2.1)) * 0.1; // bent, hands move in/out
      talkReach = 1 - (1 - base) * talk;
    }
    if (tinker > 0) {
      const base = 0.94 + Math.sin(idT * 6.2 + (toolArm ? 0.7 : 3.0)) * 0.06; // reach to the panel
      talkReach = talkReach * (1 - (1 - base) * tinker);
    }
    if (argue > 0) {
      const base = toolArm ? 1 + 0.2 * argJab : 0.62; // jab thrusts out; off hand bent in
      talkReach = talkReach * (1 - (1 - base) * argue);
    }
    if (hug > 0) talkReach = talkReach * (1 + 0.12 * hug); // reach around the other
    const reach =
      (au1 + au2 - 0.1) *
      (1 - 0.24 * fix - 0.2 * cook - 0.3 * sit - 0.32 * run * (1 - rifleHold)) *
      stirReach *
      rifleReach *
      shootReach *
      meleeReach *
      bladeReach *
      talkReach;
    let hx = shoulderD[0];
    if (rifleCarry > 0) {
      const xT = toolArm ? 0.46 : -0.12;
      hx = hx + (xT - hx) * rifleCarry;
    }
    if (bladeHold > 0) {
      const xT = toolArm ? 0.34 : 0.12; // both hands on the same grip
      hx = hx + (xT - hx) * bladeHold;
    }
    if (shoot > 0) {
      // SHOULDERED aim: rear (right/trigger) hand pulls in near the shoulder,
      // front (left/support) hand reaches forward to the foregrip. Each elbow
      // lands at the midpoint (IK), so the arms make the aiming triangle.
      const xT = toolArm ? 0.4 : -0.05;
      hx = hx + (xT - hx) * shoot;
    }
    if (dd > 0) hx = hx + (s * 2.7 - hx) * dd; // arms loose, out from the body
    if (kd > 0) hx = hx + (s * 2.3 - hx) * kd; // flung out
    if (guard > 0) hx = hx + (s * 0.42 - hx) * guard; // fists in front of the face
    if (punch > 0 && toolArm) hx = hx + (0.16 - hx) * punch * pnExt; // cross crosses toward center
    if (hit > 0) hx = hx + (s * 0.28 - hx) * hit; // hands to the face to cover
    if (dragged > 0) hx = hx + (s * 0.45 - hx) * dragged; // wrists drawn together overhead
    if (dragging > 0) hx = hx + (s * 0.4 - hx) * dragging; // hands in to grip the wrists
    if (handshake > 0 && toolArm) hx = hx + (0.15 - hx) * handshake; // hand to center to clasp
    if (talk > 0) hx = hx + (s * 0.6 + Math.sin(idT * 3.6 + (s > 0 ? 0 : 2.5)) * 0.45 - hx) * talk; // gesture in/out
    if (tinker > 0)
      hx = hx + (s * 0.75 + Math.sin(idT * 4.7 + (s > 0 ? 0 : 1.9)) * 0.5 - hx) * tinker; // work across the panel
    if (argue > 0) {
      const target = toolArm
        ? 0.12 // pointing finger crosses to center, at the other
        : s * 0.95 + Math.sin(idT * 4.4) * 0.5; // off hand throws wide
      hx = hx + (target - hx) * argue;
    }
    if (hug > 0) hx = hx + (s * 0.85 - hx) * hug; // arms come around the sides
    if (smoosh > 0) hx = hx + (s * 0.5 - hx) * smoosh; // hands tucked close to the body
    if (frantic > 0) hx = hx + (s * (0.7 + Math.sin(idT * 9.5 + s * 1.5) * 0.55) - hx) * frantic; // hands wave just over the head
    if (beg > 0) hx = hx + (s * 0.5 - hx) * beg; // hands raised in close together
    if (pistol > 0) hx = hx + (s * 0.12 - hx) * pistol; // both hands to center on the grip
    const handD = [
      hx,
      shoulderD[1] + Math.sin(theta) * reach,
      shoulderD[2] - Math.cos(theta) * reach,
    ];
    if (s < 0) handL = handD;
    else handR = handD;
    const elbow = ikYZ(shoulderD, handD, au1, au2, -1); // elbow bends back
    seg(shoulderD, elbow, 0.62 * D.armT, 0.64 * D.armT, P.suit, P.suit); // upper arm
    seg(elbow, handD, 0.56 * D.armT, 0.58 * D.armT, P.suit, P.suit); // forearm
    // glove at the hand
    seg(
      handD,
      [handD[0], handD[1] + Math.sin(theta) * 0.9, handD[2] - Math.cos(theta) * 0.9],
      0.58 * D.armT,
      0.6 * D.armT,
      P.boot,
      P.boot,
    );
    // ── TOOL (silhouette wrench) gripped in the working hand. It is a RIGID
    // extension of the forearm -- the arm's motion moves it, the tool has no
    // motion of its own. ──
    if (fix > 0.02 && toolArm) {
      const fdy = handD[1] - elbow[1],
        fdz = handD[2] - elbow[2];
      const toolAng = Math.atan2(fdy, -fdz) + 0.12; // forearm direction + a fixed grip
      const dy = Math.sin(toolAng),
        dz = -Math.cos(toolAng);
      const len = 2.5 * Math.min(1, fix * 1.5);
      const shaftEnd = [handD[0], handD[1] + dy * len, handD[2] + dz * len];
      seg(handD, shaftEnd, 0.24, 0.26, P.boot, P.boot); // handle
      const headEnd = [handD[0], shaftEnd[1] + dy * 0.75, shaftEnd[2] + dz * 0.75];
      seg(shaftEnd, headEnd, 0.52, 0.54, P.boot, P.boot); // wrench head (wider jaw)
    }
    // ── COOKING: a LADLE gripped in the stirring hand. No pot -- the figure
    // just works the utensil. The ladle is rigid to the forearm, so the stir
    // comes from the arm, not the ladle. ──
    if (cook > 0.02 && toolArm) {
      const fdy = handD[1] - elbow[1],
        fdz = handD[2] - elbow[2];
      const ang = Math.atan2(fdy, -fdz) + 0.05;
      const dy = Math.sin(ang),
        dz = -Math.cos(ang);
      const len = 2.3 * Math.min(1, cook * 1.5);
      const tip = [handD[0], handD[1] + dy * len, handD[2] + dz * len];
      seg(handD, tip, 0.2, 0.22, P.boot, P.boot); // ladle handle (thin)
      const bowl = [handD[0], tip[1] + dy * 0.5, tip[2] + dz * 0.5];
      seg(tip, bowl, 0.46, 0.34, P.boot, P.boot); // ladle bowl
    }
  }

  // ── RIFLE (silhouette, two-handed) -- lies along the line THROUGH both
  // hands (rear -> front), extended to the stock and muzzle, so both hands
  // read as gripping it. Recoil moves the hands, which carries the rifle. ──
  if (rifleHold > 0.02 && handL && handR) {
    // horizontal aim line through the hands; muzzle climbs on recoil
    let vx = handL[0] - handR[0],
      vy = handL[1] - handR[1];
    const Lh = Math.hypot(vx, vy) || 1;
    vx /= Lh;
    vy /= Lh;
    const lowReady = rifleCarry * (1 - shoot);
    const baseZ = (handL[2] + handR[2]) / 2;
    // barrel pitch: level when handled/aimed, angled DOWN at a sprint (the butt
    // rides up as the muzzle drops, which is what a real low carry looks like)
    const bp = -0.62 * sprintDownR;
    const cbp = Math.cos(bp),
      sbp = Math.sin(bp);
    const at = (hand, t, dz = 0) => [
      hand[0] + vx * t * cbp,
      hand[1] + vy * t * cbp,
      baseZ + t * sbp + dz,
    ];
    // receiver + barrel: from just behind the trigger hand, forward past the
    // support hand to a long muzzle
    const breech = at(handR, -0.9),
      muzzle = at(handL, 5.6, kick * 1.1 - lowReady * 0.75);
    seg(breech, muzzle, 0.3, 0.34, P.boot, P.boot); // barrel
    // STOCK: angles back + up from the breech into the shoulder pocket
    const butt = [handR[0] + 0.95, handR[1] - 2.4 * vy, baseZ + 0.75 - lowReady * 0.3];
    seg(breech, butt, 0.46, 0.66, P.boot, P.boot);
    // pistol grip: down from the trigger hand
    seg(handR, [handR[0], handR[1] - 0.1, handR[2] - 1.25], 0.3, 0.34, P.boot, P.boot);
    // magazine: down, just forward of the grip
    const mp = at(handR, 1.1, 0);
    seg(mp, [mp[0], mp[1], mp[2] - 1.65], 0.34, 0.42, P.boot, P.boot);
    // foresight near the muzzle
    const fs = at(handL, 4.0, kick * 1.1 * 0.7);
    seg(fs, [fs[0], fs[1], fs[2] + 0.8], 0.18, 0.22, P.boot, P.boot);
  }

  // ── MELEE BLADE (two-handed) -- a long straight blade running out of the
  // stacked hands, with a crossguard across the grip and a pommel behind it.
  // The blade's PITCH comes from the swing clock, so the weapon traces the arc
  // (raised over the shoulder -> chopped down past horizontal) while the arms
  // carry it; its heading is the body's facing, so it swings where the figure
  // looks. Drawn through both hands so the two-handed grip reads.
  if (bladeHold > 0.02 && handL && handR) {
    const grip = [(handL[0] + handR[0]) / 2, (handL[1] + handR[1]) / 2, (handL[2] + handR[2]) / 2];
    // local +y (forward) in world, matching the shoulder basis
    const fX = -syS,
      fY = cyS;
    const ang = (bladeHold > 0 ? sw.ang : 0.34) - 0.92 * sprintDownB; // sprint: point down
    const ca = Math.cos(ang),
      sa = Math.sin(ang);
    const dir = [fX * ca, fY * ca, sa]; // blade axis
    const BL = 11.4 * bladeHold, // blade length
      GL = 1.5; // grip behind the hands
    const tip = [grip[0] + dir[0] * BL, grip[1] + dir[1] * BL, grip[2] + dir[2] * BL];
    const ric = [grip[0] + dir[0] * 1.1, grip[1] + dir[1] * 1.1, grip[2] + dir[2] * 1.1];
    const pommel = [grip[0] - dir[0] * GL, grip[1] - dir[1] * GL, grip[2] - dir[2] * GL];
    // blade: wide at the ricasso, tapering to the point
    seg(ric, tip, 0.62, 0.16, P.gear, P.helm);
    // crossguard: across the blade, perpendicular in the horizontal plane
    const gx = fY * 1.5,
      gy = -fX * 1.5; // right-hand perpendicular to facing
    seg(
      [ric[0] - gx, ric[1] - gy, ric[2]],
      [ric[0] + gx, ric[1] + gy, ric[2]],
      0.26,
      0.26,
      P.boot,
      P.boot,
    );
    // grip + pommel behind the hands
    seg(grip, pommel, 0.3, 0.4, P.boot, P.boot);
  }

  // ── HANDGUN (silhouette) -- a short slide forward from the trigger hand and
  // a grip down. Points +y at the target; the muzzle climbs on the recoil
  // spike the scene feeds. Drawn through handR so the hands read as gripping it.
  if (pistol > 0.02 && handR) {
    const climb = recoil * 1.4;
    // muzzle drops toward the ground at a sprint
    const pd = 1.0 * sprintDownP;
    const muzz = [
      handR[0],
      handR[1] + 2.5 * Math.cos(pd),
      handR[2] + 0.15 + climb - 2.5 * Math.sin(pd),
    ];
    seg(handR, muzz, 0.34, 0.3, P.boot, P.boot); // slide / barrel
    seg(handR, [handR[0], handR[1] - 0.35, handR[2] - 1.35], 0.36, 0.4, P.boot, P.boot); // grip down
  }

  // ── NECK ── (rides the chest yaw)
  boxT(-0.4, 0.4, -0.46, 0.5, z(13.55), z(14.05), shYaw, sway, 0, ub, P.suitD, P.suitD, P.suitD);

  // ── HEAD + HELMET ── (chest yaw + a touch of head yaw/nod)
  const hs = 0.86 * D.headS;
  const hyaw = shYaw + headYaw;
  const hz = ub + headNod * 0.4;
  const hfy = 0.9 * shoot; // lean the head forward over the sights when aiming
  boxT(
    -0.64 * hs,
    0.64 * hs,
    -0.64,
    0.72,
    z(13.95),
    z(15.1),
    hyaw,
    sway,
    hfy,
    hz,
    P.skin,
    P.skin,
    P.skin,
  ); // head
  boxT(
    -0.72 * hs,
    0.72 * hs,
    -0.5,
    0.56,
    z(14.4),
    z(14.7),
    hyaw,
    sway,
    hfy,
    hz,
    P.visor,
    P.visor,
    P.visor,
  ); // visor
  boxT(
    -0.76 * hs,
    0.76 * hs,
    -0.74,
    0.8,
    z(15.0),
    z(16.05),
    hyaw,
    sway,
    hfy,
    hz,
    P.helm,
    P.helm,
    P.helm,
  ); // shell
  boxT(
    -0.62 * hs,
    0.62 * hs,
    -0.56,
    1.0,
    z(14.9),
    z(15.2),
    hyaw,
    sway,
    hfy,
    hz,
    P.helm,
    P.helm,
    P.helm,
  ); // brim

  // ── WAIST HINGE: fold the upper body (abdomen and up) about the waist in
  // the sagittal plane, legs and hips planted. Upper-body points are distinct
  // from the lower body (each box owns its corners), so collecting + rotating
  // the uniques above `upperStart` leaves the legs untouched. ──
  if (Math.abs(lean) > 0.001) {
    const zw = z(9.0); // pivot at the waist
    const cw = Math.cos(lean),
      sw = Math.sin(lean);
    const pts = new Set();
    for (let i = upperStart; i < faces.length; i++) for (const p of faces[i].p) pts.add(p);
    for (const p of pts) {
      const y = p[1],
        zz = p[2] - zw;
      p[1] = y * cw + zz * sw; // +lean tips the top toward +y (the way it faces)
      p[2] = zw + (-y * sw + zz * cw);
    }
    for (let i = upperStart; i < faces.length; i++) {
      const n = faces[i].n;
      faces[i].n = [n[0], n[1] * cw + n[2] * sw, -n[1] * sw + n[2] * cw];
    }
  }

  // ── DOWNED / DRAGGED: LAY / KNOCKDOWN / DEAD tip the figure flat; DRAGGED
  // also lies flat (hauled along the ground). Build upright, then rotate the
  // whole face list about the depth axis, recenter and rest it on the floor.
  // The limb pose (set above) is what makes each read different. ──
  const tipAng = Math.max(lay, kd, dd, dragged) * 1.52; // all lie flat on the ground
  if (tipAng > 0.001) {
    const a = tipAng;
    const ca = Math.cos(a),
      sa = Math.sin(a);
    // points are shared across faces -- collect uniques so each is rotated /
    // shifted exactly once
    const pts = new Set();
    for (const f of faces) for (const p of f.p) pts.add(p);
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity;
    for (const p of pts) {
      const nx = p[0] * ca + p[2] * sa, // height -> screen-horizontal (broadside at front)
        nz = -p[0] * sa + p[2] * ca;
      p[0] = nx;
      p[2] = nz;
      if (nx < minX) minX = nx;
      if (nx > maxX) maxX = nx;
      if (nz < minZ) minZ = nz;
    }
    const cx = (minX + maxX) / 2;
    for (const p of pts) {
      p[0] -= cx; // recenter sideways
      p[2] -= minZ; // rest on the floor
    }
    for (const f of faces) {
      const n = f.n;
      f.n = [n[0] * ca + n[2] * sa, n[1], -n[0] * sa + n[2] * ca];
    }
  }

  // ── SMOOSH: crush the whole figure flat and spread it wide -- a stomped
  // puddle. Scale height toward the floor and blow up x/y (the splayed limbs
  // become the splatter). Shared points, so transform uniques once. Exclusive
  // with the tip states, so it runs on the upright (or partly-splayed) build. ──
  if (smoosh > 0.001) {
    const zS = 1 - 0.92 * smoosh, // flatten to ~8% height
      xyS = 1 + 0.65 * smoosh; // modest spread -- a small condensed splat
    const pts = new Set();
    for (const f of faces) for (const p of f.p) pts.add(p);
    let minZ = Infinity;
    for (const p of pts) {
      p[0] *= xyS;
      p[1] *= xyS;
      p[2] *= zS;
      if (p[2] < minZ) minZ = p[2];
    }
    for (const p of pts) p[2] -= minZ; // settle onto the floor
  }

  return faces;
}

// height of the model in world units (for anchor math / scale matching)
export const FIGURE_H = 16.05;

// ── convenience: build + render into a buffer at a heading. ──
export function renderFigure(buf, P, o) {
  const faces = buildFigure(P, {
    ...(o.dims || {}),
    phase: o.phase,
    mov: o.mov,
    t: o.t,
  });
  renderRoverSprite(buf, faces, P, {
    heading: o.heading || 0,
    scale: o.scale || 2,
    sun: o.sun ?? 55,
    anchorY: o.anchorY,
    bands: o.bands || 4,
  });
  return buf;
}
