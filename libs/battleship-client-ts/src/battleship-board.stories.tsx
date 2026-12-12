import {
  decodeBattleshipPosition,
  encodeBattleshipPosition,
} from '@libs/battleship-shared-ts/battleship-position';
import {
  battleshipRules,
  resolveBattleshipShot,
} from '@libs/battleship-shared-ts/battleship-rules';
import {
  BOARD_CONTROLS_EXCLUDE,
  boardArgs,
  type GameTableStory,
  renderGameTable,
} from '@libs/game-session-client-ts/game-frame-table.example';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  type GameSetups,
  TWO_PLAYER_SIDES,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { createSignal, merge, untrack } from 'solid-js';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { BattleshipBoard } from './battleship-board';
import { battleshipPresentation } from './battleship-presentation';
import {
  aimCell,
  assertTargetViewport,
  assertTargetWorkbench,
  hasWorkbench,
  outlastLockOn,
  showCell,
} from './battleship-targeting.example';

const BLUE_FLEET =
  'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h';
const RED_FLEET =
  'fleet:carrier@f2h;battleship@f4h;cruiser@f6h;submarine@f8h;destroyer@f10h';
const FLEETS: GameSetups = { white: BLUE_FLEET, black: RED_FLEET };

function after(cells: readonly string[]): string {
  const actions: string[] = [];
  for (const cell of cells) {
    const action = resolveBattleshipShot(
      encodeBattleshipPosition(actions),
      cell,
      FLEETS
    );
    if (action === null) throw new Error(`Refused shot at ${cell}`);
    actions.push(action);
  }
  return encodeBattleshipPosition(actions);
}

function recorded(position: string): readonly string[] {
  return battleshipRules.moves(position, '', []).map((move) => move.label);
}

const VOLLEYS = ['f10', 'a2', 'g10', 'b9', 'f2', 'a1', 'g2', 'c4'];
const RED_CELLS = [
  'f2',
  'g2',
  'h2',
  'i2',
  'j2',
  'f4',
  'g4',
  'h4',
  'i4',
  'f6',
  'g6',
  'h6',
  'f8',
  'g8',
  'h8',
  'f10',
  'g10',
];
const RED_MISSES = 'a2 b2 c2 d2 e2 f2 g2 h2 i2 j2 a4 b4 c4 d4 e4 f4'.split(' ');
const BLUE_VICTORY = RED_CELLS.flatMap((cell, i) => {
  const reply = RED_MISSES[i];
  return reply === undefined ? [cell] : [cell, reply];
});

function renderSending(
  args: GameBoardProps,
  context: { readonly parameters: Readonly<Record<string, unknown>> }
) {
  const [sending, setSending] = createSignal(false);
  const board = merge(args, {
    get interactive() {
      return args.interactive && !sending();
    },
    onAction: (cell: string) => {
      args.onAction(cell);
      setSending(true);
    },
  });
  const table = context.parameters['table'] ?? {};
  return renderGameTable(battleshipPresentation, TWO_PLAYER_SIDES, board, {
    parameters: {
      ...context.parameters,
      table: {
        ...table,
        get sending() {
          return sending();
        },
      } satisfies GameTableStory,
    },
  });
}

const meta = {
  id: 'screens-games-battleship-board',
  title: 'Screens/Space/Boards/Battleship/Board',
  component: BattleshipBoard,
  tags: ['autodocs'],
  render: renderSending,
  parameters: {
    appRouter: true,
    controls: { exclude: [...BOARD_CONTROLS_EXCLUDE] },
    table: { turn: 'white' } satisfies GameTableStory,
  },
  args: boardArgs(after([]), { interactive: true, setup: BLUE_FLEET }),
} satisfies Meta<typeof BattleshipBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The first shot: Blue fires first, so the targeting waters open at once. */
export const Opening: Story = {};

/** Mid-game on Blue's turn: a sunk destroyer, hits and misses on both boards. */
export const YourTurn: Story = {
  play: async ({ canvasElement }) => assertTargetWorkbench(canvasElement),
  args: { position: after(VOLLEYS) },
  parameters: {
    table: { moves: recorded(after(VOLLEYS)) } satisfies GameTableStory,
  },
};

/** Red is firing: Blue's own fleet shows, with the shots that hit it. */
export const WaitingForOpponent: Story = {
  args: { position: after(VOLLEYS.slice(0, -1)), interactive: false },
  parameters: {
    table: {
      turn: 'black',
      moves: recorded(after(VOLLEYS.slice(0, -1))),
    } satisfies GameTableStory,
  },
};

/** On Red's turn a tap holds Blue's next shot, named in the row under the board. */
export const QueuedShot: Story = {
  ...WaitingForOpponent,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const targeting = canvas.queryByRole('radio', { name: 'Targeting' });
    if (targeting) await userEvent.click(targeting);
    await userEvent.click(
      await canvas.findByTestId('game-session-board-target-e6')
    );
    await expect(
      await canvas.findByText(/E6 is queued for your turn/)
    ).toBeVisible();
  },
};

/** A watcher sees both waters as public shots, named by fleet, and no ships. */
export const Watching: Story = {
  args: { position: after(VOLLEYS), interactive: false, setup: null },
  parameters: {
    table: {
      viewer: null,
      turn: 'white',
      moves: recorded(after(VOLLEYS)),
    } satisfies GameTableStory,
  },
};

/**
 * Red has just sunk Blue's destroyer, the longest turn line a phone shows,
 * and it is Blue's turn: the line stays on one row over the board, and the
 * own seat still fits before any scroll.
 */
export const SunkByRival: Story = {
  args: { position: after(['j1', 'a9', 'j3', 'b9']) },
  parameters: {
    table: {
      turn: 'white',
      moves: recorded(after(['j1', 'a9', 'j3', 'b9'])),
    } satisfies GameTableStory,
  },
  play: async ({ canvasElement }) => assertTargetWorkbench(canvasElement),
};

/** Blue sinks the whole Red fleet and is told so. */
export const Won: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId('game-session-board-view-panels')
    ).toHaveAttribute('data-selected', 'target');
  },
  args: { position: after(BLUE_VICTORY), interactive: false },
  parameters: {
    table: {
      ending: { winner: 'white', reason: 'fleet sunk' },
      moves: recorded(after(BLUE_VICTORY)),
    } satisfies GameTableStory,
  },
};

/** Red's side of the same game: its whole fleet is sunk. */
export const Lost: Story = {
  args: {
    position: after(BLUE_VICTORY),
    interactive: false,
    orientation: 'black',
    setup: RED_FLEET,
  },
  parameters: {
    table: {
      ending: { winner: 'white', reason: 'fleet sunk' },
      moves: recorded(after(BLUE_VICTORY)),
    } satisfies GameTableStory,
  },
};

async function assertShotOutcome(
  canvasElement: HTMLElement,
  target: string,
  outcome: string,
  wins: boolean
): Promise<void> {
  const canvas = within(canvasElement);
  const cell = () => canvas.getByTestId(`game-session-board-target-${target}`);
  await waitFor(() => expect(cell()).toHaveAccessibleName(outcome));
  await expect(cell()).toHaveAttribute('aria-disabled', 'true');
  await userEvent.click(cell());
  await expect(cell()).toHaveAccessibleName(outcome);
  if (wins)
    await expect(canvas.getByText('You won', { exact: true })).toBeVisible();
  await expect(
    canvas.getByTestId('game-session-board-target-e6')
  ).toHaveAccessibleName(wins ? 'E6: not fired at' : 'Queue a shot at E6');
}

function shotJourney(
  cells: readonly string[],
  target: string,
  outcome: string,
  wins = false
): Story {
  return {
    render: (args, context) => {
      const [moves, setMoves] = createSignal([...cells]);
      const [fired, setFired] = createSignal(false);
      const board = merge(args, {
        get position() {
          return after(moves());
        },
        get interactive() {
          return !fired();
        },
        onAction: (cell: string) => {
          if (fired()) return;
          setMoves([...moves(), cell]);
          setFired(true);
        },
      });
      return renderGameTable(battleshipPresentation, TWO_PLAYER_SIDES, board, {
        parameters: {
          ...context.parameters,
          table: {
            get turn() {
              return fired() ? 'black' : 'white';
            },
            get moves() {
              return recorded(after(moves()));
            },
            get ending() {
              return fired() && wins
                ? { winner: 'white' as const, reason: 'fleet sunk' }
                : undefined;
            },
          } satisfies GameTableStory,
        },
      });
    },
    play: async ({ canvasElement }) => {
      await assertTargetWorkbench(canvasElement);
      await showCell(canvasElement, target);
      const aim = aimCell(canvasElement, target);
      await assertTargetViewport(canvasElement, [aim]);
      await userEvent.click(aim);
      outlastLockOn(canvasElement);
      await assertShotOutcome(canvasElement, target, outcome, wins);
    },
  };
}

/** A miss stays visible and, on Red's turn, the player can only queue their next shot. */
export const FireAShot: Story = {
  ...shotJourney(VOLLEYS, 'e5', 'E5: miss, latest shot'),
};

export const HitAShip: Story = {
  ...shotJourney([], 'f10', 'F10: hit, latest shot'),
};

/** The second hit reveals the destroyer as sunk using the real shot resolver. */
export const SinkAShip: Story = {
  ...shotJourney(['f10', 'a2'], 'g10', 'G10: hit, sunk Destroyer, latest shot'),
};

/** The final shot reaches the result through the same resolver as all other shots. */
export const SinkTheFleet: Story = {
  ...shotJourney(
    BLUE_VICTORY.slice(0, -1),
    'g10',
    'G10: hit, sunk Destroyer, latest shot',
    true
  ),
};

export const CorrectTargetBeforeFiring: Story = {
  ...shotJourney([], 'j10', 'J10: miss, latest shot'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await assertTargetWorkbench(canvasElement);
    await userEvent.click(aimCell(canvasElement, 'b1'));
    await showCell(canvasElement, 'j10');
    await expect(
      canvas.getByTestId('game-session-board-lock-on')
    ).toHaveTextContent('Locking on B1');
    const targetBounds = aimCell(canvasElement, 'j10').getBoundingClientRect();
    if (hasWorkbench(canvasElement)) {
      await expect(targetBounds.width).toBeGreaterThanOrEqual(44);
      await expect(targetBounds.width).toBeLessThanOrEqual(64);
      await expect(targetBounds.height).toBeGreaterThanOrEqual(44);
    } else {
      await expect(targetBounds.width).toBeGreaterThanOrEqual(32);
      await expect(targetBounds.height).toBeGreaterThanOrEqual(32);
    }
    await userEvent.pointer([
      { keys: '[TouchA]', target: aimCell(canvasElement, 'j9') },
    ]);
    await expect(aimCell(canvasElement, 'j9')).toHaveAccessibleName(
      'Fire at J9'
    );
    await userEvent.pointer([
      { keys: '[TouchA]', target: aimCell(canvasElement, 'j10') },
    ]);
    await assertTargetWorkbench(canvasElement, true);
    await userEvent.click(aimCell(canvasElement, 'j10'));
    await expect(
      canvas.getByTestId('game-session-board-hint')
    ).toHaveTextContent('Tap a cell to fire');
    await userEvent.click(aimCell(canvasElement, 'j10'));
    outlastLockOn(canvasElement);
    await waitFor(() =>
      expect(
        canvas.getByTestId('game-session-board-target-j10')
      ).toHaveAccessibleName('J10: miss, latest shot')
    );
  },
};

/** The lock-on hands J10 to the frame, which sends it as the app does. */
export const PendingShot: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await showCell(canvasElement, 'j10');
    await userEvent.click(aimCell(canvasElement, 'j10'));
    outlastLockOn(canvasElement);
    await expect(
      await canvas.findByTestId('game-session-board-firing')
    ).toHaveTextContent('Firing at J10');
    await expect(canvasElement).not.toHaveTextContent('Shots so far');
    await expect(canvas.getByTestId('game-session-status')).toHaveTextContent(
      'Sending choice…'
    );
  },
};

export const Arcade: Story = {
  args: { position: encodeBattleshipPosition([], 'combo') },
  render(args) {
    const [position, setPosition] = createSignal(untrack(() => args.position));
    const state = () => decodeBattleshipPosition(position());
    const board = merge(args, {
      get position() {
        return position();
      },
      get interactive() {
        return state().turn === 'white' && !state().winner;
      },
      onAction: (proposal: string) => {
        const action = resolveBattleshipShot(position(), proposal, FLEETS);
        if (!action) return;
        const next = battleshipRules.play(
          position(),
          action,
          '',
          state().actions
        );
        if (next) setPosition(next.position);
      },
    });
    return renderGameTable(battleshipPresentation, TWO_PLAYER_SIDES, board, {
      parameters: {
        table: {
          get moves() {
            return recorded(position());
          },
          get turn() {
            return state().turn;
          },
          seatedMoves: false,
        } satisfies GameTableStory,
      },
    });
  },
};
