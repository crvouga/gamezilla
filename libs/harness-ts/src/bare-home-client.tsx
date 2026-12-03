import type { SubClient } from '@libs/sub-client-ts/client';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { HouseIcon } from '@pkgs/ui-root-client-ts/icons';
import { ScreenBase } from '@pkgs/ui-root-client-ts/screen-base';
import type { JSX } from '@solidjs/web';

function BareHomeScreen(): JSX.Element {
  return (
    <ScreenBase
      screenId="harness-home"
      breadcrumbs={[{ name: 'Home' }]}
      content={() => <div class="box" />}
    />
  );
}

export const BARE_HOME_CLIENT = defineSubClient({
  name: 'harness-home',
  routes: [
    {
      path: '/',
      tab: true,
      component: BareHomeScreen,
    },
  ],
  tabs: [
    {
      name: 'HarnessHomeTab',
      href: '/',
      order: 0,
      label: () => 'Home',
      Icon: HouseIcon,
      testID: Handles.tabHarnessHome,
    },
  ],
});

export function withHome(clients: readonly SubClient[]): readonly SubClient[] {
  const ownsRoot = clients.some((client) =>
    client.routes.some((route) => route.path === '/')
  );
  return ownsRoot ? clients : [BARE_HOME_CLIENT, ...clients];
}
