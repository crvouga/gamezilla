import { registerNotificationActionHandler } from '@libs/notifications-server-ts/action-registry';
import { NotificationsError } from '@libs/notifications-shared-ts/notifications-errors';
import { defineSubServer } from '@libs/sub-shared-ts/server';

import {
  friendRequestAcceptedNotifyConsumer,
  friendRequestClosedNotifyConsumer,
  friendRequestSentNotifyConsumer,
} from './friends-outbox-consumers';
import { HandleFriendsNotificationsActionUseCase } from './handle-friends-notifications-action-use-case';
import { recommendedFriendsRunner } from './recommended-friends-runner';
import {
  userActivityFeedRunner,
  userFriendsListRunner,
} from './social-activity-runners';
import { userProfileViewRunner } from './social-profile-runners';

function registerFriendsInboxActions(): void {
  registerNotificationActionHandler('friends', async (ctx) => {
    const requestId = ctx.interaction.payload['requestId'];
    if (typeof requestId !== 'string')
      throw new NotificationsError(
        'NOTIFICATIONS_INVALID_PAYLOAD',
        'Missing requestId in notification payload'
      );
    const result = await new HandleFriendsNotificationsActionUseCase(ctx.db, {
      clock: ctx.clock,
      createId: ctx.createId,
    }).execute({
      actorId: ctx.actorId,
      deviceId: ctx.deviceId,
      actionId: ctx.actionId,
      requestId,
    });
    return { notifyUserIds: result.userIds };
  });
}

export const FRIENDS_SERVER = defineSubServer({
  name: 'friends',
  queryRunners: [
    userProfileViewRunner,
    userActivityFeedRunner,
    userFriendsListRunner,
    recommendedFriendsRunner,
  ],
  register: registerFriendsInboxActions,
  registerOutbox: (registry) => {
    registry.register(friendRequestSentNotifyConsumer);
    registry.register(friendRequestAcceptedNotifyConsumer);
    registry.register(friendRequestClosedNotifyConsumer);
  },
});
