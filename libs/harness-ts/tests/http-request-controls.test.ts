import { expect, test } from 'bun:test';
import { createHttpRequestControls } from '@libs/harness-ts/http-request-controls';

function backend() {
  const seen: string[] = [];
  return {
    seen,
    http: async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(`${init?.method ?? 'GET'} ${String(input)}`);
      return new Response('ok');
    },
  };
}

test('a path ending in the wildcard mark holds every request beneath it until released', async () => {
  const controls = createHttpRequestControls();
  const server = backend();
  const http = controls.wrap('alice', server.http);
  controls.set('alice', 'PUT', '/api/blobs/*', 'hold');
  const first = http('/api/blobs/a/chunks/0', { method: 'PUT' });
  const second = http('/api/blobs/b/chunks/1', { method: 'PUT' });
  await http('/api/blobs/a', { method: 'GET' });
  await http('/api/query', { method: 'PUT' });
  expect(server.seen).toEqual(['GET /api/blobs/a', 'PUT /api/query']);
  controls.set('alice', 'PUT', '/api/blobs/*', null);
  expect((await first).status).toBe(200);
  expect((await second).status).toBe(200);
  expect(server.seen).toContain('PUT /api/blobs/a/chunks/0');
  expect(server.seen).toContain('PUT /api/blobs/b/chunks/1');
});

test('failing a wildcard rule answers held and new requests with a service failure', async () => {
  const controls = createHttpRequestControls();
  const server = backend();
  const http = controls.wrap('alice', server.http);
  controls.set('alice', 'PUT', '/api/blobs/*', 'hold');
  const held = http('/api/blobs/a/chunks/0', { method: 'PUT' });
  controls.set('alice', 'PUT', '/api/blobs/*', 'fail');
  expect((await held).status).toBe(503);
  expect((await http('/api/blobs/c/chunks/0', { method: 'PUT' })).status).toBe(
    503
  );
  expect(server.seen).toEqual([]);
});

test('a wildcard rule applies only to the actor it was set for', async () => {
  const controls = createHttpRequestControls();
  const server = backend();
  controls.set('alice', 'PUT', '/api/blobs/*', 'fail');
  const bob = controls.wrap('bob', server.http);
  expect((await bob('/api/blobs/a/chunks/0', { method: 'PUT' })).status).toBe(
    200
  );
});
