import { bakeComposite } from '../src/dungeon/composite.js';
import { layoutFromSeed } from '../src/dungeon/cavernLayout.js';
import { buildDungeonNav } from '../src/dungeon/dungeonNav.js';
const comp = bakeComposite(layoutFromSeed(1).instances, layoutFromSeed(1).connectors, -20, false);
buildDungeonNav(comp, { x: 0, y: 0 });
const t=globalThis.__maxTies||[];
const withTies=t.filter(x=>x>1).length;
console.log(`merges: ${t.length}, passes where max was tied (>1 pair at max): ${withTies} (${(100*withTies/t.length).toFixed(1)}%)`);
console.log(`max ties seen in one pass: ${Math.max(...t)}`);
