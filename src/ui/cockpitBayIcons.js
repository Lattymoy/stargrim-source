// ─────────────────────────────────────────────────────────────
// Cockpit bay icons — one authored pixel grid for the persistent amber HUD.
//
// The side bays are visual symbols, not text labels. Every icon is authored on
// the same 14×10 grid so it renders at exactly 14×10 px on the mobile profile
// and 28×20 px on the desktop profile. Canvas fillRects keep the result crisp;
// no image assets, smoothing, font glyphs, or off-theme colours are involved.
//
// Readability rule: each silhouette must communicate its function before its
// style. FACTIONS is two swallowtail standards, CARGO a carved heavy crate,
// SHIP a slim top-down dart, and DISCOVERIES a compass rose. Third pass
// 2026-07-23: detail lives as RECESS (dim inside bright), never as texture.
//
// Bay IDs are interaction contracts. Visual names and behavior never share a
// string again: CARGO / SHIP remain live, while FACTIONS / DISCOVERIES are
// intentionally deferred and swallow their taps without dispatching a scene
// action. This module is the one source used by the live HUD and its prototypes.
// ─────────────────────────────────────────────────────────────

export const COCKPIT_ICON_W = 14;
export const COCKPIT_ICON_H = 10;

const ICON_PIXELS = Object.freeze({
  // Two swallowtail standards, full height, facing across a clear field. The
  // notch is what says BANNER; the empty centre is deliberate calm.
  factions: Object.freeze([
    '.##........##.',
    '####......####',
    '#++#......#++#',
    '#++#......#++#',
    '#++#......#++#',
    '#++#......#++#',
    '####......####',
    '#..#......#..#',
    '#..#......#..#',
    '#..#......#..#',
  ]),

  // A heavy crate: solid silhouette, two recessed straps, one recessed lid
  // seam, feet. Detail is CARVED (dim lines in a bright mass), not drawn on
  // top -- the old checkerboard read as noise at 14px.
  cargo: Object.freeze([
    '..##########..',
    '.############.',
    '.###+####+###.',
    '.###+####+###.',
    '.#++++++++++#.',
    '.###+####+###.',
    '.###+####+###.',
    '.###+####+###.',
    '.############.',
    '..##......##..',
  ]),

  // A slim dart: recessed canopy, swept wings joining a full-width plane, side
  // pods, twin exhausts. Slimmer nose than the old arrowhead so it reads
  // VESSEL, not badge.
  ship: Object.freeze([
    '......##......',
    '.....####.....',
    '.....#++#.....',
    '....######....',
    '.#...####...#.',
    '.##..####..##.',
    '.############.',
    '..##.####.##..',
    '....##..##....',
    '....#....#....',
  ]),

  // A compass rose: bright cardinal points, recessed core column. Discovery as
  // NAVIGATION -- distinct from the ship dart, and calmer than the magnifier.
  discoveries: Object.freeze([
    '......##......',
    '.....#++#.....',
    '....#.++.#....',
    '...#..++..#...',
    '..#...++...#..',
    '.####++++####.',
    '..#...++...#..',
    '...#..++..#...',
    '.....#++#.....',
    '......##......',
  ]),
});

function bay(id, icon, deferred) {
  return Object.freeze({ id, icon, deferred: !!deferred });
}

export const COCKPIT_BAYS = Object.freeze({
  FACTIONS: bay('FACTIONS', 'factions', true),
  CARGO: bay('CARGO', 'cargo', false),
  SHIP: bay('SHIP', 'ship', false),
  DISCOVERIES: bay('DISCOVERIES', 'discoveries', true),
});

export const COCKPIT_LAYOUT = Object.freeze({
  left: Object.freeze([COCKPIT_BAYS.FACTIONS, COCKPIT_BAYS.CARGO]),
  center: 'MENU',
  right: Object.freeze([COCKPIT_BAYS.SHIP, COCKPIT_BAYS.DISCOVERIES]),
});

export function isDeferredCockpitBay(id) {
  const key = String(id || '').toUpperCase();
  return !!(COCKPIT_BAYS[key] && COCKPIT_BAYS[key].deferred);
}

/**
 * Draw one bay icon as integer canvas pixels.
 *
 * `maxW` / `maxH` describe the available bay footprint. The chosen unit is an
 * integer, so the 14×10 source grid can never blur or land on half pixels.
 * `primary` is the bright silhouette; `detail` is the lower-intensity amber
 * material line used inside the icon.
 */
export function drawCockpitBayIcon(ctx, icon, cx, cy, maxW, maxH, primary, detail) {
  const rows = ICON_PIXELS[icon];
  if (!rows) return null;

  const unit = Math.max(1, Math.floor(Math.min(maxW / COCKPIT_ICON_W, maxH / COCKPIT_ICON_H)));
  const w = COCKPIT_ICON_W * unit;
  const h = COCKPIT_ICON_H * unit;
  const x0 = Math.round(cx - w / 2);
  const y0 = Math.round(cy - h / 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < COCKPIT_ICON_H; y++) {
    const row = rows[y];
    for (let x = 0; x < COCKPIT_ICON_W; x++) {
      const px = row[x];
      if (px === '.') continue;
      ctx.fillStyle = px === '+' ? detail : primary;
      ctx.fillRect(x0 + x * unit, y0 + y * unit, unit, unit);
    }
  }
  ctx.restore();

  return { x: x0, y: y0, w, h, unit };
}
