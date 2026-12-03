import type { JSX } from '@solidjs/web';
import { createEffect, onCleanup } from 'solid-js';

import {
  BOOT_NOTIFICATIONS_UNREAD_COUNT,
  useNotificationsUnreadCountPublisher,
} from './notifications-unread-count-chrome';
import {
  useNewestUnreadAt,
  useNotificationArrivalCue,
} from './use-notification-arrival-cue';
import { useNotificationsUnreadCount } from './use-notifications-unread-count';

export function NotificationsUnreadCountLiveBridge(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const publish = useNotificationsUnreadCountPublisher();
  const unreadCount = useNotificationsUnreadCount();
  useNotificationArrivalCue(useNewestUnreadAt());
  createEffect(
    () => unreadCount(),
    (count) => {
      if (count !== null) publish(count);
    }
  );
  onCleanup(() => {
    publish(BOOT_NOTIFICATIONS_UNREAD_COUNT);
  });
  return <>{props.children}</>;
}
