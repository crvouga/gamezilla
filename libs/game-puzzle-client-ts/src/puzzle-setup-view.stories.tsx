import { ClockIcon } from '@pkgs/ui-root-client-ts/icons';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { STORY_FEED, STORY_FEED_CONFIG } from './puzzle-screen-story.example';
import { PuzzleSetupView } from './puzzle-setup-view';

const meta = {
  id: 'screens-puzzles-setup',
  title: 'Screens/Space/Puzzles/Setup',
  component: PuzzleSetupView,
  tags: ['autodocs'],
  parameters: { controls: { exclude: ['feed', 'denial', 'notices', 'probe'] } },
  args: {
    stage: 'ready',
    feed: STORY_FEED,
    allowanceLabel: '',
    onStart: fn(),
    onIncludeAllPuzzles: fn(),
  },
} satisfies Meta<typeof PuzzleSetupView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A puzzle is picked: the settings, and Start. */
export const Ready: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('chess-puzzle-start'));
    await expect(args.onStart).toHaveBeenCalled();
  },
};

/** A pick is pending: Start waits. */
export const Loading: Story = { args: { stage: 'loading' } };

/** Nothing synced and no connection: the feed waits to come back online. */
export const Offline: Story = { args: { stage: 'offline' } };

/** The rated limit is reached: the denial says what unlocks more. */
export const RatedLimitDenied: Story = {
  args: {
    stage: 'limited',
    allowanceLabel: '0 rated puzzles remaining today',
    denial: {
      icon: ClockIcon,
      title: "You've hit today's puzzle limit",
      body: 'Resets in 5 hours.',
      action: { label: 'See plans', onPress: fn() },
      dataSet: { testid: 'chess-puzzle-limit', reason: 'quota_exhausted' },
    },
  },
};

/** Every matching puzzle is played: including played puzzles widens the feed. */
export const Empty: Story = {
  args: {
    stage: 'empty',
    feed: { ...STORY_FEED, config: { ...STORY_FEED_CONFIG, themes: ['mate'] } },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('chess-puzzle-empty-pool-action')
    );
    await expect(args.onIncludeAllPuzzles).toHaveBeenCalled();
  },
};

/** "Failed" history with nothing failed yet: the feed explains why it is empty. */
export const EmptyNoFailedYet: Story = {
  args: {
    stage: 'empty',
    feed: {
      ...STORY_FEED,
      config: { ...STORY_FEED_CONFIG, historyFilter: 'failed' },
    },
  },
};

/** A custom target: a fixed rating, whatever the player's own. */
export const CustomTarget: Story = {
  args: {
    feed: {
      ...STORY_FEED,
      config: { ...STORY_FEED_CONFIG, mode: 'custom', customRating: 1850 },
      target: 1850,
    },
  },
};

/** Spectating before the host starts: waiting for the host, nothing to set. */
export const WaitingForHost: Story = { args: { stage: 'waiting' } };
