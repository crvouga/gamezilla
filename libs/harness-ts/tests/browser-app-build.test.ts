import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { createHarnessAppBuilds } from '@libs/harness-ts/app-build';
import {
  launchWebviewActor,
  type WebviewBrowserStorage,
} from '@libs/harness-ts/launch-actor';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { unwired, unwiredDriver } from './unwired-driver';

type Page = {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
};

function browserDevice() {
  const sent: string[] = [];
  const openDocument = (): Page => ({
    fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      sent.push(`${String(input)} ${headers.get(SYNC_PROTOCOL_HEADER)}`);
      return Promise.resolve(new Response(null, { status: 204 }));
    },
  });
  let page = openDocument();
  const view = {
    documentControls: unwired,
    readyDocument: unwired,
    loadedUrl: unwired,
    resize: unwired,
    navigate: () => {
      page = openDocument();
      return Promise.resolve();
    },
    evaluate: (script: string) =>
      Promise.resolve(
        script.includes('__harnessAppBuild')
          ? runInNewContext(script, { window: page, Headers, Request })
          : null
      ),
  };
  const storage: WebviewBrowserStorage = {
    dataStore: { directory: '/devices/alice' },
    browser: {
      open: () =>
        Promise.resolve({
          view,
          driver: unwiredDriver({ launch: () => Promise.resolve() }),
          close: () => Promise.resolve(),
        }),
    },
  };
  const sync = () =>
    page.fetch('https://api.test/sync/pull', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
      },
      body: '{}',
    });
  const other = () => page.fetch('https://api.test/api/health');
  return { sent, storage, sync, other };
}

// regression: browser-outdated-app-build-ignored
test('a browser device on an outdated build speaks the outdated protocol from its own page', async () => {
  const device = browserDevice();
  const appBuilds = createHarnessAppBuilds();
  const { handle, closeResources } = await launchWebviewActor({
    ui: { kind: 'bun-webview', webOrigin: 'https://web.test' },
    id: 'alice',
    harness: { appBuilds, clientNamespace: unwired },
    browserStorage: device.storage,
  });
  const current = String(SYNC_PROTOCOL_VERSION);
  const outdated = String(SYNC_PROTOCOL_VERSION - 1);
  await device.sync();
  await appBuilds.set('alice', 'outdated');
  await device.sync();
  await device.other();
  await appBuilds.set('bob', 'current');
  await handle.openLink('/spaces');
  await device.sync();
  await appBuilds.set('alice', 'current');
  await device.sync();
  await closeResources();
  await appBuilds.set('alice', 'outdated');
  expect(device.sent).toEqual([
    `https://api.test/sync/pull ${current}`,
    `https://api.test/sync/pull ${outdated}`,
    'https://api.test/api/health null',
    `https://api.test/sync/pull ${outdated}`,
    `https://api.test/sync/pull ${current}`,
  ]);
});

test('a browser device reopened on an outdated build speaks the outdated protocol', async () => {
  const device = browserDevice();
  const appBuilds = createHarnessAppBuilds();
  await appBuilds.set('alice', 'outdated');
  await launchWebviewActor({
    ui: { kind: 'bun-webview', webOrigin: 'https://web.test' },
    id: 'alice',
    harness: { appBuilds, clientNamespace: unwired },
    browserStorage: device.storage,
  });
  await device.sync();
  expect(device.sent).toEqual([
    `https://api.test/sync/pull ${SYNC_PROTOCOL_VERSION - 1}`,
  ]);
});
