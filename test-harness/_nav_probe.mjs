import { bakeComposite } from '../src/dungeon/composite.js';
import { layoutFromSeed } from '../src/dungeon/cavernLayout.js';
import { buildDungeonNav } from '../src/dungeon/dungeonNav.js';
const lay = layoutFromSeed(42326501);
const comp = bakeComposite(lay.instances, lay.connectors, 0, false);
const chf = buildDungeonNav(comp, { x: 0, y: 0 });
console.log('chf keys:', Object.keys(chf).join(','));
console.log('mesh?', chf.mesh ? Object.keys(chf.mesh).join(',') : 'no mesh');
if (chf.mesh) {
  console.log('verts type:', Array.isArray(chf.mesh.verts), 'len', chf.mesh.verts.length);
  console.log('polys len:', chf.mesh.polys ? chf.mesh.polys.length : 'none');
  console.log('sample vert:', JSON.stringify(chf.mesh.verts[0]));
  console.log('sample poly:', JSON.stringify(chf.mesh.polys[0]));
}
console.log('---');
console.log('nreg:', chf.nreg, 'contours:', chf.contours ? chf.contours.length : 'none');
if (chf.contours) {
  let holes=0, nonholes=0, totalVerts=0;
  for (const c of chf.contours) { if(c.hole) holes++; else { nonholes++; totalVerts += (c.verts?c.verts.length:0); } }
  console.log('contours: holes', holes, 'non-holes', nonholes, 'nonhole verts', totalVerts);
}
