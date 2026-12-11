import { expect, mock, test } from 'bun:test';
import { createBrowserRequestHandler } from '@pkgs/ui-testing-bun-webview-server-ts/browser-process-server';
import {
  chromeExposedControl,
  documentMarker,
  visibleDocumentRegion,
} from '@pkgs/ui-testing-bun-webview-server-ts/document-region';
import { documentControls } from '@pkgs/ui-testing-bun-webview-server-ts/remote-browser-driver';
import {
  fakeDriver,
  fakeNode,
  messageField,
  stillLayout,
} from './browser-driver.fixture';

const google = 'http://google.test';
const markers = {
  'Choose an account': 'oauth-mock-chooser',
  'Review access': 'oauth-mock-consent',
  'This sign-in expired': 'oauth-mock-error',
};
test('the unknown Google document is identified by its exposed region through the browser process', async () => {
  const get = mock((id: string, scope?: string) => {
    expect(scope).toBe('document');
    return fakeNode(() => Promise.resolve(id === 'oauth-mock-chooser'));
  });
  let reply: unknown;
  const handler = createBrowserRequestHandler(
    async () => ({
      view: { url: google, loading: false },
      driver: fakeDriver(get),
      layout: stillLayout,
      close: async () => {},
    }),
    (message) => {
      reply = message;
    }
  );
  await handler.handle({ id: 1, open: {} });
  const controls = documentControls(async (call) => {
    await handler.handle({ id: 2, call });
    return messageField(reply, 'value');
  });
  expect(await controls.visibleRegion(google, markers)).toBe(
    'oauth-mock-chooser'
  );
  expect(get).toHaveBeenCalledTimes(3);
});

test.each([
  [['oauth-mock-chooser', 'oauth-mock-consent'], null],
  [[], null],
  [['unrecognized-form'], null],
  [['oauth-mock-error'], 'oauth-mock-error'],
] as const)(
  'only a single matching form identifies the next action',
  async (visible: readonly string[], expected) => {
    const read = documentMarker((id) => ({
      isVisible: () => Promise.resolve(visible.includes(id)),
    }));
    expect(await read(markers)).toBe(expected);
  }
);

test('a form read is scoped to the ready provider document, including a same-URL reload', async () => {
  let state = { url: 'http://app.test', loading: false, navigation: 1 };
  const read = mock(async () => 'oauth-mock-chooser');
  const region = visibleDocumentRegion(() => state, read);
  expect(await region(google, markers)).toBeNull();
  state = { ...state, url: google, loading: true };
  expect(await region(google, markers)).toBeNull();
  expect(read).not.toHaveBeenCalled();
  state = { ...state, loading: false };
  const result = region(google, markers);
  state = { ...state, navigation: 2 };
  expect(await result).toBeNull();
  expect(await region(google, markers)).toBe('oauth-mock-chooser');
});

// regression: word-tiles-listed-account-page-read
test('a listed account is found by its test id without running page script', async () => {
  const account = 'oauth-mock-account-bob.c2988586';
  const cdp = mock(async (method: string) =>
    method === 'DOM.getDocument' ? { root: { nodeId: 1 } } : { nodeId: 7 }
  );
  expect(await chromeExposedControl(cdp)(account)).toBe(true);
  expect(cdp).toHaveBeenNthCalledWith(1, 'DOM.getDocument', { nodeId: 0 });
  expect(cdp).toHaveBeenNthCalledWith(2, 'DOM.querySelector', {
    nodeId: 1,
    selector: `[data-testid="${account}"]`,
  });
});

test('a missing listed account is absent from the document', async () => {
  const cdp = mock(async (method: string) =>
    method === 'DOM.getDocument' ? { root: { nodeId: 1 } } : { nodeId: 0 }
  );
  expect(await chromeExposedControl(cdp)('oauth-mock-account-alice')).toBe(
    false
  );
});

test('WebKit identifies a visible form using its document controls', async () => {
  const read = documentMarker((id) => ({
    isVisible: async () => id === 'oauth-mock-consent',
  }));
  expect(await read(markers)).toBe('oauth-mock-consent');
});

// regression: provider-form-read-bypasses-document-queue
test('a provider form read waits for the ongoing document operation', async () => {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const reads: string[] = [];
  const readNode = (id: string) =>
    fakeNode(async () => {
      reads.push(id);
      if (id === 'ongoing-control') {
        entered.resolve();
        await release.promise;
      }
      return id === 'oauth-mock-consent';
    });
  const handler = createBrowserRequestHandler(
    async () => ({
      view: { url: google, loading: false },
      driver: fakeDriver(readNode),
      layout: stillLayout,
      close: async () => {},
    }),
    () => {}
  );
  await handler.handle({ id: 1, open: {} });
  const ongoing = handler.handle({
    id: 2,
    call: {
      target: 'document-node',
      path: ['ongoing-control'],
      method: 'isVisible',
      args: [],
    },
  });
  await entered.promise;
  const form = handler.handle({
    id: 3,
    call: {
      target: 'view',
      path: [],
      method: 'visibleRegion',
      args: [google, markers],
    },
  });
  expect(reads).toEqual(['ongoing-control']);
  release.resolve();
  await Promise.all([ongoing, form]);
  expect(reads).toEqual(['ongoing-control', ...Object.values(markers)]);
});
