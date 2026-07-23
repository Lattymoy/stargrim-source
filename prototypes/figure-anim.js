// ── Figure animation controller ──────────────────────────────────────────
// buildFigure(P, opt) already treats every animation as an INDEPENDENT 0..1
// weighted pose layer (idle is the implicit base, all weights 0). So we get
// seamless transitions for free by ANIMATING the weights instead of snapping
// them: as one weight falls and another rises, buildFigure produces the
// in-between poses (and the lay/knockdown/dead tip-over, which scales with its
// weight, becomes a smooth fall to the ground).
//
// The transition model is THROUGH-IDLE and interruption-safe:
//   - every non-selected state eases its weight toward 0 (winds the action down
//     to neutral),
//   - the selected state only eases up once the others are essentially gone.
// So each transition reads as "current action settles to neutral, then the next
// action begins" -- never a broken hybrid like rifle-plus-ladle, and switching
// targets mid-transition just re-points the easing (no pops, since the
// previously-selected state simply becomes another one that fades out and the
// new one waits its turn).
//
// Usage:
//   const anim = createFigureAnimator();
//   anim.setState('walk');           // or anim.toggle('walk')
//   // per frame:
//   anim.update(dt);                 // dt in seconds
//   const faces = buildFigure(P, anim.opts());

import { RUN_GAIT } from './figure.js';

export const FIGURE_STATES = [
  'walk',
  'run',
  'frantic',
  'struggle',
  'fixing',
  'cooking',
  'sit',
  'lay',
  'shoot',
  'pistol',
  'slash',
  'kneel',
  'beg',
  'knockdown',
  'dead',
  'tinker',
  'smoosh',
];

// states that keep moving once settled (so a host can keep ticking them);
// the rest hold a static pose (idle still has a gentle breath, hence included).
const CYCLIC = new Set([
  'idle',
  'walk',
  'run',
  'frantic',
  'struggle',
  'fixing',
  'cooking',
  'shoot',
  'pistol',
  'kneel',
  'beg',
  'sit',
  'lay',
  'tinker',
]);
// downed states ease in slower -- a collapse has weight and takes time
const DOWNED = new Set(['lay', 'knockdown', 'dead']);

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (x) => x * x * (3 - 2 * x); // ease in/out on the blend

export function createFigureAnimator(opt = {}) {
  // a full transition is roughly outDur (wind down) + inDur (ramp up)
  let outDur = opt.outDur ?? 0.16;
  let inDur = opt.inDur ?? 0.2;
  const gaitRate = opt.gaitRate ?? 5.4; // rad/s of gait phase while walking

  const w = {};
  for (const s of FIGURE_STATES) w[s] = 0;
  let selected = 'idle';
  let phase = 0; // gait cycle
  let clock = 0; // global time for cyclic motion (breath, flail, stir, recoil)

  function setState(name) {
    if (name !== 'idle' && !FIGURE_STATES.includes(name)) return;
    selected = name;
  }
  function toggle(name) {
    selected = selected === name ? 'idle' : name;
  }

  function update(dt) {
    dt = clamp01(dt); // also rejects negatives
    if (dt > 0.05) dt = 0.05; // guard against tab-switch jumps
    clock += dt;
    stepWeapon(dt);

    // wind every non-selected state down toward 0
    let others = 0;
    for (const s of FIGURE_STATES) {
      if (s !== selected) {
        w[s] = Math.max(0, w[s] - dt / outDur);
        others += w[s];
      }
    }
    // ramp the selected one up only once the others are essentially gone
    if (selected !== 'idle' && others < 0.1) {
      const ind = DOWNED.has(selected) ? inDur * 1.7 : inDur; // collapses fall slower
      w[selected] = Math.min(1, w[selected] + dt / ind);
    }

    // advance the gait while any locomotion is active (walk/run/frantic);
    // a run/sprint turns the legs over faster
    const loco = Math.max(w.walk, w.run, w.frantic);
    if (loco > 0.01) phase += dt * gaitRate * (1 + RUN_GAIT.cadence * w.run + 2.0 * w.frantic);
  }

  // ── WEAPON: a persistent modifier, NOT one of the exclusive pose states. A
  //    weapon is carried THROUGH whatever you are doing (standing, walking,
  //    sprinting), so it ramps on its own channel and layers over any pose.
  const wep = { blade: 0, pistol: 0, rifle: 0 };
  let heldWeapon = 'none';
  function setWeapon(kind) {
    heldWeapon = kind || 'none';
  }
  function stepWeapon(dt) {
    for (const k of Object.keys(wep)) {
      const target = heldWeapon === k ? 1 : 0;
      const d = dt / 0.18;
      wep[k] = target > wep[k] ? Math.min(1, wep[k] + d) : Math.max(0, wep[k] - d);
    }
  }

  function opts() {
    return {
      mov: smoothstep(Math.max(w.walk, w.run, w.frantic)),
      phase,
      t: clock,
      run: smoothstep(w.run),
      frantic: smoothstep(w.frantic),
      struggle: smoothstep(w.struggle),
      fixing: smoothstep(w.fixing),
      cooking: smoothstep(w.cooking),
      sit: smoothstep(w.sit),
      lay: smoothstep(w.lay),
      shoot: smoothstep(w.shoot),
      pistol: Math.max(smoothstep(w.pistol), smoothstep(wep.pistol)),
      rifle: smoothstep(wep.rifle),
      blade: Math.max(smoothstep(wep.blade), smoothstep(w.slash)),
      slash: smoothstep(w.slash),
      kneel: smoothstep(w.kneel),
      beg: smoothstep(w.beg),
      knockdown: smoothstep(w.knockdown),
      dead: smoothstep(w.dead),
      tinker: smoothstep(w.tinker),
      smoosh: smoothstep(w.smoosh),
    };
  }

  function isSettled() {
    if (selected === 'idle') return FIGURE_STATES.every((s) => w[s] < 0.001);
    return w[selected] > 0.999 && FIGURE_STATES.every((s) => s === selected || w[s] < 0.001);
  }

  return {
    setState,
    toggle,
    update,
    opts,
    setWeapon,
    get weapon() {
      return heldWeapon;
    },
    isSettled,
    setTransition(seconds) {
      // split a total duration into wind-down + ramp-up
      const total = Math.max(0.04, seconds);
      outDur = total * 0.44;
      inDur = total * 0.56;
    },
    get state() {
      return selected;
    },
    get weights() {
      return w;
    },
    get phase() {
      return phase;
    },
    get clock() {
      return clock;
    },
    // true while anything is moving (transition running, or a cyclic state is
    // active) -- lets a host stop ticking once settled into a static pose
    get animating() {
      if (!isSettled()) return true;
      return CYCLIC.has(selected);
    },
  };
}
