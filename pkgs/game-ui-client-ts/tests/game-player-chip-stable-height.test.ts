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

// regression: player-chip-grows-when-a-badge-appears
test("a player chip's facts line is a badge tall with or without a badge", () => {
  const badge = /min-height: (var\(--ui-space-[a-z0-9]+\));/.exec(
    rule(read('pkgs/ui-root-client-ts/skin.css'), '.badge')
  )?.[1];
  expect(badge).toBeDefined();
  expect(
    rule(
      read(
        'pkgs/game-ui-client-ts/src/game-player-rail/game-player-rail.module.css'
      ),
      '.chipFacts'
    )
  ).toContain(`min-height: ${badge ?? ''};`);
});

// regression: player-chip-grows-when-a-badge-appears
test('three or more chips beside a wide board keep one facts line, no sliver of the next', () => {
  const sheet = read(
    'pkgs/game-ui-client-ts/src/game-player-rail/game-player-rail.module.css'
  );
  const wide = sheet.slice(
    sheet.lastIndexOf('@container game-column (min-width: 880px)')
  );
  const selector = '.playerRail:has(> :nth-child(3)) .chipFacts {';
  const body = wide.slice(wide.indexOf(selector) + selector.length);
  expect(wide.indexOf(selector)).toBeGreaterThan(0);
  const facts = body.slice(0, body.indexOf('}'));
  expect(facts).toContain('height: var(--ui-space-xl);');
  expect(facts).toContain('row-gap: var(--ui-space-xl);');
  expect(facts).toContain('overflow: hidden;');
});
