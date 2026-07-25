// ── CREW PORTRAITS ───────────────────────────────────────────────────────────
// The portraits are BAKED AMBER PNGs -- 69 of them, in public/portrait-amber/,
// produced by test-harness/bake-amber-portrait.py. They are authored art, not
// something to generate: prototypes/ship-panel.html has been drawing the strip
// from them all along, and this module is the game finally doing the same.
//
// WHAT I GOT WRONG TWICE BEFORE (2026-07-24, Mac: "we have portraits for
// this"). First I rendered portraits through crew-rig.mjs -- the
// character-select screen's renderer, full-colour, and the only crew-rig
// import left in src. Then I rebuilt them through buildFigure in CRT amber,
// which at least matched the panel but was still a generated figure standing
// in for art that already existed. The [[Station Arc]] retro records a PRIOR
// session making this exact mistake -- "there are no baked portraits" -- from
// trusting a code comment ("portraits aren't authored yet") instead of the
// directory. I trusted the same stale comment and repeated it.
//
// KEYED BY CALLSIGN, the prototype's own rule: the same person always shows
// the same face, and the pool works at any size. The loader is runtime rather
// than import.meta.glob because hangar-panel.test.mjs imports this module's
// consumers in plain Node, where a Vite glob transform would throw.
const POOL = { urls: [], imgs: [], tried: false };

const BASES = ['./portrait-amber', '/portrait-amber', '../public/portrait-amber'];

/** kick the pool load once; slots fall back to the silhouette until it lands */
export function loadCrewPortraits() {
  if (POOL.tried || typeof window === 'undefined') return;
  POOL.tried = true;
  (async () => {
    for (const base of BASES) {
      try {
        const r = await fetch(base + '/index.json');
        if (!r.ok) continue;
        const files = (await r.json()).files || [];
        if (!files.length) continue;
        POOL.urls = files.map((f) => base + '/' + f);
        POOL.urls.forEach((u, i) => {
          const im = new Image();
          im.onload = () => {
            POOL.imgs[i] = im;
          };
          im.src = u;
        });
        return;
      } catch {
        /* try the next base */
      }
    }
  })();
}

/** the prototype's stable pick: same key, same face, any pool size */
function poolPick(key) {
  if (!POOL.urls.length) return null;
  let h = 2166136261;
  const s = String(key);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return POOL.imgs[(h >>> 0) % POOL.urls.length] || null;
}

/**
 * The portrait for a crew member or starfarer.
 * @param {object|string} sf anything carrying a stable id/callsign/seed, or the key itself
 * @returns {HTMLImageElement|null} null until the pool lands, which every
 *   caller already handles by drawing the placeholder silhouette
 */
export function crewPortrait(sf) {
  if (!sf) return null;
  loadCrewPortraits();
  // THE IDENTITY KEY IS THE STARFARER ID (2026-07-25, Mac). Crew ARE starfarers
  // now -- syncCrewToRoster stamps sfId on every record and sets callsign from
  // sf.name -- so the id is the one key that is stable across a rename, a
  // reseat, and a save. It is also the key the STATION resolves to when it
  // passes a starfarer record, so the same person shows the SAME face in both
  // menus. Callsign is kept only as the fallback for a record with no
  // starfarer behind it, which still wants a stable face of its own.
  const key =
    typeof sf === 'string' || typeof sf === 'number'
      ? sf
      : sf.sfId != null
        ? sf.sfId
        : sf.id != null
          ? sf.id
          : sf.callsign != null
            ? sf.callsign
            : sf.seed != null
              ? sf.seed
              : null;
  return key == null ? null : poolPick(key);
}

/** drop the pool (a new game, or a roster wipe) */
export function clearCrewPortraits() {
  POOL.urls = [];
  POOL.imgs = [];
  POOL.tried = false;
}
