import { bakeComposite } from '../src/dungeon/composite.js';
import { layoutFromSeed } from '../src/dungeon/cavernLayout.js';
import { buildDungeonNav } from '../src/dungeon/dungeonNav.js';
const lay = layoutFromSeed(1);
const comp = bakeComposite(lay.instances, lay.connectors, -20, false);
buildDungeonNav(comp, { x: lay.instances[0].x, y: lay.instances[0].y });
const s = globalThis.__adjStats||[];
// show the biggest contour's first-pass adjacency ratio
s.sort((a,b)=>b.rp-a.rp);
for(const x of s.slice(0,3)) console.log(`contour rp=${x.rp}  adjacent pairs=${x.adj}  total pairs=${x.tot}  ratio=${(100*x.adj/x.tot).toFixed(1)}%`);
