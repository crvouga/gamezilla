import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import type {
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import { dismissOwnNotification } from './dismiss-notification';
import type { NotificationsErrorCode } from './notifications-errors';

export const NOTIFICATION_NOT_FOUND: NotificationsErrorCode =
  'NOTIFICATIONS_NOT_FOUND';

export const notificationRef = z.object({
  notificationId: z.string().min(1).max(512),
});

async function requireOwnNotification(
  tx: MutationDb,
  env: MutationEnv,
  notificationId: string
): Promise<void> {
  const rows = await tx.query(sql<{ id: string }>`
    SELECT id FROM notifications
     WHERE id = ${notificationId} AND user_id = ${env.actorId}`);
  if (rows.length === 0)
    throw new MutationError(NOTIFICATION_NOT_FOUND, 'Notification not found');
}

export const markNotificationRead = defineMutation({
  name: 'markNotificationRead',
  args: notificationRef,
  pendingUx: 'pending',
  requiresOnline: true,
  async run({ tx, env }, { notificationId }) {
    await requireOwnNotification(tx, env, notificationId);
    const nowIso = env.now().toISOString();
    await tx.run(sql`
      UPDATE notifications
         SET read_at = ${nowIso}, updated_at = ${nowIso}
       WHERE id = ${notificationId} AND user_id = ${env.actorId}`);
  },
});

export const markAllNotificationsRead = defineMutation({
  name: 'markAllNotificationsRead',
  args: z.object({}),
  pendingUx: 'pending',
  requiresOnline: true,
  async run({ tx, env }) {
    const nowIso = env.now().toISOString();
    await tx.run(sql`
      UPDATE notifications
         SET read_at = ${nowIso}, updated_at = ${nowIso}
       WHERE user_id = ${env.actorId}
         AND read_at IS NULL
         AND active IS TRUE
         AND archived_at IS NULL
         AND dismissed_at IS NULL`);
  },
});

export const archiveNotification = defineMutation({
  name: 'archiveNotification',
  args: notificationRef,
  pendingUx: 'pending',
  requiresOnline: true,
  async run({ tx, env }, { notificationId }) {
    await requireOwnNotification(tx, env, notificationId);
    const nowIso = env.now().toISOString();
    await tx.run(sql`
      UPDATE notifications
         SET archived_at = ${nowIso},
             read_at = COALESCE(read_at, ${nowIso}),
             updated_at = ${nowIso}
       WHERE id = ${notificationId} AND user_id = ${env.actorId}`);
  },
});

export const dismissNotification = defineMutation({
  name: 'dismissNotification',
  args: notificationRef,
  pendingUx: 'pending',
  requiresOnline: true,
  async run({ tx, env }, { notificationId }) {
    await requireOwnNotification(tx, env, notificationId);
    await dismissOwnNotification(
      tx,
      { id: notificationId, userId: env.actorId },
      env.now().toISOString()
    );
  },
});

export const INBOX_CHOICE_MUTATIONS = [
  markNotificationRead,
  markAllNotificationsRead,
  archiveNotification,
  dismissNotification,
] as const;
