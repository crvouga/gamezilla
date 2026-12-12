import { withChessPreferences } from '@libs/chess-puzzle-client-ts/chess-puzzle-story.example';
import {
  BOARD_CONTROLS_EXCLUDE,
  boardArgs,
  type GameTableStory,
  renderGameTable,
} from '@libs/game-session-client-ts/game-frame-table.example';
import { TWO_PLAYER_SIDES } from '@pkgs/turn-game-shared-ts/game-rules';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { withChessBoardContext } from './chess-board-story.example';
import { ChessGameBoard, chessPresentation } from './chess-game-presentation';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ITALIAN =
  'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
const ITALIAN_MOVES = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];
const GIUOCO =
  'r1bq1rk1/1pp2ppp/p1np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQR1K1 w - - 0 8';
const GIUOCO_MOVES = [
  ...ITALIAN_MOVES,
  'c3',
  'Nf6',
  'd3',
  'd6',
  'O-O',
  'O-O',
  'Re1',
  'a6',
];
const CHECK =
  'rnbqkbnr/ppp2ppp/3p4/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 1 3';
const CHECK_MOVES = ['e4', 'e5', 'Nf3', 'd6', 'Bb5+'];
const FOOLS_MATE =
  'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
const FOOLS_MATE_MOVES = ['f3', 'e5', 'g4', 'Qh4#'];
const STALEMATE = '5bnr/4p1pq/4Qpkr/7p/7P/4P3/PPPP1PP1/RNB1KBNR b KQ - 2 10';
const STALEMATE_MOVES = [
  'e3',
  'a5',
  'Qh5',
  'Ra6',
  'Qxa5',
  'h5',
  'h4',
  'Rah6',
  'Qxc7',
  'f6',
  'Qxd7+',
  'Kf7',
  'Qxb7',
  'Qd3',
  'Qxb8',
  'Qh7',
  'Qxc8',
  'Kg6',
  'Qe6',
];
const BARE_KINGS = '8/8/4k3/8/8/3K4/8/8 w - - 0 60';

const meta = {
  id: 'screens-games-chess-board',
  title: 'Screens/Space/Boards/Chess/Board',
  component: ChessGameBoard,
  tags: ['autodocs'],
  decorators: [withChessBoardContext],
  render: (args, context) =>
    renderGameTable(chessPresentation, TWO_PLAYER_SIDES, args, context),
  parameters: {
    appRouter: true,
    controls: { exclude: [...BOARD_CONTROLS_EXCLUDE] },
    table: { title: 'Chess', turn: 'white' } satisfies GameTableStory,
  },
  args: boardArgs(START, { interactive: true }),
} satisfies Meta<typeof ChessGameBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A new game: White moves first, legal moves highlighted on pick-up. */
export const Opening: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pawn = canvas.getByRole('button', { name: 'e2, White pawn' });
    pawn.focus();
    await userEvent.keyboard('{Enter}');
    await expect(pawn).toHaveAttribute('aria-pressed', 'true');
    await expect(
      canvas.getByRole('button', {
        name: 'e4, empty, Legal destination',
      })
    ).toBeVisible();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}{Enter}');
    await expect(
      canvas.getByRole('button', { name: 'e4, White pawn' })
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'e2, empty' })
    ).toBeVisible();
  },
};

/**
 * Mid-game on White's turn, seven moves each in the record, the last move
 * highlighted: the record a real game shows, not three lonely rows.
 */
export const YourTurn: Story = {
  args: { position: GIUOCO, lastAction: 'a7a6' },
  parameters: { table: { turn: 'white', moves: GIUOCO_MOVES } },
};

export const SpectatorView: Story = {
  ...YourTurn,
  globals: { spaceViewpoint: 'hostMirror' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const flip = await canvas.findByTestId('space-flip-board');
    await userEvent.click(flip);
    await expect(flip).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.queryByTestId('game-session-resign')).toBeNull();
    await expect(canvas.queryByTestId('game-session-resign-now')).toBeNull();
  },
};

async function pickUpKnight(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const knight = canvas.getByRole('button', { name: 'f3, White knight' });
  knight.focus();
  await userEvent.keyboard('{Enter}');
  await expect(knight).toHaveAttribute('aria-pressed', 'true');
}

/**
 * Mid-game with the f3 knight picked up: its square is pressed and every
 * square it can reach, the e5 capture included, is marked.
 */
export const PieceSelected: Story = {
  args: { position: GIUOCO, lastAction: 'a7a6' },
  parameters: { table: { turn: 'white', moves: GIUOCO_MOVES } },
  play: async ({ canvasElement }) => {
    await pickUpKnight(canvasElement);
    await expect(
      within(canvasElement).getByRole('button', {
        name: /^g5, empty, Legal destination/,
      })
    ).toBeVisible();
  },
};

/**
 * Coordinates, the last-move highlight and legal-move marks all switched
 * off in chess preferences: the knight is picked up, but nothing marks where
 * it can go.
 */
export const PlainBoard: Story = {
  args: { position: GIUOCO, lastAction: 'a7a6' },
  decorators: [
    withChessPreferences({
      coordinates: false,
      lastMove: false,
      legalMoves: false,
    }),
  ],
  parameters: { table: { turn: 'white', moves: GIUOCO_MOVES } },
  play: async ({ canvasElement }) => {
    await pickUpKnight(canvasElement);
  },
};

/** Three moves in, on White's turn: a short record. */
export const EarlyGame: Story = {
  args: { position: ITALIAN, lastAction: 'f8c5' },
  parameters: { table: { turn: 'white', moves: ITALIAN_MOVES } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [name, side, mark] of [
      ['Bc4', 'White', '○'],
      ['Bc5', 'Black', '●'],
    ] as const) {
      const move = canvas.getByRole('button', {
        name: new RegExp(name + ', ' + side),
      });
      await expect(move.previousElementSibling).toHaveTextContent(mark);
      const swatch = canvas.getByRole('img', { name: side });
      await expect(swatch).toHaveTextContent(mark);
      const player = swatch.nextElementSibling;
      if (!player) throw new Error('Missing player beside side marker');
      const range = document.createRange();
      range.selectNodeContents(swatch);
      const ink = range.getBoundingClientRect();
      const named = player.getBoundingClientRect();
      const apart =
        ink.right <= named.left ||
        ink.bottom <= named.top ||
        named.bottom <= ink.top;
      await expect(apart).toBe(true);
    }
  },
};

/** Black's side, board turned, while White decides. */
export const WaitingForOpponent: Story = {
  args: {
    position: ITALIAN,
    lastAction: 'f8c5',
    orientation: 'black',
    interactive: false,
  },
  parameters: { table: { turn: 'white', moves: ITALIAN_MOVES } },
};

/** Black to move out of check from the bishop. */
export const InCheck: Story = {
  args: { position: CHECK, lastAction: 'f1b5', orientation: 'black' },
  parameters: {
    table: { turn: 'black', moves: CHECK_MOVES } satisfies GameTableStory,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Black pieces at the bottom/)).toBeVisible();
    await expect(canvas.getByText(/Black is in check/)).toBeVisible();
    await userEvent.click(canvas.getByText('Keyboard controls'));
    await expect(canvas.getByText(/Escape to cancel/)).toBeVisible();
  },
};

/** A watcher follows from White's side; nothing can be moved. */
export const Watching: Story = {
  args: { position: ITALIAN, lastAction: 'f8c5', interactive: false },
  parameters: {
    table: { viewer: null, turn: 'white', moves: ITALIAN_MOVES },
  },
};

/** Black checkmated White: White's side, beaten. */
export const Checkmated: Story = {
  args: { position: FOOLS_MATE, lastAction: 'd8h4', interactive: false },
  parameters: {
    table: {
      moves: FOOLS_MATE_MOVES,
      ending: { winner: 'black', reason: 'checkmate' },
    } satisfies GameTableStory,
  },
};

/** The same mate from Black's side: the board turned, and Black is told they won. */
export const CheckmateWon: Story = {
  args: {
    position: FOOLS_MATE,
    lastAction: 'd8h4',
    interactive: false,
    orientation: 'black',
  },
  parameters: {
    table: {
      moves: FOOLS_MATE_MOVES,
      ending: { winner: 'black', reason: 'checkmate' },
    } satisfies GameTableStory,
  },
};

/** Black has no legal move and is not in check: a draw. */
export const Stalemate: Story = {
  args: { position: STALEMATE, lastAction: 'c8e6', interactive: false },
  parameters: {
    table: {
      moves: STALEMATE_MOVES,
      ending: { winner: 'draw', reason: 'stalemate' },
    } satisfies GameTableStory,
  },
};

/** Only the kings are left: drawn, since neither side can checkmate. */
export const InsufficientMaterial: Story = {
  args: { position: BARE_KINGS, interactive: false },
  parameters: {
    table: {
      ending: { winner: 'draw', reason: 'insufficient material' },
    } satisfies GameTableStory,
  },
};

/** A 5+3 game: White's clock runs while White decides. */
export const Timed: Story = {
  args: { position: GIUOCO, lastAction: 'a7a6' },
  parameters: {
    table: {
      turn: 'white',
      moves: GIUOCO_MOVES,
      timed: {
        minutes: 5,
        increment: 3,
        clocks: { white: '4:12', black: '3:58' },
      },
    } satisfies GameTableStory,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('4:12')).toBeVisible();
    await expect(canvas.getByText('3:58')).toBeVisible();
  },
};

/** White moved offline: the move is held until the connection returns. */
export const MoveWaiting: Story = {
  args: { position: ITALIAN, lastAction: 'f8c5', interactive: false },
  parameters: {
    table: {
      turn: 'white',
      moves: ITALIAN_MOVES,
      connection: 'waiting',
    } satisfies GameTableStory,
  },
};

/** Offline in a game that needs the connection: nothing can be moved. */
export const ConnectionNeeded: Story = {
  args: { position: ITALIAN, lastAction: 'f8c5', interactive: false },
  parameters: {
    table: {
      turn: 'white',
      moves: ITALIAN_MOVES,
      connection: 'needed',
    } satisfies GameTableStory,
  },
};

/** Choose an underpromotion through the real board, then observe the new piece. */
export const PromotionChoice: Story = {
  args: { position: '7k/P7/8/8/8/8/8/7K w - - 0 1' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: 'a7, White pawn' }).focus();
    await userEvent.keyboard('{Enter}{ArrowUp}{Enter}');
    await expect(
      canvas.getByRole('heading', { name: 'Promote pawn' })
    ).toBeVisible();
    for (const name of ['Queen', 'Rook', 'Bishop', 'Knight']) {
      const choice = canvas.getByRole('button', { name });
      await expect(choice).toHaveTextContent(name);
      const rect = choice.getBoundingClientRect();
      await expect(rect.width).toBeGreaterThanOrEqual(44);
      await expect(rect.height).toBeGreaterThanOrEqual(44);
      await expect(rect.left).toBeGreaterThanOrEqual(0);
      await expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
      await expect(rect.top).toBeGreaterThanOrEqual(0);
      await expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
    }
    await userEvent.click(canvas.getByRole('button', { name: 'Knight' }));
    await expect(
      canvas.getByRole('button', { name: 'a8, White knight' })
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'a7, empty' })
    ).toBeVisible();
  },
};

/**
 * A pawn has reached the last rank: the promotion picker is open, offering
 * a queen, rook, bishop or knight, and nothing is sent until one is chosen.
 */
export const PromotionPicker: Story = {
  args: { position: '7k/P7/8/8/8/8/8/7K w - - 0 1' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: 'a7, White pawn' }).focus();
    await userEvent.keyboard('{Enter}{ArrowUp}{Enter}');
    await expect(
      canvas.getByRole('heading', { name: 'Promote pawn' })
    ).toBeVisible();
    await expect(args.onAction).not.toHaveBeenCalled();
  },
};

/** Offline on a phone in a local game: moves are still made on this device. */
export const OfflineMobile: Story = {
  args: {
    position: 'rnbqkbnr/ppp1pppp/3p4/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2',
    lastAction: 'd7d6',
  },
  parameters: {
    table: { turn: 'white', moves: ['d4', 'd6'], connection: 'offline-local' },
  },
};
