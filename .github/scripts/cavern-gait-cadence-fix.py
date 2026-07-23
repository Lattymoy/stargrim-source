from pathlib import Path


for path in [Path('src/dungeon/cavernSim.js'), Path('test-harness/tests/cavern-actor-run.test.mjs')]:
    text = path.read_text()
    count = text.count('1.55')
    if count != 1:
        raise SystemExit(f'{path}: expected one 1.55 cadence value, found {count}')
    path.write_text(text.replace('1.55', '1.65', 1))
