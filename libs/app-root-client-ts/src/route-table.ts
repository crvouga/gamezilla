import type { SubRoute } from '@libs/sub-client-ts/client';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { type Component, createComponent, onSettled } from 'solid-js';
import { DEV_INSPECTOR_ENABLED } from './dev-inspector-enabled';
import MoreScreen from './more';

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

function redirectTo(href: string, Screen: Component) {
  return () => {
    const router = useRouter();
    onSettled(() => router.replace(href));
    return createComponent(Screen, {});
  };
}

export const DEV_SHELL_ROUTE_TABLE: readonly AppRouteEntry[] = [
  { path: '/client/sql', component: ClientSqlScreen },
  { path: '/client/events', component: ClientEventsScreen },
];

export const PRODUCTION_SHELL_ROUTE_TABLE: readonly AppRouteEntry[] = [
  { path: '/more', component: MoreScreen },
  { path: '/more/performance', component: MorePerformanceScreen },
  { path: '/more/sound', component: redirectTo('/more', MoreScreen) },
  { path: '/more/about', component: MoreAboutScreen },
  { path: '/privacy', component: PrivacyPolicyScreen },
  { path: '/terms', component: TermsOfServiceScreen },
  { path: '/more/sync', component: MoreSyncScreen },
  { path: '/more/troubleshooting', component: MoreTroubleshootingScreen },
  {
    path: '/more/server-status',
    component: redirectTo('/more/troubleshooting', MoreTroubleshootingScreen),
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
  { path: '/sso-callback', component: SsoCallbackScreen },
];

export const SHELL_ROUTE_TABLE: readonly AppRouteEntry[] = DEV_INSPECTOR_ENABLED
  ? [...PRODUCTION_SHELL_ROUTE_TABLE, ...DEV_SHELL_ROUTE_TABLE]
  : PRODUCTION_SHELL_ROUTE_TABLE;

export function buildRouteTable(
  subRoutes: readonly AppRouteEntry[],
  options?: { readonly includeDevRoutes?: boolean | undefined }
): readonly AppRouteEntry[] {
  const includeDev = options?.includeDevRoutes ?? DEV_INSPECTOR_ENABLED;
  const shell = includeDev
    ? [...PRODUCTION_SHELL_ROUTE_TABLE, ...DEV_SHELL_ROUTE_TABLE]
    : PRODUCTION_SHELL_ROUTE_TABLE;
  return [...subRoutes, ...shell];
}

export const NOT_FOUND_ROUTE_PATH = '/*all';
