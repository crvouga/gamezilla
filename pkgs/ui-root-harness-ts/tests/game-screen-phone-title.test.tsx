import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GameScreen } from '@pkgs/ui-root-client-ts/game-screen';
import { screen } from '@solidjs/testing-library';
import { mustQuery, renderUi } from './render';

// regression: phone-game-title-repeated
// regression: phone-game-title-missing
test('a phone game in play shows its title with its facts, at a compact size', () => {
  renderUi(() => (
    <GameScreen screenId="chess" title="Chess" facts={<span>Unrated</span>}>
      <p class="text">{'board'}</p>
    </GameScreen>
  ));
  expect(screen.getByRole('heading', { level: 1, name: 'Chess' })).toBeTruthy();
  const title = mustQuery('[data-component="GameHeadingTitle"]');
  expect(title.contains(screen.getByRole('heading', { level: 1 }))).toBe(true);
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../ui-root-client-ts/src/game-screen/game-screen.module.css'
    ),
    'utf8'
  );
  const narrow = css.slice(
    css.indexOf('@container game-column (max-width: 879px)')
  );
  expect(narrow).toMatch(
    /^@container game-column \(max-width: 879px\)\s*\{\s*\.headingTitle h1\s*\{[^}]*font-size: var\(--ui-font-size-xl\)/
  );
  expect(narrow).not.toContain('clip:');
});
