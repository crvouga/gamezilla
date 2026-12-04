import { afterEach, expect, test } from 'bun:test';
import { AppCompositionProvider } from '@libs/app-root-client-ts/app-subs-context';
import { AppThemeProvider } from '@libs/app-root-client-ts/app-theme-provider';
import { buildAppRoutes } from '@libs/app-root-client-ts/routes';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { composeSubClients } from '@libs/sub-client-ts/compose-client';
import { i18n } from '@lingui/core';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createMotionPreference } from '@pkgs/device-shared-ts/motion-preference';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { AppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { TestViewportProvider } from '@pkgs/ui-root-client-ts/test-viewport';
import { createRouter, memoryHistory } from '@solidjs/router';
import { cleanup, render, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';

afterEach(cleanup);

function createTestTabs() {
  let homeMounts = 0;
  let searchMounts = 0;

  function HomeTab(): JSX.Element {
    homeMounts += 1;
    const [count, setCount] = createSignal(0);
    return (
      <button
        type="button"
        data-testid="home-counter"
        onClick={() => setCount((n) => n + 1)}
      >
        Home:{count()}
      </button>
    );
  }

  function SearchTab(): JSX.Element {
    searchMounts += 1;
    return <div data-testid="search-tab">Search</div>;
  }

  const sub = defineSubClient({
    name: 'test-tabs',
    routes: [
      { path: '/', tab: true, component: HomeTab },
      { path: '/search', tab: true, component: SearchTab },
    ],
  });
  return {
    clients: composeSubClients([sub]),
    mounts: () => ({ home: homeMounts, search: searchMounts }),
  };
}

function mountKeepAliveTabs() {
  const { clients, mounts } = createTestTabs();
  const harness = createHarnessClock();
  const history = memoryHistory();
  const Router = createRouter({
    routes: buildAppRoutes(clients.routes),
    history: {
      get: history.get,
      set: history.set,
      init: history.listen,
      utils: { go: history.go },
    },
  });

  render(() => (
    <I18nProvider i18n={i18n}>
      <ClockProvider clock={harness.clock} timers={harness.timers}>
        <TestViewportProvider value={{ width: 1280, height: 800 }}>
          <AppThemeProvider
            kv={new KvImplInMemory()}
            motion={createMotionPreference()}
          >
            <AppCompositionProvider
              value={{
                clients,
                loadApp: () => Promise.reject(new Error('unused')),
              }}
            >
              <Router>
                {(route) => (
                  <AppRouterProvider documentHistory={false}>
                    {route.children}
                  </AppRouterProvider>
                )}
              </Router>
            </AppCompositionProvider>
          </AppThemeProvider>
        </TestViewportProvider>
      </ClockProvider>
    </I18nProvider>
  ));

  return { open: (path: string) => history.set({ value: path }), mounts };
}

function paneActive(path: string): string | null {
  return (
    document
      .querySelector(`[data-tab-pane="${path}"]`)
      ?.getAttribute('data-tab-active') ?? null
  );
}

test('switching top-level tabs keeps visited tabs mounted and preserves local state', async () => {
  const app = mountKeepAliveTabs();
  await waitFor(() =>
    expect(document.querySelector('[data-testid="home-counter"]')).toBeTruthy()
  );
  expect(app.mounts()).toEqual({ home: 1, search: 0 });

  const button = document.querySelector<HTMLButtonElement>(
    '[data-testid="home-counter"]'
  );
  button?.click();
  expect(button?.textContent).toBe('Home:1');

  app.open('/search');
  await waitFor(() => expect(paneActive('/search')).toBe('true'));
  expect(app.mounts()).toEqual({ home: 1, search: 1 });
  expect(paneActive('/')).toBe('false');

  app.open('/');
  await waitFor(() => expect(paneActive('/')).toBe('true'));
  expect(app.mounts()).toEqual({ home: 1, search: 1 });
  expect(
    document.querySelector('[data-testid="home-counter"]')?.textContent
  ).toBe('Home:1');
});
