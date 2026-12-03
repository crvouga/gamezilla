import { prefetchDeferred } from '@pkgs/async-root-shared-ts/deferred';

export async function loadStoryCode(): Promise<void> {
  await prefetchDeferred();
}
