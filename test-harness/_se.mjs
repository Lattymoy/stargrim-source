import { bakeComposite } from '../src/dungeon/composite.js';
import { layoutFromSeed } from '../src/dungeon/cavernLayout.js';
import { buildDungeonNav } from '../src/dungeon/dungeonNav.js';
const comp = bakeComposite(layoutFromSeed(1).instances, layoutFromSeed(1).connectors, -20, false);
buildDungeonNav(comp, { x: 0, y: 0 });
const s=(globalThis.__se||[]).sort((a,b)=>b.rp-a.rp);
for(const x of s.slice(0,3)) console.log(`rp=${x.rp} sharedEdgePairs=${x.sharedEdges}`);
