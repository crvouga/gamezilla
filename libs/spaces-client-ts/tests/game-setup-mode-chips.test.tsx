import { expect, mock, test } from 'bun:test';

import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { fireEvent, screen } from '@solidjs/testing-library';
import { GameSetupMode, GameSetupModeContext } from '../src/game-setup-mode';

test('the game mode is picked from chips, not a tab bar', () => {
  const onSelect = mock((_game: string) => {});
  renderWithI18n(() => (
    <GameSetupModeContext
      value={{
        segments: [
          { key: 'duel', label: 'Duel' },
          { key: 'trio', label: 'Trio' },
        ],
        selected: 'duel',
        onSelect,
      }}
    >
      <GameSetupMode />
    </GameSetupModeContext>
  ));
  const group = screen.getByRole('radiogroup', { name: 'Mode' });
  expect(group.closest('[data-component="ChipGroup"]')).not.toBeNull();
  expect(screen.queryByRole('tablist')).toBeNull();
  expect(screen.getByRole('radio', { name: 'Duel' })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Trio' }));
  expect(onSelect).toHaveBeenCalledWith('trio');
});
