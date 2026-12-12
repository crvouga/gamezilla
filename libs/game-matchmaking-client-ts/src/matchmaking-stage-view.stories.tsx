import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { MatchmakingScreenView } from './matchmaking-screen-view';
import {
  renderStory,
  STORY_GAME,
  STORY_PARAMETERS,
  storyArgs,
  storyMoves,
} from './matchmaking-screen-view.example';

const meta = {
  id: 'screens-matchmaking-stage',
  title: 'Screens/Space/Matchmaking/Stage',
  component: MatchmakingScreenView,
  tags: ['autodocs'],
  parameters: STORY_PARAMETERS,
  render: (args) =>
    renderStory({ announcement: { title: 'Your turn.' } })(args),
  args: {
    ...storyArgs(),
    stage: 'playing',
    place: { screen: 'stage' },
    game: STORY_GAME,
  },
} satisfies Meta<typeof MatchmakingScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Matched: the seats, the board, whose turn it is, and one way to the game's commands. */
export const Matched: Story = {};

/**
 * A long name beside the turn and the side played: the name is cut short on
 * its one line, the seat keeps its height and the board its full width.
 */
export const LongName: Story = {
  render: (args) =>
    renderStory({
      ownName: 'XenaciousPuffin162',
      announcement: { title: 'Your turn.' },
    })(args),
};

/** A draw offered to the person waits for their answer under the board. */
export const DrawOffered: Story = {
  render: (args) =>
    renderStory({
      announcement: { title: 'Bob offered you a draw.', answer: true },
    })(args),
  args: { game: { ...STORY_GAME, draw: 'answer' } },
};

/** Before the first move there are no moves to list. */
export const NoMovesYet: Story = {
  render: (args) =>
    renderStory({ shown: 0, announcement: { title: 'Your turn.' } })(args),
  args: { game: { ...STORY_GAME, leave: 'abort', moves: storyMoves(0, []) } },
};

/** A game without turns has no move list, no board to flip and no one's turn. */
export const WithoutTurns: Story = {
  render: (args) =>
    renderStory({ announcement: { title: 'Game in progress.' } })(args),
  args: { title: 'Pong', game: { ...STORY_GAME, flip: null, moves: null } },
};

/** A watcher has nothing to resign or offer; the moves stay one press away. */
export const Watching: Story = {
  render: (args) =>
    renderStory({
      watching: true,
      announcement: { title: "You're watching. alice to move." },
    })(args),
  args: { game: { ...STORY_GAME, leave: null, draw: 'none' } },
};

/** Offline: commands wait for the connection; an accepted game stays here. */
export const Offline: Story = {
  args: { online: false },
  render: (args) =>
    renderStory({
      offline: true,
      announcement: { title: "Your move, once you're back online." },
    })(args),
};

/** A move was refused: the reason sits on the board. */
export const CommandRefused: Story = {
  args: { error: 'Multiplayer game could not accept that command.' },
};

/** Choosing a move opens the moves on the position after it. */
export const OpenMove: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('multiplayer-move-2'));
    await expect(args.commands.chooseMove).toHaveBeenCalledWith(2);
    await expect(
      await canvas.findByTestId('multiplayer-review-back')
    ).toBeVisible();
  },
};

/** Offering a draw and resigning are one press from the board. */
export const OfferDrawNow: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('multiplayer-offer-draw'));
    await expect(args.commands.offerDraw).toHaveBeenCalled();
    await userEvent.click(await canvas.findByTestId('multiplayer-resign'));
    await expect(args.commands.ask).toHaveBeenCalledWith('resign');
  },
};

export const ReviewMoves: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('multiplayer-open-moves'));
    await expect(
      await canvas.findByTestId('multiplayer-review-back')
    ).toBeVisible();
  },
};

/** The opponent's turn: their seat is the live one and the board waits. */
export const OpponentsTurn: Story = {
  render: (args) =>
    renderStory({
      announcement: { title: "Your opponent's turn.", emphasis: 'thinking' },
    })(args),
};

/** The person offered a draw: the offer is held in the bar, waiting for an answer. */
export const DrawOfferSent: Story = {
  render: (args) =>
    renderStory({
      announcement: {
        title: "Your opponent's turn.",
        detail: 'You offered a draw.',
        emphasis: 'thinking',
      },
    })(args),
  args: { game: { ...STORY_GAME, draw: 'offered' } },
};

/** At a bigger table a draw needs everyone: the bar counts who has agreed. */
export const DrawVotes: Story = {
  render: (args) =>
    renderStory({
      announcement: {
        title: "Bob's turn.",
        detail: 'Draw offered (2 of 4 agreed).',
        emphasis: 'thinking',
      },
    })(args),
  args: {
    title: 'Hearts',
    game: {
      ...STORY_GAME,
      players: 4,
      draw: 'offered',
      drawVotes: { agreed: 2, total: 4 },
    },
  },
};

/** The person's clock is nearly used up: it turns red and the turn line warns. */
export const ClockLow: Story = {
  render: (args) =>
    renderStory({
      lowClock: true,
      announcement: { title: 'Your turn.', tone: 'warning' },
    })(args),
};

/** The opponent lost their connection: the clocks pause until they return. */
export const OpponentDisconnected: Story = {
  render: (args) =>
    renderStory({
      announcement: {
        title: "Multiplayer clocks are paused. Your opponent's turn.",
        emphasis: 'thinking',
      },
    })(args),
};
