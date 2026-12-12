import type { MiddlewareHandler } from 'hono';

const EXPOSE_HEADERS = 'set-auth-token, traceparent';
const ALLOW_METHODS = 'GET, HEAD, PUT, POST, PATCH, DELETE, OPTIONS';
const DEFAULT_ALLOW_HEADERS =
  'Authorization, Cache-Control, Content-Type, Pragma, x-anon-id';
const PREFLIGHT_MAX_AGE_SECONDS = 86_400;

function normalizedOrigin(origin: string | null | undefined): string {
  return origin?.trim() ?? '';
}

export function corsHeadersForOrigin(
  origin: string | null | undefined
): Record<string, string> {
  const value = normalizedOrigin(origin);
  if (value.length > 0) {
    return {
      'Access-Control-Allow-Origin': value,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Expose-Headers': EXPOSE_HEADERS,
      Vary: 'Origin',
    };
  }
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': EXPOSE_HEADERS,
  };
}

export function corsHeadersForRequest(
  request: Request
): Record<string, string> {
  return corsHeadersForOrigin(request.headers.get('Origin'));
}

function writeCorsHeaders(
  headers: Headers,
  origin: string | null | undefined
): void {
  const value = normalizedOrigin(origin);
  if (value.length > 0) {
    headers.set('Access-Control-Allow-Origin', value);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.append('Vary', 'Origin');
  } else {
    headers.set('Access-Control-Allow-Origin', '*');
  }
  headers.set('Access-Control-Expose-Headers', EXPOSE_HEADERS);
}

export function buildPreflightResponse(
  origin: string | null | undefined,
  requestHeaders: string | null | undefined
): Response {
  const headers = new Headers();
  writeCorsHeaders(headers, origin);
  headers.set('Access-Control-Allow-Methods', ALLOW_METHODS);
  headers.set('Access-Control-Max-Age', String(PREFLIGHT_MAX_AGE_SECONDS));
  const requested = requestHeaders?.trim() ?? '';
  if (requested.length > 0) {
    headers.set('Access-Control-Allow-Headers', requested);
    headers.append('Vary', 'Access-Control-Request-Headers');
  } else {
    headers.set('Access-Control-Allow-Headers', DEFAULT_ALLOW_HEADERS);
  }
  return new Response(null, { status: 204, headers });
}

export function preflightResponse(request: Request): Response {
  return buildPreflightResponse(
    request.headers.get('Origin'),
    request.headers.get('Access-Control-Request-Headers')
  );
}

export const apiCors: MiddlewareHandler = async (c, next) => {
  const origin = c.req.header('origin');

  if (c.req.method === 'OPTIONS') {
    return buildPreflightResponse(
      origin,
      c.req.header('Access-Control-Request-Headers')
    );
  }

  await next();

  if (c.res.status === 101) return;
  try {
    writeCorsHeaders(c.res.headers, origin);
  } catch {
    const res = c.res;
    const headers = new Headers(res.headers);
    writeCorsHeaders(headers, origin);
    c.res = undefined;
    const body =
      res.status === 204 || res.status === 205 || res.status === 304
        ? null
        : res.body;
    c.res = new Response(body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  }
  return;
};
