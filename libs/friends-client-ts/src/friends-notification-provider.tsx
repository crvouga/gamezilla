import type { Notification } from '@libs/notifications-shared-ts/notification';
import type { NotificationCardActions } from '@libs/notifications-shared-ts/notification-action';
import type { NotificationProvider } from '@libs/notifications-shared-ts/notification-provider';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { JSX } from '@solidjs/web';
import { createComponent } from 'solid-js';

import type { FriendAcceptedNotificationCard as FriendAcceptedCardType } from './friend-accepted-notification-card';
import type { FriendRequestNotificationCard as FriendRequestCardType } from './friend-request-notification-card';

const FriendAcceptedNotificationCard: typeof FriendAcceptedCardType =
  deferredComponent(
    () => import('./friend-accepted-notification-card'),
    'FriendAcceptedNotificationCard',
    { fallback: () => null }
  );
const FriendRequestNotificationCard: typeof FriendRequestCardType =
  deferredComponent(
    () => import('./friend-request-notification-card'),
    'FriendRequestNotificationCard',
    { fallback: () => null }
  );

type FriendsCard = (props: {
  readonly interaction: Notification;
  readonly actions: NotificationCardActions;
}) => JSX.Element;

const CARDS: Readonly<Record<string, FriendsCard>> = {
  'friend-request': FriendRequestNotificationCard,
  'friend-request-accepted': FriendAcceptedNotificationCard,
};

export function createFriendsNotificationProvider(): NotificationProvider {
  return {
    id: 'friends',
    renderCard: (interaction, actions) => {
      const Card = CARDS[interaction.sourceType];
      return Card === undefined
        ? null
        : createComponent(Card, { interaction, actions });
    },
  };
}
