import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createDeadlineFetch } from '@pkgs/http-client-shared-ts/deadline-fetch';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';

// regression: stalled-response-keeps-choice-working
test('a stalled mutation transport settles even when it ignores cancellation', async () => {
  const { clock, timers } = createHarnessClock();
  const fetch = createDeadlineFetch({
    fetch: () => new Promise(() => {}),
    timers,
  });
  let outcome: unknown;
  const request = fetch('http://localhost:5428/api/mutations', {
    method: 'POST',
  }).catch((error: unknown) => {
    outcome = error;
  });
  clock.advance(10_000);
  await request;
  expect(outcome).toBeInstanceOf(HttpNetworkError);
});

// regression: stalled-response-keeps-choice-working
test('receiving headers does not leave a stalled response body waiting forever', async () => {
  const { clock, timers } = createHarnessClock();
  let cancelled = false;
  const fetch = createDeadlineFetch({
    timers,
    fetch: async () =>
      new Response(
        new ReadableStream({
          cancel() {
            cancelled = true;
          },
        }),
        { headers: { 'content-type': 'application/json' } }
      ),
  });
  const response = await fetch('http://localhost:5428/api/query');
  let outcome: unknown;
  const body = response.json().catch((error: unknown) => {
    outcome = error;
  });
  clock.advance(10_000);
  await body;
  expect(outcome).toBeInstanceOf(HttpNetworkError);
  expect(cancelled).toBe(true);
});

test('a healthy response releases its deadline after its body is consumed', async () => {
  const { clock, timers } = createHarnessClock();
  const fetch = createDeadlineFetch({
    timers,
    fetch: async () => new Response('ok'),
  });
  expect(await (await fetch('http://localhost:5428/api/query')).text()).toBe(
    'ok'
  );
  expect(clock.pendingOneShotCount()).toBe(0);
});

test('caller cancellation settles a transport that ignores its signal', async () => {
  const { clock, timers } = createHarnessClock();
  const controller = new AbortController();
  const fetch = createDeadlineFetch({
    timers,
    fetch: () => new Promise(() => {}),
  });
  const result = fetch('http://localhost:5428/api/query', {
    signal: controller.signal,
  }).catch((error: unknown) => error);
  controller.abort();
  const outcome = await result;
  expect(outcome instanceof Error ? outcome.name : undefined).toBe(
    'HttpAbortError'
  );
  expect(clock.pendingOneShotCount()).toBe(0);
});

test('a late response is disposed after the caller has stopped waiting', async () => {
  const { clock, timers } = createHarnessClock();
  const transport: { deliver?: (response: Response) => void } = {};
  let cancelled = false;
  const fetch = createDeadlineFetch({
    timers,
    fetch: () =>
      new Promise((resolve) => {
        transport.deliver = resolve;
      }),
  });
  const result = fetch('http://localhost:5428/api/mutations', {
    method: 'POST',
  }).catch((error: unknown) => error);
  clock.advance(10_000);
  expect(await result).toBeInstanceOf(HttpNetworkError);
  const deliver = transport.deliver;
  if (deliver === undefined) throw new Error('transport was never started');
  deliver(
    new Response(
      new ReadableStream({
        cancel() {
          cancelled = true;
        },
      })
    )
  );
  for (let turn = 0; turn < 8; turn++) await Promise.resolve();
  expect(cancelled).toBe(true);
  expect(clock.pendingOneShotCount()).toBe(0);
});

// regression: stalled-response-keeps-choice-working
test('a stalled body tells the availability owner which request stopped answering', async () => {
  const { clock, timers } = createHarnessClock();
  const timedOut: (RequestInfo | URL)[] = [];
  const fetch = createDeadlineFetch({
    timers,
    fetch: async () => new Response(new ReadableStream()),
    onTimeout: (input) => timedOut.push(input),
  });
  const href = 'http://localhost:5428/api/query';
  const response = await fetch(href);
  const result = response.text().catch((error: unknown) => error);
  clock.advance(10_000);
  expect(await result).toBeInstanceOf(HttpNetworkError);
  expect(timedOut).toEqual([href]);
});
