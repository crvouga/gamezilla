import { prefetchDeferred } from '@pkgs/async-root-shared-ts/deferred';

/**
 * A story shows a screen once its code is in, as the app shows it once it
 * has prefetched what the opening deferred, game boards among it. Without
 * this, a story's checks ran while its deferred board was still loading.
 */
export async function loadStoryCode(): Promise<void> {
  await prefetchDeferred();
}
