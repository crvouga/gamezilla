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
    muted: false,
    connectivity: 'online',
    onMutedChange: fn(),
    volume: 100,
    onVolumeChange: fn(),
    offline: false,
    canViewBilling: false,
    version: '1.0.0',
    bugReportsWaiting: 0,
    shakeToReport: 'unavailable',
    onShakeToReportChange: fn(),
    onAllowShakeToReport: fn(),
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
  args: { muted: true, offline: true, connectivity: 'offline' },
};

/** On a phone, shaking opens a bug report unless the person turns it off. */
export const ShakeToReport: Story = { args: { shakeToReport: 'on' } };

/** A phone that asks first: on, with a row that has the phone ask the person. */
export const AllowShakeToReport: Story = {
  args: { shakeToReport: 'needs-permission' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByText('Allow shaking');
    await userEvent.click(target);
    await expect(args.onAllowShakeToReport).toHaveBeenCalled();
  },
};

/** A phone that refused says a bug can still be reported from here. */
export const ShakeToReportRefused: Story = {
  args: { shakeToReport: 'refused' },
};

/** Bug reports that could not be sent yet are counted on the row. */
export const BugReportsWaiting: Story = { args: { bugReportsWaiting: 2 } };

/** Report a bug opens the bug report. */
export const ReportBug: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByText('Report a bug');
    await userEvent.click(target);
    await expect(args.onReportBug).toHaveBeenCalled();
  },
};

/** Turning the switch back on is also where a phone asks to notice motion. */
export const TurnOnShakeToReport: Story = {
  args: { shakeToReport: 'off' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByRole('switch', {
      name: 'Shake to report a bug',
    });
    await userEvent.click(target);
    await expect(args.onShakeToReportChange).toHaveBeenCalledWith(true);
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
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByRole('switch', { name: 'Sound effects' });
    await userEvent.click(target);
    await expect(args.onMutedChange).toHaveBeenCalledWith(true);
  },
};

/** The volume is offered while sounds are on and moves in steps of ten percent. */
export const SetVolume: Story = {
  args: { volume: 40 },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const slider = await canvas.findByRole('slider', { name: 'Volume' });
    await expect(slider).toHaveAttribute('step', '10');
    await fireEvent.input(slider, { target: { value: '50' } });
    await expect(args.onVolumeChange).toHaveBeenCalledWith(50);
  },
};

/** With sounds off there is no volume to set. */
export const NoVolumeWhileMuted: Story = {
  args: { muted: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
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
