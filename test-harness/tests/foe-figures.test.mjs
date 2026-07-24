import { readFileSync } from 'node:fs';
import { harness, stripCode, allOf } from '../lib/harness.mjs';
import { FOE_BUILD, FOE_HUE, foePalette, foePose } from '../../src/dungeon/foeFigures.js';
import { FOOT_GAIT_RATE } from '../../src/morph/drive.js';
import { CAVERN_FOOT_SPEED, CAVERN_GAIT_SCALE } from '../../src/dungeon/cavernSim.js';

const t = harness('foe-figures');

// THE ROSTER IS DERIVED, NOT TYPED. Hand-listing the six kinds here would go quietly stale the
// day a seventh lands -- the gate would pass while the new archetype rendered with no palette
// and no silhouette. So the list comes out of the roller's own kind ladder (comment-stripped
// per Gate Law 1, or the prose naming these kinds would satisfy the scan on its own).
const encSrc = stripCode(readFileSync('src/dungeon/encounters.js', 'utf8'));
const ladder = encSrc.slice(encSrc.indexOf('const kind ='), encSrc.indexOf('spawns.push'));
const ROSTER = [...new Set([...ladder.matchAll(/'([a-z]+)'/g)].map((m) => m[1]))];

t.ok('the spawnable roster reads off the real kind roll', () => ROSTER.length >= 6);

t.ok('every spawnable kind has a hue and a silhouette', () =>
  allOf(ROSTER, (k) => Array.isArray(FOE_HUE[k]) && FOE_HUE[k].length === 3 && !!FOE_BUILD[k]),
);

t.ok('every kind builds a complete figure palette', () =>
  allOf(ROSTER, (k) => {
    const p = foePalette(k);
    return ['skin', 'suit', 'suitD', 'gear', 'boot', 'helm', 'visor'].every(
      (s) => Array.isArray(p[s]) && p[s].length === 3 && p[s].every((v) => v >= 0 && v <= 255),
    );
  }),
);

// The read depends on telling them apart at a glance. Two archetypes sharing a visor would be
// the failure that matters, and it is invisible to every other assertion here.
t.ok('no two kinds wear the same visor', () => {
  const seen = new Set(ROSTER.map((k) => foePalette(k).visor.join(',')));
  return seen.size === ROSTER.length;
});

// The tint keeps VALUE and moves only colour -- that is what stops the figure flattening into
// a coloured cut-out, and it is the one property of the palette maths worth pinning.
t.ok('tinting preserves the suit/boot value structure that shades the body', () =>
  allOf(ROSTER, (k) => {
    const p = foePalette(k);
    const lum = (c) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
    return lum(p.suit) > lum(p.suitD) && lum(p.suitD) > lum(p.boot);
  }),
);

// ── the pose translation of the locked attack states ────────────────────────────────────
const foe = (kind, over = {}) => ({
  kind,
  x: 0,
  y: 0,
  heading: 0,
  atk: 'idle',
  dead: false,
  fade: 1,
  hitT: 0,
  path: null,
  _atkT0: 0,
  ...over,
});

t.ok('death outranks every attack state, as it did in the atlas mapper', () =>
  allOf(ROSTER, (k) => {
    const p = foePose(foe(k, { dead: true, atk: 'root' }), 1);
    return p.dead === 1 && !p.mov && !p.run;
  }),
);

t.ok('root is the wind-up: the body reads it and stops moving', () => {
  const husk = foePose(foe('husk', { atk: 'root' }), 0.25);
  const idol = foePose(foe('idol', { atk: 'root' }), 1.4);
  const rav = foePose(foe('ravager', { atk: 'root' }), 1.0);
  return husk.kneel === 1 && idol.guard === 1 && rav.shoot === 1 && !husk.mov && !idol.mov;
});

t.ok("the wind-up RAMPS rather than snapping, over each archetype's own locked window", () => {
  const half = foePose(foe('idol', { atk: 'root' }), 0.7).guard;
  const full = foePose(foe('idol', { atk: 'root' }), 1.4).guard;
  return half > 0.4 && half < 0.6 && full === 1;
});

t.ok('recover is the punish window: staggered and rooted, every archetype that has one', () =>
  allOf(['husk', 'idol'], (k) => {
    const p = foePose(foe(k, { atk: 'recover' }), 2);
    return p.hit === 1 && !p.mov && !p.run;
  }),
);

// This asserted 'ravager in root does not walk' and was HOLLOW: root was already excluded from
// the walking test, so it passed no matter what the ravager branch returned. It now drives
// every committed state, for every kind, with a path present -- the condition under which a
// body could actually slide -- so removing a state from COMMITTED turns it red.
t.ok('a committed body is rooted to the ground it committed on', () => {
  const walkingPath = [
    [0, 0],
    [1, 1],
  ];
  return allOf(ROSTER, (k) =>
    ['root', 'recover', 'volley', 'phase'].every((atk) => {
      const p = foePose(foe(k, { atk, path: walkingPath }), 0.5);
      return !p.mov && !p.run;
    }),
  );
});

t.ok('a pathing chaser walks', () => {
  const p = foePose(
    foe('slammer', {
      path: [
        [0, 0],
        [1, 1],
      ],
    }),
    1,
  );
  return p.mov === 1 && p.run > 0;
});

t.ok('every kind poses to a finite, in-range option set', () =>
  allOf(ROSTER, (k) =>
    ['idle', 'root', 'flight', 'recover', 'volley', 'phase'].every((atk) => {
      const p = foePose(foe(k, { atk }), 0.5);
      return Object.values(p).every((v) => typeof v !== 'number' || (isFinite(v) && v >= -2));
    }),
  ),
);

// ── the renderer actually draws through the figure ───────────────────────────────────────
const bodiesSrc = stripCode(readFileSync('src/dungeon/cavernBodies.js', 'utf8'));
t.ok(
  'the cavern body draw is buildFigure through the player render path',
  () =>
    bodiesSrc.includes('buildFigure(buf.pal') &&
    bodiesSrc.includes('renderRoverSprite(') &&
    bodiesSrc.includes('foePose(f, R.t)'),
);
t.ok('the quarter-turn correction the figure needs is applied', () =>
  bodiesSrc.includes('(f.heading ?? 0) - Math.PI / 2'),
);
t.ok(
  'gait phase is render-owned and never written back onto the sim foe',
  () => bodiesSrc.includes('new WeakMap()') && !/\bf\.gaitPhase\s*=/.test(bodiesSrc),
);
// ── THE STRIDE LAW, applied to the bodies standing next to the player ────────────────────
// The foe gait first shipped on a flat 5.4 rad/s: the surface's FOOT_GAIT_RATE copied without
// the gaitScale and (1 + 1.5 * run) terms that make the player's cadence track its speed. That
// put a foe at 7.78 world units per gait radian against the cavern player's 3.77 -- twice the
// ground per stride, which reads as a glide. The same law the cavern speed raise was careful
// to hold on the player, broken on the foes hours later, and no assertion could see it.
t.ok('a foe covers the same ground per stride as the player does', () => {
  const playerUPerRad = CAVERN_FOOT_SPEED / (FOOT_GAIT_RATE * CAVERN_GAIT_SCALE * 2.5);
  const declared = Number((bodiesSrc.match(/FOE_U_PER_RAD = ([0-9.]+)/) || [])[1]);
  return Math.abs(declared - playerUPerRad) < 0.02;
});

t.ok(
  'the foe gait advances on DISTANCE COVERED, never on a clock',
  () =>
    bodiesSrc.includes('g.phase += stepped / FOE_U_PER_RAD') && !/g\.phase \+= dtG/.test(bodiesSrc),
);

t.ok('a teleporting body does not spin its legs across the gap', () =>
  bodiesSrc.includes('dist < 40 * dtG + 1 ? dist : 0'),
);

t.ok(
  'a phased flicker is still drawn by nobody',
  () =>
    // [[Cavern Prop Arc]] S2d split the roster draw into a per-foe body + a
    // depth-sortable jobs() list, so the law is now enforced at THREE gates
    // rather than one continue. The law is unchanged: a phased flicker draws
    // through none of them.
    /if \(f\.phased\) return;/.test(bodiesSrc) &&
    /\.filter\(\(f\) => !f\.phased\)/.test(bodiesSrc) &&
    /for \(const f of R\.foes\) if \(!f\.phased\) drawFoeBody/.test(bodiesSrc),
);

t.done();
