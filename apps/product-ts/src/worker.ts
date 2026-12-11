import api from '@apps/product-api-ts/server';
import type { ApiWorkerEnv } from '@libs/app-root-shared-ts/env';
import type {
  ExecutionContext,
  ExportedHandler,
} from '@libs/app-root-shared-ts/worker-handler';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { type AssetFetcher, serveAsset } from './asset-fallback';
import { retainedAssetStore } from './retained-asset-store';
import { serveRetainedAsset } from './retained-assets';

export { PubSubHub } from '@apps/product-api-ts/pubsub-hub';
export { RoomServer } from '@apps/product-api-ts/room';
export { RoomStorageArchive } from './room-storage-archive';

export type AppWorkerEnv = ApiWorkerEnv & {
  readonly ASSETS: AssetFetcher;
};

export default {
  fetch(
    request: Request,
    env: AppWorkerEnv,
    ctx: ExecutionContext
  ): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/api' || path.startsWith('/api/')) {
      return api.fetch(request, env, ctx);
    }
    if (path === '/ads.txt') {
      const publisher = env.ADSENSE_CLIENT_ID;
      return Promise.resolve(
        publisher !== undefined && /^ca-pub-\d{16}$/.test(publisher)
          ? new Response(
              `google.com, ${publisher.slice(3)}, DIRECT, f08c47fec0942fa0\n`,
              { headers: { 'content-type': 'text/plain; charset=utf-8' } }
            )
          : new Response(null, { status: 404 })
      );
    }
    if (path === '/robots.txt') {
      return Promise.resolve(
        new Response('User-agent: *\nAllow: /\n', {
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        })
      );
    }
    return serveAsset(request, env.ASSETS, async (request) => {
      const store = await retainedAssetStore(env, createGlobalHttpClient());
      return store === null ? null : serveRetainedAsset(request, store);
    });
  },
  scheduled: api.scheduled,
} satisfies ExportedHandler<AppWorkerEnv>;
