import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const repo = join(import.meta.dir, '../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');

function rule(sheet: string, selector: string): string {
  const start = sheet.search(new RegExp(`^\\s*\\${selector} \\{`, 'm'));
  return start < 0
    ? ''
    : (sheet.slice(start).split('{')[1]?.split('}')[0] ?? '');
}

const SHEET =
  'pkgs/game-ui-client-ts/src/game-player-rail/game-player-rail.module.css';

// regression: player-chip-grows-when-a-badge-appears
test('a player chip leaves room for its name and one line of facts, badge or none', () => {
  const sheet = read(SHEET);
  expect(/\.playerRail \.chipFrame \{([^}]*)\}/.exec(sheet)?.[1]).toContain(
    'min-height: 3.5rem;'
  );
  const badge = /min-height: (var\(--ui-space-[a-z0-9]+\));/.exec(
    rule(read('pkgs/ui-root-client-ts/skin.css'), '.badge')
  )?.[1];
  expect(badge).toBeDefined();
  expect(rule(sheet, '.chipFacts')).toContain(`height: ${badge ?? ''};`);
});

// regression: player-chip-grows-when-a-badge-appears
test("a chip's facts keep one line, no sliver of the next", () => {
  const facts = rule(read(SHEET), '.chipFacts');
  expect(facts).toContain('flex-wrap: wrap;');
  expect(facts).toContain('row-gap: var(--ui-space-xl);');
  expect(facts).toContain('overflow: hidden;');
});
