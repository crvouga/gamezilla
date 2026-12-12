import type { ComposedSubClients } from '@libs/sub-client-ts/compose-client';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { NotificationsArt } from '@pkgs/ui-root-client-ts/illustration';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { SpaceBarDestinations } from './app-bar-host';
import { AppCompositionProvider } from './app-subs-context';

function Passthrough(props: { children: JSX.Element }): JSX.Element {
  return props.children;
}

const clients = {
  subNames: [],
  routes: [],
  tabs: [
    {
      name: 'notifications',
      href: '/notifications',
      order: 0,
      label: () => 'Notifications',
      Icon: NotificationsArt,
      testID: 'tab-notifications',
      showInSpaceBar: true,
    },
  ],
  Chrome: Passthrough,
  Session: Passthrough,
  tabsDocks: [],
  prefetch: () => Promise.resolve(),
} satisfies ComposedSubClients;

export function SpaceBarDestinationsExample(props: {
  onNavigate: (href: unknown) => void;
}): JSX.Element {
  return (
    <AppCompositionProvider
      value={{
        clients,
        loadApp: () => Promise.reject(new Error('not loaded')),
      }}
    >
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
    </AppCompositionProvider>
  );
}
