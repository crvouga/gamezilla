import { expect, test } from 'bun:test';
import { appearanceColor } from '@pkgs/chess-board-root-harness-ts/annotation-appearance';
import { defaultBoardTheme } from '@pkgs/chess-board-root-shared-ts/board-theme';

// regression: annotation-reader-retired-palette
// regression: annotation-reader-table-palette
test.each([
  ['#3ddba4', 'green'],
  ['#ff6b6b', 'red'],
  ['#4db8ff', 'blue'],
])('the rendered annotation color %s is recognized as %s', (paint, name) => {
  expect(appearanceColor(paint)).toBe(name);
});

test('the public board theme preserves the named annotation appearances', () => {
  const theme = defaultBoardTheme();
  expect(appearanceColor(theme.arrows.primary)).toBe('green');
  expect(appearanceColor(theme.arrows.danger)).toBe('red');
  expect(appearanceColor(theme.arrows.secondary)).toBe('blue');
  expect(appearanceColor('#00ff00')).toBe('bright green');
  expect(appearanceColor('#123456')).toBe('unrecognized: #123456');
});
