/**
 * A fetch that sees the API the way a page on the web origin does. The web
 * app and its API live on different origins, so the browser asks before a
 * request it cannot send unannounced (a preflight), refuses an answer the API
 * did not allow for the page's origin, and hides every header the API did not
 * expose. A sign-in that works over plain HTTP but breaks any of those rules
 * leaves every person on the web signed out; this fails the same way instead.
 */

import type { HttpClient, HttpFetch } from '@pkgs/http-client-shared-ts/types';

const SIMPLE_METHODS = new Set(['GET', 'HEAD', 'POST']);
const SIMPLE_REQUEST_HEADERS = new Set([
  'accept',
  'accept-language',
  'content-language',
]);
const SIMPLE_CONTENT_TYPES = new Set([
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
]);
const SAFELISTED_RESPONSE_HEADERS = [
  'cache-control',
  'content-language',
  'content-length',
  'content-type',
  'expires',
  'last-modified',
  'pragma',
];

function listed(value: string | null): readonly string[] {
  return (value ?? '')
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
}

/** Request headers the page may not send without asking first. */
function unsafeHeaders(headers: Headers): readonly string[] {
  const unsafe: string[] = [];
  headers.forEach((value, name) => {
    if (SIMPLE_REQUEST_HEADERS.has(name)) return;
    const mime = value.split(';')[0]?.trim().toLowerCase() ?? '';
    if (name === 'content-type' && SIMPLE_CONTENT_TYPES.has(mime)) return;
    unsafe.push(name);
  });
  return unsafe.sort();
}

function allowsOrigin(res: Response, origin: string): boolean {
  const allowed = res.headers.get('access-control-allow-origin');
  return allowed === origin || allowed === '*';
}

async function preflight(args: {
  readonly http: HttpClient;
  readonly origin: string;
  readonly url: string;
  readonly method: string;
  readonly headers: readonly string[];
}): Promise<string | null> {
  const res = await args.http.fetch(args.url, {
    method: 'OPTIONS',
    headers: {
      origin: args.origin,
      'access-control-request-method': args.method,
      ...(args.headers.length > 0
        ? { 'access-control-request-headers': args.headers.join(',') }
        : {}),
    },
  });
  await res.body?.cancel();
  if (!res.ok) return `the preflight answered HTTP ${String(res.status)}`;
  if (!allowsOrigin(res, args.origin))
    return 'the preflight did not allow the web origin';
  const methods = listed(res.headers.get('access-control-allow-methods'));
  if (
    !SIMPLE_METHODS.has(args.method) &&
    !methods.includes('*') &&
    !methods.includes(args.method.toLowerCase())
  )
    return `the preflight did not allow ${args.method}`;
  const allowed = listed(res.headers.get('access-control-allow-headers'));
  const refused = args.headers.filter(
    (name) => !allowed.includes('*') && !allowed.includes(name)
  );
  return refused.length === 0
    ? null
    : `the preflight did not allow the ${refused.join(', ')} header`;
}

/** The answer with only the headers the page may read. */
function asSeenByPage(res: Response): Response {
  const visible = new Headers();
  const exposed = [
    ...SAFELISTED_RESPONSE_HEADERS,
    ...listed(res.headers.get('access-control-expose-headers')),
  ];
  for (const name of exposed) {
    const value = res.headers.get(name);
    if (value !== null) visible.set(name, value);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: visible,
  });
}

/** `http` as a page on `origin` sees it; a refused request throws as the browser's does. */
export function crossOriginFetch(http: HttpClient, origin: string): HttpFetch {
  return async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (new URL(url).origin === origin) return http.fetch(input, init);
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    const unsafe = unsafeHeaders(headers);
    const fail = (why: string): Error =>
      new TypeError(
        `a page on ${origin} could not fetch ${method} ${url}: ${why}`
      );
    if (!SIMPLE_METHODS.has(method) || unsafe.length > 0) {
      const refused = await preflight({
        http,
        origin,
        url,
        method,
        headers: unsafe,
      });
      if (refused !== null) throw fail(refused);
    }
    headers.set('origin', origin);
    const res = await http.fetch(url, { ...init, method, headers });
    if (!allowsOrigin(res, origin)) {
      await res.body?.cancel();
      throw fail('the answer did not allow the web origin');
    }
    return asSeenByPage(res);
  };
}
