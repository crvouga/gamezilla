import { expect, test } from 'bun:test';
import { appearanceColor } from '@pkgs/chess-board-root-harness-ts/annotation-appearance';
import { defaultBoardTheme } from '@pkgs/chess-board-root-shared-ts/board-theme';

// regression: annotation-reader-retired-palette
// regression: annotation-reader-table-palette
test('the public board theme preserves the named annotation appearances', () => {
  const theme = defaultBoardTheme();
  expect(appearanceColor(theme.arrows.primary)).toBe('green');
  expect(appearanceColor(theme.arrows.danger)).toBe('red');
  expect(appearanceColor(theme.arrows.secondary)).toBe('blue');
  expect(appearanceColor(theme.feedback.check)).toBe('green');
  expect(appearanceColor(theme.feedback.cross)).toBe('red');
  expect(appearanceColor(theme.feedback.doubleExclam)).toBe('blue');
  expect(appearanceColor('#00ff00')).toBe('bright green');
  expect(appearanceColor('#123456')).toBe('unrecognized: #123456');
});
