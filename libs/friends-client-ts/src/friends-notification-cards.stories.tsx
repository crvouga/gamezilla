import { withShippedModeration } from '@libs/moderation-client-ts/moderation-story.example';
import { NotificationsScreenView } from '@libs/notifications-client-ts/notifications-screen-view';
import {
  storyCardActions,
  storyDefaultCard,
  storyNotification,
  storySections,
} from '@libs/notifications-client-ts/notifications-story.example';
import type { Notification } from '@libs/notifications-shared-ts/notification';
import type { NotificationCardActions } from '@libs/notifications-shared-ts/notification-action';
import { serializeDefaultAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { outlastLoadingDelay } from '@pkgs/ui-root-client-ts/story-time';
import type { JSX } from '@solidjs/web';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { FriendAcceptedNotificationCard } from './friend-accepted-notification-card';
import { FriendRequestNotificationCard } from './friend-request-notification-card';

const AVERY_ID = '5a1e0000-0000-4000-8000-000000000001';
const ROBIN_ID = '5a1e0000-0000-4000-8000-000000000004';

const REQUEST = storyNotification({
  id: 'c7a2e410-0000-4000-8000-000000000001',
  sourceNamespace: 'friends',
  sourceType: 'friend-request',
  category: 'action_required',
  title: '@avery sent you a friend request',
  avatar: {
    fallbackLabel: '@avery',
    avatarConfig: serializeDefaultAvatarConfig(AVERY_ID),
  },
  isUnread: true,
  payload: { fromUserId: AVERY_ID, fromUsername: 'avery' },
  actions: [
    { id: 'accept', label: 'Accept', variant: 'solid' },
    { id: 'decline', label: 'Decline', variant: 'ghost' },
  ],
  deepLink: { path: '/profile/user/[userId]', params: { userId: AVERY_ID } },
});

const ACCEPTED = storyNotification({
  id: 'c7a2e410-0000-4000-8000-000000000002',
  sourceNamespace: 'friends',
  sourceType: 'friend-request-accepted',
  title: '@robin_42 accepted your friend request',
  avatar: {
    fallbackLabel: '@robin_42',
    avatarConfig: serializeDefaultAvatarConfig(ROBIN_ID),
  },
  createdAt: '2023-11-13T19:00:00.000Z',
  payload: { toUserId: ROBIN_ID, toUsername: 'robin_42' },
  deepLink: { path: '/profile/user/[userId]', params: { userId: ROBIN_ID } },
});

const ACTIONS = storyCardActions();
const defaultCard = storyDefaultCard(ACTIONS);

function renderCard(
  interaction: Notification,
  actions: NotificationCardActions
): JSX.Element {
  if (interaction.sourceType === 'friend-request') {
    return (
      <FriendRequestNotificationCard
        interaction={interaction}
        actions={actions}
      />
    );
  }
  if (interaction.sourceType === 'friend-request-accepted') {
    return (
      <FriendAcceptedNotificationCard
        interaction={interaction}
        actions={actions}
      />
    );
  }
  return defaultCard(interaction);
}

const SECTIONS = storySections([
  ['Today', [REQUEST]],
  ['Yesterday', [ACCEPTED]],
]);

const meta = {
  id: 'screens-notifications-friends',
  title: 'Screens/Notifications/Friend notifications',
  component: FriendRequestNotificationCard,
  tags: ['autodocs'],
  decorators: [withShippedModeration],
  parameters: {
    appRouter: true,
    controls: { exclude: ['interaction', 'actions'] },
  },
  args: { interaction: REQUEST, actions: ACTIONS },
  render: (args) => (
    <NotificationsScreenView
      sections={SECTIONS}
      isLoading={false}
      filter="all"
      failure={null}
      markingAllRead={false}
      renderCard={(interaction) => renderCard(interaction, args.actions)}
      onFilterChange={fn()}
      onMarkAllRead={fn()}
    />
  ),
} satisfies Meta<typeof FriendRequestNotificationCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A friend request (opens a decision) and an accepted request (opens the profile). */
export const FriendCards: Story = {};

/** Pressing a friend request opens Accept / Decline with the sender's profile. */
export const FriendRequestDecision: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId(Handles.notificationsFriendRequestCard('avery'))
    );
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByText('Friend request')).toBeVisible();
    await expect(ACTIONS.markRead).toHaveBeenCalledWith(REQUEST.id);
  },
};

/** A pending answer disables the other choice until the server operation settles. */
export const AnswerPending: Story = {
  args: {
    actions: {
      ...storyCardActions(),
      performAction: fn(() => new Promise<void>(() => {})),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId(Handles.notificationsFriendRequestCard('avery'))
    );
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: 'Accept' }));
    await expect(
      await body.findByRole('button', { name: 'Decline' })
    ).toBeDisabled();
    outlastLoadingDelay(canvasElement);
    await expect(
      await body.findByRole('button', { name: 'Accepting…' })
    ).toBeDisabled();
  },
};

/** A failed answer keeps the decision open and says so in a toast with Try again. */
export const AnswerFailed: Story = {
  args: {
    actions: {
      ...storyCardActions(),
      performAction: fn(() => Promise.reject(new Error('offline'))),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId(Handles.notificationsFriendRequestCard('avery'))
    );
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: 'Decline' }));
    await expect(await body.findByText("Couldn't decline")).toBeVisible();
    await expect(await body.findByText('Friend request')).toBeVisible();
  },
};
