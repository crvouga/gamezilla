import { SSO_CALLBACK_COOP, SSO_CALLBACK_PATH } from './document-policy';
import { retainedAssetKey } from './retained-assets';

export type AssetFetcher = { fetch(request: Request): Promise<Response> };

const HASHED_ASSET_PREFIX = '/assets/';
const DOCUMENT_DESTINATIONS: ReadonlySet<string> = new Set([
  'document',
  'iframe',
]);

function isPageNavigation(request: Request): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const { pathname } = new URL(request.url);
  if (
    pathname.startsWith(HASHED_ASSET_PREFIX) ||
    pathname.startsWith('/.well-known/')
  )
    return false;
  const destination = request.headers.get('Sec-Fetch-Dest');
  if (destination !== null && !DOCUMENT_DESTINATIONS.has(destination)) {
    return false;
  }
  return (request.headers.get('Accept') ?? '').includes('text/html');
}

function missingAsset(): Response {
  return new Response('Not found', {
    status: 404,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

async function applicationDocument(
  request: Request,
  assets: AssetFetcher
): Promise<Response> {
  const response = await assets.fetch(
    new Request(new URL('/', request.url), request)
  );
  if (new URL(request.url).pathname !== SSO_CALLBACK_PATH) return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', SSO_CALLBACK_COOP);
  return new Response(response.body, { status: response.status, headers });
}

export async function serveAsset(
  request: Request,
  assets: AssetFetcher,
  retained?: (request: Request) => Promise<Response | null>
): Promise<Response> {
  const found = await assets.fetch(request);
  if (found.status !== 404) return found;
  if (
    retained !== undefined &&
    (request.method === 'GET' || request.method === 'HEAD') &&
    retainedAssetKey(new URL(request.url).pathname) !== null
  ) {
    try {
      const archived = await retained(request);
      if (archived !== null) return archived;
    } catch {
      return new Response('Asset temporarily unavailable', {
        status: 503,
        headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' },
      });
    }
  }
  return isPageNavigation(request)
    ? applicationDocument(request, assets)
    : missingAsset();
}
