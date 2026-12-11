import { SpaceSessionStatusProvider } from '@pkgs/space-ui-client-ts/space-shell';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SpaceDeviceControlBar } from './space-device-control-bar';
import { SpaceHomeScreenView } from './space-home-screen-view';
import { StorySpaceFrame } from './space-screen-chrome-story.example';
import { GAMES } from './spaces-story.example';

const meta = {
  id: 'screens-space-device-control',
  title: 'Screens/Space/Space home/Several devices',
  component: SpaceDeviceControlBar,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: { following: true, online: true, devices: 2, onTakeControl: fn() },
  render: (args) => (
    <SpaceSessionStatusProvider
      readOnly={args.following}
      content={<SpaceDeviceControlBar {...args} />}
    >
      <StorySpaceFrame>
        <SpaceHomeScreenView
          games={GAMES}
          canSelectGame
          onSelectGame={() => undefined}
        />
      </StorySpaceFrame>
    </SpaceSessionStatusProvider>
  ),
} satisfies Meta<typeof SpaceDeviceControlBar>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Another device plays; this one watches and may take over. */
export const Following: Story = {};

/** This device plays, with another one connected. */
export const InControl: Story = { args: { following: false } };

/** Taking over is on its way. */
export const Switching: Story = { args: { pending: true } };

/** Taking over did not go through: why, beside the button to try again. */
export const SwitchFailed: Story = { args: { failed: true } };

/** Offline, taking over waits for the connection. */
export const Offline: Story = { args: { online: false } };

/** Use this device takes control. */
export const TakeControl: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole('button', {
        name: 'Use this device',
      })
    );
    await expect(args.onTakeControl).toHaveBeenCalled();
  },
};
