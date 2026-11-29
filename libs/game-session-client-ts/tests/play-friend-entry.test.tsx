import { afterEach, expect, test } from 'bun:test';
import { FRAME_NO_PLAY } from '@libs/game-session-client-ts/game-frame-empty';
import type { GameSessionScreenViewProps } from '@libs/game-session-client-ts/game-session-screen-view';
import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { frameProps, mountFrame } from './frame-fixture';

afterEach(cleanup);

/** Play a Friend before any game: nothing is set up in the space. */
function entryProps(
  over: Partial<GameSessionScreenViewProps> = {}
): GameSessionScreenViewProps {
  return frameProps({
    phase: 'none',
    place: { screen: 'home' },
    status: null,
    viewerSide: null,
    play: FRAME_NO_PLAY,
    record: null,
    ...over,
  });
}

// regression: play-friend-entry-unexplained — Play a Friend opened on an
// empty screen whose one button, Open table, said nothing of what a table is
// or what happens next.
test('Play a Friend says what it is and what opening a table does, with Open table as its one command', () => {
  const chosen: GameSessionInput[] = [];
  mountFrame(() =>
    entryProps({
      canCreate: true,
      onChoose: async (input) => {
        chosen.push(input);
      },
    })
  );
  expect(screen.getByTestId('play-friend-mode').textContent).toContain(
    'Play a Friend'
  );
  expect(screen.getByTestId('play-friend-entry-line').textContent).toBe(
    'Open a table, then people in this space take its seats.'
  );
  fireEvent.click(screen.getByTestId('game-session-create'));
  expect(chosen).toEqual([{ operation: 'create', mode: 'vs-human' }]);
});

test('someone who cannot open a table is told the host does, and is offered no command', () => {
  mountFrame(() => entryProps({ canCreate: false }));
  expect(screen.getByTestId('play-friend-mode')).toBeDefined();
  expect(screen.queryByTestId('game-session-create')).toBeNull();
  expect(screen.queryByTestId('play-friend-entry-line')).toBeNull();
  expect(document.body.textContent).toContain(
    'Waiting for the host to start a game.'
  );
});
