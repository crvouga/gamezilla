import { expect, test } from 'bun:test';
import { type ActorHandle, ensureActor } from '@libs/harness-ts/actor-ui';
import { createHarnessAppBuilds } from '@libs/harness-ts/app-build';
import {
  launchWebviewActor,
  type WebviewBrowserStorage,
} from '@libs/harness-ts/launch-actor';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { unwired, unwiredDriver, unwiredDriverNode } from './unwired-driver';

const ORIGIN = 'http://127.0.0.1:40713';

const noopTimers: Timers = {
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
};

function offlineWebviewFixture(args: {
  readonly currentPath: () => string;
  readonly onNavigate: (url: string) => void;
  readonly onEvaluate: (script: string) => unknown;
  readonly onSetOffline: (offline: boolean) => void;
}): WebviewBrowserStorage {
  return {
    dataStore: { directory: '/devices/bob' },
    browser: {
      open: () =>
        Promise.resolve({
          view: {
            documentControls: unwired,
            readyDocument: unwired,
            loadedUrl: () => Promise.resolve(`${ORIGIN}${args.currentPath()}`),
            navigate: (url: string) => {
              args.onNavigate(url);
              return Promise.resolve();
            },
            resize: unwired,
            evaluate: (script: string) =>
              Promise.resolve(args.onEvaluate(script)),
            setOffline: (offline: boolean) => {
              args.onSetOffline(offline);
              return Promise.resolve(true);
            },
          },
          driver: unwiredDriver({ launch: () => Promise.resolve() }),
          close: () => Promise.resolve(),
        }),
    },
  };
}

function reopenStorageFixture(events: string[]): WebviewBrowserStorage {
  let shellProbes = 0;
  return {
    dataStore: { directory: '/devices/alice' },
    browser: {
      open: () =>
        Promise.resolve({
          view: {
            documentControls: unwired,
            readyDocument: unwired,
            loadedUrl: () => Promise.resolve(`${ORIGIN}/`),
            navigate: unwired,
            resize: unwired,
            evaluate: (script: string) => {
              if (script.includes('location.pathname'))
                return Promise.resolve('/');
              if (script.includes('appPrefetched')) return Promise.resolve('1');
              return Promise.resolve(null);
            },
            setOffline: (next: boolean) => {
              events.push(`setOffline(${String(next)})`);
              return Promise.resolve(true);
            },
          },
          driver: unwiredDriver({
            launch: () => Promise.resolve(),
            get: (handle: string) =>
              unwiredDriverNode({
                isVisible: () => {
                  if (handle === Handles.statusCurrentUser) {
                    shellProbes += 1;
                    if (shellProbes === 1) events.push('shell-visible');
                    return Promise.resolve(true);
                  }
                  return Promise.resolve(false);
                },
                wait: () => Promise.resolve(),
                expect: {
                  visible: () => {
                    events.push(`expect-visible:${handle}`);
                    return Promise.resolve();
                  },
                  hidden: () => Promise.resolve(),
                  text: () => Promise.resolve(),
                },
              }),
          }),
          close: () => Promise.resolve(),
        }),
    },
  };
}

test('opening an in-app link on an offline webview actor navigates via SPA history instead of HTTP reload', async () => {
  let path = '/';
  const navigated: string[] = [];
  const evaluated: string[] = [];
  const offlineCalls: boolean[] = [];

  const entry = await launchWebviewActor({
    ui: { kind: 'bun-webview', webOrigin: ORIGIN },
    id: 'bob',
    harness: {
      appBuilds: createHarnessAppBuilds(),
      clientNamespace: unwired,
    },
    browserStorage: offlineWebviewFixture({
      currentPath: () => path,
      onNavigate: (url) => {
        navigated.push(url);
      },
      onEvaluate: (script) => {
        evaluated.push(script);
        if (script.includes('location.pathname')) return path;
        if (script.includes('history.pushState')) path = '/space/abc';
        return null;
      },
      onSetOffline: (offline) => {
        offlineCalls.push(offline);
      },
    }),
  });

  await entry.handle.network.cut();
  expect(offlineCalls).toEqual([true]);

  await entry.handle.openLink('/space/abc');
  expect(navigated).toEqual([]);
  expect(evaluated.some((script) => script.includes('history.pushState'))).toBe(
    true
  );
  expect(evaluated.some((script) => script.includes('popstate'))).toBe(true);

  const evalCountBeforeNoop = evaluated.length;
  await entry.handle.openLink('/space/abc');
  expect(navigated).toEqual([]);
  expect(
    evaluated
      .slice(evalCountBeforeNoop)
      .some((script) => script.includes('history.pushState'))
  ).toBe(false);
});

test('reopening an offline webview actor waits for shell and chrome settle before re-applying offline', async () => {
  const events: string[] = [];
  const offline = { value: true };
  let now = 0;

  const entry = await launchWebviewActor({
    ui: { kind: 'bun-webview', webOrigin: ORIGIN },
    id: 'alice',
    offlineState: {
      get: () => offline.value,
      set: (next) => {
        offline.value = next;
      },
    },
    harness: {
      appBuilds: createHarnessAppBuilds(),
      clientNamespace: unwired,
    },
    browserStorage: reopenStorageFixture(events),
  });

  expect(events).toEqual([]);

  await ensureActor(
    {
      actors: new Map<string, ActorHandle>(),
      runtime: { launchActor: () => Promise.resolve(entry.handle) },
      session: {
        ports: {
          ui: { kind: 'bun-webview', webOrigin: ORIGIN },
          timers: noopTimers,
        },
        scheduler: {
          virtual: true,
          clock: {
            now: () => now,
            advance: (ms: number) => {
              now += ms;
            },
            set: (ms: number) => {
              now = ms;
            },
            reset: () => {
              now = 0;
            },
          },
          starvedAdvances: () => 0,
        },
        advanceTime: (ms: number) => {
          now += ms;
          return Promise.resolve();
        },
        waitForIdle: () => Promise.resolve(),
      },
    },
    'alice'
  );

  expect(events).toContain('shell-visible');
  expect(events.at(-1)).toBe('setOffline(true)');
  expect(events.indexOf('shell-visible')).toBeLessThan(
    events.indexOf('setOffline(true)')
  );
});
