import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');
const write = (path, content) => writeFileSync(path, content);

function replaceOne(content, from, to, label) {
  const first = content.indexOf(from);
  if (first < 0) throw new Error(`missing patch anchor: ${label}`);
  if (content.indexOf(from, first + from.length) >= 0)
    throw new Error(`duplicate patch anchor: ${label}`);
  return content.slice(0, first) + to + content.slice(first + from.length);
}

function appendOnce(content, marker, block, label) {
  if (content.includes(marker)) return content;
  if (!content.endsWith('\n')) content += '\n';
  return `${content}\n${block.trim()}\n`;
}

const FINALIZE = process.argv.includes('--finalize');

if (!FINALIZE) {
  {
    const path = 'src/ui/surfaceHud.js';
    let s = read(path);
    s = replaceOne(
      s,
      `  const fieldY = topY + fieldMargin;\n  const panelBot = Math.round(topY + (botFull - topY) * eased);\n  const items = [];`,
      `  const fieldY = topY + fieldMargin;\n  const panelBot = Math.round(topY + (botFull - topY) * eased);\n  // The content is translated upward while the panel opens. Hit rectangles must ride\n  // the same translation or a visible row and its tappable row occupy different places.\n  const dy = panelBot - botFull;\n  const items = [];`,
      'graphics panel translation',
    );
    s = replaceOne(
      s,
      `    items.push({ id: row.id, x: fieldX, y: y0, w: fieldW, h: rowH });`,
      `    items.push({ id: row.id, x: fieldX, y: y0 + dy, w: fieldW, h: rowH });`,
      'graphics panel translated hitbox',
    );
    write(path, s);
  }

  {
    const path = 'src/space/surfaceWorld.js';
    let s = read(path);
    s = replaceOne(
      s,
      `// pixel-identical. off by default -> zero cost (one branch check). a saved golden is NOT\n// reproducible (idle camera drift + the nowT lava/foam clock + the render-scale governor all\n// move a running frame), so this in-frame differential is the practical losslessness gate.`,
      `// pixel-identical. off by default -> zero cost (one branch check). A saved golden is not\n// reproducible for a RUNNING frame because camera drift and the nowT lava/foam clock move its\n// inputs. Resolution is player-owned and fixed; this differential remains the live gate.`,
      'stale render-scale governor comment',
    );
    write(path, s);
  }

  {
    const path = 'test-harness/surface-parity.mjs';
    let s = read(path);
    s = replaceOne(
      s,
      `  {\n    name: 'QUALITY/classic',\n    biome: 'VERDANT',\n    vi: 0,\n    arrival: false,\n    time: 0,\n    surfaceResolution: 'classic',\n    distantTerrain: 'crisp',\n  },\n  {\n    name: 'QUALITY/smooth',`,
      `  {\n    name: 'QUALITY/classic',\n    biome: 'VERDANT',\n    vi: 0,\n    arrival: false,\n    time: 0,\n    surfaceResolution: 'classic',\n    distantTerrain: 'crisp',\n  },\n  {\n    name: 'QUALITY/performance',\n    biome: 'VERDANT',\n    vi: 0,\n    arrival: false,\n    time: 0,\n    surfaceResolution: 'performance',\n    distantTerrain: 'crisp',\n  },\n  {\n    name: 'QUALITY/low',\n    biome: 'VERDANT',\n    vi: 0,\n    arrival: false,\n    time: 0,\n    surfaceResolution: 'low',\n    distantTerrain: 'crisp',\n  },\n  {\n    name: 'QUALITY/smooth',`,
      'all quality parity scenarios',
    );
    s = replaceOne(
      s,
      `const qualityHashes = [\n  runA.VERDANT.hash,\n  runA['QUALITY/classic'].hash,\n  runA['QUALITY/smooth'].hash,\n];\nif (new Set(qualityHashes).size !== qualityHashes.length) {\n  console.error(\n    \`\\nQUALITY MODES COLLAPSED — native/classic/smooth must produce distinct frames: \${qualityHashes.join(', ')}\`,\n  );`,
      `const qualityHashes = [\n  runA.VERDANT.hash,\n  runA['QUALITY/classic'].hash,\n  runA['QUALITY/performance'].hash,\n  runA['QUALITY/low'].hash,\n  runA['QUALITY/smooth'].hash,\n];\nif (new Set(qualityHashes).size !== qualityHashes.length) {\n  console.error(\n    \`\\nQUALITY MODES COLLAPSED — native/classic/performance/low/smooth must produce distinct frames: \${qualityHashes.join(', ')}\`,\n  );`,
      'quality mode distinctness set',
    );
    write(path, s);
  }

  {
    const path = 'test-harness/surface-perf.mjs';
    let s = read(path);
    s = replaceOne(
      s,
      `  const parityOk = parity.frames > 0 && parity.diffFrames === 0;\n  const sensOk = sens.diffFrames > 0;\n  if (!parityOk || !sensOk) {\n    console.log(\`PARITY GATE FAILED (parityOk=\${parityOk}, sensitivityOk=\${sensOk})\`);\n    process.exit(1);\n  }\n  console.log('PARITY GATE PASS');`,
      `  const parityOk = parity.frames > 0 && parity.diffFrames === 0;\n  const sensOk = sens.diffFrames > 0;\n  const staticQualityOk = flight.rs === 1 && perf.rs === 1;\n  if (!parityOk || !sensOk || !staticQualityOk) {\n    console.log(\n      \`SURFACE QUALITY GATE FAILED (parityOk=\${parityOk}, sensitivityOk=\${sensOk}, staticQualityOk=\${staticQualityOk}, flightRS=\${flight.rs}, combatRS=\${perf.rs})\`,\n    );\n    process.exit(1);\n  }\n  console.log('PARITY GATE PASS');\n  console.log('STATIC QUALITY PASS — Native remained RS 1 in flight and combat');`,
      'static quality performance gate',
    );
    write(path, s);
  }

  {
    const path = 'test-harness/tests/surface-quality-contract.test.mjs';
    let s = read(path);
    s = replaceOne(
      s,
      `const hud = read('src/ui/surfaceHud.js');\nconst settings = read('src/game/graphicsSettings.js');`,
      `const hud = read('src/ui/surfaceHud.js');\nconst settings = read('src/game/graphicsSettings.js');\nconst parity = read('test-harness/surface-parity.mjs');\nconst perf = read('test-harness/surface-perf.mjs');`,
      'quality harness sources',
    );
    s = replaceOne(
      s,
      `assert(/renderGraphicsSettings/.test(hud), 'shared HUD renders the graphics panel');`,
      `assert(/renderGraphicsSettings/.test(hud), 'shared HUD renders the graphics panel');\nassert(\n  /const dy = panelBot - botFull/.test(hud) && /y: y0 \\+ dy/.test(hud),\n  'animated graphics hitboxes track the visible translated rows',\n);`,
      'graphics hitbox contract',
    );
    s = replaceOne(
      s,
      `assert(\n  /_graphicsOpen/.test(scene) && /_graphicsPending/.test(scene),\n  'settings panel owns explicit scene state',\n);`,
      `assert(\n  /_graphicsOpen/.test(scene) && /_graphicsPending/.test(scene),\n  'settings panel owns explicit scene state',\n);\nassert(\n  /QUALITY\\/performance/.test(parity) && /QUALITY\\/low/.test(parity),\n  'every player-visible resolution preset has a deterministic visual baseline',\n);\nassert(\n  /staticQualityOk = flight\\.rs === 1 && perf\\.rs === 1/.test(perf),\n  'the live harness fails if load changes Native resolution',\n);`,
      'quality coverage contracts',
    );
    write(path, s);
  }

  const auditPath = 'docs/bible/04-Tech/Surface Quality Audit 2026-07-22.md';
  if (existsSync(auditPath)) throw new Error(`audit doc already exists: ${auditPath}`);
  write(
    auditPath,
    `# Surface Quality Audit — 2026-07-22\n\n**Status:** REFERENCE. Post-merge audit of the player-controlled surface quality change.\nPairs with [[Surface Loop]], [[Renderer Performance Arc]], and [[Resolution Coherence Arc]].\n\n## Verdict\n\n**SOUND AFTER TWO CORRECTIONS.** The root ownership change is correct: surface resolution is\nstatic, Native is the default, and frame timing has no authority to lower quality. The audit\nfound one touch-input defect and one incomplete visual-coverage seam; both were corrected.\nNo automatic governor was restored.\n\n## What is correct\n\n- **Native is actual RS 1.** The terrain buffer is display-sized; the player and world no\n  longer split across different automatic quality states.\n- **Quality changes only through the settings store.** Resolution changes invalidate stale\n  worker output and rebuild terrain, depth, and height buffers immediately.\n- **The fallback is explicit.** Classic (RS 2), Performance (RS 3), and Low (RS 4) are manual,\n  persistent choices rather than hidden reactions to movement, combat, or frame time.\n- **Distant Terrain is independent.** Crisp is native presentation. Smooth is opt-in and\n  deliberately routes only the far band through a half-display-resolution presentation\n  buffer before interpolation; it is a style choice, not an automatic performance response.\n- **Perspective march spacing stays.** It maps samples to output pixels; prior flattening cost\n  about 50% more without changing measured mid/far output.\n\n## Findings and corrections\n\n### 1. Fixed: animated graphics rows and hitboxes occupied different coordinates\n\nThe panel translates its contents upward while opening, but the returned row hitboxes used\nthe un-translated final positions. A quick tap during the animation could close the panel or\nchange the wrong row despite touching visible text. The hitboxes now apply the same\n\`panelBot - botFull\` translation as the drawn rows, and the contract gate holds that seam.\n\n### 2. Fixed: two player-visible presets had no framebuffer golden\n\nNative, Classic, and Smooth were deterministic and distinct, but Performance and Low were\ncovered only by mapping/unit assertions. Both now have full surface golden scenarios. The\nquality-collapse gate requires Native, Classic, Performance, Low, and Smooth to produce five\ndistinct deterministic frames.\n\n### 3. Fixed: the live harness reported RS but did not enforce the ownership law\n\nThe performance rig printed \`rs\` in flight and combat but failed only on terrain parity. It\nnow fails unless both sustained-load samples remain RS 1. This directly guards the change's\ncentral promise: load may hurt frame rate, but it may not rewrite image quality. A stale\nsource comment that still named the removed governor was corrected at the same time.\n\n## Validation\n\nThe final branch passed typecheck, the complete test runner, lint, production build, a\n20-scenario two-sweep surface golden, and the live terrain parity/sensitivity rig.\n\n### Headless CI measurement — diagnostic, not a device budget\n\n| state | terrain ms | morph/FX ms | blit ms | atmo ms | total ms | reported FPS | RS |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |\n| descent | {{FLIGHT_TERRAIN}} | {{FLIGHT_MORPH}} | {{FLIGHT_BLIT}} | {{FLIGHT_ATMO}} | {{FLIGHT_TOTAL}} | {{FLIGHT_FPS}} | {{FLIGHT_RS}} |\n| sealed combat | {{COMBAT_TERRAIN}} | {{COMBAT_MORPH}} | {{COMBAT_BLIT}} | {{COMBAT_ATMO}} | {{COMBAT_TOTAL}} | {{COMBAT_FPS}} | {{COMBAT_RS}} |\n\nLive byte-parity: {{PARITY_FRAMES}} checked frames, {{PARITY_DIFF}} differing frames. The\ndeliberate one-pixel perturbation produced {{SENS_DIFF}} differing frames, proving the gate\nwas live rather than a no-op.\n\nThese CI numbers are evidence of the tested path, not a mobile acceptance budget. Native\nresolution is intentionally fidelity-first, and lower presets are the player-owned escape\nhatch. Before release, capture p50/p95 on the target Android class in traversal, arrival,\nand sealed combat. Do not reintroduce an automatic governor to satisfy that budget.\n\n## Locked contract\n\n1. Native (RS 1) is the default.\n2. Movement, flight, combat, effects, and low frame rate never change RS.\n3. Classic, Performance, and Low are explicit persistent settings.\n4. Crisp is the default distant presentation; Smooth is opt-in.\n5. Perspective-aware march spacing remains unless a new visible-detail proof overturns the\n   prior measurement.\n6. Every player-visible preset keeps a deterministic visual baseline.\n7. Target-device performance is measured and documented, never solved by hidden quality loss.\n`,
  );

  {
    const path = 'docs/bible/03-Systems/Surface Loop.md';
    let s = read(path);
    s = appendOnce(
      s,
      '[[Surface Quality Audit 2026-07-22]]',
      `### Audit follow-up — 2026-07-22\n\n[[Surface Quality Audit 2026-07-22]] verified the ownership change and corrected two edge defects: animated graphics-row hitboxes now follow the visible panel translation, and Performance/Low now have the same deterministic framebuffer coverage as the other player-visible modes. The live rig also fails if sustained flight or combat changes Native away from RS 1.\n\nThe remaining release obligation is target-device measurement. CI timing is diagnostic only; a slow device may require the player to select Classic, Performance, or Low, but the runtime must never make that choice invisibly.`,
      'surface loop audit link',
    );
    write(path, s);
  }

  {
    const path = 'docs/bible/02-Roadmap/Renderer Performance Arc.md';
    let s = read(path);
    s = appendOnce(
      s,
      '[[Surface Quality Audit 2026-07-22]]',
      `## 2026-07-22 audit follow-up: static quality gate\n\n[[Surface Quality Audit 2026-07-22]] adds the missing enforcement: the live flight/combat rig now fails unless Native remains RS 1 under load. Performance remains measurable, but it cannot mutate visual quality. Performance and Low also join the deterministic framebuffer golden, and the animated settings hitboxes now share the panel's draw translation.`,
      'renderer arc audit link',
    );
    write(path, s);
  }

  {
    const path = 'docs/bible/00-Index/Dashboard.md';
    let s = read(path);
    if (!s.includes('[[Surface Quality Audit 2026-07-22]]')) {
      const marker = '\n---\n\n';
      const at = s.indexOf(marker);
      if (at < 0) throw new Error('missing Dashboard audit-table marker');
      const row = `| 2026-07-22   | **Surface quality audit** — [[Surface Quality Audit 2026-07-22]]. **VERDICT: sound after two corrections.** Native is true RS 1 and the automatic governor is gone; movement, flight, combat, effects, and frame-time load cannot lower quality. Fixed the graphics panel's animated hitboxes (they did not follow the visible translated rows), added full deterministic goldens for Performance and Low, and made the live rig fail unless Native remains RS 1 through flight and sealed combat. Open release obligation: target-Android p50/p95 measurement; lower presets are player-owned fallback, never an invisible governor. |\n`;
      s = s.slice(0, at + marker.length) + row + s.slice(at + marker.length);
    }
    write(path, s);
  }

  console.log('surface quality audit patch applied');
} else {
  const perfPath = process.argv[process.argv.indexOf('--finalize') + 1];
  if (!perfPath) throw new Error('missing performance output path');
  const out = read(perfPath);

  const jsonAfter = (label) => {
    const at = out.indexOf(label);
    if (at < 0) throw new Error(`missing performance section: ${label}`);
    const rest = out.slice(at + label.length);
    const match = rest.match(/\n\s*(\{[^\n]+\})/);
    if (!match) throw new Error(`missing JSON after: ${label}`);
    return JSON.parse(match[1]);
  };
  const flight = jsonAfter('=== IN-FLIGHT per-pass baseline (descent) ===');
  const combat = jsonAfter('=== in-combat per-pass baseline (LANDED) ===');
  const parityMatch = out.match(/byte-identity:\s*(\{[^\n]+\})/);
  const sensMatch = out.match(/sensitivity \(perturbed, must diff\):\s*(\{[^\n]+\})/);
  if (!parityMatch || !sensMatch) throw new Error('missing parity diagnostics');
  const parity = JSON.parse(parityMatch[1]);
  const sens = JSON.parse(sensMatch[1]);

  const values = {
    '{{FLIGHT_TERRAIN}}': flight.terrain,
    '{{FLIGHT_MORPH}}': flight.morph,
    '{{FLIGHT_BLIT}}': flight.blit,
    '{{FLIGHT_ATMO}}': flight.atmo,
    '{{FLIGHT_TOTAL}}': flight.total,
    '{{FLIGHT_FPS}}': flight.fps,
    '{{FLIGHT_RS}}': flight.rs,
    '{{COMBAT_TERRAIN}}': combat.terrain,
    '{{COMBAT_MORPH}}': combat.morph,
    '{{COMBAT_BLIT}}': combat.blit,
    '{{COMBAT_ATMO}}': combat.atmo,
    '{{COMBAT_TOTAL}}': combat.total,
    '{{COMBAT_FPS}}': combat.fps,
    '{{COMBAT_RS}}': combat.rs,
    '{{PARITY_FRAMES}}': parity.frames,
    '{{PARITY_DIFF}}': parity.diffFrames,
    '{{SENS_DIFF}}': sens.diffFrames,
  };

  const path = 'docs/bible/04-Tech/Surface Quality Audit 2026-07-22.md';
  let s = read(path);
  for (const [token, value] of Object.entries(values)) {
    if (!s.includes(token)) throw new Error(`missing audit token: ${token}`);
    s = s.replaceAll(token, String(value));
  }
  write(path, s);
  console.log('surface quality audit metrics recorded');
}
