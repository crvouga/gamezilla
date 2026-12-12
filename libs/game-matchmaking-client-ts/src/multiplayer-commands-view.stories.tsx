import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { MatchmakingScreenView } from './matchmaking-screen-view';
import {
  renderStory,
  STORY_GAME,
  STORY_PARAMETERS,
  storyArgs,
  storyCommands,
  storyMoves,
} from './matchmaking-screen-view.example';

const meta = {
  id: 'screens-matchmaking-stage-menu',
  title: 'Screens/Space/Matchmaking/Stage menu',
  component: MatchmakingScreenView,
  tags: ['autodocs'],
  parameters: STORY_PARAMETERS,
  render: (args) => renderStory()(args),
  args: {
    ...storyArgs(),
    stage: 'playing',
    place: { screen: 'commands' },
    game: STORY_GAME,
  },
} satisfies Meta<typeof MatchmakingScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The game's commands, one row each, the one that ends the game apart. */
export const Commands: Story = {};

const ONE_MOVE_IN = {
  render: (args) => renderStory({ shown: 1 })(args),
  args: { game: { ...STORY_GAME, leave: 'abort', moves: storyMoves(1, [3]) } },
} satisfies Story;

/** Before both have moved, leaving the game is aborting it. */
export const BeforeTheFirstMoves: Story = ONE_MOVE_IN;

/** A watcher can turn their own board and step through the moves, nothing more. */
export const Watching: Story = {
  args: { game: { ...STORY_GAME, leave: null, draw: 'none' } },
};

/** While private setups are chosen the moves cannot be stepped through yet. */
export const DuringSetup: Story = {
  args: { stage: 'setup', game: { ...STORY_GAME, leave: 'abort', flip: null } },
};

/** Offline: commands wait for the connection. */
export const Offline: Story = { args: { online: false } };

/** The draw offer was refused: the person stays here and the reason sits above. */
export const CommandRefused: Story = {
  args: { error: 'Multiplayer game could not accept that command.' },
};

function pressThenConfirmationShows(testId: string) {
  return async ({
    canvasElement,
  }: {
    readonly canvasElement: HTMLElement;
  }): Promise<void> => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId(testId));
    await expect(
      await within(canvasElement.ownerDocument.body).findByTestId(
        'multiplayer-confirm'
      )
    ).toBeVisible();
  };
}

/** Resigning asks first, over the menu it was asked from; the opponent wins. */
export const ConfirmResign: Story = {
  play: pressThenConfirmationShows('multiplayer-resign'),
};

/** Resigning a bigger game draws the round for everyone. */
export const ConfirmResignManyPlayers: Story = {
  args: { manyPlayers: true },
  play: pressThenConfirmationShows('multiplayer-resign'),
};

/** Aborting before the first moves ends the game with no result. */
export const ConfirmAbort: Story = {
  ...ONE_MOVE_IN,
  play: pressThenConfirmationShows('multiplayer-abort'),
};

/** Offering a draw sends it and returns to the game. */
export const OfferDraw: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('multiplayer-offer-draw'));
    await expect(args.commands.offerDraw).toHaveBeenCalled();
    await expect(args.onBack).toHaveBeenCalled();
  },
};

/** Resigning only asks: nothing is sent until the person confirms. */
export const AskToResign: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('multiplayer-resign'));
    await expect(args.commands.ask).toHaveBeenCalledWith('resign');
    await expect(args.onConfirm).not.toHaveBeenCalled();
  },
};

/** A draw the person offered waits for the opponent's answer, held in the menu. */
export const DrawOfferWaiting: Story = {
  args: { game: { ...STORY_GAME, draw: 'offered' } },
};

/** At a bigger table the menu counts who has agreed to the draw. */
export const DrawVotes: Story = {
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

/** The board was flipped: the row says the other side is shown. */
export const BoardFlipped: Story = {
  args: { game: { ...STORY_GAME, flip: { flipped: true } } },
};

/** Offering a draw is on its way: the row spins and the menu waits. */
export const OfferDrawSending: Story = {
  args: {
    commands: {
      ...storyCommands(),
      offerDraw: () => new Promise<void>(() => undefined),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('multiplayer-offer-draw'));
    await expect(
      await canvas.findByRole('status', { name: 'Sending' })
    ).toBeInTheDocument();
  },
};
