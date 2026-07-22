import { bakeComposite } from '../src/dungeon/composite.js';
import { layoutFromSeed } from '../src/dungeon/cavernLayout.js';
import { buildDungeonNav } from '../src/dungeon/dungeonNav.js';
const lay = layoutFromSeed(1);
const comp = bakeComposite(lay.instances, lay.connectors, -20, false);
buildDungeonNav(comp, { x: lay.instances[0].x, y: lay.instances[0].y });
console.log('OLD @200:', JSON.stringify(globalThis.__navStats()));
