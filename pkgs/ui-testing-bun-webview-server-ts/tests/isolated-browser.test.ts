import { expect, test } from 'bun:test';
import type { IsolatedWorker } from '@pkgs/os-server-ts/wall-isolated-worker';
import { createIsolatedBrowserProcess } from '@pkgs/ui-testing-bun-webview-server-ts/wall-io';
import { ElementNotFoundError } from '@pkgs/ui-testing-root-shared-ts/element-not-found-error';
import { asError, messageField } from './browser-driver.fixture';

function worker() {
  let receive: (value: unknown) => void = () => {};
  const requests: unknown[] = [];
  let terminations = 0;
  const process: IsolatedWorker = {
    post: (raw) => {
      requests.push(raw);
      const method = messageField(messageField(raw, 'call'), 'method');
      receive({
        id: messageField(raw, 'id'),
        value: method === 'screenshot' ? 'iVBORw==' : true,
      });
    },
    subscribe: (listener) => {
      receive = listener;
      return () => {};
    },
    onError: () => () => {},
    terminate: () => {
      terminations += 1;
    },
  };
  return { process, requests, terminations: () => terminations };
}

// regression: stack-browser-profile-cross-device-authentication
test('each fresh Alice device owns a process; reopening keeps only its own profile', async () => {
  const workers: ReturnType<typeof worker>[] = [];
  const spawn = () => {
    const child = worker();
    workers.push(child);
    return child.process;
  };
  const first = {
    initialUrl: 'http://127.0.0.1:34305',
    actorId: 'alice',
    dataStore: { directory: '/devices/first-alice' },
  };
  const fresh = { ...first, dataStore: { directory: '/devices/fresh-alice' } };
  const firstProcess = createIsolatedBrowserProcess(spawn);
  const freshProcess = createIsolatedBrowserProcess(spawn);
  const alice = await firstProcess.open(first);
  const another = await freshProcess.open(fresh);
  await alice.view.evaluate(
    "localStorage.setItem('identity', 'alice.559006d7@gmail.com')"
  );
  await another.driver.get('account-sign-in').isVisible();
  await alice.close();
  await alice.close();
  const reopened = await firstProcess.open(first);
  expect(workers).toHaveLength(2);
  expect(
    workers.map((child) =>
      child.requests
        .filter((request) => messageField(request, 'open') !== undefined)
        .map((request) => messageField(request, 'open'))
    )
  ).toEqual([[first, first], [fresh]]);
  expect(workers[0]?.terminations()).toBe(0);
  expect(workers[1]?.terminations()).toBe(0);
  await reopened.close();
  await another.close();
  await firstProcess.close();
  await freshProcess.close();
  expect(workers.map((child) => child.terminations())).toEqual([1, 1]);
});

test('the isolated native facade retains resize and screenshot bytes', async () => {
  const child = worker();
  const process = createIsolatedBrowserProcess(() => child.process);
  const browser = await process.open({
    initialUrl: 'http://localhost',
    dataStore: { directory: '/device' },
  });
  await browser.view.resize(768, 1024);
  expect(child.requests.at(-1)).toMatchObject({
    call: { target: 'view', method: 'resize', args: [768, 1024] },
  });
  expect(await browser.view.screenshot({ encoding: 'buffer' })).toEqual(
    Buffer.from([137, 80, 78, 71])
  );
  await browser.close();
  await process.close();
});

test('device cleanup waits for the owned process to exit', async () => {
  const child = worker();
  const exit = Promise.withResolvers<void>();
  child.process.terminate = () => exit.promise;
  const device = createIsolatedBrowserProcess(() => child.process);
  let closed = false;
  const closing = device.close().then(() => {
    closed = true;
  });
  await Promise.resolve();
  expect(closed).toBe(false);
  exit.resolve();
  await closing;
  expect(closed).toBe(true);
});

// regression: browser-process-error-class-lost
test('a missing element in the browser process is still an ElementNotFoundError', async () => {
  const child = worker();
  const post = child.process.post;
  let receive: (value: unknown) => void = () => {};
  const subscribe = child.process.subscribe;
  child.process.subscribe = (listener) => {
    receive = listener;
    return subscribe(listener);
  };
  child.process.post = (raw) => {
    if (messageField(messageField(raw, 'call'), 'method') !== 'text')
      return post(raw);
    receive({
      id: messageField(raw, 'id'),
      error: 'Element not found: testId("game-session-debug")',
      errorName: 'ElementNotFoundError',
    });
  };
  const process = createIsolatedBrowserProcess(() => child.process);
  const browser = await process.open({
    initialUrl: 'http://localhost',
    dataStore: { directory: '/device' },
  });
  const missing = await browser.driver
    .get('game-session-debug')
    .text()
    .catch((error: unknown) => error);
  expect(missing).toBeInstanceOf(ElementNotFoundError);
  expect(asError(missing).name).toBe('ElementNotFoundError');
  expect(asError(missing).message).toContain('game-session-debug');
  await browser.close();
  await process.close();
});
