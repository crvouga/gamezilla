import { defineSubClient } from '@libs/sub-client-ts/client';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { AppNotificationsProvider } from './notifications-provider';
import { NotificationsTabIcon } from './notifications-tab-icon';
import { NotificationsUnreadCountRoot } from './notifications-unread-count-chrome';

const NotificationsScreen = deferredComponent(() => import('./notifications'));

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
