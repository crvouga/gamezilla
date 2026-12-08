import { expect, test } from 'bun:test';
import { serveFetch } from '@libs/app-root-shared-ts/serve-fetch';

test('serveFetch materializes JSON bodies so callers can read text()', async () => {
  const fetch = serveFetch(async () =>
    Response.json(
      { userId: 'u1', accountId: 'u1', isAnon: true },
      { status: 200 }
    )
  );
  const res = await fetch('http://harness.local/api/identity/anon/ensure', {
    method: 'POST',
  });
  expect(res.status).toBe(200);
  const text = await res.text();
  expect(text.length).toBeGreaterThan(0);
  expect(JSON.parse(text)).toEqual({
    userId: 'u1',
    accountId: 'u1',
    isAnon: true,
  });
});

test('serveFetch maps handler throws to a 500 Response', async () => {
  const fetch = serveFetch(async () => {
    throw new Error('boom');
  });
  const res = await fetch('http://harness.local/x');
  expect(res.status).toBe(500);
  const text = await res.text();
  expect(text).toBe('boom');
});

test('serveFetch recovers JSON from _bodyInit when stream body was wiped', async () => {
  const payload = JSON.stringify({ accountId: 'acc-1' });
  const fetch = serveFetch(async () => {
    return Object.assign(
      new Response(undefined, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
      { _bodyInit: payload }
    );
  });
  const res = await fetch('http://harness.local/api/identity/refresh', {
    method: 'POST',
  });
  expect(res.status).toBe(200);
  const text = await res.text();
  expect(JSON.parse(text)).toEqual({ accountId: 'acc-1' });
});

test('serveFetch preserves arbitrary binary bytes without UTF-8 corruption', async () => {
  const expected = new Uint8Array([0x00, 0x80, 0xfe, 0xff, 0xc3, 0x28, 0x42]);
  const captured: Uint8Array[] = [];
  const fetch = serveFetch(async (req) => {
    captured.push(new Uint8Array(await req.arrayBuffer()));
    return new Response(expected, {
      status: 200,
      headers: { 'content-type': 'application/octet-stream' },
    });
  });
  const res = await fetch('http://harness.local/api/blob', {
    method: 'POST',
    body: expected,
  });
  expect(res.status).toBe(200);
  expect(captured).toEqual([expected]);
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(expected);
});

test('serveFetch returns a null body for 204 No Content without throwing', async () => {
  const fetch = serveFetch(async () => new Response(null, { status: 204 }));
  const res = await fetch('http://harness.local/api/room');
  expect(res.status).toBe(204);
  expect(res.body).toBeNull();
});

test('serveFetch honors pre-aborted and in-flight AbortSignal', async () => {
  const already = new AbortController();
  already.abort(new DOMException('cancelled', 'AbortError'));
  let called = 0;
  const fetch = serveFetch(async () => {
    called += 1;
    return new Response('ok');
  });
  await expect(
    fetch('http://harness.local/api/slow', { signal: already.signal })
  ).rejects.toThrow();
  expect(called).toBe(0);

  const inFlight = new AbortController();
  const slowFetch = serveFetch(() => new Promise<Response>(() => undefined));
  const pending = slowFetch('http://harness.local/api/slow', {
    signal: inFlight.signal,
  });
  inFlight.abort();
  await expect(pending).rejects.toThrow();
});
