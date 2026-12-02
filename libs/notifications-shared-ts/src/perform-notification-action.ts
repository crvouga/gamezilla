import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import { notificationRef } from './notification-mutations';

export const NOTIFICATION_ACTION_EXPIRY_MS = 60 * 60_000;

export const performNotificationAction = defineMutation({
  name: 'performNotificationAction',
  execution: 'server',
  args: notificationRef.extend({ actionId: z.string().min(1).max(128) }),
  result: notificationRef,
  requiresOnline: true,
  expiresAfterMs: NOTIFICATION_ACTION_EXPIRY_MS,
  serializeBy: ({ notificationId }) => `notification:${notificationId}`,
});
