import type { MiddlewareHandler } from 'hono';

const EXPOSE_HEADERS = 'set-auth-token, traceparent';
const ALLOW_METHODS = 'GET,HEAD,PUT,POST,DELETE,PATCH';

function writeCorsHeaders(headers: Headers, origin: string | undefined): void {
  if (origin !== undefined && origin.length > 0) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.append('Vary', 'Origin');
  }
  headers.set('Access-Control-Allow-Credentials', 'true');
  headers.set('Access-Control-Expose-Headers', EXPOSE_HEADERS);
}

export const apiCors: MiddlewareHandler = async (c, next) => {
  const origin = c.req.header('origin');

  if (c.req.method === 'OPTIONS') {
    const headers = new Headers();
    writeCorsHeaders(headers, origin);
    headers.set('Access-Control-Allow-Methods', ALLOW_METHODS);
    const requestHeaders = c.req.header('Access-Control-Request-Headers');
    if (requestHeaders != null && requestHeaders.length > 0) {
      headers.set('Access-Control-Allow-Headers', requestHeaders);
      headers.append('Vary', 'Access-Control-Request-Headers');
    }
    return new Response(null, { status: 204, headers });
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
