import { chessTurnGame } from '@libs/chess-game-shared-ts/chess-game';
import { withChessPreferences } from '@libs/chess-puzzle-client-ts/chess-puzzle-story.example';
import {
  COACHED_GAME_ARGS,
  type CoachedGameStoryArgs,
  renderCoachedGame,
} from '@libs/game-session-client-ts/coach-review-story.example';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { withChessBoardContext } from './chess-board-story.example';
import { ChessGameBoard } from './chess-game-presentation';

const ACTIONS = [
  'e2e4',
  'e7e5',
  'g1f3',
  'd7d6',
  'f1c4',
  'c8g4',
  'b1c3',
  'g7g6',
];
const MOVES = chessTurnGame.rules.moves(
  chessTurnGame.rules.initial(),
  '',
  ACTIONS
);

type Args = CoachedGameStoryArgs & { readonly suggested: string | null };

const meta = {
  id: 'screens-games-chess-coach',
  title: 'Screens/Space/Coach/Playing a bot',
  tags: ['autodocs', 'viewport-native-height'],
  decorators: [withChessBoardContext, withChessPreferences({})],
  parameters: { appRouter: true },
  args: {
    ...COACHED_GAME_ARGS,
    suggested: null,
    message: 'The knight comes into the game.',
    move: { label: 'Nc3', grade: 'excellent', score: '+0.9' },
  },
  render: (args) =>
    renderCoachedGame(
      {
        title: 'Chess',
        moves: MOVES.map((move) => move.label),
        board: (
          <ChessGameBoard
            position={MOVES.at(-1)?.after ?? ''}
            lastAction={ACTIONS.at(-1) ?? null}
            suggested={args.suggested}
            orientation="white"
            interactive
            sound={false}
            syncKey={0}
            onAction={() => undefined}
            testId="coach-board"
            setup={null}
            hand={null}
            committed={[]}
            commitment={null}
          />
        ),
      },
      args
    ),
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The coach says what it thought of the last move, with its grade and where the game stands. */
export const LastMove: Story = {
  play: async ({ args, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByTestId('play-bots-hint'));
    await expect(args.onHint).toHaveBeenCalled();
  },
};

/** Before the first move. */
export const GameStart: Story = {
  args: { message: 'Good luck! Ask me for a hint any time.', move: null },
};

/** The coach is still looking at the move just played. */
export const Thinking: Story = {
  args: { message: '', move: null, thinking: true },
};

/** A slip: what it lost, and what was better. */
export const Slip: Story = {
  args: {
    message: 'This leaves the queen on d1 undefended. h3 was stronger.',
    move: { label: 'Nc3', grade: 'blunder', score: '-6.2' },
  },
};

/** Something of the player's is in danger, said before they move. */
export const Warning: Story = {
  args: {
    message: 'Careful: your knight on f3 is attacked and nothing defends it.',
    move: null,
    mood: 'concerned',
  },
};

/** The first hint only points: which piece to look at. */
export const HintNudge: Story = {
  args: { message: 'Your knight on f3 can win something.', move: null },
};

/** Asked again, the hint is the move itself, drawn on the board. */
export const HintMove: Story = {
  args: {
    message: "I'd play Nxe5. That wins the pawn for free.",
    move: null,
    suggested: 'f3e5',
    canHint: false,
  },
};

/** The coach is hidden: the game's own status line is back. */
export const Hidden: Story = { args: { on: false } };
