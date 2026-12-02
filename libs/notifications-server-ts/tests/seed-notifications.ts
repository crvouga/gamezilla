import { Notifications } from '@libs/notifications-server-ts/notifications-service';
import type { Notification } from '@libs/notifications-shared-ts/notification';
import { buildNotificationId } from '@libs/notifications-shared-ts/notification-id';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export type SeededNotification = {
  readonly userId: string;
  readonly namespace?: string;
  readonly sourceId: string;
  readonly actions?: readonly string[];
  readonly payload?: Readonly<Record<string, unknown>>;
};

export async function seedNotification(
  db: SqlClient,
  clock: { readonly now: () => number },
  seed: SeededNotification
): Promise<Notification> {
  let ids = 0;
  const notifications = new Notifications({
    tx: db,
    clock,
    createId: () => {
      ids += 1;
      return `seed-${seed.sourceId}-${String(ids)}`;
    },
  });
  return notifications.send({
    userId: seed.userId,
    source: {
      namespace: seed.namespace ?? 'friends',
      type: 'friend-request',
      id: seed.sourceId,
    },
    category: 'action_required',
    presentation: { title: `Request ${seed.sourceId}` },
    actions: (seed.actions ?? ['accept', 'decline']).map((id) => ({
      id,
      label: id,
      variant: 'solid',
    })),
    payload: seed.payload ?? { requestId: seed.sourceId },
  });
}

export function notificationIdOf(
  userId: string,
  sourceId: string,
  namespace = 'friends'
): string {
  return buildNotificationId(
    { namespace, type: 'friend-request', id: sourceId },
    userId
  );
}
