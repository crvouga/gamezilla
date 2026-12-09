import { describe, expect, test } from 'bun:test';
import {
  assertGameSettings,
  type GameSettingsRow,
} from '@libs/game-menu-client-ts/game-settings';
import { chessGameClient } from '../src/chess-game-client';
import { chessSettings } from '../src/chess-settings';

function preferenceName(preference: { readonly name: string }): string {
  return preference.name;
}

function rowPreferences(row: GameSettingsRow): [string, string[]] {
  return [
    row.key,
    row.opens.kind === 'preferences'
      ? row.opens.preferences.map(preferenceName)
      : [],
  ];
}

describe("chess's settings", () => {
  test('are declared by the game client and accepted by the platform', () => {
    expect(chessGameClient.id).toBe('chess');
    expect(() => {
      assertGameSettings('chess', chessSettings);
    }).not.toThrow();
  });

  test('group five preferences into a board row and a moves row', () => {
    expect(chessSettings.rows.map(rowPreferences)).toEqual([
      ['board', ['coordinates', 'last-move', 'legal-moves']],
      ['moves', ['auto-queen', 'animation']],
    ]);
  });
});
