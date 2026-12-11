import { withChessPreferences } from '@libs/chess-puzzle-client-ts/chess-puzzle-story.example';
import { COACHED_GAME_ARGS } from '@libs/game-session-client-ts/coach-review-story.example';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { withChessBoardContext } from './chess-board-story.example';
import {
  ChessCoachedGameStory,
  ChessLiveCoachStory,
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
    message: 'Nearly there. Bring out the last of your pieces.',
    move: null,
  },
};
export default meta;
type Story = StoryObj<Args>;

/** A game starts with a hello. */
export const GameStart: Story = {
  args: {
    message: "Good to see you. I'll speak up when something matters.",
    move: null,
    mood: 'pleased',
  },
};

/** Most moves need no comment: what to aim for stays up, and nothing is announced. */
export const Quiet: Story = {
  args: {
    message: 'Nearly there. Bring out the last of your pieces.',
    move: null,
    mood: 'calm',
    hushed: true,
  },
};

/** The bot slipped: the coach points out that there is a chance, not what it is. */
export const Chance: Story = {
  args: {
    message: "They've left something loose. Can you find it?",
    move: { label: 'g6', grade: 'inaccuracy', score: '+0.9' },
    mood: 'surprised',
  },
  play: async ({ args, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByTestId('play-bots-hint'));
    await expect(args.onHint).toHaveBeenCalled();
  },
};

/** A move worth praising, with its grade and where the game stands. */
export const Praise: Story = {
  args: {
    message: 'Great find. Nothing else I can see comes close.',
    move: { label: 'Nc3', grade: 'great', score: '+1.4' },
    mood: 'pleased',
  },
};

/** A slip: what went wrong, said once. */
export const Slip: Story = {
  args: {
    message: 'You were well ahead. That lets them back in.',
    move: { label: 'Nc3', grade: 'mistake', score: '0.0' },
    mood: 'concerned',
  },
};

/** Something urgent, said before the player moves. */
export const Warning: Story = {
  args: {
    message: "Careful: they're threatening checkmate. Deal with that first.",
    move: null,
    mood: 'alarmed',
  },
};

/** The first hint is an idea. */
export const HintIdea: Story = {
  args: {
    message: 'One move here attacks two things at once.',
    move: null,
    mood: 'thinking',
  },
};

/** The second is where to look. */
export const HintPiece: Story = {
  args: {
    message: 'Look at your knight on f3.',
    move: null,
    mood: 'curious',
  },
};

/** The third is the move itself, drawn on the board, and what it does. */
export const HintMove: Story = {
  args: {
    message: 'Try Nxe5. It wins the pawn on e5.',
    move: null,
    mood: 'pleased',
    suggested: 'f3e5',
    canHint: false,
  },
};

/**
 * The real coach following a whole game: most moves pass without a word.
 * `everyMs` plays it out.
 */
export const WholeGame: StoryObj<typeof ChessLiveCoachStory> = {
  render: (args) => <ChessLiveCoachStory {...args} />,
  args: { from: 0, everyMs: 4000 },
};
