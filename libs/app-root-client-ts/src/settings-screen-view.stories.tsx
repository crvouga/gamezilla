import { expect, fireEvent, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SettingsScreenView } from './settings-screen-view';

const meta = {
  id: 'screens-settings-index',
  title: 'Screens/Settings/Settings',
  component: SettingsScreenView,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: {
    connectivity: 'online',
    offline: false,
    canViewBilling: false,
    version: '1.0.0',
    bugReportsWaiting: 0,
    onReportBug: fn(),
    onOfflineChange: fn(),
    onNavigate: fn(),
  },
} satisfies Meta<typeof SettingsScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Billing is offered when the person may view it. */
export const WithBilling: Story = { args: { canViewBilling: true } };

/** Every preference away from its default, as its row values say. */
export const PreferencesChanged: Story = {
  args: { offline: true, connectivity: 'offline' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByRole('switch', { name: 'Sound effects' });
    await userEvent.click(target);
    await expect(target).toHaveAttribute('aria-checked', 'false');
  },
};

/** Sync hit a problem: the connection row reads "Sync issue". */
export const SyncIssue: Story = { args: { connectivity: 'warning' } };

/** Bug reports that could not be sent yet are counted on the row. */
export const BugReportsWaiting: Story = { args: { bugReportsWaiting: 2 } };

/** Send feedback opens the feedback form. */
export const ReportBug: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByText('Send feedback');
    await userEvent.click(target);
    await expect(args.onReportBug).toHaveBeenCalled();
  },
};

/** The Work offline switch asks to stop every connection. */
export const WorkOffline: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByRole('switch', { name: 'Work offline' });
    await userEvent.click(target);
    await expect(args.onOfflineChange).toHaveBeenCalledWith(true);
  },
};

/** Sound effects change on the settings page. */
export const MuteSound: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByRole('switch', { name: 'Sound effects' });
    await userEvent.click(target);
    await expect(target).toHaveAttribute('aria-checked', 'false');
    await expect(canvas.queryByRole('slider', { name: 'Volume' })).toBeNull();
  },
};

/** The volume is offered while sounds are on and moves in steps of ten percent. */
export const SetVolume: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const slider = await canvas.findByRole('slider', { name: 'Volume' });
    await expect(slider).toHaveAttribute('step', '10');
    await fireEvent.input(slider, { target: { value: '50' } });
    const label = await canvas.findByText('50 percent');
    await expect(label).toBeVisible();
  },
};

/** With sounds off there is no volume to set. */
export const NoVolumeWhileMuted: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByRole('switch', { name: 'Sound effects' });
    await userEvent.click(target);
    await expect(canvas.queryByRole('slider', { name: 'Volume' })).toBeNull();
  },
};

/** Connection status opens the connection and diagnostics page. */
export const OpenConnectionStatus: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const troubleshooting = await canvas.findByText('Connection status');
    await userEvent.click(troubleshooting);
    await expect(args.onNavigate).toHaveBeenCalledWith('/more/troubleshooting');
  },
};
