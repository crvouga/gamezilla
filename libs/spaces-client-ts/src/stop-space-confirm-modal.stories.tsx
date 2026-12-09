import { Handles } from '@libs/test-ids-shared-ts/handles';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { withSpaceScreenBehind } from './space-screen-behind.example';
import { StopSpaceConfirmModal } from './stop-space-confirm-modal';

const meta = {
  id: 'screens-space-stop',
  title: 'Screens/Space/Enter and leave/Stop space',
  component: StopSpaceConfirmModal,
  tags: ['autodocs'],
  decorators: [withSpaceScreenBehind],
  parameters: { appRouter: true },
  args: {
    visible: true,
    onClose: fn(),
    operation: fn(() => Promise.resolve()),
    onSuccess: fn(),
    spaceName: 'Friday game night',
  },
} satisfies Meta<typeof StopSpaceConfirmModal>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The host confirms stopping: everyone leaves, and nobody can join again. */
export const Confirm: Story = {};

/** Stopping went through: told in place, the person stays on the screen. */
export const Stopped: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId(Handles.spaceStopConfirm));
    await expect(await canvas.findByText('Space stopped')).toBeVisible();
  },
};
