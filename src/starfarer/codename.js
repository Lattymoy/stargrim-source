// ─────────────────────────────────────────────────────────────
// Starfarer codename generator
//
// ONE-WORD operator codenames (a handle, not a first/last name): "Vorn",
// "Krios", "Kredos". Fully procedural — a phonotactic syllable engine, no word
// lists. Deterministic + seeded (same seed -> same codename) so a starfarer's
// handle is part of its stable identity, matching the rest of the generator
// (see ./generator.js, docs/bible/03-Systems/Starfarers.md).
//
// mixSeed is kept local (the same avalanche the starfarer/ship generators use)
// so neighbouring identity seeds diverge instead of collapsing onto one handle.
// ─────────────────────────────────────────────────────────────

import { makeRng } from '../space/rng.js';

// Avalanche-mix the seed before the LCG (a plain LCG's first output barely
// depends on the low seed bits — sequential seeds would collide otherwise).
function mixSeed(x) {
  x = (x ^ 0x5e1f) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

const pick = (arr, r) => arr[(r() * arr.length) | 0];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ── phonotactics ──
// Syllable onsets / nuclei / medials (syllable joiners) / codas. Repeated
// entries weight toward the cleaner, harder-edged sounds.
const ONSET = [
  'b',
  'd',
  'f',
  'g',
  'h',
  'k',
  'k',
  'l',
  'm',
  'n',
  'p',
  'r',
  'r',
  's',
  's',
  't',
  't',
  'v',
  'v',
  'z',
  'br',
  'dr',
  'dr',
  'fr',
  'gr',
  'kr',
  'kr',
  'pr',
  'tr',
  'tr',
  'vr',
  'bl',
  'cl',
  'fl',
  'gl',
  'sl',
  'sk',
  'sn',
  'sp',
  'st',
  'st',
  'sw',
  'sh',
  'th',
  'kh',
  'vl',
];
const NUC = ['a', 'a', 'e', 'e', 'i', 'i', 'o', 'o', 'u'];
const MED = [
  'r',
  'r',
  'r',
  'l',
  'l',
  'n',
  'n',
  's',
  's',
  'v',
  'v',
  'd',
  'd',
  'k',
  't',
  'm',
  'th',
  'rr',
  'll',
  'nn',
  'rn',
  'rk',
];
const CODA = [
  'n',
  'r',
  'l',
  'k',
  's',
  'x',
  'rn',
  'rk',
  'll',
  'ss',
  'th',
  'sk',
  'nd',
  'rd',
  'rt',
  'nt',
  'lk',
  'ne',
  'ke',
  'le',
];
const CODA_LIGHT = ['n', 'r', 'l', 'k', 's', 'rn', 'rk', '', '', ''];

// Conservative substring blocklist — keeps invented handles clean (no accidental
// profanity / slurs). Applied to the lowercased candidate.
const BANNED = [
  'fuk',
  'fuc',
  'fck',
  'fag',
  'sht',
  'shi',
  'cnt',
  'cun',
  'nig',
  'rap',
  'ass',
  'tit',
  'sex',
  'cum',
  'dik',
  'dic',
  'jiz',
  'jis',
  'kkk',
  'gay',
  'jew',
  'nazi',
  'piss',
  'damn',
  'hell',
  'anal',
  'butt',
  'fap',
  'pee',
  'poo',
  'kill',
  'die',
  'fux',
  'fuq',
  'kok',
  'koq',
  'vag',
  'dyk',
  'phu',
];

function valid(s) {
  const t = s.toLowerCase();
  if (t.length < 3 || t.length > 9) return false;
  if (/(.)\1\1/.test(t)) return false; // no triple-repeated char
  if (/[aeiou]{3,}/.test(t)) return false; // no 3+ vowels in a row
  if (/[^aeiouy]{4,}/.test(t)) return false; // no 4+ consonants in a row
  for (const b of BANNED) if (t.includes(b)) return false;
  return true;
}

function buildOnce(r) {
  let s = pick(ONSET, r) + pick(NUC, r);
  if (r() < 0.55) {
    // two syllables: medial consonant + nucleus, optional light coda
    s += pick(MED, r) + pick(NUC, r);
    if (r() < 0.5) s += pick(CODA_LIGHT, r);
  } else {
    // one syllable: needs a coda for weight
    s += pick(CODA, r);
  }
  return cap(s);
}

function build(r) {
  for (let i = 0; i < 16; i++) {
    const n = buildOnce(r);
    if (valid(n)) return n;
  }
  return 'Vorn'; // phonotactic fallback (effectively never hit)
}

/**
 * Deterministic one-word codename for a seed.
 * @param {number} seed
 * @param {object} [opts]
 * @param {Set<string>} [opts.used] - lowercased handles already taken; if the
 *        rolled handle collides, re-rolls (varying the seed) so a roster stays
 *        unique. Pass the same Set across a roster's generations.
 * @returns {string} a capitalised single-word codename
 */
export function codename(seed, opts = {}) {
  const base = (seed | 0) >>> 0 || 1;
  const used = opts.used || null;
  for (let a = 0; a < 32; a++) {
    const r = makeRng(mixSeed((base + a * 0x9e3779b1) >>> 0 || 1));
    const n = build(r);
    const key = n.toLowerCase();
    if (!used || !used.has(key)) {
      if (used) used.add(key);
      return n;
    }
  }
  // Larger roster than the local search could disambiguate (extremely unlikely):
  // accept a repeat rather than mangle the handle with a numeral.
  return build(makeRng(mixSeed(base || 1)));
}

/**
 * Generate `count` unique codenames from a base seed (convenience for rosters /
 * previews). Returns a fresh array; does not mutate any external set.
 */
export function codenameList(count, seed = 1) {
  const used = new Set();
  const out = [];
  for (let i = 0; i < count; i++) out.push(codename((seed + i * 0x9e37 + 1) | 0, { used }));
  return out;
}
