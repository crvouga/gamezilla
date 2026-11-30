import { defineSubClient } from '@libs/sub-client-ts/client';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import NotificationsScreen from './notifications';
import { AppNotificationsProvider } from './notifications-provider';
import { NotificationsTabIcon } from './notifications-tab-icon';
import { NotificationsUnreadCountRoot } from './notifications-unread-count-chrome';

function notificationsTabLabel(): string {
  const { t } = useLingui();
  return t`Notifications`;
}

export const NOTIFICATIONS_CLIENT = defineSubClient({
  name: 'notifications',
  routes: [
    {
      path: '/notifications',
      tab: true,
      component: NotificationsScreen,
    },
  ],
  tabs: [
    {
      name: 'Notifications',
      href: '/notifications',
      order: 2,
      label: notificationsTabLabel,
      Icon: NotificationsTabIcon,
      testID: Handles.tabNotifications,
      showInSpaceBar: true,
    },
  ],
  chrome: NotificationsUnreadCountRoot,
  session: AppNotificationsProvider,
});
