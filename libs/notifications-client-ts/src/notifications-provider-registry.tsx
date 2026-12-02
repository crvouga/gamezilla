import type { NotificationProvider } from '@libs/notifications-shared-ts/notification-provider';
import type { JSX } from '@solidjs/web';
import { type Accessor, createContext, createMemo, useContext } from 'solid-js';

export type NotificationsShellContextValue = {
  readonly userId: string;
  readonly providers: readonly NotificationProvider[];
};

const NotificationsShellContext =
  createContext<NotificationsShellContextValue>();

export type NotificationsProviderRegistryProps = {
  readonly userId: string;
  readonly providers?: readonly NotificationProvider[] | undefined;
  readonly children: JSX.Element;
};

export function NotificationsProviderRegistry(
  props: NotificationsProviderRegistryProps
): JSX.Element {
  const value: NotificationsShellContextValue = {
    get userId() {
      return props.userId;
    },
    get providers() {
      return props.providers ?? [];
    },
  };
  return (
    <NotificationsShellContext value={value}>
      {props.children}
    </NotificationsShellContext>
  );
}

export function useNotificationsShell(): NotificationsShellContextValue {
  return useContext(NotificationsShellContext);
}

export function useNotificationRenderProvider(
  namespace: Accessor<string>
): Accessor<NotificationProvider | undefined> {
  const shell = useNotificationsShell();
  return createMemo(() =>
    shell.providers.find((provider) => provider.id === namespace())
  );
}
