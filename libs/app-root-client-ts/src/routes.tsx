import type { RouteDefinition } from '@solidjs/router';
import NotFoundScreen from './not-found';
import { OpeningRoute, waitsForOpening } from './opening-route';

import type { AppRouteEntry } from './route-table';
import { NOT_FOUND_ROUTE_PATH } from './route-table';
import { TabsLayout } from './tabs-layout';

export type AppRouteDefinition = Omit<RouteDefinition, 'children'> & {
  readonly children?: readonly AppRouteDefinition[] | undefined;
};

function toRoute(entry: AppRouteEntry): AppRouteDefinition {
  return {
    path: entry.path,
    component:
      entry.tab || !waitsForOpening(entry.path)
        ? entry.component
        : () => <OpeningRoute path={entry.path} screen={entry.component} />,
  };
}

export function buildAppRoutes(
  table: readonly AppRouteEntry[]
): AppRouteDefinition[] {
  const tabRoutes = table.filter((entry) => entry.tab === true);
  const stackRoutes = table.filter((entry) => entry.tab !== true);
  return [
    { path: '/', component: TabsLayout, children: tabRoutes.map(toRoute) },
    ...stackRoutes.map(toRoute),
    { path: NOT_FOUND_ROUTE_PATH, component: NotFoundScreen },
  ];
}
