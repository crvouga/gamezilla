import { withShippedModeration } from '@libs/moderation-client-ts/moderation-story.example';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ProfileEditScreenView } from './profile-edit-screen-view';
import { STORY_IDENTITY } from './profile-story.example';

const meta = {
  id: 'screens-profile-edit',
  title: 'Screens/Profile/Edit profile',
  component: ProfileEditScreenView,
  tags: ['autodocs'],
  decorators: [withShippedModeration],
  parameters: { appRouter: true },
  args: {
    identity: STORY_IDENTITY,
    status: 'ready',
    onRetry: fn(),
    onOpenPrivacy: fn(),
    onOpenUsername: fn(),
    onOpenAvatar: fn(),
  },
} satisfies Meta<typeof ProfileEditScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The editor menu: privacy, username and avatar, each with what it changes. */
export const Menu: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('heading', { name: 'Player identity' })
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: /Username.*@avery/ })
    ).toBeVisible();
    await expect(
      canvas.getByRole('heading', { name: 'Account data' })
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: /Account privacy/ })
    ).toBeEnabled();
  },
};

/** The destinations stay available as the current name and avatar load. */
export const Loading: Story = { args: { status: 'loading', identity: null } };

/** An unavailable preview can be retried without leaving the menu. */
export const Failed: Story = {
  args: { status: 'failed', identity: null },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Retry' }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};

/** Each row opens its own editor. */
export const OpenUsername: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText('Username'));
    await expect(args.onOpenUsername).toHaveBeenCalledOnce();
    await expect(args.onOpenAvatar).not.toHaveBeenCalled();
  },
};
