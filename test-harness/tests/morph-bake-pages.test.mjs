import { planMorphAtlas } from '../../src/morph/morphBake.js';
import { OMNI_PAGE_LIMIT, validateOmniPlan } from '../../src/render/omniSpriteBake.js';

let pass = 0;
let fail = 0;
function ok(name, value) {
  if (value) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}`);
  }
}

const plan = planMorphAtlas(96, 84);
const page = plan.pages[0];
ok('the current morph fits one bounded texture page', plan.pages.length === 1);
ok(
  'the current page dimensions match the actual 35-row atlas',
  page.width === 768 && page.height === 2940 && page.height <= OMNI_PAGE_LIMIT,
);
ok('the 4096-high budget has thirteen 84px rows remaining', plan.rowsPerPage - plan.rows.length === 13);
ok('the paged morph plan passes the shared validator', validateOmniPlan(plan).length === 0);

console.log(`morph-bake-pages: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
