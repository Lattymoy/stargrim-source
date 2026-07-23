from pathlib import Path


def replace_once(text, old, new, label):
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'{label}: expected one anchor, found {count}')
    return text.replace(old, new, 1)


presentation_path = Path('test-harness/tests/cavern-presentation.test.mjs')
presentation = presentation_path.read_text()
presentation = replace_once(
    presentation,
    '() => CAVERN_FOOT_SPEED === 48,',
    '() => CAVERN_FOOT_SPEED === 84,',
    'updated cavern presentation speed contract',
)
presentation_path.write_text(presentation)


actor_test_path = Path('test-harness/tests/cavern-actor-run.test.mjs')
actor_test = actor_test_path.read_text()
actor_test = replace_once(
    actor_test,
    "import { harness } from '../lib/harness.mjs';",
    "import { harness, stripCode } from '../lib/harness.mjs';",
    'canonical source-strip import',
)
for name, path in [
    ('playerSrc', 'src/dungeon/cavernPlayer.js'),
    ('bodiesSrc', 'src/dungeon/cavernBodies.js'),
    ('sceneSrc', 'src/dungeon/cavernScene.js'),
]:
    actor_test = replace_once(
        actor_test,
        f"const {name} = readFileSync('{path}', 'utf8');",
        f"const {name} = stripCode(readFileSync('{path}', 'utf8'));",
        f'{name} canonical source strip',
    )
actor_test_path.write_text(actor_test)


owners_path = Path('test-harness/OWNERS.md')
owners = owners_path.read_text()
owners = replace_once(
    owners,
    '| cave-transition.test.mjs | CAVERN |\n| cavern-debug.test.mjs | CAVERN |',
    '| cave-transition.test.mjs | CAVERN |\n| cavern-actor-run.test.mjs | CAVERN |\n| cavern-debug.test.mjs | CAVERN |',
    'cavern actor suite owner',
)
owners_path.write_text(owners)
