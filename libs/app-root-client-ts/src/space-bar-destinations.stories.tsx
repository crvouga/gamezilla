import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SpaceBarDestinations } from './app-bar-host';
import { SpaceBarDestinationsExample } from './space-bar-destinations.example';

const meta = {
  id: 'shell-space-bar-destinations',
  title: 'Screens/Shell/Space bar destinations',
  component: SpaceBarDestinations,
  tags: ['viewport-responsive'],
  args: { onNavigate: fn() },
  render: (args) => <SpaceBarDestinationsExample {...args} />,
} satisfies Meta<Parameters<typeof SpaceBarDestinationsExample>[0]>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The notification control stays named and opens the inbox at both widths. */
export const Notifications: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Notifications' })
    );
    await expect(args.onNavigate).toHaveBeenCalledWith('/notifications');
  },
};
