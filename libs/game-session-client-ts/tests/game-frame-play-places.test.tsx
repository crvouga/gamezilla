import { afterEach, describe, expect, test } from 'bun:test';
import { FRAME_NO_PLAY } from '@libs/game-session-client-ts/game-frame-empty';
import { actionSlots } from '@libs/game-session-client-ts/use-rail-commands';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { useGameTableSeat } from '@pkgs/game-ui-client-ts/game-table-seat';
import { cleanup, fireEvent, screen, within } from '@solidjs/testing-library';
import { createSignal, untrack } from 'solid-js';
import {
  frameProps,
  mountFrame,
  playSeat,
  record,
  status,
} from './frame-fixture';
import { over, precedes, shown, stage } from './frame-place-fixture';

afterEach(cleanup);

test('the command bar reserves enough room for readable labels at phone widths', () => {
  expect(actionSlots(0)).toBe(0);
  expect(actionSlots(320)).toBe(4);
  expect(actionSlots(375)).toBe(5);
  expect(actionSlots(390)).toBe(5);
  expect(actionSlots(450)).toBe(6);
});

const REAL_TIME = record([], { turns: false });

// regression: offline-local-game-connection-state-missing
// regression: offline-local-chess-turn-hidden
test('White can see their turn in an offline local game against a bot', () => {
  mountFrame(() => frameProps({ connection: 'offline-local' }), 390);
  expect(screen.getByTestId('game-session-status').textContent).toContain(
    'Your turn.'
  );
  expect(screen.getByText(/Your local game can continue/)).toBeDefined();
  expect(shown('game-session-connection-needed')).toBe(false);
});

function thePlacePart1(): void {
  // regression: replay-controls-heavy-live
  // regression: phone-replay-steps-compete
  // regression: game-rail-commands-detached
  // regression: game-rail-actions-ragged
  // regression: arena-commands-loose
  test('on a phone it holds the board, the seats, one line and one way to the commands', () => {
    mountFrame(() => frameProps(), 390);
    expect(shown('game-session-seat-near')).toBe(true);
    expect(shown('game-session-black')).toBe(true);
    expect(shown('game-session-commands')).toBe(true);
    for (const absent of [
      'game-session-review-first',
      'game-session-review-back',
      'game-session-review-forward',
      'game-session-review-live',
      'game-session-review-ply',
      'game-session-resign',
      'game-session-offer',
      'game-session-cancel',
      'game-session-history-stats',
      'game-session-commands-inline',
    ])
      expect(shown(absent)).toBe(false);
  });

  // regression: game-menu-collapsed-in-wide-sidebar
  test('on a wide screen the sidebar stacks every command as a row instead of folding them behind a menu', () => {
    mountFrame(() => frameProps(), 1440);
    expect(shown('game-session-seat-near')).toBe(true);
    expect(shown('game-session-black')).toBe(true);
    expect(shown('game-session-commands')).toBe(false);
    expect(shown('game-session-resume')).toBe(false);
    const commands = screen.getByTestId('game-session-commands-inline');
    for (const row of [
      'game-session-offer',
      'game-session-review-moves',
      'game-session-history-stats',
      'game-session-resign',
    ])
      expect(within(commands).getAllByTestId(row)).toHaveLength(1);
    expect(shown('game-session-resign-now')).toBe(false);
    expect(shown('game-session-offer-draw')).toBe(false);
  });

  // regression: space-game-commands-bottom-bar-on-desktop
  test('in a space the commands stand in the wide sidebar too, and keep the bottom bar on a phone', () => {
    mountFrame(() => frameProps(), 1440, 'vs-human', true);
    const wide = screen.getByTestId('game-session-content');
    expect(wide.hasAttribute('data-bottom-actions')).toBe(false);
    expect(shown('game-session-commands')).toBe(false);
    expect(shown('game-session-commands-inline')).toBe(true);
    cleanup();
    mountFrame(() => frameProps(), 390, 'vs-human', true);
    const phone = screen.getByTestId('game-session-content');
    expect(phone.hasAttribute('data-bottom-actions')).toBe(true);
    expect(shown('game-session-commands-inline')).toBe(false);
  });
}

function thePlacePart2(): void {
  test('offering a draw and resigning are one press from the board; resigning is confirmed', () => {
    const chosen: unknown[] = [];
    const view = mountFrame(() =>
      frameProps({
        onChoose: async (input) => {
          chosen.push(input);
        },
      })
    );
    fireEvent.click(screen.getByTestId('game-session-offer-draw'));
    expect(chosen).toEqual([{ operation: 'offer' }]);
    const resign = screen.getByTestId('game-session-resign-now');
    const resignPath =
      resign.querySelector('svg path')?.getAttribute('d') ?? '';
    expect(resignPath).not.toBe('');
    expect(resignPath).not.toBe(
      'M15.5 4c.28 0 .5.22.5.5v11a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-11c0-.28.22-.5.5-.5zm-11-1C3.67 3 3 3.67 3 4.5v11c0 .83.67 1.5 1.5 1.5h11c.83 0 1.5-.67 1.5-1.5v-11c0-.83-.67-1.5-1.5-1.5z'
    );
    fireEvent.click(resign);
    expect(chosen).toHaveLength(1);
    expect(view.queryByRole('dialog')).not.toBeNull();
  });

  test('the result opens after the resigning player dismisses Done', async () => {
    const [finished, setFinished] = createSignal(false);
    mountFrame(() =>
      finished()
        ? over()
        : frameProps({
            onChoose: async () => {
              setFinished(true);
            },
          })
    );
    fireEvent.click(screen.getByTestId('game-session-resign-now'));
    fireEvent.click(screen.getByTestId('game-session-resign-confirm'));
    const done = await screen.findByTestId('game-session-resign-done');
    expect(shown('game-result-close')).toBe(false);
    fireEvent.click(done);
    expect(await screen.findByTestId('game-result-close')).toBeDefined();
  });
}

function thePlacePart3(): void {
  test('someone who may neither offer a draw nor resign is shown neither', () => {
    mountFrame(() => frameProps({ play: FRAME_NO_PLAY }));
    expect(shown('game-session-offer-draw')).toBe(false);
    expect(shown('game-session-resign-now')).toBe(false);
  });

  // regression: battleship-own-seat-below-fold
  // regression: phone-game-status-buried
  // regression: frame-sending-chip-shifts-layout
  test.each([390, 1440] as const)(
    'at %ipx the turn is said once, over the board',
    (width) => {
      mountFrame(
        () =>
          frameProps({
            status: status({
              description: 'Red fleet fired at C4 and missed. Your turn.',
              plainTurn: false,
            }),
          }),
        width
      );
      const lines = screen.getAllByTestId('game-session-status');
      expect(lines).toHaveLength(1);
      const line = present(lines[0], 'the one status line');
      const board = screen.getByTestId('story-board');
      expect(precedes(line, board)).toBe(true);
      expect(
        precedes(screen.getByTestId('game-session-seat-near'), board)
      ).toBe(true);
      expect(line.textContent).toContain('Your turn.');
    }
  );
}

function thePlacePart4(): void {
  test('a choice being sent is said in the same line, not a second one', () => {
    mountFrame(() =>
      frameProps({ status: status({ sending: true, plainTurn: false }) })
    );
    const lines = screen.getAllByTestId('game-session-status');
    expect(lines).toHaveLength(1);
    expect(lines[0]?.textContent).toContain('Sending choice…');
  });

  // regression: battleship-phone-strip-clips-move
  // regression: battleship-phone-strip-cramped
  // regression: phone-strip-two-moves-two-lines
  // regression: phone-strip-first-move-reflow
  // regression: move-strip-chip-butts-arrow
  // regression: phone-record-said-twice
  test('the move history precedes the board in reading order', () => {
    mountFrame(() => frameProps());
    expect(
      document.querySelector('[data-component="GameSessionPinned"]')
    ).toBeNull();
    const records = screen.getAllByTestId('game-session-record');
    expect(records).toHaveLength(1);
    expect(
      precedes(
        screen.getByTestId('game-session-record'),
        screen.getByTestId('story-board')
      )
    ).toBe(true);
    expect(shown('game-session-move-strip')).toBe(false);
    expect(shown('game-session-review-move-3')).toBe(true);
  });

  // regression: game-record-panel-stretched-empty
  test('wide: the moves card is as tall as its moves, never stretched to the board', () => {
    mountFrame(() => frameProps(), 1440);
    expect(
      screen.getByTestId('game-session-record').getAttribute('data-fill')
    ).toBe('false');
  });
}

function thePlacePart5(): void {
  // regression: phone-strip-empty-well
  // regression: unplayed-game-record-card
  test('before the first move the moves card says there are none yet', () => {
    mountFrame(() => frameProps({ record: record([]) }));
    expect(screen.getByTestId('game-session-record').textContent).toContain(
      'No moves yet.'
    );
    expect(shown('game-session-all-moves')).toBe(false);
  });

  // regression: hearts-record-card-only-a-sentence
  test('before the first move a game with steps ahead lists them, the one open now marked', () => {
    mountFrame(() =>
      frameProps({
        record: record([], {
          outline: [
            { label: 'Deal 1', detail: 'Pass left', current: true },
            { label: 'Deal 2', detail: 'Pass right', current: false },
          ],
        }),
      })
    );
    const outline = screen.getByTestId('game-session-record-outline');
    expect(outline.textContent).toContain('Deal 1');
    expect(outline.textContent).toContain('Pass right');
    expect(outline.textContent?.match(/Now/g)).toHaveLength(1);
  });
}

function thePlacePart6(): void {
  // regression: realtime-empty-game-record
  // regression: arena-rail-rows-misaligned
  // regression: arena-scores-loud
  // regression: arena-own-seat-unmarked
  test.each([390, 1440] as const)(
    'at %ipx a real-time game has no moves card and its seats stay around the arena',
    (width) => {
      mountFrame(() => frameProps({ record: REAL_TIME }), width);
      expect(shown('game-session-record')).toBe(false);
      expect(shown('game-session-scoreboard')).toBe(false);
      const near = screen.getByTestId('game-session-seat-near');
      expect(stage().contains(near)).toBe(true);
      expect(near.textContent).toContain('avery');
      expect(stage().contains(screen.getByTestId('game-session-black'))).toBe(
        true
      );
    }
  );

  // regression: pong-phone-players-named-thrice
  test('the phone frame names each real-time player once around the court', () => {
    mountFrame(() => frameProps({ record: REAL_TIME }), 390);
    for (const player of ['avery', 'jordan']) {
      expect(screen.getAllByText(player)).toHaveLength(1);
    }
  });

  // regression: pong-panel-repeats-hint
  test("a real-time game's default line is for a listener only", () => {
    mountFrame(() =>
      frameProps({
        record: REAL_TIME,
        status: status({
          description: 'Game in progress.',
          emphasis: 'neutral',
        }),
      })
    );
    const line = screen.getByTestId('game-session-status');
    expect(
      line.closest('[data-component="VisuallyHidden"]') ??
        line.querySelector('[data-component="VisuallyHidden"]')
    ).not.toBeNull();
  });
}

function thePlacePart7(): void {
  // regression: pong-status-reads-as-button
  test('a real-time game says how play goes on as plain hint text, not a pill', () => {
    mountFrame(() =>
      frameProps({
        record: REAL_TIME,
        status: status({
          description: 'Round 2 · first to 3',
          plainTurn: false,
          emphasis: 'neutral',
        }),
      })
    );
    const pill = screen
      .getByTestId('game-session-status')
      .closest('[data-component="GameTurnPill"]');
    expect(pill?.getAttribute('data-look')).toBe('plain');
    expect(pill?.querySelector('.bg-surface-muted')).toBeNull();
  });

  // regression: phone-player-rail-clipped
  test('phone: at a bigger table every player shows above the board, the person first', () => {
    mountFrame(() =>
      frameProps({
        record: REAL_TIME,
        sides: ['white', 'black', 'red'],
        table: {
          shape: 'rail',
          near: playSeat('white', 'avery'),
          others: [playSeat('black', 'jordan'), playSeat('red', 'morgan')],
        },
      })
    );
    const rail = document.querySelector('[data-component="GamePlayerRail"]');
    const chips = Array.from(
      rail?.querySelectorAll('[data-component="GamePlayerChip"]') ?? []
    );
    expect(chips).toHaveLength(3);
    expect(chips[0]?.textContent).toContain('You');
  });
}

function thePlacePart9(): void {
  // regression: hearts-seats-shown-twice
  test('a board that seats its players is lent each player once, with their ids, and no list of players repeats them', () => {
    const Seated = () => {
      const lend = useGameTableSeat();
      const player = lend?.('black');
      expect(untrack(() => player?.name)).toBe('jordan');
      expect(untrack(() => lend?.('blue').name)).toBeNull();
      return <>{player?.content}</>;
    };
    mountFrame(() => ({
      ...frameProps({
        table: {
          shape: 'board',
          near: playSeat('white', 'avery'),
          others: [playSeat('black', 'jordan'), playSeat('red', 'morgan')],
        },
      }),
      get board() {
        return <Seated />;
      },
    }));
    expect(
      document.querySelectorAll('[data-component="GamePlayerChip"]')
    ).toHaveLength(0);
    expect(screen.getAllByTestId('game-session-black')).toHaveLength(1);
    const lent = present(
      document.querySelector('[data-component="GameTableSeat"]'),
      'the lent seat'
    );
    expect(lent.getAttribute('data-testid')).toBe('game-session-black');
    expect(lent.textContent).toContain('jordan');
    // regression: hearts-seat-dots-unexplained
    expect(lent.querySelector('[data-component="GameSeatSwatch"]')).toBeNull();
  });
}

function thePlacePart10(): void {
  test('an answer the game is waiting for is asked on the board, not behind the menu', () => {
    mountFrame(() =>
      frameProps({
        play: {
          ...FRAME_NO_PLAY,
          drawOffered: true,
          canAnswerDraw: true,
          canResign: true,
        },
      })
    );
    expect(shown('game-session-agree')).toBe(true);
    expect(shown('game-session-reject')).toBe(true);
    expect(
      screen.getByTestId('game-session-white').getAttribute('aria-current')
    ).toBe('step');
  });

  test('pressing a move opens the moves at it and never rewinds the live board', () => {
    const calls: string[] = [];
    mountFrame(() =>
      frameProps({ onSeek: (ply) => calls.push(`seek ${String(ply)}`) })
    );
    fireEvent.click(screen.getByTestId('game-session-review-move-2'));
    expect(calls).toEqual(['seek 2']);
    expect(shown('game-session-back-to-live')).toBe(true);
  });
}

function thePlacePart11(): void {
  // regression: game-action-refusal-toast
  test('a refused move is said on the board and never as an alert card', () => {
    mountFrame(() =>
      frameProps({ error: 'That move is not legal in this position.' })
    );
    const reason = screen.getByTestId('game-session-error');
    expect(reason.textContent).toContain(
      'That move is not legal in this position.'
    );
    expect(reason.closest('[data-game-board]')).not.toBeNull();
    expect(reason.closest('[data-component="ToastStack"]')).toBeNull();
    expect(screen.queryByTestId('toast-dismiss')).toBeNull();
  });

  test('a watcher with nothing to command is offered no game menu', () => {
    mountFrame(() =>
      frameProps({
        viewerSide: null,
        play: FRAME_NO_PLAY,
        record: record(['1'], { history: false }),
      })
    );
    expect(shown('game-session-commands')).toBe(false);
    expect(shown('game-session-watching')).toBe(true);
  });
}

describe('the play screen', () => {
  thePlacePart1();
  thePlacePart2();
  thePlacePart3();
  thePlacePart4();
  thePlacePart5();
  thePlacePart6();
  thePlacePart7();
  thePlacePart9();
  thePlacePart10();
  thePlacePart11();
});

describe('the game menu', () => {
  // regression: history-link-moves-around
  test('holds every command as a row, History and stats among them, once, in a dropdown from its button, over the live board', () => {
    mountFrame(() => frameProps());
    fireEvent.click(screen.getByTestId('game-session-commands'));
    const menu = screen.getByTestId('game-session-stage-menu');
    for (const row of [
      'game-session-offer',
      'game-session-review-moves',
      'game-session-history-stats',
      'game-session-resign',
      'game-session-resume',
    ])
      expect(within(menu).getAllByTestId(row)).toHaveLength(1);
    expect(
      document.querySelector('[data-component="GameBoardStage"]')
    ).not.toBeNull();
  });

  test('a draw that may not be offered yet says when it may', () => {
    mountFrame(() =>
      frameProps({
        play: { ...FRAME_NO_PLAY, offerAgainLater: true, canResign: true },
      })
    );
    fireEvent.click(screen.getByTestId('game-session-commands'));
    const offer = screen.getByTestId('game-session-offer');
    expect(offer).toBeDisabled();
    expect(offer.textContent).toContain(
      'You may offer again after your next move.'
    );
  });
});

const openMoves = (): void => {
  fireEvent.click(screen.getByTestId('game-session-review-move-1'));
};

describe('the moves', () => {
  test('shows the board at one position, the four steps under it and every move', () => {
    const sought: number[] = [];
    mountFrame(() =>
      frameProps({
        record: record(['1', '2', '3'], { displayedPly: 2 }),
        onSeek: (ply) => sought.push(ply),
      })
    );
    openMoves();
    expect(screen.getByTestId('game-session-reviewing').textContent).toContain(
      'After move 2 of 3'
    );
    fireEvent.click(screen.getByTestId('game-session-review-back'));
    fireEvent.click(screen.getByTestId('game-session-review-forward'));
    fireEvent.click(screen.getByTestId('game-session-review-first'));
    expect(sought).toEqual([1, 1, 3, 0]);
    expect(shown('game-session-review-move-1')).toBe(true);
    const seat = screen.getByTestId('game-session-seat-near');
    expect(precedes(seat, screen.getByTestId('story-board'))).toBe(true);
    expect(seat.textContent).not.toContain('Your move');
    expect(shown('game-session-commands')).toBe(false);
  });

  test('a move that was not played is refused in words, with the field still there', () => {
    mountFrame(() =>
      frameProps({
        record: record(['1', '2'], {
          displayedPly: 1,
          error: 'Choose a position from the moves actually played.',
        }),
      })
    );
    openMoves();
    fireEvent.click(screen.getByRole('button', { name: 'Go to move' }));
    expect(screen.getByTestId('game-session-error').textContent).toContain(
      'Choose a position from the moves actually played.'
    );
    expect(shown('game-session-review-ply')).toBe(true);
  });

  test('the way back leads to the game while it is played and to the result once it is over', () => {
    mountFrame(() => frameProps());
    openMoves();
    fireEvent.click(screen.getByTestId('game-session-back-to-live'));
    expect(shown('game-session-back-to-live')).toBe(false);
    openMoves();
    expect(screen.getByTestId('game-session-back-to-live').textContent).toBe(
      'Back to the game'
    );
    cleanup();
    mountFrame(() => over());
    fireEvent.click(screen.getByTestId('game-session-review-start'));
    expect(screen.getByTestId('game-session-back-to-live').textContent).toBe(
      'Back to the result'
    );
  });
});

test('the board is told when the moves view opens and closes', () => {
  const reviewing: boolean[] = [];
  mountFrame(() => frameProps({ onReviewing: (open) => reviewing.push(open) }));
  openMoves();
  expect(reviewing).toEqual([true]);
  fireEvent.click(screen.getByTestId('game-session-back-to-live'));
  expect(reviewing).toEqual([true, false]);
});
