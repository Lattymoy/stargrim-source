// ─────────────────────────────────────────────────────────────
// THE MORPH BAKE — render the player's body ONCE, then blit it.
//
// The surface rebuilds the player's geometry every single frame:
// `buildWalker` / `buildShip` are called from inside the render pass, and each
// one reconstructs ~400 faces from the procedural spec. Measured on this
// machine, which is faster than any phone:
//
//     buildWalker   0.847 ms/frame   386 faces   ~5.1% of a 60fps budget
//     buildShip     1.230 ms/frame   414 faces   ~7.4% of a 60fps budget
//
// That is pure repetition. The gait advances, but the BODY does not change --
// same spec, same dims, same topology, every frame for the whole run.
//
// WHY THIS IS A RUNTIME BAKE AND NOT A BUILD-TIME ONE.
// `generateMorphSpec(seed)` builds the player's body procedurally, so there is
// no finite set of bodies to bake at build time -- you do not know the body
// until a player has one. So the bake happens ONCE, when the spec is set, and
// costs a few hundred milliseconds against a run that lasts hours.
//
// This is the same technique as the extractor atlas, moved from build time to
// load time because the input is generated rather than authored.
// ─────────────────────────────────────────────────────────────

// ── MEMORY, stated up front because it is the real cost ──
// At the live 96x84 cell the plan is 768x1932 = 5.6 MB uncompressed in a canvas
// backing store. That is not free on a phone, and it buys back ~51 ms/s of
// walker rebuild and ~74 ms/s of ship rebuild. The trade is deliberate, and the
// knobs to shrink it are, in order of least damage:
//   1. drop shipBank (2 rows) -- the roll is subtle at sprite size
//   2. halve MORPH_STEPS to 6 -- each step then holds 158ms, which WILL read as
//      stepping on the transform, so only if memory forces it
//   3. shrink the cell -- affects everything, last resort
// Do not cut GAIT_STEPS: the walk cycle is what the player watches most.

/** Gait phases baked around the walk cycle. 8 is the foe-atlas convention. */
export const GAIT_STEPS = 8;
/** Yaw views. Matches the foe atlases so everything on screen shares a camera. */
export const YAWS = 8;
/**
 * Steps across the TRANSFORM (rover <-> walker <-> ship). The morph eases over
 * ~0.95s; at 12 steps each holds ~79ms, which is under two frames at 60fps and
 * below the threshold where a quantised tween reads as stepping.
 */
export const MORPH_STEPS = 12;

/**
 * A baked morph atlas.
 * @typedef {{ ready: boolean, canvas: HTMLCanvasElement|null, cellW: number,
 *             cellH: number, originX: number, originY: number,
 *             index: (form: string, u: number, yaw: number) => {x,y,w,h}|null }} MorphAtlas
 */

/**
 * Plan the atlas layout for a spec. Pure: no canvas, no rendering, so the shape
 * of the bake can be tested without a browser.
 *
 * The three forms do not need the same budget, and spending equally would waste
 * most of it:
 *   - WALK is a loop the player watches constantly     -> full gait x yaw
 *   - MORPH is a 0.95s transition seen at every toggle -> steps x yaw
 *   - SHIP is mostly static in the air                 -> yaw only, plus bank
 */
export function planMorphAtlas(cellW, cellH) {
  const rows = [];
  const push = (form, frames) => {
    for (let f = 0; f < frames; f++) rows.push({ form, frame: f });
  };
  push('walk', GAIT_STEPS);
  push('morph', MORPH_STEPS);
  push('ship', 1);
  push('shipBank', 2); // left / right roll, the only ship pose that reads at size
  return {
    rows,
    cols: YAWS,
    width: cellW * YAWS,
    height: cellH * rows.length,
    cells: rows.length * YAWS,
  };
}

/**
 * Where a (form, u, yaw) lands in the plan.
 * @param {ReturnType<planMorphAtlas>} plan
 * @param {string} form  'walk' | 'morph' | 'ship' | 'shipBank'
 * @param {number} u     0..1 through that form's frames
 * @param {number} yaw   0..YAWS-1
 */
export function cellFor(plan, form, u, yaw, cellW, cellH) {
  const first = plan.rows.findIndex((r) => r.form === form);
  if (first < 0) return null;
  const count = plan.rows.filter((r) => r.form === form).length;
  const clamped = Math.max(0, Math.min(0.999999, u));
  const fi = Math.min(count - 1, Math.floor(clamped * count));
  const y = (first + fi) * cellH;
  const x = (((yaw % YAWS) + YAWS) % YAWS) * cellW;
  return { x, y, w: cellW, h: cellH };
}

/**
 * How much work the bake replaces, per second of play, at a given frame rate.
 * Used by the gate so the justification is a measurement rather than a claim.
 */
export function savedMsPerSecond(msPerBuild, fps = 60) {
  return msPerBuild * fps;
}

/**
 * Total build calls a bake replaces over a session.
 * At 60fps a ten-minute surface visit is 36,000 rebuilds of the same body.
 */
export function buildsAvoided(seconds, fps = 60) {
  return Math.round(seconds * fps);
}

// ─────────────────────────────────────────────────────────────
// THE BAKER
//
// Reuses `renderRoverSprite` untouched rather than writing a second renderer.
// That matters more than it sounds: the sprite renderer owns the z-buffer, the
// tilt, the heading transform and the per-face shading, and a parallel
// implementation would drift from it the first time either changed. The bake
// renders into a scratch buffer at the exact size the live path uses, then blits
// that into the atlas cell -- so a baked frame is BY CONSTRUCTION the same
// pixels the live path would have drawn.
// ─────────────────────────────────────────────────────────────

/**
 * Bake a spec's morph into an atlas.
 *
 * @param {object} deps  { renderRoverSprite, buildWalker, buildShip, buildProcBuggy, makePalette }
 *   injected rather than imported, so this module stays testable headlessly and
 *   does not drag the whole rover renderer into a node gate.
 * @param {object} spec  a generateMorphSpec() result
 * @param {(w:number,h:number)=>HTMLCanvasElement} makeCanvas
 * @param {{ cellW?: number, cellH?: number, faction?: string, scale?: number,
 *           sunDeg?: number, anchorY?: number }} [opts]
 *   The render options MUST mirror what surfaceWorld passes to renderRoverSprite;
 *   defaults here are its live values (scale 1.15, sun 50, anchorY h*27/42).
 */
export function bakeMorph(deps, spec, makeCanvas, opts = {}) {
  // THE CELL IS THE LIVE BUFFER. surfaceWorld renders the morph into a 96x84
  // canvas with anchorY = height * 27/42; baking at any other size would produce
  // a sprite that is not the one the game draws. My first pass guessed 96x112 and
  // the machine came out at 2.7% cell coverage -- correct pixels, wrong frame.
  const cellW = opts.cellW || 96;
  const cellH = opts.cellH || 84;
  const plan = planMorphAtlas(cellW, cellH);
  const C = deps.makePalette(opts.faction || 'ALLIANCE');
  const atlas = makeCanvas(plan.width, plan.height);
  const actx = atlas.getContext('2d');
  const scratch = makeCanvas(cellW, cellH);

  const bot = spec.body.bot;
  const ship = spec.body.ship;

  for (let r = 0; r < plan.rows.length; r++) {
    const row = plan.rows[r];
    for (let y = 0; y < YAWS; y++) {
      const heading = (y / YAWS) * Math.PI * 2;
      const faces = facesFor(deps, row, spec, C, bot, ship);
      if (!faces) continue;
      scratch.getContext('2d').clearRect(0, 0, cellW, cellH);
      // Every option the LIVE path passes must be passed here too, or the bake is
      // not the same picture. `scale` in particular is not optional: without it
      // SC is undefined, every vertex collapses to NaN, and each cell bakes to a
      // single pixel -- which is exactly what the first run produced.
      deps.renderRoverSprite(scratch, faces, C, {
        heading,
        pitch: 0,
        roll: row.form === 'shipBank' ? (row.frame === 0 ? -0.35 : 0.35) : 0,
        susp: null,
        scale: opts.scale || 1.15, // ROVER_SCALE
        sun: opts.sunDeg != null ? opts.sunDeg : 50,
        bands: 4,
        anchorY: opts.anchorY != null ? opts.anchorY : Math.round(cellH * (27 / 42)),
      });
      actx.drawImage(scratch, y * cellW, r * cellH);
    }
  }
  return { canvas: atlas, plan, cellW, cellH };
}

/** The faces for one planned row. Kept separate so the pose mapping is readable. */
function facesFor(deps, row, spec, C, bot, ship) {
  if (row.form === 'walk') {
    // a full gait cycle: phase sweeps 0..2pi across the baked frames
    return deps.buildWalker(
      C,
      { phase: (row.frame / GAIT_STEPS) * Math.PI * 2, mov: 1, m: 1 },
      bot && bot.dims,
      bot && bot.topo,
    );
  }
  if (row.form === 'morph') {
    // the transform, sampled evenly. m runs 0 (rover) -> 1 (walker).
    const m = row.frame / (MORPH_STEPS - 1);
    return deps.buildWalker(C, { phase: 0, mov: 0, m }, bot && bot.dims, bot && bot.topo);
  }
  if (row.form === 'ship' || row.form === 'shipBank') {
    return deps.buildShip(
      C,
      {
        s: 1,
        t: 0,
        gear: 0,
        thrust: 0.5,
        bank: row.form === 'shipBank' ? (row.frame === 0 ? -1 : 1) : 0,
      },
      ship && ship.dims,
      ship && ship.topo,
    );
  }
  return null;
}
