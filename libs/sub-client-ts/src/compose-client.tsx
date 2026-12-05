import { flattenSubs } from '@libs/sub-shared-ts/flatten';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { JSX } from '@solidjs/web';
import type { Component } from 'solid-js';

import type { SubClient, SubProvider, SubRoute, SubTab } from './client';

export type ComposedSubClients = {
  readonly subNames: readonly string[];
  readonly routes: readonly SubRoute[];
  readonly tabs: readonly SubTab[];
  readonly Chrome: SubProvider;
  readonly Session: SubProvider;
  readonly tabsDocks: readonly Component[];
  readonly prefetch: () => Promise<void>;
};

function nest(providers: readonly SubProvider[]): SubProvider {
  let stacked: SubProvider = (props): JSX.Element => <>{props.children}</>;
  for (let index = providers.length - 1; index >= 0; index -= 1) {
    const Provider = providers[index];
    if (Provider === undefined) continue;
    const next = stacked;
    stacked = (props): JSX.Element => <Provider>{next(props)}</Provider>;
  }
  return stacked;
}

function collectRoutes(clients: readonly SubClient[]): readonly SubRoute[] {
  const byPath = new Map<string, string>();
  const routes: SubRoute[] = [];
  for (const client of clients) {
    for (const route of client.routes) {
      const owner = byPath.get(route.path);
      assert.ok(
        owner === undefined,
        `composeSubClients: route '${route.path}' is claimed by both '${owner ?? ''}' and '${client.name}'`
      );
      byPath.set(route.path, client.name);
      routes.push(route);
    }
  }
  return routes;
}

function collectTabs(clients: readonly SubClient[]): readonly SubTab[] {
  const tabs: SubTab[] = [];
  for (const client of clients) tabs.push(...(client.tabs ?? []));
  const byOrder = new Map<number, string>();
  for (const tab of tabs) {
    const owner = byOrder.get(tab.order);
    assert.ok(
      owner === undefined,
      `composeSubClients: tabs '${owner ?? ''}' and '${tab.name}' both claim position ${String(tab.order)}`
    );
    byOrder.set(tab.order, tab.name);
  }
  return [...tabs].sort((a, b) => a.order - b.order);
}

export function composeSubClients(
  clients: readonly SubClient[]
): ComposedSubClients {
  const subs = flattenSubs(clients, 'composeSubClients');
  return {
    subNames: subs.map((c) => c.name),
    routes: collectRoutes(subs),
    tabs: collectTabs(subs),
    Chrome: nest(subs.flatMap((c) => (c.chrome ? [c.chrome] : []))),
    Session: nest(subs.flatMap((c) => (c.session ? [c.session] : []))),
    tabsDocks: subs.flatMap((c) => (c.tabsDock ? [c.tabsDock] : [])),
    prefetch: async () => {
      const pending = subs.flatMap((client) => {
        const load = client.prefetch;
        return load === undefined ? [] : [load()];
      });
      await Promise.allSettled(pending);
    },
  };
}
