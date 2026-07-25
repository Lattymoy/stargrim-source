// THE CODEX (Codex Arc S1, Mac). Three sections in one drop-down -- TUTORIALS
// and DISCOVERIES deferred, MATERIALS live -- with the currency and every
// resource listed, and a DOUBLE tap opening the full entry including where the
// thing is found.
//
// The entries DERIVE from the tables the simulation runs on, so the codex
// cannot drift into telling the player something the game does not do. These
// legs assert exactly that: change the world's tables and the codex follows.
import {
  codexEntry,
  codexMaterialIds,
  foundOn,
  refinableFrom,
} from '../../src/inventory/codexEntries.js';
import { CodexPanelController } from '../../src/ui/codexPanelController.js';
import { CODEX_SECTIONS } from '../../src/ui/codexPanel.js';
import { MATERIAL_BY_TYPE, DEPOSIT_BAND } from '../../src/inventory/materials.js';
import { REFINE_TOP_TIER, REFINE_RATIO } from '../../src/grade/ladder.js';
import { createGameState } from '../../src/game/gameState.js';
import { addStack } from '../../src/inventory/stacks.js';
import { isDeferredCockpitBay } from '../../src/ui/cockpitBayIcons.js';
import { harness } from '../lib/harness.mjs';

const t = harness('codex-materials');
const ok = t.ok;

ok('three sections: MATERIALS built, the other two openly deferred', () => {
  const ids = CODEX_SECTIONS.map((s) => s.id);
  const mat = CODEX_SECTIONS.find((s) => s.id === 'MATERIALS');
  const def = CODEX_SECTIONS.filter((s) => s.deferred).map((s) => s.id);
  return (
    ids.join(',') === 'TUTORIALS,MATERIALS,DISCOVERIES' &&
    mat.deferred === false &&
    def.join(',') === 'TUTORIALS,DISCOVERIES'
  );
});

ok('the list is the currency, the cores, and every raw + refined material', () => {
  const ids = codexMaterialIds();
  return (
    ids[0] === 'glint' &&
    ids[1] === 'warpcore' &&
    ids.includes('mat2') &&
    ids.includes('mint50') &&
    ids.includes('mat2r') &&
    ids.includes('mint50r') &&
    ids.length === 12
  );
});

ok('WHERE TO FIND IT names the EXACT bodies the world table yields', () => {
  // The first version of this leg only checked the line was non-empty, and a
  // hardcoded "FOUND ON: everywhere" passed it green (audit k's named
  // pattern). It now asserts the derived labels are the ones printed.
  return Object.values(MATERIAL_BY_TYPE).every((mat) => {
    const line = codexEntry(mat).lines.find((l) => l.startsWith('FOUND ON:')) || '';
    const want = foundOn(mat);
    return (
      want.length > 0 &&
      want.every((label) => line.includes(label)) &&
      // and nothing it does NOT yield
      !line.includes('everywhere')
    );
  });
});

ok('the deposit band and the refining gate come from the live tables', () => {
  const e = codexEntry('mint50');
  const band = DEPOSIT_BAND.mint50;
  const need = refinableFrom('mint50');
  return (
    e.lines.some((l) => l.includes(band[0] + '-' + band[1])) &&
    e.lines.some((l) => l.includes(need + '-GRADE WORKSHOP')) &&
    REFINE_TOP_TIER[need] >= 5
  );
});

ok('a refined entry names its source and its ratio by workshop grade', () => {
  const e = codexEntry('dex38r');
  return (
    e.lines.some((l) => l.includes('Dex-38')) &&
    e.lines.some((l) => l.includes('S+ ' + REFINE_RATIO['S+'] + ':1'))
  );
});

ok('the currency and the cores say what they are FOR', () => {
  const g = codexEntry('glint');
  const c = codexEntry('warpcore');
  return (
    g.lines.some((l) => l.includes('GALLEY')) && c.lines.some((l) => l.includes('REACTOR'))
  );
});

ok('an unknown id yields nothing rather than an invented entry', () => {
  return codexEntry('not_a_thing') === null;
});

// ── the panel ──
const rig = () => {
  const g = createGameState(1);
  addStack(g.ship.cargo, 'mat2', 12);
  const c = new CodexPanelController(g);
  c.openPanel();
  return { g, c };
};

ok('the accordion opens one section and closes the rest', () => {
  const { c } = rig();
  const first = c.open;
  c.expand('TUTORIALS');
  const second = c.open;
  c.expand('TUTORIALS'); // tapping the open one collapses it
  return first === 'MATERIALS' && second === 'TUTORIALS' && c.open === null;
});

ok('DOUBLE tap opens an entry; a single tap does not', () => {
  const { c } = rig();
  c._rects = { headers: [], rows: [{ id: 'mat2', x: 0, y: 0, w: 50, h: 20 }] };
  c.pointerDown(5, 5);
  const afterOne = c.entry;
  c.pointerDown(5, 5);
  return afterOne === null && !!c.entry && c.entry.id === 'mat2';
});

ok('two taps FAR APART are not a double', () => {
  const { c } = rig();
  c._rects = { headers: [], rows: [{ id: 'mat2', x: 0, y: 0, w: 50, h: 20 }] };
  c.pointerDown(5, 5);
  c._t += 5;
  c.pointerDown(5, 5);
  return c.entry === null;
});

ok('any tap dismisses an open entry rather than trapping the player', () => {
  const { c } = rig();
  c.openEntry('mat2');
  c._rects = { headers: [], rows: [] };
  c.pointerDown(999, 999);
  return c.entry === null;
});

ok('changing section clears the open entry', () => {
  const { c } = rig();
  c.openEntry('mat2');
  c.expand('DISCOVERIES');
  return c.entry === null;
});

ok('CODEX is no longer a deferred bay', () => {
  return isDeferredCockpitBay('CODEX') === false && isDeferredCockpitBay('DOSSIER') === true;
});

t.done();
