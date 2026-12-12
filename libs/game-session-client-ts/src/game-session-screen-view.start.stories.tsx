import { GameSetupModeContext } from '@libs/spaces-client-ts/game-setup-mode';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { FrameStory } from './game-frame-board.example';
import {
  FRAME_CONTROLS_EXCLUDE,
  frameArgs,
  PEOPLE,
} from './game-frame-story.example';
import { StoryOtherGame } from './game-session-other-game.example';
import { PlayBotsScreenView } from './play-bots-screen-view';
import { PlayFriendScreenView } from './play-friend-screen-view';

const meta = {
  id: 'screens-game-sessions-home',
  title: 'Screens/Space/Game sessions/Home',
  component: PlayFriendScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: FRAME_CONTROLS_EXCLUDE },
  },
  args: frameArgs(),
  render: (args) => <FrameStory {...args} />,
} satisfies Meta<typeof PlayFriendScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** No game yet: the people in the space, each one press from a game with them, over Open table. */
export const NoGame: Story = {};

/** Pressing a person opens a table and invites them, in one press. */
export const ChallengePerson: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const people = await canvas.findAllByTestId('play-friend-challenge');
    await expect(people).toHaveLength(2);
    await userEvent.click(present(people[0], 'first challenge row'));
    await expect(args.onChallenge).toHaveBeenCalledTimes(1);
    await expect(args.onChallenge).toHaveBeenCalledWith(PEOPLE.jordan);
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};

/** Alone in the space: the list says so, and Open table is the way on. */
export const NobodyElse: Story = {
  args: { opponents: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('play-friend-nobody')).toBeVisible();
    await expect(canvas.getByTestId('game-session-create')).toBeVisible();
  },
};

/** Long usernames end in an ellipsis and never push the invitation mark off the row. */
export const LongNames: Story = {
  args: {
    opponents: [
      {
        person: PEOPLE.jordan,
        plainName: 'jordan_plays_every_single_evening_without_fail',
        disabled: false,
      },
      { person: PEOPLE.morgan, plainName: 'morgan', disabled: false },
      {
        person: PEOPLE.robin,
        plainName: 'robin_the_extraordinarily_patient',
        disabled: false,
      },
    ],
  },
};

/** Someone who opens tables but may not invite sees no list: Open table alone. */
export const MayNotInvite: Story = {
  args: { opponents: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('play-friend-opponents')).toBeNull();
    await expect(canvas.getByTestId('game-session-create')).toBeVisible();
  },
};

/** No game yet, for a bigger game: the second choice plays against bots. */
export const NoGameManyPlayers: Story = {
  args: { sides: ['white', 'black', 'red', 'blue'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('game-session-create')).toBeVisible();
  },
};

/** No game yet, and the person may not create one: they wait for the creator. */
export const WaitingForCreator: Story = { args: { canCreate: false } };

/** Offline before a game: creating one needs the connection, and says so. */
export const ConnectionNeeded: Story = { args: { connection: 'needed' } };

/** Creating a game was refused: the reason floats over the screen as a toast, with both ways to try again still in place. */
export const ChoiceRefused: Story = {
  args: { error: 'The host is offline.' },
};

/** Someone who may not watch this space's games sees the way forward instead. */
export const Denied: Story = {
  args: {
    denial: {
      icon: KeyRoundIcon,
      title: 'Join this space to watch its games',
      body: 'Games in a space are for the people in it.',
      action: { label: 'Join space', onPress: fn() },
      dataSet: { testid: 'game-session-denial', reason: 'not_granted' },
    },
  },
};

/**
 * Playing a bot is one press: Start game creates the game with a bot in
 * every other seat, makes its creator ready and starts. Opening the screen
 * creates nothing.
 */
export const PlayBot: Story = {
  render: (args) => <FrameStory {...args} view={PlayBotsScreenView} />,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('game-session-start'));
    await expect(args.onStartBots).toHaveBeenCalledTimes(1);
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};

/** The bots, the clock and the rules are one quiet press away, before anything starts. */
export const PlayBotChangeOptions: Story = {
  render: (args) => <FrameStory {...args} view={PlayBotsScreenView} />,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('game-session-create'));
    await expect(args.onChoose).toHaveBeenCalledWith({
      operation: 'create',
      mode: 'vs-bot',
    });
    await expect(args.onStartBots).not.toHaveBeenCalled();
  },
};

/** A game whose player arranges a private setup opens its set-up first. */
export const PlayBotArrangesFirst: Story = {
  args: { quickStart: false },
  render: (args) => <FrameStory {...args} view={PlayBotsScreenView} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('game-session-create')).toBeVisible();
    await expect(canvas.queryByTestId('game-session-start')).toBeNull();
  },
};

/** Starting against bots was refused: the reason stays, and Start game tries again. */
export const PlayBotRefused: Story = {
  args: { error: 'The host is offline.' },
  render: (args) => <FrameStory {...args} view={PlayBotsScreenView} />,
};

/**
 * Quoridor's King of the Hill chosen before the table opens: the host sees
 * the mode they picked beside the one command that opens the table.
 */
export const KingOfTheHill: Story = {
  parameters: {
    storyRoute: {
      pathname: '/space/story-room',
      tab: false,
      spaceBody: 'shell',
      spaceTitle: 'Quoridor: King of the Hill',
    },
  },
  args: {
    title: 'Quoridor: King of the Hill',
    goal: 'Reach the central hill first. Walls slow the others down.',
    sides: ['white', 'black', 'red', 'blue'],
  },
  render: (args) => (
    <GameSetupModeContext
      value={{
        segments: [
          { key: 'classic', label: 'Classic' },
          { key: 'hill', label: 'King of the Hill' },
        ],
        selected: 'hill',
        onSelect: fn(),
      }}
    >
      <FrameStory {...args} />
    </GameSetupModeContext>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('radio', { name: 'King of the Hill' })
    ).toBeChecked();
    await expect(canvas.getByTestId('game-session-create')).toBeVisible();
  },
};

/** Playing bots needs the host: someone who may not start a game waits for them. */
export const PlayBotWaitingForHost: Story = {
  args: { canCreate: false },
  render: (args) => <FrameStory {...args} view={PlayBotsScreenView} />,
};

/**
 * A bot game is still being set up in the space: Play a Friend says it has
 * to be finished or cancelled before a table for friends opens.
 */
export const BotGameElsewhere: Story = {
  render: (args) => (
    <StoryOtherGame
      opened="Connect Four"
      shown="Connect Four"
      situation={{ kind: 'elsewhere', mode: 'vs-bot' }}
    >
      {(notice) => <FrameStory {...args} otherGame={notice} />}
    </StoryOtherGame>
  ),
};

/**
 * A table for friends is still being set up in the space: Play Bots says it
 * has to be finished or cancelled before a bot game starts.
 */
export const FriendTableElsewhere: Story = {
  render: (args) => (
    <StoryOtherGame
      opened="Connect Four"
      shown="Connect Four"
      situation={{ kind: 'elsewhere', mode: 'vs-human' }}
    >
      {(notice) => (
        <FrameStory {...args} view={PlayBotsScreenView} otherGame={notice} />
      )}
    </StoryOtherGame>
  ),
};
