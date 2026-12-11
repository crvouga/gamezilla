import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type BrowserDevice,
  createBrowserRequestHandler,
} from '@pkgs/ui-testing-bun-webview-server-ts/browser-process-server';
import { remoteBrowserDriver } from '@pkgs/ui-testing-bun-webview-server-ts/remote-browser-driver';
import {
  fakeDriver,
  messageField,
  stillLayout,
} from './browser-driver.fixture';

function device() {
  let inFlight = 0;
  const settle: (() => void)[] = [];
  const view = {
    url: 'http://127.0.0.1:33333/sso-callback?code=x',
    title: 'Continue to your app · OAuth Emulator',
    loading: false,
    evaluate: () => {
      if (inFlight > 0)
        return Promise.reject(
          new Error('Invalid state: an evaluate() is already pending')
        );
      inFlight += 1;
      return new Promise<string>((resolve) =>
        settle.push(() => {
          inFlight -= 1;
          resolve('done');
        })
      );
    },
  };
  let closed = 0;
  const value: BrowserDevice = {
    driver: fakeDriver(),
    layout: stillLayout,
    view,
    close: () => {
      closed += 1;
      return Promise.resolve();
    },
  };
  return { value, view, settle, closed: () => closed };
}

const evaluate = (id: number) => ({
  id,
  call: { target: 'view' as const, path: [], method: 'evaluate', args: ['1'] },
});

// regression: quoridor-space-link-opening
test('Bob starts the invitation document in the foreground after using another tab', async () => {
  const url =
    'http://127.0.0.1:38451/space/7a1831a1-2fe8-409c-993a-5344130fba5c';
  let foreground = false;
  const documents: { url: string; foreground: boolean }[] = [];
  const browser = {
    ...device().value,
    activateBeforeNavigate: async () => {
      foreground = true;
    },
    view: {
      navigate: async (url: string) => {
        documents.push({ url, foreground });
      },
    },
  };
  const handler = createBrowserRequestHandler(
    async () => browser,
    () => {}
  );
  await handler.handle({ id: 1, open: {} });
  await handler.handle({
    id: 2,
    call: { target: 'view', method: 'navigate', path: [], args: [url] },
  });
  expect(documents).toEqual([{ url, foreground: true }]);
});

function hasKey(message: unknown, key: string): boolean {
  return typeof message === 'object' && message !== null && key in message;
}

function replyValue(sent: readonly unknown[], id: number): unknown {
  const reply = sent.find(
    (message) => messageField(message, 'id') === id && hasKey(message, 'value')
  );
  return messageField(reply, 'value');
}

function replyOutcomes(sent: readonly unknown[]): unknown[][] {
  return sent.flatMap((message) => {
    const id = messageField(message, 'id');
    if (hasKey(message, 'error')) return [[id, messageField(message, 'error')]];
    if (hasKey(message, 'value')) return [[id, messageField(message, 'value')]];
    return [];
  });
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

test('a call sent while another still runs waits its turn instead of colliding in the view', async () => {
  // regression: isolated-browser-concurrent-evaluate
  const d = device();
  const sent: unknown[] = [];
  const handler = createBrowserRequestHandler(
    () => Promise.resolve(d.value),
    (message) => sent.push(message)
  );
  await handler.handle({ id: 1, open: {} });
  const first = handler.handle(evaluate(2));
  const second = handler.handle(evaluate(3));
  await flush();
  expect(d.settle).toHaveLength(1);
  present(d.settle[0], 'd.settle[0]')();
  await first;
  await flush();
  present(d.settle[1], 'd.settle[1]')();
  await second;
  expect(replyOutcomes(sent)).toEqual([
    [1, true],
    [2, 'done'],
    [3, 'done'],
  ]);
});

test('native navigation metadata and closing are answered while a page call is stuck', async () => {
  const d = device();
  const sent: unknown[] = [];
  const handler = createBrowserRequestHandler(
    () => Promise.resolve(d.value),
    (message) => sent.push(message)
  );
  await handler.handle({ id: 1, open: {} });
  void handler.handle(evaluate(2));
  const origin = {
    target: 'view' as const,
    path: [],
    method: 'readyDocument',
    args: [],
  };
  d.view.loading = true;
  await handler.handle({ id: 5, call: origin });
  d.view.loading = false;
  await handler.handle({ id: 6, call: origin });
  expect(replyValue(sent, 5)).toBeNull();
  expect(replyValue(sent, 6)).toEqual({
    origin: 'http://127.0.0.1:33333',
    title: 'Continue to your app · OAuth Emulator',
  });
  await handler.handle({
    id: 3,
    call: { target: 'view', path: [], method: 'loadedUrl', args: [] },
  });
  await handler.handle({
    id: 4,
    call: { target: 'driver', path: [], method: 'close', args: [] },
  });
  expect(replyValue(sent, 3)).toBe(
    'http://127.0.0.1:33333/sso-callback?code=x'
  );
  expect(d.closed()).toBe(1);
  expect(handler.device()).toBeNull();
});

const SAMPLE_INVENTORY = {
  pressables: [
    {
      testId: 'nav-back',
      role: 'button',
      accessibleName: 'Back',
      structuralPath: 'nav-back',
      text: 'Back',
    },
  ],
  inputs: [],
  canGoBack: true,
  screen: 'more',
  errors: [],
};

const SAMPLE_FOCUS = {
  testId: 'nav-back',
  screen: 'more',
  tagName: 'button',
  role: 'button',
};

function makeForwardingBrowserDevice() {
  let activated = 0;
  const offlineCalls: boolean[] = [];
  const browser: BrowserDevice = {
    ...device().value,
    setOffline: async (offline: boolean) => {
      offlineCalls.push(offline);
      return true;
    },
    driver: Object.assign(fakeDriver(), {
      inventory: async () => SAMPLE_INVENTORY,
      activate: async () => {
        activated += 1;
      },
      activeFocus: async () => SAMPLE_FOCUS,
    }),
  };
  return { browser, activated: () => activated, offlineCalls };
}

test('remoteBrowserDriver forwards inventory, activate, activeFocus and setOffline across IPC', async () => {
  const fixture = makeForwardingBrowserDevice();
  const sent: unknown[] = [];
  const handler = createBrowserRequestHandler(
    async () => fixture.browser,
    (message) => sent.push(message)
  );
  await handler.handle({ id: 1, open: {} });
  let nextId = 2;
  const rpc = async (call: {
    readonly target:
      | 'driver'
      | 'node'
      | 'document-node'
      | 'view'
      | 'screencast';
    readonly path: readonly string[];
    readonly method: string;
    readonly args: readonly unknown[];
  }) => {
    const id = nextId++;
    await handler.handle({ id, call });
    return replyValue(sent, id);
  };
  const remote = remoteBrowserDriver(rpc);
  expect(await remote.inventory()).toEqual(SAMPLE_INVENTORY);
  await remote.activate?.();
  expect(fixture.activated()).toBe(1);
  expect(await remote.activeFocus?.()).toEqual(SAMPLE_FOCUS);
  expect(
    await rpc({ target: 'view', path: [], method: 'setOffline', args: [true] })
  ).toBe(true);
  expect(
    await rpc({ target: 'view', path: [], method: 'setOffline', args: [false] })
  ).toBe(true);
  expect(fixture.offlineCalls).toEqual([true, false]);
});
