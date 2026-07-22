import { bakeComposite } from '../src/dungeon/composite.js';
import { layoutFromSeed } from '../src/dungeon/cavernLayout.js';
import { buildDungeonNav } from '../src/dungeon/dungeonNav.js';
const comp = bakeComposite(layoutFromSeed(1).instances, layoutFromSeed(1).connectors, -20, false);
buildDungeonNav(comp, { x: 0, y: 0 });
const s=(globalThis.__contourStats||[]).sort((a,b)=>b.rp0-a.rp0);
let totalMerges=0; for(const x of s) totalMerges += (x.rp0-x.rpFinal);
console.log('contours:', s.length, 'total merges:', totalMerges);
for(const x of s.slice(0,4)) console.log(`  rp0=${x.rp0} -> final=${x.rpFinal} (${x.rp0-x.rpFinal} merges)`);
