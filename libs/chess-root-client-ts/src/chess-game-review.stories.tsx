import { chessTurnGame } from '@libs/chess-game-shared-ts/chess-game';
import { withChessPreferences } from '@libs/chess-puzzle-client-ts/chess-puzzle-story.example';
import {
  type CoachReviewStoryArgs,
  renderCoachedResult,
  renderCoachReview,
} from '@libs/game-session-client-ts/coach-review-story.example';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { withChessBoardContext } from './chess-board-story.example';
import { chessCoach } from './chess-coach';
import { ChessGameBoard } from './chess-game-presentation';

const MOVES = [
  'e2e4',
  'e7e5',
  'g1f3',
  'd7d6',
  'f1c4',
  'c8g4',
  'b1c3',
  'g7g6',
  'f3e5',
  'g4d1',
  'c4f7',
  'e8e7',
  'c3d5',
];

const GAME = {
  title: 'Chess',
  coach: chessCoach,
  moves: chessTurnGame.rules.moves(chessTurnGame.rules.initial(), '', MOVES),
  board: (shown: {
    readonly position: string;
    readonly lastAction: string | null;
    readonly suggested: string | null;
  }) => (
    <ChessGameBoard
      {...shown}
      orientation="white"
      interactive={false}
      sound={false}
      syncKey={0}
      onAction={() => undefined}
      testId="review-board"
      setup={null}
      hand={null}
      committed={[]}
      commitment={null}
    />
  ),
};

const meta = {
  id: 'screens-games-chess-review',
  title: 'Screens/Space/Coach/Game review',
  tags: ['autodocs', 'viewport-native-height'],
  decorators: [withChessBoardContext, withChessPreferences({})],
  parameters: { appRouter: true },
  args: { ply: 13, report: false },
  render: (args) => renderCoachReview(GAME, args),
} satisfies Meta<CoachReviewStoryArgs>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The review opens on the coach's report: how it went, the swing of the game and every grade. */
export const Report: Story = { args: { report: true } };

/** The coach is still reading the game; the report fills in as it goes. */
export const Reading: Story = { args: { report: true, read: 6 } };

/** Before the first move. */
export const Start: Story = { args: { ply: 0 } };

/** A book move, named by its opening. */
export const BookMove: Story = { args: { ply: 2 } };

/** A slip, with what was better. */
export const Slip: Story = { args: { ply: 10 } };

/** A brilliant move. */
export const Brilliant: Story = { args: { ply: 9 } };

/** The last move of the game. */
export const FinalMove: Story = { args: { ply: 13 } };

/** The better move, drawn on the board before the one that was played. */
export const BetterMove: Story = {
  args: { ply: 10 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('coach-review-best'));
    await expect(
      await canvas.findByText(/was the better move/)
    ).toBeInTheDocument();
  },
};

/** The game has just ended: the coach's word on it is on the result card. */
export const Result: Story = {
  render: () => renderCoachedResult(GAME, MOVES.length),
};
