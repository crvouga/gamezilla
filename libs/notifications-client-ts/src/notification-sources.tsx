import type { NotificationProvider } from '@libs/notifications-shared-ts/notification-provider';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo } from 'solid-js';

const NotificationSourcesContext = defineContext<
  Accessor<readonly NotificationProvider[]>
>('NotificationSources');

const NO_SOURCES: Accessor<readonly NotificationProvider[]> = () => [];

export function useNotificationSources(): Accessor<
  readonly NotificationProvider[]
> {
  return NotificationSourcesContext.useOptional() ?? NO_SOURCES;
}

/**
 * Register one sub's sources. Mount above the notifications session
 * provider — context flows down, so a source published below it is invisible.
 */
export function NotificationSourceProvider(props: {
  readonly sources: Accessor<readonly NotificationProvider[]>;
  readonly children: JSX.Element;
}): JSX.Element {
  const inherited = useNotificationSources();
  const merged = createMemo((): readonly NotificationProvider[] => [
    ...inherited(),
    ...props.sources(),
  ]);
  return (
    <NotificationSourcesContext.Provider value={merged}>
      {props.children}
    </NotificationSourcesContext.Provider>
  );
}
