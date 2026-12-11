import { withChessPreferences } from '@libs/chess-puzzle-client-ts/chess-puzzle-story.example';
import { COACHED_GAME_ARGS } from '@libs/game-session-client-ts/coach-review-story.example';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { withChessBoardContext } from './chess-board-story.example';
import {
  ChessCoachedGameStory,
  type CoachedArgs,
} from './chess-coach-demo.example';
import { ChessGameBoard } from './chess-game-presentation';

type Args = CoachedArgs;

const meta: Meta<Args> = {
  id: 'screens-games-chess-coach',
  title: 'Screens/Space/Coach/Playing a bot',
  component: ChessGameBoard,
  render: (args) => <ChessCoachedGameStory {...args} />,
  tags: ['autodocs', 'viewport-native-height'],
  decorators: [withChessBoardContext, withChessPreferences({})],
  parameters: { appRouter: true },
  args: {
    ...COACHED_GAME_ARGS,
    suggested: null,
    message: 'The knight comes into the game.',
    move: { label: 'Nc3', grade: 'excellent', score: '+0.9' },
  },
};
export default meta;
type Story = StoryObj<Args>;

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
