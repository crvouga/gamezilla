import { afterEach, beforeAll, expect, test } from 'bun:test';
import { markWritten } from '@libs/moderation-shared-ts/user-written';
import { SearchScreenView } from '@libs/search-client-ts/search-screen-view';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { prefetchDeferred } from '@pkgs/async-root-shared-ts/deferred';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { AppRouter } from '@pkgs/ui-root-client-ts/app-router';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { TestViewportProvider } from '@pkgs/ui-root-client-ts/test-viewport';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';

beforeAll(prefetchDeferred);
afterEach(cleanup);

const router: AppRouter = {
  push: () => undefined,
  replace: () => undefined,
  back: () => undefined,
  canGoBack: () => false,
};

const PHONE = { width: 390, height: 844 };

// regression: search-list-engine-in-startup-chunk
test('the people found by a search are listed once the list has been prefetched', () => {
  const harness = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={harness.clock} timers={harness.timers}>
      <ThemeProvider fixedLayout={PHONE}>
        <StaticAppRouterProvider router={router}>
          <TestViewportProvider value={PHONE}>
            <SearchScreenView
              query="jor"
              recentQueries={[]}
              search={{
                searching: false,
                needsConnection: false,
                failed: false,
                results: [
                  {
                    userId: 'u1',
                    username: markWritten('username', 'jordan'),
                    avatarConfig: null,
                  },
                  {
                    userId: 'u2',
                    username: markWritten('username', 'jordyn'),
                    avatarConfig: null,
                  },
                ],
              }}
              renderUserRow={(user) => <span>{user.username}</span>}
              onQueryChange={() => undefined}
              onSelectRecent={() => undefined}
              onClearRecent={() => undefined}
            />
          </TestViewportProvider>
        </StaticAppRouterProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  expect(screen.getByTestId(Handles.searchResults)).toBeTruthy();
  expect(screen.getByText('jordan')).toBeTruthy();
  expect(screen.getByText('jordyn')).toBeTruthy();
});
