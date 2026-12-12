import type { ComposedSubClients } from '@libs/sub-client-ts/compose-client';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { BadgedIcon } from '@pkgs/ui-root-client-ts/badged-icon';
import type { IconProps } from '@pkgs/ui-root-client-ts/create-icon';
import { NotificationsArt } from '@pkgs/ui-root-client-ts/illustration';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { SpaceBarDestinations } from './app-bar-host';
import { AppCompositionProvider } from './app-subs-context';

function Passthrough(props: { children: JSX.Element }): JSX.Element {
  return props.children;
}

function notificationsClients(unread: number): ComposedSubClients {
  const Icon = (props: IconProps): JSX.Element => (
    <BadgedIcon badge={unread}>
      <NotificationsArt size={props.size} />
    </BadgedIcon>
  );
  return {
    subNames: [],
    routes: [],
    tabs: [
      {
        name: 'notifications',
        href: '/notifications',
        order: 0,
        label: () => 'Notifications',
        Icon: unread > 0 ? Icon : NotificationsArt,
        testID: 'tab-notifications',
        showInSpaceBar: true,
      },
    ],
    Chrome: Passthrough,
    Session: Passthrough,
    tabsDocks: [],
    prefetch: () => Promise.resolve(),
  };
}

function NotificationsComposition(props: {
  readonly unread: number;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <AppCompositionProvider
      value={{
        clients: notificationsClients(props.unread),
        loadApp: () => Promise.reject(new Error('not loaded')),
      }}
    >
      {props.children}
    </AppCompositionProvider>
  );
}

export function StorySpaceBarDestinations(props: {
  readonly unread: number;
}): JSX.Element {
  return (
    <NotificationsComposition unread={props.unread}>
      <SpaceBarDestinations />
    </NotificationsComposition>
  );
}

export function SpaceBarDestinationsExample(props: {
  onNavigate: (href: unknown) => void;
}): JSX.Element {
  return (
    <NotificationsComposition unread={0}>
      <StaticAppRouterProvider
        router={{
          push: (href) => props.onNavigate(href),
          replace: () => undefined,
          back: () => undefined,
          canGoBack: () => false,
        }}
      >
        <StackVertical
          minHeight="screen"
          paddingX="md"
          paddingTop="sm"
          align="end"
        >
          <SpaceBarDestinations />
        </StackVertical>
      </StaticAppRouterProvider>
    </NotificationsComposition>
  );
}
