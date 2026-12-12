import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { MatchmakingScreenView } from './matchmaking-screen-view';
import {
  renderStory,
  STORY_GAME,
  STORY_PARAMETERS,
  storyArgs,
} from './matchmaking-screen-view.example';

const meta = {
  id: 'screens-matchmaking-private-setup',
  title: 'Screens/Space/Matchmaking/Private setup',
  component: MatchmakingScreenView,
  tags: ['autodocs'],
  parameters: STORY_PARAMETERS,
  render: (args) =>
    renderStory({
      shown: 0,
      announcement: { title: 'Choose your private setup.' },
      setup: { status: 'Your private setup is incomplete.', choosing: true },
    })(args),
  args: {
    ...storyArgs(),
    title: 'Battleship',
    stage: 'setup',
    place: { screen: 'private-setup' },
    game: { ...STORY_GAME, leave: 'abort', flip: null, moves: null },
  },
} satisfies Meta<typeof MatchmakingScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Choosing: the person's own setup, its two commands and who is ready. */
export const Choosing: Story = {};

/** Chosen: waiting for the other player, with nothing left to arrange. */
export const Waiting: Story = {
  render: (args) =>
    renderStory({
      shown: 0,
      announcement: { title: "Waiting for the other player's setup." },
      setup: { status: 'You are ready. Waiting for the other player.' },
    })(args),
};

/** A watcher sees who is ready, never a setup. */
export const Watching: Story = {
  render: (args) =>
    renderStory({
      shown: 0,
      watching: true,
      announcement: { title: 'Watching multiplayer Battleship.' },
      setup: { status: 'The players are choosing their private setups.' },
    })(args),
  args: {
    game: { ...STORY_GAME, leave: null, draw: 'none', flip: null, moves: null },
  },
};

/** Offline: the setup holds still until the connection returns. */
export const Offline: Story = { args: { online: false } };

/** The game's commands are one press away while setups are chosen. */
export const OpenCommands: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('multiplayer-open-commands')
    );
    await expect(await canvas.findByTestId('multiplayer-abort')).toBeVisible();
  },
};
