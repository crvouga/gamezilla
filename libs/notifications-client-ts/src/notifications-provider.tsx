import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { InboxInvitationProvider } from './inbox-invitation';
import { useNotificationSources } from './notification-sources';
import { NotificationsProviderRegistry } from './notifications-provider-registry';
import { NotificationsUnreadCountLiveBridge } from './notifications-unread-count-live-bridge';

export function AppNotificationsProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const userId = useMyId();
  const canReceive = useCan(PERMISSION.notificationsReceive);
  const sources = useNotificationSources();

  const providers = createMemo(() => (canReceive() ? sources() : []));

  return (
    <NotificationsProviderRegistry userId={userId()} providers={providers()}>
      <NotificationsUnreadCountLiveBridge>
        <InboxInvitationProvider>{props.children}</InboxInvitationProvider>
      </NotificationsUnreadCountLiveBridge>
    </NotificationsProviderRegistry>
  );
}
