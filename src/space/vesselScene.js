// ─────────────────────────────────────────────────────────────
// VesselScene — the LIVE in-system view (Vessel Integration, reverted to
// top-down 2026-06-14). The system tier of Pillar 2: LOCKED traversal,
// never free-form. The authored mothership (src/vessel/vessel.js) is the
// player object inside a solar system.
//
// History: this top-down scene was "take 1", shelved for a forward-
// perspective FlightScene ("the vision"). The perspective view fought a
// long string of camera bugs (bodies swinging/morphing on rotation, ship
// sideways, orbit-entry snap) all rooted in its vy-depth projection, so
// Mac reverted to this top-down view. FlightScene + SystemScene stay
// in-tree, retired. See [[Vessel Integration Arc]] → the PIVOT box.
//
// THE DIRECTIVE (as it now stands):
//   - every system opens with the vessel ORBITING THE STAR, framed top-down
//     and zoomed out to show the whole system;
//   - selecting a body AUTO-NAVIGATES + AUTO-ORBITS it (no free flight),
//     the path routing AROUND THE STAR (the one body it can't overlap);
//   - manual controls are DRAG-TO-PAN + pinch/wheel ZOOM-OUT (view rotation
//     removed); during transit the camera FOLLOWS the vessel (eased), holding
//     the parked star-frame between trips; pan clamped so the system never
//     scrolls fully out of view;
//   - WARP leaves the system (the gate's old travel role, on the ship). The
//     galaxy is reached from the map, not by zooming out here.
//
// Mounted under the runtime's 'flight' key, so the map's {to:'flight'}
// handoff and the surface return path keep working unchanged.
//
// Top-down 2D orbital camera (the schematic/map pattern). Bodies are the
// real celestial sprites (renderBody) at a FIXED cosmetic size per type that
// SCALES WITH ZOOM (see DRAW_CLAMP + BODY_PX — scale.js true-scale is
// untouched); orbit BANDS are fixed/static per index (consistent every
// system). The vessel is z-buffered (renderVesselInto), turns its MODEL to
// fly nose-first (headingRad), and eases into orbit seamlessly; motion is the
// pure transit core (src/vessel/transit.js — harnessed, NO GUESSWORK). A
// selected body gets a silhouette-locked amber reticle + a nav route beam.
// Debug tuners (planets, star, orbit, inner, moons, station orbit + size, +
// a system switcher) live in _buildControls.
// ─────────────────────────────────────────────────────────────

import { Scene } from '../game/Scene.js';
import {
  sampleNebula,
  NEBULA_TUNING,
  NEB_FIELD_SEED,
  FIELD_PER_GAL,
  galaxyFieldAnchor,
  systemPalette,
} from './map/nebulaField.js';
import { generateGalaxy } from './map/galaxyGen.js';
import { randSeed } from './celestial/noise.js';

// In-system deep-space nebula (the shared field, same DNA as the galaxy / universe
// views). A per-system skybox: anchored to the system seed, sized to the screen (not
// the orbital plane, so the distant gas isn't squashed by the camera pitch), cached
// per system + size (the scene re-renders every frame; this backdrop is static).
const VESSEL_NEB = { GAIN: 1.0, SPAN: 110, RES: 130 };
import { generateSystem } from './systemGenerator.js';
import { computeOrbits } from './orbitalMechanics.js';
import { renderBody } from './celestial/index.js';
import { renderBlackHoleField, lensBackgroundPoint } from './celestial/blackHoleField.js';
import { isCoreSystem } from './map/galaxyGen.js';
import { worldRadius, scaleFor } from './scale.js';
import { renderVesselInto, paintBaseFlame, applyPaint } from '../vessel/vessel.js';
import { CELESTIAL_TO_BIOME } from './biomePalettes.js';
import {
  TRANSIT_TUNING,
  startOrbit,
  selectTarget,
  stepTransit,
  vesselPose,
  orbitRadius,
} from '../vessel/transit.js';

// World→screen scale keys (mirrors FlightScene's table so on-screen size
// reflects true relative size: a gas giant dwarfs a moon, the star dwarfs all).
const SCALE_KEY = {
  gas_giant: 'gas',
  barren: 'rock',
  ice: 'ice',
  scorched: 'scorched',
  temperate: 'temperate',
};

// Draw-radius clamp (nav-map legibility). A body's true sqrt-compressed
// worldRadius spans too wide a range for a readable top-down map: planets run
// ~22 (scorched) → ~100 (gas giant) world units, and the gas giant ends up
// ~4× a rocky world and big enough to overlap the star at the inner orbit.
// These bands remap each CATEGORY's real radius into a tight, ordered range
// (so a gas giant still reads biggest, a moon smaller than planets, a station
// smallest) WITHOUT touching scale.js — the true scale stays intact for the
// sim/flight view; this is display-only. lo/hi are the measured real-radius
// bounds per category; min/max the clamped output (world units, before the
// scene's size tuner multiplies). Stars use a log remap (their real range is
// vast) capped so no star can swallow its planets.
const DRAW_CLAMP = {
  // Cosmetic body sizes (radius). Drawn at radius × zoom × BODY_PX, so every
  // body of a type renders at exactly this size in EVERY system — no per-type,
  // per-class, or per-system variation. The generator math (orbits, types,
  // classes) can vary freely; the drawn size never does.
  planet: { lo: 22.4, hi: 100.4, min: 22, max: 22 }, // all planets identical (gas giants excepted, below)
  gasGiant: { lo: 22.4, hi: 100.4, min: 40, max: 40 }, // gas giants: enlarged -- the atmospheric worlds you fly into
  moon: { lo: 15.6, hi: 15.6, min: 12, max: 12 }, // all moons identical, < planets
  station: { lo: 0.4, hi: 0.4, min: 9, max: 9 }, // all stations identical
  asteroid: { lo: 1, hi: 1, min: 6, max: 6 }, // all belt rocks identical
  star: 34, // all stars identical (no per-class size)
};
function clampBand(r, b) {
  if (b.hi === b.lo) return b.min;
  const t = Math.max(0, Math.min(1, (r - b.lo) / (b.hi - b.lo)));
  return b.min + t * (b.max - b.min);
}

// Camera framing + the manual zoom band. View rotation was removed; zoom in to
// a hard cap, zoom out past the framed system to fade up to the galaxy.
const CAM = {
  START_ZOOM: 0.7, // unified view scale (× BASE_ZOOM) for desktop + mobile — purely a framing choice; ship-clears-star is structural (ORBIT_PAD ratio), independent of this
  ZOOM_OUT: 0.4, // pinch-zoom-out floor: min zoom as a fraction of the framed default (0.4 → pull back to ~2.5× wider). The framed default is the zoom-IN cap; pinch only pulls back from it.
  PAN_LIMIT: 0.8, // drag-to-scroll clamp: max pan from centre as a fraction of the outer-orbit radius
  FOLLOW_EASE: 6, // traversal follow: per-second rate the pan eases toward the vessel during transit (frame-time scaled, so smooth at any FPS). Higher = tighter follow.
  BODY_PX: 5.6, // body draw-size boost (size = cosmetic radius × zoom × this) — scales WITH zoom so bodies+orbits shrink together to fit any screen
  BASE_ZOOM: 0.09, // FIXED world→screen scale for orbit positions (drag-to-pan to see past the viewport)
  BAND_BASE: 1000, // innermost planet band distance (world units, before INNER/ORBIT scaling) — fixed, clears even a large (STAR-maxed) star
  BAND_STEP: 140, // gap between successive planet bands (world units, before scaling) — fixed for consistent spacing every system
  MAX_OUTER: 100000, // safety ceiling only — set high so the orbit tuners can widen freely without the cap interfering
  PITCH: 0.62, // top-down view foreshortening (y-squash), matches a slight tilt
};

// Galactic-core systems are a supermassive black hole (isCoreSystem). The
// central body renders as the live black-hole field (blackHoleField.js) and
// bodies orbit much faster (the steep gravity well).
const CORE_ORBIT_RATE = 4; // orbit-clock multiplier inside a black-hole system
const VOID_FRAC = 0.2; // event-horizon radius as a fraction of the star draw size

// UI amber theme (matches the cockpit HUD / nav reticle) — "r, g, b" for rgba() interpolation.
// Orbit rings + the nav reticle/beam share this so the whole view reads as one amber UI.
const AMBER = '255, 178, 64';
const AMBER_HOT = '255, 214, 140';

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class VesselScene extends Scene {
  constructor() {
    super('flight'); // mounts under the legacy key — see header
    this.hud = true; // the persistent cockpit HUD rides this scene
    this._sys = null;
    this._transit = null;
    this._elapsed = 0; // system clock (s) driving the ship/transit + render time
    this._orbitElapsed = 0; // separate clock for orbit positions (sped up in cores)
    this._camFollowId = null; // body the camera tracks while parked (returned-from-surface focus)
    this._isCore = false; // this system is a galactic-core black hole
    this._hole = null; // black-hole screen centre + void radius (per frame)
    this._controls = null;
    this._dpr = 1;
    this._pointers = new Map(); // active pointers by id (for two-finger pinch-zoom)
    this._pinchDist = 0; // last two-finger distance (px), 0 when not pinching
    // ── live debug tuners (standard adjustments) — defaults are Mac's
    // dialed-in standard values; the sliders still adjust from here. ──
    this._sizeMul = 5.85; // planetoid (planet/moon) draw-size multiplier
    this._starMul = 9.15; // star draw-size multiplier (separate from planetoids)
    this._orbitMul = 6.75; // planet-band gap spread multiplier (bands grow apart)
    this._innerMul = 4.9; // inner-orbit anchor: how far the innermost band sits from the star
    this._moonMul = 10.85; // moon orbit-distance multiplier (independent of planet bands)
    this._stationMul = 27.5; // station orbit-distance multiplier (around its parent planet)
    this._stationSizeMul = 8.4; // station draw-size multiplier (separate from planetoids)
    this._seedOverride = null; // debug system switcher (null = use location seed)
  }

  // ── mount: build the system from the location seed, park the vessel in
  // orbit of the STAR, frame the camera to the whole system. ──
  enter(game, ctx, W, H) {
    this.W = W;
    this.H = H;
    this._game = game;
    this._location = game && game.location ? { ...game.location } : null;
    this._descend = false; // descend (top-bar system schematic) open?

    const seed =
      this._seedOverride != null
        ? this._seedOverride >>> 0
        : (this._location && this._location.systemSeed) >>> 0;
    this._seed = seed;
    this._buildSystem();

    // the camera centre (world) + a FIXED zoom (no zoom in this view). The
    // scale is BASE_ZOOM × START_ZOOM; the frame is static, anchored on the star.
    // ONE zoom for desktop + mobile alike (no per-viewport branch) so the layout
    // reads the same everywhere and tunes against a single baseline.
    const fit = this._fitZoom();
    const startZoom = fit * CAM.START_ZOOM;
    this._cam = {
      x: this._sys.center.x,
      y: this._sys.center.y,
      zoom: startZoom,
      fit,
      panX: 0, // drag-to-scroll offset from the star (world units), clamped
      panY: 0,
      sunDeg: 50,
    };

    // compute the opening frame's body positions FIRST, so the body resolver
    // (_bodyPos reads _objs) works for startOrbit, and so render() is safe if
    // it runs before the first update() (the runtime may draw on mount).
    this._objs = computeOrbits(this._sys, 0);

    // Park in orbit. Default: the star (id `star_<seed>`). But if we arrived
    // carrying a bodyId (e.g. TAKE OFF from that body's surface), resume orbit
    // there so the round-trip is seamless instead of snapping back to the star.
    const resumeId =
      this._location &&
      this._location.bodyId != null &&
      (this._objs || []).some((o) => o.id === this._location.bodyId)
        ? this._location.bodyId
        : this._sys.center.id;
    this._transit = startOrbit(resumeId, (id) => this._bodyPos(id), 0, TRANSIT_TUNING);
    this._pose = vesselPose(this._transit, (id) => this._bodyPos(id), 0);

    // per-body rotation phase (advances each frame, like the flight view)
    this._bodyRot = new Map();
    this._burn = 0; // eased plume drive
    this._heading = this._pose ? this._pose.heading : 0; // eased render heading (smooths orbit insertion)

    // TAKE OFF return: focus the camera on the body we came back from, framed so the pod's return
    // to the orbiting mothership is the subject (the reverse of the descent's pod-fire). Only on
    // the surface round-trip -- map/warp entries keep the star-centred system view.
    this._camFollowId = null; // reset per entry; only the surface round-trip below locks a body
    this._followReleased = false; // traversal follow engaged until a real drag releases it (per trip)
    this._pointers.clear(); // drop any stale pointers/pinch from a prior mount
    this._pinchDist = 0;
    this._drag = null;
    if (
      this._location &&
      this._location.fromSurface &&
      resumeId !== this._sys.center.id &&
      this._pose
    ) {
      const bp = this._bodyPos(resumeId);
      if (bp) {
        // Lock onto the returned body and TRACK it (update() refreshes the pan from its live orbit
        // each frame), so it stays focused instead of drifting out of a fixed pan. Also set cam.x/y
        // directly because landContext renders the cinematic frame WITHOUT update(), so pan alone
        // would leave that frame star-centred and snap to the planet on the live handoff.
        this._camFollowId = resumeId;
        this._cam.panX = bp.x - this._sys.center.x;
        this._cam.panY = bp.y - this._sys.center.y;
        this._cam.x = bp.x;
        this._cam.y = bp.y;
      }
    }

    this._buildControls();
  }

  // Build (or rebuild) the system from this._seed, applying the live orbit-band
  // multiplier to every orbit radius (planets, their moons, the asteroid belt)
  // so the band tuner moves the whole layout consistently. Paints the vessel
  // from the seed (deterministic, cosmetic).
  _buildSystem() {
    // Galactic-core detection (single source: galaxyGen.isCoreSystem) — the
    // system seed matches the core node AND the galaxy carries a black hole.
    // Computed here (not just enter) so the debug seed-switcher, which calls
    // _rebuild, tracks it too.
    const loc = this._location;
    this._isCore = isCoreSystem(loc && loc.galaxySeed, this._seed);
    const sys = generateSystem(this._seed);
    const om = this._orbitMul || 1;
    const mm = this._moonMul || 1;
    const sm = this._stationMul || 1;
    const im = this._innerMul || 1;
    // FIXED band layout (not the generator's variable orbit radii): planet i
    // always sits at the same slot — BAND_BASE + i*BAND_STEP — so orbit
    // distances are IDENTICAL across every system (nothing ever lands on the
    // star, and INNER/ORBIT behave consistently seed-to-seed). The generator
    // still decides WHICH planets/types/how many; only the spacing is fixed.
    // INNER scales the whole layout (how far out it all sits); ORBIT scales the
    // gap between successive bands. oldR (pre-layout radii) is recorded so the
    // belt/station remap to the new fixed slots.
    const oldR = sys.planets.map((p) => p.orbitRadius);
    for (let i = 0; i < sys.planets.length; i++) {
      const slot = CAM.BAND_BASE + i * CAM.BAND_STEP * om;
      sys.planets[i].orbitRadius = Math.round(slot * im);
    }
    // OUTER-ORBIT CAP: the generator's largest 5-planet systems spread far
    // bigger than small ones (outer ~4000 vs ~950 world units at defaults), so
    // big seeds blow past the screen while small ones sit tight. Cap the outer
    // orbit at MAX_OUTER: if exceeded, scale every planet orbit down by the same
    // factor so the outermost ring lands at the cap. Small systems untouched;
    // the largest now frame consistently. (remap below carries belt/station to
    // the capped positions since it reads the post-cap planet radii.)
    if (sys.planets.length > 0) {
      const outer = sys.planets[sys.planets.length - 1].orbitRadius;
      if (outer > CAM.MAX_OUTER) {
        const k = CAM.MAX_OUTER / outer;
        for (const p of sys.planets) p.orbitRadius = Math.round(p.orbitRadius * k);
      }
    }
    // remap a planet-relative radius from old to new band positions (lerp within
    // the band it falls in) so belt/station ride along with the spread.
    const remap = (r) => {
      if (sys.planets.length < 2) return r;
      for (let i = 0; i < sys.planets.length - 1; i++) {
        if (r >= oldR[i] && r <= oldR[i + 1]) {
          const t = (r - oldR[i]) / (oldR[i + 1] - oldR[i] || 1);
          return (
            sys.planets[i].orbitRadius +
            t * (sys.planets[i + 1].orbitRadius - sys.planets[i].orbitRadius)
          );
        }
      }
      // outside the planet span: shift by the outermost band's delta
      const last = sys.planets.length - 1;
      return r + (sys.planets[last].orbitRadius - oldR[last]);
    };
    // moons: their own multiplier, independent of the planet-band spread
    for (const p of sys.planets) {
      if (p.moon) p.moon.orbitRadius = Math.round(p.moon.orbitRadius * mm);
    }
    if (sys.asteroidBelt)
      sys.asteroidBelt.orbitRadius = Math.round(remap(sys.asteroidBelt.orbitRadius));
    // station orbits its parent planet at a small radius (planet-relative, tracks
    // the planet which already moved); its own multiplier sets that distance.
    if (sys.station) sys.station.orbitRadius = Math.round(sys.station.orbitRadius * sm);
    this._sys = sys;
    // Repaint for the new system. A mechanic choice outranks the authored coat:
    // without this the trip to the next system silently undoes the paint the
    // player just bought, which reads as the mechanic not working.
    const chosenPaint = this._game && this._game.ship ? this._game.ship.paintSeed : null;
    if (chosenPaint != null) applyPaint(chosenPaint);
    else paintBaseFlame(this._seed);
  }

  // Rebuild after a debug tuner change (seed switch / orbit-band), re-park in
  // star orbit, reframe the camera. Size tuner needs no rebuild (read live).
  _rebuild({ refit = true } = {}) {
    this._buildSystem();
    this._objs = computeOrbits(this._sys, this._orbitElapsed);
    if (this._cam) {
      this._cam.x = this._sys.center.x;
      this._cam.y = this._sys.center.y;
      if (refit) {
        // refit only on a system switch — framing a new layout. The orbit tuner
        // must NOT refit, or the auto-fit zooms out to exactly cancel the wider
        // bands and the change looks like nothing happened.
        const fit = this._fitZoom();
        this._cam.fit = fit;
        this._cam.zoom = fit * CAM.START_ZOOM;
      }
    }
    this._transit = startOrbit(
      this._sys.center.id,
      (id) => this._bodyPos(id),
      this._elapsed,
      TRANSIT_TUNING,
    );
  }

  exit() {
    if (this._controls) {
      this._controls.remove();
      this._controls = null;
    }
  }

  // Movement-audio motion: the mothership's drive plays here (in-system), idling
  // in orbit and swelling to full in transit. Read each frame by the runtime ->
  // ambience.setMovement.
  shipMotion() {
    return {
      ship: 'vessel',
      intensity: this._transit && this._transit.mode === 'transit' ? 1 : 0,
    };
  }

  // the runtime pushes the buffer-px-per-client-px ratio here (GalaxyMap
  // pattern); without it client taps scale wrong on a 2x screen.
  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  // ── the body-position resolver the transit core consumes: world {x,y,r}
  // for any body id, at the CURRENT orbit time (so destinations move live). ──
  _bodyPos(id) {
    const objs = this._objs || [];
    const o = objs.find((b) => b.id === id);
    if (!o) return null;
    // r is the cosmetic world radius (× BODY_PX gives the drawn px after ×zoom).
    // The vessel's orbit ring (× pad) clears the sprite because both the sprite
    // and the ring now share the same world→screen scale.
    return { x: o.worldX, y: o.worldY, r: this._bodyWorldRadius(o) * CAM.BODY_PX };
  }

  _bodyScaleEntry(obj) {
    if (obj.type === 'planet') return scaleFor(SCALE_KEY[obj.planetType] || 'rock');
    if (obj.type === 'moon') return scaleFor('moon');
    if (obj.type === 'star') return scaleFor('star', obj.class);
    if (obj.type === 'station') return scaleFor('station');
    return null;
  }

  _bodyWorldRadius(obj) {
    const entry = this._bodyScaleEntry(obj);
    const raw = entry ? worldRadius(entry) : obj.size || 4;
    // clamp the raw (true-scale) radius into a legible nav-map band per category
    let r;
    if (obj.type === 'star')
      r = DRAW_CLAMP.star; // ALL stars one fixed size, no per-class variation
    else if (obj.type === 'moon') r = clampBand(raw, DRAW_CLAMP.moon);
    else if (obj.type === 'station') r = clampBand(raw, DRAW_CLAMP.station);
    else if (obj.type === 'asteroid') r = clampBand(raw, DRAW_CLAMP.asteroid);
    else if (obj.planetType === 'gas_giant') r = clampBand(raw, DRAW_CLAMP.gasGiant);
    else r = clampBand(raw, DRAW_CLAMP.planet); // planets
    // separate size tuners: star, station, and planets/moons each scale on
    // their own multiplier.
    let mul;
    if (obj.type === 'star') mul = this._starMul || 1;
    else if (obj.type === 'station') mul = this._stationSizeMul || 1;
    else mul = this._sizeMul || 1;
    return r * mul;
  }

  // fit the whole system (outer orbit) into the view height with margin
  _fitZoom() {
    // FIXED world→screen scale for orbit positions (no screen-bounds auto-fit —
    // drag-to-pan handles seeing past the viewport now). Orbits render at a
    // consistent scale across systems rather than being squeezed to fit, so a
    // wide system genuinely reads wide and you pan to explore it. Body cosmetic
    // bodies scale with this zoom (× BODY_PX), so they shrink/grow with it.
    return CAM.BASE_ZOOM;
  }

  // ── sim: advance the system clock + orbits, drive the transit state
  // machine, ease the camera (follow the vessel, ease zoom + rotation). ──
  update(dt, game) {
    void game;
    const s = (dt > 50 ? 50 : dt) / 1000;
    this._elapsed += s;
    this._orbitElapsed += s * (this._isCore ? CORE_ORBIT_RATE : 1);

    // live body positions this frame (destinations move under the transit)
    this._objs = computeOrbits(this._sys, this._orbitElapsed);

    // advance the transit (orbit drift, or the authored journey)
    this._transit = stepTransit(this._transit, s, (id) => this._bodyPos(id), this._elapsed);
    const pose = vesselPose(this._transit, (id) => this._bodyPos(id), this._elapsed);
    this._pose = pose;

    // plume follows the burn envelope, eased so ramp/brake read smooth
    this._burn += (pose.burn - this._burn) * Math.min(1, s * 6);

    // ease the RENDERED heading toward the pose heading (shortest arc) so the
    // transit→orbit handoff — where heading flips from travel-direction to the
    // tangent orbit drift — turns smoothly instead of snapping ~90°. Seeded to
    // the pose heading on first frame so there's no startup spin.
    if (this._heading == null) this._heading = pose.heading;
    else {
      let dh = pose.heading - this._heading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh)); // wrap to [-π, π], shortest way
      this._heading += dh * Math.min(1, s * 2.5);
    }

    // advance each body's render rotation (matches the flight view's animacy)
    for (const o of this._objs) {
      if (o.type === 'asteroid') continue;
      const prev = this._bodyRot.get(o.id) || 0;
      this._bodyRot.set(o.id, prev + s * 0.25);
    }

    // camera: while TRAVERSING (transit), follow the vessel — ease the pan toward the
    // ship's pose so it stays centred during the journey. A real drag releases the follow
    // for the rest of that trip (look around); selecting a new destination re-engages it.
    // Parked/orbiting keeps the star-centred frame (+ any manual drag pan); the
    // returned-from-surface lock still tracks its body. Zoom is the manual pinch band.
    const cam = this._cam;
    const moving = this._transit && this._transit.mode === 'transit';
    if (moving && !this._followReleased) {
      const tx = pose.x - this._sys.center.x;
      const ty = pose.y - this._sys.center.y;
      const k = Math.min(1, s * CAM.FOLLOW_EASE);
      cam.panX = (cam.panX || 0) + (tx - (cam.panX || 0)) * k;
      cam.panY = (cam.panY || 0) + (ty - (cam.panY || 0)) * k;
    } else if (this._camFollowId && this._camFollowId !== this._sys.center.id) {
      // While locked onto a returned body, TRACK it: refresh the pan from its live orbit
      // position each frame so it stays centred. Released on a real drag / new destination.
      const fb = this._bodyPos(this._camFollowId);
      if (fb) {
        cam.panX = fb.x - this._sys.center.x;
        cam.panY = fb.y - this._sys.center.y;
      }
    }
    cam.x = this._sys.center.x + (cam.panX || 0);
    cam.y = this._sys.center.y + (cam.panY || 0);

    // refresh the contextual label (what the vessel is orbiting / heading to)
    this._refreshStatus();
  }

  // world→screen with the orbital camera: translate by camera centre, scale by
  // zoom, squash Y by the view pitch (top-down, no plane rotation).
  /**
   * THE DISPLAY CAMERA (Pixel Lock, phase 3): the camera centre snapped to whole
   * SCREEN pixels. Everything world-anchored projects through this and nothing
   * through the raw centre — the dungeon's crawl was never one bad camera, it
   * was two cameras sliding against each other, and one is the only safe number.
   */
  _displayCam() {
    const cam = this._cam;
    const zx = cam.zoom || 1;
    const zy = (cam.zoom || 1) * CAM.PITCH || 1;
    return [Math.round(cam.x * zx) / zx, Math.round(cam.y * zy) / zy];
  }

  _project(wx, wy) {
    const cam = this._cam;
    const [cx, cy] = this._displayCam();
    // top-down: pan by camera, scale by zoom, squash Y by the view pitch. (View
    // rotation was removed — the framing is fixed, so no plane spin here.)
    // Snapped on the way in AND rounded on the way out: the snap stops the
    // camera sliding under everything, the round stops each body landing on a
    // fraction of its own, and either alone still leaves motion in the frame.
    const dx = (wx - cx) * cam.zoom;
    const dy = (wy - cy) * cam.zoom * CAM.PITCH;
    return [Math.round(this.W / 2 + dx), Math.round(this.H / 2 + dy)];
  }

  // The system's anchor in the shared master field (the reflect, inner half): the galaxy's
  // field anchor (its universe position when known) PLUS the system's galaxy-local position
  // scaled by FIELD_PER_GAL -- the same point the galaxy view drew this system at, so warping
  // galaxy -> system magnifies the same gas. No location -> a stable per-system patch (old
  // behaviour). Memoised per system; the galaxy node list is generated once.
  _systemFieldAnchor() {
    if (this._sfaSeed === this._seed >>> 0 && this._sfa) return this._sfa;
    const loc = this._location;
    let ax, ay;
    if (loc && loc.galaxySeed != null) {
      const [gax, gay] = galaxyFieldAnchor(loc.galaxySeed, loc.galaxyX, loc.galaxyY);
      let psx = 0,
        psy = 0;
      try {
        const nodes = generateGalaxy(loc.galaxySeed >>> 0).nodes;
        const node = nodes.find((n) => n.systemSeed >>> 0 === this._seed >>> 0);
        if (node) {
          psx = node.x;
          psy = node.y;
        }
      } catch {
        /* no node match -> the galaxy-centre anchor stands */
      }
      ax = gax + psx * FIELD_PER_GAL;
      ay = gay + psy * FIELD_PER_GAL;
    } else {
      ax = randSeed(this._seed >>> 0, 311) * 1e4;
      ay = randSeed(this._seed >>> 0, 312) * 1e4;
    }
    this._sfa = [ax, ay];
    this._sfaSeed = this._seed >>> 0;
    return this._sfa;
  }

  // Per-system nebula skybox (cached). Anchored to the system seed into the shared
  // master field; sized to the screen so the distant gas isn't pitched with the plane.
  _ensureNebula(W, H) {
    if (VESSEL_NEB.GAIN <= 0) return null;
    const rw = Math.max(32, Math.min(W, VESSEL_NEB.RES));
    const rh = Math.max(32, Math.round((rw * H) / W));
    // the system's nebula is its galaxy's hue plus a small per-system jitter (set in
    // nebulaField); fall back to the system seed for the galaxy hue if it isn't known.
    const loc = this._location;
    const gSeed = (loc && loc.galaxySeed != null ? loc.galaxySeed : this._seed) >>> 0;
    const nebTuning = { ...NEBULA_TUNING, palStops: systemPalette(gSeed, this._seed >>> 0) };
    const key = `${this._seed >>> 0}:${gSeed}:${rw}x${rh}:${VESSEL_NEB.GAIN}:${VESSEL_NEB.SPAN}`;
    if (key === this._nebKey && this._nebCv) return this._nebCv;
    if (!this._nebCv) {
      this._nebCv = document.createElement('canvas');
      this._nebCx = /** @type {CanvasRenderingContext2D} */ (this._nebCv.getContext('2d'));
    }
    this._nebCv.width = rw;
    this._nebCv.height = rh;
    const [aX, aY] = this._systemFieldAnchor();
    const span = VESSEL_NEB.SPAN,
      spanY = (span * rh) / rw;
    const img = this._nebCx.createImageData(rw, rh);
    const d = img.data;
    for (let py = 0; py < rh; py++) {
      const wy = aY + ((py + 0.5) / rh - 0.5) * spanY;
      for (let px = 0; px < rw; px++) {
        const wx = aX + ((px + 0.5) / rw - 0.5) * span;
        const neb = sampleNebula(wx, wy, NEB_FIELD_SEED, nebTuning);
        const o = (py * rw + px) * 4;
        d[o] = Math.min(255, neb[0] * VESSEL_NEB.GAIN);
        d[o + 1] = Math.min(255, neb[1] * VESSEL_NEB.GAIN);
        d[o + 2] = Math.min(255, neb[2] * VESSEL_NEB.GAIN);
        d[o + 3] = 255;
      }
    }
    this._nebCx.putImageData(img, 0, 0);
    this._nebKey = key;
    return this._nebCv;
  }

  render(ctx, W, H, game, opts = {}) {
    void game;
    this.W = W;
    this.H = H;
    const cam = this._cam;

    // backdrop: deep space + a stable starfield (seeded by the system)
    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, W, H);
    // shared nebula field behind the system (additive over the deep-space base)
    const nebCv = this._ensureNebula(W, H);
    if (nebCv) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(nebCv, 0, 0, W, H);
      ctx.restore();
    }
    // black-hole central body: its screen centre + void radius, so the backdrop
    // can lens around it and the body pass can render the live field.
    this._hole = null;
    if (this._isCore && this._objs) {
      const so = this._objs.find((o) => o.type === 'star');
      if (so) {
        const [hsx, hsy] = this._project(so.worldX, so.worldY);
        const hd = Math.max(2, this._bodyWorldRadius(so) * cam.zoom * CAM.BODY_PX);
        this._hole = { cx: hsx, cy: hsy, voidR: hd * VOID_FRAC };
      }
    }
    this._drawStars(ctx, W, H, opts.collectStars);

    // orbit rings (faint) — drawn under the bodies for legibility of the layout
    ctx.save();
    ctx.strokeStyle = `rgba(${AMBER}, 0.18)`;
    ctx.lineWidth = 1;
    for (const p of this._sys.planets) {
      this._strokeOrbit(ctx, this._sys.center.x, this._sys.center.y, p.orbitRadius);
    }
    // moon orbit rings — around each planet's CURRENT position (the moon orbits
    // the planet, not the star). Visible but a touch fainter than planet rings.
    ctx.strokeStyle = `rgba(${AMBER}, 0.26)`;
    for (const p of this._sys.planets) {
      if (!p.moon) continue;
      const pos = (this._objs || []).find((o) => o.id === p.id);
      if (!pos) continue;
      this._strokeOrbit(ctx, pos.worldX, pos.worldY, p.moon.orbitRadius);
    }
    // station orbit ring — around its PARENT planet's current position.
    if (this._sys.station) {
      const st = this._sys.station;
      const parent = (this._objs || []).find((o) => o.id === st.parentPlanet);
      if (parent) this._strokeOrbit(ctx, parent.worldX, parent.worldY, st.orbitRadius);
    }
    ctx.restore();

    // bodies: real celestial sprites, sorted far→near by screen-y so nearer
    // bodies overlap farther ones. renderBody returns a SHARED canvas, so each
    // sprite is blitted IMMEDIATELY after it renders (no cross-frame caching).
    const drawList = [];
    for (const o of this._objs) {
      const [sx, sy] = this._project(o.worldX, o.worldY);
      // body draw size SCALES WITH ZOOM (× zoom × BODY_PX), same as positions —
      // so zooming out shrinks bodies and orbits TOGETHER and the whole system
      // fits any screen. The size multipliers (in rWorld) set relative sizes.
      const d = Math.max(2, this._bodyWorldRadius(o) * cam.zoom * CAM.BODY_PX);
      if (sx + d < 0 || sx - d > W || sy + d < 0 || sy - d > H) continue;
      drawList.push({ o, sx, sy, d });
    }
    drawList.sort((a, b) => a.sy - b.sy);

    // the star's screen point lights the planet discs
    const starObj = this._objs.find((o) => o.type === 'star');
    const [starSx, starSy] = starObj
      ? this._project(starObj.worldX, starObj.worldY)
      : [W / 2, H / 2];

    const targetId = this._transit && this._transit.mode === 'transit' ? this._transit.toId : null;
    this._targetSil = null; // captured silhouette of the in-transit target (screen px)
    for (const item of drawList) {
      const { o, sx, sy, d } = item;
      const lightAngle =
        o.type === 'star' ? null : (Math.atan2(starSy - sy, starSx - sx) * 180) / Math.PI;
      if (o.type === 'star' && this._isCore) {
        renderBlackHoleField(ctx, sx, sy, d * VOID_FRAC, this._elapsed);
        // the black hole is a selectable destination (the galaxy-exit core), so
        // give it a targeting silhouette at the event horizon — the nav reticle +
        // route beam then show when it is the transit target, like any other body.
        if (o.id === targetId) this._targetSil = { x: sx, y: sy, r: d * VOID_FRAC };
      } else {
        const res = renderBody(this._bodySpec(o, lightAngle, d));
        if (res && res.canvas) {
          ctx.drawImage(res.canvas, Math.round(sx - d / 2), Math.round(sy - d / 2), d, d);
          // the target's true silhouette radius on screen: surfaceR scaled by the
          // sprite's draw scale (d / N). Lets the reticle hug the actual edge.
          if (o.id === targetId && res.N) {
            this._targetSil = { x: sx, y: sy, r: (res.surfaceR * d) / res.N };
          }
        }
      }
    }

    // The target can be panned off-screen, where it is culled from drawList above and the
    // silhouette never captures -- recompute it here so the nav route beam keeps pointing at it.
    // Approx radius (half the draw size); the exact silhouette only matters on-screen, where the
    // loop already set it (this runs only when _targetSil is still null, i.e. the target is off).
    if (!this._targetSil && targetId != null) {
      const tgt = this._objs.find((o) => o.id === targetId);
      if (tgt) {
        const [tx, ty] = this._project(tgt.worldX, tgt.worldY);
        const td = Math.max(2, this._bodyWorldRadius(tgt) * cam.zoom * CAM.BODY_PX);
        this._targetSil = { x: tx, y: ty, r: td / 2 };
      }
    }

    // ── nav target: an amber ring around the selected body + a dashed amber
    // path the ship is following, shown from selection until arrival. ──
    this._drawNavTarget(ctx);

    // ── the vessel: z-buffered render at the projected pose. Its yaw is its
    // world heading (nose-forward along travel); no view-rotation term. ──
    if (!opts.skipVessel) this._drawVessel(ctx, W, H);
  }

  // Snapshot for the warp transition: the system rendered WITHOUT the vessel
  // (the warp owns its own ship) at W x H, plus the real background-star + body
  // screen positions so the warp's streaks come from this field and mask off the
  // bodies. Rendered at the warp's size so positions align with the transition.
  warpContext(W, H) {
    if (!this._wcBuf || this._wcBuf.width !== W || this._wcBuf.height !== H) {
      this._wcBuf = document.createElement('canvas');
      this._wcBuf.width = W;
      this._wcBuf.height = H;
    }
    const bctx = this._wcBuf.getContext('2d');
    bctx.imageSmoothingEnabled = false;
    const sw = this.W;
    const sh = this.H;
    const stars = [];
    this.render(bctx, W, H, this._game, { skipVessel: true, collectStars: stars });
    const cam = this._cam;
    const bodies = [];
    for (const o of this._objs || []) {
      if (o.type !== 'star' && o.type !== 'planet') continue;
      const [bx, by] = this._project(o.worldX, o.worldY);
      const base = Math.max(2, this._bodyWorldRadius(o) * cam.zoom * CAM.BODY_PX);
      bodies.push({ x: bx, y: by, r: base * (o.type === 'star' ? 1.8 : 1.3) });
    }
    // the ship's screen pose at the warp's render size, so the warp can ease the
    // ship from where it actually is instead of snapping it to the launch anchor.
    let shipStart = null;
    if (this._pose) {
      const [psx, psy] = this._project(this._pose.x, this._pose.y);
      shipStart = {
        x: psx,
        y: psy,
        heading: this._heading != null ? this._heading : this._pose.heading,
      };
    }
    this.W = sw;
    this.H = sh;
    return { backdrop: this._wcBuf, stars, bodies, shipStart };
  }

  // Land context for the descent transition (vessel → surface): the parked vessel
  // frame WITH the ship (the mothership stays; the morpher pod departs), the ship's
  // screen pose (the pod's launch origin), and the orbited body's screen position
  // (the pod's aim). Mirrors warpContext's save/render/project/restore shape.
  landContext(W, H) {
    if (!this._lcBuf || this._lcBuf.width !== W || this._lcBuf.height !== H) {
      this._lcBuf = document.createElement('canvas');
      this._lcBuf.width = W;
      this._lcBuf.height = H;
    }
    const bctx = this._lcBuf.getContext('2d');
    bctx.imageSmoothingEnabled = false;
    const sw = this.W;
    const sh = this.H;
    this.render(bctx, W, H, this._game);
    let shipStart = null;
    if (this._pose) {
      const [psx, psy] = this._project(this._pose.x, this._pose.y);
      shipStart = {
        x: psx,
        y: psy,
        heading: this._heading != null ? this._heading : this._pose.heading,
      };
    }
    let target = null;
    const tr = this._transit;
    const bid = tr && tr.mode === 'orbit' ? tr.bodyId : null;
    const o = bid != null ? (this._objs || []).find((b) => b.id === bid) : null;
    if (o) {
      const [bx, by] = this._project(o.worldX, o.worldY);
      const r = Math.max(3, this._bodyWorldRadius(o) * this._cam.zoom * CAM.BODY_PX);
      target = { x: bx, y: by, r };
    }
    this.W = sw;
    this.H = sh;
    return { backdrop: this._lcBuf, shipStart, target };
  }

  // Two distinct elements while traveling (mode 'transit'), cleared on arrival:
  //   1) a SILHOUETTE-LOCKED targeting reticle that hugs the target's actual
  //      edge — arc brackets with gaps + a fine outline + cardinal ticks, slowly
  //      rotating so it reads as an active lock, not a static circle.
  //   2) a separate NAV ROUTE: a directional flowing dashed beam from the ship,
  //      its own element (bright leading head, soft tail), not tethered to ring.
  _drawNavTarget(ctx) {
    const tr = this._transit;
    if (!tr || tr.mode !== 'transit' || !tr.toId) return;
    const pose = this._pose;
    const sil = this._targetSil; // captured during the body draw (exact edge)
    if (!pose || !sil) return;
    const t = this._elapsed;

    const [sx, sy] = this._project(pose.x, pose.y);
    const tx = sil.x;
    const ty = sil.y;

    // ════ 1. SILHOUETTE-LOCKED RETICLE ════
    // sits a hair outside the surface so the planet reads through it.
    const r = sil.r + 3;
    ctx.save();
    ctx.translate(tx, ty);

    // a) fine continuous outline tracing the silhouette — faint, the "lock seal"
    ctx.strokeStyle = `rgba(${AMBER}, 0.28)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // b) four bright arc brackets with clear gaps, slowly rotating (active lock)
    const spin = t * 0.35; // slow clockwise drift
    const arc = Math.PI / 2 - 0.95; // each bracket spans ~90° minus a wide gap
    ctx.strokeStyle = `rgba(${AMBER}, 0.95)`;
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 4; k++) {
      const a0 = spin + (k * Math.PI) / 2 + 0.475;
      ctx.beginPath();
      ctx.arc(0, 0, r, a0, a0 + arc);
      ctx.stroke();
    }

    // c) cardinal ticks just outside the brackets (counter-rotating a touch),
    //    short radial dashes that punctuate the lock
    ctx.strokeStyle = `rgba(${AMBER_HOT}, 0.8)`;
    ctx.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      const a = -spin * 0.6 + (k * Math.PI) / 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(ca * (r + 3), sa * (r + 3));
      ctx.lineTo(ca * (r + 7), sa * (r + 7));
      ctx.stroke();
    }
    ctx.restore();

    // ════ 2. NAV ROUTE (its own element) ════
    // a directional flowing beam from ship → just short of the reticle. Energy
    // flows toward the target: a moving dash with a bright leading head.
    const dx = tx - sx;
    const dy = ty - sy;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    // trim both ends: leave the ship a touch, stop outside the reticle
    const startGap = 10;
    const endGap = r + 8;
    const x0 = sx + ux * startGap;
    const y0 = sy + uy * startGap;
    const routeLen = Math.max(0, dist - startGap - endGap);
    if (routeLen > 4) {
      const x1 = x0 + ux * routeLen;
      const y1 = y0 + uy * routeLen;
      ctx.save();
      // soft base line — the route's "ghost"
      ctx.strokeStyle = `rgba(${AMBER}, 0.16)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      // flowing dashes traveling toward the target
      ctx.strokeStyle = `rgba(${AMBER}, 0.85)`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 9]);
      ctx.lineDashOffset = -(t * 34) % 12; // flow toward target
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      // bright leading head: a small chevron at the route's destination end,
      // pointing the way in
      ctx.setLineDash([]);
      const hx = x1;
      const hy = y1;
      const wing = 4;
      // perpendicular
      const px = -uy;
      const py = ux;
      ctx.strokeStyle = `rgba(${AMBER_HOT}, 0.95)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(hx - ux * wing + px * wing, hy - uy * wing + py * wing);
      ctx.lineTo(hx, hy);
      ctx.lineTo(hx - ux * wing - px * wing, hy - uy * wing - py * wing);
      ctx.stroke();
      ctx.restore();
    }
  }

  _bodySpec(obj, lightAngle, drawPx) {
    const spec = {
      type: obj.type,
      seed: hashStr(`${this._seed >>> 0}|${obj.id || obj.type}`),
      rotation: this._bodyRot.get(obj.id) || 0,
    };
    spec.time = (spec.rotation || 0) * 30;
    if (lightAngle != null) spec.lightAngle = lightAngle;
    if (drawPx) spec.drawPx = drawPx; // on-screen diameter → matched render resolution (neutron star)
    if (obj.type === 'planet') spec.planetType = obj.planetType;
    if (obj.type === 'star') spec.classId = obj.class;
    return spec;
  }

  _strokeOrbit(ctx, cx, cy, radius) {
    // an ellipse in screen space: sample the world circle through _project so
    // it picks up the pitch + view rotation exactly like the bodies do
    ctx.beginPath();
    const STEPS = 64;
    for (let i = 0; i <= STEPS; i++) {
      const a = (i / STEPS) * Math.PI * 2;
      const [sx, sy] = this._project(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }

  _drawStars(ctx, W, H, collect) {
    // a cheap stable field, seeded by the system (parallax-free; the camera
    // pans little). Re-derived each frame — no allocation churn beyond locals.
    let s = (this._seed ^ 0x9e3779b9) >>> 0;
    const rnd = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const hole = this._hole;
    for (let i = 0; i < 160; i++) {
      let sx = rnd() * W,
        sy = rnd() * H;
      const b = 40 + rnd() * 130;
      const big = rnd() < 0.15 ? 2 : 1;
      if (hole) {
        const p = lensBackgroundPoint(hole.cx, hole.cy, hole.voidR, sx, sy);
        sx = p[0];
        sy = p[1];
      }
      ctx.fillStyle = `rgb(${b | 0},${b | 0},${(b * 1.1) | 0})`;
      ctx.fillRect(sx | 0, sy | 0, big, 1);
      if (collect) collect.push({ x: sx, y: sy, b: b / 190 });
    }
  }

  // the vessel render needs its own pixel buffer + z-buffer (vessel.js
  // rasterizes into one). Build lazily, resize with the view.
  _ensureVesselBuf(W, H) {
    if (!this._vbuf || this._vbuf.width !== W || this._vbuf.height !== H) {
      this._vbuf = document.createElement('canvas');
      this._vbuf.width = W;
      this._vbuf.height = H;
      this._vbctx = this._vbuf.getContext('2d');
      this._vbctx.imageSmoothingEnabled = false;
      this._vid = this._vbctx.createImageData(W, H);
      this._vzbuf = new Float32Array(W * H);
    }
  }

  _drawVessel(ctx, W, H) {
    const pose = this._pose;
    if (!pose) return;
    this._ensureVesselBuf(W, H);
    // clear the vessel buffer's pixels + depth
    this._vid.data.fill(0);
    this._vzbuf.fill(0);

    const [sx, sy] = this._project(pose.x, pose.y);
    // the vessel sits at a fixed comfortable on-screen scale (it's the player
    // object, not a body whose size scales with zoom); a faint zoom influence
    // keeps it feeling connected to the view.
    const vesselScale = 0.17 * (0.85 + 0.15 * (this._cam.zoom / this._cam.fit));
    // HEADING: turn the MODEL about its vertical so the nose (+Y) points along
    // travel. pose.heading is atan2(dy,dx) (0 = +X), the nose is +Y (+90°), so
    // the model turn is heading − π/2. (Done via headingRad, NOT camera yawRad —
    // faking heading with the camera yaw smears the hull and faced it backwards,
    // thruster-first.) Uses the EASED heading so orbit insertion turns smoothly.
    const headingRad = (this._heading != null ? this._heading : pose.heading) - Math.PI / 2;

    renderVesselInto(
      {
        bctx: this._vbctx,
        id: this._vid,
        zbuf: this._vzbuf,
        BW: W,
        BH: H,
      },
      {
        yawRad: 0, // fixed top-down turntable; heading turns the model, not the camera
        headingRad,
        pitchRad: 0.26, // a gentle 3/4 tilt
        scale: vesselScale,
        sunAngleDeg: this._cam.sunDeg,
        cx: sx,
        cy: sy,
      },
      this._elapsed,
      this._burn,
    );
    ctx.drawImage(this._vbuf, 0, 0);
  }

  // ── input: wheel/pinch = zoom (clamped band; zoom-out past fit → galaxy).
  // Drag does nothing (view rotation removed). No thrust, no free flight —
  // the vessel is driven only by selection. ──
  pointerDown(id, x, y) {
    this._pointers.set(id, { x, y });
    if (this._pointers.size === 2) {
      // a second finger starts a pinch — end the pan/tap in progress
      this._pinchDist = this._twoFingerDist();
      this._drag = null;
      return;
    }
    this._drag = { x, y, moved: 0, downX: x, downY: y };
    this._lastPt = { x, y };
  }

  pointerMove(id, x, y) {
    if (this._pointers.has(id)) this._pointers.set(id, { x, y });
    if (this._pointers.size === 2) {
      // PINCH-ZOOM (out): scale the camera zoom by the change in finger spacing.
      const d = this._twoFingerDist();
      if (this._pinchDist > 0 && d > 0) this._applyZoom(d / this._pinchDist);
      this._pinchDist = d;
      return;
    }
    this._lastPt = { x, y };
    if (!this._drag) return;
    const dx = (x - this._drag.x) * this._dpr;
    const dy = (y - this._drag.y) * this._dpr;
    this._drag.moved += Math.abs(dx) + Math.abs(dy);
    // a real drag-scroll hands camera control to the user: drop the returned-body lock so the pan
    // below sticks (a tap barely moves, so the lock survives a tap and its select handles release).
    if (this._drag.moved >= 8) {
      this._camFollowId = null;
      this._followReleased = true; // a real drag breaks the traversal follow for this trip
    }
    // DRAG-TO-SCROLL: move the camera by the drag (screen delta → world delta).
    // Dragging right pulls the view right (camera moves left), like grabbing the
    // map. Clamped to the system's outer-orbit extent so it can't scroll into
    // empty space. (A tap barely moves, so pointerUp's moved<8 still selects.)
    const cam = this._cam;
    if (cam && cam.zoom > 0) {
      cam.panX -= dx / cam.zoom;
      cam.panY -= dy / (cam.zoom * CAM.PITCH);
      const lim = this._panLimit();
      cam.panX = Math.max(-lim, Math.min(lim, cam.panX));
      cam.panY = Math.max(-lim, Math.min(lim, cam.panY));
    }
    this._drag.x = x;
    this._drag.y = y;
  }

  // Distance between the two active pointers (px), for pinch-zoom.
  _twoFingerDist() {
    const pts = [...this._pointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  // Pinch-zoom-OUT: scale cam.zoom about the screen centre (the framed point stays put),
  // clamped so the framed default is the zoom-IN cap and CAM.ZOOM_OUT is the pull-back floor.
  _applyZoom(factor) {
    const cam = this._cam;
    if (!cam || !cam.fit) return;
    const zMax = cam.fit * CAM.START_ZOOM; // the framed default — no zooming in past it
    const zMin = zMax * CAM.ZOOM_OUT;
    cam.zoom = Math.max(zMin, Math.min(zMax, cam.zoom * factor));
    const lim = this._panLimit();
    cam.panX = Math.max(-lim, Math.min(lim, cam.panX));
    cam.panY = Math.max(-lim, Math.min(lim, cam.panY));
  }

  // pan clamp: the star can be dragged to roughly the system's outer-orbit
  // radius from centre, so the outermost ring stays reachable but the system
  // never scrolls fully out of view.
  _panLimit() {
    const ps = this._sys && this._sys.planets;
    const outer = ps && ps.length > 0 ? ps[ps.length - 1].orbitRadius : 800;
    return outer * CAM.PAN_LIMIT;
  }

  pointerUp(id) {
    this._pointers.delete(id);
    if (this._pointers.size < 2) this._pinchDist = 0;
    if (this._pointers.size === 1) {
      // one finger remains after a pinch: resume panning from it (moved high → not a tap)
      const [, p] = [...this._pointers.entries()][0];
      this._drag = { x: p.x, y: p.y, moved: 999, downX: p.x, downY: p.y };
      this._lastPt = { x: p.x, y: p.y };
      return;
    }
    const drag = this._drag;
    this._drag = null;
    if (!drag) return;
    // a tap (negligible movement) selects the nearest body → auto-navigate.
    // The runtime's pointerUp carries NO coords, so use the last known point
    // (which equals the down point for a tap).
    if (drag.moved < 8) {
      const pt = this._lastPt || { x: drag.downX, y: drag.downY };
      const hit = this._bodyAtScreen(pt.x, pt.y);
      if (hit) {
        this._camFollowId = null; // selecting a new destination ends the returned-body focus
        this._followReleased = false; // ...and re-engages the traversal follow for the new trip
        this._transit = selectTarget(
          this._transit,
          hit.id,
          (bid) => this._bodyPos(bid),
          this._elapsed,
          TRANSIT_TUNING,
          this._sys.center.id, // the star — the one body transits route around
        );
      }
    }
  }

  wheel(deltaY) {
    // Desktop parity for the pinch-zoom-out: scroll down zooms out, scroll up eases back
    // toward the framed default (the zoom-in cap). WARP leaves the system; the galaxy is
    // reached from the map, not by zooming out here.
    this._applyZoom(deltaY > 0 ? 0.9 : 1.1);
  }

  // nearest selectable body to a CLIENT-px tap (scaled to buffer space)
  _bodyAtScreen(cx, cy) {
    const cam = this._cam;
    const bx = cx * this._dpr,
      by = cy * this._dpr;
    let best = null,
      bestD = 1e9;
    for (const o of this._objs || []) {
      if (o.type === 'asteroid') continue;
      const [sx, sy] = this._project(o.worldX, o.worldY);
      // hit radius matches the drawn cosmetic size (fixed pixels), with a floor
      // so small bodies stay tappable.
      const r = Math.max(16, this._bodyWorldRadius(o) * cam.zoom * CAM.BODY_PX);
      const d = Math.hypot(sx - bx, sy - by);
      if (d < r && d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  // ── DOM controls: WARP (leave the system → galaxy map, the gate's old role)
  // + a status label (orbiting <body> / → <body>) + EMBARK (descend to a body). ──
  _buildControls() {
    // The persistent cockpit HUD now provides the in-game UI — the visor (status),
    // LAND (contextual), and MAP/WARP (the bar). The old DOM status/buttons +
    // layout tuner sliders are retained as DEV-ONLY tools, behind ?dev.
    const dev = typeof window !== 'undefined' && window.location.search.includes('dev');
    if (!dev) {
      this._controls = null;
      return;
    }
    const wrap = document.createElement('div');
    wrap.id = 'vessel-controls';
    const style = document.createElement('style');
    style.textContent = `
      #vessel-controls{position:absolute;left:0;right:0;bottom:max(20px,env(safe-area-inset-bottom));top:0;z-index:6;pointer-events:none;}
      #vessel-status{position:absolute;top:max(16px,env(safe-area-inset-top));left:0;right:0;text-align:center;font:600 13px monospace;letter-spacing:1px;color:#bfe0ff;text-shadow:0 1px 3px #000;}
      #vessel-warp{position:absolute;right:16px;bottom:max(20px,env(safe-area-inset-bottom));font:700 14px monospace;letter-spacing:1px;padding:12px 24px;min-height:46px;border-radius:8px;pointer-events:auto;background:#3a1d63ee;color:#e9dfff;border:1px solid #6e4aa5;}
      #vessel-land{position:absolute;right:140px;bottom:max(20px,env(safe-area-inset-bottom));font:700 14px monospace;letter-spacing:1px;padding:12px 24px;min-height:46px;border-radius:8px;pointer-events:auto;background:#15402aee;color:#dfffe9;border:1px solid #4aa56e;}
      #vessel-land:active{background:#1d5638ee;}
      #vessel-warp:active{background:#4a2580ee;}
      #vessel-debug{position:absolute;left:10px;top:max(40px,calc(env(safe-area-inset-top) + 28px));width:200px;background:#0c1018e0;border:1px solid #2a3550;border-radius:8px;padding:9px 10px;pointer-events:auto;font:600 11px monospace;color:#cfe0ff;}
      #vessel-debug .row{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:5px 0;}
      #vessel-debug label{flex:0 0 auto;color:#9ab4d8;}
      #vessel-debug input[type=range]{flex:1 1 auto;min-width:0;}
      #vessel-debug .val{flex:0 0 34px;text-align:right;color:#e9dfff;}
      #vessel-debug .sys{display:flex;align-items:center;justify-content:space-between;gap:6px;border-bottom:1px solid #223;padding-bottom:6px;margin-bottom:4px;}
      #vessel-debug button{font:700 12px monospace;background:#1c2740;color:#cfe0ff;border:1px solid #34466e;border-radius:5px;min-width:30px;min-height:26px;padding:2px 8px;}
      #vessel-debug button:active{background:#26345a;}
      #vessel-debug .seed{color:#bfe0ff;font-size:10px;}`;
    wrap.appendChild(style);

    const status = document.createElement('div');
    status.id = 'vessel-status';
    wrap.appendChild(status);
    this._status = status;

    const warp = document.createElement('button');
    warp.id = 'vessel-warp';
    warp.textContent = 'WARP ⇲';
    warp.addEventListener('click', (e) => {
      e.stopPropagation();
      // leave the system: back to the map tier, carrying our location so we
      // arrive in the galaxy we launched from. Reuses the generic galaxy-expand.
      this.requestTransition({
        to: 'map',
        location: this._location || undefined,
        effect: 'warp',
      });
    });
    wrap.appendChild(warp);

    // EMBARK: descend to the surface (or, for a gas giant, into its atmosphere) of the
    // body we're orbiting. Only shown when parked at a landable body (see
    // _landableBodyId + _refreshStatus). Carries the body in game.location (systemSeed
    // is already there; we add bodyId) so SurfaceScene rebuilds that body's biome terrain.
    // TAKE OFF returns here.
    const land = document.createElement('button');
    land.id = 'vessel-land';
    land.textContent = 'EMBARK ⇲';
    land.style.display = 'none';
    land.addEventListener('click', (e) => {
      e.stopPropagation();
      const bodyId = this._landableBodyId();
      if (bodyId == null) return;
      this.requestTransition({
        to: 'surface',
        location: { ...(this._location || {}), bodyId },
        effect: 'descent',
      });
    });
    wrap.appendChild(land);
    this._land = land;

    // ── DEBUG PANEL: system switcher + body-size + orbit-band tuners ──
    const dbg = document.createElement('div');
    dbg.id = 'vessel-debug';
    const baseSeed = this._seed >>> 0;
    dbg.innerHTML = `
      <div class="sys">
        <button data-act="prev">‹</button>
        <span class="seed">SYS <span id="vdbg-seed">${baseSeed.toString(16)}</span></span>
        <button data-act="rand">⟳</button>
        <button data-act="next">›</button>
      </div>
      <div class="row"><label>PLANETS</label>
        <input type="range" id="vdbg-size" min="0.25" max="30" step="0.05" value="${this._sizeMul}">
        <span class="val" id="vdbg-size-v">${this._sizeMul.toFixed(2)}</span></div>
      <div class="row"><label>STAR</label>
        <input type="range" id="vdbg-star" min="0.25" max="20" step="0.05" value="${this._starMul}">
        <span class="val" id="vdbg-star-v">${this._starMul.toFixed(2)}</span></div>
      <div class="row"><label>ORBIT</label>
        <input type="range" id="vdbg-orbit" min="0.3" max="60" step="0.05" value="${this._orbitMul}">
        <span class="val" id="vdbg-orbit-v">${this._orbitMul.toFixed(2)}</span></div>
      <div class="row"><label>INNER</label>
        <input type="range" id="vdbg-inner" min="0.3" max="30" step="0.05" value="${this._innerMul}">
        <span class="val" id="vdbg-inner-v">${this._innerMul.toFixed(2)}</span></div>
      <div class="row"><label>MOONS</label>
        <input type="range" id="vdbg-moon" min="0.3" max="30" step="0.05" value="${this._moonMul}">
        <span class="val" id="vdbg-moon-v">${this._moonMul.toFixed(2)}</span></div>
      <div class="row"><label>ST.ORBIT</label>
        <input type="range" id="vdbg-station" min="0.3" max="40" step="0.05" value="${this._stationMul}">
        <span class="val" id="vdbg-station-v">${this._stationMul.toFixed(2)}</span></div>
      <div class="row"><label>ST.SIZE</label>
        <input type="range" id="vdbg-station-size" min="0.25" max="30" step="0.05" value="${this._stationSizeMul}">
        <span class="val" id="vdbg-station-size-v">${this._stationSizeMul.toFixed(2)}</span></div>`;
    wrap.appendChild(dbg);
    const stop = (e) => e.stopPropagation();
    dbg.addEventListener('pointerdown', stop);
    dbg.addEventListener('click', stop);
    const seedLbl = dbg.querySelector('#vdbg-seed');
    const switchSeed = (s) => {
      this._seedOverride = s >>> 0;
      this._seed = s >>> 0;
      seedLbl.textContent = (s >>> 0).toString(16);
      this._rebuild();
    };
    dbg.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        stop(e);
        const act = btn.getAttribute('data-act');
        if (act === 'prev') switchSeed((this._seed - 1) >>> 0);
        else if (act === 'next') switchSeed((this._seed + 1) >>> 0);
        else if (act === 'rand') switchSeed((Math.random() * 0xffffffff) >>> 0);
      });
    });
    const sizeIn = /** @type {HTMLInputElement} */ (dbg.querySelector('#vdbg-size')),
      sizeV = dbg.querySelector('#vdbg-size-v');
    sizeIn.addEventListener('input', (e) => {
      stop(e);
      this._sizeMul = parseFloat(sizeIn.value);
      sizeV.textContent = this._sizeMul.toFixed(2);
    });
    const starIn = /** @type {HTMLInputElement} */ (dbg.querySelector('#vdbg-star')),
      starV = dbg.querySelector('#vdbg-star-v');
    starIn.addEventListener('input', (e) => {
      stop(e);
      this._starMul = parseFloat(starIn.value);
      starV.textContent = this._starMul.toFixed(2);
    });
    const orbitIn = /** @type {HTMLInputElement} */ (dbg.querySelector('#vdbg-orbit')),
      orbitV = dbg.querySelector('#vdbg-orbit-v');
    orbitIn.addEventListener('input', (e) => {
      stop(e);
      this._orbitMul = parseFloat(orbitIn.value);
      orbitV.textContent = this._orbitMul.toFixed(2);
      this._rebuild({ refit: false }); // orbit band: rebuild but keep zoom so the change shows
    });
    const innerIn = /** @type {HTMLInputElement} */ (dbg.querySelector('#vdbg-inner')),
      innerV = dbg.querySelector('#vdbg-inner-v');
    innerIn.addEventListener('input', (e) => {
      stop(e);
      this._innerMul = parseFloat(innerIn.value);
      innerV.textContent = this._innerMul.toFixed(2);
      this._rebuild({ refit: false });
    });
    const moonIn = /** @type {HTMLInputElement} */ (dbg.querySelector('#vdbg-moon')),
      moonV = dbg.querySelector('#vdbg-moon-v');
    moonIn.addEventListener('input', (e) => {
      stop(e);
      this._moonMul = parseFloat(moonIn.value);
      moonV.textContent = this._moonMul.toFixed(2);
      this._rebuild({ refit: false });
    });
    const stationIn = /** @type {HTMLInputElement} */ (dbg.querySelector('#vdbg-station')),
      stationV = dbg.querySelector('#vdbg-station-v');
    stationIn.addEventListener('input', (e) => {
      stop(e);
      this._stationMul = parseFloat(stationIn.value);
      stationV.textContent = this._stationMul.toFixed(2);
      this._rebuild({ refit: false });
    });
    const stSizeIn = /** @type {HTMLInputElement} */ (dbg.querySelector('#vdbg-station-size')),
      stSizeV = dbg.querySelector('#vdbg-station-size-v');
    stSizeIn.addEventListener('input', (e) => {
      stop(e);
      this._stationSizeMul = parseFloat(stSizeIn.value);
      stSizeV.textContent = this._stationSizeMul.toFixed(2);
      // draw-size only (read live in _bodyWorldRadius) — no rebuild needed.
    });

    document.body.appendChild(wrap);
    this._controls = wrap;
  }

  // ── persistent cockpit HUD hooks: the runtime draws the prototype HUD (bar +
  // visor + destination popup) on top of this scene (src/ui/cockpitHudController) ──
  hudState() {
    this._syncStationDock(); // release the dock if the orbit was left
    const tr = this._transit;
    const nameOf = (id) => {
      const o = (this._objs || []).find((b) => b.id === id);
      return o ? (o.name || o.type).toUpperCase() : '';
    };
    const starId = this._sys && this._sys.center ? this._sys.center.id : null;
    // visor = the occupied SYSTEM (central-star designation); no faction data
    // in-game, so sub is null (icon + name only, as the prototype's galaxy scale).
    const systemName = starId ? nameOf(starId) : '';
    // center medallion = the contextual action (CENTER_BY_CONTEXT): orbiting the
    // star → WARP, orbiting a landable body → LAND, otherwise → MENU.
    let context = 'other';
    if (tr && tr.mode === 'orbit') {
      if (tr.bodyId === starId) context = 'orbit_star';
      else if (this._dockableBodyId() != null) context = 'orbit_station';
      else if (this._landableBodyId() != null) context = 'orbit_planet';
    }
    // destination popup shows the body being navigated to while in transit
    const dest =
      tr && tr.mode === 'transit'
        ? { open: true, name: nameOf(tr.toId), distance: '' }
        : { open: false };
    // the docked station, if any: the HUD opens its panel from this, the same way
    // it drives the descend panel from scene state rather than owning the state
    const station = this._station != null ? { open: true, id: this._station } : { open: false };
    return {
      level: 'system',
      context,
      name: systemName,
      sub: null,
      active: '',
      dest,
      station,
      // tap the top bar to pull the occupied system's schematic down (always
      // available in-system; seed may legitimately be 0, hence the flag).
      descend: {
        open: this._descend,
        seed: (this._seed || 0) >>> 0,
        available: true,
        isCore: this._isCore,
      },
    };
  }

  hudAction(id) {
    const tr = this._transit;
    const starId = this._sys && this._sys.center ? this._sys.center.id : null;
    if (id === 'visor') {
      // tap the top bar to pull down / retract the occupied system's schematic
      this._descend = !this._descend;
      return;
    }
    if (id === 'bay:menu') {
      // the center medallion's contextual action (mirrors CENTER_BY_CONTEXT)
      if (tr && tr.mode === 'orbit' && tr.bodyId === starId) {
        // WARP — jump out to the galaxy map
        this.requestTransition({
          to: 'map',
          location: this._location || undefined,
          effect: 'warp',
        });
      } else if (this._dockableBodyId() != null) {
        // DOCK — a station opens as a PANEL in place. No requestTransition: there
        // is no scene to go to, which is the whole point of the arc's decision.
        this._station = this._station ? null : this._dockableBodyId();
      } else {
        // LAND — descend to the orbited body's surface
        const bodyId = this._landableBodyId();
        if (bodyId != null) {
          this.requestTransition({
            to: 'surface',
            location: { ...(this._location || {}), bodyId },
            effect: 'descent',
          });
        }
      }
    } else if (id === 'bay:map') {
      this.requestTransition({ to: 'map', location: this._location || undefined, effect: 'warp' });
    }
    // bay:cargo / bay:ship / bay:log — inert until the panels land
  }

  // The body the ship can LAND on right now: only when parked in orbit (not
  // mid-transit) AND the body resolves to a surface biome (the same map
  // SurfaceScene uses — planet types + moon; never the star/station/asteroid).
  // Returns the body id, or null if landing isn't available.
  // A station is DOCKABLE, not landable: no surface, no descent, no biome. It has
  // no planetType, so _landableBodyId() correctly returns null for it and the
  // context fell through to MENU. Docking opens the station as a PANEL in place
  // (see [[Station Arc]]) rather than transitioning to a scene.
  /** Docking is released the moment the orbit is. */
  _syncStationDock() {
    if (this._station != null && this._dockableBodyId() !== this._station) this._station = null;
  }

  _dockableBodyId() {
    const tr = this._transit;
    if (!tr || tr.mode !== 'orbit' || tr.bodyId == null) return null;
    const o = (this._objs || []).find((b) => b.id === tr.bodyId);
    return o && o.type === 'station' ? tr.bodyId : null;
  }

  _landableBodyId() {
    const tr = this._transit;
    if (!tr || tr.mode !== 'orbit' || tr.bodyId == null) return null;
    const o = (this._objs || []).find((b) => b.id === tr.bodyId);
    if (!o) return null;
    const key = o.type === 'moon' ? 'moon' : o.planetType;
    return key && CELESTIAL_TO_BIOME[key] ? tr.bodyId : null;
  }

  _refreshStatus() {
    if (!this._status || !this._transit) return;
    const idName = (id) => {
      const o = (this._objs || []).find((b) => b.id === id);
      return o ? o.name || o.type : '';
    };
    if (this._transit.mode === 'orbit') {
      this._status.textContent = `ORBITING ${idName(this._transit.bodyId)}`.toUpperCase();
    } else {
      this._status.textContent = `→ ${idName(this._transit.toId)}`.toUpperCase();
    }
    // EMBARK shows only when parked at a body that resolves to a surface/atmosphere.
    if (this._land) {
      this._land.style.display = this._landableBodyId() != null ? '' : 'none';
    }
  }
}

// keep the orbitRadius export reachable for callers/tests that import from the
// scene module surface (the transit core owns the math).
export { orbitRadius };
