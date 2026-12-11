import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';

export const RETAINED_ASSET_CACHE_CONTROL =
  'public, max-age=31536000, immutable';

// Vite gives each emitted asset a content hash; only those immutable files
// belong in the public archive, never documents or application data.
export function retainedAssetKey(pathname: string): string | null {
  if (
    !/^\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(
      pathname
    ) ||
    pathname.includes('..')
  )
    return null;
  return pathname.slice('/assets/'.length);
}

export async function serveRetainedAsset(
  request: Request,
  store: Pick<ObjectStore, 'get'>
): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const key = retainedAssetKey(new URL(request.url).pathname);
  if (key === null) return null;
  const asset = await store.get(key);
  if (asset === null) return null;
  if (request.method === 'HEAD') await asset.body.cancel();
  return new Response(request.method === 'HEAD' ? null : asset.body, {
    headers: {
      'Content-Type': asset.contentType,
      'Content-Length': String(asset.size),
      'Cache-Control': RETAINED_ASSET_CACHE_CONTROL,
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
