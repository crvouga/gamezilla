import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { onBoard } from './game-frame-board.example';
import { FRAME_NO_PLAY } from './game-frame-empty';
import {
  AVERY,
  BOT,
  FRAME_CONTROLS_EXCLUDE,
  frameArgs,
  JORDAN,
  MID_GAME_MOVES,
  MORGAN,
  FRAME_PLAYING as PLAYING,
  person,
  playSeat,
  record,
  seat,
  status,
  WATCHED_LINEUP,
} from './game-frame-story.example';
import { StoryOtherGame } from './game-session-other-game.example';
import { PlayBotsScreenView } from './play-bots-screen-view';
import { PlayFriendScreenView } from './play-friend-screen-view';

const meta = {
  id: 'screens-game-sessions-stage-menu',
  title: 'Screens/Space/Game sessions/Stage menu',
  component: PlayFriendScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: FRAME_CONTROLS_EXCLUDE },
  },
  args: { ...frameArgs(), ...PLAYING, place: { screen: 'commands' } },
  render: (args) => onBoard(MID_GAME_MOVES)(args),
} satisfies Meta<typeof PlayFriendScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A player's commands: offer a draw, look back, and apart from them, resign. */
export const Player: Story = {};

const HOST_AGAINST_BOT = {
  play: { ...FRAME_NO_PLAY, canResign: true, canCancel: true },
};

/** The host of a game against a bot: no draw to offer, and cancelling beside resigning. */
export const HostAgainstBot: Story = { args: HOST_AGAINST_BOT };

/** The viewer declined a draw: offering waits until after their next move, and the row says so. */
export const DrawDeclined: Story = {
  args: { play: { ...FRAME_NO_PLAY, offerAgainLater: true, canResign: true } },
};

/** Before the first move there is nothing to review yet. */
export const NoMovesYet: Story = { args: { record: record([]) } };

/** A watcher has only looking back. */
export const Watcher: Story = {
  args: {
    viewerSide: null,
    status: status({ lineup: WATCHED_LINEUP, emphasis: 'neutral' }),
    table: {
      shape: 'strip',
      near: playSeat(MORGAN, { deciding: true }),
      others: [playSeat(JORDAN)],
    },
    play: FRAME_NO_PLAY,
  },
};

/** A refused command stays on the menu, with the reason and every row to try again. */
export const CommandRefused: Story = {
  args: { error: 'A draw has already been offered.' },
};

/** Offering a draw sends it and returns to the board. */
export const OfferDraw: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('game-session-offer'));
    await expect(args.onChoose).toHaveBeenCalledWith({ operation: 'offer' });
    await expect(
      await canvas.findByTestId('game-session-content')
    ).toBeVisible();
  },
};

/** Resigning asks first: the question, with nothing chosen yet. */
export const ConfirmResign: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByTestId('game-session-resign'));
    await canvas.findByText(/^You lose this game\./);
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};

/** Confirming finishes the game with its record kept. */
export const ResignConfirmed: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByTestId('game-session-resign'));
    await userEvent.click(
      await canvas.findByTestId('game-session-resign-confirm')
    );
    await expect(args.onChoose).toHaveBeenCalledWith({ operation: 'resign' });
  },
};

/** Cancelling a game under way asks first: it ends for everyone, with no result. */
export const ConfirmCancelGame: Story = {
  args: HOST_AGAINST_BOT,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByTestId('game-session-cancel'));
    await canvas.findByText(/^The game ends for everyone/);
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};

/** Resigning at a bigger table asks first: the round ends in a draw for everyone. */
export const ConfirmResignFourPlayers: Story = {
  args: {
    sides: ['white', 'black', 'red', 'blue'],
    table: {
      shape: 'rail',
      near: playSeat(AVERY, { deciding: true }),
      others: [
        playSeat(JORDAN),
        playSeat(seat('red', person('morgan'), 'morgan')),
        playSeat(seat('blue', person('robin'), 'robin')),
      ],
    },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByTestId('game-session-resign'));
    await canvas.findByText(/^The round will end in a draw/);
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};

/**
 * The person opened Quoridor while a game of Connect Four is under way: the
 * game menu says why that game is shown and what has to happen first.
 */
export const OtherGameUnderWay: Story = {
  render: (args) => (
    <StoryOtherGame
      opened="Quoridor"
      shown="Connect Four"
      situation={{ kind: 'under-way' }}
    >
      {(notice) => onBoard(MID_GAME_MOVES)({ ...args, otherGame: notice })}
    </StoryOtherGame>
  ),
};

/** Play Bots' game menu: resign or cancel, and looking back, with no draw to offer. */
export const BotGameMenu: Story = {
  args: {
    status: status({
      lineup: 'Red circle: avery. Yellow diamond: Bot (medium).',
    }),
    table: {
      shape: 'strip',
      near: playSeat(AVERY, { deciding: true }),
      others: [playSeat(BOT)],
    },
    play: { ...FRAME_NO_PLAY, canResign: true, canCancel: true },
  },
  render: (args) => onBoard(MID_GAME_MOVES, PlayBotsScreenView)(args),
};
