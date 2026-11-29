import { afterEach, expect, test } from 'bun:test';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { frameProps, mountFrame, playSeat } from './frame-fixture';

afterEach(cleanup);

const askToResign = (): string => {
  fireEvent.click(screen.getByTestId('game-session-resign-now'));
  return screen.getByRole('dialog').textContent ?? '';
};

// regression: resign-confirm-promises-loss-at-bigger-table — resigning a game
// with more than two sides ends it as a draw for everyone, but the question
// asked first said "You lose this game."
test('at a table of more than two, resigning is said to end the game in a draw', () => {
  mountFrame(() =>
    frameProps({
      sides: ['white', 'black', 'red', 'blue'],
      table: {
        shape: 'rail',
        near: playSeat('white', 'avery'),
        others: [
          playSeat('black', 'jordan'),
          playSeat('red', 'morgan'),
          playSeat('blue', 'riley'),
        ],
      },
    })
  );
  const asked = askToResign();
  expect(asked).toContain('The round will end in a draw for all players.');
  expect(asked).not.toContain('You lose');
});

test('between two sides, resigning is said to lose the game', () => {
  mountFrame(() => frameProps({}));
  expect(askToResign()).toContain('You lose this game.');
});
