import {
  type ApiWorkerEnv,
  readDeploymentProtection,
  readOptionalApiUrlOverride,
} from '@libs/app-root-shared-ts/env';
import { resolveWebClientOrigin } from '@libs/app-root-shared-ts/web-client-origin';

export function hidesErrorDetail(env: ApiWorkerEnv): boolean {
  try {
    return readDeploymentProtection(env) === 'production';
  } catch {
    return true;
  }
}

export function corsHeadersForRequest(
  request: Request
): Record<string, string> {
  const origin = request.headers.get('Origin')?.trim() ?? '';
  if (origin.length > 0) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      Vary: 'Origin',
    };
  }
  return { 'Access-Control-Allow-Origin': '*' };
}

export function preflightResponse(request: Request): Response {
  const requested = request.headers.get('Access-Control-Request-Headers');
  const allowHeaders =
    requested !== null && requested.trim().length > 0
      ? requested
      : 'Authorization, Cache-Control, Content-Type, Pragma, x-anon-id';
  return new Response(null, {
    status: 204,
    headers: {
      ...corsHeadersForRequest(request),
      'Access-Control-Allow-Methods':
        'GET, HEAD, PUT, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': allowHeaders,
    },
  });
}

export function fatalConfigResponse(
  request: Request,
  env: ApiWorkerEnv,
  reason: string
): Response {
  const body = hidesErrorDetail(env)
    ? { error: 'api misconfigured' }
    : { error: 'api misconfigured', reason };
  return new Response(JSON.stringify(body), {
    status: 503,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...corsHeadersForRequest(request),
    },
  });
}

export function handleHealthRequest(
  request: Request,
  pathname: string
): Response | null {
  if (pathname !== '/api/health') return null;
  const cors = corsHeadersForRequest(request);
  if (request.method === 'HEAD') {
    return new Response(null, {
      status: 200,
      headers: { ...cors },
    });
  }
  if (request.method === 'GET') {
    return new Response(JSON.stringify({ status: 'ok' as const }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        ...cors,
      },
    });
  }
  return null;
}

export function handleMisroutedSsoCallback(
  request: Request,
  env: ApiWorkerEnv
): Response | null {
  const url = new URL(request.url);
  if (url.pathname !== '/sso-callback') return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const apiUrl =
    readOptionalApiUrlOverride(env) ??
    env.API_URL?.trim() ??
    'http://localhost:8788';
  const webOrigin = resolveWebClientOrigin(apiUrl);
  const dest = new URL(`/sso-callback${url.search}`, `${webOrigin}/`);
  return Response.redirect(dest.toString(), 302);
}
