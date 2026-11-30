/**
 * The shell's own routes — settings, account, the client inspector, the OAuth callback. Everything a *sub* owns is contributed by
 * that sub's `SubClient` and folded in by `buildRouteTable`.
 *
 * Settings is part of the opening; every other screen loads
 * after it (`deferredComponent`), ahead of need.
 */

import type { SubRoute } from '@libs/sub-client-ts/client';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { onSettled } from 'solid-js';
import MoreScreen from './more';

/** A route the router can mount: the shell's own, or a sub's. */
export type AppRouteEntry = SubRoute;

const AccountScreen = deferredComponent(() => import('./account'));
const AccountDeviceScreen = deferredComponent(() => import('./account-device'));
const AccountDevicesScreen = deferredComponent(
  () => import('./account-devices')
);
const AccountProvidersScreen = deferredComponent(
  () => import('./account-providers')
);
const ClientEventsScreen = deferredComponent(() => import('./client-events'));
const ClientSqlScreen = deferredComponent(() => import('./client-sql'));
const MoreAboutScreen = deferredComponent(() => import('./more-about'));
const MoreClientConfigScreen = deferredComponent(
  () => import('./more-client-config')
);
const MorePerformanceScreen = deferredComponent(
  () => import('./more-performance')
);
const MoreSyncScreen = deferredComponent(() => import('./more-sync'));
const MoreTroubleshootingScreen = deferredComponent(
  () => import('./more-troubleshooting')
);
const PrivacyPolicyScreen = deferredComponent(() => import('./privacy'));
const TermsOfServiceScreen = deferredComponent(() => import('./terms'));
const SsoCallbackScreen = deferredComponent(() => import('./sso-callback'));

/** Previously shared settings links land on the page that now owns the control. */
function redirectTo(href: string) {
  return () => {
    const router = useRouter();
    onSettled(() => router.replace(href));
    return null;
  };
}

/** Routes that belong to the shell itself, not to any bounded context. */
export const SHELL_ROUTE_TABLE: readonly AppRouteEntry[] = [
  { path: '/more', component: MoreScreen },
  { path: '/more/performance', component: MorePerformanceScreen },
  { path: '/more/sound', component: redirectTo('/more') },
  { path: '/more/about', component: MoreAboutScreen },
  { path: '/privacy', component: PrivacyPolicyScreen },
  { path: '/terms', component: TermsOfServiceScreen },
  { path: '/more/sync', component: MoreSyncScreen },
  { path: '/more/troubleshooting', component: MoreTroubleshootingScreen },
  {
    path: '/more/server-status',
    component: redirectTo('/more/troubleshooting'),
  },
  {
    path: '/more/client-config',
    component: MoreClientConfigScreen,
  },
  { path: '/more/account', component: AccountScreen },
  {
    path: '/more/account/providers',
    component: AccountProvidersScreen,
  },
  {
    path: '/more/account/devices',
    component: AccountDevicesScreen,
  },
  {
    path: '/more/account/device/:deviceId',
    component: AccountDeviceScreen,
  },
  { path: '/client/sql', component: ClientSqlScreen },
  { path: '/client/events', component: ClientEventsScreen },
  { path: '/sso-callback', component: SsoCallbackScreen },
];

/** Shell routes plus whatever the composed subs contribute. */
export function buildRouteTable(
  subRoutes: readonly AppRouteEntry[]
): readonly AppRouteEntry[] {
  return [...subRoutes, ...SHELL_ROUTE_TABLE];
}

/** `@solidjs/router` splat for the not-found screen. */
export const NOT_FOUND_ROUTE_PATH = '/*all';
