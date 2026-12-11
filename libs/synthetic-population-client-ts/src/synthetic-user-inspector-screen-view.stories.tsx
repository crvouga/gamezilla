import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { outlastLoadingDelay } from '@pkgs/ui-root-client-ts/story-time';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SNAPSHOT, userDetail } from './synthetic-population.example';
import { SyntheticUserInspectorScreenView } from './synthetic-user-inspector-screen-view';

const meta = {
  id: 'screens-admin-synthetic-user-inspector',
  title: 'Screens/Admin/Synthetic user inspector',
  component: SyntheticUserInspectorScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['user', 'snapshot', 'denial'] },
  },
  args: {
    user: userDetail(),
    snapshot: SNAPSHOT,
    loading: false,
    failed: false,
    onRefresh: fn(),
    onInspect: fn(async () => undefined),
  },
} satisfies Meta<typeof SyntheticUserInspectorScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A current capture: route, controls, recent actions and sanitized markup. */
export const Captured: Story = {};

/** No capture for this session yet: only the request. */
export const NotCaptured: Story = { args: { snapshot: null } };

/** A later read failed: the capture stays, with a retry above it. */
export const Failed: Story = { args: { failed: true } };

/** The first read is under way: the header's Refresh shows it. */
export const Loading: Story = {
  args: { user: undefined, snapshot: null, loading: true },
};

/** The first read failed: only the retry and the request for a capture. */
export const FailedFirstRead: Story = {
  args: { user: undefined, snapshot: null, failed: true },
};

const CAPTURE = { name: 'Capture live DOM' };

/** A capture was asked for and is on its way: the button shows progress. */
export const CaptureRequesting: Story = {
  args: {
    snapshot: null,
    onInspect: fn(() => new Promise<void>(() => undefined)),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', CAPTURE));
    await expect(args.onInspect).toHaveBeenCalledTimes(1);
    outlastLoadingDelay(canvasElement);
    await waitFor(() =>
      expect(
        canvas.getByTestId('synthetic-population-inspect')
      ).toHaveAttribute('aria-busy', 'true')
    );
  },
};

/** The capture request went through: a toast says so. */
export const CaptureRequested: Story = {
  args: { snapshot: null },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', CAPTURE));
    await expect(args.onInspect).toHaveBeenCalledTimes(1);
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByTestId('toast')).toHaveTextContent(
      'Capture requested'
    );
  },
};

/** The capture request was refused: a toast says so and offers Try again. */
export const CaptureFailed: Story = {
  args: {
    snapshot: null,
    onInspect: fn(async () => {
      throw new Error('You are offline. Reconnect and try again.');
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', CAPTURE));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByTestId('toast')).toHaveTextContent(
      "Couldn't request a capture"
    );
    await expect(page.getByTestId('toast-retry')).toBeVisible();
  },
};

/** A person without inspect: the denial replaces the screen. */
export const Denied: Story = {
  args: {
    user: undefined,
    snapshot: null,
    denial: {
      icon: KeyRoundIcon,
      title: 'Not available',
      dataSet: {
        testid: 'synthetic-population-inspect-denied',
        reason: 'not_granted',
      },
    },
  },
};
