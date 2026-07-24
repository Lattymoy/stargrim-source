// ─────────────────────────────────────────────────────────────
// Cockpit bay icons — one authored pixel grid for the persistent amber HUD.
//
// The side bays are visual symbols, not text labels. Every icon is authored on
// the same 14×10 grid so it renders at exactly 14×10 px on the mobile profile
// and 28×20 px on the desktop profile. Canvas fillRects keep the result crisp;
// no image assets, smoothing, font glyphs, or off-theme colours are involved.
//
// Readability rule: each silhouette must communicate its function before its
// style. FACTIONS uses opposing banners, CARGO is a strapped shipping crate,
// SHIP is a top-down vessel, and DISCOVERIES is a magnifier scanning an anomaly.
//
// Bay IDs are interaction contracts. Visual names and behavior never share a
// string again: CARGO / SHIP remain live, while FACTIONS / DISCOVERIES are
// intentionally deferred and swallow their taps without dispatching a scene
// action. This module is the one source used by the live HUD and its prototypes.
// ─────────────────────────────────────────────────────────────

export const COCKPIT_ICON_W = 14;
export const COCKPIT_ICON_H = 10;

const ICON_PIXELS = Object.freeze({
  // Two faction standards facing a shared central crest. The long outer poles
  // make this read as banners rather than crew figures or a generic hierarchy.
  factions: Object.freeze([
    '#####....#####',
    '#++#......#++#',
    '###........###',
    '##..........##',
    '#....####....#',
    '#...##++##...#',
    '#....####....#',
    '#.....##.....#',
    '#.....##.....#',
    '#.....##.....#',
  ]),

  // Front-facing reinforced cargo crate: lid, side straps, centre latch, base,
  // and feet. The silhouette stays rectangular and materially heavy.
  cargo: Object.freeze([
    '..##########..',
    '.##++++++++##.',
    '##+##++++##+##',
    '##+##+##+##+##',
    '##+##+##+##+##',
    '##+##++++##+##',
    '##+########+##',
    '##++++++++++##',
    '.############.',
    '..##......##..',
  ]),

  // Top-down ship: pointed nose, cockpit, swept wings, central spine and two
  // separated engine exhausts. This avoids reading as a badge or abstract crest.
  ship: Object.freeze([
    '......##......',
    '.....####.....',
    '....######....',
    '...###++###...',
    '..####++####..',
    '#####.##.#####',
    '..###.##.###..',
    '...########...',
    '....##..##....',
    '...##....##...',
  ]),

  // Magnifying lens over a marked anomaly, with an external discovery sparkle.
  // The diagonal handle is the immediate functional cue missing from the old scan orb.
  discoveries: Object.freeze([
    '..######......',
    '.##++++##..#..',
    '##++##++#.###.',
    '##++##++##.#..',
    '##++++++##....',
    '.##++++##.....',
    '..######......',
    '.....##.......',
    '......##......',
    '.......##.....',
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
