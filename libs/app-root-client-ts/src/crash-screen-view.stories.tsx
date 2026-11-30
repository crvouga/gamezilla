import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { CrashScreenView } from './crash-screen-view';

const meta = {
  id: 'screens-shell-crash',
  title: 'Screens/Shell/Crash',
  component: CrashScreenView,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: {
    recovery: 'retry',
    message:
      'useAuthModals: AuthModalsProvider missing — wrap with AppProviders',
    copyPhase: 'idle',
    onTryAgain: fn(),
    onGoToSpaces: fn(),
    onReload: fn(),
    onCopy: fn(),
    onReportBug: fn(),
  },
} satisfies Meta<typeof CrashScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A screen crashed before telemetry answered: recovery first, no reference. */
export const Crashed: Story = {};

/** A failed route download needs a fresh document, once connectivity returns. */
export const ModuleDownloadFailed: Story = {
  args: {
    recovery: 'reload',
    message:
      'Failed to fetch dynamically imported module: /assets/space-BtVpUQ6M.js',
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('button', { name: 'Try again' })
    ).toBeNull();
    const reload = await canvas.findByRole('button', { name: 'Reload app' });
    await userEvent.click(reload);
    await expect(args.onReload).toHaveBeenCalledOnce();
    await expect(args.onTryAgain).not.toHaveBeenCalled();
  },
};

/** Telemetry reported the crash: its reference is shown and copied. */
export const WithReference: Story = {
  args: { reference: '4bf92f3577b34da6a3ce929d0e0e4736' },
};

/** The clipboard write is in flight; Copy error is disabled meanwhile. */
export const Copying: Story = { args: { copyPhase: 'pending' } };

/** The details were copied; the button and the status say so. */
export const Copied: Story = { args: { copyPhase: 'copied' } };

/** The clipboard refused; the status offers retrying or selecting the text. */
export const CopyFailed: Story = { args: { copyPhase: 'error' } };

/** A long message wraps and scrolls inside the disclosed details. */
export const LongMessageDetails: Story = {
  args: {
    message: `TypeError: Cannot read properties of undefined (reading 'board') ${'while rendering the puzzle feed after a sync rebase; '.repeat(12)}`,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const disclosure = await canvas.findByRole('button', {
      name: 'Error details',
    });
    await userEvent.click(disclosure);
    const details = await canvas.findByRole('region', {
      name: 'Error message',
    });
    // regression: crash-details-asserted-before-fade-in
    // The body enters from its transparent starting style (`.disclosurePanel`).
    await waitFor(() => expect(details).toBeVisible());
  },
};

/** A crash is reported from the crash screen itself. */
export const ReportBug: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const report = await canvas.findByRole('button', { name: 'Report a bug' });
    await userEvent.click(report);
    await expect(args.onReportBug).toHaveBeenCalledOnce();
  },
};
