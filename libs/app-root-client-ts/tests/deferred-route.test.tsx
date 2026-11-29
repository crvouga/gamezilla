/** @jsxImportSource @solidjs/web */
import { afterEach, expect, test } from 'bun:test';
import { AppThemeProvider } from '@libs/app-root-client-ts/app-theme-provider';
import { BootLoadingShell } from '@libs/app-root-client-ts/boot-loading-shell';
import { RootErrorBoundary } from '@libs/app-root-client-ts/root-error-boundary';
import { i18n } from '@lingui/core';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createMotionPreference } from '@pkgs/device-shared-ts/motion-preference';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { TestViewportProvider } from '@pkgs/ui-root-client-ts/test-viewport';
import { createRouter, memoryHistory } from '@solidjs/router';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { Loading } from 'solid-js';

afterEach(cleanup);

function SpaceScreen(): JSX.Element {
  return <h1>Space</h1>;
}

/** A screen kept out of the opening, whose chunk the test delivers. */
function deferredSpace() {
  let attempts = 0;
  let settle = {
    arrive: () => undefined as void,
    fail: (_error: Error) => undefined as void,
  };
  const Screen = deferredComponent(() => {
    attempts++;
    return new Promise<{ readonly SpaceScreen: typeof SpaceScreen }>(
      (resolve, reject) => {
        settle = { arrive: () => resolve({ SpaceScreen }), fail: reject };
      }
    );
  }, 'SpaceScreen');
  return {
    Screen,
    attempts: () => attempts,
    arrive: () => settle.arrive(),
    fail: (error: Error) => settle.fail(error),
  };
}

/** The shell's route outlet: one loading state and the root recovery. */
function mountApp(space: ReturnType<typeof deferredSpace>) {
  const harness = createHarnessClock();
  const history = memoryHistory();
  const Router = createRouter({
    routes: [
      { path: '/', component: () => <h1>Spaces</h1> },
      { path: '/space/:id', component: space.Screen },
    ],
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
        <TestViewportProvider value={{ width: 320, height: 480 }}>
          <AppThemeProvider
            kv={new KvImplInMemory()}
            motion={createMotionPreference()}
          >
            <RootErrorBoundary
              copyError={async () => undefined}
              goToSpaces={() => undefined}
            >
              <Router>
                {(route) => (
                  <Loading fallback={<BootLoadingShell />}>
                    {route.children}
                  </Loading>
                )}
              </Router>
            </RootErrorBoundary>
          </AppThemeProvider>
        </TestViewportProvider>
      </ClockProvider>
    </I18nProvider>
  ));
  return { open: (path: string) => history.set({ value: path }) };
}

/** Whatever the person sees: a screen heading or the loading state. */
function visible(): string {
  const heading = screen.queryByRole('heading');
  if (heading !== null) return heading.textContent ?? '';
  return screen.queryByRole('status')?.textContent ?? '';
}

test('a screen opened before its code has arrived shows a loading state, never nothing', async () => {
  const space = deferredSpace();
  const app = mountApp(space);
  await waitFor(() => expect(visible()).toBe('Spaces'));
  app.open('/space/s1');
  await waitFor(() => expect(space.attempts()).toBe(1));
  expect(['Spaces', 'Opening saved data…']).toContain(visible());
  space.arrive();
  await waitFor(() => expect(visible()).toBe('Space'));
});

test('a screen whose code cannot load offers Reload, and Try again loads it again', async () => {
  const space = deferredSpace();
  const app = mountApp(space);
  await waitFor(() => expect(visible()).toBe('Spaces'));
  app.open('/space/s1');
  await waitFor(() => expect(space.attempts()).toBe(1));
  space.fail(new TypeError('Failed to fetch dynamically imported module'));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Reload app' })).toBeTruthy()
  );
  screen.getByRole('button', { name: 'Try again' }).click();
  await waitFor(() => expect(space.attempts()).toBe(2));
  space.arrive();
  await waitFor(() => expect(visible()).toBe('Space'));
});
