import { describe, expect, test } from 'bun:test';
import { crossOriginFetch } from '@apps/product-ts/cross-origin-fetch';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

const WEB = 'https://www.example.test';
const API = 'https://api.example.test';

type Sent = { readonly method: string; readonly headers: Headers };

/** An API answering every preflight and request with `cors` headers. */
function api(cors: {
  readonly preflight?: Record<string, string>;
  readonly answer?: Record<string, string>;
}): { readonly http: HttpClient; readonly sent: Sent[] } {
  const sent: Sent[] = [];
  return {
    sent,
    http: {
      fetch: (_input, init) => {
        const method = init?.method ?? 'GET';
        sent.push({ method, headers: new Headers(init?.headers) });
        return Promise.resolve(
          method === 'OPTIONS'
            ? new Response(null, { status: 204, headers: cors.preflight ?? {} })
            : new Response('{"token":"t"}', {
                status: 200,
                headers: {
                  'content-type': 'application/json',
                  'set-auth-token': 't',
                  ...cors.answer,
                },
              })
        );
      },
    },
  };
}

const allowed = {
  'access-control-allow-origin': WEB,
  'access-control-allow-methods': 'GET, POST',
  'access-control-allow-headers': 'Authorization, Content-Type',
};

const postJson = (fetch: ReturnType<typeof crossOriginFetch>) =>
  fetch(`${API}/api/auth/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer x' },
    body: '{}',
  });

describe('crossOriginFetch', () => {
  test('asks first, sends the page origin, and reads only exposed headers', async () => {
    const { http, sent } = api({
      preflight: allowed,
      answer: {
        'access-control-allow-origin': WEB,
        'access-control-expose-headers': 'set-auth-token',
      },
    });
    const res = await postJson(crossOriginFetch(http, WEB));
    expect(sent.map((s) => s.method)).toEqual(['OPTIONS', 'POST']);
    expect(sent[0]?.headers.get('access-control-request-headers')).toBe(
      'authorization,content-type'
    );
    expect(sent[1]?.headers.get('origin')).toBe(WEB);
    expect(res.headers.get('set-auth-token')).toBe('t');
    expect(res.headers.get('content-type')).toBe('application/json');
    expect(await res.json()).toEqual({ token: 't' });
  });

  test('hides a header the API did not expose', async () => {
    const { http } = api({
      preflight: allowed,
      answer: { 'access-control-allow-origin': WEB },
    });
    const res = await postJson(crossOriginFetch(http, WEB));
    expect(res.headers.get('set-auth-token')).toBeNull();
  });

  test('fails when the preflight does not allow a header', async () => {
    const { http, sent } = api({
      preflight: {
        ...allowed,
        'access-control-allow-headers': 'Content-Type',
      },
    });
    await expect(postJson(crossOriginFetch(http, WEB))).rejects.toThrow(
      'the preflight did not allow the authorization header'
    );
    expect(sent.map((s) => s.method)).toEqual(['OPTIONS']);
  });

  test('fails when the answer does not allow the web origin', async () => {
    const { http } = api({ preflight: allowed });
    await expect(postJson(crossOriginFetch(http, WEB))).rejects.toThrow(
      'the answer did not allow the web origin'
    );
  });

  test('a simple request is sent without asking', async () => {
    const { http, sent } = api({
      answer: { 'access-control-allow-origin': '*' },
    });
    const res = await crossOriginFetch(http, WEB)(`${API}/api/health`);
    expect(res.status).toBe(200);
    expect(sent.map((s) => s.method)).toEqual(['GET']);
  });

  test('a same-origin request is the page’s own and passes through', async () => {
    const { http, sent } = api({});
    const res = await crossOriginFetch(http, WEB)(`${WEB}/index.html`);
    expect(res.headers.get('set-auth-token')).toBe('t');
    expect(sent[0]?.headers.get('origin')).toBeNull();
  });
});
