import { expect, test } from 'bun:test';
import { FrameConfirmDialog } from '@libs/game-session-client-ts/game-frame-shell';
import { useLeavePlay } from '@libs/game-session-client-ts/game-session-screen';
import { useGameSessionChoices } from '@libs/game-session-client-ts/use-game-session-choices';
import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { createMemo, createSignal, flush } from 'solid-js';

function activeGame(id: string): GameSession {
  return {
    ...newGameSession({ id, creator: 'alice', position: 'initial' }),
    status: 'active',
  };
}

function mountBack(first: GameSession) {
  const [current, setCurrent] = createSignal(first);
  const sent: GameSessionChoice[] = [];
  const time = createHarnessClock();
  function Back() {
    const choices = useGameSessionChoices({
      myId: () => 'alice',
      gameId: () => 'counting-race',
      current,
      latest: current,
      privateSetup: {
        has: () => false,
        draft: createMemo(() => ''),
        complete: () => true,
      },
      send: async (choice) => {
        sent.push(choice);
        if (choice.operation === 'resign' && choice.gameId === current().id)
          setCurrent((game) => ({ ...game, status: 'completed' }));
        return null;
      },
    });
    const { confirm, leave } = useLeavePlay(
      { current, ...choices },
      () => true,
      () => undefined
    );
    return (
      <>
        <button type="button" onClick={leave}>
          Back
        </button>
        <FrameConfirmDialog confirm={confirm} onChoose={choices.choose} />
      </>
    );
  }

  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <Back />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  return { current, setCurrent, sent };
}

test('confirming Back after a new round starts closes the dialog and leaves that round active', async () => {
  const roundA = activeGame('round-a');
  const roundB = activeGame('round-b');
  const { current, setCurrent, sent } = mountBack(roundA);

  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByTestId('game-back-confirm')).toBeDefined();

  setCurrent(roundB);
  flush();
  fireEvent.click(screen.getByTestId('game-back-confirm'));

  await waitFor(() => expect(screen.queryAllByRole('dialog').length).toBe(0));
  expect(sent).toEqual([]);
  expect(current()).toBe(roundB);
});

test('Keep playing leaves the round active, and a new Back confirmation can resign it', async () => {
  const round = activeGame('round-a');
  const { current, setCurrent, sent } = mountBack(round);

  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  fireEvent.click(screen.getByTestId('game-back-stay'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(sent).toEqual([]);
  expect(current()).toBe(round);

  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  setCurrent({ ...round, revision: 1 });
  flush();
  fireEvent.click(screen.getByTestId('game-back-confirm'));

  await waitFor(() => expect(screen.queryAllByRole('dialog').length).toBe(0));
  expect(sent).toEqual([
    { operation: 'resign', gameId: round.id, revision: 1 },
  ]);
  expect(current().status).toBe('completed');
});
