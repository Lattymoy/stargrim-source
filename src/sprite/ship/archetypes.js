// ─────────────────────────────────────────────────────────────────
// Ship archetypes — curated, named, frozen ShipSpec templates, three
// per class. These are the hand-designed reference ships the game draws
// from (as opposed to randomShipSpec). Each `spec` is a full template;
// pass it through sanitizeSpec before use. `class` matches the hull
// profile (slab=scout, spindle=fighter, wedge=hauler).
//
// Seeds are chosen so the armed ships showcase the hardpoint range:
// needle=lance, striker=trident, talon=spire, mule=bastion housing,
// warden=orbital cluster, behemoth=orbital dual.
// ─────────────────────────────────────────────────────────────────

export const SHIP_ARCHETYPES = [
  // ── Scout (slab): slim, fast, light ──
  {
    id: 'wisp',
    name: 'Wisp',
    class: 'scout',
    spec: {
      hull: { length: 24, beam: 11, profile: 'slab' },
      cockpit: { size: 2, posT: 0.62, tint: 'smoke' },
      engines: {
        count: 1,
        size: 1,
        glow: 'ionBlue',
        intensity: 0.75,
        spread: 0.5,
        style: 'single',
        shape: 'bell',
        anim: 'strobe',
      },
      wings: { span: 3, rootT: 0.4, style: 'delta', spoiler: 'swept', spoilerSlots: false },
      weapons: { style: 'none', mount: 'wing', count: 0, system: 'arm' },
      greebles: { density: 0.3, seed: 11 },
      palette: { hull: 'ivory', accent: 'ion' },
    },
  },
  {
    id: 'kestrel',
    name: 'Kestrel',
    class: 'scout',
    spec: {
      hull: { length: 28, beam: 12, profile: 'slab' },
      cockpit: { size: 2, posT: 0.66, tint: 'teal' },
      engines: {
        count: 2,
        size: 1,
        glow: 'vapor',
        intensity: 0.7,
        spread: 0.65,
        style: 'twin',
        shape: 'slot',
        anim: 'ripple',
      },
      wings: { span: 5, rootT: 0.4, style: 'delta', spoiler: 'vfin', spoilerSlots: false },
      weapons: { style: 'none', mount: 'wing', count: 0, system: 'arm' },
      greebles: { density: 0.4, seed: 23 },
      palette: { hull: 'steelGrey', accent: 'ion' },
    },
  },
  {
    id: 'needle',
    name: 'Needle',
    class: 'scout',
    spec: {
      hull: { length: 30, beam: 11, profile: 'slab' },
      cockpit: { size: 2, posT: 0.7, tint: 'smoke' },
      engines: {
        count: 1,
        size: 2,
        glow: 'fusion',
        intensity: 0.8,
        spread: 0.5,
        style: 'single',
        shape: 'ring',
        anim: 'surge',
      },
      wings: { span: 4, rootT: 0.45, style: 'straight', spoiler: 'wing', spoilerSlots: false },
      weapons: { style: 'hardpoint', mount: 'nose', count: 1, system: 'arm' },
      greebles: { density: 0.35, seed: 18 },
      palette: { hull: 'gunmetal', accent: 'toxic' },
    },
  },
  // ── Fighter (spindle): balanced, armed ──
  {
    id: 'striker',
    name: 'Striker',
    class: 'fighter',
    spec: {
      hull: { length: 30, beam: 16, profile: 'spindle' },
      cockpit: { size: 3, posT: 0.66, tint: 'teal' },
      engines: {
        count: 2,
        size: 2,
        glow: 'ionBlue',
        intensity: 0.7,
        spread: 0.7,
        style: 'twin',
        shape: 'bell',
        anim: 'pulse',
      },
      wings: { span: 6, rootT: 0.4, style: 'delta', spoiler: 'wing', spoilerSlots: true },
      weapons: { style: 'hardpoint', mount: 'wing', count: 2, system: 'arm' },
      greebles: { density: 0.45, seed: 13 },
      palette: { hull: 'gunmetal', accent: 'ion' },
    },
  },
  {
    id: 'talon',
    name: 'Talon',
    class: 'fighter',
    spec: {
      hull: { length: 28, beam: 15, profile: 'spindle' },
      cockpit: { size: 3, posT: 0.64, tint: 'amber' },
      engines: {
        count: 2,
        size: 2,
        glow: 'plasma',
        intensity: 0.85,
        spread: 0.75,
        style: 'twin',
        shape: 'slot',
        anim: 'surge',
      },
      wings: { span: 6, rootT: 0.45, style: 'forked', spoiler: 'dual', spoilerSlots: true },
      weapons: { style: 'hardpoint', mount: 'wing', count: 3, system: 'arm' },
      greebles: { density: 0.5, seed: 16 },
      palette: { hull: 'crimson', accent: 'ember' },
    },
  },
  {
    id: 'warden',
    name: 'Warden',
    class: 'fighter',
    spec: {
      hull: { length: 34, beam: 18, profile: 'spindle' },
      cockpit: { size: 3, posT: 0.68, tint: 'rose' },
      engines: {
        count: 3,
        size: 2,
        glow: 'fusion',
        intensity: 0.7,
        spread: 0.8,
        style: 'triple',
        shape: 'bell',
        anim: 'steady',
      },
      wings: { span: 7, rootT: 0.42, style: 'delta', spoiler: 'whale', spoilerSlots: true },
      weapons: { style: 'hardpoint', mount: 'hull', count: 3, system: 'orbital' },
      greebles: { density: 0.5, seed: 19 },
      palette: { hull: 'steelGrey', accent: 'magenta' },
    },
  },
  // ── Hauler (wedge): broad, heavy, industrial ──
  {
    id: 'atlas',
    name: 'Atlas',
    class: 'hauler',
    spec: {
      hull: { length: 40, beam: 22, profile: 'wedge' },
      cockpit: { size: 3, posT: 0.6, tint: 'amber' },
      engines: {
        count: 2,
        size: 3,
        glow: 'emerald',
        intensity: 0.6,
        spread: 0.8,
        style: 'twin',
        shape: 'block',
        anim: 'steady',
      },
      wings: { span: 4, rootT: 0.4, style: 'straight', spoiler: 'whale', spoilerSlots: false },
      weapons: { style: 'none', mount: 'hull', count: 0, system: 'arm' },
      greebles: { density: 0.55, seed: 41 },
      palette: { hull: 'sandTan', accent: 'bone' },
    },
  },
  {
    id: 'mule',
    name: 'Mule',
    class: 'hauler',
    spec: {
      hull: { length: 36, beam: 20, profile: 'wedge' },
      cockpit: { size: 3, posT: 0.58, tint: 'smoke' },
      engines: {
        count: 2,
        size: 3,
        glow: 'vapor',
        intensity: 0.6,
        spread: 0.75,
        style: 'twin',
        shape: 'ring',
        anim: 'steady',
      },
      wings: { span: 3, rootT: 0.4, style: 'none', spoiler: 'none', spoilerSlots: false },
      weapons: { style: 'hardpoint', mount: 'hull', count: 1, system: 'arm' },
      greebles: { density: 0.5, seed: 47 },
      palette: { hull: 'gunmetal', accent: 'ion' },
    },
  },
  {
    id: 'behemoth',
    name: 'Behemoth',
    class: 'hauler',
    spec: {
      hull: { length: 44, beam: 24, profile: 'wedge' },
      cockpit: { size: 4, posT: 0.6, tint: 'amber' },
      engines: {
        count: 3,
        size: 3,
        glow: 'inferno',
        intensity: 0.7,
        spread: 0.85,
        style: 'triple',
        shape: 'cluster',
        anim: 'surge',
      },
      wings: { span: 5, rootT: 0.4, style: 'straight', spoiler: 'dual', spoilerSlots: true },
      weapons: { style: 'hardpoint', mount: 'hull', count: 2, system: 'orbital' },
      greebles: { density: 0.6, seed: 53 },
      palette: { hull: 'voidBlack', accent: 'ember' },
    },
  },
];

/** Look up an archetype by id. */
export function getArchetype(id) {
  return SHIP_ARCHETYPES.find((a) => a.id === id) || null;
}
