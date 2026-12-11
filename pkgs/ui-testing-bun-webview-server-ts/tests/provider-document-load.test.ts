import { expect, test } from 'bun:test';
import { createBrowserRequestHandler } from '@pkgs/ui-testing-bun-webview-server-ts/browser-process-server';
import { chromeDocumentLoad } from '@pkgs/ui-testing-bun-webview-server-ts/chrome-document-load';
import {
  fakeDriver,
  messageField,
  stillLayout,
} from './browser-driver.fixture';

// regression: battleship-google-chooser-before-dom
test('Bob reads the provider after its main document is ready despite the earlier loading=false', async () => {
  const view = Object.assign(new EventTarget(), {
    url: 'http://app.test',
    title: 'Account',
    loading: false,
  });
  const documentLoad = chromeDocumentLoad(view);
  const replies: unknown[] = [];
  const handler = createBrowserRequestHandler(
    async () => ({
      view,
      driver: fakeDriver(),
      layout: stillLayout,
      documentLoad,
      close: async () => {},
    }),
    (reply) => replies.push(reply)
  );
  await handler.handle({ id: 1, open: {} });
  const document = async () => {
    await handler.handle({
      id: 2,
      call: { target: 'view', path: [], method: 'readyDocument', args: [] },
    });
    return messageField(replies.at(-1), 'value');
  };
  const event = (type: string, frameId = 'main') =>
    view.dispatchEvent(new MessageEvent(type, { data: { frameId } }));
  event('Page.frameStartedLoading');
  event('Page.domContentEventFired');
  event('Page.frameStoppedLoading');
  event('Page.frameStartedLoading');
  view.url = 'http://google.test/authorize';
  event('Page.frameStartedLoading', 'child');
  event('Page.frameStoppedLoading', 'child');
  expect(await document()).toBeNull();
  event('Page.domContentEventFired');
  expect(await document()).toEqual({
    origin: 'http://google.test',
    title: 'Account',
  });
  event('Page.frameStartedLoading', 'child');
  expect(documentLoad()).toEqual({ loading: false, navigation: 2 });
  event('Page.frameStartedLoading');
  event('Page.frameStoppedLoading');
  expect(documentLoad()).toEqual({ loading: false, navigation: 3 });
});
