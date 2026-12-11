import { describe, expect, test } from 'bun:test';
import { GamePlayerBar } from '@pkgs/game-ui-client-ts/game-player-bar';
import { GameSearchStage } from '@pkgs/game-ui-client-ts/game-search-stage';
import { screen } from '@solidjs/testing-library';
import { mustQuery, renderUi } from './render';

describe('GameSearchStage', () => {
  test('the wait is laid out as the game: the opponent's place, the board's, then the seat strip', () => {
    renderUi(() => (
      <GameSearchStage
        motif="discs"
        title="Searching…"
        description="Looking for an opponent."
        elapsed="3 seconds"
        seat={<GamePlayerBar name="River" dataSet={{ testid: 'seat' }} />}
      />
    ));
    const stage = mustQuery('[data-component="GameSearchStage"]');
    const board = mustQuery('[data-game-slot="search-board"]');
    expect(
      stage.children[0]?.contains(
        screen.getByRole('heading', { name: 'Searching…' })
      )
    ).toBe(true);
    expect(stage.children[1]).toBe(board);
    expect(board.querySelector('[data-motif="discs"]')).toBeTruthy();
    expect(stage.children[2]?.contains(screen.getByTestId('seat'))).toBe(true);
    expect(
      screen.getByText('Looking for an opponent.').getAttribute('role')
    ).toBe('status');
    expect(screen.getByRole('timer').textContent).toBe('3 seconds');
    expect(board.querySelector('button')).toBeNull();
  });

  test('a stage without a seat is the board area alone', () => {
    renderUi(() => (
      <GameSearchStage
        motif="discs"
        title="Searching…"
        description="Looking."
        elapsed="1 second"
      />
    ));
    expect(document.querySelector('[data-game-slot="search-seat"]')).toBeNull();
  });

  test('a mark replaces the spinner', () => {
    renderUi(() => (
      <GameSearchStage
        motif="discs"
        title="You're offline"
        description="Reconnect."
        elapsed="Searched 3 seconds"
        mark={<span data-testid="still-mark" />}
      />
    ));
    expect(screen.getByTestId('still-mark')).toBeTruthy();
    expect(document.querySelector('[data-component="Spinner"]')).toBeNull();
  });
});
