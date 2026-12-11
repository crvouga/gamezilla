import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { outlastLoadingDelay } from '@pkgs/ui-root-client-ts/story-time';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { REPLAY, userDetail } from './synthetic-population.example';
import { SyntheticUserReplayScreenView } from './synthetic-user-replay-screen-view';

const meta = {
  id: 'screens-admin-synthetic-user-replay',
  title: 'Screens/Admin/Synthetic user replay',
  component: SyntheticUserReplayScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['user', 'result', 'denial'] },
  },
  args: {
    user: userDetail(),
    result: null,
    onReplay: fn(async () => undefined),
  },
} satisfies Meta<typeof SyntheticUserReplayScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Before the first replay: the table says so and what replaying shows. */
export const NotReplayed: Story = {};

/** After a replay: reproduced, changed and unavailable choices. */
export const Replayed: Story = { args: { result: REPLAY } };

/** A replay that found no recorded decisions. */
export const NoDecisions: Story = {
  args: { result: { ...REPLAY, decisions: [] } },
};

const REPLAY_BUTTON = { name: 'Replay decisions' };

/** A replay is running: the button shows progress. */
export const Replaying: Story = {
  args: { onReplay: fn(() => new Promise<void>(() => undefined)) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', REPLAY_BUTTON));
    await expect(args.onReplay).toHaveBeenCalledTimes(1);
    outlastLoadingDelay(canvasElement);
    await waitFor(() =>
      expect(canvas.getByTestId('synthetic-population-replay')).toHaveAttribute(
        'aria-busy',
        'true'
      )
    );
  },
};

/** The replay failed: a toast says so and offers Try again. */
export const ReplayFailed: Story = {
  args: {
    onReplay: fn(async () => {
      throw new Error('The change could not be made. Refresh and try again.');
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', REPLAY_BUTTON));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByTestId('toast')).toHaveTextContent(
      "Couldn't replay decisions"
    );
    await expect(page.getByTestId('toast-retry')).toBeVisible();
  },
};

/** A person without replay: the denial replaces the screen. */
export const Denied: Story = {
  args: {
    user: undefined,
    denial: {
      icon: KeyRoundIcon,
      title: 'Not available',
      dataSet: {
        testid: 'synthetic-population-replay-denied',
        reason: 'not_granted',
      },
    },
  },
};
