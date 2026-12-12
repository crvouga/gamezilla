import { expect, test } from 'bun:test';
import { formatChessPuzzleThemeLabel } from '@libs/chess-puzzle-shared-ts/chess-puzzle-theme-label';
import { CHESS_PUZZLE_THEMES } from '@libs/chess-puzzle-shared-ts/chess-puzzle-themes';

test('theme labels read in sentence case, with move counts apart', () => {
  expect(formatChessPuzzleThemeLabel('kingsideAttack')).toBe('Kingside attack');
  expect(formatChessPuzzleThemeLabel('mateIn2')).toBe('Mate in 2');
  expect(formatChessPuzzleThemeLabel('backRankMate')).toBe('Back rank mate');
  expect(formatChessPuzzleThemeLabel('veryLong')).toBe('Very long');
});

test('themes whose words do not follow from their id get their own label', () => {
  expect(formatChessPuzzleThemeLabel('mate')).toBe('Checkmate');
  expect(formatChessPuzzleThemeLabel('attackingF2F7')).toBe(
    'Attacking f2 or f7'
  );
  expect(formatChessPuzzleThemeLabel('superGM')).toBe('Super GM');
});

test('every theme has a label with no stray capitals inside a word', () => {
  for (const theme of CHESS_PUZZLE_THEMES)
    expect(formatChessPuzzleThemeLabel(theme)).not.toMatch(/[a-z][A-Z]/);
});
