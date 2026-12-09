import { expect, test } from 'bun:test';
import type { ActorHandle, ActorHarness } from '@libs/harness-ts/actor-ui';
import { ensureActor } from '@libs/harness-ts/actor-ui';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createVirtualClock } from '@pkgs/harness-root-shared-ts/clock';
import { TimeoutError } from '@pkgs/ui-testing-root-shared-ts/timeout-error';
import { unwired, unwiredDriver, unwiredDriverNode } from './unwired-driver';

// regression: browser-actor-shell-timeout-context
test('Alice’s first shell timeout records the startup state before she joins the harness', async () => {
  const timeout = new TimeoutError(
    'node status-current-user wait: Timed out after 15000ms waiting for the account menu, or the top bar of an open space',
    15_000
  );
  const actor: ActorHandle = {
    id: 'alice',
    browser: {
      currentUrl: async () => 'http://app.test/?code=secret#token',
      waitForNavigation: unwired,
    },
    currentPath: async () => '/',
    ui: unwiredDriver({
      get: (id) =>
        unwiredDriverNode({
          isVisible: async () => false,
          wait: async (state, options) => {
            expect([id, state, options?.timeoutMs, options?.visibleOr]).toEqual(
              [
                Handles.statusCurrentUser,
                'visible',
                15_000,
                [Handles.spaceClose, Handles.spaceBackToSpaces],
              ]
            );
            throw timeout;
          },
        }),
      snapshotHtml: async () =>
        '<div class="startup-shell startup-shell-failed" data-startup-shell=""><code>private detail</code></div>',
    }),
  };
  const clock = createVirtualClock();
  const s: ActorHarness = {
    actors: new Map(),
    runtime: { launchActor: async () => actor },
    session: {
      scheduler: { virtual: true, clock, starvedAdvances: () => 0 },
      advanceTime: (ms: number) => Promise.resolve(clock.advance(ms)),
      waitForIdle: async () => {},
      ports: {
        timers: createHarnessClock().timers,
        ui: { kind: 'bun-webview', webOrigin: 'http://app.test' },
      },
    },
  };
  const error = await ensureActor(s, 'alice').catch((cause: Error) => cause);
  expect(error).toBeInstanceOf(TimeoutError);
  expect(error).toHaveProperty('cause', timeout);
  expect(error).toHaveProperty(
    'message',
    `${timeout.message}; alice at http://app.test/ (startup shell failed)`
  );
  expect(s.actors.size).toBe(0);
});
