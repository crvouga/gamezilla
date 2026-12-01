import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  LIBRARY_STORY_ARGS,
  LIBRARY_STORY_EMPTY,
  LIBRARY_STORY_PARAMETERS,
} from './content-library-story.example';
import { PuzzlePacksHomeScreenView } from './puzzle-packs-home-screen-view';

const meta = {
  id: 'screens-puzzle-packs-home-history',
  title: 'Screens/Space/Puzzle packs/Home history',
  component: PuzzlePacksHomeScreenView,
  parameters: LIBRARY_STORY_PARAMETERS,
  args: { ...LIBRARY_STORY_ARGS, place: { screen: 'history' } },
} satisfies Meta<typeof PuzzlePacksHomeScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The person's figures, then what they left unfinished and what they solved. */
export const Populated: Story = {};

/** Nothing played yet: the figures at zero and what will appear here. */
export const Empty: Story = { args: LIBRARY_STORY_EMPTY };

/** Earlier attempts wait on a further page: the figures say there are more. */
export const MorePages: Story = {
  args: { more: { owned: false, attempts: true, published: false } },
};

/** Attempts are still arriving and none is here yet: a spinner, not the empty art. */
export const Syncing: Story = {
  args: { ...LIBRARY_STORY_EMPTY, syncing: true },
};

/** Pressing an attempt opens it at the move it was left. */
export const OpenAttempt: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('content-attempt-attempt-1')
    );
    await expect(args.onOpenAttempt).toHaveBeenCalledWith('attempt-1');
  },
};
